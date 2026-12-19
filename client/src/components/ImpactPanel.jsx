// 당사 영향 분석 패널 — 규칙 기반 비교 결과(항상) + AI 초안(분석된 경우에만) + 담당자 검토
// 화면을 열어도 AI를 호출하지 않는다(저장된 결과만 표시). 분석이 없으면 '미분석/분석 대기/실패'로만 표시한다.
import React, { useEffect, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { OPT, fmtDateTime } from '../util.js';
import { Badge, Link, Empty } from './ui.jsx';

const REL_CLS = { '매우 높음': 'red', 높음: 'orange', 보통: 'blue', 낮음: 'gray', '관련 없음': 'gray', '판단 불가': 'outline' };
const APP_CLS = { '적용 가능성 높음': 'red', '일부 적용 가능': 'orange', '확인 필요': 'blue', '적용 가능성 낮음': 'gray', '해당 없음': 'gray' };
const HOLD_CLS = { 보유: 'green', 수행: 'green', '미보유(확인됨)': 'gray', '보유 여부 확인 필요': 'orange', '수행 여부 확인 필요': 'orange' };

function AiTag() { return <span className="badge indigo" title="AI가 작성한 검토 전 초안입니다. 확정 정보가 아닙니다.">AI 초안</span>; }

export default function ImpactPanel({ rec }) {
  const store = useStore();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [showPrev, setShowPrev] = useState(false);
  const imp = store.list('impact').find((r) => r.data.targetId === rec.id) || data?.impact || null;
  const load = () => api.get(`/api/impact/${rec.id}`).then((d) => { setData(d); setNote(d.impact?.data.reviewNote || ''); }).catch((e) => setData({ error: e.message }));
  useEffect(() => { load(); }, [rec.id, rec.updatedAt, imp?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <div className="muted">불러오는 중…</div>;
  if (data.error) return <Empty>{data.error}</Empty>;
  const { rule } = data;
  const ai = imp?.data.ai || null;
  const status = imp?.data.status || '미분석';
  const review = imp?.data.review || {};
  async function analyze(force) {
    setBusy(true);
    try { const r = await api.post(`/api/impact/${rec.id}/analyze`, { force }); store.patchRecord(r.impact); store.toast(r.reused ? '기존 분석 결과를 재사용했습니다(AI 호출 없음).' : r.impact.data.status === '완료' ? 'AI 영향 분석을 완료했습니다. 담당자 검토가 필요합니다.' : `분석하지 않음: ${r.impact.data.skipReason || r.impact.data.status}`); await load(); } catch (e) { store.toast(e.message, 'error'); await store.sync(); await load(); } finally { setBusy(false); }
  }
  async function saveReview(body) {
    try { const r = await api.post(`/api/impact/${rec.id}/review`, body); store.patchRecord(r.impact); store.toast('담당자 검토를 저장했습니다(변경이력 기록).'); await load(); } catch (e) { store.toast(e.message, 'error'); }
  }
  const sites = store.list('site');
  const siteRows = rule.groups.flatMap((g) => g.siteIds.map((id) => ({ g, site: sites.find((s) => s.id === id) }))).filter((x) => x.site);
  const aiGroup = (key) => (ai?.groups || []).find((x) => x.group === key);

  return (
    <div>
      <div className="row between mb-8" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <b>AI 분석</b><Badge cls={status === '완료' ? 'green' : status === '실패' ? 'red' : status === '재분석 필요' ? 'orange' : 'gray'}>{status}</Badge>
          <b>담당자 검토</b><Badge cls={imp?.data.reviewStatus === '검토 완료' ? 'green' : imp?.data.reviewStatus === '재검토 필요' ? 'red' : 'gray'}>{imp?.data.reviewStatus || '검토 대기'}</Badge>
          {imp?.data.analyzedAt && <span className="small muted">분석 {fmtDateTime(imp.data.analyzedAt)} · {imp.data.model}{ai?.reusedFrom ? ' · 동일 원문 결과 재사용' : ''}</span>}
        </div>
        {store.canEdit && !rec.demo && data.aiEnabled && (
          <div className="row" style={{ gap: 6 }}>
            {status !== '완료' && <button className="btn sm primary" disabled={busy} onClick={() => analyze(false)}>{busy ? 'AI 분석 중…(최대 2분)' : 'AI 영향 분석 요청'}</button>}
            {status === '완료' && <button className="btn sm" disabled={busy} onClick={() => analyze(true)} title="원문·기준정보가 같아도 다시 분석합니다(무료 사용량 1회 사용).">{busy ? '분석 중…' : '다시 분석'}</button>}
          </div>
        )}
      </div>
      {!data.aiEnabled && <div className="notice warn mb-8">AI 미연동(GEMINI_API_KEY 없음) — 규칙 기반 비교 결과만 표시합니다.</div>}
      {data.stale && <div className="notice warn mb-8">분석 이후 {[data.stale.srcChanged && '원문', data.stale.baseChanged && '당사 기준정보'].filter(Boolean).join('·')}이(가) 바뀌었습니다. 아래 AI 결과는 이전 기준입니다. 이전 검토 기록은 유지됩니다.</div>}
      {imp?.data.aiError && status !== '완료' && <div className="notice warn mb-8">최근 분석 실패: {imp.data.aiError}</div>}
      {status === '미분석' && imp?.data.skipReason && <div className="small muted mb-8">AI 분석 대상 아님: {imp.data.skipReason}</div>}
      {rule.gaps.length > 0 && <div className="notice info mb-8"><div><b>기준정보 부족</b> — {rule.gaps.join(' · ')}. <Link to="/base">기준정보 현황</Link>에서 보완하면 판단이 정확해집니다. 미등록 정보는 '확인 필요'로 표시하며 '해당 없음'으로 보지 않습니다.</div></div>}

      <div className="kv mb-16">
        <div className="k">규칙 기반 관련성</div><div><Badge cls={REL_CLS[rule.relevance]}>{rule.relevance}</Badge> <span className="small muted">(등록된 공정·설비·위험요인 이름과 원문 비교 — AI 미사용)</span></div>
        <div className="k">AI 판단 <AiTag /></div>
        <div>{ai ? <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>관련성 <Badge cls={REL_CLS[ai.relevance]}>{ai.relevance}</Badge> 영향도 <Badge v={ai.impactLevel} /> 긴급도 <Badge cls={ai.urgency === '즉시 확인' ? 'red' : ai.urgency.includes('7일') ? 'orange' : 'blue'}>{ai.urgency}</Badge> 적용 가능성 <Badge cls={APP_CLS[ai.applicability]}>{ai.applicability}</Badge></span> : <span className="muted">{status === '분석 대기' ? '분석 대기 중' : status === '실패' ? '분석 실패' : '미분석'}</span>}</div>
        <div className="k">담당자 판단</div><div>{review.decision ? <><Badge cls={APP_CLS[review.decision]}>{review.decision}</Badge> <span className="small muted">{store.userName(review.by)} {fmtDateTime(review.at)}{ai && review.decision !== ai.applicability ? ' · AI 판단과 다름(담당자 판단 우선)' : ''}</span></> : <span className="muted">미결정</span>}</div>
        <div className="k">일치한 기준정보</div><div>{['equipment', 'process', 'hazard'].flatMap((k) => rule.matched[k]).map((h) => <span key={h.type + h.name} className="badge outline" title={`원문 일치: ${h.hits.join(', ')}`}>{h.name}</span>)}{!['equipment', 'process', 'hazard'].some((k) => rule.matched[k].length) && <span className="muted small">없음</span>}</div>
      </div>

      {ai && <div className="card card-b mb-16" style={{ borderLeft: '3px solid var(--indigo, #5b5bd6)' }}><div className="row" style={{ gap: 6 }}><AiTag /><b>당사 관점 요약</b></div><p className="mt-8" style={{ whiteSpace: 'pre-wrap' }}>{ai.summary}</p>{ai.reason && <p className="small muted" style={{ whiteSpace: 'pre-wrap' }}>근거: {ai.reason}</p>}</div>}

      <h3>업종별 비교</h3>
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>업종</th><th>등록 사업장</th><th>일치 설비·공정·위험요인</th><th>규칙 관련성</th><th>확인할 점 {ai && <AiTag />}</th></tr></thead><tbody>
        {rule.industryRows.map((r) => { const a = ai?.industries?.[r.industry]; const dupHide = ai?.sameIndustryText && r.industry !== '레미콘' && r.industry !== '공통'; return (
          <tr key={r.industry}><td><b>{r.industry}</b>{r.mentioned && <div className="small muted">원문에 업종 언급</div>}</td><td>{r.industry === '공통' ? `전체 ${r.siteCount}곳` : r.siteCount ? `${r.siteCount}곳` : <span className="muted">등록 사업장 없음</span>}</td>
            <td>{[...r.equipment, ...r.process, ...r.hazard].map((n) => <span key={n} className="badge outline">{n}</span>)}{![...r.equipment, ...r.process, ...r.hazard].length && <span className="muted small">일치 없음</span>}</td>
            <td><Badge cls={REL_CLS[r.relevance]}>{r.relevance}</Badge></td>
            <td className="small">{!ai ? <span className="muted">AI 미분석</span> : dupHide ? <span className="muted">레미콘과 동일(반복 표시 생략)</span> : <>{a?.points || <span className="muted">의견 없음</span>}{(a?.actions || []).length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>{a.actions.map((x) => <li key={x}>{x}</li>)}</ul>}</>}</td></tr>); })}
      </tbody></table></div>

      <h3 className="mt-16">사업장별 적용 검토</h3>
      {!siteRows.length ? <Empty>등록된 운영 사업장이 없습니다(기준정보 미등록). <Link to="/sites">사업장 관리</Link></Empty> : (
        <div className="table-wrap"><table className="tbl compact"><thead><tr><th>그룹</th><th>사업장</th><th>업종</th><th>관련 설비 보유</th><th>관련 공정</th><th>규칙 판단</th><th>AI 의견</th><th>담당자 판단</th></tr></thead><tbody>
          {siteRows.map(({ g, site }) => { const ag = aiGroup(g.key); const sd = review.sites?.[site.id]; return (
            <tr key={site.id}><td className="small muted">{g.key}</td><td><Link to={`/sites/${site.id}`}>{site.data.name}</Link></td><td>{site.data.industry || <span className="muted">미등록</span>}</td>
              <td>{g.equipment.map((x) => <span key={x.name} className={`badge ${HOLD_CLS[x.state]}`}>{x.name} · {x.state}</span>)}{!g.equipment.length && <span className="muted small">-</span>}</td>
              <td>{g.process.map((x) => <span key={x.name} className={`badge ${HOLD_CLS[x.state]}`}>{x.name} · {x.state}</span>)}{!g.process.length && <span className="muted small">-</span>}</td>
              <td><Badge cls={APP_CLS[g.applicability]}>{g.applicability}</Badge></td>
              <td className="small">{ag ? <><Badge cls={APP_CLS[ag.applicability]}>{ag.applicability}</Badge> {ag.reason}</> : <span className="muted">{ai ? '-' : 'AI 미분석'}</span>}</td>
              <td>{store.canEdit ? <select className="input sm" value={sd?.applicability || ''} onChange={(e) => e.target.value && saveReview({ siteDecisions: { [site.id]: { applicability: e.target.value } } })}><option value="">미결정</option>{OPT.impactApplicability.map((o) => <option key={o}>{o}</option>)}</select> : sd?.applicability || '-'}</td></tr>); })}
        </tbody></table><div className="small muted mt-8">같은 업종·같은 설비 보유 상태의 사업장은 한 그룹으로 묶어 AI를 한 번만 사용합니다. '보유 여부 확인 필요'는 미보유가 아닙니다.</div></div>
      )}

      <div className="grid g2 mt-16">
        <div><h3>관련 법정관리 항목(후보)</h3>{rule.legalItems.length ? rule.legalItems.map((x) => <span key={x} className="badge outline">{x}</span>) : <span className="muted small">원문에서 찾은 항목 없음</span>}</div>
        <div><h3>사내 문서 영향(후보)</h3>{rule.docRows.length ? <table className="tbl compact"><tbody>{rule.docRows.map((d) => <tr key={d.kind}><td>{d.kind}</td><td><Badge cls={d.status === '관련 문서 미등록' ? 'gray' : 'orange'}>{d.status}</Badge></td><td className="small">{d.docs.map((x) => <div key={x.id}><Link to={`/regdocs/${x.id}`}>{x.title}</Link> <span className="muted">{x.reason}</span></div>)}</td></tr>)}</tbody></table> : <span className="muted small">관련 문서 종류 없음</span>}<div className="small muted mt-8">문서 내용을 읽지 않았으므로 '검토 필요' 후보로만 표시합니다(위반 판단 아님).</div></div>
      </div>

      {ai && (
        <div className="grid g2 mt-16">
          {[['checks', '현장 확인 사항'], ['raPoints', '위험성평가 검토 사항'], ['inspection', '점검 항목 후보'], ['eduTopics', '교육 주제 후보'], ['docs', '검토할 사내 문서'], ['unknowns', '추가 확인 필요 정보']].map(([k, l]) => (ai[k] || []).length > 0 && (
            <div key={k}><h3>{l} <AiTag /></h3><ul style={{ margin: 0, paddingLeft: 18 }}>{ai[k].map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          ))}
          {(ai.evidence || []).length > 0 && <div className="span2"><h3>원문 근거</h3>{ai.evidence.map((e, i) => <div key={i} className="small">“{e.quote}” — {e.about} {e.verified ? <Badge cls="green">원문 일치</Badge> : <Badge cls="orange">원문 일치 미확인</Badge>}</div>)}</div>}
        </div>
      )}

      <div className="card card-b mt-16">
        <b>담당자 검토</b> <span className="small muted">AI 결과와 다르게 판단할 수 있으며, 재분석해도 담당자 판단은 바뀌지 않습니다.</span>
        {store.canEdit ? (
          <div className="mt-8">
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <label className="row small" style={{ gap: 4 }}>검토상태<select className="input sm" value={imp?.data.reviewStatus || '검토 대기'} onChange={(e) => saveReview({ reviewStatus: e.target.value })}>{OPT.impactReview.map((o) => <option key={o}>{o}</option>)}</select></label>
              <label className="row small" style={{ gap: 4 }}>당사 적용 판단<select className="input sm" value={review.decision || ''} onChange={(e) => e.target.value && saveReview({ decision: e.target.value })}><option value="">미결정</option>{OPT.impactApplicability.map((o) => <option key={o}>{o}</option>)}</select></label>
            </div>
            <textarea className="input mt-8" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="검토 의견(근거·확인 내용)" />
            <button className="btn sm mt-8" onClick={() => saveReview({ reviewNote: note })}>의견 저장</button>
          </div>
        ) : <div className="small mt-8">{imp?.data.reviewNote || '검토 의견 없음'}</div>}
        {imp?.data.prevAi && <div className="mt-8"><button className="btn xs ghost" onClick={() => setShowPrev((x) => !x)}>이전 AI 분석 {showPrev ? '숨기기' : '보기'}</button>{showPrev && <div className="small muted mt-8" style={{ whiteSpace: 'pre-wrap' }}>{fmtDateTime(imp.data.prevAi.at)} · {imp.data.prevAi.relevance}/{imp.data.prevAi.applicability}{'\n'}{imp.data.prevAi.summary}</div>}</div>}
      </div>
    </div>
  );
}
