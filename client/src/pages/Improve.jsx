// 7.5단계 개선 전후 비교·개선조치 검토 화면: 목록(/inspect/improve) · 상세(/inspect/improve/:id)
// - 개선 후 사진은 점검 사진과 같은 방식(브라우저 가림·EXIF 제거·크기 축소)으로 올린다.
// - AI 비교는 초안이다. 승인·반려·완료는 담당자가 정하고, AI 결과만으로 승인하지 않는다.
import React, { useEffect, useRef, useState } from 'react';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { download } from '../util.js';
import { PageHead, Badge, Empty, Spinner } from '../components/ui.jsx';
import { useAuthImage, PriorityBadge, decodeImage, drawPrepared, toBlob, uploadXhr, PrepItem } from './Inspect.jsx';
import { COMPARE_STATUS, IMP_STATES, IMP_SITE_STATES, SAME_TARGET, IMPROVE_KINDS, FIELD_RESULTS, PHOTO_STAGES, ADEQ_QUESTIONS, ADEQ_ANSWERS, ADEQ_RESULTS, RISK_EFFECT_NOTICE } from '@shared/improve.js';
import { RA_METHODS, GRADE3 } from '@shared/raSheet.js';
import { outboxAdd, OUTBOX_EVENT } from '../outbox.js';
import './Inspect.css';

const CRUMB = '10. AI 현장점검';
const MAX_SIDE = 1600;
const stTone = (s, overdue) => (overdue ? 'red' : s === '승인 완료' ? 'green' : ['보완 필요', '추가자료 요청', '재발견'].includes(s) ? 'orange' : ['검토 요청', '승인 대기'].includes(s) ? 'indigo' : 'gray');

// 점검 화면·개선조치 목록에서 부르는 진입점: 지적사항(위험부위) → 개선 검토(있으면 기존 것)
export async function openImprove(photoId, hid) {
  try { const r = await api.post('/api/improve', { photoId, hid }); navigate(`/inspect/improve/${r.item.id}`); } catch (e) { alert(e.message); }
}
function CompareBadge({ k }) {
  const d = COMPARE_STATUS[k]; if (!d) return <Badge v="판단 없음" cls="gray" />;
  return <span className="ins-pr" style={{ '--c': d.color }} title="AI 비교 초안 또는 담당자 판단"><b>{d.mark}</b>{d.label}</span>;
}

// ───────── 목록 ─────────
export function ImproveList() {
  const [d, setD] = useState(null); const [state, setState] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { api.get(`/api/improve${state ? `?state=${encodeURIComponent(state)}` : ''}`).then(setD).catch((e) => setErr(e.message)); }, [state]);
  const pdf = async (fmt) => { const ids = (d?.items || []).slice(0, 30).map((x) => x.id).join(','); if (!ids) return; download(await api.blob('GET', `/api/improve/report?ids=${ids}&format=${fmt}`), `개선조치_결과보고서.${fmt}`); };
  return (
    <div>
      <PageHead title="개선 전후 비교·검토" crumb={CRUMB} desc="지적사항(위험부위)별 개선 후 사진, AI 비교 초안, 담당자 검토·승인 현황입니다. 새 검토는 점검 화면의 위험요인 또는 개선조치 현황에서 시작합니다.">
        {d?.items?.length > 0 && <><button className="btn sm" onClick={() => pdf('pdf')} data-testid="imp-list-pdf">결과보고서 PDF</button><button className="btn sm" onClick={() => pdf('pptx')}>PPTX</button></>}
      </PageHead>
      {err && <div className="notice warn">{err}</div>}
      {!d ? <Spinner /> : <>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '6px 0' }} data-testid="imp-counts">
          <button className={`btn xs${!state ? ' primary' : ''}`} onClick={() => setState('')}>전체</button>
          {[...IMP_STATES, '기한 초과'].filter((s) => d.counts[s] || s === state).map((s) => <button key={s} className={`btn xs${state === s ? ' primary' : ''}`} onClick={() => setState(s)}>{s} {d.counts[s] ?? 0}</button>)}
        </div>
        {!d.items.length ? <Empty icon="🔁">개선 전후 검토가 없습니다. 점검 화면에서 위험요인의 '개선 전후 검토'를 눌러 시작하세요.</Empty> :
          <div className="table-wrap"><table className="table" data-testid="imp-table"><thead><tr><th>지적사항</th><th>점검·사업장</th><th>개선 후 사진</th><th>AI 비교(초안)</th><th>처리상태</th></tr></thead>
            <tbody>{d.items.map((x) => <tr key={x.id} data-testid="imp-row">
              <td><a href={`/inspect/improve/${x.id}`} onClick={(e) => { e.preventDefault(); navigate(`/inspect/improve/${x.id}`); }}>{x.hazard?.name || x.title}</a>{x.demo && <Badge cls="gray">DEMO</Badge>}</td>
              <td className="small">{x.insTitle}<div className="muted">{x.siteName || '사업장 미지정'} · {x.insDate}</div></td>
              <td>{x.after.length}장</td>
              <td>{x.compare ? <CompareBadge k={x.compare.status} /> : <span className="small muted">비교 전</span>}{x.review?.judgement && <div className="small">담당자: {COMPARE_STATUS[x.review.judgement]?.label}</div>}</td>
              <td><Badge cls={stTone(x.state, x.overdue)}>{x.state}</Badge>{x.overdue && <Badge cls="red">기한 초과</Badge>}<div className="small muted">{x.dueAt || '기한 미정'}</div></td>
            </tr>)}</tbody></table></div>}
      </>}
    </div>
  );
}

// ───────── 비교 화면 ─────────
function AuthImg({ url, alt, style, testid }) { const src = useAuthImage(url); return src ? <img src={src} alt={alt} style={style} draggable={false} data-testid={testid} /> : <div className="imp-ph" style={style}>불러오는 중</div>; }
function Viewer({ item, before, beforeSel, afterSel, setBeforeSel, setAfterSel }) {
  const [mode, setMode] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 700 ? 'vertical' : 'side'));
  const [marks, setMarks] = useState(true); const [zoom, setZoom] = useState(1); const [split, setSplit] = useState(50);
  const boxes = [useRef(null), useRef(null)];
  const b = before.find((p) => p.id === beforeSel) || before[0]; const a = item.after.find((p) => p.id === afterSel) || item.after.find((p) => p.stage === '개선 후') || item.after[0];
  const bUrl = b ? `/api/inspect/photos/${b.id}/image${marks ? '?kind=annotated&format=jpg' : ''}` : null;
  const aUrl = a ? `/api/improve/${item.id}/after/${a.id}/image${marks && item.compare && a.id === item.compare.afterIds?.[0] ? '?kind=annotated' : ''}` : null;
  // 같은 영역 동시 확대: 한쪽을 스크롤하면 다른 쪽도 같은 비율로 이동
  const sync = (k) => () => { const s = boxes[k].current, t = boxes[1 - k].current; if (!s || !t) return; const fx = s.scrollLeft / Math.max(1, s.scrollWidth - s.clientWidth), fy = s.scrollTop / Math.max(1, s.scrollHeight - s.clientHeight); t.scrollLeft = fx * (t.scrollWidth - t.clientWidth); t.scrollTop = fy * (t.scrollHeight - t.clientHeight); };
  const img = { width: `${zoom * 100}%`, display: 'block' };
  return (
    <div className="card imp-viewer" data-testid="imp-viewer">
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {[['side', '좌우'], ['vertical', '상하'], ['slider', '슬라이더']].map(([k, l]) => <button key={k} className={`btn xs${mode === k ? ' primary' : ''}`} onClick={() => setMode(k)} data-testid={`imp-mode-${k}`}>{l}</button>)}
        <label className="small row" style={{ gap: 4 }}><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} data-testid="imp-marks" />위험·개선 부위 표시</label>
        <button className="btn xs" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="축소">－</button><span className="small">{Math.round(zoom * 100)}%</span><button className="btn xs" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="확대" data-testid="imp-zoom-in">＋</button>
        {before.length > 1 && <select className="input sm" style={{ width: 150 }} value={b?.id} onChange={(e) => setBeforeSel(e.target.value)} aria-label="개선 전 사진">{before.map((p, i) => <option key={p.id} value={p.id}>개선 전 {i + 1}. {p.name}</option>)}</select>}
        {item.after.length > 1 && <select className="input sm" style={{ width: 160 }} value={a?.id} onChange={(e) => setAfterSel(e.target.value)} aria-label="개선 후 사진">{item.after.map((p, i) => <option key={p.id} value={p.id}>{p.stage} {i + 1}. {p.name}</option>)}</select>}
      </div>
      {mode === 'slider' ? (
        <div className="imp-slider" data-testid="imp-slider-box">
          <div className="imp-slider-in">
            {bUrl && <AuthImg url={bUrl} alt="개선 전" style={{ width: '100%', display: 'block' }} />}
            {aUrl && <div className="imp-slider-top" style={{ clipPath: `inset(0 0 0 ${split}%)` }}><AuthImg url={aUrl} alt="개선 후" style={{ width: '100%', height: '100%', objectFit: 'fill', display: 'block' }} /></div>}
            <div className="imp-slider-bar" style={{ left: `${split}%` }} />
          </div>
          <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="개선 전·후 경계" style={{ width: '100%' }} data-testid="imp-slider" />
          <div className="small muted">왼쪽 개선 전 · 오른쪽 개선 후. 두 사진의 촬영 위치·각도가 다르면 겹쳐 보기가 정확하지 않습니다(원본은 바꾸지 않음).</div>
        </div>
      ) : (
        <div className={`imp-pair ${mode}`}>
          {[[b, bUrl, '개선 전', `점검일 ${item.insDate}`], [a, aUrl, '개선 후', a ? `${a.takenAt || String(a.createdAt || '').slice(0, 10)} · ${a.stage}` : '']].map(([p, url, label, sub], k) => (
            <div key={k} className="imp-side" data-testid={k ? 'imp-after-side' : 'imp-before-side'}>
              <div className="small"><b>{label}</b> <span className="muted">{sub}</span></div>
              <div className="imp-scroll" ref={boxes[k]} onScroll={sync(k)}>{p ? <AuthImg url={url} alt={label} style={img} testid={k ? 'imp-after-img' : 'imp-before-img'} /> : <div className="imp-ph">{k ? '개선 후 사진을 등록하세요' : '개선 전 사진 없음'}</div>}</div>
              {p?.note && <div className="small muted">{p.note}</div>}
            </div>))}
        </div>
      )}
    </div>
  );
}

function AfterUpload({ item, onDone }) {
  const store = useStore();
  const [prep, setPrep] = useState([]); const [stage, setStage] = useState('개선 후'); const [takenAt, setTakenAt] = useState(''); const [busy, setBusy] = useState(false); const fileRef = useRef(null);
  const add = async (files) => {
    const items = [];
    for (const file of [...files].slice(0, 10)) {
      try { const img = await decodeImage(file); items.push({ key: `${file.name}-${Math.random()}`, img, name: file.name.replace(/\.[^.]+$/, '').slice(0, 80), note: '', masks: [], w: img.width, h: img.height, preview: drawPrepared(img, [], 900).toDataURL('image/jpeg', 0.8), status: 'ready', progress: 0 }); }
      catch (e) { items.push({ key: `${file.name}-err-${Math.random()}`, name: file.name, masks: [], w: 4, h: 3, preview: '', status: 'error', error: e.message }); }
    }
    setPrep((p) => [...p, ...items]);
  };
  const [qmsg, setQmsg] = useState('');
  const upAll = async () => {
    setBusy(true); let queued = 0;
    for (const it of prep.filter((x) => x.status === 'ready' || (x.status === 'error' && x.img))) {
      const upd = (patch) => setPrep((p) => p.map((x) => (x.key === it.key ? { ...x, ...patch } : x)));
      upd({ status: 'uploading', progress: 0 });
      let work = null; let thumb = null; const fields = { name: it.name, note: it.note, masks: JSON.stringify(it.masks), stage, ...(takenAt ? { takenAt } : {}) };
      // 11단계: 통신이 끊겼으면 가림·축소가 끝난 사진을 이 기기 대기열에 넣고 연결되면 자동으로 보낸다
      const queue = async () => {
        try { await outboxAdd(store.user.id, [{ kind: 'improve', target: item.id, label: item.hazard?.name || item.title || '개선조치', fields, work, thumb }]); upd({ status: 'queued' }); queued++; }
        catch (qe) { upd({ status: 'error', error: `통신이 끊겼고 이 기기 대기열에도 넣지 못했습니다(${qe.message}). 사진은 이 화면에 남아 있습니다.` }); }
      };
      try {
        work = await toBlob(drawPrepared(it.img, it.masks, MAX_SIDE)); thumb = await toBlob(drawPrepared(it.img, it.masks, 320), 0.75);
        if (navigator.onLine === false) { await queue(); continue; }
        const fd = new FormData(); fd.append('work', work, 'work.jpg'); fd.append('thumb', thumb, 'thumb.jpg');
        for (const [k, v] of Object.entries(fields)) fd.append(k, v);
        await uploadXhr(`/api/improve/${item.id}/after`, fd, (n) => upd({ progress: n })); upd({ status: 'done' });
      } catch (e) {
        if ((navigator.onLine === false || e?.status === 0 || [502, 503, 504].includes(e?.status)) && work) { await queue(); continue; }
        upd({ status: 'error', error: navigator.onLine === false ? '네트워크 연결이 끊겼습니다. 연결 후 다시 올려 주세요(사진은 이 화면에 남아 있습니다).' : e.message });
      }
    }
    setBusy(false); setPrep((p) => p.filter((x) => x.status !== 'done' && x.status !== 'queued'));
    const qm = queued ? `네트워크 연결이 끊겼습니다. ${queued}장을 이 기기 '보낼 사진' 대기열에 넣었습니다. 연결되면 자동으로 보냅니다.` : '';
    setQmsg(qm); onDone(qm || undefined, navigator.onLine === false); // 연결이 끊긴 채면 화면을 다시 읽지 않는다(읽기 실패로 화면이 오류로 바뀌지 않게)
  };
  return (
    <div className="card" data-testid="imp-upload">
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <b>사진 추가</b>
        <select className="input sm" style={{ width: 130 }} value={stage} onChange={(e) => setStage(e.target.value)} aria-label="사진 단계" data-testid="imp-stage">{PHOTO_STAGES.map((s) => <option key={s}>{s}</option>)}</select>
        <label className="small">촬영일 <input className="input sm" type="date" value={takenAt} onChange={(e) => setTakenAt(e.target.value)} style={{ width: 150 }} data-testid="imp-taken" /></label>
        <button className="btn sm" onClick={() => fileRef.current?.click()} data-testid="imp-pick">사진 선택·촬영</button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} data-testid="imp-file" />
        {prep.some((x) => x.status === 'ready' || (x.status === 'error' && x.img)) && <button className="btn sm primary" disabled={busy} onClick={upAll} data-testid="imp-upload-go">{prep.filter((x) => x.img).length}장 등록</button>}
      </div>
      <div className="small muted">위치(GPS) 정보는 저장하지 않습니다. 얼굴·차량번호 등은 직접 가려 주세요(자동 감지 없음).</div>
      {qmsg && <div className="notice info small" data-testid="imp-queued">{qmsg}</div>}
      {prep.map((it) => <PrepItem key={it.key} item={it} onChange={(x) => setPrep((p) => p.map((y) => (y.key === it.key ? x : y)))} onRemove={() => setPrep((p) => p.filter((y) => y.key !== it.key))} />)}
    </div>
  );
}

function ReviewForm({ item, staff, onSaved }) {
  const r = item.review || {};
  const [f, setF] = useState({ actualWork: r.actualWork || '', improveKind: r.improveKind || '', evidenceNote: r.evidenceNote || '', judgement: r.judgement || '', fieldResult: r.fieldResult || '미확인', fieldNote: r.fieldNote || '', remainingNote: r.remainingNote || '', opinion: r.opinion || '', dueAt: item.dueAt, recheckAt: item.recheckAt, sameTargetOk: item.sameTargetOk, reason: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const approved = item.state === '승인 완료';
  const save = async () => {
    const body = { actualWork: f.actualWork, improveKind: f.improveKind, evidenceNote: f.evidenceNote, dueAt: f.dueAt };
    if (staff) Object.assign(body, { judgement: f.judgement, fieldResult: f.fieldResult, fieldNote: f.fieldNote, remainingNote: f.remainingNote, opinion: f.opinion, recheckAt: f.recheckAt, sameTargetOk: f.sameTargetOk });
    if (approved) body.reason = f.reason;
    try { await api.patch(`/api/improve/${item.id}`, body); onSaved('저장했습니다.'); } catch (e) { alert(e.message); }
  };
  return (
    <div className="card imp-review" data-testid="imp-review">
      <b>개선조치 검토(사람이 입력·확정)</b>
      <div className="imp-grid">
        <label className="small">실제 실시한 개선내용<textarea className="input sm" rows={3} value={f.actualWork} onChange={set('actualWork')} data-testid="imp-actual" /></label>
        <label className="small">개선 근거자료(구매·작업 기록 등)<textarea className="input sm" rows={3} value={f.evidenceNote} onChange={set('evidenceNote')} /></label>
        <label className="small">조치 구분<select className="input sm" value={f.improveKind} onChange={set('improveKind')} data-testid="imp-kind"><option value="">선택</option>{IMPROVE_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className="small">개선기한<input className="input sm" type="date" value={f.dueAt} onChange={set('dueAt')} /></label>
      </div>
      {staff ? <div className="imp-grid">
        <label className="small row" style={{ gap: 4 }}><input type="checkbox" checked={f.sameTargetOk} onChange={set('sameTargetOk')} data-testid="imp-same" />개선 전·후가 같은 장소·설비임을 확인함</label>
        <label className="small">담당자 판단<select className="input sm" value={f.judgement} onChange={set('judgement')} data-testid="imp-judge"><option value="">선택</option>{Object.entries(COMPARE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.mark} {v.label}</option>)}</select></label>
        <label className="small">현장 확인 결과<select className="input sm" value={f.fieldResult} onChange={set('fieldResult')} data-testid="imp-field">{FIELD_RESULTS.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className="small">현장 확인 내용(높이·고정·작동 등)<textarea className="input sm" rows={2} value={f.fieldNote} onChange={set('fieldNote')} data-testid="imp-fieldnote" /></label>
        <label className="small">잔여 위험요인<textarea className="input sm" rows={2} value={f.remainingNote} onChange={set('remainingNote')} /></label>
        <label className="small">검토 의견<textarea className="input sm" rows={2} value={f.opinion} onChange={set('opinion')} data-testid="imp-opinion" /></label>
        <label className="small">재점검 예정일<input className="input sm" type="date" value={f.recheckAt} onChange={set('recheckAt')} /></label>
      </div> : <div className="small muted">판단·현장 확인·승인은 본사 담당자가 입력합니다.</div>}
      {approved && <label className="small">승인 후 수정 사유(필수 — 수정 전후 내용이 기록됩니다)<input className="input sm" value={f.reason} onChange={set('reason')} data-testid="imp-reason" /></label>}
      <div><button className="btn sm primary" onClick={save} data-testid="imp-save">검토 내용 저장</button></div>
    </div>
  );
}

function AdequacyForm({ item, staff, onSaved }) {
  const a = item.adequacy || {}; const kindTemp = item.review?.improveKind === '임시 조치';
  const [f, setF] = useState({ answers: { ...(a.answers || {}) }, result: a.result || '판단 보류', rootPlan: a.rootPlan || '', rootDue: a.rootDue || '', newRiskNote: a.newRiskNote || '', reason: '' });
  const approved = item.state === '승인 완료';
  const save = async () => {
    const adequacy = { rootPlan: f.rootPlan, rootDue: f.rootDue, newRiskNote: f.newRiskNote };
    if (staff) Object.assign(adequacy, { answers: f.answers, result: f.result });
    try { await api.patch(`/api/improve/${item.id}`, { adequacy, ...(approved ? { reason: f.reason } : {}) }); onSaved('적정성 검토를 저장했습니다.'); } catch (e) { alert(e.message); }
  };
  const sm = item.adequacySummary || {};
  return (
    <div className="card" data-testid="imp-adequacy">
      <b>개선조치 적정성 검토</b> <span className="small muted">검토 질문은 확인을 돕는 목록이며 사내 기준·법정 의무가 아닙니다(배점 없음). 답 분포: 예 {sm['예'] ?? 0} · 아니오 {sm['아니오'] ?? 0} · 해당 없음 {sm['해당 없음'] ?? 0} · 미확인 {sm['미확인'] ?? 0}</span>
      <table className="table small"><tbody>{ADEQ_QUESTIONS.map(({ k, q }) => <tr key={k}><td>{q}</td><td style={{ width: 130 }}>{staff ? <select className="input sm" value={f.answers[k] || '미확인'} onChange={(e) => setF({ ...f, answers: { ...f.answers, [k]: e.target.value } })} aria-label={q} data-testid={`imp-adq-${k}`}>{ADEQ_ANSWERS.map((x) => <option key={x}>{x}</option>)}</select> : (a.answers?.[k] || '미확인')}</td></tr>)}</tbody></table>
      <div className="imp-grid">
        {staff ? <label className="small">적정성 판단(담당자)<select className="input sm" value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })} data-testid="imp-adq-result">{ADEQ_RESULTS.map((x) => <option key={x}>{x}</option>)}</select></label> : <div className="small">적정성 판단: {a.result || '판단 보류'}</div>}
        <label className="small">근본 개선 계획{kindTemp && <b className="warn-text"> (임시 조치 — 승인 전 필수)</b>}<textarea className="input sm" rows={2} value={f.rootPlan} onChange={(e) => setF({ ...f, rootPlan: e.target.value })} data-testid="imp-adq-root" /></label>
        <label className="small">근본 개선 예정일<input className="input sm" type="date" value={f.rootDue} onChange={(e) => setF({ ...f, rootDue: e.target.value })} /></label>
        <label className="small">개선 후 생긴 추가 위험(있으면)<textarea className="input sm" rows={2} value={f.newRiskNote} onChange={(e) => setF({ ...f, newRiskNote: e.target.value })} /></label>
      </div>
      {approved && <label className="small">승인 후 수정 사유(필수)<input className="input sm" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>}
      <div><button className="btn sm" onClick={save} data-testid="imp-adq-save">적정성 검토 저장</button></div>
    </div>
  );
}
const iv = (v) => (v === '' || v == null ? null : Number(v));
function RiskForm({ item, staff, onSaved }) {
  const r = item.risk || {}; const e = item.riskEffect;
  const [f, setF] = useState({ method: r.method || '빈도·강도법', freqMax: r.freqMax ?? '', sevMax: r.sevMax ?? '', bands: r.bands || '', freq: r.freq ?? '', sev: r.sev ?? '', freqAfter: r.freqAfter ?? '', sevAfter: r.sevAfter ?? '', grade3: r.grade3 || '', grade3After: r.grade3After || '', basis: r.basis || '', afterBasis: r.afterBasis || '', reason: '' });
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  const fs = f.method !== '3단계 판단법';
  const save = async () => {
    const risk = { method: f.method, bands: f.bands, basis: f.basis, afterBasis: f.afterBasis, grade3: f.grade3, grade3After: f.grade3After, freqMax: iv(f.freqMax), sevMax: iv(f.sevMax), freq: iv(f.freq), sev: iv(f.sev), freqAfter: iv(f.freqAfter), sevAfter: iv(f.sevAfter) };
    try { await api.patch(`/api/improve/${item.id}`, { risk, ...(item.state === '승인 완료' ? { reason: f.reason } : {}) }); onSaved('위험성 점수를 저장했습니다.'); } catch (er) { alert(er.message); }
  };
  const num = (k, l) => <label className="small">{l}<input className="input sm" type="number" min={1} value={f[k]} onChange={set(k)} style={{ width: 90 }} data-testid={`imp-risk-${k}`} /></label>;
  return (
    <div className="card" data-testid="imp-risk">
      <b>위험성평가 개선효과</b> <span className="small muted">{RISK_EFFECT_NOTICE} 사진·AI로 개선 후 점수를 정하지 않습니다.</span>
      {e && <div className="small" data-testid="imp-risk-effect">{e.method}: 개선 전 {e.before ?? e.level ?? '미입력'}{e.before != null && e.level ? `(${e.level})` : ''} → 개선 후 {e.after ?? e.levelAfter ?? '미입력'}{e.after != null && e.levelAfter ? `(${e.levelAfter})` : ''} · <b>{e.label}</b>{e.rate != null && (e.rate >= 0 ? ` · 점수 감소율 ${e.rate}%` : ` · 점수 증가율 ${-e.rate}%`)}</div>}
      {staff ? <>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="small">평가 방법<select className="input sm" value={f.method} onChange={set('method')} data-testid="imp-risk-method">{RA_METHODS.filter((m) => m !== '체크리스트법').map((m) => <option key={m}>{m}</option>)}</select></label>
          {fs ? <>{num('freqMax', '빈도 최대')}{num('sevMax', '강도 최대')}{num('freq', '개선 전 빈도')}{num('sev', '개선 전 강도')}{num('freqAfter', '개선 후 빈도')}{num('sevAfter', '개선 후 강도')}
            <label className="small">등급 기준(선택, 예: 1-4:낮음, 5-9:보통)<input className="input sm" value={f.bands} onChange={set('bands')} style={{ width: 220 }} /></label></>
            : <>{[['grade3', '개선 전 판단'], ['grade3After', '개선 후 판단']].map(([k, l]) => <label key={k} className="small">{l}<select className="input sm" value={f[k]} onChange={set(k)} data-testid={`imp-risk-${k}`}><option value="">선택</option>{GRADE3.map((g) => <option key={g}>{g}</option>)}</select></label>)}</>}
        </div>
        <div className="imp-grid">
          <label className="small">개선 전 판단 근거<textarea className="input sm" rows={2} value={f.basis} onChange={set('basis')} /></label>
          <label className="small">개선 후 점수 근거(현장 확인 내용, 개선 후 점수 입력 시 필수)<textarea className="input sm" rows={2} value={f.afterBasis} onChange={set('afterBasis')} data-testid="imp-risk-afterbasis" /></label>
        </div>
        {item.state === '승인 완료' && <label className="small">승인 후 수정 사유(필수)<input className="input sm" value={f.reason} onChange={set('reason')} /></label>}
        <div><button className="btn sm" onClick={save} data-testid="imp-risk-save">점수 저장</button></div>
      </> : !e && <div className="small muted">본사 담당자가 입력합니다.</div>}
    </div>
  );
}

function CompareResult({ c, aiOk, onRun, running, id }) {
  const [consent, setConsent] = useState(false);
  const list = (t, arr) => arr?.length > 0 && <div><b className="small">{t}</b><ul className="small">{arr.map((x, i) => <li key={i}>{typeof x === 'string' ? x : `${x.name}${x.fact ? ` — ${x.fact}` : ''}`}</li>)}</ul></div>;
  return (
    <div className="card" data-testid="imp-compare">
      <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>AI 개선 전후 비교</b>
        {c && (c.mock ? <Badge v="모의시험 응답" cls="orange" title="시험용 모의 AI 서버의 응답 — 실제 AI 결과 아님" /> : <Badge v={`AI 초안 · ${c.model || ''}`} cls="indigo" />)}
        {c?.cached && <Badge v="저장된 결과 재사용" cls="gray" />}
        {c?.source === 'ai' && id && <a className="btn sm" href={`/inspect/ai-quality?id=${id}`} onClick={(e) => { e.preventDefault(); navigate(`/inspect/ai-quality?id=${id}`); }} data-testid="imp-qa-link">AI 결과 수정·오류신고</a>}
      </div>
      {!aiOk.ok ? <div className="notice warn small">{aiOk.reason} — 사진을 직접 비교해 검토할 수 있습니다.</div> : <div className="row small" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap', margin: '4px 0' }}>
        <label className="row" style={{ gap: 4 }}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="imp-consent" />개선 전·후 사진(가림 반영본, 최대 4장)을 외부 AI(Gemini)로 보내는 데 동의</label>
        <button className="btn sm primary" disabled={!consent || running} onClick={() => onRun(false)} data-testid="imp-compare-run">{running ? '비교 중…' : c ? '다시 비교(저장된 결과 우선)' : 'AI 비교 실행'}</button>
        {c && <button className="btn xs ghost" disabled={!consent || running} onClick={() => onRun(true)}>새로 비교</button>}
      </div>}
      {c ? <div className="imp-result">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}><span className="small">판단(초안):</span><CompareBadge k={c.status} /><span className="small">같은 대상: {SAME_TARGET[c.sameTarget]}</span></div>
        {c.sameTarget !== 'same' && <div className="notice warn small" data-testid="imp-same-warn">같은 장소·설비인지 불명확합니다. 비교 정확도가 낮을 수 있으니 담당자가 확인해 주세요.{c.sameTargetNote ? ` (${c.sameTargetNote})` : ''}</div>}
        <div className="imp-cols">
          {list('개선 전 확인사항', c.beforeFacts)}{list('개선 후 확인사항', c.afterFacts)}{list('변경된 부분', c.changes)}{list('개선된 것으로 보이는 사항', c.improved)}
          {list('남아 있는 것으로 의심되는 위험요인', c.remaining)}{list('새롭게 보이는 위험요인', c.newHazards)}{list('추가 현장확인 필요', c.fieldChecks)}{list('권장 보완사항', c.recommendations)}{list('사진으로 판단할 수 없는 사항', c.cannotJudge)}
        </div>
        {c.basis && <div className="small">판단 근거: {c.basis}</div>}
        <div className="small muted">AI는 처리상태를 바꾸지 않습니다. 결과가 양호해 보여도 자동 승인되지 않습니다. 관련 법령·기술지침은 원래 지적사항의 근거 연결(점검 화면)에서 확인하세요.</div>
      </div> : <div className="small muted">아직 비교하지 않았습니다.</div>}
    </div>
  );
}

export function ImproveDetail({ id }) {
  const store = useStore(); const [d, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [running, setRunning] = useState(false);
  const [bSel, setBSel] = useState(''); const [aSel, setASel] = useState(''); const [meta, setMeta] = useState(null); const [stNext, setStNext] = useState(''); const [stNote, setStNote] = useState('');
  const [pick, setPick] = useState(null); const [recheckAt, setRecheckAt] = useState('');
  const load = () => api.get(`/api/improve/${id}`).then((x) => { setD(x); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); api.get('/api/inspect/meta').then(setMeta).catch(() => {}); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 11단계: 대기열에서 개선 후 사진이 올라가면 다시 읽는다
  useEffect(() => { let t = null; const on = (e) => { if (e.detail?.type === 'sent' || e.detail?.type === 'dup') { clearTimeout(t); t = setTimeout(load, 800); } }; window.addEventListener(OUTBOX_EVENT, on); return () => { window.removeEventListener(OUTBOX_EVENT, on); clearTimeout(t); }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice warn">{err}</div>;
  if (!d) return <Spinner />;
  const it = d.item; const staff = it.canApprove; const site = store.isSiteUser;
  const done = (m) => { setMsg(m || ''); load(); };
  const run = async (force) => { setRunning(true); setMsg(''); try { const r = await api.post(`/api/improve/${id}/compare`, { consent: true, force }); setMsg(r.cached ? '저장된 비교 결과를 다시 사용했습니다(AI 사용량 차감 없음).' : 'AI 비교 초안을 만들었습니다. 담당자 검토가 필요합니다.'); load(); } catch (e) { setMsg(e.message); } setRunning(false); };
  const act = async (path, body, ok) => { try { await api.post(`/api/improve/${id}/${path}`, body); done(ok); } catch (e) { alert(e.message); } };
  const states = it.nextStates || [];
  const pdf = async (fmt) => download(await api.blob('GET', `/api/improve/report?ids=${id}&format=${fmt}`), `${it.title}-개선결과보고서.${fmt}`);
  const openPick = async () => { const r = await api.get(`/api/improve/${id}/before-candidates`).catch((e) => { alert(e.message); return null; }); if (r) setPick({ photos: r.items, note: r.note, sel: new Set(it.beforeIds) }); };
  const savePick = async () => { try { await api.put(`/api/improve/${id}/before`, { photoIds: [...pick.sel] }); setPick(null); done('개선 전 사진을 바꿨습니다.'); } catch (e) { alert(e.message); } };
  const aiOk = meta ? meta.ai : { ok: false, reason: '설정 확인 중' };
  return (
    <div data-testid="imp-detail">
      <PageHead title={it.hazard?.name || it.title} crumb={`${CRUMB} · 개선 전후 비교`} desc={`${it.insTitle} · ${it.siteName || '사업장 미지정'} · ${[it.area, it.equipment].filter(Boolean).join(' / ') || '장소·설비 미입력'} · 점검일 ${it.insDate}`}>
        <button className="btn sm" onClick={() => navigate('/inspect/improve')}>목록</button>
        <button className="btn sm" onClick={() => navigate(`/inspect/${it.insId}?photo=${it.photoId}`)}>원래 점검</button>
        <button className="btn sm" onClick={() => pdf('pdf')} data-testid="imp-pdf">개선결과보고서 PDF</button>
        <button className="btn sm" onClick={() => pdf('pptx')} data-testid="imp-pptx">PPTX</button>
      </PageHead>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }} data-testid="imp-head">
        <Badge cls={stTone(it.state, it.overdue)}>{it.state}</Badge>{it.overdue && <Badge cls="red">기한 초과</Badge>}
        <span className="small">개선기한 {it.dueAt || '미정'} · 담당 {it.assigneeName || '미지정'}{it.taskCode && ` · 개선조치 업무 ${it.taskCode}(${it.taskState})`}</span>
        {it.hazard?.priority && <PriorityBadge p={it.hazard.priority} />}
      </div>
      {msg && <div className="notice info small" data-testid="imp-msg">{msg}</div>}
      <div className="card small" data-testid="imp-origin"><b>최초 지적사항</b> {it.hazard?.fact && <>· 확인된 사실: {it.hazard.fact}</>} {it.hazard?.improvement && <>· 최초 권장 개선대책: {it.hazard.improvement}</>} <span className="muted">({it.hazard?.source === 'user' ? '사용자 작성' : 'AI 초안'})</span></div>
      {d.checks.length > 0 && <div className="card" data-testid="imp-checks"><b className="small">비교 전 확인(프로그램 계산)</b><ul className="small">{d.checks.map((c, i) => <li key={i} className={c.level === 'block' ? 'red' : c.level === 'warn' ? 'warn-text' : ''} data-testid={`imp-check-${c.code}`}>{c.text}</li>)}</ul></div>}
      <Viewer item={it} before={d.before} beforeSel={bSel} afterSel={aSel} setBeforeSel={setBSel} setAfterSel={setASel} />
      <div className="card" data-testid="imp-photos">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <b>사진</b><span className="small">개선 전 {d.before.length}장 · 개선 후·진행 {it.after.length}장</span>
          {it.canEdit && <button className="btn xs" onClick={openPick} data-testid="imp-before-pick">개선 전 사진 추가(같은 점검·이전 점검)</button>}
          {it.canEdit && d.task?.donePhotos > 0 && <button className="btn xs" onClick={() => act('after/import-task', {}, '업무 완료사진을 가져왔습니다.')} data-testid="imp-import">업무 완료사진 {d.task.donePhotos}장 가져오기</button>}
        </div>
        {pick && <div className="imp-pick" data-testid="imp-pick-list"><div className="small muted" style={{ width: '100%' }}>{pick.note} 최대 4장.</div>{pick.photos.map((p) => <label key={p.id} className="small row" style={{ gap: 4 }} data-testid="imp-pick-item"><input type="checkbox" disabled={p.id === it.photoId} checked={pick.sel.has(p.id)} onChange={(e) => { const s2 = new Set(pick.sel); if (e.target.checked) s2.add(p.id); else s2.delete(p.id); setPick({ ...pick, sel: s2 }); }} />{p.name} <span className="muted">({p.same ? '같은 점검' : `${p.date} ${p.insTitle}`}{p.match.length ? ` · ${p.match.join('·')}` : ''})</span></label>)}{!pick.photos.length && <span className="small muted">후보 사진이 없습니다.</span>}<button className="btn xs primary" onClick={savePick} data-testid="imp-pick-save">반영</button><button className="btn xs" onClick={() => setPick(null)}>취소</button></div>}
        <div className="imp-thumbs">{it.after.map((a) => <div key={a.id} className="imp-thumb" data-testid="imp-after-item">
          <AuthImg url={`/api/improve/${id}/after/${a.id}/image?kind=thumb`} alt={a.name} style={{ width: 120, height: 90, objectFit: 'cover' }} />
          <div className="small"><b>{a.stage}</b> {a.name}</div><div className="small muted">{a.takenAt || String(a.createdAt).slice(0, 10)}{a.source === 'task' && ' · 업무 완료사진'}{a.qualityFlags.length > 0 && ` · ${a.qualityFlags.join(', ')}`}</div>
          {!a.privacyOk && it.canEdit ? <button className="btn xs" onClick={() => act(`after/${a.id}/privacy-ok`, {}, '개인정보 확인을 기록했습니다.')} data-testid="imp-privacy">개인정보 확인</button> : <span className="small muted">{a.masked ? '가림 반영' : '개인정보 확인됨'}</span>}
          {it.canEdit && it.state !== '승인 완료' && <button className="btn xs ghost" onClick={async () => { if (!window.confirm('이 사진을 비교에서 뺄까요? (기록은 남습니다)')) return; try { await api.del(`/api/improve/${id}/after/${a.id}`); done(); } catch (e) { alert(e.message); } }}>빼기</button>}
        </div>)}</div>
      </div>
      {it.canEdit && it.state !== '승인 완료' && <AfterUpload item={it} onDone={(m, offline) => (offline ? setMsg(m || '') : done(m ?? '사진을 등록했습니다.'))} />}
      <CompareResult c={it.compare} aiOk={aiOk} onRun={run} running={running} id={it.id} />
      <ReviewForm key={it.updatedAt} item={it} staff={staff} onSaved={done} />
      <AdequacyForm key={`a-${it.updatedAt}`} item={it} staff={staff} onSaved={done} />
      <RiskForm key={`r-${it.updatedAt}`} item={it} staff={staff} onSaved={done} />
      <div className="card" data-testid="imp-flow">
        <b>처리상태·승인</b>
        <div className="small muted">승인 방식: {it.approvalSteps >= 2 ? '2단계(담당자 1차 검토 → 관리자 최종 승인, 서로 다른 사람)' : '1단계(본사 담당자 승인)'}{it.step1 && ` · 1차 검토 ${String(it.step1.at).slice(0, 10)} ${it.step1.byName}`}</div>
        {it.canEdit && states.length > 0 && <div className="row small" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '4px 0' }}>
          <select className="input sm" style={{ width: 150 }} value={stNext} onChange={(e) => setStNext(e.target.value)} aria-label="다음 상태" data-testid="imp-state"><option value="">상태 선택</option>{states.map((s2) => <option key={s2}>{s2}</option>)}</select>
          {stNext === '재점검 예정' && <input className="input sm" type="date" style={{ width: 150 }} value={recheckAt} onChange={(e) => setRecheckAt(e.target.value)} aria-label="재점검 예정일" data-testid="imp-recheck-at" />}
          <input className="input sm grow" placeholder={['보류', '해당 없음'].includes(stNext) ? '사유(필수)' : '메모(선택)'} value={stNote} onChange={(e) => setStNote(e.target.value)} data-testid="imp-state-note" />
          <button className="btn xs" disabled={!stNext} onClick={() => { act('state', { state: stNext, note: stNote, recheckAt }, `상태를 '${stNext}'(으)로 바꿨습니다.`); setStNext(''); setStNote(''); }} data-testid="imp-state-go">반영</button>
        </div>}
        {staff && !['승인 완료', '재점검 예정', '해당 없음', '보류', '신규'].includes(it.state) && <div className="row small" style={{ gap: 6, flexWrap: 'wrap' }}>
          {(it.state !== '승인 대기' || it.canFinal) && <button className="btn xs primary" onClick={() => { const o = window.prompt(it.approvalSteps >= 2 && it.state !== '승인 대기' ? '1차 검토 의견(선택)' : '승인 의견(선택)'); if (o !== null) act('approve', { opinion: o }, it.approvalSteps >= 2 && it.state !== '승인 대기' ? '1차 검토를 마쳤습니다(최종 승인 대기).' : '승인했습니다.'); }} data-testid="imp-approve">{it.approvalSteps >= 2 ? (it.state === '승인 대기' ? '최종 승인' : '1차 검토 승인') : '승인'}</button>}
          {it.state === '승인 대기' && !it.canFinal && <span className="muted">최종 승인은 관리자가 합니다.</span>}
          <button className="btn xs" onClick={() => { const r = window.prompt('보완 필요 사유'); if (r) act('reject', { reason: r, kind: '보완 필요' }, '보완 필요로 반려했습니다.'); }} data-testid="imp-reject">보완 요청(반려)</button>
          <button className="btn xs" onClick={() => { const r = window.prompt('추가로 필요한 자료·사진'); if (r) act('reject', { reason: r, kind: '추가자료 요청' }, '추가자료를 요청했습니다.'); }}>추가자료 요청</button>
        </div>}
        {staff && it.state === '재점검 예정' && <div className="row small" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="imp-recheck">
          <span>재점검 예정일 {it.recheckAt || '-'}</span>
          <button className="btn xs primary" onClick={() => { const n = window.prompt('재점검 내용(적정)'); if (n) act('recheck', { result: '적정', note: n }, '재점검 결과를 적정으로 기록했습니다.'); }} data-testid="imp-recheck-ok">재점검 적정</button>
          <button className="btn xs" onClick={() => { const n = window.prompt('재점검 내용(재발견)'); if (n) act('recheck', { result: '재발견', note: n }, '재발견으로 기록했습니다.'); }} data-testid="imp-recheck-again">재발견</button>
        </div>}
        {staff && ['승인 완료', '재점검 예정'].includes(it.state) && <button className="btn xs" onClick={() => { const r = window.prompt('승인 취소·재검토 사유'); if (r) act('revoke', { reason: r }, '승인을 취소하고 재검토로 돌렸습니다.'); }} data-testid="imp-revoke">승인 취소·재검토</button>}
        {it.canEdit && ['승인 완료', '재점검 예정'].includes(it.state) && !it.revReqs.some((x) => x.status === '요청') && <button className="btn xs" onClick={() => { const r = window.prompt('개정 요청 사유(무엇이 잘못되었는지)'); if (r) act('revision-requests', { reason: r }, '개정을 요청했습니다.'); }} data-testid="imp-revreq">개정 요청</button>}
        {it.revReqs.length > 0 && <div className="small" data-testid="imp-revreqs"><b>개정 요청</b><ul>{it.revReqs.map((x) => <li key={x.id}>{String(x.at).slice(0, 10)} {x.byName}: {x.reason} — <b>{x.status}</b>{x.note ? ` (${x.doneByName}: ${x.note})` : ''}
          {staff && x.status === '요청' && <> <button className="btn xs" onClick={() => { const n = window.prompt('수용 의견(승인이 취소되고 재검토로 돌아갑니다)'); if (n) act(`revision-requests/${x.id}`, { accept: true, note: n }, '개정 요청을 수용했습니다.'); }} data-testid="imp-revreq-accept">수용</button> <button className="btn xs ghost" onClick={() => { const n = window.prompt('반려 의견'); if (n) act(`revision-requests/${x.id}`, { accept: false, note: n }, '개정 요청을 반려했습니다.'); }} data-testid="imp-revreq-reject">반려</button></>}</li>)}</ul></div>}
        {it.recheck.length > 0 && <div className="small" data-testid="imp-rechecks"><b>재점검 기록</b><ul>{it.recheck.map((x, i) => <li key={i}>{x.date} {x.result} — {x.note}</li>)}</ul></div>}
        {site && <div className="small muted">사업장 계정은 {IMP_SITE_STATES.join('·')}까지 바꿀 수 있습니다. 승인은 본사 담당자가 합니다.</div>}
        {it.approvals.length > 0 && <ul className="small" data-testid="imp-approvals">{it.approvals.map((x, i) => <li key={i}>{String(x.at).slice(0, 16).replace('T', ' ')} {x.act}{x.opinion ? ` — ${x.opinion}` : ''}</li>)}</ul>}
        {it.revisions.length > 0 && <div className="small" data-testid="imp-revisions"><b>승인 후 수정 기록</b><ul>{it.revisions.map((x, i) => <li key={i}>{String(x.at).slice(0, 10)} {x.reason} — {Object.keys(x.after || {}).join(', ')}</li>)}</ul></div>}
      </div>
      <details className="card small"><summary>변경 이력 {it.history.length}건</summary><ul>{it.history.map((h, i) => <li key={i}>{String(h.at).slice(0, 16).replace('T', ' ')} {h.act}{h.note ? ` — ${h.note}` : ''}</li>)}</ul></details>
      <div className="small muted">{d.notice.join(' ')}</div>
    </div>
  );
}
export function ImproveDetailRoute() { const id = window.location.pathname.split('/').pop(); return <ImproveDetail key={id} id={id} />; }
