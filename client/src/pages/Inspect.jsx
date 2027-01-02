// 7단계 AI 현장점검 화면: 대시보드(/inspect) · 새 점검(/inspect/new) · 점검 작업 화면(/inspect/:id)
// - 사진은 브라우저에서 방향 보정·크기 축소·개인정보 가림(픽셀 반영)·재인코딩(EXIF·GPS 제거) 후 업로드한다. 원본은 서버로 보내지 않는다.
// - AI 분석은 관리자 허용 + 전송본 미리보기·동의 후에만 실행. 결과는 'AI 초안'(시험 환경이면 '모의시험 응답')으로 구분 표시한다.
// - 위험부위 좌표는 0~1000 정규화 값이라 화면 크기·확대와 무관하게 같은 위치에 그린다. 좌표가 없으면 '위치 미확정'.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, navigate, useRoute } from '../store.jsx';
import { api, ApiError } from '../api.js';
import { idToken } from '../firebase.js';
import { download } from '../util.js';
import { PageHead, Badge, Empty, Modal, Spinner } from '../components/ui.jsx';
import { PRIORITY, PRIORITY_KEYS, INSPECT_TYPES, INSPECT_MODES, SCOPES, INDUSTRIES, INDUSTRY_AREAS, REVIEW_STATES, HAZARD_ITEMS, NOTE_KINDS, DEFAULT_TEMPLATES } from '@shared/inspect.js';
import { InspectUsePanel, PeriodOutputs } from './Inspect4.jsx';
import { InspectEduPanel } from './Inspect5.jsx';
import { EstimateBox, InspectCostPanel } from './Inspect6.jsx';
import { saveDrafts, listDrafts, deleteDrafts } from './inspectDraft.js';
import { outboxAdd, OUTBOX_EVENT } from '../outbox.js';
import { useOutbox } from '../Outbox.jsx';
import { VoiceMemos } from '../VoiceMemo.jsx';
import './Inspect.css';

const CRUMB = '10. AI 현장점검';
const MAX_SIDE = 1600;

// 인증이 필요한 이미지: blob으로 받아 화면용 주소를 만든다(서명 URL 없이 권한 확인)
export function useAuthImage(url) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!url) return undefined; let u = null; let off = false;
    api.blob('GET', url).then((b) => { if (!off) { u = URL.createObjectURL(b); setSrc(u); } }).catch(() => setSrc(null));
    return () => { off = true; if (u) URL.revokeObjectURL(u); };
  }, [url]);
  return src;
}
export function PriorityBadge({ p }) {
  const d = PRIORITY[p] || PRIORITY.unknown;
  return <span className="ins-pr" style={{ '--c': d.color }} title="점검 우선순위(위험성평가 점수 아님)"><b>{d.mark}</b>{d.label}</span>;
}
function SourceBadge({ analysis }) {
  if (!analysis) return <Badge v="미분석" cls="gray" />;
  if (analysis.mock) return <Badge v="모의시험 응답" cls="orange" title="시험용 모의 AI 서버의 응답입니다. 실제 AI 분석 결과가 아닙니다." />;
  return <Badge v={`AI 초안 · ${analysis.model || ''}`} cls="indigo" title="담당자 검토 전 초안" />;
}

// ───────── 이미지 준비(브라우저) ─────────
export async function decodeImage(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* 아래 */ }
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } catch {
    throw new Error(/hei[cf]/i.test(file.type || file.name) ? '이 브라우저는 HEIC 사진을 읽지 못합니다. 휴대폰 설정에서 JPG로 저장하거나 변환한 뒤 올려 주세요.' : '사진을 읽을 수 없습니다(손상되었거나 지원하지 않는 형식).');
  } finally { URL.revokeObjectURL(url); }
}
export function drawPrepared(img, masks, maxSide) {
  const iw = img.width, ih = img.height; const r = Math.min(1, maxSide / Math.max(iw, ih));
  const w = Math.round(iw * r), h = Math.round(ih * r);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  for (const m of masks) { // 가림을 픽셀에 반영(되돌릴 수 없음). 모자이크는 큰 블록으로 축소·확대
    const x = (m.x / 1000) * w, y = (m.y / 1000) * h, mw = (m.w / 1000) * w, mh = (m.h / 1000) * h;
    if (m.kind === 'mosaic') { const b = Math.max(12, Math.round(Math.min(w, h) / 40)); const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(mw / b)); t.height = Math.max(1, Math.round(mh / b)); t.getContext('2d').drawImage(c, x, y, mw, mh, 0, 0, t.width, t.height); g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, t.width, t.height, x, y, mw, mh); g.imageSmoothingEnabled = true; }
    else { g.fillStyle = '#111'; g.fillRect(x, y, mw, mh); }
  }
  return c;
}
export const toBlob = (c, q = 0.85) => new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', q));
async function sha256(blob) { const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

// 업로드(진행률·취소): XHR 사용
// 7-G 영상 장면 추출: 브라우저에서만 재생·캡처(영상 파일은 서버·AI로 보내지 않음). 반환: [{ canvas, t }]
function frameSig(c) {
  const s = document.createElement('canvas'); s.width = 16; s.height = 16; const x = s.getContext('2d'); x.drawImage(c, 0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16).data; const out = new Uint8Array(256);
  for (let i = 0; i < 256; i++) out[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  return out;
}
const sigDiff = (a, b) => { let t = 0; for (let i = 0; i < a.length; i++) t += Math.abs(a[i] - b[i]); return t / a.length; };
const VIDEO_TYPES = 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm';
// 7차: start·end(초)로 구간 지정, dedupe면 앞 장면과 거의 같은 장면(16×16 밝기 평균 차이 6 미만)을 건너뜀
async function extractFrames(file, { every = 2, max = 10, start = 0, end = 0, dedupe = false, onProgress, signal } = {}) {
  const url = URL.createObjectURL(file); const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  try {
    await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('이 브라우저에서 열 수 없는 영상 형식입니다. MP4(H.264)·WEBM으로 저장해 다시 시도하세요.')); setTimeout(() => no(new Error('영상 정보를 읽지 못했습니다(시간 초과).')), 20000); });
    const dur = Number.isFinite(v.duration) ? v.duration : 0;
    if (!dur || !v.videoWidth) throw new Error('영상 길이나 화면 크기를 읽지 못했습니다.');
    const from = start > 0 ? Math.min(start, dur) : Math.min(0.5, dur / 2); const to = end > 0 ? Math.min(end, dur) : dur;
    if (to <= from) throw new Error(`구간이 올바르지 않습니다(영상 길이 ${Math.round(dur)}초).`);
    const cand = dedupe ? max * 3 : max;
    const times = []; for (let t = from; t < to && times.length < cand; t += every) times.push(Math.round(t * 10) / 10);
    const out = []; let last = null; let skipped = 0;
    for (const t of times) {
      if (signal?.aborted) break;
      await new Promise((ok, no) => { v.onseeked = ok; v.onerror = () => no(new Error('장면을 읽지 못했습니다.')); v.currentTime = t; setTimeout(ok, 8000); });
      const r = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * r); c.height = Math.round(v.videoHeight * r);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      if (dedupe) {
        const sg = frameSig(c);
        if (last && sigDiff(sg, last) < 6) { skipped++; onProgress?.(out.length, times.length); continue; }
        last = sg;
      }
      out.push({ canvas: c, t }); onProgress?.(out.length, times.length);
      if (out.length >= max) break;
    }
    return { frames: out, duration: dur, skipped };
  } finally { URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); }
}
const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}${t % 1 ? `.${Math.round((t % 1) * 10)}` : ''}`;

export function uploadXhr(url, form, onProgress, signal) {
  return new Promise(async (resolve, reject) => {
    const xhr = new XMLHttpRequest(); xhr.open('POST', url);
    const tok = await idToken().catch(() => null); if (tok) xhr.setRequestHeader('Authorization', `Bearer ${tok}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => { let body = {}; try { body = JSON.parse(xhr.responseText); } catch { /* 빈 응답 */ } if (xhr.status >= 200 && xhr.status < 300) resolve(body); else reject(new ApiError(body.error || `업로드 실패(HTTP ${xhr.status})`, xhr.status, body)); };
    xhr.onerror = () => reject(new ApiError('네트워크 오류로 업로드하지 못했습니다.', 0));
    xhr.onabort = () => reject(new ApiError('업로드를 취소했습니다.', -1));
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(form);
  });
}

// 사각형 그리기(정규화 좌표) — 가림·위험부위 추가에 공통 사용
// onDone(box, line): box = 정규화 사각형, line = 시작점→끝점. point 모드는 클릭 한 번(글자 위치)
function useDrawBox(ref, onDone, enabled, { point = false } = {}) {
  const [draft, setDraft] = useState(null);
  const start = useRef(null); const last = useRef(null);
  const pt = (e) => { const r = ref.current.getBoundingClientRect(); const p = e.touches?.[0] || e; return { x: Math.max(0, Math.min(1000, ((p.clientX - r.left) / r.width) * 1000)), y: Math.max(0, Math.min(1000, ((p.clientY - r.top) / r.height) * 1000)) }; };
  const handlers = enabled ? {
    onPointerDown: (e) => { e.preventDefault(); ref.current.setPointerCapture?.(e.pointerId); start.current = pt(e); last.current = start.current; setDraft({ ...start.current, w: 0, h: 0, x1: start.current.x, y1: start.current.y, x2: start.current.x, y2: start.current.y }); },
    onPointerMove: (e) => { if (!start.current) return; const p = pt(e); last.current = p; const s0 = start.current; setDraft({ x: Math.min(s0.x, p.x), y: Math.min(s0.y, p.y), w: Math.abs(p.x - s0.x), h: Math.abs(p.y - s0.y), x1: s0.x, y1: s0.y, x2: p.x, y2: p.y }); },
    onPointerUp: () => {
      const s0 = start.current; const p = last.current; start.current = null; setDraft(null);
      if (!s0 || !p) return;
      const box = { x: Math.round(Math.min(s0.x, p.x)), y: Math.round(Math.min(s0.y, p.y)), w: Math.round(Math.abs(p.x - s0.x)), h: Math.round(Math.abs(p.y - s0.y)) };
      const line = { x1: Math.round(s0.x), y1: Math.round(s0.y), x2: Math.round(p.x), y2: Math.round(p.y) };
      if (point || box.w > 8 || box.h > 8) onDone(box, line);
    },
  } : {};
  return { draft, handlers };
}

// 10단계: 손그림(자유영역) — 누른 채 그린 선을 닫힌 다각형 점으로(0~1000, 최대 80점)
export function simplifyPts(raw, max = 80) {
  const pts = []; for (const p of raw) { const l = pts[pts.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) >= 6) pts.push(p); }
  const out = pts.length > max ? Array.from({ length: max }, (_, i) => pts[Math.round((i * (pts.length - 1)) / (max - 1))]) : pts;
  return out.map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) }));
}
export const polyBox = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(5, Math.max(...xs) - x), h: Math.max(5, Math.max(...ys) - y) }; };
function useFreeDraw(ref, onDone, enabled, onTiny) {
  const [draft, setDraft] = useState(null); const acc = useRef(null);
  const pt = (e) => { const r = ref.current.getBoundingClientRect(); return [Math.max(0, Math.min(1000, ((e.clientX - r.left) / r.width) * 1000)), Math.max(0, Math.min(1000, ((e.clientY - r.top) / r.height) * 1000))]; };
  const handlers = enabled ? {
    onPointerDown: (e) => { e.preventDefault(); ref.current.setPointerCapture?.(e.pointerId); acc.current = [pt(e)]; setDraft([...acc.current]); },
    onPointerMove: (e) => { if (!acc.current) return; acc.current.push(pt(e)); setDraft([...acc.current]); },
    onPointerUp: () => {
      const raw = acc.current; acc.current = null; setDraft(null);
      if (!raw) return; const pts = simplifyPts(raw); const b = pts.length >= 3 ? polyBox(pts) : null;
      if (b && b.w > 8 && b.h > 8) onDone(pts, b); else onTiny?.();
    },
  } : {};
  return { draft, handlers };
}

// ───────── 대시보드 ─────────
export function InspectDashboard() {
  const store = useStore(); const { search } = useRoute();
  const mineOnly = new URLSearchParams(search).get('mine') === '1';
  const [sum, setSum] = useState(null); const [list, setList] = useState(null); const [meta, setMeta] = useState(null);
  const [q, setQ] = useState(''); const [type, setType] = useState(''); const [state, setState] = useState(''); const [err, setErr] = useState('');
  const load = () => Promise.all([api.get('/api/inspect/summary'), api.get(`/api/inspect?${new URLSearchParams({ q, type, state, mine: mineOnly ? '1' : '' })}`), api.get('/api/inspect/meta')])
    .then(([s, l, m]) => { setSum(s); setList(l.inspections); setMeta(m); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [type, state, mineOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const isAdmin = store.user.role === 'admin'; const canWrite = store.user.role !== 'viewer';
  const toggleAi = async () => { try { await api.put('/api/inspect/settings', { aiEnabled: !meta.settings.aiEnabled }); load(); } catch (e) { alert(e.message); } };
  const kpi = (k, v, u, on) => { const body = <><div className="k">{k}</div><div className="v">{v ?? '–'}<small>{u}</small></div></>; return on ? <button className="kpi" onClick={on}>{body}</button> : <div className="kpi">{body}</div>; };
  return (
    <div>
      <PageHead title={mineOnly ? '내 점검 목록' : 'AI 현장점검'} crumb={CRUMB} desc="사진으로 위험요인 후보를 찾아 표시하고 점검결과보고서를 만듭니다. AI 결과는 담당자 검토 전 초안입니다.">
        {canWrite && <button className="btn primary" onClick={() => navigate('/inspect/new')} data-testid="ins-new">+ 새 현장점검</button>}
      </PageHead>
      {err && <div className="notice warn">{err}</div>}
      {meta && <div className={`notice ${meta.ai.ok ? 'info' : 'warn'}`} data-testid="ins-ai-state">
        AI 사진 분석: {meta.ai.ok ? `사용 가능${meta.ai.max ? ` (오늘 ${meta.ai.used ?? 0}/${meta.ai.max}건)` : ''}${meta.ai.mine?.max ? ` · 내 하루 ${meta.ai.mine.used}/${meta.ai.mine.max}장` : ''}` : `사용 불가 — ${meta.ai.reason}`}
        {meta.ai.testEnv && <> · <b>시험 환경(모의 AI 응답)</b></>}
        {isAdmin && <button className="btn xs" style={{ marginLeft: 8 }} onClick={toggleAi} data-testid="ins-ai-toggle">{meta.settings.aiEnabled ? '외부 AI 전송 끄기' : '외부 AI 전송 허용'}</button>}
        <div className="small muted">사진은 개인정보 가림·위치정보 제거 후 사용자가 동의한 경우에만 Gemini로 전송됩니다. 얼굴 인식·개인 식별은 하지 않습니다.</div>
      </div>}
      {sum && <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', marginTop: 12 }}>
        {kpi('오늘 점검', sum.today, '건')}{kpi('이번 달 점검', sum.month, '건')}{kpi('등록 사진', sum.photos, '장')}
        {kpi('AI 분석 사진', sum.analyzed, '장')}{kpi('위험요인', sum.hazards, '건')}{kpi('검토 중', sum.reviewing, '건', () => setState('검토 중'))}{kpi('검토 완료', sum.done, '건', () => setState('검토 완료'))}
      </div>}
      {isAdmin && sum?.hiddenPrivate > 0 && <div className="small muted">다른 사용자의 비공개 점검 {sum.hiddenPrivate}건은 내용을 표시하지 않습니다(관리자도 열람하지 않음).</div>}
      <div className="card" style={{ marginTop: 12 }}><div className="card-b">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <input className="input" style={{ maxWidth: 240 }} placeholder="점검명·장소·설비 검색" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} />
          <select className="input" style={{ maxWidth: 160 }} value={type} onChange={(e) => setType(e.target.value)}><option value="">전체 유형</option>{INSPECT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          <select className="input" style={{ maxWidth: 140 }} value={state} onChange={(e) => setState(e.target.value)}><option value="">전체 상태</option>{['작성 중', '사진 등록', '검토 중', '검토 완료'].map((t) => <option key={t}>{t}</option>)}</select>
          <button className="btn sm" onClick={load}>조회</button>
        </div>
        {!list ? <Spinner /> : !list.length ? <Empty icon="📷">등록된 점검이 없습니다. '새 현장점검'으로 사진을 등록해 보세요.</Empty> : (
          <div className="table-wrap"><table className="tbl compact" data-testid="ins-list"><thead><tr><th>점검</th><th>유형</th><th>사업장</th><th>사진</th><th>위험요인</th><th>상태</th><th>공유</th></tr></thead><tbody>
            {list.map((x) => <tr key={x.id} className="clickable" onClick={() => navigate(`/inspect/${x.id}`)}>
              <td><a href={`/inspect/${x.id}`} onClick={(e) => { e.preventDefault(); navigate(`/inspect/${x.id}`); }}>{x.title}</a><div className="small muted">{x.date}{x.mine ? '' : ` · ${x.ownerName || '다른 사용자'}`}</div></td>
              <td className="small">{x.type}</td><td className="small">{x.siteName || <span className="muted">미지정</span>}</td>
              <td className="small">{x.photoCount}장 (분석 {x.analyzed})</td><td className="small">{x.hazardCount}건</td><td><Badge v={x.state} /></td><td className="small">{SCOPES[x.scope]}</td></tr>)}
          </tbody></table></div>)}
      </div></div>
      <QualityPanel />
      <TemplatePanel isAdmin={isAdmin} />
      {isAdmin && <InspectCostPanel />}
    </div>
  );
}

// 7-Q AI 결과 품질: 사람이 검토 완료한 사진에서 AI 최초 결과가 어떻게 처리됐는지 실제 건수만 보여 준다(정확도 수치 아님)
function QualityPanel() {
  const [st, setSt] = useState(null); const [open, setOpen] = useState(false);
  const [fails, setFails] = useState([]);
  useEffect(() => { if (open && !st) api.get('/api/inspect/quality').then((r) => { setSt(r.stats); setFails(r.failures || []); }).catch(() => setSt({ error: true })); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = (k, v) => <div className="kpi"><div className="k">{k}</div><div className="v">{v}<small>건</small></div></div>;
  return (
    <details className="card" style={{ marginTop: 12 }} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="ins-quality">
      <summary className="card-b"><b>AI 결과 검토 현황</b> <span className="small muted">— 담당자가 검토 완료한 사진 기준</span></summary>
      <div className="card-b" style={{ paddingTop: 0 }}>
        {!st ? <Spinner /> : st.error ? <div className="small muted">불러오지 못했습니다.</div> : <>
          <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
            {n('AI 분석 사진', st.analyzed)}{n('검토 완료 사진', st.reviewed)}{n('AI 제시 위험요인', st.aiHazards)}{n('그대로 확인', st.kept)}{n('수정', st.edited)}{n('삭제(오탐 등)', st.removed)}{n('사용자 추가', st.added)}{n('위치 미확정', st.unlocated)}{n('분석 실패 사진', st.failed)}
          </div>
          {st.mock > 0 && <div className="small muted">이 중 {st.mock}장은 시험 환경 모의 응답입니다.</div>}
          {fails.length > 0 && <div className="small" style={{ marginTop: 6 }} data-testid="ins-fail-log"><b>분석 실패 기록</b>(사진 {st.failedEver}장, 다시 분석해 성공해도 남김 · 최근 {fails.length}건)
            <ul>{fails.map((f, i) => <li key={i}>{new Date(Date.parse(f.at) + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ')} · {f.name} — {f.error} <span className="muted">(현재: {f.now})</span></li>)}</ul></div>}
          {Object.keys(st.review).length > 0 && <div className="small" style={{ marginTop: 6 }}>검토 상태: {Object.entries(st.review).map(([k, v]) => `${k} ${v}`).join(' · ')}</div>}
          <div className="small muted" style={{ marginTop: 6 }}>건수 집계일 뿐 AI 정확도가 아닙니다. 정확도는 검증된 평가 자료 없이 표시하지 않습니다.</div>
        </>}
      </div>
    </details>
  );
}

// 7-F 업종 점검 템플릿: 사진으로 볼 항목과 현장 확인 항목. 관리자만 수정, 비우면 기본값 사용
function TemplatePanel({ isAdmin }) {
  const [t, setT] = useState(null); const [open, setOpen] = useState(false); const [edit, setEdit] = useState(null); const [busy, setBusy] = useState(false);
  const load = () => api.get('/api/inspect/templates').then(setT).catch(() => setT({ error: true }));
  useEffect(() => { if (open && !t) load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true);
    try { const r = await api.put('/api/inspect/templates', { templates: { ...t.custom, [edit.name]: { photo: edit.photo.split('\n'), field: edit.field.split('\n') } } }); setT({ ...t, ...r }); setEdit(null); } catch (e) { alert(e.message); }
    setBusy(false);
  };
  const reset = async (name) => {
    if (!confirm(`'${name}' 템플릿을 기본값으로 되돌릴까요?`)) return;
    const c = { ...t.custom }; delete c[name];
    try { const r = await api.put('/api/inspect/templates', { templates: c }); setT({ ...t, ...r }); } catch (e) { alert(e.message); }
  };
  return (
    <details className="card" style={{ marginTop: 12 }} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="ins-templates">
      <summary className="card-b"><b>업종별 점검 템플릿</b> <span className="small muted">— AI 분석 때 점검 관점으로 함께 보냅니다(법정 점검표 아님)</span></summary>
      <div className="card-b" style={{ paddingTop: 0 }}>
        {!t ? <Spinner /> : t.error ? <div className="small muted">불러오지 못했습니다.</div> : (
          <div className="table-wrap"><table className="ins-tpl-table small"><thead><tr><th>업종</th><th>사진으로 확인할 항목</th><th>현장 확인 항목</th>{isAdmin && <th />}</tr></thead><tbody>
            {Object.entries(t.templates).map(([k, v]) => <tr key={k}>
              <td><b>{k}</b>{t.custom[k] && <div><Badge v="관리자 수정" cls="gray" /></div>}</td>
              <td><ul>{v.photo.map((x, i) => <li key={i}>{x}</li>)}</ul></td><td><ul>{v.field.map((x, i) => <li key={i}>{x}</li>)}</ul></td>
              {isAdmin && <td className="nowrap"><button className="btn xs" onClick={() => setEdit({ name: k, photo: v.photo.join('\n'), field: v.field.join('\n') })} data-testid="ins-tpl-edit">수정</button>{t.custom[k] && t.defaults[k] && <button className="btn xs ghost" onClick={() => reset(k)}>기본값</button>}</td>}
            </tr>)}
          </tbody></table></div>)}
        {isAdmin && t && !t.error && <button className="btn xs" style={{ marginTop: 6 }} onClick={() => setEdit({ name: '', photo: '', field: '', isNew: true })}>+ 업종 추가</button>}
      </div>
      {edit && <Modal title={edit.isNew ? '업종 템플릿 추가' : `${edit.name} 템플릿 수정`} onClose={() => setEdit(null)} footer={<><button className="btn" onClick={() => setEdit(null)}>취소</button><button className="btn primary" disabled={busy || !edit.name.trim()} onClick={save} data-testid="ins-tpl-save">저장</button></>}>
        {edit.isNew && <label className="small">업종 이름<input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>}
        <label className="small">사진으로 확인할 항목(줄마다 하나)<textarea className="input" rows={6} value={edit.photo} onChange={(e) => setEdit({ ...edit, photo: e.target.value })} data-testid="ins-tpl-photo" /></label>
        <label className="small">현장 확인 항목(줄마다 하나)<textarea className="input" rows={5} value={edit.field} onChange={(e) => setEdit({ ...edit, field: e.target.value })} /></label>
        <div className="small muted">두 칸을 모두 비우고 저장하면 기본값으로 돌아갑니다.</div>
      </Modal>}
    </details>
  );
}

// ───────── 새 점검 ─────────
export function InspectNew() {
  const store = useStore();
  const sites = store.list('site').filter((s) => !s.deletedAt);
  const [f, setF] = useState({ title: '', type: '일상점검', mode: 'quick', industry: '', area: '', equipment: '', work: '', site: '', scope: 'private', note: '' });
  const [busy, setBusy] = useState(false); const key = useMemo(() => `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    try { const r = await api.post('/api/inspect', { ...f, site: f.site ? Number(f.site) : null, clientKey: key }); navigate(`/inspect/${r.inspection.id}`, { replace: true }); } catch (e) { alert(e.message); setBusy(false); }
  };
  if (store.user.role === 'viewer') return <Empty>조회 전용 사용자는 점검을 등록할 수 없습니다.</Empty>;
  const areas = INDUSTRY_AREAS[f.industry] || [];
  return (
    <div>
      <PageHead title="새 현장점검" crumb={CRUMB} desc="사업장·공정은 필수가 아닙니다. 사진만 찍어서 바로 점검할 수 있습니다." />
      <div className="card" style={{ maxWidth: 760 }}><div className="card-b ins-form">
        <div className="seg" role="radiogroup" aria-label="점검 방식">{Object.entries(INSPECT_MODES).map(([k, v]) => <button key={k} className={`btn sm ${f.mode === k ? 'primary' : ''}`} onClick={() => setF({ ...f, mode: k })} aria-pressed={f.mode === k}>{v}</button>)}</div>
        <label>점검명<input className="input" value={f.title} onChange={set('title')} placeholder="비우면 '오늘 날짜 현장점검'" data-testid="ins-title" /></label>
        <div className="grid g2">
          <label>점검유형<select className="input" value={f.type} onChange={set('type')}>{INSPECT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label>업종<select className="input" value={f.industry} onChange={set('industry')}><option value="">선택 안 함</option>{INDUSTRIES.map((t) => <option key={t}>{t}</option>)}</select></label>
        </div>
        {f.industry && DEFAULT_TEMPLATES[f.industry] && <div className="small muted" data-testid="ins-tpl-hint">'{f.industry}' 템플릿 관점으로 분석합니다(예: {DEFAULT_TEMPLATES[f.industry].photo.slice(0, 3).join(', ')} …). 사진으로 확인할 수 없는 항목은 '현장 확인'으로 남깁니다.</div>}
        {f.mode === 'detail' && <>
          <div className="grid g2">
            <label>점검 장소·설비<input className="input" list="ins-areas" value={f.area} onChange={set('area')} /><datalist id="ins-areas">{areas.map((a) => <option key={a} value={a} />)}</datalist></label>
            <label>설비명<input className="input" value={f.equipment} onChange={set('equipment')} /></label>
          </div>
          <label>작업내용<input className="input" value={f.work} onChange={set('work')} /></label>
          <div className="grid g2">
            <label>사업장(선택)<select className="input" value={f.site} onChange={set('site')}><option value="">미지정(개인 점검)</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.data.name}</option>)}</select></label>
            <label>공유 범위<select className="input" value={f.scope} onChange={set('scope')}>{Object.entries(SCOPES).filter(([k]) => k !== 'site' || f.site).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </div>
          <label>메모<textarea className="input" rows={2} value={f.note} onChange={set('note')} /></label>
        </>}
        {f.mode === 'quick' && <div className="small muted">간편점검: 기본은 '작성자만' 볼 수 있습니다. 장소·공유 범위는 상세점검에서 지정합니다.</div>}
        <div className="row" style={{ marginTop: 12, gap: 8 }}><button className="btn primary" disabled={busy} onClick={save} data-testid="ins-create">점검 만들고 사진 등록</button><button className="btn" onClick={() => navigate('/inspect')}>취소</button></div>
      </div></div>
    </div>
  );
}

// ───────── 사진 준비(가림 편집) ─────────
export function PrepItem({ item, onChange, onRemove }) {
  const ref = useRef(null); const [kind, setKind] = useState('solid'); const [maskMode, setMaskMode] = useState(false);
  const { draft, handlers } = useDrawBox(ref, (b) => { if (b.w > 8 && b.h > 8) onChange({ ...item, masks: [...item.masks, { ...b, kind }] }); }, maskMode && item.status === 'ready');
  return (
    <div className="ins-prep" data-testid="ins-prep">
      <div className="ins-prep-img" ref={ref} {...handlers} style={{ cursor: maskMode ? 'crosshair' : 'default', aspectRatio: `${item.w} / ${item.h}` }}>
        <img src={item.preview} alt={item.name} draggable={false} />
        {item.masks.map((m, i) => <div key={i} className={`ins-mask ${m.kind}`} style={{ left: `${m.x / 10}%`, top: `${m.y / 10}%`, width: `${m.w / 10}%`, height: `${m.h / 10}%` }} />)}
        {draft && <div className="ins-mask draft" style={{ left: `${draft.x / 10}%`, top: `${draft.y / 10}%`, width: `${draft.w / 10}%`, height: `${draft.h / 10}%` }} />}
      </div>
      <div className="ins-prep-side">
        <div className="small"><b>{item.name}</b> · {item.w}×{item.h}</div>
        <input className="input sm" placeholder="사진 설명(선택)" value={item.note} onChange={(e) => onChange({ ...item, note: e.target.value })} disabled={item.status !== 'ready'} />
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
          <button className={`btn xs ${maskMode ? 'primary' : ''}`} onClick={() => setMaskMode(!maskMode)} disabled={item.status !== 'ready'} data-testid="ins-mask-mode">가림 영역 그리기</button>
          <select className="input sm" style={{ width: 96 }} value={kind} onChange={(e) => setKind(e.target.value)}><option value="solid">불투명</option><option value="mosaic">모자이크</option></select>
          {item.masks.length > 0 && <button className="btn xs ghost" onClick={() => onChange({ ...item, masks: item.masks.slice(0, -1) })}>마지막 가림 취소</button>}
        </div>
        <div className="small muted">얼굴·차량번호·이름표·연락처 등을 직접 가려 주세요. 자동 감지는 제공하지 않으며, 가린 부분은 업로드 전에 사진에 반영되어 되돌릴 수 없습니다.</div>
        <div className="small">{item.status === 'uploading' ? <>업로드 중 {item.progress}% <button className="btn xs" onClick={() => item.abort?.abort()}>취소</button></> : item.status === 'error' ? <span className="red">{item.error}</span> : item.status === 'done' ? '등록 완료' : '등록 대기'}</div>
        {item.status !== 'uploading' && item.status !== 'done' && <button className="btn xs ghost" onClick={onRemove}>목록에서 빼기</button>}
      </div>
    </div>
  );
}

// ───────── 점검 작업 화면 ─────────
export function InspectWork({ id }) {
  const store = useStore();
  const [data, setData] = useState(null); const [meta, setMeta] = useState(null); const [err, setErr] = useState('');
  const [sel, setSel] = useState(null); const [prep, setPrep] = useState([]); const [busy, setBusy] = useState('');
  const load = () => Promise.all([api.get(`/api/inspect/${id}`), api.get('/api/inspect/meta')]).then(([d, m]) => { setData(d); setMeta(m); setSel((s) => s && d.photos.some((p) => p.id === s) ? s : d.photos[0]?.id || null); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const fileRef = useRef(null); const camRef = useRef(null); const vidRef = useRef(null);
  const [vid, setVid] = useState(null); // 영상 장면 추출 창 상태
  const [part, setPart] = useState(1); // 사진이 많을 때 보고서 나눔(20장씩)
  const [batch, setBatch] = useState(null); // 일괄 분석 창 상태
  const [note, setNote] = useState(''); // 장면 추출·임시저장·네트워크 안내
  const [drafts, setDrafts] = useState([]); // 7차 이 기기 임시저장
  useEffect(() => { listDrafts(id).then(setDrafts).catch(() => setDrafts([])); }, [id]);
  const prepRef = useRef(prep); prepRef.current = prep;
  const saveDraft = async () => {
    const items = prep.filter((x) => x.img && x.status !== 'done');
    try {
      const rows = [];
      for (const it of items) rows.push({ key: it.key, name: it.name, note: it.note, masks: it.masks, source: it.source || 'photo', videoName: it.videoName || '', timeSec: it.timeSec ?? null, blob: await toBlob(drawPrepared(it.img, [], MAX_SIDE), 0.92) });
      await saveDrafts(id, rows); setNote(`이 기기에 ${rows.length}장을 임시저장했습니다(7일 보관, 서버로 보내지 않음).`);
    } catch (e) { setNote(`임시저장하지 못했습니다: ${e.message}`); }
  };
  const loadDrafts = async () => {
    const have = new Set(prep.map((x) => x.key)); const items = [];
    for (const r of drafts.filter((d) => !have.has(d.key))) {
      try { const img = await createImageBitmap(r.blob); items.push({ key: r.key, img, name: r.name, note: r.note, masks: r.masks || [], source: r.source, videoName: r.videoName, timeSec: r.timeSec, w: img.width, h: img.height, preview: drawPrepared(img, [], 900).toDataURL('image/jpeg', 0.8), status: 'ready', progress: 0 }); } catch { /* 손상된 임시저장은 건너뜀 */ }
    }
    setPrep((p) => [...p, ...items]); setDrafts([]); setNote(`임시저장한 사진 ${items.length}장을 불러왔습니다.`);
  };
  const clearDrafts = async () => { await deleteDrafts(drafts.map((d) => d.key)); setDrafts([]); };
  // 7차 네트워크 복구: 연결이 끊겨 실패한 사진은 다시 연결되면 자동으로 다시 올린다
  useEffect(() => {
    const on = () => { if (prepRef.current.some((x) => x.status === 'error' && x.img && x.offline)) uploadAllRef.current?.(); };
    window.addEventListener('online', on); return () => window.removeEventListener('online', on);
  }, []);
  const uploadAllRef = useRef(null);
  const initPhoto = useMemo(() => new URLSearchParams(window.location.search).get('photo'), []);
  useEffect(() => { if (initPhoto && data?.photos.some((p) => p.id === initPhoto)) setSel(initPhoto); }, [data && data.inspection.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const runExtract = async () => {
    const ctl = new AbortController(); setVid({ ...vid, busy: true, done: 0, total: 0, ctl, error: '' });
    try {
      const { frames, duration, skipped } = await extractFrames(vid.file, { every: Number(vid.every), max: Number(vid.max), start: Number(vid.start) || 0, end: Number(vid.end) || 0, dedupe: !!vid.dedupe, signal: ctl.signal, onProgress: (d, t) => setVid((v) => v && { ...v, done: d, total: t }) });
      const base = vid.file.name.replace(/\.[^.]+$/, '').slice(0, 60);
      setPrep((p) => [...p, ...frames.map(({ canvas, t }) => ({ key: `v-${t}-${Math.random()}`, img: canvas, name: `${base} ${mmss(t)}`, note: `영상 '${vid.file.name}' ${mmss(t)} 장면`, masks: [], w: canvas.width, h: canvas.height, preview: drawPrepared(canvas, [], 900).toDataURL('image/jpeg', 0.8), status: 'ready', progress: 0, source: 'video', videoName: vid.file.name.slice(0, 120), timeSec: t }))]);
      setVid(null);
      setNote(skipped ? `비슷한 장면 ${skipped}장을 건너뛰고 ${frames.length}장을 뽑았습니다.` : '');
      if (!frames.length) alert(`장면을 뽑지 못했습니다(영상 길이 ${Math.round(duration)}초).`);
    } catch (e) { setVid((v) => v && { ...v, busy: false, error: e.message }); }
  };
  // 7-H 일괄 분석: 동시 2장, 한도·권한 오류면 멈춤, 취소 가능. 사진마다 기존 분석 API(같은 검증·동의 조건)를 쓴다
  const runBatch = async (targets) => {
    const st = { stop: false }; let i = 0; const res = { ok: 0, cached: 0, fail: 0, skipped: 0, errors: [] };
    setBatch((b) => ({ ...b, running: true, st, done: 0, total: targets.length, res }));
    const worker = async () => {
      while (!st.stop && i < targets.length) {
        const p = targets[i++];
        try { const r = await api.post(`/api/inspect/photos/${p.id}/analyze`, { consent: true }); if (r.cached) res.cached++; else res.ok++; }
        catch (e) { res.fail++; res.errors.push(`${p.name}: ${e.message}`); if (e.status === 403 || (e.status === 429 && !/동시에/.test(e.message))) { st.stop = true; res.stopReason = e.message; } }
        setBatch((b) => b && { ...b, done: res.ok + res.cached + res.fail, res: { ...res } });
      }
    };
    await Promise.all([worker(), worker()]);
    res.skipped = targets.length - (res.ok + res.cached + res.fail);
    setBatch((b) => b && { ...b, running: false, finished: true, res: { ...res } }); load();
  };

  const addFiles = async (files) => {
    const items = [];
    for (const file of [...files].slice(0, 30)) {
      try { const img = await decodeImage(file); const c = drawPrepared(img, [], 900); items.push({ key: `${file.name}-${file.size}-${Math.random()}`, file, img, name: file.name.replace(/\.[^.]+$/, '').slice(0, 80), note: '', masks: [], w: img.width, h: img.height, preview: c.toDataURL('image/jpeg', 0.8), status: 'ready', progress: 0 }); }
      catch (e) { items.push({ key: `${file.name}-err-${Math.random()}`, name: file.name, masks: [], w: 4, h: 3, preview: '', status: 'error', error: e.message }); }
    }
    setPrep((p) => [...p, ...items]);
  };
  const uploadOne = async (it) => {
    const abort = new AbortController();
    const upd = (patch) => setPrep((p) => p.map((x) => (x.key === it.key ? { ...x, ...patch } : x)));
    upd({ status: 'uploading', progress: 0, abort });
    let work = null; let thumb = null; const fields = { name: it.name, note: it.note, masks: JSON.stringify(it.masks) };
    if (it.source === 'video') Object.assign(fields, { source: 'video', videoName: it.videoName, timeSec: String(it.timeSec) });
    // 11단계: 통신이 끊겼으면 가림·축소가 끝난 사진을 이 기기 대기열에 넣고, 연결되면 자동으로 보낸다
    const queue = async () => {
      try { await outboxAdd(store.user.id, [{ kind: 'inspect', target: id, label: data?.inspection?.title || '현장점검', fields, work, thumb }]); upd({ status: 'queued' }); deleteDrafts([it.key]); return true; }
      catch (qe) { upd({ status: 'error', offline: true, error: `통신이 끊겼고 이 기기 대기열에도 넣지 못했습니다(${qe.message}). 사진은 이 화면에 남아 있습니다.` }); return false; }
    };
    try {
      work = await toBlob(drawPrepared(it.img, it.masks, MAX_SIDE)); thumb = await toBlob(drawPrepared(it.img, it.masks, 320), 0.75);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { await queue(); return; }
      const fd = new FormData(); fd.append('work', work, 'work.jpg'); fd.append('thumb', thumb, 'thumb.jpg');
      for (const [k, v] of Object.entries(fields)) fd.append(k, v);
      fd.append('hash', await sha256(work));
      await uploadXhr(`/api/inspect/${id}/photos`, fd, (n) => upd({ progress: n }), abort.signal);
      upd({ status: 'done' }); deleteDrafts([it.key]);
    } catch (e) {
      const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || e?.status === 0;
      // 통신 끊김·게이트웨이 오류(502~504)는 서버 저장 여부를 알 수 없으므로 대기열로 — 다시 보낼 때 같은 사진이면 서버가 '이미 등록됨'으로 알려 준다
      if ((offline || [502, 503, 504].includes(e?.status)) && work) { await queue(); return; }
      upd({ status: 'error', offline, error: offline ? '네트워크 연결이 끊겼습니다. 연결되면 자동으로 다시 올립니다(사진은 이 화면에 남아 있습니다).' : e.message });
    }
  };
  const uploadAll = async () => {
    for (const it of prepRef.current.filter((x) => x.status === 'ready' || (x.status === 'error' && x.img))) await uploadOne(it);
    const q = prepRef.current.filter((x) => x.status === 'queued').length;
    setPrep((p) => p.filter((x) => x.status !== 'done' && x.status !== 'queued'));
    if (q) setNote(`네트워크 연결이 끊겼습니다. ${q}장을 이 기기 '보낼 사진' 대기열에 넣었습니다. 연결되면 자동으로 보냅니다(상단 '보낼 사진'에서 확인).`);
    if (navigator.onLine !== false) load();
  };
  // 11단계: 대기열에서 이 점검 사진이 올라가면 화면을 새로 읽는다
  const [queued] = useOutbox(store.user.id);
  const myQueued = queued.filter((r) => r.kind === 'inspect' && r.target === String(id));
  const reloadT = useRef(null);
  useEffect(() => {
    const on = (e) => { if (e.detail?.type === 'sent' || e.detail?.type === 'dup') { clearTimeout(reloadT.current); reloadT.current = setTimeout(load, 800); } };
    window.addEventListener(OUTBOX_EVENT, on); return () => { window.removeEventListener(OUTBOX_EVENT, on); clearTimeout(reloadT.current); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  uploadAllRef.current = uploadAll;

  if (err) return <div className="notice warn">{err}</div>;
  if (!data) return <Spinner />;
  const ins = data.inspection; const photos = data.photos; const cur = photos.find((p) => p.id === sel);
  const parts = Math.max(1, Math.ceil(photos.filter((p) => p.state !== '분석 제외').length / 20));
  const reportDl = async (fmt) => { setBusy(fmt); const pt = Math.min(part, parts); try { download(await api.blob('GET', `/api/inspect/${id}/report?format=${fmt}&part=${pt}`), `${ins.title}-점검결과보고서${parts > 1 ? `-${pt}of${parts}` : ''}.${fmt}`); } catch (e) { alert(e.message); } setBusy(''); };
  return (
    <div className="ins-work">
      <PageHead title={ins.title} crumb={`${CRUMB} · 점검 작업`} desc={`${ins.date} · ${ins.type} · ${INSPECT_MODES[ins.mode]} · ${ins.siteName || '사업장 미지정'} · 공유: ${SCOPES[ins.scope]}`}>
        <button className="btn sm" onClick={() => navigate('/inspect')}>목록</button>
        {parts > 1 && <select className="input sm" style={{ width: 150 }} value={Math.min(part, parts)} onChange={(e) => setPart(Number(e.target.value))} aria-label="보고서 나눔" data-testid="ins-report-part">{Array.from({ length: parts }, (_, i) => <option key={i} value={i + 1}>{i + 1}/{parts}부 (사진 {i * 20 + 1}~)</option>)}</select>}
        <button className="btn sm" disabled={!photos.length || !!busy} onClick={() => reportDl('pdf')} data-testid="ins-report-pdf">{busy === 'pdf' ? '만드는 중…' : '점검결과보고서 PDF'}</button>
        <button className="btn sm" disabled={!photos.length || !!busy} onClick={() => reportDl('pptx')} data-testid="ins-report-pptx">{busy === 'pptx' ? '만드는 중…' : 'PPTX'}</button>
      </PageHead>
      {ins.canEdit && <div className="card ins-add"><div className="card-b">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn primary sm" onClick={() => camRef.current.click()} data-testid="ins-camera">📷 촬영</button>
          <button className="btn sm" onClick={() => fileRef.current.click()} data-testid="ins-gallery">사진 선택(여러 장)</button>
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple hidden data-testid="ins-file" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <button className="btn sm" onClick={() => vidRef.current.click()} data-testid="ins-video">영상에서 장면 추출</button>
          <input ref={vidRef} type="file" accept={VIDEO_TYPES} hidden data-testid="ins-video-file" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) setVid({ file: f, every: 2, max: 10, start: '', end: '', dedupe: false }); }} />
          {prep.some((x) => x.img && x.status !== 'done') && <button className="btn sm" onClick={saveDraft} data-testid="ins-draft-save">임시저장(이 기기)</button>}
          {prep.length > 0 && <button className="btn sm primary" onClick={uploadAll} data-testid="ins-upload">{prep.filter((x) => x.status === 'ready').length}장 등록</button>}
          <span className="small muted">촬영 위치(GPS) 정보는 저장하지 않습니다. 최대 {meta?.settings.maxPhotos}장.</span>
        </div>
        {drafts.length > 0 && <div className="notice info small" data-testid="ins-drafts">이 기기에 임시저장한 사진 {drafts.length}장이 있습니다(가림 전 사진, 서버로 보내지 않음).
          <button className="btn xs" style={{ marginLeft: 8 }} onClick={loadDrafts} data-testid="ins-draft-load">불러오기</button> <button className="btn xs ghost" onClick={clearDrafts} data-testid="ins-draft-clear">지우기</button></div>}
        {myQueued.length > 0 && <div className="notice info small" data-testid="ins-queued">이 점검 사진 {myQueued.length}장이 이 기기 대기열에 있습니다{myQueued.some((r) => r.state === 'error') ? ` — 보내지 못한 사진 ${myQueued.filter((r) => r.state === 'error').length}장은 상단 '보낼 사진'에서 확인하세요` : '(연결되면 자동으로 보냄)'}.</div>}
        {note && <div className="small" data-testid="ins-note">{note}</div>}
        {prep.length > 0 && <div className="small muted">임시저장은 이 기기 브라우저에만 7일 보관됩니다. 여러 사람이 쓰는 PC에서는 쓰지 마세요.</div>}
        {prep.map((it) => <PrepItem key={it.key} item={it} onChange={(n) => setPrep((p) => p.map((x) => (x.key === it.key ? n : x)))} onRemove={() => { deleteDrafts([it.key]); setPrep((p) => p.filter((x) => x.key !== it.key)); }} />)}
      </div></div>}
      {ins.canEdit && photos.length > 1 && (() => {
        const ready = photos.filter((p) => !p.analysis && ['분석 대기', '분석 실패'].includes(p.state));
        const needPriv = photos.filter((p) => p.state === '개인정보 검토').length;
        return <div className="row small" style={{ gap: 8, margin: '8px 0', flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn sm" disabled={!ready.length || !meta?.ai.ok} onClick={() => setBatch({ targets: ready, consent: false })} data-testid="ins-batch">분석 대기 {ready.length}장 일괄 분석</button>
          {needPriv > 0 && <span className="muted">개인정보 확인이 필요한 {needPriv}장은 사진마다 확인한 뒤 일괄 분석에 포함됩니다.</span>}
          {!meta?.ai.ok && <span className="muted">{meta?.ai.reason}</span>}
        </div>;
      })()}
      {photos.length > 0 && <InspectUsePanel ins={ins} photos={photos} reload={load} />}
      {photos.length > 0 && <InspectEduPanel ins={ins} photos={photos} reload={load} />}
      {!photos.length ? <Empty icon="📷">등록된 사진이 없습니다.</Empty> : (
        <div className="ins-layout">
          <ThumbStrip ins={ins} photos={photos} sel={sel} setSel={setSel} reload={load} />
          {cur && <PhotoPanel key={`${cur.id}-${cur.analysis?.at || ''}-${cur.analysis?.cached ? 'c' : ''}`} ph={cur} ins={ins} meta={meta} onSaved={load} />}
        </div>
      )}
      {vid && <Modal title="영상에서 점검 장면 추출" onClose={() => { vid.ctl?.abort(); setVid(null); }} footer={<>
        <button className="btn" onClick={() => { vid.ctl?.abort(); setVid(null); }}>{vid.busy ? '중지' : '취소'}</button>
        <button className="btn primary" disabled={vid.busy} onClick={runExtract} data-testid="ins-video-run">{vid.busy ? `추출 중 ${vid.done}/${vid.total || '?'}` : '장면 추출'}</button></>}>
        <div className="small">파일: <b>{vid.file.name}</b> ({Math.round(vid.file.size / 1024 / 1024 * 10) / 10}MB)</div>
        <div className="grid g2" style={{ marginTop: 8 }}>
          <label className="small">추출 간격<select className="input sm" value={vid.every} onChange={(e) => setVid({ ...vid, every: e.target.value })} data-testid="ins-video-every">{[1, 2, 5, 10, 30].map((n) => <option key={n} value={n}>{n}초마다</option>)}</select></label>
          <label className="small">최대 장면 수<select className="input sm" value={vid.max} onChange={(e) => setVid({ ...vid, max: e.target.value })}>{[3, 5, 10, 20].map((n) => <option key={n} value={n}>{n}장</option>)}</select></label>
        </div>
        <ul className="small muted"><li>영상은 이 기기에서만 재생해 장면을 뽑습니다. 영상 파일 자체는 서버나 AI로 보내지 않습니다.</li><li>뽑은 장면은 사진처럼 가림 처리 후 등록하며, 장면 이름에 영상 시각(분:초)이 남습니다.</li><li>MP4(H.264)·WEBM 권장. MOV는 브라우저에 따라 열리지 않을 수 있습니다.</li></ul>
        <div className="grid g2" style={{ marginTop: 8 }}>
          <label className="small">구간 시작(초, 비우면 처음)<input className="input sm" type="number" min="0" step="0.5" value={vid.start} onChange={(e) => setVid({ ...vid, start: e.target.value })} data-testid="ins-video-start" /></label>
          <label className="small">구간 끝(초, 비우면 끝까지)<input className="input sm" type="number" min="0" step="0.5" value={vid.end} onChange={(e) => setVid({ ...vid, end: e.target.value })} data-testid="ins-video-end" /></label>
        </div>
        <label className="small" style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={!!vid.dedupe} onChange={(e) => setVid({ ...vid, dedupe: e.target.checked })} data-testid="ins-video-dedupe" /> 앞 장면과 거의 같은 장면 건너뛰기(움직임이 적은 영상)</label>
        {vid.error && <div className="notice warn small" data-testid="ins-video-error">{vid.error}</div>}
      </Modal>}
      {batch && <Modal title="여러 장 일괄 AI 분석" onClose={() => { if (batch.st) batch.st.stop = true; setBatch(null); }} footer={batch.finished ? <button className="btn primary" onClick={() => setBatch(null)}>닫기</button> : <>
        {batch.running ? <button className="btn" onClick={() => { batch.st.stop = true; }} data-testid="ins-batch-cancel">남은 사진 취소</button> : <button className="btn" onClick={() => setBatch(null)}>취소</button>}
        {!batch.running && <button className="btn primary" disabled={!batch.consent} onClick={() => runBatch(batch.targets)} data-testid="ins-batch-run">동의하고 {batch.targets.length}장 분석</button>}</>}>
        {!batch.running && !batch.finished && <>
          <div className="small">개인정보 확인(또는 가림)이 끝난 사진 <b>{batch.targets.length}장</b>을 2장씩 차례로 Google Gemini API로 보냅니다. 원본은 보내지 않습니다.</div>
          <EstimateBox ids={batch.targets.map((p) => p.id)} />
          <div className="ins-batch-thumbs">{batch.targets.slice(0, 12).map((p) => <BatchThumb key={p.id} p={p} />)}{batch.targets.length > 12 && <span className="small muted">외 {batch.targets.length - 12}장</span>}</div>
          <ul className="small"><li>사진 1장마다 무료 사용량 1건이 차감됩니다{meta?.ai.max ? ` (오늘 ${meta.ai.used ?? 0}/${meta.ai.max}건 사용, 남은 ${Math.max(0, meta.ai.max - (meta.ai.used ?? 0))}건)` : ''}. 같은 사진은 저장된 결과를 다시 씁니다.</li>
            {meta?.ai.max && batch.targets.length > meta.ai.max - (meta.ai.used ?? 0) && <li className="warn-text">오늘 남은 한도보다 사진이 많습니다. 한도에 닿으면 나머지는 분석하지 않고 멈춥니다.</li>}
            <li>도중에 '남은 사진 취소'로 멈출 수 있고, 실패한 사진은 결과 없이 '분석 실패'로 남습니다.</li></ul>
          <label className="small"><input type="checkbox" checked={batch.consent} onChange={(e) => setBatch({ ...batch, consent: e.target.checked })} data-testid="ins-batch-consent" /> 위 사진 전송에 동의합니다.</label>
        </>}
        {(batch.running || batch.finished) && <div data-testid="ins-batch-progress">
          <progress max={batch.total} value={batch.done} style={{ width: '100%' }} />
          <div className="small">{batch.done}/{batch.total} 처리 · 분석 {batch.res.ok} · 저장 결과 재사용 {batch.res.cached} · 실패 {batch.res.fail}{batch.finished && batch.res.skipped ? ` · 진행 안 함 ${batch.res.skipped}` : ''}</div>
          {batch.res.stopReason && <div className="notice warn small">멈춤: {batch.res.stopReason}</div>}
          {batch.finished && batch.res.errors.length > 0 && <details className="small"><summary>실패 내용 {batch.res.errors.length}건</summary><ul>{batch.res.errors.slice(0, 20).map((x, i) => <li key={i}>{x}</li>)}</ul></details>}
          {batch.finished && <div className="small" data-testid="ins-batch-done">일괄 분석을 마쳤습니다. 각 사진의 결과를 검토해 주세요.</div>}
        </div>}
      </Modal>}
    </div>
  );
}
// 10단계: 사진 목록 — 끌어 옮기기·위아래 단추로 순서 바꾸기, 여러 장 골라 같은 설명 넣기
function ThumbStrip({ ins, photos, sel, setSel, reload }) {
  const [order, setOrder] = useState(null); // 옮기는 중 임시 순서(id 배열)
  const [drag, setDrag] = useState(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const [pick, setPick] = useState(null); // null | Set(id) — 공통 설명 고르기
  const [text, setText] = useState(''); const [mode, setMode] = useState('replace');
  const ids = order || photos.map((p) => p.id); const byId = new Map(photos.map((p) => [p.id, p]));
  const list = ids.map((x) => byId.get(x)).filter(Boolean);
  const canMove = ins.canEdit && photos.length > 1 && !pick;
  const saveOrder = async (next) => {
    if (next.join() === photos.map((p) => p.id).join()) { setOrder(null); return; }
    setOrder(next); setBusy(true); setMsg('');
    try { await api.put(`/api/inspect/${ins.id}/photo-order`, { ids: next }); await reload(); setMsg('사진 순서를 저장했습니다. 보고서·결과물도 이 순서로 나옵니다.'); }
    catch (e) { setMsg(e.message); await reload(); }
    setOrder(null); setBusy(false);
  };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= ids.length) return; const n = [...ids]; [n[i], n[j]] = [n[j], n[i]]; saveOrder(n); };
  const applyNote = async () => {
    setBusy(true); setMsg('');
    try { const r = await api.post(`/api/inspect/${ins.id}/photo-note`, { ids: [...pick], note: text, mode }); await reload(); setMsg(`${pick.size}장 중 ${r.changed}장의 설명을 바꿨습니다.${r.truncated ? ' 500자를 넘는 설명은 잘렸습니다.' : ''}`); setPick(null); setText(''); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <aside className="ins-thumbs" aria-label="사진 목록" data-testid="ins-thumbs">
      {ins.canEdit && photos.length > 0 && <div className="ins-thumbs-tools">
        {!pick ? <button className="btn xs" onClick={() => { setPick(new Set()); setMsg(''); }} data-testid="ins-pick">여러 사진 설명 넣기</button> : <div className="ins-pick-box" data-testid="ins-pick-box">
          <div className="small"><b>{pick.size}장</b> 고름 <button className="btn xs ghost" onClick={() => setPick(new Set(photos.map((p) => p.id)))} data-testid="ins-pick-all">전체</button><button className="btn xs ghost" onClick={() => setPick(new Set())}>해제</button></div>
          <textarea className="input sm" rows={2} maxLength={500} placeholder="고른 사진에 넣을 설명(예: 2호기 배치플랜트 상부)" value={text} onChange={(e) => setText(e.target.value)} data-testid="ins-pick-text" />
          <div className="small row" style={{ gap: 8 }}><label><input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} /> 바꾸기</label><label><input type="radio" checked={mode === 'append'} onChange={() => setMode('append')} data-testid="ins-pick-append" /> 뒤에 덧붙이기</label></div>
          {mode === 'replace' && !text.trim() && pick.size > 0 && <div className="small muted">설명을 비우고 바꾸면 고른 사진의 설명이 지워집니다.</div>}
          <div className="row" style={{ gap: 4 }}><button className="btn xs primary" disabled={busy || !pick.size || (mode === 'append' && !text.trim())} onClick={applyNote} data-testid="ins-pick-apply">{pick.size}장에 적용</button><button className="btn xs" onClick={() => setPick(null)}>닫기</button></div>
        </div>}
        {canMove && <div className="small muted">끌어 놓거나 ▲▼로 순서를 바꿉니다.</div>}
      </div>}
      {msg && <div className="small" role="status" data-testid="ins-thumbs-msg">{msg}</div>}
      {list.map((p, i) => (
        <div key={p.id} className={`ins-thumb-wrap${drag === p.id ? ' dragging' : ''}`} data-pid={p.id}
          draggable={canMove && !busy} onDragStart={(e) => { setDrag(p.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); }}
          onDragOver={(e) => { if (!drag || drag === p.id) return; e.preventDefault(); const n = ids.filter((x) => x !== drag); n.splice(n.indexOf(p.id) + (ids.indexOf(drag) < ids.indexOf(p.id) ? 1 : 0), 0, drag); setOrder(n); }}
          onDrop={(e) => { e.preventDefault(); }} onDragEnd={() => { const n = order; setDrag(null); if (n) saveOrder(n); }}>
          {pick && <label className="ins-pick-chk"><input type="checkbox" checked={pick.has(p.id)} onChange={(e) => { const n = new Set(pick); if (e.target.checked) n.add(p.id); else n.delete(p.id); setPick(n); }} aria-label={`${p.name} 고르기`} data-testid="ins-pick-chk" /></label>}
          <Thumb p={p} i={i} on={p.id === sel} onClick={() => (pick ? setPick((s0) => { const n = new Set(s0); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; }) : setSel(p.id))} />
          {canMove && <span className="ins-thumb-move"><button className="btn xs" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`${p.name} 앞으로`} data-testid="ins-move-up">▲</button><button className="btn xs" disabled={busy || i === list.length - 1} onClick={() => move(i, 1)} aria-label={`${p.name} 뒤로`} data-testid="ins-move-down">▼</button></span>}
        </div>
      ))}
    </aside>
  );
}
function Thumb({ p, i, on, onClick }) {
  const src = useAuthImage(`/api/inspect/photos/${p.id}/image?kind=thumb`);
  return (
    <button className={`ins-thumb ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on} data-testid="ins-thumb">
      {src ? <img src={src} alt="" /> : <div className="ins-thumb-ph" />}
      <span className="small">{i + 1}. {p.source === 'video' ? '🎞 ' : ''}{p.name}</span><span className="small muted">{p.state}{p.hazards.length ? ` · ${p.hazards.length}건` : ''}</span>{p.note && <span className="small muted ins-thumb-note" data-testid="ins-thumb-note">{p.note}</span>}
    </button>
  );
}
function BatchThumb({ p }) { const src = useAuthImage(`/api/inspect/photos/${p.id}/image?kind=thumb`); return src ? <img src={src} alt={p.name} title={p.name} /> : <span className="ins-thumb-ph" />; }

// ───────── 7-P 사진 자료실 ─────────
export function InspectLibrary() {
  const [f, setF] = useState({ q: '', category: '', priority: '', state: '', industry: '', source: '', hazard: '', from: '', to: '' }); const [page, setPage] = useState(1);
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  const load = (pg = page) => { setD(null); api.get(`/api/inspect/library?${new URLSearchParams({ ...f, page: pg })}`).then(setD).catch((e) => setErr(e.message)); };
  useEffect(() => { setPage(1); load(1); }, [f.category, f.priority, f.state, f.industry, f.source, f.hazard, f.from, f.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const sel = (k, label, opts) => <select className="input sm" style={{ maxWidth: 170 }} value={f[k]} onChange={set(k)} aria-label={label}><option value="">{label}</option>{opts.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>))}</select>;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.size)) : 1;
  return (
    <div>
      <PageHead title="사진 자료실" crumb={CRUMB} desc="볼 수 있는 점검의 사진을 위험요인·우선순위·상태로 찾아봅니다. 사진을 누르면 해당 점검으로 이동합니다." />
      <PeriodOutputs />
      {err && <div className="notice warn">{err}</div>}
      <div className="card"><div className="card-b">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <input className="input sm" style={{ maxWidth: 220 }} placeholder="사진·점검·위험요인 이름 검색" value={f.q} onChange={set('q')} onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load(1))} data-testid="lib-q" />
          {sel('category', '전체 위험 항목', HAZARD_ITEMS)}
          {sel('priority', '전체 우선순위', PRIORITY_KEYS.filter((k) => k !== 'good').map((k) => [k, PRIORITY[k].label]))}
          {sel('state', '전체 상태', ['개인정보 검토', '분석 대기', '분석 완료', '분석 실패', '사용자 검토 완료', '분석 제외'])}
          {sel('industry', '전체 업종', INDUSTRIES)}
          {sel('source', '사진·영상 장면', [['photo', '사진'], ['video', '영상 장면']])}
          {sel('hazard', '위험요인 유무', [['1', '위험요인 있음'], ['0', '위험요인 없음']])}
          <input type="date" className="input sm" style={{ maxWidth: 150 }} value={f.from} onChange={set('from')} aria-label="시작일" />
          <input type="date" className="input sm" style={{ maxWidth: 150 }} value={f.to} onChange={set('to')} aria-label="종료일" />
          <button className="btn sm" onClick={() => { setPage(1); load(1); }}>조회</button>
        </div>
        {!d ? <Spinner /> : <>
          <div className="small muted" style={{ margin: '8px 0' }} data-testid="lib-total">사진 {d.total}장{f.state === '분석 제외' ? '' : ' (분석 제외 사진은 상태에서 고르면 보입니다)'}</div>
          {!d.items.length ? <Empty icon="🖼">조건에 맞는 사진이 없습니다.</Empty> : <div className="ins-lib" data-testid="lib-grid">{d.items.map((x) => <LibCard key={x.id} x={x} />)}</div>}
          {pages > 1 && <div className="row" style={{ gap: 6, marginTop: 10, justifyContent: 'center' }}>
            <button className="btn xs" disabled={page <= 1} onClick={() => { setPage(page - 1); load(page - 1); }}>이전</button><span className="small">{page}/{pages}</span>
            <button className="btn xs" disabled={page >= pages} onClick={() => { setPage(page + 1); load(page + 1); }} data-testid="lib-next">다음</button></div>}
        </>}
      </div></div>
    </div>
  );
}
function LibCard({ x }) {
  const src = useAuthImage(`/api/inspect/photos/${x.id}/image?kind=thumb`);
  const go = () => navigate(`/inspect/${x.inspection.id}?photo=${x.id}`);
  return (
    <button className="ins-lib-card" onClick={go} data-testid="lib-card">
      {src ? <img src={src} alt="" /> : <div className="ins-thumb-ph" />}
      <div className="small"><b>{x.source === 'video' ? `🎞 ${x.name}` : x.name}</b></div>
      <div className="small muted">{x.inspection.title} · {x.inspection.date}</div>
      <div className="row small" style={{ gap: 4, flexWrap: 'wrap' }}><Badge v={x.state} cls="gray" />{x.top && <PriorityBadge p={x.top} />}{x.hazardCount > 0 && <span>{x.hazardCount}건</span>}{x.mock && <Badge v="모의" cls="gray" />}</div>
    </button>
  );
}

const SHAPES = { rect: '사각형', circle: '원', highlight: '강조' }; const POLY_LABEL = '손그림';
const lines = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);

function PhotoPanel({ ph, ins, meta, onSaved }) {
  const src = useAuthImage(`/api/inspect/photos/${ph.id}/image`);
  // 위험요인(hz)과 자유 표시(notes)를 한 문서로 묶어 실행취소·다시 실행
  const [doc, setDoc] = useState({ hz: ph.hazards, notes: ph.notes || [] }); const [hist, setHist] = useState({ past: [], future: [] });
  const hz = doc.hz; const notes = doc.notes;
  const [active, setActive] = useState(null); const [overlay, setOverlay] = useState(true); const [open, setOpen] = useState(null);
  const [tool, setTool] = useState(null); // null | 'box' | 'arrow' | 'line' | 'text' | 위험요인 인덱스(위치 지정)
  const [noteText, setNoteText] = useState(''); const [noteColor, setNoteColor] = useState('#d92d20');
  const [zoom, setZoom] = useState(1); const [rot, setRot] = useState(0);
  const [consent, setConsent] = useState(false); const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(''); const [msg, setMsg] = useState('');
  const dirty = JSON.stringify(hz) !== JSON.stringify(ph.hazards) || JSON.stringify(notes) !== JSON.stringify(ph.notes || []);
  const box = useRef(null);
  const commit = (next) => { setHist({ past: [...hist.past, doc].slice(-50), future: [] }); setDoc({ ...doc, ...next }); };
  const undo = () => { if (!hist.past.length) return; setHist({ past: hist.past.slice(0, -1), future: [doc, ...hist.future] }); setDoc(hist.past[hist.past.length - 1]); };
  const redo = () => { if (!hist.future.length) return; setHist({ past: [...hist.past, doc], future: hist.future.slice(1) }); setDoc(hist.future[0]); };
  const freeTool = tool === 'free' || (typeof tool === 'string' && tool.startsWith('f:'));
  const canDraw = tool !== null && ins.canEdit && rot === 0 && (tool !== 'text' || noteText.trim());
  const free = useFreeDraw(box, (pts, b) => {
    if (tool === 'free') commit({ hz: [...hz, { name: '사용자 추가 위험요인', priority: 'check', box: b, pts, located: true, shape: 'poly', source: 'user', review: '추가 위험요인 발견', fieldChecks: [], category: '기타 사용자 지정 항목' }] });
    else { const k = Number(tool.slice(2)); commit({ hz: hz.map((h, i) => (i === k ? { ...h, box: b, pts, located: true, shape: 'poly' } : h)) }); }
    setTool(null); setMsg('');
  }, canDraw && freeTool, () => setMsg('그린 영역이 너무 작거나 납작합니다. 위험부위 둘레를 크게 따라 그려 주세요.'));
  const rectDraw = useDrawBox(box, (b, ln) => {
    if (tool === 'text') commit({ notes: [...notes, { kind: 'text', x1: ln.x1, y1: ln.y1, x2: ln.x1, y2: ln.y1, text: noteText.trim(), color: noteColor }] });
    else if (tool === 'arrow' || tool === 'line') { if (Math.hypot(ln.x2 - ln.x1, ln.y2 - ln.y1) > 15) commit({ notes: [...notes, { kind: tool, ...ln, text: '', color: noteColor }] }); }
    else if (b.w > 8 && b.h > 8) {
      if (tool === 'box') commit({ hz: [...hz, { name: '사용자 추가 위험요인', priority: 'check', box: b, located: true, shape: 'rect', source: 'user', review: '추가 위험요인 발견', fieldChecks: [], category: '기타 사용자 지정 항목' }] });
      else commit({ hz: hz.map((h, i) => { if (i !== tool) return h; const { pts: _p, ...rest } = h; return { ...rest, box: b, located: true, shape: h.shape && h.shape !== 'poly' ? h.shape : 'rect' }; }) });
    }
    if (tool !== 'text' && tool !== 'arrow' && tool !== 'line') setTool(null);
  }, canDraw && !freeTool, { point: tool === 'text' });
  const { draft, handlers } = freeTool ? { draft: null, handlers: free.handlers } : rectDraw;
  const upd = (i, patch) => commit({ hz: hz.map((h, k) => (k === i ? { ...h, ...patch } : h)) });
  const save = async (complete) => {
    setBusy('save'); setMsg('');
    try {
      const r = await api.put(`/api/inspect/photos/${ph.id}/hazards`, { hazards: hz.map((h, i) => ({ ...h, aiNo: h.source === 'ai' ? (h.aiNo || h.no) : null, no: i + 1 })), notes, review: complete ? (dirty ? '일부 수정' : '확인됨') : ph.review, complete });
      setDoc({ hz: r.photo.hazards, notes: r.photo.notes || [] }); setHist({ past: [], future: [] });
      setMsg(complete ? '검토 완료로 저장했습니다.' : '저장했습니다.'); onSaved();
    } catch (e) { setMsg(e.message); }
    setBusy('');
  };
  const privacyOk = async () => { try { await api.post(`/api/inspect/photos/${ph.id}/privacy-ok`); onSaved(); } catch (e) { alert(e.message); } };
  const analyze = async () => {
    setBusy('ai'); setMsg('');
    try { const r = await api.post(`/api/inspect/photos/${ph.id}/analyze`, { consent: true }); setAsk(false); setMsg(r.cached ? '같은 사진의 저장된 분석 결과를 다시 사용했습니다(AI 호출 없음).' : 'AI 분석을 마쳤습니다. 결과를 검토해 주세요.'); onSaved(); }
    catch (e) { setMsg(e.message); setAsk(false); onSaved(); }
    setBusy('');
  };
  const dl = async (fmt) => { try { download(await api.blob('GET', `/api/inspect/photos/${ph.id}/image?kind=annotated&format=${fmt}`), `${ph.name}-표시본.${fmt}`); } catch (e) { alert(e.message); } };
  const needPrivacy = !ph.masked && ph.state === '개인정보 검토';
  const a = ph.analysis;
  const sideways = rot % 180 !== 0;
  const toolBtn = (k, label, tid) => <button className={`btn xs ${tool === k ? 'primary' : ''}`} onClick={() => setTool(tool === k ? null : k)} disabled={rot !== 0} aria-pressed={tool === k} data-testid={tid}>{label}</button>;
  return (
    <>
      <section className="ins-center">
        <div className="ins-tools row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <label className="small"><input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} data-testid="ins-overlay" /> 분석 표시 보기</label>
          {ins.canEdit && <>
            {toolBtn('box', '+ 위험부위(드래그)', 'ins-add-box')}{toolBtn('free', '+ 위험부위(손그림)', 'ins-add-free')}
            {toolBtn('arrow', '화살표', 'ins-tool-arrow')}{toolBtn('line', '선', 'ins-tool-line')}{toolBtn('text', '글자', 'ins-tool-text')}
            {(tool === 'text' || tool === 'arrow' || tool === 'line') && <>
              {tool === 'text' && <input className="input sm" style={{ width: 140 }} placeholder="표시할 글자 입력 후 사진 클릭" value={noteText} onChange={(e) => setNoteText(e.target.value)} data-testid="ins-note-text" />}
              <select className="input sm" style={{ width: 78 }} value={noteColor} onChange={(e) => setNoteColor(e.target.value)} aria-label="표시 색"><option value="#d92d20">빨강</option><option value="#f79009">주황</option><option value="#1d4ed8">파랑</option><option value="#111111">검정</option></select>
            </>}
            <button className="btn xs" onClick={undo} disabled={!hist.past.length} aria-label="실행 취소">↶ 취소</button>
            <button className="btn xs" onClick={redo} disabled={!hist.future.length} aria-label="다시 실행">↷ 다시</button>
          </>}
          <span className="row" style={{ gap: 2 }}>
            <button className="btn xs" onClick={() => setZoom(Math.max(1, zoom - 0.5))} disabled={zoom <= 1} aria-label="축소">－</button>
            <span className="small" data-testid="ins-zoom">{Math.round(zoom * 100)}%</span>
            <button className="btn xs" onClick={() => setZoom(Math.min(3, zoom + 0.5))} disabled={zoom >= 3} aria-label="확대">＋</button>
            <button className="btn xs" onClick={() => { setRot((rot + 90) % 360); setTool(null); }} aria-label="90도 회전" data-testid="ins-rotate">⟳ 회전</button>
          </span>
          <button className="btn xs" onClick={() => dl('png')} disabled={!ph.hazards.length && !(ph.notes || []).length}>표시본 PNG</button>
          <button className="btn xs" onClick={() => dl('jpg')} disabled={!ph.hazards.length && !(ph.notes || []).length} data-testid="ins-dl-jpg">JPG</button>
        </div>
        {freeTool && <div className="small muted" data-testid="ins-free-help">사진 위를 누른 채 위험부위 둘레를 따라 그린 뒤 손을 떼면 닫힌 영역으로 저장됩니다(처음과 끝을 자동으로 잇습니다).</div>}
        {rot !== 0 && <div className="small muted">회전 보기 중({rot}°): 표시 위치는 사진 기준으로 그대로 유지됩니다. 그리기는 회전을 0°로 되돌린 뒤 할 수 있습니다.</div>}
        <div className="ins-zoom">
          <div className={`ins-rot ${sideways ? 'side' : ''}`} style={{ width: `${zoom * 100}%`, aspectRatio: sideways ? `${ph.height} / ${ph.width}` : `${ph.width} / ${ph.height}` }}>
            <div className="ins-stage" ref={box} {...handlers} data-testid="ins-stage"
              style={{ cursor: canDraw ? 'crosshair' : 'default', ...(sideways ? { width: `${(ph.width / ph.height) * 100}%` } : {}), transform: rot ? `translate(-50%, -50%) rotate(${rot}deg)` : undefined, ...(rot ? { position: 'absolute', left: '50%', top: '50%' } : {}), aspectRatio: `${ph.width} / ${ph.height}` }}>
              {src ? <img src={src} alt={`점검 사진 ${ph.name}`} draggable={false} /> : <Spinner />}
              {overlay && hz.map((h, i) => h.box && (
                <button key={i} className={`ins-box ${active === i ? 'on' : ''} ${h.shape === 'circle' ? 'circle' : ''} ${h.shape === 'highlight' ? 'hl' : ''} ${h.shape === 'poly' && h.pts ? 'poly' : ''}`} style={{ '--c': (PRIORITY[h.priority] || PRIORITY.unknown).color, left: `${h.box.x / 10}%`, top: `${h.box.y / 10}%`, width: `${h.box.w / 10}%`, height: `${h.box.h / 10}%` }}
                  onClick={(e) => { e.stopPropagation(); setActive(i); document.getElementById(`ins-hz-${i}`)?.scrollIntoView({ block: 'nearest' }); }} aria-label={`${i + 1}번 ${h.name}`} data-testid="ins-box">
                  <span className="ins-no">{i + 1}</span>
                </button>
              ))}
              {overlay && <svg className="ins-notes" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
                <defs>{['#d92d20', '#f79009', '#1d4ed8', '#111111'].map((c) => <marker key={c} id={`ah${c.slice(1)}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={c} /></marker>)}</defs>
                {notes.filter((n) => n.kind !== 'text').map((n, i) => <line key={i} x1={n.x1} y1={n.y1} x2={n.x2} y2={n.y2} stroke={n.color} strokeWidth="6" vectorEffect="non-scaling-stroke" markerEnd={n.kind === 'arrow' ? `url(#ah${n.color.slice(1)})` : undefined} data-testid="ins-note-line" />)}
                {hz.map((h, i) => h.shape === 'poly' && h.pts && <polygon key={`p${i}`} points={h.pts.map((p) => `${p.x},${p.y}`).join(' ')} fill={(PRIORITY[h.priority] || PRIORITY.unknown).color} fillOpacity={active === i ? 0.3 : 0.16} stroke={(PRIORITY[h.priority] || PRIORITY.unknown).color} strokeWidth={active === i ? 6 : 4} strokeLinejoin="round" vectorEffect="non-scaling-stroke" data-testid="ins-poly" />)}
                {free.draft && <polyline points={free.draft.map((p) => p.join(',')).join(' ')} fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" data-testid="ins-free-draft" />}
                {draft && (tool === 'arrow' || tool === 'line') && <line x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2} stroke={noteColor} strokeWidth="4" strokeDasharray="8 6" vectorEffect="non-scaling-stroke" />}
              </svg>}
              {overlay && notes.filter((n) => n.kind === 'text').map((n, i) => <span key={i} className="ins-note-text" style={{ left: `${n.x1 / 10}%`, top: `${n.y1 / 10}%`, color: n.color, borderColor: n.color }} data-testid="ins-note-label">{n.text}</span>)}
              {draft && tool !== 'arrow' && tool !== 'line' && tool !== 'text' && <div className="ins-box draft" style={{ left: `${draft.x / 10}%`, top: `${draft.y / 10}%`, width: `${draft.w / 10}%`, height: `${draft.h / 10}%` }} />}
            </div>
          </div>
        </div>
        <div className="small muted">{ph.width}×{ph.height} · 위치정보 제거됨{ph.masked ? ` · 가림 ${ph.masks.length}곳 반영` : ''}{(ph.qualityFlags || []).length ? ` · 사진 품질: ${ph.qualityFlags.join(', ')} → 추가 확인 필요` : ''}</div>
        {notes.length > 0 && <div className="small" data-testid="ins-notes-list">자유 표시: {notes.map((n, i) => <span key={i} className="chip" style={{ marginRight: 4 }}>{NOTE_KINDS[n.kind]}{n.text ? ` "${n.text}"` : ''}{ins.canEdit && <button onClick={() => commit({ notes: notes.filter((_, k) => k !== i) })} aria-label="표시 삭제">×</button>}</span>)}</div>}
      </section>
      <section className="ins-right">
        <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><b>{ph.name}</b><Badge v={ph.state} /><SourceBadge analysis={a} />{ph.review && <Badge v={`검토: ${ph.review}`} cls="gray" />}</div>
        {ph.note && <div className="small muted">설명: {ph.note}</div>}
        {(ins.canEdit || (ph.voices || []).length > 0) && <details className="ins-voice" open={(ph.voices || []).length > 0} data-testid="ins-voice">
          <summary className="small"><b>음성 메모</b> {(ph.voices || []).length ? `${ph.voices.length}개` : ''}</summary>
          <VoiceMemos voices={ph.voices || []} max={5} canEdit={ins.canEdit} testid="ins-voices"
            upload={(fd) => api.post(`/api/inspect/photos/${ph.id}/voice`, fd)} del={(vid) => api.del(`/api/inspect/photos/${ph.id}/voice/${vid}`)}
            fileUrl={(vid) => `/api/inspect/photos/${ph.id}/voice/${vid}`} onChange={() => onSaved()} />
        </details>}
        {ph.error && ph.state === '분석 실패' && <div className="notice warn small">분석 실패: {ph.error} — 결과를 만들지 않았습니다. 잠시 후 다시 시도하세요.</div>}
        {ins.canEdit && needPrivacy && <div className="notice warn small" data-testid="ins-privacy">개인정보(얼굴·차량번호·이름표 등)가 사진에 없는지 확인하세요. 가릴 부분이 있으면 사진을 빼고 가림 영역을 그려 다시 등록하세요.
          <div><button className="btn xs primary" onClick={privacyOk} data-testid="ins-privacy-ok">확인함(가릴 것 없음)</button></div></div>}
        {ins.canEdit && !needPrivacy && ph.state !== '분석 제외' && <div className="row" style={{ gap: 6 }}>
          <button className="btn sm primary" disabled={!meta?.ai.ok || busy === 'ai'} onClick={() => { setConsent(false); setAsk(true); }} title={meta?.ai.ok ? '' : meta?.ai.reason} data-testid="ins-analyze">{busy === 'ai' ? <>분석 중… <Spinner /></> : a ? 'AI 다시 분석' : 'AI 분석'}</button>
          {!meta?.ai.ok && <span className="small muted">{meta?.ai.reason}</span>}
        </div>}
        {msg && <div className="notice info small" data-testid="ins-msg">{msg}</div>}
        {a && <div className="small ins-facts">
          {a.sceneFacts?.length > 0 && <div><b>사진에서 확인된 사실</b><ul>{a.sceneFacts.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          {!hz.length && <div className="notice warn small">{a.noHazardNote || '위험요인을 특정하지 못했습니다. 안전 판정이 아닙니다.'}</div>}
        </div>}
        <div className="ins-hz-list" data-testid="ins-hz-list">
          {hz.map((h, i) => (
            <div key={i} id={`ins-hz-${i}`} className={`ins-hz ${active === i ? 'on' : ''}`} onClick={() => setActive(i)} style={{ '--c': (PRIORITY[h.priority] || PRIORITY.unknown).color }} data-testid="ins-hz">
              <div className="row" style={{ gap: 6, alignItems: 'center' }}><span className="ins-no static">{i + 1}</span>
                {ins.canEdit ? <input className="input sm grow" value={h.name} onChange={(e) => upd(i, { name: e.target.value })} aria-label="위험요인 명칭" /> : <b className="grow">{h.name}</b>}
                {h.source === 'user' ? <Badge v="사용자 추가" cls="gray" /> : h.edited ? <Badge v="수정됨" cls="gray" /> : null}
              </div>
              <div className="row small" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                {ins.canEdit ? <select className="input sm" style={{ width: 170 }} value={h.priority} onChange={(e) => upd(i, { priority: e.target.value })} aria-label="점검 우선순위">{PRIORITY_KEYS.map((k) => <option key={k} value={k}>{PRIORITY[k].mark} {PRIORITY[k].label}</option>)}</select> : <PriorityBadge p={h.priority} />}
                {ins.canEdit && <select className="input sm" style={{ width: 150 }} value={h.review || '미검토'} onChange={(e) => upd(i, { review: e.target.value })} aria-label="검토 상태">{REVIEW_STATES.map((k) => <option key={k}>{k}</option>)}</select>}
                {!h.box && <Badge v="위치 미확정" cls="orange" />}
                <span className="muted">{h.category}</span>
              </div>
              {h.fact && <div className="small">확인된 사실: {h.fact}</div>}
              {(h.accidentType || h.scenario) && <div className="small">예상 사고: {[h.accidentType, h.scenario].filter(Boolean).join(' — ')}</div>}
              {ins.canEdit ? <input className="input sm" value={h.improvement || ''} onChange={(e) => upd(i, { improvement: e.target.value })} placeholder="개선 검토 내용" aria-label="개선 검토" style={{ marginTop: 4 }} /> : h.improvement && <div className="small">개선 검토: {h.improvement}</div>}
              {(h.fieldChecks || []).length > 0 && <div className="small muted">현장 확인: {h.fieldChecks.join(' · ')}</div>}
              {ins.canEdit && open === i && <div className="ins-hz-detail" onClick={(e) => e.stopPropagation()} data-testid="ins-hz-detail">
                <label className="small">분석 항목<select className="input sm" value={h.category || '기타 사용자 지정 항목'} onChange={(e) => upd(i, { category: e.target.value })}>{HAZARD_ITEMS.map((k) => <option key={k}>{k}</option>)}</select></label>
                <label className="small">사진에서 확인된 사실<textarea className="input sm" rows={2} value={h.fact || ''} onChange={(e) => upd(i, { fact: e.target.value })} /></label>
                <div className="grid g2">
                  <label className="small">예상 재해형태<input className="input sm" value={h.accidentType || ''} onChange={(e) => upd(i, { accidentType: e.target.value })} /></label>
                  <label className="small">위치 설명<input className="input sm" value={h.location || ''} onChange={(e) => upd(i, { location: e.target.value })} /></label>
                </div>
                <label className="small">사고 발생 가능 상황<textarea className="input sm" rows={2} value={h.scenario || ''} onChange={(e) => upd(i, { scenario: e.target.value })} /></label>
                <label className="small">현장 확인사항(줄마다 하나)<textarea className="input sm" rows={2} value={(h.fieldChecks || []).join('\n')} onChange={(e) => upd(i, { fieldChecks: lines(e.target.value) })} data-testid="ins-hz-fieldchecks" /></label>
                <label className="small"><input type="checkbox" checked={!!h.moreShots} onChange={(e) => upd(i, { moreShots: e.target.checked })} /> 추가 촬영 필요</label>
              </div>}
              {ins.canEdit && <div className="row" style={{ gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                <button className="btn xs" onClick={(e) => { e.stopPropagation(); setOpen(open === i ? null : i); }} data-testid="ins-hz-more">{open === i ? '상세 닫기' : '상세 수정'}</button>
                <button className="btn xs" onClick={(e) => { e.stopPropagation(); setRot(0); setTool(i); }}>{h.box ? '위치 다시 지정' : '위치 지정'}</button>
                <button className="btn xs" onClick={(e) => { e.stopPropagation(); setRot(0); setTool(`f:${i}`); }} data-testid="ins-hz-free">손그림으로 지정</button>
                {h.box && <select className="input sm" style={{ width: 80 }} value={h.shape || 'rect'} onChange={(e) => upd(i, { shape: e.target.value })} aria-label="표시 모양" data-testid="ins-hz-shape">{Object.entries(SHAPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}{h.pts && <option value="poly">{POLY_LABEL}</option>}</select>}
                <button className="btn xs ghost" onClick={() => commit({ hz: hz.filter((_, k) => k !== i) })} data-testid="ins-hz-del">삭제</button>
                {h.hid && h.priority !== 'good' && (ph.hazards || []).some((x) => x.hid === h.hid) && <button className="btn xs" title="개선 후 사진을 올려 개선 전과 비교·검토합니다(7.5)" onClick={async (e) => { e.stopPropagation(); if (dirty) { alert('위험요인 변경 내용을 먼저 저장하세요.'); return; } try { const r = await api.post('/api/improve', { photoId: ph.id, hid: h.hid }); navigate(`/inspect/improve/${r.item.id}`); } catch (er) { alert(er.message); } }} data-testid="ins-hz-improve">개선 전후 검토</button>}
              </div>}
            </div>
          ))}
        </div>
        {a && (a.fieldChecks?.length > 0 || a.cannotJudge?.length > 0 || a.templateField?.length > 0) && <div className="small ins-facts">
          {a.fieldChecks?.length > 0 && <div><b>현장 확인 필요</b><ul>{a.fieldChecks.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          {a.cannotJudge?.length > 0 && <div><b>사진만으로 판단 불가</b><ul>{a.cannotJudge.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          {a.templateField?.length > 0 && <div data-testid="ins-tpl-field"><b>업종 템플릿 현장 확인 항목({a.templateName})</b><ul>{a.templateField.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        </div>}
        <div className="small muted">위험 수준은 점검 우선순위이며 위험성평가 점수가 아닙니다. AI는 법령 위반·설비 안전성·최종 위험성을 판정하지 않습니다.</div>
      </section>
      {ins.canEdit && <div className="ins-bottom">
        <span className="small muted">{dirty ? '저장하지 않은 수정이 있습니다.' : ''}</span>
        <button className="btn sm" disabled={!dirty || !!busy} onClick={() => save(false)} data-testid="ins-save">저장</button>
        <button className="btn sm primary" disabled={!!busy || (!a && !hz.length)} onClick={() => save(true)} data-testid="ins-complete">검토 완료</button>
      </div>}
      {ask && <Modal title="외부 AI로 사진 보내기 확인" onClose={() => setAsk(false)} footer={<>
        <button className="btn" onClick={() => setAsk(false)}>취소</button>
        <button className="btn primary" disabled={!consent || busy === 'ai'} onClick={analyze} data-testid="ins-consent-send">{busy === 'ai' ? '분석 중…' : '동의하고 분석'}</button></>}>
        <div className="small">아래 사진(가림 반영·위치정보 제거본)과 점검유형·업종·사진 설명이 Google Gemini API로 전송됩니다. 원본 사진은 보내지 않습니다.</div>
        {src && <img src={src} alt="전송될 사진" style={{ width: '100%', maxHeight: 320, objectFit: 'contain', margin: '8px 0', background: '#000' }} />}
        <ul className="small"><li>무료 사용량에서 1건이 차감됩니다{meta?.ai.max ? ` (오늘 ${meta.ai.used ?? 0}/${meta.ai.max}건)` : ''}. 같은 사진은 저장된 결과를 다시 씁니다.</li><li>회사 기밀·개인정보가 보이면 취소하고 가림 처리 후 다시 등록하세요.</li><li>AI 결과는 초안이며 법적 판정이나 최종 위험성평가가 아닙니다.</li></ul>
        <label className="small"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="ins-consent" /> 위 내용을 확인했고 사진 전송에 동의합니다.</label>
      </Modal>}
    </>
  );
}

export function InspectWorkRoute() {
  const { path } = useRoute(); const id = path.split('/')[2];
  return <InspectWork id={id} />;
}
// 다른 곳(대시보드 위젯 등)에서 쓰는 항목 목록
export const INSPECT_ITEM_COUNT = HAZARD_ITEMS.length;
