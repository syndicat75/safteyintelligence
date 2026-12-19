// 2-C — 법령 변경사항 "당사 적용 검토"(8단계 절차·사내 영향표) / 재해사례 "유사사고·활용" 패널
// 조회는 서버 메모리 계산만 사용(AI 호출 없음). 담당자 판단은 AI 결과와 분리해 저장된다.
import React, { useEffect, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { ENTITIES, OPT, titleOf, fmtDate, fmtDateTime, kstToday } from '../util.js';
import { Badge, Link, Empty } from './ui.jsx';

const DOC_CLS = { '변경 필요': 'red', '일부 변경 검토': 'orange', '영향 없음': 'gray', '추가 확인 필요': 'blue', '관련 문서 미등록': 'outline' };
const recLink = (r) => <Link to={`/${ENTITIES[r.type].path}/${r.id}`}>{r.code}</Link>;

// ---------- 파생 자료(활용 버튼) ----------
const DERIVE_LABEL = {
  ra: '위험성평가 검토 등록', inspect: '특별점검 등록', task: '후속조치 등록', checklist: '체크리스트 초안 생성',
  tbm: 'TBM 자료 초안 생성', edu: '교육자료 제작 주제 등록', important: '중요 정보 등록', monthly: '월간보고서 반영',
};
export function DeriveButtons({ rec, kinds, derived, onDone }) {
  const store = useStore();
  const [busy, setBusy] = useState('');
  async function run(kind) {
    setBusy(kind);
    try {
      const r = await api.post(`/api/records/${rec.id}/derive`, { kind });
      await store.sync();
      store.toast(r.duplicate ? `이미 등록되어 있습니다 — 중복 생성하지 않았습니다(${r.record.code || ''}${r.month ? ` ${r.month}` : ''}).` : kind === 'monthly' ? `${r.month} 월간보고서 반영 대상으로 표시했습니다.` : kind === 'important' ? '중요 정보로 표시했습니다.' : `${r.label} 등록: ${r.record.code} (원본과 연결됨)`);
      onDone?.();
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy('');
  }
  const months = rec.data.reportMonths || [];
  const important = ['긴급', '중요'].includes(rec.data.priority);
  return (
    <table className="tbl compact"><tbody>{kinds.map((k) => {
      const made = derived?.[k] || [];
      const done = k === 'monthly' ? months.includes(kstToday().slice(0, 7)) : k === 'important' ? important : made.length > 0;
      return <tr key={k}><td className="nowrap"><b>{DERIVE_LABEL[k]}</b></td>
        <td className="small">{k === 'monthly' ? (months.length ? `반영 월: ${months.join(', ')}` : '미반영') : k === 'important' ? (important ? `중요도: ${rec.data.priority}` : '-') : made.length ? made.map((m) => <span key={m.id} className="mr-8"><Link to={`/${ENTITIES[m.type].path}/${m.id}`}>{m.code}</Link> {m.title}</span>) : <span className="muted">미등록</span>}</td>
        <td className="nowrap">{store.canEdit && (done ? <Badge cls="green">등록됨</Badge> : <button className="btn xs" disabled={!!busy} onClick={() => run(k)}>{busy === k ? '처리 중…' : '등록'}</button>)}</td></tr>;
    })}</tbody></table>
  );
}

// ---------- 법령 변경사항: 당사 적용 검토 ----------
export function LawReviewPanel({ rec }) {
  const store = useStore();
  const [data, setData] = useState(null);
  const load = () => api.get(`/api/law-changes/${rec.id}/review`).then(setData).catch((e) => setData({ error: e.message }));
  useEffect(() => { load(); }, [rec.id, rec.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <div className="muted">불러오는 중…</div>;
  if (data.error) return <Empty>{data.error}</Empty>;
  const d = rec.data;
  const law = store.get(d.lawId);
  const linked = store.linked(rec.id);
  const byType = (t) => linked.filter((r) => r.type === t);
  const regdocIds = new Set(data.rows.flatMap((r) => r.docs.map((x) => x.id)));
  const dates = d.articleEffective || (Array.isArray(d.effectiveDates) && d.effectiveDates.length > 1 ? `공식 API 조문별 시행일: ${d.effectiveDates.join(', ')} (부칙에서 조문 확인)` : '');
  const sites = store.list('site');
  const kv = [
    ['법령명', law ? <Link to={`/laws/${law.id}`}>{law.data.name}</Link> : <span className="muted">미연결</span>],
    ['법령 구분', law?.data.kind || <span className="muted">미등록</span>],
    ['공포번호 · 공포일', `${d.promulgationNo || '-'} · ${d.promulgatedAt ? fmtDate(d.promulgatedAt) : '-'}`],
    ['시행일', d.effectiveAt ? fmtDate(d.effectiveAt) : <span className="muted">확인 필요</span>],
    ['조문별 시행일', dates || <span className="muted">미입력(조문별 차이 없거나 확인 필요)</span>],
    ['진행 단계', d.lawStatus ? <Badge cls={data.preNotice ? 'orange' : 'gray'}>{d.lawStatus}</Badge> : '-'],
    ['적용 대상 사업장', (d.targetSites || []).length ? d.targetSites.map((id) => sites.find((s) => s.id === id)).filter(Boolean).map((s) => <span key={s.id} className="badge outline mr-8">{s.data.name}</span>) : <span className="muted">미선정</span>],
    ['관련 사내 규정', regdocIds.size ? `${regdocIds.size}건(아래 사내 영향표)` : <span className="muted">관련 문서 미등록</span>],
    ['관련 위험성평가', byType('ra').length ? byType('ra').map((r) => <span key={r.id} className="mr-8">{recLink(r)}</span>) : <span className="muted">연결 없음</span>],
    ['관련 점검표', byType('checklist').length ? byType('checklist').map((r) => <span key={r.id} className="mr-8">{recLink(r)}</span>) : <span className="muted">연결 없음</span>],
    ['관련 교육자료', byType('content').length ? byType('content').map((r) => <span key={r.id} className="mr-8">{recLink(r)}</span>) : <span className="muted">연결 없음</span>],
    ['담당자 검토 의견', d.reviewOpinion || <span className="muted">미입력</span>],
    ['최종 적용 결정', d.finalDecision ? <Badge cls={d.finalDecision === '미적용' ? 'gray' : 'blue'}>{d.finalDecision}</Badge> : <span className="muted">미결정</span>],
  ];
  return (
    <div>
      {data.preNotice && <div className="notice warn mb-16"><b>{d.lawStatus} 단계</b> — 예고된 내용은 확정된 법적 의무가 아닙니다. 공포·시행 시 내용이 바뀔 수 있으므로 적용 결정은 잠정 결정으로 기록됩니다.</div>}
      {data.recheck && <div className="notice danger mb-16"><b>재검토 필요</b> — 검토를 기록한 뒤 원문(조문·시행일 등)이 바뀌었습니다. 기존 검토 결과는 그대로 보존되어 있습니다.</div>}
      {d.compareState && d.compareState !== '비교 완료' && <div className="notice info mb-16">개정 전후 조문 비교: <b>{d.compareState}</b>{d.compareNote ? ` — ${d.compareNote}` : ''}</div>}
      <h3 className="mb-8">적용 검토 요약</h3>
      <div className="kv mb-16">{kv.map(([k, v]) => <React.Fragment key={k}><div className="k">{k}</div><div>{v}</div></React.Fragment>)}</div>
      <Workflow rec={rec} data={data} onSaved={load} />
      <DocImpact rec={rec} rows={data.rows} onSaved={load} />
      <h3 className="mt-16 mb-8">권장 후속조치 등록 <span className="small muted">(원본과 연결 · 같은 종류는 중복 생성하지 않음)</span></h3>
      <DeriveButtons rec={rec} kinds={['task', 'ra', 'checklist', 'edu', 'important', 'monthly']} derived={data.derived} onDone={load} />
    </div>
  );
}

function Workflow({ rec, data, onSaved }) {
  const store = useStore();
  const steps = data.steps;
  const cur = data.stepIdx;
  const next = steps[cur + 1] || null;
  const [step, setStep] = useState('');
  const [note, setNote] = useState('');
  const [basis, setBasis] = useState('');
  const [decision, setDecision] = useState('');
  const [siteIds, setSiteIds] = useState(rec.data.targetSites || []);
  const [fileIds, setFileIds] = useState([]);
  const sel = step || next || '';
  const files = store.filesOf(rec.id);
  const sites = store.list('site').filter((s) => !s.demo || rec.demo);
  const log = [...(data.workflow?.log || [])].reverse();
  async function save() {
    try {
      await api.post(`/api/law-changes/${rec.id}/workflow`, { step: sel, note, basis, decision, siteIds, fileIds });
      await store.sync([rec.id]); setNote(''); setBasis(''); setStep(''); setFileIds([]);
      store.toast(`'${sel}' 단계를 기록했습니다.`); onSaved();
    } catch (e) { store.toast(e.message, 'error'); }
  }
  const choices = steps.filter((s, i) => i <= cur + 1 || (cur === -1 && i === 1));
  return (
    <div className="mb-16">
      <h3 className="mb-8">검토·확정 절차</h3>
      <div className="row mb-8" style={{ gap: 4, flexWrap: 'wrap' }}>{steps.map((s, i) => <span key={s} className={`badge ${i <= cur ? 'green' : i === cur + 1 ? 'blue' : 'outline'}`}>{i + 1}. {s}</span>)}</div>
      {store.canEdit && <div className="card card-b mb-8">
        <div className="grid g3" style={{ gap: 8 }}>
          <label className="small"><b>기록할 단계</b><select className="input sm" value={sel} onChange={(e) => setStep(e.target.value)}>{choices.map((s) => <option key={s}>{s}</option>)}</select></label>
          {sel === '적용 여부 결정' && <label className="small"><b>적용 여부</b><select className="input sm" value={decision} onChange={(e) => setDecision(e.target.value)}><option value="">선택</option>{OPT.finalDecision.map((o) => <option key={o}>{o}</option>)}</select></label>}
          <label className="small"><b>관련 근거</b><input className="input sm" value={basis} onChange={(e) => setBasis(e.target.value)} placeholder="조문·공문·회의록 등" /></label>
        </div>
        {sel === '대상 사업장 선정' && <div className="mt-8 small"><b>대상 사업장</b>{sites.length ? <div className="multi">{sites.map((s) => { const on = siteIds.includes(s.id); return <span key={s.id} role="checkbox" aria-checked={on} tabIndex={0} className={`opt ${on ? 'on' : ''}`} onClick={() => setSiteIds(on ? siteIds.filter((x) => x !== s.id) : [...siteIds, s.id])}>{s.data.name}{s.data.industry ? ` (${s.data.industry})` : ''}</span>; })}</div> : <div className="muted">등록된 사업장이 없습니다 — 기준정보 &gt; 사업장 관리에서 먼저 등록하세요.</div>}</div>}
        <textarea className="input mt-8" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="검토 의견(AI 분석과 다른 판단도 기록 가능)" />
        {files.length > 0 && <div className="mt-8 small"><b>첨부</b> {files.map((f) => <label key={f.id} className="mr-8"><input type="checkbox" checked={fileIds.includes(f.id)} onChange={(e) => setFileIds(e.target.checked ? [...fileIds, f.id] : fileIds.filter((x) => x !== f.id))} /> {f.original_name}</label>)}</div>}
        <div className="row mt-8"><div className="grow small muted">처리자·처리일·변경 전후 단계가 자동 기록됩니다. 앞 단계로 되돌리는 것도 이력으로 남습니다.</div><button className="btn sm primary" disabled={!sel} onClick={save}>단계 기록</button></div>
      </div>}
      {log.length ? <table className="tbl compact"><thead><tr><th>처리일</th><th>처리자</th><th>변경 전 → 후</th><th>의견·결정</th><th>근거·첨부</th></tr></thead><tbody>{log.map((l, i) => {
        const fs = (l.fileIds || []).map((id) => files.find((f) => f.id === id)).filter(Boolean);
        return <tr key={i}><td className="nowrap small">{fmtDateTime(l.at)}</td><td className="nowrap">{store.userName(l.by)}</td><td className="small">{l.from || '시작'} → <b>{l.to}</b></td>
          <td className="small">{l.decision && <div><Badge cls="blue">{l.decision}</Badge>{l.preliminary && <Badge cls="orange">예고 단계 잠정 결정</Badge>}{l.beforeDecision ? <span className="muted"> (이전: {l.beforeDecision})</span> : null}</div>}{l.sites?.length ? <div>대상 사업장 {l.sites.length}곳</div> : null}{l.note}</td>
          <td className="small">{l.basis}{fs.map((f) => <div key={f.id}>📎 {f.original_name}</div>)}</td></tr>;
      })}</tbody></table> : <Empty>아직 기록된 검토 단계가 없습니다. AI 분석이 없어도 '본사 담당자 검토'부터 기록할 수 있습니다.</Empty>}
    </div>
  );
}

function DocImpact({ rec, rows, onSaved }) {
  const store = useStore();
  const [edit, setEdit] = useState(null);
  async function save(kind, state, note) {
    try { await api.put(`/api/law-changes/${rec.id}/doc-impact`, { kind, state, note }); await store.sync([rec.id]); setEdit(null); store.toast('사내 영향 판단을 저장했습니다(변경이력 기록).'); onSaved(); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div className="mb-16">
      <h3 className="mb-8">사내 영향 분석표</h3>
      <div className="small muted mb-8">규칙 추정은 원문 표현과 등록된 사내 문서 종류·관련 조문만 비교한 결과입니다. 사내 문서 내용을 읽지 않았으므로 위반·미흡 여부를 판단하지 않습니다. 담당자 판단은 따로 저장되며 재분석으로 바뀌지 않습니다.</div>
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>항목</th><th>규칙 추정</th><th>관련 사내 문서</th><th>담당자 판단</th><th /></tr></thead><tbody>{rows.map((r) => (
        <tr key={r.kind}><td className="nowrap"><b>{r.kind}</b></td>
          <td className="small"><Badge cls={DOC_CLS[r.suggested]}>{r.suggested}</Badge> <span className="muted">{r.reason}</span></td>
          <td className="small">{r.docs.length ? r.docs.map((x) => <div key={x.id}><Link to={`/regdocs/${x.id}`}>{x.docNo || x.code}</Link> {x.title}{x.articleHit ? <Badge cls="orange">조문 일치</Badge> : null}</div>) : <span className="muted">미등록</span>}</td>
          <td className="small">{edit?.kind === r.kind ? <div><select className="input sm" value={edit.state} onChange={(e) => setEdit({ ...edit, state: e.target.value })}><option value="">(판단 취소)</option>{OPT.docImpact.map((o) => <option key={o}>{o}</option>)}</select><input className="input sm mt-8" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} placeholder="판단 근거" /></div>
            : r.decided ? <div><Badge cls={DOC_CLS[r.decided.state]}>{r.decided.state}</Badge> <span className="muted">{store.userName(r.decided.by)} {fmtDate(r.decided.at)}</span>{r.decided.note ? <div>{r.decided.note}</div> : null}</div> : <span className="muted">미판단</span>}</td>
          <td className="nowrap">{store.canEdit && (edit?.kind === r.kind ? <><button className="btn xs primary" onClick={() => save(r.kind, edit.state, edit.note)}>저장</button> <button className="btn xs ghost" onClick={() => setEdit(null)}>취소</button></> : <button className="btn xs" onClick={() => setEdit({ kind: r.kind, state: r.decided?.state || r.suggested, note: r.decided?.note || '' })}>판단</button>)}</td></tr>
      ))}</tbody></table></div>
    </div>
  );
}

// ---------- 재해사례: 유사사고·활용 ----------
export function IncidentUsePanel({ rec, onImpactTab }) {
  const store = useStore();
  const [data, setData] = useState(null);
  const load = () => api.get(`/api/records/${rec.id}/derived`).then(setData).catch((e) => setData({ error: e.message }));
  useEffect(() => { load(); }, [rec.id, rec.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <div className="muted">불러오는 중…</div>;
  if (data.error) return <Empty>{data.error}</Empty>;
  // 동일 사고 연결(선행·후속 자료)
  const chain = [];
  let p = store.get(rec.data.parentIncident); const seen = new Set([rec.id]);
  while (p && !seen.has(p.id)) { chain.unshift(p); seen.add(p.id); p = store.get(p.data.parentIncident); }
  const root = chain[0] || rec;
  const followups = store.list('incident').filter((r) => r.id !== rec.id && !seen.has(r.id) && (r.data.parentIncident === rec.id || r.data.parentIncident === root.id));
  const thread = [...chain, rec, ...followups];
  const sec = (title, list) => list.length ? <div className="mb-8"><b className="small">{title}</b><ul className="small" style={{ margin: '4px 0 0 18px' }}>{list.map((x) => <li key={x}>{x}</li>)}</ul></div> : null;
  const uniq = (k) => [...new Set(data.similar.flatMap((c) => c[k]))];
  return (
    <div>
      <h3 className="mb-8">동일 사고 자료 연결</h3>
      {thread.length > 1 ? <table className="tbl compact mb-16"><thead><tr><th>자료</th><th>사고 발생일</th><th>자료 게시일</th><th>원인 확정</th></tr></thead><tbody>{thread.map((r) => <tr key={r.id} className={r.id === rec.id ? 'sel' : ''}><td>{r.id === rec.id ? <b>{r.code} (현재)</b> : recLink(r)} {titleOf(r)}</td><td>{r.data.occurredAt ? fmtDate(r.data.occurredAt) : '-'}</td><td>{r.data.disclosedAt ? fmtDate(r.data.disclosedAt) : '-'}</td><td>{r.data.causeStatus || '-'}</td></tr>)}</tbody></table>
        : <div className="small muted mb-16">연결된 선행·후속 자료가 없습니다. 같은 사고의 후속 보도자료라면 수정 화면의 '동일 사고 선행 자료'에서 이전 자료를 연결하세요.</div>}
      <h3 className="mb-8">당사 유사사고 검토 후보</h3>
      <div className="notice info mb-8">원문에 나온 표현(설비·공정·재해 유형)으로 고른 <b>확인 후보</b>입니다. 당사의 실제 상태나 미흡사항을 뜻하지 않으며, 현장 확인 후 담당자가 판단합니다.</div>
      <div className="row mb-8"><button className="btn sm" onClick={onImpactTab}>유사 사업장 확인 (당사 영향 분석)</button></div>
      {data.similar.length ? <div className="grid g3 mb-16" style={{ gap: 12 }}>
        <div className="card card-b"><div className="mb-8">{data.similar.map((c) => <span key={c.key} className="badge outline mr-8">{c.label}</span>)}</div>{sec('현장 확인 필요사항·즉시 점검 권장', uniq('site'))}</div>
        <div className="card card-b">{sec('기술적 예방대책 후보', uniq('tech'))}{sec('관리적 예방대책 후보', uniq('admin'))}</div>
        <div className="card card-b">{sec('교육적 예방대책·TBM 활용', uniq('edu'))}{sec('위험성평가 검토 후보', uniq('ra'))}</div>
      </div> : <Empty>원문에서 규칙에 해당하는 설비·작업 표현을 찾지 못했습니다. 사고명·개요·관련 설비를 보완하면 후보가 표시됩니다.</Empty>}
      <h3 className="mb-8">사고사례 활용 <span className="small muted">(모두 원본과 연결 · 같은 종류는 중복 생성하지 않음 · 초안은 확정 자료가 아님)</span></h3>
      <DeriveButtons rec={rec} kinds={data.kinds} derived={data.derived} onDone={load} />
    </div>
  );
}
