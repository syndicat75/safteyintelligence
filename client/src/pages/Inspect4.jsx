// 7단계 4차 화면 — 점검 결과 활용: 근거 연결(7-J)·위험성평가 초안(7-K)·결과물 10종(7-L)·개선조치(7-M)
// AI를 부르지 않는다. 근거는 등록된 자료에서 찾은 후보이고, 점수·서명·완료 사실은 담당자가 기록한다.
import React, { useEffect, useState } from 'react';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { download } from '../util.js';
import { PageHead, Badge, Empty, Modal, Spinner } from '../components/ui.jsx';
import { PRIORITY } from '@shared/inspect.js';
import { OUTPUT_KINDS, FORMAT_LABEL, SHEET_PAPERS, SHEET_PER, RA_DRAFT_KINDS, RA_DRAFT_NOTICE, ACTION_STORED, ACTION_SITE_STATES } from '@shared/inspect4.js';

const CRUMB = '10. AI 현장점검';
const EXT = { pdf: 'pdf', pptx: 'pptx', xlsx: 'xlsx', html: 'html' };
const EV_PATH = { law: 'laws', law_change: 'changes', incident: 'incidents', info: 'info', content: 'contents', ra: 'ra', checklist: 'checklists', ppt: 'ppts' };
const pLabel = (k) => PRIORITY[k]?.label || '판단 불가';
const stateTone = (s) => (s === '완료' ? 'green' : s === '기한 초과' || s === '보완 필요' ? 'red' : s === '완료 확인 요청' ? 'blue' : s === '해당 없음' ? 'gray' : 'orange');

// JPEG로 다시 그려 올린다(위치정보 등 메타데이터 제거, 4MB 제한 안으로)
async function toJpeg(file, maxSide = 1600) {
  const img = await new Promise((ok, no) => { const u = URL.createObjectURL(file); const im = new Image(); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => no(new Error('사진을 읽지 못했습니다.')); im.src = u; });
  const r = Math.min(1, maxSide / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}

// ───────── 점검 화면 안 '결과 활용' 도구 ─────────
export function InspectUsePanel({ ins, photos, reload }) {
  const store = useStore(); const [open, setOpen] = useState('');
  const staff = store.canEdit; const hz = photos.filter((p) => p.state !== '분석 제외').flatMap((p, i) => (p.hazards || []).map((h) => ({ ...h, photoId: p.id, photoNo: i + 1, photoName: p.name })));
  return (
    <div className="card ins-use" style={{ margin: '8px 0' }}><div className="card-b row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <b className="small">결과 활용</b>
      <button className="btn sm" disabled={!hz.length} onClick={() => setOpen('evidence')} data-testid="ins4-evidence">관련 법령·사고사례</button>
      {staff && <button className="btn sm" disabled={!hz.length} onClick={() => setOpen('ra')} data-testid="ins4-ra">위험성평가 초안</button>}
      <button className="btn sm" onClick={() => setOpen('actions')} data-testid="ins4-actions">개선조치{staff ? ' 등록·관리' : ''}</button>
      <button className="btn sm primary" disabled={!photos.length} onClick={() => setOpen('outputs')} data-testid="ins4-outputs">결과물 만들기(10종)</button>
      {(ins.raDrafts || []).length > 0 && <span className="small muted">위험성평가 초안 {ins.raDrafts.map((d) => <a key={d.id} href={`/ra/${d.id}`} onClick={(e) => { e.preventDefault(); navigate(`/ra/${d.id}`); }} style={{ marginLeft: 4 }}>{d.code}</a>)}</span>}
      {open === 'evidence' && <EvidenceModal ins={ins} onClose={() => { setOpen(''); reload(); }} />}
      {open === 'ra' && <RaDraftModal ins={ins} hz={hz} onClose={() => { setOpen(''); reload(); }} />}
      {open === 'actions' && <ActionsModal ins={ins} hz={hz} onClose={() => setOpen('')} />}
      {open === 'outputs' && <OutputsModal ins={ins} photos={photos} onClose={() => { setOpen(''); reload(); }} />}
    </div></div>
  );
}

function EvidenceRow({ e, action }) {
  return (
    <div className="ins4-ev" data-testid="ins4-ev">
      <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <Badge cls={e.basis === '법령' ? 'blue' : e.basis === '사고사례' ? 'red' : e.basis === '기술적 권고' ? 'orange' : 'gray'}>{e.kind}</Badge>
        <a href="#" onClick={(x) => { x.preventDefault(); window.open(`/${EV_PATH[e.type] || e.type}/${e.id}`, '_blank'); }}>{e.code} {e.title}</a>
        {action}
      </div>
      <div className="small muted">
        {[e.articles && `조문: ${e.articles}`, e.effectiveAt && `시행일 ${e.effectiveAt}`, e.occurredAt && `발생 ${e.occurredAt}`, e.accidentType && `유형 ${e.accidentType}`, e.status].filter(Boolean).join(' · ')}
        {e.url && <> · <a href={e.url} target="_blank" rel="noreferrer">원문</a></>} · {e.reason}
      </div>
      {e.overview && <div className="small">개요: {e.overview}</div>}
      {e.type === 'incident' && <div className="small">원인: {e.cause || `공식 확인 전(${e.causeStatus || '미확인'}) — 표시하지 않음`}{e.prevention ? ` · 예방대책: ${e.prevention}` : ''}</div>}
      {e.excerpt && <div className="small muted">{e.excerpt}</div>}
    </div>
  );
}
function EvidenceModal({ ins, onClose }) {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  const load = () => api.get(`/api/inspect/${ins.id}/evidence`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setRefs = async (h, refs) => { try { await api.put(`/api/inspect/photos/${h.photoId}/refs`, { hid: h.hid, refs }); load(); } catch (e) { alert(e.message); } };
  return (
    <Modal title="위험요인별 관련 법령·사고사례(등록 자료)" size="lg" onClose={onClose} footer={<button className="btn" onClick={onClose}>닫기</button>}>
      {err && <div className="notice warn">{err}</div>}
      {!d ? <Spinner /> : <>
        <div className="notice small">{d.notice.map((n) => <div key={n}>· {n}</div>)}<div>· 법령 원문 = 등록된 법령·변경사항, 기술적 권고 = 기술자료·지침, AI 분석 = 사진 분석 초안(근거 아님)으로 구분합니다.</div></div>
        {!d.poolSize && <div className="notice warn small">볼 수 있는 등록 자료가 없습니다. 법령·사고사례를 먼저 등록하면 후보가 나타납니다.</div>}
        {d.hazards.map((h) => (
          <div key={`${h.photoId}-${h.hid}`} className="ins4-hz" data-testid="ins4-ev-hz">
            <div><b>사진 {h.photoNo}-{h.no}</b> [{pLabel(h.priority)}] {h.name} <span className="small muted">· {h.category} · {h.aiNote}</span></div>
            {h.fieldChecks.length > 0 && <div className="small">실제 적용 여부 확인(현장): {h.fieldChecks.join(' · ')}</div>}
            <div className="small" style={{ marginTop: 4 }}><b>담당자가 연결한 근거</b> {h.pinned.length ? '' : '— 없음'}</div>
            {h.pinned.map((e) => <EvidenceRow key={e.id} e={e} action={d.canEdit && h.hid && <button className="btn xs" onClick={() => setRefs(h, h.pinned.filter((x) => x.id !== e.id).map((x) => x.id))}>연결 해제</button>} />)}
            <div className="small" style={{ marginTop: 4 }}><b>등록 자료에서 찾은 후보</b> {h.candidates.length ? `${h.candidates.length}건` : '— 없음(조문·사례를 만들지 않습니다)'}</div>
            {h.candidates.map((e) => <EvidenceRow key={e.id} e={e} action={d.canEdit && h.hid && <button className="btn xs" data-testid="ins4-ev-pin" onClick={() => setRefs(h, [...h.pinned.map((x) => x.id), e.id])}>근거로 연결</button>} />)}
          </div>
        ))}
      </>}
    </Modal>
  );
}

function RaDraftModal({ ins, hz, onClose }) {
  const cand = hz.filter((h) => h.priority !== 'good' && h.hid);
  const [kind, setKind] = useState(ins.type === '특별점검' ? '수시 위험성평가' : '정기 위험성평가'); const [dept, setDept] = useState('');
  const [pick, setPick] = useState(() => new Set(cand.map((h) => h.hid))); const [busy, setBusy] = useState(false); const [done, setDone] = useState(null);
  const run = async () => { setBusy(true); try { setDone(await api.post(`/api/inspect/${ins.id}/ra-draft`, { kind, dept, hids: [...pick] })); } catch (e) { alert(e.message); } setBusy(false); };
  const dl = async (url, ext) => download(await api.blob('GET', url), `${done.record.code}_위험성평가표.${ext}`);
  return (
    <Modal title="사진 기반 위험성평가 초안" onClose={onClose} footer={done ? <button className="btn primary" onClick={onClose}>닫기</button> : <><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={busy || !pick.size} onClick={run} data-testid="ins4-ra-run">{busy ? '만드는 중…' : `${pick.size}건으로 초안 만들기`}</button></>}>
      <div className="notice warn small">{RA_DRAFT_NOTICE}</div>
      {done ? <div data-testid="ins4-ra-done">
        <p>위험성평가 작업표 <b>{done.record.code}</b>(평가 행 {done.rows}개)를 만들었습니다. 빈도·강도와 현재 안전조치를 현장에서 확인해 채워 주세요.</p>
        <div className="row" style={{ gap: 8 }}><button className="btn sm" onClick={() => navigate(`/ra/${done.record.id}`)}>작업표 열기</button><button className="btn sm" onClick={() => dl(done.xlsx, 'xlsx')}>Excel</button><button className="btn sm" onClick={() => dl(done.pptx, 'pptx')}>PPTX</button></div>
      </div> : <>
        <div className="form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label className="small">평가 유형<select className="input" value={kind} onChange={(e) => setKind(e.target.value)} data-testid="ins4-ra-kind">{RA_DRAFT_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="small">부서(선택)<input className="input" value={dept} maxLength={60} onChange={(e) => setDept(e.target.value)} /></label>
        </div>
        <div className="small muted" style={{ margin: '6px 0' }}>평가 방법·척도는 사내 기본 기준(관리자 설정)을 따릅니다. 양호 확인 항목은 제외됩니다.</div>
        <div className="ins4-pick">{cand.map((h) => <label key={h.hid} className="small row" style={{ gap: 6 }}><input type="checkbox" checked={pick.has(h.hid)} onChange={(e) => setPick((s) => { const n = new Set(s); if (e.target.checked) n.add(h.hid); else n.delete(h.hid); return n; })} />사진 {h.photoNo}-{h.no} [{pLabel(h.priority)}] {h.name}</label>)}</div>
        {!cand.length && <div className="small muted">초안에 넣을 위험요인이 없습니다.</div>}
      </>}
    </Modal>
  );
}

function ActionRow({ a, onChanged, staff, site }) {
  const [st, setSt] = useState(a.stored); const [result, setResult] = useState(a.result); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const choices = site ? ACTION_SITE_STATES : ACTION_STORED;
  const save = async () => { setBusy(true); try { await api.post(`/api/inspect/actions/${a.id}/state`, { state: st, result, note }); setNote(''); onChanged(); } catch (e) { alert(e.message); } setBusy(false); };
  const upPhoto = async (f) => { if (!f) return; setBusy(true); try { const fd = new FormData(); fd.append('file', await toJpeg(f), 'done.jpg'); await api.post(`/api/inspect/actions/${a.id}/photo`, fd); onChanged(); } catch (e) { alert(e.message); } setBusy(false); };
  const can = staff || site;
  return (
    <tr data-testid="ins4-act-row">
      <td><a href={`/tasks/${a.id}`} onClick={(e) => { e.preventDefault(); navigate(`/tasks/${a.id}`); }}>{a.inspectNo}</a>{a.demo && <Badge cls="gray">DEMO</Badge>}</td>
      <td>{a.title.replace(/^\[현장점검\]\s*/, '')}<div className="small muted">{a.siteName || '사업장 미지정'} · <a href={`/inspect/${a.inspectId}?photo=${a.inspectPhoto}`} onClick={(e) => { e.preventDefault(); navigate(`/inspect/${a.inspectId}?photo=${a.inspectPhoto}`); }}>원본 사진</a> · <a href="#" onClick={async (e) => { e.preventDefault(); try { const r = await api.post('/api/improve', { photoId: a.inspectPhoto, hid: a.inspectHid }); navigate(`/inspect/improve/${r.item.id}`); } catch (er) { alert(er.message); } }} data-testid="ins4-act-improve">개선 전후 비교</a></div></td>
      <td>{a.assigneeName || '-'}<div className="small muted">{a.dueAt || '기한 미정'}</div></td>
      <td><Badge cls={stateTone(a.state)}>{a.state}</Badge>{a.stale && <div className="small warn-text">{a.ageDays}일 변동 없음</div>}{a.finalAt && <div className="small muted">확인 {a.finalAt} {a.finalByName}</div>}</td>
      <td>
        {can ? <div className="ins4-act-edit">
          <select className="input sm" value={choices.includes(st) ? st : ''} onChange={(e) => setSt(e.target.value)} aria-label="처리상태" data-testid="ins4-act-state"><option value="" disabled>처리상태 선택</option>{choices.map((s) => <option key={s}>{s}</option>)}</select>
          <input className="input sm" value={result} placeholder="조치결과" maxLength={2000} onChange={(e) => setResult(e.target.value)} aria-label="조치결과" data-testid="ins4-act-result" />
          {staff && <input className="input sm" value={note} placeholder="검토 의견(선택)" maxLength={500} onChange={(e) => setNote(e.target.value)} aria-label="검토 의견" />}
          <button className="btn xs primary" disabled={busy || !choices.includes(st)} onClick={save} data-testid="ins4-act-save">반영</button>
          <label className="btn xs">완료사진 {a.photos.length}장<input type="file" accept="image/*" hidden onChange={(e) => { upPhoto(e.target.files[0]); e.target.value = ''; }} data-testid="ins4-act-photo" /></label>
        </div> : <span className="small">{a.result || '-'}</span>}
        {a.reviewNote && <div className="small muted" style={{ whiteSpace: 'pre-line' }}>{a.reviewNote.split('\n').slice(-2).join('\n')}</div>}
      </td>
    </tr>
  );
}
function ActionTable({ list, reload }) {
  const store = useStore();
  if (!list.length) return <Empty icon="🛠">등록된 개선조치가 없습니다.</Empty>;
  return <div className="table-wrap"><table className="table ins4-act"><thead><tr><th>지적사항 번호</th><th>발견사항</th><th>담당·기한</th><th>처리상태</th><th>처리</th></tr></thead>
    <tbody>{list.map((a) => <ActionRow key={`${a.id}-${a.updatedAt}`} a={a} onChanged={reload} staff={store.canEdit} site={store.isSiteUser} />)}</tbody></table></div>;
}
function ActionsModal({ ins, hz, onClose }) {
  const store = useStore(); const [d, setD] = useState(null);
  const load = () => api.get(`/api/inspect/actions?inspectionId=${ins.id}`).then(setD).catch((e) => alert(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const taken = new Set((d?.actions || []).map((a) => a.inspectHid));
  const cand = hz.filter((h) => h.priority !== 'good' && h.hid && !taken.has(h.hid));
  const [pick, setPick] = useState({}); const [busy, setBusy] = useState(false);
  const users = (store.users || []).filter((u) => u.active !== false);
  const reg = async () => {
    const items = Object.entries(pick).filter(([, v]) => v.on).map(([hid, v]) => { const h = cand.find((x) => x.hid === hid); return { photoId: h.photoId, hid, assignee: v.assignee || null, dueAt: v.dueAt || '' }; });
    setBusy(true); try { const r = await api.post(`/api/inspect/${ins.id}/actions`, { items }); store.toast?.(`개선조치 ${r.created.length}건 등록${r.skipped.length ? ` · 건너뜀 ${r.skipped.length}` : ''}`); setPick({}); load(); } catch (e) { alert(e.message); } setBusy(false);
  };
  const upd = (hid, patch) => setPick((p) => ({ ...p, [hid]: { ...(p[hid] || {}), ...patch } }));
  const exportX = async () => download(await api.blob('GET', `/api/inspect/actions/export?inspectionId=${ins.id}`), `${ins.title}-개선조치_관리대장.xlsx`);
  return (
    <Modal title="개선조치 등록·관리" size="lg" onClose={onClose} footer={<><button className="btn" onClick={exportX} data-testid="ins4-act-export">관리대장 Excel</button><button className="btn" onClick={onClose}>닫기</button></>}>
      <div className="small muted">개선조치는 기존 업무(업무·후속조치)로 등록되어 일정·알림·변경이력과 연결됩니다. 완료·보완 필요·해당 없음은 본사 담당자가 확인하며, 기한이 지나면 '기한 초과'로 표시됩니다. Safety Guardians로 보내지 않습니다.</div>
      {store.canEdit && cand.length > 0 && <div className="ins4-reg" data-testid="ins4-act-reg">
        <b className="small">새로 등록할 위험요인</b>
        {cand.map((h) => <div key={h.hid} className="row small" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap', margin: '3px 0' }}>
          <input type="checkbox" checked={!!pick[h.hid]?.on} onChange={(e) => upd(h.hid, { on: e.target.checked })} aria-label={`${h.name} 선택`} data-testid="ins4-act-pick" />
          <span style={{ minWidth: 220 }}>사진 {h.photoNo}-{h.no} [{pLabel(h.priority)}] {h.name}</span>
          <select className="input sm" style={{ width: 140 }} value={pick[h.hid]?.assignee || ''} onChange={(e) => upd(h.hid, { assignee: e.target.value })} aria-label="담당자"><option value="">담당자 미지정</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          <input className="input sm" type="date" style={{ width: 150 }} value={pick[h.hid]?.dueAt || ''} onChange={(e) => upd(h.hid, { dueAt: e.target.value })} aria-label="개선 예정일" />
        </div>)}
        <button className="btn sm primary" disabled={busy || !Object.values(pick).some((v) => v.on)} onClick={reg} data-testid="ins4-act-run">{busy ? '등록 중…' : '선택한 위험요인 개선조치 등록'}</button>
      </div>}
      {!d ? <Spinner /> : <ActionTable list={d.actions} reload={load} />}
    </Modal>
  );
}

function OutputsModal({ ins, photos, onClose }) {
  const [kind, setKind] = useState('report'); const def = OUTPUT_KINDS[kind];
  const [fmt, setFmt] = useState('pdf'); const [layout, setLayout] = useState('a4p'); const [per, setPer] = useState(2); const [part, setPart] = useState(1); const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ inspector: ins.inspector || '', opinion: ins.opinion || '', followPlan: ins.followPlan || '' }); const [saved, setSaved] = useState(true);
  const f = def.formats.includes(fmt) ? fmt : def.formats[0];
  const parts = Math.max(1, Math.ceil(photos.filter((p) => p.state !== '분석 제외').length / 20)); const split = !['findings', 'ledger', 'exec'].includes(kind) && parts > 1;
  const papers = Object.entries(SHEET_PAPERS).filter(([k, v]) => (f === 'pptx' ? !!v.in : true));
  const lay = papers.some(([k]) => k === layout) ? layout : papers[0][0];
  const saveForm = async () => { try { await api.patch(`/api/inspect/${ins.id}`, form); setSaved(true); } catch (e) { alert(e.message); } };
  const run = async () => {
    setBusy(true);
    try {
      const q = new URLSearchParams({ format: f, ...(kind === 'sheet' ? { layout: lay, per: String(per) } : {}), ...(split ? { part: String(part) } : {}) });
      const blob = await api.blob('GET', `/api/inspect/${ins.id}/output/${kind}?${q}`);
      download(blob, `${ins.title}-${kind === 'special' ? '특별점검 결과보고서' : def.label}${kind === 'sheet' ? `-${SHEET_PAPERS[lay].label}-${per}장` : ''}${split ? `-${part}of${parts}` : ''}.${EXT[f]}`);
    } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <Modal title="점검 결과물 만들기" size="lg" onClose={onClose} footer={<><button className="btn" onClick={onClose}>닫기</button><button className="btn primary" disabled={busy} onClick={run} data-testid="ins4-out-run">{busy ? '만드는 중…' : `${FORMAT_LABEL[f]} 내려받기`}</button></>}>
      <div className="ins4-out-kinds" role="radiogroup" aria-label="결과물 종류">
        {Object.entries(OUTPUT_KINDS).filter(([, v]) => !v.period).map(([k, v]) => <label key={k} className={`ins4-kind${k === kind ? ' on' : ''}`}><input type="radio" name="kind" checked={k === kind} onChange={() => setKind(k)} data-testid={`ins4-out-${k}`} />{v.no}. {v.label}</label>)}
        <div className="small muted">7. 사업장별 요약·9. 위험유형별 통계는 사진 자료실의 '기간 결과물'에서 만듭니다.</div>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
        <label className="small">형식 <select className="input sm" value={f} onChange={(e) => setFmt(e.target.value)} data-testid="ins4-out-fmt">{def.formats.map((x) => <option key={x} value={x}>{FORMAT_LABEL[x]}</option>)}</select></label>
        {kind === 'sheet' && <><label className="small">레이아웃 <select className="input sm" value={lay} onChange={(e) => setLayout(e.target.value)} data-testid="ins4-out-layout">{papers.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
          <label className="small">쪽당 사진 <select className="input sm" value={per} onChange={(e) => setPer(Number(e.target.value))} data-testid="ins4-out-per">{SHEET_PER.map((n) => <option key={n} value={n}>{n}장</option>)}</select></label></>}
        {split && <label className="small">나눔 <select className="input sm" value={part} onChange={(e) => setPart(Number(e.target.value))}>{Array.from({ length: parts }, (_, i) => <option key={i} value={i + 1}>{i + 1}/{parts}부</option>)}</select></label>}
      </div>
      <div className="small muted">AI 초안과 담당자 검토 완료본은 결과물 안에 사진마다 구분해 표시됩니다. 위험 수준은 점검 우선순위이며 위험성평가 점수가 아닙니다.</div>
      {['report', 'special', 'exec', 'meeting'].includes(kind) && <fieldset className="ins4-form" disabled={!ins.canEdit}>
        <legend className="small">보고서 담당자 작성 항목{ins.canEdit ? '' : '(작성자만 수정)'}</legend>
        <label className="small">점검자<input className="input" value={form.inspector} maxLength={60} onChange={(e) => { setForm({ ...form, inspector: e.target.value }); setSaved(false); }} /></label>
        <label className="small">종합의견(담당자 작성 — AI가 쓰지 않음)<textarea className="input" rows={3} maxLength={2000} value={form.opinion} onChange={(e) => { setForm({ ...form, opinion: e.target.value }); setSaved(false); }} data-testid="ins4-opinion" /></label>
        <label className="small">후속관리 계획<textarea className="input" rows={2} maxLength={1000} value={form.followPlan} onChange={(e) => { setForm({ ...form, followPlan: e.target.value }); setSaved(false); }} /></label>
        {ins.canEdit && <button className="btn sm" disabled={saved} onClick={saveForm} data-testid="ins4-form-save">{saved ? '저장됨' : '저장'}</button>}
      </fieldset>}
    </Modal>
  );
}

// ───────── 기간 결과물(사업장별 요약·위험유형별 통계) ─────────
export function PeriodOutputs() {
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [busy, setBusy] = useState('');
  const run = async (kind, fmt) => { setBusy(`${kind}${fmt}`); try { const q = new URLSearchParams({ format: fmt, ...(from ? { from } : {}), ...(to ? { to } : {}) }); download(await api.blob('GET', `/api/inspect/outputs/${kind}?${q}`), `${OUTPUT_KINDS[kind].label}.${fmt}`); } catch (e) { alert(e.message); } setBusy(''); };
  return (
    <details className="card" style={{ marginTop: 12 }} data-testid="ins4-period"><summary className="card-b"><b>기간 결과물</b> <span className="small muted">사업장별 점검결과 요약 · 위험유형별 통계(볼 수 있는 점검만)</span></summary>
      <div className="card-b row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="input sm" type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="시작일" /> ~ <input className="input sm" type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="종료일" />
        {['site', 'stats'].map((k) => <span key={k} className="row" style={{ gap: 4 }}><b className="small">{OUTPUT_KINDS[k].label}</b>
          {OUTPUT_KINDS[k].formats.map((f) => <button key={f} className="btn xs" disabled={!!busy} onClick={() => run(k, f)} data-testid={`ins4-period-${k}-${f}`}>{busy === `${k}${f}` ? '…' : FORMAT_LABEL[f]}</button>)}</span>)}
      </div>
    </details>
  );
}

// ───────── 개선조치 현황(전체) ─────────
export function InspectActions() {
  const store = useStore(); const [d, setD] = useState(null); const [state, setState] = useState(''); const [err, setErr] = useState('');
  const load = () => api.get(`/api/inspect/actions${state ? `?state=${encodeURIComponent(state)}` : ''}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const exportX = async () => download(await api.blob('GET', '/api/inspect/actions/export'), '개선조치_관리대장.xlsx');
  return (
    <div>
      <PageHead title="개선조치 현황" crumb={CRUMB} desc="현장점검에서 등록한 개선조치(업무)의 처리상태입니다. 완료 확인은 본사 담당자가 합니다.">
        <button className="btn sm" onClick={exportX} data-testid="ins4-all-export">관리대장 Excel</button>
      </PageHead>
      {err && <div className="notice warn">{err}</div>}
      {!d ? <Spinner /> : <>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '6px 0' }} data-testid="ins4-all-counts">
          <button className={`btn xs${!state ? ' primary' : ''}`} onClick={() => setState('')}>전체</button>
          {d.states.map((s) => <button key={s} className={`btn xs${state === s ? ' primary' : ''}`} onClick={() => setState(s)}>{s} {d.counts[s] ?? 0}</button>)}
          {d.stale > 0 && <span className="small warn-text">14일 이상 변동 없는 조치 {d.stale}건</span>}
        </div>
        <ActionTable list={d.actions} reload={load} />
        {store.isSiteUser && <div className="small muted">사업장 계정은 조치 예정·조치 진행·완료 확인 요청까지 바꿀 수 있습니다.</div>}
      </>}
    </div>
  );
}
