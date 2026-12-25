// 7단계 5차 화면 — 현장사진 교육·홍보 연계(7-N)·위험요인 찾기 모드·아차사고·양호사례(7-O)
// AI를 부르지 않는다. 공개되는 위험영역은 담당자가 검토 완료한 것만이고, 참여자가 찾은 다른 위험요인도 기록한다.
import React, { useEffect, useRef, useState } from 'react';
import { useStore, navigate, useRoute } from '../store.jsx';
import { api } from '../api.js';
import { download } from '../util.js';
import { PageHead, Badge, Empty, Modal, Spinner } from '../components/ui.jsx';
import { EDU_KINDS, EDU_STEPS, EDU_NOTICE, INTERNAL_MARK, PRIVACY_NOTE, CASE_TYPES, CASE_NOTICE, GOOD_CATEGORIES, APPLICABILITY, goodCategoryOf } from '@shared/inspect5.js';

const CRUMB = '10. AI 현장점검';
const FMT_LABEL = { pptx: 'PowerPoint(PPTX)', pdf: 'PDF', html: 'HTML(인쇄용)', xlsx: 'Excel' };
const go = (p) => (e) => { e.preventDefault(); navigate(p); };
const shareTone = (s) => (s === '승인' ? 'green' : s === '반려' ? 'red' : s === '승인 요청' ? 'orange' : 'gray');
const caseTone = (s) => (/확정|확인$/.test(s) ? 'green' : /해당 없음/.test(s) ? 'gray' : 'orange');
const CASE_PATH = { nearmiss: 'nearmisses', goodcase: 'goodcases' };

function useAuthImage(url) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!url) return undefined; let u = null; let off = false;
    api.blob('GET', url).then((b) => { if (!off) { u = URL.createObjectURL(b); setSrc(u); } }).catch(() => setSrc(null));
    return () => { off = true; if (u) URL.revokeObjectURL(u); };
  }, [url]);
  return src;
}

// ───────── 점검 화면 안 '교육·사례 활용' 도구 ─────────
export function InspectEduPanel({ ins, photos, reload }) {
  const store = useStore(); const [open, setOpen] = useState('');
  const usable = photos.filter((p) => p.state !== '개인정보 검토' && (p.hazards || []).some((h) => h.priority !== 'good'));
  const share = ins.share || { state: '미요청' };
  return (
    <div className="card ins5-use" style={{ margin: '8px 0' }} data-testid="ins5-panel"><div className="card-b row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <b className="small">교육·사례 활용</b>
      <button className="btn sm primary" disabled={!usable.length} onClick={() => setOpen('edu')} data-testid="ins5-edu">교육·홍보자료(12종)</button>
      <button className="btn sm" disabled={!photos.length} onClick={() => navigate(`/inspect/${ins.id}/find`)} data-testid="ins5-find">위험요인 찾기 모드</button>
      {store.user?.role !== 'viewer' && <button className="btn sm" disabled={!photos.length} onClick={() => setOpen('case')} data-testid="ins5-case">아차사고·양호사례 등록</button>}
      <span className="small muted">외부 공개·공유 <Badge cls={shareTone(share.state)}>{share.state}</Badge></span>
      {!usable.length && photos.length > 0 && <span className="small muted">개인정보 확인을 마치고 위험요인이 기록된 사진이 있어야 교육자료를 만들 수 있습니다.</span>}
      {open === 'edu' && <EduModal ins={ins} photos={usable} onClose={() => { setOpen(''); reload(); }} />}
      {open === 'case' && <CaseModal ins={ins} photos={photos} onClose={() => setOpen('')} />}
    </div></div>
  );
}

function SharePanel({ ins, onChange }) {
  const store = useStore(); const [share, setShare] = useState(ins.share || { state: '미요청' }); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const act = async (action) => {
    setBusy(true);
    try { const r = await api.post(`/api/inspect/${ins.id}/share`, { action, note }); setShare(r.share); setNote(''); onChange?.(r.share); } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <div className="ins5-share" data-testid="ins5-share">
      <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <b className="small">외부 공개·다른 회원 공유 승인</b><Badge cls={shareTone(share.state)}>{share.state}</Badge>
        {share.approveNote && <span className="small muted">의견: {share.approveNote}</span>}
      </div>
      <div className="small muted">승인 전에는 '내부 교육용' 자료만 만들 수 있습니다. 승인되면 사업장명·작성자 정보를 뺀 외부 공개본을 만들 수 있습니다.</div>
      {(ins.canEdit || store.isAdmin) && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
          <input className="input sm" style={{ flex: 1, minWidth: 160 }} placeholder="요청 목적·승인 의견" value={note} onChange={(e) => setNote(e.target.value)} aria-label="공유 승인 메모" />
          {ins.canEdit && ['미요청', '반려'].includes(share.state) && <button className="btn sm" disabled={busy} onClick={() => act('request')} data-testid="ins5-share-request">승인 요청</button>}
          {ins.canEdit && share.state === '승인 요청' && <button className="btn sm" disabled={busy} onClick={() => act('cancel')}>요청 취소</button>}
          {store.isAdmin && share.state === '승인 요청' && <><button className="btn sm primary" disabled={busy} onClick={() => act('approve')} data-testid="ins5-share-approve">승인</button><button className="btn sm" disabled={busy} onClick={() => act('reject')}>반려</button></>}
        </div>
      )}
    </div>
  );
}

function EduModal({ ins, photos, onClose }) {
  const [kind, setKind] = useState('worker'); const def = EDU_KINDS[kind];
  const [fmt, setFmt] = useState('pptx'); const [aud, setAud] = useState('internal'); const [pick, setPick] = useState(() => photos.slice(0, 6).map((p) => p.id));
  const [links, setLinks] = useState(null); const [share, setShare] = useState(ins.share || { state: '미요청' }); const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/api/inspect/${ins.id}/edu-links`).then(setLinks).catch(() => setLinks({ links: {}, sources: 0 })); }, [ins.id]);
  const f = def.formats?.includes(fmt) ? fmt : def.formats?.[0];
  const toggle = (id) => setPick((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= 6 ? x : [...x, id]));
  const run = async () => {
    setBusy(true);
    try {
      const q = new URLSearchParams({ format: f, photos: pick.join(','), ...(aud === 'external' ? { audience: 'external' } : {}) });
      download(await api.blob('GET', `/api/inspect/${ins.id}/edu/${kind}?${q}`), `${ins.title}-${def.label}${aud === 'external' ? '-외부공개본' : ''}.${f}`);
    } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <Modal title="현장사진 교육·홍보자료 만들기" size="lg" onClose={onClose} footer={<><button className="btn" onClick={onClose}>닫기</button>
      {def.built ? <button className="btn primary" disabled={busy || !pick.length} onClick={run} data-testid="ins5-edu-run">{busy ? '만드는 중…' : `${def.label} 내려받기`}</button>
        : <button className="btn primary" disabled={!links?.links?.[kind]} onClick={() => navigate(links.links[kind])} data-testid="ins5-edu-link">홍보물 제작 화면으로</button>}</>}>
      <p className="small warn-text">{EDU_NOTICE}</p>
      <div className="ins4-out-kinds" role="radiogroup" aria-label="교육·홍보자료 종류">
        {Object.entries(EDU_KINDS).map(([k, v]) => <label key={k} className={`ins4-kind${k === kind ? ' on' : ''}`}><input type="radio" name="edukind" checked={k === kind} onChange={() => setKind(k)} data-testid={`ins5-kind-${k}`} /> {v.no}. {v.label}{v.link ? ' ↗' : ''}</label>)}
      </div>
      {def.built ? (<>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
          <label className="small">형식 <select className="input sm" value={f} onChange={(e) => setFmt(e.target.value)} data-testid="ins5-edu-fmt">{def.formats.map((x) => <option key={x} value={x}>{FMT_LABEL[x]}</option>)}</select></label>
          <label className="small">대상 <select className="input sm" value={aud} onChange={(e) => setAud(e.target.value)} data-testid="ins5-edu-aud"><option value="internal">내부 교육용</option><option value="external" disabled={share.state !== '승인'}>외부 공개본{share.state !== '승인' ? '(승인 필요)' : ''}</option></select></label>
        </div>
        <div className="small"><b>넣을 사진</b>(최대 6장 · 개인정보 처리본만 사용)</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '4px 0 8px' }}>
          {photos.map((p, i) => <label key={p.id} className="small"><input type="checkbox" checked={pick.includes(p.id)} onChange={() => toggle(p.id)} /> 사진 {i + 1} {p.name}{p.state === '사용자 검토 완료' ? '' : ' (AI 초안)'}</label>)}
        </div>
        {['worker', 'manager', 'special'].includes(kind) && <div className="small muted">구성: {EDU_STEPS.map((s, i) => `${i + 1}. ${s}`).join(' · ')}</div>}
        {kind === 'compare' && <div className="small muted">위험요인에 담당자가 연결한 사고사례만 비교합니다(없으면 빈 표). 근거 연결은 '관련 법령·사고사례'에서 합니다.</div>}
        {kind === 'quiz' && <div className="small muted">정답은 점검 기록의 위험 항목입니다. AI가 찾은 위험요인만이 정답은 아니므로 다른 의견은 토의로 확인합니다.</div>}
        {kind === 'tbm' && <div className="small muted">참석자 확인란은 비어 있습니다. 서명·참여 기록은 현장에서 직접 작성합니다.</div>}
      </>) : (
        <div className="ins5-link" data-testid="ins5-link-info">
          <p className="small">{def.label}은(는) 기존 <b>홍보물 제작</b> 화면에서 만듭니다. 현장사진은 넣지 않고, 담당자가 연결한 근거 자료와 확정 사례 <b>{links ? links.sources : '…'}건</b>을 근거로 넘깁니다.</p>
          {links?.links?.pptWizard && <p className="small">교육 PPT를 기존 제작 화면에서 만들려면 <a href={links.links.pptWizard} onClick={go(links.links.pptWizard)} data-testid="ins5-ppt-wizard">교육 PPT 제작으로 이동</a>.</p>}
        </div>
      )}
      <p className="small muted">{INTERNAL_MARK} {PRIVACY_NOTE}</p>
      <SharePanel ins={{ ...ins, share }} onChange={setShare} />
    </Modal>
  );
}

// ───────── 아차사고·양호사례 등록(점검 사진에서) ─────────
const NM_FIELDS = [['title', '제목', 'text', true], ['occurredAt', '발생일', 'date'], ['place', '발생장소', 'text'], ['work', '작업내용', 'text'], ['situation', '당시 상황(직접 확인한 내용, 10자 이상)', 'area', true], ['conditions', '사고로 이어질 수 있었던 조건', 'area'], ['expectedDamage', '예상 피해', 'text'], ['cause', '확인된 원인', 'area'], ['extraReview', '추가 검토사항', 'area'], ['prevention', '재발방지대책', 'area'], ['followUp', '후속조치', 'area']];
const GC_FIELDS = [['title', '사례명', 'text', true], ['category', '사례 분류', 'cat'], ['process', '공정', 'text'], ['improvement', '확인된 개선내용', 'area', true], ['target', '적용대상', 'text'], ['effect', '기대효과', 'area'], ['applicability', '다른 사업장 적용 가능성', 'app'], ['extraCheck', '추가 확인사항', 'area']];
function CaseFields({ kind, form, set }) {
  return (kind === 'nearmiss' ? NM_FIELDS : GC_FIELDS).map(([k, label, type, req]) => (
    <label key={k} className="ins5-field"><span className="small">{label}{req ? ' *' : ''}</span>
      {type === 'area' ? <textarea className="input" rows={2} value={form[k] || ''} onChange={(e) => set(k, e.target.value)} data-testid={`ins5-case-${k}`} />
        : type === 'cat' ? <select className="input" value={form[k] || ''} onChange={(e) => set(k, e.target.value)} data-testid="ins5-case-category"><option value="">선택</option>{GOOD_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          : type === 'app' ? <select className="input" value={form[k] || '검토 필요'} onChange={(e) => set(k, e.target.value)}>{APPLICABILITY.map((c) => <option key={c}>{c}</option>)}</select>
            : <input className="input" type={type} value={form[k] || ''} onChange={(e) => set(k, e.target.value)} data-testid={`ins5-case-${k}`} />}
    </label>
  ));
}
export function CaseModal({ ins, photos = [], onClose, onSaved }) {
  const [kind, setKind] = useState('nearmiss'); const [photoId, setPhotoId] = useState(photos[0]?.id || ''); const [hid, setHid] = useState('');
  const [form, setForm] = useState({ occurredAt: ins?.date || '', place: ins?.area || '', work: ins?.work || '', process: ins?.process || '' }); const [busy, setBusy] = useState(false); const [done, setDone] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const hz = (photos.find((p) => p.id === photoId)?.hazards || []);
  const pickHz = (v) => { setHid(v); const h = hz.find((x) => x.hid === v); if (h && kind === 'goodcase') setForm((f) => ({ ...f, category: f.category || goodCategoryOf(h.category), title: f.title || `${h.name} 양호사례` })); if (h && kind === 'nearmiss') setForm((f) => ({ ...f, conditions: f.conditions || [h.name, h.scenario].filter(Boolean).join(' — ') })); };
  const save = async () => {
    setBusy(true);
    try { const r = await api.post('/api/inspect/cases', { kind, ...form, photoId: photoId || undefined, hid: hid || undefined }); setDone(r.case); onSaved?.(r.case); } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <Modal title="아차사고·양호사례 등록" size="lg" onClose={onClose} footer={<><button className="btn" onClick={onClose}>닫기</button>{!done && <button className="btn primary" disabled={busy} onClick={save} data-testid="ins5-case-save">{busy ? '저장 중…' : '등록(검토 전)'}</button>}</>}>
      {done ? <div data-testid="ins5-case-done"><p>등록했습니다: <a href={`/${CASE_PATH[done.type]}/${done.id}`} onClick={go(`/${CASE_PATH[done.type]}/${done.id}`)}>{done.code} {done.title}</a> <Badge cls="orange">{done.status}</Badge></p><p className="small muted">본사 담당자가 확인하면 {done.type === 'goodcase' ? '확정 우수사례' : '담당자 확인'} 상태가 됩니다. 목록은 <a href="/inspect/cases" onClick={go('/inspect/cases')}>아차사고·양호사례</a>.</p></div> : (<>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} role="radiogroup" aria-label="사례 종류">
          {Object.entries(CASE_TYPES).map(([k, v]) => <label key={k} className={`ins4-kind${k === kind ? ' on' : ''}`}><input type="radio" name="casekind" checked={k === kind} onChange={() => setKind(k)} data-testid={`ins5-case-kind-${k}`} /> {v}</label>)}
        </div>
        <p className="small warn-text">{CASE_NOTICE[kind]}</p>
        {photos.length > 0 && <div className="row" style={{ gap: 8, flexWrap: 'wrap', margin: '6px 0' }}>
          <label className="small">관련 사진 <select className="input sm" value={photoId} onChange={(e) => { setPhotoId(e.target.value); setHid(''); }} data-testid="ins5-case-photo"><option value="">없음</option>{photos.map((p, i) => <option key={p.id} value={p.id}>사진 {i + 1} {p.name}</option>)}</select></label>
          {hz.length > 0 && <label className="small">관련 위험부위 <select className="input sm" value={hid} onChange={(e) => pickHz(e.target.value)} data-testid="ins5-case-hid"><option value="">선택 안 함</option>{hz.map((h) => <option key={h.hid} value={h.hid}>{h.no}. {h.name}</option>)}</select></label>}
        </div>}
        <div className="ins5-form"><CaseFields kind={kind} form={form} set={set} /></div>
      </>)}
    </Modal>
  );
}

// ───────── 위험요인 찾기 모드(교육 참여형) ─────────
export function InspectFindRoute() { const { path } = useRoute(); return <InspectFind key={path} id={path.split('/')[2]} />; }
export function InspectFind({ id }) {
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [idx, setIdx] = useState(0);
  useEffect(() => { api.get(`/api/inspect/${id}`).then(setD).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <div className="page"><PageHead title="위험요인 찾기" crumb={CRUMB} /><Empty>{err}</Empty></div>;
  if (!d) return <Spinner />;
  const photos = d.photos.filter((p) => p.state !== '개인정보 검토');
  const ph = photos[Math.min(idx, photos.length - 1)];
  return (
    <div className="page">
      <PageHead title="위험요인 찾기" crumb={CRUMB} desc="사진을 보고 위험해 보이는 곳을 눌러 표시한 뒤, 담당자가 검토한 위험영역과 비교합니다. AI가 찾은 위험요인만이 정답은 아니며, 새로 찾은 위험요인은 기록해 담당자가 검토합니다.">
        <button className="btn" onClick={() => navigate(`/inspect/${id}`)}>점검으로 돌아가기</button>
      </PageHead>
      <div className="small muted" style={{ marginBottom: 6 }}>{d.inspection.title} · {PRIVACY_NOTE} 참여자 이름·얼굴은 기록하지 않으며 개인별 점수를 매기지 않습니다.</div>
      {!photos.length ? <Empty>개인정보 확인을 마친 사진이 없습니다.</Empty> : (<>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {photos.map((p, i) => <button key={p.id} className={`btn sm${p.id === ph.id ? ' primary' : ''}`} onClick={() => setIdx(i)} data-testid={`ins5-find-photo-${i}`}>사진 {i + 1}{p.state === '사용자 검토 완료' ? '' : ' (검토 전)'}</button>)}
        </div>
        <FindBoard key={ph.id} ph={ph} canPromote={d.inspection.canEdit} />
      </>)}
    </div>
  );
}
function FindBoard({ ph, canPromote }) {
  const store = useStore(); const src = useAuthImage(`/api/inspect/photos/${ph.id}/image`); const ref = useRef(null);
  const [picks, setPicks] = useState([]); const [result, setResult] = useState(null); const [reveal, setReveal] = useState(null); const [msg, setMsg] = useState(''); const [sessions, setSessions] = useState([]);
  const loadS = () => api.get(`/api/inspect/photos/${ph.id}/find/sessions`).then((r) => setSessions(r.sessions)).catch(() => {});
  useEffect(() => { loadS(); }, [ph.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const viewer = store.user?.role === 'viewer';
  const onClick = (e) => {
    if (result || viewer) return; const r = ref.current.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * 1000); const y = Math.round(((e.clientY - r.top) / r.height) * 1000);
    setPicks((p) => (p.length >= 30 ? p : [...p, { x, y, note: '' }]));
  };
  const submit = async () => { try { const r = await api.post(`/api/inspect/photos/${ph.id}/find/sessions`, { picks }); setResult(r.result || { pending: true, extras: r.session.extras.length }); loadS(); } catch (e) { alert(e.message); } };
  const doReveal = async () => { try { setReveal(await api.get(`/api/inspect/photos/${ph.id}/find/reveal`)); setMsg(''); } catch (e) { setMsg(e.message); } };
  const promote = async (sid, i, note) => { try { const r = await api.post(`/api/inspect/find-sessions/${sid}/promote`, { idx: i, name: note }); alert(`위험요인 ${r.hazard.no}번으로 반영했습니다(사용자 추가·확인 필요).${r.note ? `\n${r.note}` : ''}`); loadS(); setReveal(null); } catch (e) { alert(e.message); } };
  const found = new Set(result?.found || []);
  return (
    <div className="ins5-find">
      <div className="ins5-board" ref={ref} onClick={onClick} data-testid="ins5-board" role="img" aria-label="위험요인 찾기 사진(눌러서 표시)">
        {src ? <img src={src} alt="" draggable={false} /> : <div className="ins-thumb-ph" style={{ height: 240 }} />}
        {picks.map((p, i) => <span key={i} className="ins5-pick" style={{ left: `${p.x / 10}%`, top: `${p.y / 10}%` }}>{i + 1}</span>)}
        {reveal?.hazards.filter((h) => h.box).map((h) => <span key={h.no} className={`ins5-box${found.has(h.no) ? ' hit' : ''}`} style={{ left: `${h.box.x / 10}%`, top: `${h.box.y / 10}%`, width: `${h.box.w / 10}%`, height: `${h.box.h / 10}%` }}><b>{h.no}</b></span>)}
      </div>
      <div className="ins5-side">
        {!result ? (<>
          <p className="small">{viewer ? '조회 전용 계정은 표시를 저장할 수 없습니다. 공개된 위험영역만 볼 수 있습니다.' : '위험해 보이는 곳을 사진에서 눌러 주세요. 누른 곳마다 메모를 남길 수 있습니다.'}</p>
          {picks.map((p, i) => <div key={i} className="row" style={{ gap: 4, alignItems: 'center', marginBottom: 4 }}><span className="ins5-pick static">{i + 1}</span>
            <input className="input sm" style={{ flex: 1 }} placeholder="무엇이 위험해 보이나요?" value={p.note} onChange={(e) => setPicks((x) => x.map((y, k) => (k === i ? { ...y, note: e.target.value } : y)))} aria-label={`표시 ${i + 1} 메모`} />
            <button className="btn sm" onClick={() => setPicks((x) => x.filter((_, k) => k !== i))} aria-label={`표시 ${i + 1} 지우기`}>×</button></div>)}
          {!viewer && <button className="btn primary sm" disabled={!picks.length} onClick={submit} data-testid="ins5-find-submit">표시 저장</button>}
        </>) : (
          <div data-testid="ins5-find-result" className="small">
            {result.pending ? <p>검토 전 사진이라 맞춤 여부는 판단하지 않았습니다. 표시 {picks.length}곳은 추가 발견으로 기록했습니다.</p>
              : <p>담당자 검토 위험영역 {result.located}곳 중 <b>{result.found.length}곳</b>을 찾았습니다. 겹치지 않은 표시 {result.unmatched.length}곳은 <b>추가 발견</b>으로 기록해 담당자가 검토합니다.</p>}
            <button className="btn sm" onClick={() => { setPicks([]); setResult(null); setReveal(null); }}>다시 하기</button>
          </div>
        )}
        <button className="btn sm" style={{ marginTop: 8 }} onClick={doReveal} data-testid="ins5-find-reveal">위험영역 공개</button>
        {msg && <p className="small warn-text" data-testid="ins5-find-msg">{msg}</p>}
        {reveal && <div className="ins5-reveal" data-testid="ins5-reveal-list"><p className="small muted">{reveal.note}</p>
          {reveal.hazards.map((h) => <div key={h.no} className="ins5-rv"><b>{h.no}. {h.name}</b>{found.has(h.no) && <Badge cls="green">찾음</Badge>}{h.source === 'user' && <Badge cls="gray">사용자 추가</Badge>}
            <div className="small">{[h.fact, h.accidentType && `예상 재해: ${h.accidentType}`, h.scenario].filter(Boolean).join(' · ')}</div>
            {h.improvement && <div className="small">예방대책: {h.improvement}</div>}
            {h.fieldChecks?.length > 0 && <div className="small muted">현장 확인: {h.fieldChecks.join(', ')}</div>}</div>)}
        </div>}
        {sessions.length > 0 && <div className="ins5-sessions"><b className="small">참여 기록 {sessions.length}건</b>
          {sessions.slice(0, 10).map((s) => <div key={s.id} className="small" data-testid="ins5-session">{s.at?.slice(0, 16).replace('T', ' ')} · 표시 {s.picks.length} · {s.reviewed ? `찾음 ${s.found.length}` : '검토 전'} · 추가 발견 {s.extras.length}
            {s.extras.map((x, i) => <div key={i} style={{ marginLeft: 12 }}>· {x.note || '(메모 없음)'} <Badge cls={x.state === '위험요인 반영' ? 'green' : 'orange'}>{x.state}</Badge>
              {canPromote && x.state !== '위험요인 반영' && <button className="btn sm" style={{ marginLeft: 4 }} onClick={() => promote(s.id, i, x.note)} data-testid="ins5-promote">위험요인으로 반영</button>}</div>)}
          </div>)}
        </div>}
      </div>
    </div>
  );
}

// ───────── 아차사고·양호사례 목록·확인·사례집 ─────────
export function InspectCases() {
  const store = useStore(); const [kind, setKind] = useState(''); const [d, setD] = useState(null); const [open, setOpen] = useState(false);
  const load = () => api.get(`/api/inspect/cases${kind ? `?kind=${kind}` : ''}`).then(setD).catch((e) => setD({ cases: [], error: e.message }));
  useEffect(() => { load(); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const confirm = async (c, status) => { try { await api.post(`/api/inspect/cases/${c.id}/confirm`, { status }); load(); } catch (e) { alert(e.message); } };
  const book = async (k, f) => { try { download(await api.blob('GET', `/api/inspect/cases/book?kind=${k}&format=${f}`), `${CASE_TYPES[k]} 사례집.${f}`); } catch (e) { alert(e.message); } };
  return (
    <div className="page">
      <PageHead title="아차사고·양호사례" crumb={CRUMB} desc="현장사진과 등록자가 적은 상황 설명으로 아차사고와 양호사례를 관리합니다. 담당자가 확인한 사례만 사례집·교육자료에 들어갑니다.">
        {store.user?.role !== 'viewer' && <button className="btn primary" onClick={() => setOpen(true)} data-testid="ins5-cases-new">+ 신규 등록</button>}
      </PageHead>
      <div className="card"><div className="card-b row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="small">종류 <select className="input sm" value={kind} onChange={(e) => setKind(e.target.value)} data-testid="ins5-cases-kind"><option value="">전체</option>{Object.entries(CASE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <span className="small"><b>사례집</b>(확정분만)</span>
        {Object.entries(CASE_TYPES).map(([k, v]) => <span key={k} className="row" style={{ gap: 4 }}>{['pdf', 'pptx', 'html'].map((f) => <button key={f} className="btn sm" onClick={() => book(k, f)} data-testid={`ins5-book-${k}-${f}`}>{v} {f.toUpperCase()}</button>)}</span>)}
      </div></div>
      <p className="small warn-text">{CASE_NOTICE.nearmiss} {CASE_NOTICE.goodcase}</p>
      {!d ? <Spinner /> : d.error ? <Empty>{d.error}</Empty> : !d.cases.length ? <Empty>등록된 사례가 없습니다. 점검 화면의 '아차사고·양호사례 등록' 또는 위 '신규 등록'으로 만듭니다.</Empty> : (
        <div className="table-wrap"><table className="table" data-testid="ins5-cases-table">
          <thead><tr><th>종류</th><th>번호·제목</th><th>사업장</th><th>상태</th><th>확인</th>{d.canConfirm && <th>담당자 확인</th>}</tr></thead>
          <tbody>{d.cases.map((c) => (
            <tr key={c.id}>
              <td>{c.typeLabel}{c.demo && <Badge cls="gray">DEMO</Badge>}</td>
              <td><a href={`/${CASE_PATH[c.type]}/${c.id}`} onClick={go(`/${CASE_PATH[c.type]}/${c.id}`)}>{c.code} {c.title}</a><div className="small muted">{c.type === 'nearmiss' ? [c.occurredAt, c.place, c.situation?.slice(0, 60)].filter(Boolean).join(' · ') : [c.category, c.improvement?.slice(0, 60)].filter(Boolean).join(' · ')}</div>
                {c.inspectId && <a className="small" href={`/inspect/${c.inspectId}`} onClick={go(`/inspect/${c.inspectId}`)}>점검 보기</a>}</td>
              <td className="small">{c.siteName || '-'}</td>
              <td><Badge cls={caseTone(c.status)}>{c.status}</Badge></td>
              <td className="small">{c.confirmedAt ? `${c.confirmedByName || ''} ${c.confirmedAt}` : '-'}</td>
              {d.canConfirm && <td><select className="input sm" value={c.status} onChange={(e) => confirm(c, e.target.value)} aria-label={`${c.code} 상태`} data-testid="ins5-case-confirm">{d.states[c.type].map((s) => <option key={s}>{s}</option>)}</select></td>}
            </tr>))}</tbody>
        </table></div>
      )}
      {open && <CaseModal ins={null} onClose={() => { setOpen(false); load(); }} />}
    </div>
  );
}
