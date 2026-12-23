// 5-F 법규 이행관리: 법령 근거가 있는 의무 항목을 사업장별로 적용 여부·이행·증빙까지 관리.
// 집계는 등록된 항목 수만(이행률 추정·예측 없음). '이행 확인 완료'는 관리자 확인(증빙 필요)으로만.
import React, { useMemo, useState } from 'react';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { OPT, kstToday } from '../util.js';
import RecordList from '../components/RecordList.jsx';
import { PageHead, Badge, Modal } from '../components/ui.jsx';
import { oblSummary, OBL_DONE } from '@shared/obligation.js';

export function ObligationsPage() {
  const store = useStore(); const today = kstToday();
  const list = store.scoped('obligation');
  const s = useMemo(() => oblSummary(list, today), [list, today]);
  const siteName = (id) => store.get(id)?.data?.name || '사업장 미지정';
  return (
    <div>
      <PageHead crumb="06. 법규 및 심사관리" title="법규 이행관리" desc="법령 근거(법령명)가 있는 의무만 등록합니다. 사업장이 없으면 적용 여부를 확정하지 않고, '이행 확인 완료'는 관리자가 증빙을 보고 확인할 때만 기록됩니다. 법령 변경 화면의 '이행 항목 초안 만들기'로 시작할 수 있습니다." />
      <div className="stat-strip mb-12" data-testid="obl-summary">
        <div className="stat"><b>{s.total}</b><span>전체 항목</span></div>
        {OPT.oblStatus.map((k) => <div key={k} className="stat"><b>{s.by[k] || 0}</b><span>{k}</span></div>)}
        <div className="stat"><b className={s.overdue ? 'text-danger' : ''}>{s.overdue}</b><span>기한 경과(미종결)</span></div>
        <div className="stat"><b>{s.noArticle}</b><span>근거 조문 미입력</span></div>
      </div>
      {s.total > 0 && <div className="card card-b mb-12 table-wrap"><table className="tbl compact"><thead><tr><th>사업장</th><th className="num">항목</th><th className="num">이행 확인 완료</th><th className="num">기한 경과</th></tr></thead>
        <tbody>{Object.entries(s.bySite).map(([k, v]) => <tr key={k}><td>{k === '미지정' ? '사업장 미지정' : siteName(k)}</td><td className="num">{v.total}</td><td className="num">{v.done}</td><td className="num">{v.late}</td></tr>)}</tbody></table>
        <p className="small muted">등록된 항목 수 기준이며 법적 이행률·준수율 판정이 아닙니다.</p></div>}
      {!s.total && <div className="notice info mb-12 small">등록된 이행 항목이 없습니다. 회사 사업장·법령 자료를 등록한 뒤 법령 변경 상세의 '이행 항목 초안 만들기' 또는 '새로 등록'으로 시작하세요.</div>}
      <RecordList type="obligation" columns={['title', 'status', 'site', 'lawName', 'dueAt', 'owner']} />
    </div>
  );
}

// 이행 항목 상세: 관리자 확인
export function ObligationPanel({ rec }) {
  const store = useStore(); const [open, setOpen] = useState(false); const [note, setNote] = useState('');
  const d = rec.data;
  const confirm = async () => {
    try { await api.post(`/api/obligations/${rec.id}/confirm`, { confirm: true, note }); await store.sync([rec.id]); setOpen(false); store.toast('이행 확인을 기록했습니다.'); }
    catch (e) { store.toast(e.message, 'error'); }
  };
  return <div className="card card-b mb-12" data-testid="obl-panel">
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}><b>이행 확인</b><Badge cls={d.status === OBL_DONE ? 'green' : d.status === '재검토 필요' ? 'red' : ''}>{d.status}</Badge>
      {!d.article && <span className="small muted">근거 조문 미입력 — 원문 확인 필요</span>}
      {d.status === OBL_DONE && d.confirmedAt && <span className="small muted">확인 {String(d.confirmedAt).slice(0, 10)} · {store.userName(d.confirmedBy) || '관리자'}</span>}
      {store.isAdmin && d.status === '이행 확인 요청' && <button className="btn sm primary" onClick={() => setOpen(true)}>증빙 확인 후 이행 확인</button>}
      {d.status !== '이행 확인 요청' && d.status !== OBL_DONE && <span className="small muted">담당자가 증빙을 첨부하고 상태를 '이행 확인 요청'으로 바꾸면 관리자가 확인합니다.</span>}
    </div>
    {open && <Modal title="이행 확인" onClose={() => setOpen(false)} footer={<><button className="btn" onClick={() => setOpen(false)}>취소</button><button className="btn primary" onClick={confirm}>확인 기록</button></>}>
      <p className="small">증빙 설명: {d.evidence || <span className="muted">없음(첨부 증빙 확인)</span>}</p>
      <p className="small muted">첨부자료 탭의 증빙을 직접 확인한 경우에만 기록하세요. 시스템·AI가 이행을 판단하지 않습니다.</p>
      <textarea className="input" rows={3} placeholder="검토 의견(선택)" value={note} onChange={(e) => setNote(e.target.value)} />
    </Modal>}
  </div>;
}

// 법령 변경 상세: 이행 항목 초안(미리보기 → 확인)
export function LawToObligation({ rec }) {
  const store = useStore(); const [pv, setPv] = useState(null);
  const preview = async () => { try { setPv((await api.post(`/api/obligations/from-law-change/${rec.id}`, {})).preview); } catch (e) { store.toast(e.message, 'error'); } };
  const make = async () => { try { const r = await api.post(`/api/obligations/from-law-change/${rec.id}`, { confirm: true }); await store.sync(); setPv(null); store.toast(`이행 항목 ${r.created}건 등록${r.skipped ? `, 이미 있는 ${r.skipped}건 제외` : ''}`); navigate('/obligations'); } catch (e) { store.toast(e.message, 'error'); } };
  if (!store.canEdit) return null;
  return <>
    <button className="btn sm" data-testid="obl-from-law" onClick={preview}>이행 항목 초안 만들기</button>
    {pv && <Modal title="이행 항목 초안(확인 후 등록)" onClose={() => setPv(null)} footer={<><button className="btn" onClick={() => setPv(null)}>취소</button><button className="btn primary" onClick={make}>{pv.length}건 등록</button></>}>
      <ul>{pv.map((d, i) => <li key={i}>{d.site ? store.get(d.site)?.data?.name || `사업장 ${d.site}` : '사업장 미지정'} — {d.status} · 근거 {d.lawName}{d.article ? ` ${d.article}` : ' (조문 확인 필요)'}</li>)}</ul>
      <p className="small muted">등록된 법령 변경 자료의 값만 복사합니다(AI 호출 없음). 의무 내용·조문은 원문을 확인해 담당자가 고쳐 쓰세요.</p>
    </Modal>}
  </>;
}
