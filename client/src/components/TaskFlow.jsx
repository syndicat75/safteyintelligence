// 2-D — 업무: 사업장 배정(미리보기·중복 방지) / 사업장별 이행현황·이행률 / 이행 절차(제출·검토·보완 요청·최종 완료)
import React, { useEffect, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { OPT, titleOf, fmtDate, fmtDateTime, isOverdue, download, taskStats } from '../util.js';
import { Badge, Link, Empty } from './ui.jsx';

const FLOW_CLS = { 초안: 'gray', '조치 요청': 'blue', 접수: 'blue', '조치 진행 중': 'indigo', '조치결과 제출': 'orange', '본사 검토 중': 'orange', '보완 요청': 'red', '최종 완료': 'green', '해당 없음 검토': 'orange', '해당 없음 승인': 'gray', 취소: 'gray' };
export const FlowBadge = ({ v }) => (v ? <Badge cls={FLOW_CLS[v] || 'gray'}>{v}</Badge> : null);
const MODES = [['all', '전체 사업장'], ['industry', '업종별 전체'], ['equipment', '특정 설비 보유 사업장'], ['process', '특정 공정 수행 사업장'], ['manual', '직접 선택']];

export default function TaskFlow({ rec }) {
  const store = useStore();
  const kids = store.list('task').filter((t) => Number(t.data.parentTask) === rec.id);
  const isParent = !rec.data.parentTask && (kids.length > 0 || !rec.data.flow);
  return (
    <div className="card card-b mb-16">
      {rec.data.parentTask && <div className="small mb-8">공통 업무: {store.get(rec.data.parentTask) ? <Link to={`/tasks/${rec.data.parentTask}`}>{store.get(rec.data.parentTask).code} {titleOf(store.get(rec.data.parentTask))}</Link> : <span className="muted">(열람 권한 없음 또는 삭제됨)</span>}{rec.data.site ? <> · 사업장 <b>{store.get(rec.data.site)?.data.name || ''}</b></> : null}</div>}
      {isParent && store.canEdit && <Assign rec={rec} count={kids.length} />}
      {kids.length > 0 && <Progress rec={rec} kids={kids} />}
      {rec.data.flow && !kids.length && <Flow rec={rec} />}
    </div>
  );
}

function Assign({ rec, count }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const [c, setC] = useState({ mode: 'industry', industry: '레미콘', equipment: '', process: '', siteIds: [] });
  const [pv, setPv] = useState(null);
  const sites = store.list('site').filter((s) => rec.demo || !s.demo);
  const eq = store.list('equipment').filter((x) => x.data.active !== false).map((x) => x.data.name);
  const pr = store.list('process').filter((x) => x.data.active !== false).map((x) => x.data.name);
  const set = (k, v) => { setC({ ...c, [k]: v }); setPv(null); };
  async function preview() { try { setPv(await api.post(`/api/tasks/${rec.id}/assign`, { ...c, preview: true })); } catch (e) { store.toast(e.message, 'error'); } }
  async function run() {
    try { const r = await api.post(`/api/tasks/${rec.id}/assign`, c); await store.sync(); setPv(null); setOpen(false); store.toast(`${r.created.length}개 사업장 업무를 만들었습니다${r.skipped ? ` (이미 배정된 ${r.skipped}곳은 다시 만들지 않음)` : ''}.`); } catch (e) { store.toast(e.message, 'error'); }
  }
  if (!open) return <div className="row mb-8"><b>사업장 배정</b><span className="small muted">{count ? `${count}개 사업장에 배정됨` : '공통 업무를 여러 사업장에 배정하면 사업장별 이행 업무가 만들어집니다.'}</span><div className="grow" /><button className="btn sm primary" onClick={() => setOpen(true)}>사업장 배정</button></div>;
  return (
    <div className="mb-16">
      <h3 className="mb-8">사업장 배정</h3>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <select className="input sm" style={{ width: 'auto' }} value={c.mode} onChange={(e) => set('mode', e.target.value)}>{MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        {c.mode === 'industry' && <select className="input sm" style={{ width: 'auto' }} value={c.industry} onChange={(e) => set('industry', e.target.value)}>{OPT.siteIndustries.map((o) => <option key={o}>{o}</option>)}</select>}
        {c.mode === 'equipment' && <select className="input sm" style={{ width: 'auto' }} value={c.equipment} onChange={(e) => set('equipment', e.target.value)}><option value="">설비 선택</option>{eq.map((o) => <option key={o}>{o}</option>)}</select>}
        {c.mode === 'process' && <select className="input sm" style={{ width: 'auto' }} value={c.process} onChange={(e) => set('process', e.target.value)}><option value="">공정 선택</option>{pr.map((o) => <option key={o}>{o}</option>)}</select>}
        <button className="btn sm" onClick={preview}>대상 미리보기</button>
        <button className="btn sm ghost" onClick={() => { setOpen(false); setPv(null); }}>닫기</button>
      </div>
      {c.mode === 'manual' && <div className="multi mt-8">{sites.map((s) => { const on = c.siteIds.includes(s.id); return <span key={s.id} role="checkbox" aria-checked={on} tabIndex={0} className={`opt ${on ? 'on' : ''}`} onClick={() => set('siteIds', on ? c.siteIds.filter((x) => x !== s.id) : [...c.siteIds, s.id])}>{s.data.name}</span>; })}{!sites.length && <span className="small muted">등록된 사업장이 없습니다.</span>}</div>}
      {c.mode === 'equipment' && <div className="small muted mt-8">보유설비에 등록된 사업장만 대상입니다. 보유 여부가 등록되지 않은 사업장은 포함되지 않으니 필요하면 직접 선택하세요.</div>}
      {pv && <div className="mt-8">
        <div className="notice info">대상 사업장 <b>{pv.sites.length}곳</b> · 새로 만들 업무 <b>{pv.create}건</b>{pv.sites.length - pv.create ? ` · 이미 배정됨 ${pv.sites.length - pv.create}곳(다시 만들지 않음)` : ''}</div>
        {pv.sites.length > 0 && <div className="small mt-8">{pv.sites.map((s) => <span key={s.id} className={`badge ${s.exists ? 'gray' : 'outline'} mr-8`}>{s.name}{s.industry ? ` (${s.industry})` : ''}{s.exists ? ' · 배정됨' : ''}</span>)}</div>}
        <div className="row mt-8"><div className="grow" /><button className="btn sm primary" disabled={!pv.create} onClick={run}>{pv.create}개 사업장에 배정</button></div>
      </div>}
    </div>
  );
}

function Progress({ rec, kids }) {
  const store = useStore();
  const st = taskStats(kids);
  const cells = [['전체 대상', st.total], ['미접수', st.notAccepted], ['접수·조치 진행 중', st.accepted + st.inProgress], ['조치결과 제출', st.submitted], ['본사 검토 중', st.reviewing], ['보완 요청', st.supplement], ['최종 완료', st.done], ['기한 초과', st.overdue], ['해당 없음 검토', st.naReview], ['해당 없음 승인', st.naApproved], ['취소', st.canceled]];
  async function xlsx() { try { download(await api.blob('GET', `/api/tasks/${rec.id}/export`), `${rec.code}_사업장별_이행현황.xlsx`); } catch (e) { store.toast(e.message, 'error'); } }
  return (
    <div>
      <div className="row mb-8"><h3>사업장별 이행현황</h3><div className="grow" /><b>이행률 {st.rate === null ? <Badge cls="gray">대상 없음</Badge> : `${st.rate}%`}</b><span className="small muted">최종 완료 {st.done} ÷ 이행 대상 {st.denom}(해당 없음 승인·취소 제외)</span>{store.canEdit && <button className="btn sm" onClick={xlsx}>엑셀 다운로드</button>}</div>
      <div className="stat-strip mb-8">{cells.map(([k, v]) => <span key={k}>{k}<b className={k === '기한 초과' && v ? 'text-red' : ''}>{v}</b></span>)}</div>
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>사업장</th><th>관리번호</th><th>상태</th><th>완료기한</th><th>조치결과</th><th>최종 확인</th></tr></thead><tbody>{kids.map((k) => (
        <tr key={k.id}><td>{store.get(k.data.site)?.data.name || '-'}</td><td><Link to={`/tasks/${k.id}`}>{k.code}</Link></td><td><FlowBadge v={k.data.flow} />{isOverdue(k) && <Badge cls="red">기한 초과</Badge>}</td>
          <td className="nowrap">{k.data.dueAt ? fmtDate(k.data.dueAt) : '-'}</td><td className="small">{(k.data.result || '').slice(0, 80)}</td><td className="small">{k.data.finalAt ? `${store.userName(k.data.finalBy)} ${fmtDate(k.data.finalAt)}` : '-'}</td></tr>
      ))}</tbody></table></div>
    </div>
  );
}

const NEED_NOTE = { '보완 요청': '보완 요청 내용', '해당 없음 검토': '해당 없음 사유' };
function Flow({ rec }) {
  const store = useStore();
  const [moves, setMoves] = useState([]);
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState(rec.data.result || '');
  const [doneAt, setDoneAt] = useState(rec.data.doneAt || '');
  const [fileIds, setFileIds] = useState([]);
  useEffect(() => { api.get(`/api/tasks/${rec.id}/progress`).then((r) => setMoves(r.moves || [])).catch(() => setMoves([])); }, [rec.id, rec.updatedAt]);
  const files = store.filesOf(rec.id);
  async function save() {
    try { await api.post(`/api/tasks/${rec.id}/flow`, { to, note, result, doneAt, fileIds }); await store.sync([rec.id]); store.toast(`'${to}'(으)로 변경했습니다.`); setTo(''); setNote(''); setFileIds([]); } catch (e) { store.toast(e.message, 'error'); }
  }
  const log = [...(rec.data.flowLog || [])].reverse();
  return (
    <div>
      <div className="row mb-8" style={{ gap: 8 }}><b>이행 상태</b><FlowBadge v={rec.data.flow} />{isOverdue(rec) && <Badge cls="red">기한 초과</Badge>}{rec.data.dueAt && <span className="small muted">완료기한 {fmtDate(rec.data.dueAt)}</span>}{rec.data.legalDue && <span className="small muted">법정기한 {fmtDate(rec.data.legalDue)}</span>}</div>
      {rec.data.flow === '보완 요청' && rec.data.reviewNote && <div className="notice warn mb-8"><b>보완 요청</b> — {rec.data.reviewNote}</div>}
      {moves.length > 0 && <div className="card card-b mb-8">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{moves.map((m) => <button key={m} className={`btn sm ${to === m ? 'primary' : ''}`} onClick={() => setTo(m)}>{m}</button>)}</div>
        {to && <div className="mt-8">
          {to === '조치결과 제출' && <><label className="label">조치결과</label><textarea className="input" rows={3} value={result} onChange={(e) => setResult(e.target.value)} /><label className="label mt-8">실제 완료일</label><input type="date" className="input sm" style={{ width: 'auto' }} value={doneAt} onChange={(e) => setDoneAt(e.target.value)} /><div className="small muted mt-8">조치 전·후 사진과 증빙은 '첨부자료' 탭에 올린 뒤 아래에서 선택하세요. 제출 후에도 본사 확인 전에는 최종 완료되지 않습니다.</div></>}
          <textarea className="input mt-8" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={NEED_NOTE[to] ? `${NEED_NOTE[to]}(필수)` : '의견(선택)'} />
          {files.length > 0 && <div className="small mt-8"><b>첨부·증빙</b> {files.map((f) => <label key={f.id} className="mr-8"><input type="checkbox" checked={fileIds.includes(f.id)} onChange={(e) => setFileIds(e.target.checked ? [...fileIds, f.id] : fileIds.filter((x) => x !== f.id))} /> {f.original_name}</label>)}</div>}
          <div className="row mt-8"><div className="grow" /><button className="btn sm ghost" onClick={() => setTo('')}>취소</button><button className="btn sm primary" onClick={save}>'{to}' 기록</button></div>
        </div>}
      </div>}
      {log.length ? <table className="tbl compact"><thead><tr><th>일시</th><th>처리자</th><th>상태</th><th>내용</th></tr></thead><tbody>{log.map((l, i) => (
        <tr key={i}><td className="nowrap small">{fmtDateTime(l.at)}</td><td className="nowrap">{store.userName(l.by)}</td><td className="small nowrap">{l.from} → <b>{l.to}</b></td>
          <td className="small">{l.result && <div><b>제출 조치결과</b>{l.doneAt ? ` (완료일 ${fmtDate(l.doneAt)})` : ''}: {l.result}</div>}{l.note}{(l.fileIds || []).length ? <div>📎 첨부 {l.fileIds.length}건</div> : null}</td></tr>
      ))}</tbody></table> : <Empty>아직 이행 기록이 없습니다.</Empty>}
    </div>
  );
}
