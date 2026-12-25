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
import { PRIORITY, PRIORITY_KEYS, INSPECT_TYPES, INSPECT_MODES, SCOPES, INDUSTRIES, INDUSTRY_AREAS, REVIEW_STATES, HAZARD_ITEMS } from '@shared/inspect.js';
import './Inspect.css';

const CRUMB = '10. AI 현장점검';
const MAX_SIDE = 1600;

// 인증이 필요한 이미지: blob으로 받아 화면용 주소를 만든다(서명 URL 없이 권한 확인)
function useAuthImage(url) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!url) return undefined; let u = null; let off = false;
    api.blob('GET', url).then((b) => { if (!off) { u = URL.createObjectURL(b); setSrc(u); } }).catch(() => setSrc(null));
    return () => { off = true; if (u) URL.revokeObjectURL(u); };
  }, [url]);
  return src;
}
function PriorityBadge({ p }) {
  const d = PRIORITY[p] || PRIORITY.unknown;
  return <span className="ins-pr" style={{ '--c': d.color }} title="점검 우선순위(위험성평가 점수 아님)"><b>{d.mark}</b>{d.label}</span>;
}
function SourceBadge({ analysis }) {
  if (!analysis) return <Badge v="미분석" cls="gray" />;
  if (analysis.mock) return <Badge v="모의시험 응답" cls="orange" title="시험용 모의 AI 서버의 응답입니다. 실제 AI 분석 결과가 아닙니다." />;
  return <Badge v={`AI 초안 · ${analysis.model || ''}`} cls="indigo" title="담당자 검토 전 초안" />;
}

// ───────── 이미지 준비(브라우저) ─────────
async function decodeImage(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* 아래 */ }
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } catch {
    throw new Error(/hei[cf]/i.test(file.type || file.name) ? '이 브라우저는 HEIC 사진을 읽지 못합니다. 휴대폰 설정에서 JPG로 저장하거나 변환한 뒤 올려 주세요.' : '사진을 읽을 수 없습니다(손상되었거나 지원하지 않는 형식).');
  } finally { URL.revokeObjectURL(url); }
}
function drawPrepared(img, masks, maxSide) {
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
const toBlob = (c, q = 0.85) => new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', q));
async function sha256(blob) { const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

// 업로드(진행률·취소): XHR 사용
function uploadXhr(url, form, onProgress, signal) {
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
function useDrawBox(ref, onDone, enabled) {
  const [draft, setDraft] = useState(null);
  const start = useRef(null);
  const pt = (e) => { const r = ref.current.getBoundingClientRect(); const p = e.touches?.[0] || e; return { x: Math.max(0, Math.min(1000, ((p.clientX - r.left) / r.width) * 1000)), y: Math.max(0, Math.min(1000, ((p.clientY - r.top) / r.height) * 1000)) }; };
  const handlers = enabled ? {
    onPointerDown: (e) => { e.preventDefault(); ref.current.setPointerCapture?.(e.pointerId); start.current = pt(e); setDraft({ ...start.current, w: 0, h: 0 }); },
    onPointerMove: (e) => { if (!start.current) return; const p = pt(e); const s = start.current; setDraft({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }); },
    onPointerUp: () => { if (draft && draft.w > 8 && draft.h > 8) onDone({ x: Math.round(draft.x), y: Math.round(draft.y), w: Math.round(draft.w), h: Math.round(draft.h) }); start.current = null; setDraft(null); },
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
  const kpi = (k, v, u, on) => <button className="kpi" onClick={on}><div className="k">{k}</div><div className="v">{v ?? '–'}<small>{u}</small></div></button>;
  return (
    <div>
      <PageHead title={mineOnly ? '내 점검 목록' : 'AI 현장점검'} crumb={CRUMB} desc="사진으로 위험요인 후보를 찾아 표시하고 점검결과보고서를 만듭니다. AI 결과는 담당자 검토 전 초안입니다.">
        {canWrite && <button className="btn primary" onClick={() => navigate('/inspect/new')} data-testid="ins-new">+ 새 현장점검</button>}
      </PageHead>
      {err && <div className="notice warn">{err}</div>}
      {meta && <div className={`notice ${meta.ai.ok ? 'info' : 'warn'}`} data-testid="ins-ai-state">
        AI 사진 분석: {meta.ai.ok ? `사용 가능${meta.ai.max ? ` (오늘 ${meta.ai.used ?? 0}/${meta.ai.max}건)` : ''}` : `사용 불가 — ${meta.ai.reason}`}
        {meta.ai.testEnv && <> · <b>시험 환경(모의 AI 응답)</b></>}
        {isAdmin && <button className="btn xs" style={{ marginLeft: 8 }} onClick={toggleAi} data-testid="ins-ai-toggle">{meta.settings.aiEnabled ? '외부 AI 전송 끄기' : '외부 AI 전송 허용'}</button>}
        <div className="small muted">사진은 개인정보 가림·위치정보 제거 후 사용자가 동의한 경우에만 Gemini로 전송됩니다. 얼굴 인식·개인 식별은 하지 않습니다.</div>
      </div>}
      {sum && <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', marginTop: 12 }}>
        {kpi('오늘 점검', sum.today, '건', () => {})}{kpi('이번 달 점검', sum.month, '건', () => {})}{kpi('등록 사진', sum.photos, '장', () => {})}
        {kpi('AI 분석 사진', sum.analyzed, '장', () => {})}{kpi('위험요인', sum.hazards, '건', () => {})}{kpi('검토 중', sum.reviewing, '건', () => setState('검토 중'))}{kpi('검토 완료', sum.done, '건', () => setState('검토 완료'))}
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
    </div>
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
function PrepItem({ item, onChange, onRemove }) {
  const ref = useRef(null); const [kind, setKind] = useState('solid'); const [maskMode, setMaskMode] = useState(false);
  const { draft, handlers } = useDrawBox(ref, (b) => onChange({ ...item, masks: [...item.masks, { ...b, kind }] }), maskMode && item.status === 'ready');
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
  const fileRef = useRef(null); const camRef = useRef(null);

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
    try {
      const work = await toBlob(drawPrepared(it.img, it.masks, MAX_SIDE)); const thumb = await toBlob(drawPrepared(it.img, it.masks, 320), 0.75);
      const fd = new FormData(); fd.append('work', work, 'work.jpg'); fd.append('thumb', thumb, 'thumb.jpg'); fd.append('name', it.name); fd.append('note', it.note); fd.append('masks', JSON.stringify(it.masks));
      fd.append('hash', await sha256(work));
      await uploadXhr(`/api/inspect/${id}/photos`, fd, (n) => upd({ progress: n }), abort.signal);
      upd({ status: 'done' });
    } catch (e) { upd({ status: 'error', error: e.message }); }
  };
  const uploadAll = async () => { for (const it of prep.filter((x) => x.status === 'ready' || (x.status === 'error' && x.img))) await uploadOne(it); setPrep((p) => p.filter((x) => x.status !== 'done')); load(); };

  if (err) return <div className="notice warn">{err}</div>;
  if (!data) return <Spinner />;
  const ins = data.inspection; const photos = data.photos; const cur = photos.find((p) => p.id === sel);
  const reportDl = async (fmt) => { setBusy(fmt); try { download(await api.blob('GET', `/api/inspect/${id}/report?format=${fmt}`), `${ins.title}-점검결과보고서.${fmt}`); } catch (e) { alert(e.message); } setBusy(''); };
  return (
    <div className="ins-work">
      <PageHead title={ins.title} crumb={`${CRUMB} · 점검 작업`} desc={`${ins.date} · ${ins.type} · ${INSPECT_MODES[ins.mode]} · ${ins.siteName || '사업장 미지정'} · 공유: ${SCOPES[ins.scope]}`}>
        <button className="btn sm" onClick={() => navigate('/inspect')}>목록</button>
        <button className="btn sm" disabled={!photos.length || !!busy} onClick={() => reportDl('pdf')} data-testid="ins-report-pdf">{busy === 'pdf' ? '만드는 중…' : '점검결과보고서 PDF'}</button>
        <button className="btn sm" disabled={!photos.length || !!busy} onClick={() => reportDl('pptx')} data-testid="ins-report-pptx">{busy === 'pptx' ? '만드는 중…' : 'PPTX'}</button>
      </PageHead>
      {ins.canEdit && <div className="card ins-add"><div className="card-b">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn primary sm" onClick={() => camRef.current.click()} data-testid="ins-camera">📷 촬영</button>
          <button className="btn sm" onClick={() => fileRef.current.click()} data-testid="ins-gallery">사진 선택(여러 장)</button>
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple hidden data-testid="ins-file" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          {prep.length > 0 && <button className="btn sm primary" onClick={uploadAll} data-testid="ins-upload">{prep.filter((x) => x.status === 'ready').length}장 등록</button>}
          <span className="small muted">촬영 위치(GPS) 정보는 저장하지 않습니다. 최대 {meta?.settings.maxPhotos}장.</span>
        </div>
        {prep.map((it) => <PrepItem key={it.key} item={it} onChange={(n) => setPrep((p) => p.map((x) => (x.key === it.key ? n : x)))} onRemove={() => setPrep((p) => p.filter((x) => x.key !== it.key))} />)}
      </div></div>}
      {!photos.length ? <Empty icon="📷">등록된 사진이 없습니다.</Empty> : (
        <div className="ins-layout">
          <aside className="ins-thumbs" aria-label="사진 목록">{photos.map((p, i) => <Thumb key={p.id} p={p} i={i} on={p.id === sel} onClick={() => setSel(p.id)} />)}</aside>
          {cur && <PhotoPanel key={`${cur.id}-${cur.analysis?.at || ''}-${cur.analysis?.cached ? 'c' : ''}`} ph={cur} ins={ins} meta={meta} onSaved={load} />}
        </div>
      )}
    </div>
  );
}
function Thumb({ p, i, on, onClick }) {
  const src = useAuthImage(`/api/inspect/photos/${p.id}/image?kind=thumb`);
  return (
    <button className={`ins-thumb ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on} data-testid="ins-thumb">
      {src ? <img src={src} alt="" /> : <div className="ins-thumb-ph" />}
      <span className="small">{i + 1}. {p.name}</span><span className="small muted">{p.state}{p.hazards.length ? ` · ${p.hazards.length}건` : ''}</span>
    </button>
  );
}

function PhotoPanel({ ph, ins, meta, onSaved }) {
  const src = useAuthImage(`/api/inspect/photos/${ph.id}/image`);
  const [hz, setHz] = useState(ph.hazards); const [hist, setHist] = useState({ past: [], future: [] });
  const [active, setActive] = useState(null); const [overlay, setOverlay] = useState(true); const [drawFor, setDrawFor] = useState(null); // 'new' | 인덱스
  const [consent, setConsent] = useState(false); const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(''); const [msg, setMsg] = useState('');
  const dirty = JSON.stringify(hz) !== JSON.stringify(ph.hazards);
  const box = useRef(null);
  const commit = (next) => { setHist({ past: [...hist.past, hz].slice(-50), future: [] }); setHz(next); };
  const undo = () => { if (!hist.past.length) return; setHist({ past: hist.past.slice(0, -1), future: [hz, ...hist.future] }); setHz(hist.past[hist.past.length - 1]); };
  const redo = () => { if (!hist.future.length) return; setHist({ past: [...hist.past, hz], future: hist.future.slice(1) }); setHz(hist.future[0]); };
  const { draft, handlers } = useDrawBox(box, (b) => {
    if (drawFor === 'new') commit([...hz, { name: '사용자 추가 위험요인', priority: 'check', box: b, located: true, shape: 'rect', source: 'user', review: '추가 위험요인 발견', fieldChecks: [] }]);
    else commit(hz.map((h, i) => (i === drawFor ? { ...h, box: b, located: true, shape: 'rect' } : h)));
    setDrawFor(null);
  }, drawFor !== null && ins.canEdit);
  const upd = (i, patch) => commit(hz.map((h, k) => (k === i ? { ...h, ...patch } : h)));
  const save = async (complete) => {
    setBusy('save'); setMsg('');
    try { const r = await api.put(`/api/inspect/photos/${ph.id}/hazards`, { hazards: hz.map((h, i) => ({ ...h, aiNo: h.source === 'ai' ? (h.aiNo || h.no) : null, no: i + 1 })), review: complete ? (dirty ? '일부 수정' : '확인됨') : ph.review, complete }); setHz(r.photo.hazards); setHist({ past: [], future: [] }); setMsg(complete ? '검토 완료로 저장했습니다.' : '저장했습니다.'); onSaved(); }
    catch (e) { setMsg(e.message); }
    setBusy('');
  };
  const privacyOk = async () => { try { await api.post(`/api/inspect/photos/${ph.id}/privacy-ok`); onSaved(); } catch (e) { alert(e.message); } };
  const analyze = async () => {
    setBusy('ai'); setMsg('');
    try { const r = await api.post(`/api/inspect/photos/${ph.id}/analyze`, { consent: true }); setAsk(false); setMsg(r.cached ? '같은 사진의 저장된 분석 결과를 다시 사용했습니다(AI 호출 없음).' : 'AI 분석을 마쳤습니다. 결과를 검토해 주세요.'); onSaved(); }
    catch (e) { setMsg(e.message); setAsk(false); onSaved(); }
    setBusy('');
  };
  const dlPng = async () => { try { download(await api.blob('GET', `/api/inspect/photos/${ph.id}/image?kind=annotated`), `${ph.name}-표시본.png`); } catch (e) { alert(e.message); } };
  const needPrivacy = !ph.masked && ph.state === '개인정보 검토';
  const a = ph.analysis;
  return (
    <>
      <section className="ins-center">
        <div className="ins-tools row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <label className="small"><input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} data-testid="ins-overlay" /> 분석 표시 보기</label>
          {ins.canEdit && <>
            <button className={`btn xs ${drawFor === 'new' ? 'primary' : ''}`} onClick={() => setDrawFor(drawFor === 'new' ? null : 'new')} data-testid="ins-add-box">+ 위험부위 추가(사진에 드래그)</button>
            <button className="btn xs" onClick={undo} disabled={!hist.past.length} aria-label="실행 취소">↶ 취소</button>
            <button className="btn xs" onClick={redo} disabled={!hist.future.length} aria-label="다시 실행">↷ 다시</button>
          </>}
          <button className="btn xs" onClick={dlPng} disabled={!ph.hazards.length}>표시본 PNG</button>
        </div>
        <div className="ins-stage" ref={box} {...handlers} style={{ aspectRatio: `${ph.width} / ${ph.height}`, cursor: drawFor !== null ? 'crosshair' : 'default' }} data-testid="ins-stage">
          {src ? <img src={src} alt={`점검 사진 ${ph.name}`} draggable={false} /> : <Spinner />}
          {overlay && hz.map((h, i) => h.box && (
            <button key={i} className={`ins-box ${active === i ? 'on' : ''} ${h.shape === 'circle' ? 'circle' : ''}`} style={{ '--c': (PRIORITY[h.priority] || PRIORITY.unknown).color, left: `${h.box.x / 10}%`, top: `${h.box.y / 10}%`, width: `${h.box.w / 10}%`, height: `${h.box.h / 10}%` }}
              onClick={(e) => { e.stopPropagation(); setActive(i); document.getElementById(`ins-hz-${i}`)?.scrollIntoView({ block: 'nearest' }); }} aria-label={`${i + 1}번 ${h.name}`} data-testid="ins-box">
              <span className="ins-no">{i + 1}</span>
            </button>
          ))}
          {draft && <div className="ins-box draft" style={{ left: `${draft.x / 10}%`, top: `${draft.y / 10}%`, width: `${draft.w / 10}%`, height: `${draft.h / 10}%` }} />}
        </div>
        <div className="small muted">{ph.width}×{ph.height} · 위치정보 제거됨{ph.masked ? ` · 가림 ${ph.masks.length}곳 반영` : ''}{(ph.qualityFlags || []).length ? ` · 사진 품질: ${ph.qualityFlags.join(', ')} → 추가 확인 필요` : ''}</div>
      </section>
      <section className="ins-right">
        <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><b>{ph.name}</b><Badge v={ph.state} /><SourceBadge analysis={a} />{ph.review && <Badge v={`검토: ${ph.review}`} cls="gray" />}</div>
        {ph.note && <div className="small muted">설명: {ph.note}</div>}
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
              {ins.canEdit && <div className="row" style={{ gap: 4, marginTop: 4 }}>
                <button className="btn xs" onClick={(e) => { e.stopPropagation(); setDrawFor(i); }}>{h.box ? '위치 다시 지정' : '위치 지정'}</button>
                {h.box && <button className="btn xs" onClick={() => upd(i, { shape: h.shape === 'circle' ? 'rect' : 'circle' })}>{h.shape === 'circle' ? '사각형' : '원'}</button>}
                <button className="btn xs ghost" onClick={() => commit(hz.filter((_, k) => k !== i))} data-testid="ins-hz-del">삭제</button>
              </div>}
            </div>
          ))}
        </div>
        {a && (a.fieldChecks?.length > 0 || a.cannotJudge?.length > 0) && <div className="small ins-facts">
          {a.fieldChecks?.length > 0 && <div><b>현장 확인 필요</b><ul>{a.fieldChecks.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          {a.cannotJudge?.length > 0 && <div><b>사진만으로 판단 불가</b><ul>{a.cannotJudge.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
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
