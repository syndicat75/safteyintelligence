// 7.5단계 3차 화면: 반복 위험요인(/inspect/recur) · 위험지도(/inspect/maps) · 설비 관리·QR(/inspect/equip) · 맞춤 점검표(/inspect/checklists) · 모바일 점검(/inspect/run/:id) · QR 진입(/q/:token)
// - 유사성·후보는 프로그램 제안이다. 같은 지적사항·같은 설비 연결은 담당자가 누른다.
// - 지도는 실제 등록된 점검 자료만 표시하고, 자료가 없는 구역은 '미점검'으로 둔다. 색상과 함께 아이콘·글자를 쓴다.
// - 점검표의 미점검 항목은 그대로 둔다(자동 적정 없음). 다른 기기와 저장이 겹치면 비교 후 다시 저장한다.
import React, { useEffect, useRef, useState } from 'react';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { download, fmtDateTime, kstDate } from '../util.js';
import { PageHead, Badge, Empty, Spinner, Link } from '../components/ui.jsx';
import { useAuthImage, decodeImage, drawPrepared, toBlob, uploadXhr, PriorityBadge } from './Inspect.jsx';
import { PIN_COLORS, CL_RESULTS, CL_BAD, BASIS_KINDS, SCORE_METHODS, clScore, clProgress, clDiff } from '@shared/improve3.js';
import { isPdf, openPdf, renderPage } from '../pdfPlan.js';
import './Inspect.css';
import { VoiceMemos } from '../VoiceMemo.jsx';
import { QrScanButton } from '../QrScan.jsx';

const CRUMB = '10. AI 현장점검';
const useMeta = () => { const [m, setM] = useState(null); useEffect(() => { api.get('/api/ims/meta').then(setM).catch(() => setM({ sites: [], clTypes: [], periods: [], mapKinds: [], taskKinds: [], reviewPoints: [] })); }, []); return m; };
const clsTone = (c) => (c === '개선완료 후 재발 의심' ? 'red' : c === '기존 미완료 사항' || c === '개선 진행 중 재확인' ? 'orange' : c === '최초 발견' ? 'blue' : 'gray');
const lastSeg = () => decodeURIComponent(window.location.pathname.split('/').filter(Boolean).pop() || '');
function AuthImg({ url, alt, style, testid }) { const src = useAuthImage(url); return src ? <img src={src} alt={alt} style={style} draggable={false} data-testid={testid} /> : <div className="imp-ph" style={{ minHeight: 60, ...style }}>불러오는 중</div>; }
const Err = ({ e }) => (e ? <div className="notice warn" role="alert">{e}</div> : null);
function SiteSel({ meta, value, onChange, all = true, testid }) {
  return <select className="input sm" style={{ width: 160 }} value={value} onChange={(e) => onChange(e.target.value)} aria-label="사업장" data-testid={testid}>{all && <option value="">전체 사업장</option>}{!all && <option value="">사업장 선택</option>}{(meta?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>;
}
function PinMark({ k, small }) { const d = PIN_COLORS[k] || PIN_COLORS.none; return <span className="ins-pr" style={{ '--c': d.color, fontSize: small ? 11 : 12 }} title={d.label}><b aria-hidden="true">{d.icon}</b>{d.label}</span>; }

// ═════════ 7.5-E 반복 위험요인 ═════════
export function RecurPage() {
  const meta = useMeta(); const [period, setPeriod] = useState('6m'); const [site, setSite] = useState(''); const [d, setD] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const load = () => api.get(`/api/ims/recur?period=${period}${site ? `&site=${site}` : ''}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { setD(null); load(); }, [period, site]);
  const link = async (c) => {
    if (!window.confirm(`후보 ${c.items.length}건을 같은 지적사항의 반복 발생으로 연결할까요?\n프로그램 제안이므로 사진과 내용을 확인한 뒤 연결하세요.`)) return;
    setBusy(c.key); try { const r = await api.post('/api/ims/recur', { members: c.keys || c.items.map((o) => o.key), title: c.title }); navigate(`/inspect/recur/${r.item.id}`); } catch (e) { setErr(e.message); } setBusy('');
  };
  return (
    <div>
      <PageHead title="반복 위험요인" crumb={CRUMB} desc="담당자가 연결한 반복 지적사항과, 같은 사업장·위치·위험유형으로 프로그램이 묶은 후보입니다. 재발 수는 개선 확인(승인) 뒤 다시 발견된 건만 셉니다." />
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
        {(meta?.periods || []).map((p) => <button key={p.k} className={`btn xs${period === p.k ? ' primary' : ''}`} onClick={() => setPeriod(p.k)} data-testid={`recur-period-${p.k}`}>{p.label}</button>)}
        <SiteSel meta={meta} value={site} onChange={setSite} testid="recur-site" />
      </div>
      <Err e={err} />
      {!d ? <Spinner /> : <>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} data-testid="recur-totals">
          <Badge v={`확정 묶음 ${d.totals.groups}`} cls="indigo" /><Badge v={`개선 후 재발 의심 ${d.totals.recur}건`} cls={d.totals.recur ? 'red' : 'gray'} /><Badge v={`후보 ${d.totals.candidates}`} cls="gray" /><Badge v={`기간 내 발견 ${d.totals.occurrences}건`} cls="gray" />
        </div>
        <p className="small muted">{d.note}</p>
        <h3>담당자가 연결한 반복 위험요인</h3>
        {!d.groups.length ? <Empty>연결된 묶음이 없습니다. 아래 후보를 확인해 연결하거나, 점검 자료가 쌓이면 후보가 나타납니다.</Empty> : (
          <div className="table-wrap"><table className="tbl" data-testid="recur-groups"><thead><tr><th>묶음</th><th>사업장</th><th>발견</th><th>최초·최근</th><th>재발 의심</th><th>업무</th></tr></thead><tbody>
            {d.groups.map((g) => <tr key={g.id}><td><Link to={`/inspect/recur/${g.id}`}>{g.title}</Link></td><td>{g.siteName}</td><td>{g.count}건(기간 내 {g.inPeriod})</td><td>{g.firstAt || '-'} ~ {g.lastAt || '-'}</td><td>{g.recur ? <Badge v={`${g.recur}건`} cls="red" /> : '없음'}</td><td>{g.tasks.length}건</td></tr>)}
          </tbody></table></div>
        )}
        <h3>프로그램 후보(확정 전)</h3>
        {!d.candidates.length ? <Empty icon="🔎">후보가 없습니다(같은 위치·유형이 2개 이상의 점검에서 나온 경우만 후보로 보여 줍니다).</Empty> : d.candidates.map((c) => (
          <div className="card" key={c.key} data-testid="recur-cand">
            <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><b>{c.title}</b><Badge v={c.siteName || '사업장 미지정'} cls="gray" /><Badge v={`${c.n ?? c.items.length}건`} cls="gray" /><span className="small muted">{c.reason}</span>
              <button className="btn sm" style={{ marginLeft: 'auto' }} disabled={!!busy} onClick={() => link(c)} data-testid="recur-link">같은 지적사항으로 연결</button></div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>{c.items.map((o) => <div key={o.key} className="small" style={{ width: 150 }}><AuthImg url={o.thumb} alt={o.name} style={{ width: 150, height: 100, objectFit: 'cover', borderRadius: 6 }} /><div>{o.date} {o.name}</div><div className="muted">{o.state || '개선 검토 전'}</div></div>)}{(c.n ?? c.items.length) > c.items.length && <div className="small muted" style={{ alignSelf: 'center' }} data-testid="recur-cand-more">외 {(c.n - c.items.length).toLocaleString()}건 — 연결하면 묶음 상세에서 모두 봅니다</div>}</div>
          </div>
        ))}
      </>}
    </div>
  );
}
export function RecurDetail({ id }) {
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [f, setF] = useState(null);
  const load = () => api.get(`/api/ims/recur/${id}`).then((r) => { setD(r); setF({ title: r.item.title, rootCause: r.item.rootCause, direction: r.item.direction, points: r.item.points }); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [id]);
  if (err && !d) return <div><PageHead title="반복 위험요인" crumb={CRUMB} /><Err e={err} /></div>;
  if (!d || !f) return <Spinner />;
  const g = d.item;
  const save = async () => { try { await api.patch(`/api/ims/recur/${id}`, f); setMsg('저장했습니다.'); load(); } catch (e) { setErr(e.message); } };
  const task = async (kind) => { try { const r = await api.post(`/api/ims/recur/${id}/task`, { kind }); setMsg(`업무 ${r.task.code}를 등록했습니다.`); load(); } catch (e) { setErr(e.message); } };
  const remove = async (key) => { if (!window.confirm('이 발견 기록을 묶음에서 뺄까요?')) return; try { await api.patch(`/api/ims/recur/${id}`, { remove: [key] }); load(); } catch (e) { setErr(e.message); } };
  const unlink = async () => { if (!window.confirm('묶음 연결을 해제할까요? 발견 기록과 점검 자료는 그대로 남습니다.')) return; try { await api.del(`/api/ims/recur/${id}`); navigate('/inspect/recur'); } catch (e) { setErr(e.message); } };
  return (
    <div>
      <PageHead title={g.title} crumb={`${CRUMB} › 반복 위험요인`} desc={`${g.siteName} · 발견 ${g.count}건 · 최초 ${g.firstAt || '-'} · 최근 ${g.lastAt || '-'}`}>
        <button className="btn sm" onClick={() => navigate('/inspect/recur')}>목록</button>
        {d.canEdit && <button className="btn sm danger" onClick={unlink} data-testid="recur-unlink">연결 해제</button>}
      </PageHead>
      <Err e={err} />{msg && <div className="notice ok">{msg}</div>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} data-testid="recur-summary"><Badge v={`반복 발견 ${g.repeat}건`} cls="orange" /><Badge v={`개선 확인 후 재발 의심 ${g.recur}건`} cls={g.recur ? 'red' : 'gray'} />{g.hidden > 0 && <Badge v={`볼 수 없는 기록 ${g.hidden}건 제외`} cls="gray" />}</div>
      <p className="small muted">분류는 프로그램 계산입니다. 앞선 발견이 아직 개선 확인 전이면 재발이 아니라 '기존 미완료'·'개선 진행 중 재확인'으로 둡니다.</p>
      <div className="table-wrap"><table className="tbl" data-testid="recur-members"><thead><tr><th>사진</th><th>발견일</th><th>위험요인</th><th>분류</th><th>개선 상태</th><th>개선조치 내용</th><th></th></tr></thead><tbody>
        {g.members.map((o) => <tr key={o.key}><td><AuthImg url={o.thumb} alt={o.name} style={{ width: 90, height: 60, objectFit: 'cover', borderRadius: 4 }} /></td><td>{o.date}</td><td>{o.name}<div className="small muted">{o.equipName || [o.area, o.equipment].filter(Boolean).join(' / ')}</div></td>
          <td><Badge v={o.cls} cls={clsTone(o.cls)} />{o.gapDays != null && <div className="small muted">개선 확인 후 {o.gapDays}일</div>}</td><td>{o.state || '개선 검토 전'}{o.doneAt && <div className="small muted">확인 {o.doneAt}</div>}</td><td className="small">{o.actualWork || '-'}</td>
          <td>{o.improveId ? <Link to={`/inspect/improve/${o.improveId}`}>개선 검토</Link> : <Link to={`/inspect/${o.insId}?photo=${o.photoId}`}>점검</Link>}{d.canEdit && g.members.length > 2 && <button className="btn xs" onClick={() => remove(o.key)}>빼기</button>}</td></tr>)}
      </tbody></table></div>
      <div className="card">
        <h3>반복 원인 검토(담당자 입력)</h3>
        <label className="small">묶음 이름<input className="input" value={f.title} disabled={!d.canEdit} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="small">반복 원인<textarea className="input" rows={3} value={f.rootCause} disabled={!d.canEdit} onChange={(e) => setF({ ...f, rootCause: e.target.value })} data-testid="recur-cause" /></label>
        <div className="small"><b>검토 관점</b>(위험 감소 우선순위 — 프로그램이 제시하는 관점이며 결론이 아닙니다)</div>
        {d.reviewPoints.map((p) => <label key={p} className="small" style={{ display: 'block' }}><input type="checkbox" disabled={!d.canEdit} checked={f.points.includes(p)} onChange={(e) => setF({ ...f, points: e.target.checked ? [...f.points, p] : f.points.filter((x) => x !== p) })} /> {p}</label>)}
        <label className="small">근본 개선 방향<textarea className="input" rows={3} value={f.direction} disabled={!d.canEdit} onChange={(e) => setF({ ...f, direction: e.target.value })} /></label>
        {d.canEdit && <button className="btn sm primary" onClick={save} data-testid="recur-save">저장</button>}
      </div>
      <div className="card"><h3>후속 업무</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{d.taskKinds.map((k) => <button key={k} className="btn sm" onClick={() => task(k)} data-testid="recur-task">{k}</button>)}</div>
        {g.tasks.length > 0 && <ul className="small">{g.tasks.map((t) => <li key={t.id}><Link to={`/tasks/${t.id}`}>{t.code}</Link> {t.kind} · {t.status}</li>)}</ul>}
      </div>
      <div className="card"><h3>유사사례(참고 — 같은 묶음이 아님)</h3>
        {!d.similar.length ? <Empty>같은 위험유형의 다른 위치·다른 사업장 기록이 없습니다.</Empty> : <ul className="small" data-testid="recur-similar">{d.similar.map((o) => <li key={o.key}><Badge v={o.cls} cls="gray" /> {o.date} {o.siteName} {o.name} — {o.equipName || o.area || '위치 미기재'}</li>)}</ul>}
      </div>
    </div>
  );
}
export function RecurDetailRoute() { const id = lastSeg(); return <RecurDetail key={id} id={id} />; }

// ═════════ 7.5-G 설비 관리·QR ═════════
const EQ_FIELDS = [['name', '설비명'], ['no', '설비관리번호(비우면 자동)'], ['process', '공정'], ['location', '설치위치'], ['kind', '설비종류'], ['dept', '관리부서'], ['cycleDays', '점검주기(일)']];
export function EquipPage() {
  const meta = useMeta(); const store = useStore(); const [site, setSite] = useState(''); const [d, setD] = useState(null); const [err, setErr] = useState(''); const [form, setForm] = useState(null);
  const load = () => api.get(`/api/ims/equip${site ? `?site=${site}` : ''}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { setD(null); load(); }, [site]);
  const create = async () => { try { const r = await api.post('/api/ims/equip', form); navigate(`/inspect/equip/${r.item.id}`); } catch (e) { setErr(e.message); } };
  const ind = (meta?.sites || []).find((s) => String(s.id) === String(form?.site))?.industry;
  return (
    <div>
      <PageHead title="설비 관리·QR" crumb={CRUMB} desc="설비별 점검·위험요인·개선조치 이력을 모아 봅니다. 점검과 설비의 연결은 담당자가 확인해 정합니다(사진이 비슷해도 자동 연결하지 않음).">
        <QrScanButton className="btn sm" testid="eq-qr-scan" />
        {meta?.staff && <button className="btn sm primary" onClick={() => setForm({ name: '', site: site || '', process: '', location: '', kind: '', dept: '', cycleDays: '', manager: '' })} data-testid="eq-new">설비 등록</button>}
      </PageHead>
      <SiteSel meta={meta} value={site} onChange={setSite} testid="eq-site" />
      <Err e={err} />
      {form && <div className="card" data-testid="eq-form"><h3>설비 등록</h3>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <SiteSel meta={meta} value={form.site} onChange={(v) => setForm({ ...form, site: v })} all={false} testid="eq-form-site" />
          {EQ_FIELDS.map(([k, l]) => <label key={k} className="small">{l}<input className="input sm" value={form[k] || ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} data-testid={`eq-f-${k}`} list={k === 'name' ? 'eq-examples' : undefined} /></label>)}
          <label className="small">관리담당자<select className="input sm" value={form.manager} onChange={(e) => setForm({ ...form, manager: e.target.value })}><option value="">미지정</option>{store.users.filter((u) => u.role !== 'site').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        </div>
        <datalist id="eq-examples">{(d?.examples?.[ind] || Object.values(d?.examples || {}).flat()).map((x) => <option key={x} value={x} />)}</datalist>
        <div className="small muted">설비명 예시는 업종별 일반 설비 이름입니다(입력 도움용).</div>
        <div className="row" style={{ gap: 6 }}><button className="btn sm primary" onClick={create} data-testid="eq-create">등록</button><button className="btn sm" onClick={() => setForm(null)}>취소</button></div>
      </div>}
      {!d ? <Spinner /> : !d.items.length ? <Empty>등록된 설비가 없습니다.{meta?.staff ? ' [설비 등록]으로 추가하세요.' : ''}</Empty> : (
        <div className="table-wrap"><table className="tbl" data-testid="eq-list"><thead><tr><th>번호</th><th>설비명</th><th>사업장</th><th>공정·위치</th><th>연결 점검</th><th>위험요인</th><th>미완료</th><th>점검주기</th></tr></thead><tbody>
          {d.items.map((e) => <tr key={e.id}><td>{e.no}</td><td><Link to={`/inspect/equip/${e.id}`}>{e.name}</Link></td><td>{e.siteName}</td><td>{[e.process, e.location].filter(Boolean).join(' · ') || '-'}</td><td>{e.linkedCount}</td><td>{e.hazardCount}</td><td>{e.openCount ? <Badge v={e.openCount} cls="orange" /> : 0}</td><td>{e.cycleDays ? `${e.cycleDays}일` : '미정'}</td></tr>)}
        </tbody></table></div>
      )}
    </div>
  );
}
export function EquipDetail({ id }) {
  const store = useStore(); const [d, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [edit, setEdit] = useState(null); const [sug, setSug] = useState(null); const [pick, setPick] = useState([]); const [qrKey, setQrKey] = useState(0);
  const load = () => api.get(`/api/ims/equip/${id}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [id]);
  if (err && !d) return <div><PageHead title="설비" crumb={CRUMB} /><Err e={err} /></div>;
  if (!d) return <Spinner />;
  const e = d.item;
  const save = async () => { try { await api.patch(`/api/ims/equip/${id}`, edit); setEdit(null); setMsg('저장했습니다.'); load(); } catch (x) { setErr(x.message); } };
  const loadSug = async () => { try { setSug(await api.get(`/api/ims/equip/${id}/suggest`)); setPick([]); } catch (x) { setErr(x.message); } };
  const link = async (allowMulti = false) => { try { await api.post(`/api/ims/equip/${id}/link`, { insIds: pick, allowMulti }); setSug(null); setMsg(`점검 ${pick.length}건을 연결했습니다.`); load(); } catch (x) { if (x.status === 409 && !allowMulti && window.confirm(`${x.message}\n그래도 연결할까요?`)) return link(true); setErr(x.message); } };
  const unlink = async (insId) => { if (!window.confirm('점검 연결을 해제할까요?')) return; try { await api.del(`/api/ims/equip/${id}/link/${insId}`); load(); } catch (x) { setErr(x.message); } };
  const qrReset = async () => { if (!window.confirm('QR을 다시 발급할까요? 이미 붙인 QR은 더 이상 이 설비로 연결되지 않습니다.')) return; try { await api.post(`/api/ims/equip/${id}/qr-reset`); setQrKey((k) => k + 1); setMsg('QR을 다시 발급했습니다. 새 관리카드를 출력해 붙이세요.'); } catch (x) { setErr(x.message); } };
  const del = async () => { if (!window.confirm('설비를 삭제(보관)할까요? 점검 자료는 그대로 남습니다.')) return; try { await api.del(`/api/ims/equip/${id}`); navigate('/inspect/equip'); } catch (x) { setErr(x.message); } };
  return (
    <div>
      <PageHead title={`${e.no} ${e.name}`} crumb={`${CRUMB} › 설비 관리`} desc={`${e.siteName} · ${[e.process, e.location, e.kind].filter(Boolean).join(' · ') || '공정·위치 미입력'}`}>
        <button className="btn sm" onClick={() => navigate('/inspect/equip')}>목록</button>
        <button className="btn sm" onClick={async () => download(await api.blob('GET', `/api/ims/equip/${id}/card`), `설비관리카드_${e.no}.pdf`)} data-testid="eq-card">관리카드 PDF</button>
        <button className="btn sm" onClick={async () => download(await api.blob('GET', `/api/ims/equip/${id}/bundle`), `설비자료_${e.no}.zip`)} data-testid="eq-bundle">관련자료 ZIP</button>
        {d.canEdit && <button className="btn sm danger" onClick={del}>삭제</button>}
      </PageHead>
      <Err e={err} />{msg && <div className="notice ok">{msg}</div>}
      <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div className="card" style={{ flex: '1 1 320px' }} data-testid="eq-info">
          {!edit ? <>
            <dl className="small" style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 4 }}>
              {[['관리담당자', e.managerName || '미지정'], ['관리부서', e.dept], ['점검주기', e.cycleDays ? `${e.cycleDays}일` : '미정'], ['마지막 점검', d.lastInspection || '연결된 점검 없음'], ['다음 점검', d.nextCheck || '-'], ['주요 위험요인', e.hazards], ['관련 작업', e.works], ['관련 법령(확인한 것만)', e.laws], ...e.custom.map((c) => [c.k, c.v])].map(([k, v]) => <React.Fragment key={k}><dt className="muted">{k}</dt><dd style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{v || '-'}</dd></React.Fragment>)}
            </dl>
            <div className="small muted">{d.nextCheckNote}</div>
            {d.canEdit && <button className="btn sm" onClick={() => setEdit({ name: e.name, no: e.no, process: e.process, location: e.location, kind: e.kind, dept: e.dept, cycleDays: e.cycleDays || '', manager: e.manager || '', hazards: e.hazards, works: e.works, laws: e.laws, custom: e.custom })} data-testid="eq-edit">정보 수정</button>}
          </> : <>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{EQ_FIELDS.map(([k, l]) => <label key={k} className="small">{l}<input className="input sm" value={edit[k] ?? ''} onChange={(x) => setEdit({ ...edit, [k]: x.target.value })} /></label>)}
              <label className="small">관리담당자<select className="input sm" value={edit.manager} onChange={(x) => setEdit({ ...edit, manager: x.target.value })}><option value="">미지정</option>{store.users.filter((u) => u.role !== 'site').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label></div>
            {[['hazards', '주요 위험요인'], ['works', '관련 작업'], ['laws', '관련 법령(확인한 내용만 입력)']].map(([k, l]) => <label key={k} className="small" style={{ display: 'block' }}>{l}<textarea className="input" rows={2} value={edit[k]} onChange={(x) => setEdit({ ...edit, [k]: x.target.value })} /></label>)}
            <div className="small"><b>사용자 정의 항목</b> {edit.custom.map((c, i) => <div key={i} className="row" style={{ gap: 4 }}><input className="input sm" placeholder="항목" value={c.k} onChange={(x) => setEdit({ ...edit, custom: edit.custom.map((y, j) => (j === i ? { ...y, k: x.target.value } : y)) })} /><input className="input sm" placeholder="값" value={c.v} onChange={(x) => setEdit({ ...edit, custom: edit.custom.map((y, j) => (j === i ? { ...y, v: x.target.value } : y)) })} /><button className="btn xs" onClick={() => setEdit({ ...edit, custom: edit.custom.filter((_, j) => j !== i) })}>삭제</button></div>)}<button className="btn xs" onClick={() => setEdit({ ...edit, custom: [...edit.custom, { k: '', v: '' }] })}>항목 추가</button></div>
            <div className="row" style={{ gap: 6 }}><button className="btn sm primary" onClick={save} data-testid="eq-save">저장</button><button className="btn sm" onClick={() => setEdit(null)}>취소</button></div>
          </>}
        </div>
        <div className="card" style={{ flex: '0 0 200px', textAlign: 'center' }} data-testid="eq-qr">
          <AuthImg key={qrKey} url={`/api/ims/equip/${id}/qr?v=${qrKey}`} alt="설비 QR" style={{ width: 160, height: 160 }} testid="eq-qr-img" />
          <div className="small muted">QR에는 임의 번호가 든 앱 주소만 들어 있습니다. 스캔 후 로그인·권한을 다시 확인합니다.</div>
          {d.canEdit && <button className="btn xs" onClick={qrReset} data-testid="eq-qr-reset">QR 다시 발급</button>}
        </div>
      </div>
      <div className="card"><div className="row" style={{ gap: 6, alignItems: 'center' }}><h3 style={{ margin: 0 }}>연결된 점검 {d.inspections.length}건</h3>{d.canEdit && <button className="btn sm" onClick={loadSug} data-testid="eq-suggest">점검 연결</button>}</div>
        {d.hiddenInspections > 0 && <div className="small muted">볼 수 없는 연결 점검 {d.hiddenInspections}건은 표시하지 않습니다.</div>}
        <ul className="small">{d.inspections.map((x) => <li key={x.id}>{x.date} <Link to={`/inspect/${x.id}`}>{x.title}</Link> {d.canEdit && <button className="btn xs" onClick={() => unlink(x.id)}>연결 해제</button>}</li>)}</ul>
        {sug && <div data-testid="eq-sug"><div className="small muted">{sug.note}</div>
          {!sug.items.length ? <Empty>연결할 수 있는 같은 사업장 점검이 없습니다.</Empty> : sug.items.map((x) => <label key={x.id} className="small" style={{ display: 'block' }}><input type="checkbox" checked={pick.includes(x.id)} onChange={(ev) => setPick(ev.target.checked ? [...pick, x.id] : pick.filter((y) => y !== x.id))} data-testid="eq-sug-item" /> {x.date} {x.title} — {[x.area, x.equipment].filter(Boolean).join(' / ') || '장소 미기재'} {x.match.length > 0 && <Badge v={`문구 일치: ${x.match.join(', ')}`} cls="blue" />}</label>)}
          <button className="btn sm primary" disabled={!pick.length} onClick={() => link()} data-testid="eq-link">선택한 {pick.length}건 연결(담당자 확인)</button></div>}
      </div>
      <div className="card"><h3>미완료 개선사항 {d.open.length}건</h3>{!d.open.length ? <Empty>미완료 개선사항이 없습니다.</Empty> : <ul className="small" data-testid="eq-open">{d.open.map((o) => <li key={o.key}><PriorityBadge p={o.priority} /> {o.date} {o.name} — {o.state || '개선 검토 전'}{o.dueAt && ` · 기한 ${o.dueAt}`}{o.assigneeName && ` · ${o.assigneeName}`}</li>)}</ul>}</div>
      <div className="card"><h3>설비 이력(시간순)</h3><div className="small muted">{d.notLinked}</div>
        <ol className="small" data-testid="eq-timeline">{d.timeline.map((t, i) => <li key={i}><b>{t.date || '-'}</b> <Badge v={t.kind} cls="gray" /> {t.text} {t.improveId && <Link to={`/inspect/improve/${t.improveId}`}>개선 검토</Link>}{t.recurId && <Link to={`/inspect/recur/${t.recurId}`}>반복 묶음</Link>}</li>)}</ol>
      </div>
    </div>
  );
}
export function EquipDetailRoute() { const id = lastSeg(); return <EquipDetail key={id} id={id} />; }
export function QrRoute() {
  const [err, setErr] = useState('');
  useEffect(() => { api.get(`/api/ims/qr/${lastSeg()}`).then((r) => navigate(`/inspect/equip/${r.id}`, { replace: true })).catch((e) => setErr(e.message)); }, []);
  return <div><PageHead title="설비 QR" crumb={CRUMB} />{err ? <Err e={err} /> : <Spinner />}</div>;
}

// ═════════ 7.5-F 위험지도 ═════════
export function MapsPage() {
  const meta = useMeta(); const [d, setD] = useState(null); const [err, setErr] = useState(''); const [form, setForm] = useState(null);
  useEffect(() => { api.get('/api/ims/maps').then(setD).catch((e) => setErr(e.message)); }, []);
  const create = async () => { try { const r = await api.post('/api/ims/maps', form); navigate(`/inspect/maps/${r.item.id}`); } catch (e) { setErr(e.message); } };
  return (
    <div>
      <PageHead title="위험지도" crumb={CRUMB} desc="사업장 도면이나 구역에 위험요인 위치를 표시합니다. 도면·위치는 기본 비공개(작성자만)이며 외부 지도 서비스나 AI로 보내지 않습니다.">
        <button className="btn sm primary" onClick={() => setForm({ name: '', site: '', kind: meta?.mapKinds?.[0] || '', floor: '', scope: 'private' })} data-testid="map-new">지도 등록</button>
      </PageHead>
      <Err e={err} />
      {form && <div className="card" data-testid="map-form"><div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <label className="small">이름<input className="input sm" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="map-f-name" /></label>
        <SiteSel meta={meta} value={form.site} onChange={(v) => setForm({ ...form, site: v })} all={false} testid="map-f-site" />
        <label className="small">종류<select className="input sm" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{(meta?.mapKinds || []).map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className="small">건물·층<input className="input sm" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} /></label>
        <label className="small">공개 범위<select className="input sm" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })} data-testid="map-f-scope"><option value="private">나만(기본)</option><option value="staff">본사 담당자</option><option value="site">해당 사업장</option></select></label>
      </div><div className="row" style={{ gap: 6 }}><button className="btn sm primary" onClick={create} data-testid="map-create">등록</button><button className="btn sm" onClick={() => setForm(null)}>취소</button></div></div>}
      {!d ? <Spinner /> : !d.items.length ? <Empty icon="🗺️">{d.empty}</Empty> : (
        <div className="table-wrap"><table className="tbl" data-testid="map-list"><thead><tr><th>이름</th><th>사업장</th><th>종류</th><th>도면</th><th>구역</th><th>핀</th><th>공개</th></tr></thead><tbody>
          {d.items.map((m) => <tr key={m.id}><td><Link to={`/inspect/maps/${m.id}`}>{m.name}</Link> {m.floor}</td><td>{m.siteName}</td><td>{m.kind}</td><td>{m.hasImage ? '있음' : '없음(구역만)'}</td><td>{m.zones}</td><td>{m.pins}</td><td>{{ private: '나만', staff: '본사', site: '사업장' }[m.scope]}</td></tr>)}
        </tbody></table></div>
      )}
    </div>
  );
}
function useBoxDraw(ref, enabled, onDone) {
  const [draft, setDraft] = useState(null); const st = useRef(null);
  const pt = (e) => { const r = ref.current.getBoundingClientRect(); const p = e.touches?.[0] || e.changedTouches?.[0] || e; return { x: Math.round(Math.max(0, Math.min(1000, ((p.clientX - r.left) / r.width) * 1000))), y: Math.round(Math.max(0, Math.min(1000, ((p.clientY - r.top) / r.height) * 1000))) }; };
  if (!enabled) return { draft: null, handlers: {} };
  const box = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  return { draft, handlers: {
    onPointerDown: (e) => { st.current = pt(e); setDraft({ ...st.current, w: 0, h: 0 }); },
    onPointerMove: (e) => { if (st.current) setDraft(box(st.current, pt(e))); },
    onPointerUp: (e) => { if (!st.current) return; const b = box(st.current, pt(e)); st.current = null; setDraft(null); onDone(b); },
  } };
}
const clampN = (v) => Math.max(0, Math.min(1000, Math.round(v)));
const zoneBody = (z) => ({ id: z.id, name: z.name, x: z.x, y: z.y, w: z.w, h: z.h, equipId: z.equipId });
export function MapDetail({ id }) {
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [mode, setMode] = useState(''); const [sel, setSel] = useState(null); const [hz, setHz] = useState(null); const [pinAt, setPinAt] = useState(null); const [filter, setFilter] = useState('');
  const [live, setLive] = useState(null); // 끌고 있는 핀·구역의 화면 위치 { kind, id, x, y, w, h }
  const [undo, setUndo] = useState([]); const [pdf, setPdf] = useState(null); const [busy, setBusy] = useState('');
  const ref = useRef(null); const fileRef = useRef(null); const drag = useRef(null); const keyT = useRef(null);
  const load = () => api.get(`/api/ims/maps/${id}`).then((r) => setD(r.item)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [id]);
  const imgSrc = useAuthImage(d?.hasImage ? `/api/ims/maps/${id}/image?u=${d.updatedAt}` : null);
  const pushUndo = (u) => setUndo((a) => [...a.slice(-19), u]);
  const saveZones = async (zones, act, prev) => { try { const r = await api.patch(`/api/ims/maps/${id}`, { zones: zones.map(zoneBody), act }); setD(r.item); if (prev) pushUndo({ kind: 'zones', zones: prev, label: act }); return true; } catch (e) { setErr(e.message); return false; } };
  const savePin = async (pid, body, prev, label) => { try { const r = await api.patch(`/api/ims/maps/${id}/pins/${pid}`, body); setD(r.item); if (prev) pushUndo({ kind: 'pin', id: pid, body: prev, label }); return true; } catch (e) { setErr(e.message); load(); return false; } };
  const { draft, handlers } = useBoxDraw(ref, mode === 'zone', async (b) => {
    if (b.w < 20 || b.h < 20) return; const name = window.prompt('구역 이름', `구역 ${(d.zones.length || 0) + 1}`); if (!name) return;
    saveZones([...d.zones, { name, ...b }], '구역 추가', d.zones.map(zoneBody));
  });
  useEffect(() => () => clearTimeout(keyT.current), []);
  if (err && !d) return <div><PageHead title="위험지도" crumb={CRUMB} /><Err e={err} /></div>;
  if (!d) return <Spinner />;
  const at = (e) => { const r = ref.current.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 1000, y: ((e.clientY - r.top) / r.height) * 1000 }; };
  const onMapClick = async (e) => {
    if (mode !== 'pin') return; const p = at(e);
    setPinAt({ x: clampN(p.x), y: clampN(p.y) });
    if (!hz) try { setHz((await api.get(`/api/ims/maps/${id}/hazards`)).items); } catch (x) { setErr(x.message); }
  };
  // ── 끌어 옮기기(옮기기 모드): 핀·구역 몸통은 옮기고, 구역 오른쪽 아래 손잡이는 크기 조절
  const startDrag = (e, kind, obj, resize = false) => {
    if (mode !== 'move' || !d.canEdit) return; e.stopPropagation(); e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { kind, id: obj.id, resize, p0: at(e), o: { x: obj.x, y: obj.y, w: obj.w, h: obj.h }, moved: false };
    setLive({ kind, id: obj.id, x: obj.x, y: obj.y, w: obj.w, h: obj.h });
  };
  const moveDrag = (e) => {
    const g = drag.current; if (!g) return; const p = at(e); const dx = p.x - g.p0.x, dy = p.y - g.p0.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) g.moved = true;
    if (g.kind === 'pin') setLive({ kind: 'pin', id: g.id, x: clampN(g.o.x + dx), y: clampN(g.o.y + dy) });
    else if (g.resize) setLive({ kind: 'zone', id: g.id, x: g.o.x, y: g.o.y, w: Math.max(20, Math.min(1000 - g.o.x, Math.round(g.o.w + dx))), h: Math.max(20, Math.min(1000 - g.o.y, Math.round(g.o.h + dy))) });
    else setLive({ kind: 'zone', id: g.id, x: Math.max(0, Math.min(1000 - g.o.w, Math.round(g.o.x + dx))), y: Math.max(0, Math.min(1000 - g.o.h, Math.round(g.o.y + dy))), w: g.o.w, h: g.o.h });
  };
  const endDrag = async () => {
    const g = drag.current; drag.current = null; const l = live; if (!g) return;
    if (!g.moved || !l) { setLive(null); if (g.kind === 'pin') setSel(g.id); return; }
    if (g.kind === 'pin') { await savePin(g.id, { x: l.x, y: l.y }, { x: g.o.x, y: g.o.y }, '핀 옮김'); setSel(g.id); setMsg('핀을 옮겼습니다.'); }
    else { const prev = d.zones.map(zoneBody); await saveZones(d.zones.map((z) => (z.id === g.id ? { ...z, x: l.x, y: l.y, w: l.w, h: l.h } : z)), g.resize ? '구역 크기 변경' : '구역 옮김', prev); setMsg(g.resize ? '구역 크기를 바꿨습니다.' : '구역을 옮겼습니다.'); }
    setLive(null);
  };
  // 방향키(옮기기 모드, 고른 핀): 1칸=0.5%, Shift=2%. 멈춘 뒤 0.7초에 저장
  const onKey = (e) => {
    if (mode !== 'move' || !sel || !d.canEdit) return; const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return;
    e.preventDefault(); const p = d.pins.find((x) => x.id === sel); if (!p) return; const stp = e.shiftKey ? 20 : 5;
    const base = live?.kind === 'pin' && live.id === sel ? live : { ...p, o: { x: p.x, y: p.y } };
    const nx = { kind: 'pin', id: sel, x: clampN(base.x + k[0] * stp), y: clampN(base.y + k[1] * stp), o: base.o || { x: p.x, y: p.y } }; setLive(nx);
    clearTimeout(keyT.current); keyT.current = setTimeout(async () => { await savePin(sel, { x: nx.x, y: nx.y }, nx.o, '핀 옮김'); setLive(null); setMsg('핀을 옮겼습니다.'); }, 700);
  };
  const doUndo = async () => {
    const u = undo[undo.length - 1]; if (!u) return; setUndo(undo.slice(0, -1));
    const ok = u.kind === 'pin' ? await savePin(u.id, u.body) : await saveZones(u.zones, '되돌리기');
    if (ok) setMsg(`되돌렸습니다(${u.label}).`);
  };
  const addPin = async (o) => { try { const r = await api.post(`/api/ims/maps/${id}/pins`, { ...pinAt, ...(o ? { photoId: o.photoId, hid: o.hid } : {}), note: o ? '' : window.prompt('메모(위험요인 연결 없이 위치만 표시)') || '' }); setD(r.item); setPinAt(null); setHz(null); setMsg('핀을 등록했습니다.'); } catch (x) { setErr(x.message); } };
  const delPin = async (pid) => { if (!window.confirm('핀을 삭제할까요?')) return; try { const r = await api.del(`/api/ims/maps/${id}/pins/${pid}`); setD(r.item); setSel(null); setUndo((a) => a.filter((u) => u.id !== pid)); } catch (x) { setErr(x.message); } };
  const editNote = async (p) => { const v = window.prompt('핀 메모', p.note || ''); if (v === null) return; if (await savePin(p.id, { note: v }, { note: p.note || '' }, '핀 메모 수정')) setMsg('메모를 고쳤습니다.'); };
  const delZone = async (zid) => { if (!window.confirm('구역을 삭제할까요?')) return; saveZones(d.zones.filter((z) => z.id !== zid), '구역 삭제', d.zones.map(zoneBody)); };
  const renameZone = async (z) => { const v = window.prompt('구역 이름', z.name); if (!v || v === z.name) return; if (await saveZones(d.zones.map((x) => (x.id === z.id ? { ...x, name: v } : x)), '구역 이름 변경', d.zones.map(zoneBody))) setMsg('구역 이름을 바꿨습니다.'); };
  const upImage = async (src, label) => { const fd = new FormData(); fd.append('file', await toBlob(drawPrepared(src, [], 2400), 0.85), 'plan.jpg'); const r = await uploadXhr(`/api/ims/maps/${id}/image`, fd, () => {}); setD(r.item); setMsg(`${label}을 등록했습니다(위치 정보 제거).`); };
  const upPlan = async (file) => {
    setErr(''); setMsg('');
    if (isPdf(file)) { setBusy('PDF 여는 중'); try { const doc = await openPdf(file); setPdf({ doc, n: doc.numPages, page: 1, name: file.name, preview: null }); } catch (x) { setErr(x.message); } setBusy(''); return; }
    try { setBusy('도면 올리는 중'); await upImage(await decodeImage(file), '도면'); }
    catch (x) { setErr(/decode|image|사진을 읽을/i.test(x.message) ? '이미지를 읽지 못했습니다. JPG·PNG 또는 PDF 도면을 올려 주세요.' : x.message); }
    setBusy('');
  };
  const pdfPreview = async (page) => { setPdf((p) => ({ ...p, page, preview: null })); try { const c = await renderPage(pdf.doc, page, 480); setPdf((p) => (p && p.page === page ? { ...p, preview: c.toDataURL('image/jpeg', 0.7) } : p)); } catch (x) { setErr('이 쪽을 그리지 못했습니다.'); } };
  const pdfRegister = async () => { setBusy('PDF 쪽을 이미지로 바꾸는 중'); try { await upImage(await renderPage(pdf.doc, pdf.page, 2400), `PDF ${pdf.page}쪽 도면`); pdf.doc.close(); setPdf(null); } catch (x) { setErr(x.message || '도면을 등록하지 못했습니다.'); } setBusy(''); };
  const aspect = d.hasImage && d.imgW && d.imgH ? `${d.imgW} / ${d.imgH}` : '5 / 3';
  const pins = d.pins.filter((p) => !filter || p.status === filter);
  const sp = sel && d.pins.find((p) => p.id === sel);
  const pos = (o, kind) => (live && live.kind === kind && live.id === o.id ? { ...o, ...live } : o);
  const moving = mode === 'move';
  return (
    <div>
      <PageHead title={d.name} crumb={`${CRUMB} › 위험지도`} desc={`${d.siteName} · ${d.kind}${d.floor ? ` · ${d.floor}` : ''} · ${{ private: '나만 보기', staff: '본사 공유', site: '사업장 공유' }[d.scope]}`}>
        <button className="btn sm" onClick={() => navigate('/inspect/maps')}>목록</button>
        {d.canEdit && <>
          <button className={`btn sm${mode === 'zone' ? ' primary' : ''}`} onClick={() => setMode(mode === 'zone' ? '' : 'zone')} aria-pressed={mode === 'zone'} data-testid="map-mode-zone">구역 그리기</button>
          <button className={`btn sm${mode === 'pin' ? ' primary' : ''}`} onClick={() => { setMode(mode === 'pin' ? '' : 'pin'); setPinAt(null); }} aria-pressed={mode === 'pin'} data-testid="map-mode-pin">핀 추가</button>
          <button className={`btn sm${moving ? ' primary' : ''}`} onClick={() => { setMode(moving ? '' : 'move'); setPinAt(null); }} aria-pressed={moving} data-testid="map-mode-move">옮기기</button>
          <button className="btn sm" onClick={doUndo} disabled={!undo.length} title={undo.length ? `되돌리기: ${undo[undo.length - 1].label}` : '되돌릴 변경 없음'} data-testid="map-undo">되돌리기{undo.length ? ` (${undo.length})` : ''}</button>
          <button className="btn sm" onClick={() => fileRef.current?.click()} disabled={!!busy} data-testid="map-plan">도면 {d.hasImage ? '바꾸기' : '등록'}</button>
          <input ref={fileRef} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={(e) => { if (e.target.files[0]) upPlan(e.target.files[0]); e.target.value = ''; }} data-testid="map-plan-file" />
        </>}
      </PageHead>
      <Err e={err} />{msg && <div className="notice ok" data-testid="map-msg">{msg}</div>}{busy && <div className="small muted" data-testid="map-busy">{busy}…</div>}
      {pdf && <div className="card" data-testid="map-pdf"><b>PDF 도면 — {pdf.name}</b> <span className="small muted">전체 {pdf.n}쪽. 고른 쪽만 이미지로 바꿔 올립니다(PDF 파일은 올리지 않음).</span>
        <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
          <label className="small">등록할 쪽 <select className="input sm" value={pdf.page} onChange={(e) => pdfPreview(Number(e.target.value))} data-testid="map-pdf-page">{Array.from({ length: Math.min(pdf.n, 200) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}쪽</option>)}</select></label>
          <button className="btn sm" onClick={() => pdfPreview(pdf.page)} data-testid="map-pdf-preview">미리 보기</button>
          <button className="btn sm primary" onClick={pdfRegister} disabled={!!busy} data-testid="map-pdf-ok">이 쪽을 도면으로 등록</button>
          <button className="btn sm" onClick={() => { pdf.doc.close(); setPdf(null); }}>취소</button>
        </div>
        {pdf.n > 200 && <div className="small muted">200쪽까지만 고를 수 있습니다.</div>}
        {pdf.preview && <img src={pdf.preview} alt={`${pdf.page}쪽 미리 보기`} style={{ maxWidth: 320, marginTop: 6, border: '1px solid var(--border)' }} data-testid="map-pdf-img" />}
      </div>}
      <div className="notice small" data-testid="map-notice">{d.notice}</div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '6px 0' }} data-testid="map-legend">
        <button className={`btn xs${!filter ? ' primary' : ''}`} onClick={() => setFilter('')}>전체</button>
        {Object.keys(PIN_COLORS).map((k) => <button key={k} className={`btn xs${filter === k ? ' primary' : ''}`} onClick={() => setFilter(k)} style={{ padding: 0, border: 0, background: 'none' }}><PinMark k={k} small /></button>)}
      </div>
      {mode === 'zone' && <div className="small muted">도면 위에서 끌어 구역을 그리세요.</div>}
      {mode === 'pin' && <div className="small muted">도면 위 위치를 누르고, 연결할 위험요인을 고르세요.</div>}
      {moving && <div className="small muted" data-testid="map-move-help">핀·구역을 끌어 옮기세요. 구역 오른쪽 아래 손잡이(◢)를 끌면 크기가 바뀝니다. 핀을 고른 뒤 방향키로도 옮길 수 있습니다(Shift: 크게). 잘못 옮기면 [되돌리기].</div>}
      <div ref={ref} className={`ims-map${moving ? ' moving' : ''}`} style={{ aspectRatio: aspect, cursor: mode && !moving ? 'crosshair' : 'default' }} onClick={onMapClick} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => { drag.current = null; setLive(null); }} onKeyDown={onKey} tabIndex={moving ? 0 : undefined} {...handlers} data-testid="map-canvas">
        {imgSrc ? <img src={imgSrc} alt="도면" draggable={false} /> : <div className="ims-map-blank">{d.hasImage ? '도면 불러오는 중' : '도면 없음 — 구역만 표시합니다(오류 아님)'}</div>}
        {d.zones.map((z0) => { const z = pos(z0, 'zone'); return <div key={z.id} className={`ims-zone${z.dense ? ' dense' : ''}${!z.total ? ' empty' : ''}${live?.id === z.id ? ' dragging' : ''}`} style={{ left: `${z.x / 10}%`, top: `${z.y / 10}%`, width: `${z.w / 10}%`, height: `${z.h / 10}%` }} onPointerDown={(e) => startDrag(e, 'zone', z0)} data-testid="map-zone"><span>{z.name}{z.dense ? ' ⚠ 위험밀집' : ''}<br /><small>{z.label}</small></span>{moving && d.canEdit && <i className="ims-zone-h" onPointerDown={(e) => startDrag(e, 'zone', z0, true)} aria-label={`${z.name} 크기 조절`} data-testid="map-zone-resize">◢</i>}</div>; })}
        {draft && <div className="ims-zone draft" style={{ left: `${draft.x / 10}%`, top: `${draft.y / 10}%`, width: `${draft.w / 10}%`, height: `${draft.h / 10}%` }} />}
        {pins.map((p0) => { const p = pos(p0, 'pin'); const c = PIN_COLORS[p.status]; return <button key={p.id} className={`ims-pin${sel === p.id ? ' on' : ''}${live?.id === p.id ? ' dragging' : ''}`} style={{ left: `${p.x / 10}%`, top: `${p.y / 10}%`, '--c': c.color }} title={`${c.label}${p.info ? ` — ${p.info.name}` : ''}`} aria-label={`${c.label} ${p.info?.name || p.note || ''}`} onPointerDown={(e) => startDrag(e, 'pin', p0)} onClick={(e) => { e.stopPropagation(); if (!moving) setSel(p.id); }} data-testid="map-pin" data-pin={p.id}>{c.icon}</button>; })}
        {pinAt && <span className="ims-pin draft" style={{ left: `${pinAt.x / 10}%`, top: `${pinAt.y / 10}%`, '--c': '#111' }}>+</span>}
      </div>
      {pinAt && <div className="card" data-testid="map-pick"><b>핀으로 연결할 위험요인</b> <button className="btn xs" onClick={() => addPin(null)}>연결 없이 위치만</button> <button className="btn xs" onClick={() => setPinAt(null)}>취소</button>
        {!hz ? <Spinner /> : !hz.length ? <Empty>연결할 수 있는 이 사업장 점검 위험요인이 없습니다.</Empty> : <ul className="small">{hz.map((o) => <li key={o.key}><button className="btn xs" onClick={() => addPin(o)} data-testid="map-pick-item">연결</button> <PriorityBadge p={o.priority} /> {o.date} {o.name} — {o.equipName || [o.area, o.equipment].filter(Boolean).join(' / ') || '위치 미기재'} · {o.state || '개선 검토 전'}</li>)}</ul>}</div>}
      {sp && <div className="card" data-testid="map-pin-info"><div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><PinMark k={sp.status} /><b>{sp.info?.name || sp.note || '위치 메모'}</b>
        {d.canEdit && <><button className="btn xs" style={{ marginLeft: 'auto' }} onClick={() => editNote(sp)} data-testid="map-pin-note">메모 고치기</button><button className="btn xs danger" onClick={() => delPin(sp.id)}>핀 삭제</button></>}<button className="btn xs" style={d.canEdit ? undefined : { marginLeft: 'auto' }} onClick={() => setSel(null)}>닫기</button></div>
        {sp.note && sp.info && <div className="small">메모: {sp.note}</div>}
        {sp.hiddenNote && <div className="small muted">{sp.hiddenNote}</div>}
        {sp.info && <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginTop: 6 }}><AuthImg url={sp.info.thumb} alt={sp.info.name} style={{ width: 160, height: 110, objectFit: 'cover', borderRadius: 6 }} />
          <dl className="small" style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 3, margin: 0 }}>{[['발견일', sp.info.date], ['최초 발견', sp.firstAt], ['위험유형', sp.info.category], ['개선 상태', sp.info.state || '개선 검토 전'], ['담당자', sp.info.assigneeName], ['완료 예정일', sp.info.dueAt], ['반복 묶음', sp.recur.map((g) => `${g.title}(${g.count}건)`).join(', ')]].map(([k, v]) => <React.Fragment key={k}><dt className="muted">{k}</dt><dd style={{ margin: 0 }}>{v || '-'}</dd></React.Fragment>)}</dl>
          <div className="small">{sp.info.improveId ? <Link to={`/inspect/improve/${sp.info.improveId}`}>개선 전후 비교</Link> : <Link to={`/inspect/${sp.info.insId}?photo=${sp.info.photoId}`}>점검 사진</Link>}</div></div>}
      </div>}
      <div className="card"><h3>구역별 현황</h3>
        {!d.zones.length ? <Empty>등록된 구역이 없습니다. [구역 그리기]로 추가하세요(도면 없이도 가능).</Empty> : <table className="tbl" data-testid="map-zones"><thead><tr><th>구역</th><th>현황</th><th>위험밀집</th><th></th></tr></thead><tbody>
          {d.zones.map((z) => <tr key={z.id}><td>{z.name}</td><td>{z.label}</td><td>{z.dense ? <Badge v="⚠ 밀집(미완료 3건 이상)" cls="red" /> : '-'}</td><td>{d.canEdit && <><button className="btn xs" onClick={() => renameZone(z)} data-testid="map-zone-rename">이름</button> <button className="btn xs" onClick={() => delZone(z.id)}>삭제</button></>}</td></tr>)}
        </tbody></table>}
        <div className="small muted">위험밀집은 실제 등록된 미완료 핀이 3건 이상인 구역입니다. 점검 자료가 없는 구역은 '미점검'이며 안전하다는 뜻이 아닙니다.</div>
      </div>
      {d.history?.length > 0 && <details className="card" data-testid="map-history"><summary>변경 기록(최근 {d.history.length}건)</summary><ul className="small">{d.history.map((h, i) => <li key={i}>{fmtDateTime(h.at)} · {h.by || '-'} · {h.act}</li>)}</ul></details>}
    </div>
  );
}
export function MapDetailRoute() { const id = lastSeg(); return <MapDetail key={id} id={id} />; }

// ═════════ 7.5-H 맞춤 점검표 ═════════
export function ChecklistsPage() {
  const meta = useMeta(); const [d, setD] = useState(null); const [err, setErr] = useState(''); const [g, setG] = useState(null); const [busy, setBusy] = useState(false); const [kind, setKind] = useState('');
  useEffect(() => { api.get(`/api/ims/cl${kind ? `?kind=${kind}` : ''}`).then(setD).catch((e) => setErr(e.message)); }, [kind]);
  const gen = async () => { setBusy(true); try { const r = await api.post('/api/ims/cl/generate', { ...g, userItems: (g.userText || '').split('\n').map((x) => x.trim()).filter(Boolean) }); navigate(`/inspect/checklists/${r.item.id}`); } catch (e) { setErr(e.message); } setBusy(false); };
  return (
    <div>
      <PageHead title="맞춤 점검표·현장 점검" crumb={CRUMB} desc="업종 점검 템플릿·과거 지적사항·반복 위험요인·직접 입력 항목으로 점검표를 만듭니다(프로그램 생성). AI 추천은 선택이며 근거 미확인 자체 항목으로 표시합니다.">
        <button className="btn sm primary" onClick={() => setG({ ctype: meta?.clTypes?.[0] || '', site: '', industry: '', process: '', equipId: '', work: '', season: '', scope: '', userText: '', sources: { templates: true, past: true, recur: true } })} data-testid="cl-new">점검표 만들기</button>
      </PageHead>
      <Err e={err} />
      {g && <div className="card" data-testid="cl-gen"><div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <label className="small">점검표 유형<select className="input sm" value={g.ctype} onChange={(e) => setG({ ...g, ctype: e.target.value })} data-testid="cl-g-type">{(meta?.clTypes || []).map((k) => <option key={k}>{k}</option>)}</select></label>
        <SiteSel meta={meta} value={g.site} onChange={(v) => setG({ ...g, site: v })} all={false} testid="cl-g-site" />
        <label className="small">업종<select className="input sm" value={g.industry} onChange={(e) => setG({ ...g, industry: e.target.value })}><option value="">사업장 업종 따름</option>{['레미콘', '석산', '아스콘'].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="small">공정<input className="input sm" value={g.process} onChange={(e) => setG({ ...g, process: e.target.value })} /></label>
        <label className="small">작업내용<input className="input sm" value={g.work} onChange={(e) => setG({ ...g, work: e.target.value })} /></label>
        <label className="small">계절<select className="input sm" value={g.season} onChange={(e) => setG({ ...g, season: e.target.value })}><option value="">-</option>{['봄', '여름', '가을', '겨울'].map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
        <div className="small"><b>가져올 자료</b> {[['templates', '업종 점검 템플릿'], ['past', '과거 지적사항(최근 1년)'], ['recur', '반복 위험요인']].map(([k, l]) => <label key={k} style={{ marginRight: 10 }}><input type="checkbox" checked={g.sources[k]} onChange={(e) => setG({ ...g, sources: { ...g.sources, [k]: e.target.checked } })} /> {l}</label>)}</div>
        <label className="small" style={{ display: 'block' }}>직접 추가할 항목(한 줄에 하나)<textarea className="input" rows={3} value={g.userText} onChange={(e) => setG({ ...g, userText: e.target.value })} data-testid="cl-g-user" /></label>
        <div className="row" style={{ gap: 6 }}><button className="btn sm primary" disabled={busy} onClick={gen} data-testid="cl-generate">만들기</button><button className="btn sm" onClick={() => setG(null)}>취소</button></div>
      </div>}
      <div className="row" style={{ gap: 6, margin: '6px 0' }}>{[['', '전체'], ['template', '점검표(템플릿)'], ['run', '점검 기록']].map(([k, l]) => <button key={k} className={`btn xs${kind === k ? ' primary' : ''}`} onClick={() => setKind(k)}>{l}</button>)}</div>
      {!d ? <Spinner /> : !d.items.length ? <Empty>점검표가 없습니다. [점검표 만들기]로 시작하세요.</Empty> : (
        <div className="table-wrap"><table className="tbl" data-testid="cl-list"><thead><tr><th>제목</th><th>구분</th><th>유형</th><th>사업장</th><th>상태</th><th>진행</th><th>미흡·부적정</th></tr></thead><tbody>
          {d.items.map((c) => <tr key={c.id}><td><Link to={c.kind === 'run' ? `/inspect/run/${c.id}` : `/inspect/checklists/${c.id}`}>{c.title}</Link></td><td>{c.kind === 'run' ? '점검 기록' : `템플릿 ${c.rev}판`}</td><td>{c.ctype}</td><td>{c.siteName || '-'}</td><td>{c.status}</td><td>{c.kind === 'run' ? `${c.done}/${c.count}` : `${c.count}개 항목`}</td><td>{c.bad || '-'}</td></tr>)}
        </tbody></table></div>
      )}
    </div>
  );
}
const blankItem = () => ({ id: '', field: '', process: '', target: '', content: '', method: '', criterion: '', basis: { kind: 'self', text: '' }, score: null, result: '미점검', photoReq: false, requestImprove: false, assignee: null, dueAt: '', finding: '', measure: '', note: '' });
export function ChecklistDetail({ id }) {
  const meta = useMeta(); const [c, setC] = useState(null); const [items, setItems] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [ai, setAi] = useState(null); const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(false);
  const load = () => api.get(`/api/ims/cl/${id}`).then((r) => { if (r.item.kind === 'run') return navigate(`/inspect/run/${id}`, { replace: true }); setC(r.item); setItems(r.item.items); setDirty(false); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [id]);
  if (err && !c) return <div><PageHead title="점검표" crumb={CRUMB} /><Err e={err} /></div>;
  if (!c || !items) return <Spinner />;
  const upd = (i, patch) => { setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); };
  const move = (i, dlt) => { const j = i + dlt; if (j < 0 || j >= items.length) return; const n = [...items]; [n[i], n[j]] = [n[j], n[i]]; setItems(n); setDirty(true); };
  const save = async (extra = {}) => {
    try { const r = await api.put(`/api/ims/cl/${id}`, { version: c.version, items, ...extra }); setC(r.item); setItems(r.item.items); setDirty(false); setMsg('저장했습니다.'); return true; }
    catch (e) { if (e.status === 409 && e.body?.conflict) { setErr(`${e.message} (다른 곳에서 저장한 판: ${e.body.current.updatedBy || '-'} ${fmtDateTime(e.body.current.updatedAt)}) — 새로고침하면 내 변경은 사라집니다.`); } else setErr(e.message); return false; }
  };
  const revise = async () => { const note = window.prompt('개정 사유'); if (!note) return; if (dirty && !(await save())) return; try { const r = await api.post(`/api/ims/cl/${id}/revise`, { note }); setC(r.item); setItems(r.item.items); setMsg(`${r.item.rev - 1}판을 보관하고 ${r.item.rev}판을 작성합니다.`); } catch (e) { setErr(e.message); } };
  const copy = async (kind) => { if (dirty && !(await save())) return; try { const r = await api.post(`/api/ims/cl/${id}/copy`, { kind }); navigate(kind === 'run' ? `/inspect/run/${r.item.id}` : `/inspect/checklists/${r.item.id}`); } catch (e) { setErr(e.message); } };
  const askAi = async () => { setBusy(true); try { setAi(await api.post(`/api/ims/cl/${id}/ai-suggest`, { consent })); } catch (e) { setErr(e.message); } setBusy(false); };
  const sc = clScore(items, c.scoring.method);
  return (
    <div>
      <PageHead title={c.title} crumb={`${CRUMB} › 맞춤 점검표`} desc={`${c.ctype} · 템플릿 ${c.rev}판 · ${c.siteName || '사업장 미지정'} · 출처: ${c.sources.join(', ') || '직접 입력'}`}>
        <button className="btn sm" onClick={() => navigate('/inspect/checklists')}>목록</button>
        <button className="btn sm primary" onClick={() => copy('run')} data-testid="cl-start">이 점검표로 점검 시작</button>
        <button className="btn sm" onClick={() => copy('template')}>복사</button>
        <button className="btn sm" onClick={async () => download(await api.blob('GET', `/api/ims/cl/${id}/export`), `${c.title}.xlsx`)} data-testid="cl-xlsx">Excel</button>
        <button className="btn sm" onClick={async () => download(await api.blob('GET', `/api/ims/cl/${id}/export?format=pdf`), `${c.title}.pdf`)} data-testid="cl-pdf">PDF</button>
      </PageHead>
      <Err e={err} />{msg && <div className="notice ok">{msg}</div>}
      <div className="notice small">법령 근거는 담당자가 근거(법령명·조문 등)를 입력·확인한 항목만 '법령'으로 표시합니다. 자체·AI 추천 항목은 법정 의무를 뜻하지 않습니다. 배점은 담당자가 정합니다.</div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '6px 0' }}>
        <label className="small">평가 방법<select className="input sm" value={c.scoring.method} disabled={!c.canEdit} onChange={async (e) => { try { const r = await api.put(`/api/ims/cl/${id}`, { version: c.version, scoring: { method: e.target.value }, ...(dirty ? { items } : {}) }); setC(r.item); setItems(r.item.items); setDirty(false); } catch (x) { setErr(x.message); } }} data-testid="cl-method">{Object.entries(SCORE_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {c.scoring.method === 'points' && <span className="small muted">배점 합계 {items.reduce((n, it) => n + (Number(it.score) || 0), 0)}점(담당자 입력값)</span>}
        {c.canEdit && <><button className="btn sm primary" disabled={!dirty} onClick={() => save()} data-testid="cl-save">저장{dirty ? ' *' : ''}</button><button className="btn sm" onClick={revise} data-testid="cl-revise">개정</button></>}
      </div>
      <div className="table-wrap"><table className="tbl ims-cl" data-testid="cl-items"><thead><tr><th>#</th><th>분야·대상</th><th>점검내용</th><th>확인방법·판단기준</th><th>근거</th>{c.scoring.method === 'points' && <th>배점</th>}<th>사진</th><th></th></tr></thead><tbody>
        {items.map((it, i) => <tr key={it.id || i}>
          <td>{i + 1}{c.canEdit && <div><button className="btn xs" onClick={() => move(i, -1)} aria-label="위로">▲</button><button className="btn xs" onClick={() => move(i, 1)} aria-label="아래로">▼</button></div>}</td>
          <td><input className="input sm" placeholder="분야" value={it.field} disabled={!c.canEdit} onChange={(e) => upd(i, { field: e.target.value })} /><input className="input sm" placeholder="점검대상" value={it.target} disabled={!c.canEdit} onChange={(e) => upd(i, { target: e.target.value })} /></td>
          <td><textarea className="input sm" rows={2} value={it.content} disabled={!c.canEdit} onChange={(e) => upd(i, { content: e.target.value })} data-testid="cl-item-content" />{it.source && <div className="small muted">출처: {it.source}</div>}</td>
          <td><input className="input sm" placeholder="확인방법" value={it.method} disabled={!c.canEdit} onChange={(e) => upd(i, { method: e.target.value })} /><input className="input sm" placeholder="판단기준" value={it.criterion} disabled={!c.canEdit} onChange={(e) => upd(i, { criterion: e.target.value })} /></td>
          <td><select className="input sm" value={it.basis.kind} disabled={!c.canEdit} onChange={(e) => upd(i, { basis: { ...it.basis, kind: e.target.value } })} data-testid="cl-item-basis">{Object.entries(BASIS_KINDS).filter(([k]) => k !== 'ai' || it.basis.kind === 'ai').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            {(it.basis.kind === 'law' || it.basis.text) && <input className="input sm" placeholder="근거(확인한 법령명·조문)" value={it.basis.text} disabled={!c.canEdit} onChange={(e) => upd(i, { basis: { ...it.basis, text: e.target.value } })} />}
            {it.basis.kind === 'ai' && <Badge v="AI 추천·근거 미확인" cls="orange" />}</td>
          {c.scoring.method === 'points' && <td><input className="input sm" type="number" min={0} max={100} style={{ width: 64 }} value={it.score ?? ''} disabled={!c.canEdit} onChange={(e) => upd(i, { score: e.target.value === '' ? null : Number(e.target.value) })} /></td>}
          <td><label className="small"><input type="checkbox" checked={it.photoReq} disabled={!c.canEdit} onChange={(e) => upd(i, { photoReq: e.target.checked })} /> 필수</label></td>
          <td>{c.canEdit && <button className="btn xs" onClick={() => { setItems(items.filter((_, j) => j !== i)); setDirty(true); }}>삭제</button>}</td>
        </tr>)}
      </tbody></table></div>
      {c.canEdit && <button className="btn sm" onClick={() => { setItems([...items, { ...blankItem(), content: '' }]); setDirty(true); }} data-testid="cl-add">항목 추가</button>}
      {c.scoring.method !== 'none' && <div className="small muted">점수는 점검 결과가 입력된 뒤 계산합니다(미점검·해당 없음·추가 확인 필요는 분모 제외){sc.note && ` — ${sc.note}`}.</div>}
      {c.canEdit && <div className="card" data-testid="cl-ai"><h3>AI 추천 항목(선택)</h3>
        {!meta?.aiEnabled ? <div className="small muted">AI 사용이 꺼져 있습니다(관리자 설정). 항목은 직접 추가하세요.</div> : <>
          <div className="small">점검 조건(업종·유형·공정·설비 종류·작업내용·계절)과 기존 항목 문구만 외부 AI로 보냅니다. 사업장명·사진·회사 자료는 보내지 않습니다.</div>
          <label className="small"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="cl-ai-consent" /> 위 내용을 외부 AI로 보내는 데 동의합니다.</label>
          <button className="btn sm" disabled={!consent || busy} onClick={askAi} data-testid="cl-ai-go">AI 추천 받기</button>
          {ai && <div data-testid="cl-ai-list"><div className="small muted">{ai.notice}{ai.mock ? ' (모의시험 응답)' : ''}</div>
            {!ai.suggestions.length ? <Empty>새로 추천된 항목이 없습니다.</Empty> : ai.suggestions.map((s) => <div key={s.id} className="row small" style={{ gap: 6, alignItems: 'center' }}><button className="btn xs" onClick={() => { setItems([...items, { ...blankItem(), ...s, id: '' , basis: { kind: 'ai', text: '' } }]); setDirty(true); setAi({ ...ai, suggestions: ai.suggestions.filter((x) => x.id !== s.id) }); }} data-testid="cl-ai-add">추가</button><Badge v="AI 추천" cls="orange" /> {s.content} <span className="muted">({s.method})</span></div>)}
          </div>}
        </>}
      </div>}
      {c.revisions.length > 0 && <div className="card"><h3>개정 이력</h3><ul className="small" data-testid="cl-revs">{c.revisions.map((r) => <li key={r.rev}>{r.rev}판 · {kstDate(r.at)} · {r.by} · {r.note} · {r.count}개 항목</li>)}</ul></div>}
    </div>
  );
}
export function ChecklistDetailRoute() { const id = lastSeg(); return <ChecklistDetail key={id} id={id} />; }

// ═════════ 7.5-I 모바일 현장점검(실행본) ═════════
const draftKey = (uid, id) => `ims-run:${uid}:${id}`;
const FIELD_LABEL = { result: '결과', finding: '지적사항', measure: '개선대책', note: '메모', assignee: '담당자', dueAt: '완료예정일' };
export function RunPage({ id }) {
  const [scanned, setScanned] = useState(null); // 11단계 2차: 점검 중 읽은 설비 QR(화면 이동 없이 표시 — 입력 중인 점검을 잃지 않게)
  const store = useStore(); const uid = store.user?.uid || store.user?.id || 'me';
  const [c, setC] = useState(null); const [items, setItems] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [idx, setIdx] = useState(0); const [view, setView] = useState('one'); const [flt, setFlt] = useState('');
  const [conflict, setConflict] = useState(null); const [saving, setSaving] = useState(false); const [failed, setFailed] = useState([]); const [restored, setRestored] = useState(false); const fileRef = useRef(null);
  const load = async (keepDraft = true) => {
    try {
      const r = await api.get(`/api/ims/cl/${id}`); if (r.item.kind !== 'run') return navigate(`/inspect/checklists/${id}`, { replace: true });
      setC(r.item); let its = r.item.items;
      const raw = keepDraft && r.item.status !== '제출' ? localStorage.getItem(draftKey(uid, id)) : null;
      if (raw) { try { const dr = JSON.parse(raw); if (dr.version === r.item.version) { its = dr.items; setRestored(true); } else if (dr.version < r.item.version) { setConflict({ mine: dr.items, current: r.item }); } } catch { /* 손상된 임시저장 무시 */ } }
      setItems(its);
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, [id]);
  useEffect(() => { if (c && items && c.canEdit) localStorage.setItem(draftKey(uid, id), JSON.stringify({ version: c.version, items, at: Date.now() })); }, [items]);
  if (err && !c) return <div><PageHead title="현장 점검" crumb={CRUMB} /><Err e={err} /></div>;
  if (!c || !items) return <Spinner />;
  const ro = !c.canEdit;
  const upd = (i, patch) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const list = items.map((it, i) => ({ it, i })).filter(({ it }) => (flt === 'todo' ? it.result === '미점검' : flt === 'bad' ? CL_BAD.includes(it.result) : flt === 'photo' ? it.photoReq && !(c.photos[it.id] || []).length : true));
  const pr = clProgress(items); const sc = clScore(items, c.scoring.method);
  const save = async () => {
    setSaving(true);
    try { const r = await api.put(`/api/ims/cl/${id}`, { version: c.version, items }); setC(r.item); setItems(r.item.items); localStorage.removeItem(draftKey(uid, id)); setRestored(false); setMsg('서버에 저장했습니다.'); setErr(''); }
    catch (e) { if (e.status === 409 && e.body?.conflict) setConflict({ mine: items, current: e.body.current }); else setErr(navigator.onLine === false ? '네트워크가 끊겨 서버에 저장하지 못했습니다. 입력 내용은 이 기기에 임시저장되어 있습니다.' : e.message); }
    setSaving(false);
  };
  const resolve = (useMine) => {
    const cur = conflict.current;
    if (useMine) { setC({ ...cur }); setItems(conflict.mine.map((m) => { const o = cur.items.find((x) => x.id === m.id); return o ? { ...o, ...m, content: o.content } : null; }).filter(Boolean)); setMsg('내 기기 내용을 유지합니다. 확인 후 [서버에 저장]을 누르세요.'); }
    else { setC(cur); setItems(cur.items); localStorage.removeItem(draftKey(uid, id)); setMsg('서버 내용으로 바꿨습니다.'); }
    setConflict(null); setRestored(false);
  };
  const upPhoto = async (it, files) => {
    for (const file of [...files].slice(0, 5)) {
      try { const img = await decodeImage(file); const fd = new FormData(); fd.append('file', await toBlob(drawPrepared(img, [], 1600)), 'p.jpg'); const r = await uploadXhr(`/api/ims/cl/${id}/items/${it.id}/photo`, fd, () => {}); setC((x) => ({ ...x, photos: r.item.photos, version: x.version })); setFailed((f) => f.filter((y) => y.file !== file)); }
      catch (e) { setFailed((f) => [...f.filter((y) => y.file !== file), { it, file, error: navigator.onLine === false ? '네트워크 끊김' : e.message }]); }
    }
  };
  const submit = async (confirmUnchecked = false) => {
    if (items.some((x, i) => JSON.stringify(x) !== JSON.stringify(c.items[i]))) { setErr('저장하지 않은 입력이 있습니다. 먼저 [서버에 저장]을 누르세요.'); return; }
    try { const r = await api.post(`/api/ims/cl/${id}/submit`, { version: c.version, confirmUnchecked }); setC(r.item); setItems(r.item.items); localStorage.removeItem(draftKey(uid, id)); setMsg(`제출했습니다. 미점검 ${r.summary.unchecked}개, 개선요청 업무 ${r.summary.tasks}건${r.summary.noPhoto.length ? `, 필수 사진 없음 ${r.summary.noPhoto.length}개` : ''}.`); }
    catch (e) { if (e.status === 409 && e.body?.unchecked) { if (window.confirm(`${e.message}\n\n${e.body.unchecked.slice(0, 8).join('\n')}${e.body.unchecked.length > 8 ? '\n…' : ''}\n\n미점검 항목은 '미점검'으로 남깁니다(적정 처리하지 않음).`)) submit(true); } else if (e.status === 409 && e.body?.conflict) setConflict({ mine: items, current: e.body.current }); else setErr(e.message); }
  };
  const one = list[Math.min(idx, Math.max(0, list.length - 1))];
  const itemForm = (it, i) => (
    <div className="card ims-run-item" data-testid="run-item" key={it.id}>
      <div className="small muted">{i + 1}/{items.length} · {[it.field, it.target].filter(Boolean).join(' · ')} {it.photoReq && <Badge v="사진 필수" cls="orange" />} {it.basis?.kind === 'law' ? <Badge v="법령 근거" cls="indigo" title={it.basis.text} /> : it.basis?.kind === 'ai' ? <Badge v="AI 추천·근거 미확인" cls="gray" /> : null}</div>
      <div style={{ fontWeight: 700, margin: '4px 0' }}>{it.content}</div>
      {(it.method || it.criterion) && <div className="small muted">{it.method}{it.criterion && ` · 기준: ${it.criterion}`}</div>}
      <div className="ims-res" role="radiogroup" aria-label="점검 결과">{CL_RESULTS.map((r) => <button key={r} role="radio" aria-checked={it.result === r} disabled={ro} className={`btn sm${it.result === r ? ' primary' : ''}`} onClick={() => upd(i, { result: r, requestImprove: CL_BAD.includes(r) ? it.requestImprove : false })} data-testid={`run-res-${r}`}>{r}</button>)}</div>
      {(CL_BAD.includes(it.result) || it.result === '추가 확인 필요' || it.finding) && <>
        <textarea className="input" rows={2} placeholder="지적사항" value={it.finding} disabled={ro} onChange={(e) => upd(i, { finding: e.target.value })} data-testid="run-finding" />
        <textarea className="input" rows={2} placeholder="개선대책" value={it.measure} disabled={ro} onChange={(e) => upd(i, { measure: e.target.value })} />
      </>}
      {CL_BAD.includes(it.result) && <div className="row small" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <label><input type="checkbox" checked={it.requestImprove} disabled={ro} onChange={(e) => upd(i, { requestImprove: e.target.checked })} data-testid="run-req" /> 제출할 때 개선 요청 업무 등록</label>
        <select className="input sm" style={{ width: 120 }} value={it.assignee || ''} disabled={ro} onChange={(e) => upd(i, { assignee: e.target.value || null })} aria-label="담당자"><option value="">담당자</option>{store.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <input className="input sm" type="date" style={{ width: 150 }} value={it.dueAt} disabled={ro} onChange={(e) => upd(i, { dueAt: e.target.value })} aria-label="완료 예정일" />
      </div>}
      <input className="input sm" placeholder="메모" value={it.note} disabled={ro} onChange={(e) => upd(i, { note: e.target.value })} />
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
        {(c.photos[it.id] || []).map((p) => <AuthImg key={p.id} url={`/api/ims/cl/${id}/photos/${p.id}`} alt="점검 사진" style={{ width: 72, height: 54, objectFit: 'cover', borderRadius: 4 }} />)}
        {!ro && <label className="btn sm">사진 촬영·선택<input type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { upPhoto(it, e.target.files); e.target.value = ''; }} data-testid="run-photo" /></label>}
      </div>
      {(!ro || ((c.voices || {})[it.id] || []).length > 0) && <div style={{ marginTop: 6 }}>
        <VoiceMemos voices={(c.voices || {})[it.id] || []} max={3} canEdit={!ro} testid="run-voices"
          upload={(fd) => api.post(`/api/ims/cl/${id}/items/${it.id}/voice`, fd)} del={(vid) => api.del(`/api/ims/cl/${id}/items/${it.id}/voice/${vid}`)}
          fileUrl={(vid) => `/api/ims/cl/${id}/voices/${vid}`} onChange={(r) => { if (r?.item) setC((x) => ({ ...x, voices: r.item.voices })); else api.get(`/api/ims/cl/${id}`).then((g) => setC((x) => ({ ...x, voices: g.item.voices }))).catch(() => {}); }} />
      </div>}
    </div>
  );
  return (
    <div className="ims-run">
      <PageHead title={c.title} crumb={`${CRUMB} › 현장 점검`} desc={`${c.ctype} · ${c.siteName || '-'} · ${c.status}${c.submittedAt ? ` · 제출 ${kstDate(c.submittedAt)} ${c.submittedBy}` : ''}`}>
        <button className="btn sm" onClick={() => navigate('/inspect/checklists')}>목록</button>
        <QrScanButton className="btn sm" label="설비 QR" testid="run-qr" onFound={(e) => setScanned(e)} />
        <button className="btn sm" onClick={async () => download(await api.blob('GET', `/api/ims/cl/${id}/export?format=pdf`), `${c.title}.pdf`)}>PDF</button>
        <button className="btn sm" onClick={async () => download(await api.blob('GET', `/api/ims/cl/${id}/export`), `${c.title}.xlsx`)}>Excel</button>
      </PageHead>
      <Err e={err} />{msg && <div className="notice ok" role="status">{msg}</div>}
      {scanned && <div className="notice small" data-testid="run-scanned">QR 설비: <b>{scanned.no ? `${scanned.no} · ` : ''}{scanned.name}</b>{c.equipId ? (c.equipId === scanned.id ? ' — 이 점검표의 설비와 같습니다.' : ' — 이 점검표에 지정된 설비와 다릅니다. 점검 대상을 확인하세요.') : ''} <Link to={`/inspect/equip/${scanned.id}`}>설비 이력 열기</Link> <button className="btn xs" onClick={() => setScanned(null)}>닫기</button></div>}
      {restored && <div className="notice small" data-testid="run-restored">이 기기에 임시저장된 입력을 불러왔습니다(아직 서버에 저장 전).</div>}
      {conflict && <div className="card notice warn" data-testid="run-conflict"><b>다른 기기·사용자가 먼저 저장했습니다.</b> ({conflict.current.updatedBy} {fmtDateTime(conflict.current.updatedAt)}) 조용히 덮어쓰지 않습니다. 차이를 확인하고 고르세요.
        <ul className="small">{clDiff(conflict.mine, conflict.current.items).slice(0, 20).map((x) => <li key={x.id}>{x.content}: {x.kind}{x.fields && ` — ${x.fields.map((f) => `${FIELD_LABEL[f] || f}: 내 기기 '${f === 'assignee' ? store.userName(x.mine[f]) : x.mine[f]}' / 서버 '${f === 'assignee' ? store.userName(x.theirs[f]) : x.theirs[f]}'`).join(', ')}`}</li>)}</ul>
        <div className="row" style={{ gap: 6 }}><button className="btn sm primary" onClick={() => resolve(true)} data-testid="run-keep-mine">내 입력 유지(다시 저장)</button><button className="btn sm" onClick={() => resolve(false)} data-testid="run-use-server">서버 내용 사용</button></div></div>}
      <div className="ims-run-bar" data-testid="run-progress">
        <div><b>{pr.done}/{pr.total}</b> 점검 · 미흡·부적정 {items.filter((x) => CL_BAD.includes(x.result)).length}{c.scoring.method !== 'none' && ` · ${SCORE_METHODS[c.scoring.method]} ${sc.value == null ? '계산 안 함' : `${sc.value}%`}`}</div>
        <progress max={pr.total || 1} value={pr.done} aria-label="점검 진행률" />
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
          {[['', '전체'], ['todo', '미점검만'], ['bad', '미흡만'], ['photo', '사진 필요']].map(([k, l]) => <button key={k} className={`btn xs${flt === k ? ' primary' : ''}`} onClick={() => { setFlt(k); setIdx(0); }} data-testid={`run-flt-${k || 'all'}`}>{l}</button>)}
          <button className="btn xs" onClick={() => setView(view === 'one' ? 'list' : 'one')} data-testid="run-view">{view === 'one' ? '목록 보기' : '한 항목씩'}</button>
        </div>
      </div>
      {failed.length > 0 && <div className="notice warn small" data-testid="run-failed">올리지 못한 사진 {failed.length}장 {failed.map((f, k) => <span key={k}>· {f.it.content.slice(0, 12)}: {f.error} </span>)}<button className="btn xs" onClick={() => { const fs = failed; setFailed([]); fs.forEach((f) => upPhoto(f.it, [f.file])); }} data-testid="run-retry">다시 올리기</button></div>}
      {!list.length ? <Empty>조건에 맞는 항목이 없습니다.</Empty> : view === 'one' ? <>
        {itemForm(one.it, one.i)}
        <div className="row" style={{ gap: 6, justifyContent: 'space-between' }}><button className="btn" disabled={idx <= 0} onClick={() => setIdx(idx - 1)} data-testid="run-prev">◀ 이전</button><span className="small muted">{Math.min(idx, list.length - 1) + 1}/{list.length}</span><button className="btn" disabled={idx >= list.length - 1} onClick={() => setIdx(idx + 1)} data-testid="run-next">다음 ▶</button></div>
      </> : list.map(({ it, i }) => <React.Fragment key={it.id}>{itemForm(it, i)}</React.Fragment>)}
      {!ro && <div className="ims-run-actions"><button className="btn primary" disabled={saving} onClick={save} data-testid="run-save">서버에 저장</button><button className="btn" onClick={() => submit(false)} data-testid="run-submit">최종 제출</button></div>}
      <div className="small muted">사진이나 입력만으로 점검이 자동 완료되지 않습니다. 고르지 않은 항목은 '미점검'으로 남습니다. 항목마다 음성 메모(글자 변환·외부 전송 없음)를 남길 수 있고, [설비 QR]로 점검 대상 설비를 확인할 수 있습니다.</div>
      {c.tasks.length > 0 && <div className="card"><h3>개선 요청 업무</h3><ul className="small">{c.tasks.map((t) => <li key={t.id}><Link to={`/tasks/${t.id}`}>{t.code}</Link></li>)}</ul></div>}
    </div>
  );
}
export function RunRoute() { const id = lastSeg(); return <RunPage key={id} id={id} />; }
