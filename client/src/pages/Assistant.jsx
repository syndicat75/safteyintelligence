// 3-7 안전보건 AI 업무비서: 등록 자료 검색(키워드·메타데이터·권한 범위) → 7단 답변(규칙) → 선택 시 AI 초안(발췌만 전송)
import React, { useEffect, useMemo, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api } from '../api.js';
import { fmtDateTime } from '../util.js';
import { PageHead, Badge, Link, Modal } from '../components/ui.jsx';
import { SOURCE, ANSWER_PARTS, LEGAL_KEYS, ORIGIN_LABEL } from '@shared/assistant.js';
import { OPT, ENTITIES, titleOf } from '@shared/schema.js';
import { ANSWER_CLASS } from '@shared/citeCheck.js';
import { EVIDENCE, EV, LAW_INFO_KEYS } from '@shared/evidence.js';
import { DOMAINS, DOMAIN } from '@shared/assistantDomains.js';
import { MemoryPanel, UsedMemory, ContinuityCard } from '../components/MemoryPanel.jsx';

const CRUMB = '15. 안전보건 AI 업무비서';
const RECENT_KEY = 'si:assistantRecent';
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; } };

function Nav() {
  const { path } = useRoute();
  return <div className="row mb-16" style={{ gap: 6, flexWrap: 'wrap' }}>{[['/assistant', '질문하기'], ['/assistant/favorites', '즐겨찾기']].map(([to, l]) => <button key={to} className={`btn xs ${path === to ? 'primary' : ''}`} onClick={() => navigate(to)}>{l}</button>)}</div>;
}

// 5.5-D 근거 상태(규칙 — 신뢰도 점수 아님): 문장마다 어디서 온 내용인지 표시
const EvBadges = ({ ev }) => (Array.isArray(ev) && ev.length ? <span className="ml-4">{ev.map((k) => <span key={k} className={`badge ${EV[k]?.cls || ''}`} style={{ marginLeft: 2 }} title={EV[k]?.help} data-ev={k}>{EV[k]?.label || k}</span>)}</span> : null);
function EvidenceStrip({ counts }) {
  if (!counts) return null;
  return <div className="card mb-12" data-testid="as-evidence"><div className="card-title">근거 상태 <span className="small muted">— 답변 문장 수(신뢰도 점수가 아닙니다)</span></div>
    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{EVIDENCE.map((e) => <span key={e.key} className="row" style={{ gap: 4 }} title={e.help}><span className={`badge ${e.cls}`}>{e.label}</span><b className="small">{counts[e.key] || 0}</b></span>)}</div>
    <details className="mt-8"><summary className="small">근거 상태 설명</summary><ul className="as-list small">{EVIDENCE.map((e) => <li key={e.key}><b>{e.label}</b>: {e.help}</li>)}</ul></details>
  </div>;
}

const Refs = ({ refs, onRef }) => (refs?.length ? <span className="ml-4">{refs.map((r) => <button key={r} type="button" className="badge outline" style={{ cursor: 'pointer', marginLeft: 2 }} onClick={() => onRef(r)} title="근거 자료로 이동">{r}</button>)}</span> : null);

function Part({ k, label, ans, ai, onRef }) {
  const rule = ans[k] || []; const aiArr = ai?.[k] || [];
  return <div className="card mb-12" id={`as-${k}`}>
    <div className="card-title">{label}</div>
    {k === 'laws' ? <LawPart laws={ans.laws} ai={ai} onRef={onRef} />
      : k === 'references' ? <RefPart refs={ans.references} />
        : <ul className="as-list">{rule.map((x, i) => <li key={i}>{x.text}<Refs refs={x.refs} onRef={onRef} /><EvBadges ev={x.ev} /></li>)}{!rule.length && <li className="muted">해당 내용 없음</li>}</ul>}
    {k !== 'laws' && k !== 'references' && aiArr.length > 0 && <div className="as-ai"><Badge cls="orange">{ORIGIN_LABEL.ai}</Badge> <span className="small muted">{ANSWER_CLASS[k]}</span><ul className="as-list">{aiArr.map((x, i) => <li key={i}>{x.text}<Refs refs={x.refs} onRef={onRef} /><EvBadges ev={x.ev} /></li>)}</ul></div>}
  </div>;
}

function LawPart({ laws, ai, onRef }) {
  if (!laws.length) return <div className="muted small">검색된 자료 중 법령·고시 자료가 없습니다.</div>;
  return <div>{laws.map((l) => {
    const op = ai?.laws?.find((x) => x.ref === l.ref);
    const inf = l.info || {};
    return <div key={l.ref} className="as-law mb-12" data-testid="as-law">
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}><button type="button" className="badge outline" onClick={() => onRef(l.ref)}>{l.ref}</button> <b>{l.code}</b> <span>{l.title}</span>{l.ev && <EvBadges ev={[l.ev]} />}{l.facts.draft && <Badge cls="orange">검토 전 초안</Badge>}</div>
      <div className="table-wrap mt-4"><table className="tbl compact"><tbody>
        {LAW_INFO_KEYS.map(([k, label]) => <tr key={k}><th style={{ width: 120 }}>{label}</th><td className="small" data-law-field={k}>{k === 'url' ? (inf.url ? <a href={inf.url} target="_blank" rel="noopener noreferrer nofollow">{inf.url.length > 70 ? `${inf.url.slice(0, 70)}…` : inf.url}</a> : <span className="muted">{inf.urlProblem ? `표시 안 함 — ${inf.urlProblem}` : '원문 링크 없음'}</span>) : inf[k]}</td></tr>)}
      </tbody></table></div>
      <details className="mt-4" open><summary className="small">법적 구분(현행·시행 예정·의무·해석·권장·AI 의견)</summary>
        <div className="table-wrap"><table className="tbl compact"><tbody>{LEGAL_KEYS.map(([k, label]) => <tr key={k}><th style={{ width: 120 }}>{label}</th><td className="small">{k === 'aiOpinion' ? (op ? <><Badge cls="orange">AI 초안</Badge> {op.aiOpinion}</> : <span className="muted">{l.facts.aiOpinion}</span>) : l.facts[k] || <span className="muted">-</span>}</td></tr>)}</tbody></table></div>
      </details>
    </div>;
  })}</div>;
}

function RefPart({ refs }) {
  if (!refs.length) return <div className="muted small">근거 자료 없음</div>;
  return <ul className="as-list">{refs.map((r) => <li key={r.ref} id={`ref-${r.ref}`}><b>[{r.ref}]</b> {r.internal ? <Link to={r.internal}>{r.code} {r.title}</Link> : `${r.code} ${r.title}`} <span className="small muted">{r.typeLabel}{r.date ? ` · ${r.date}` : ''} · {r.sourceLabels.join(', ')}</span>{r.ev && <EvBadges ev={[r.ev]} />}
    {r.url && !r.urlProblem && <> · <a href={r.url} target="_blank" rel="noopener noreferrer nofollow">{r.agency ? `공식 원문 열기(${r.agency})` : '원문 링크(공개 자료)'}</a></>}
    {r.urlProblem && <span className="small text-danger"> · 원문 링크 표시 안 함({r.urlProblem})</span>}</li>)}</ul>;
}

function ActionModal({ kind, data, onClose, onDone }) {
  const store = useStore();
  const [f, setF] = useState(data.init);
  const [ok, setOk] = useState(false); const [okAi, setOkAi] = useState(false); const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState(null);
  useEffect(() => { if (kind === 'to-report') api.get('/api/assistant/reports').then((r) => { setReports(r.reports); if (r.reports[0]) setF((x) => ({ ...x, reportId: r.reports[0].id })); }).catch((e) => store.toast(e.message, 'error')); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const T = { 'save-doc': '자료실에 저장', 'task-draft': '후속조치 초안 등록', 'to-report': '보고서 초안에 추가', 'edu-topic': '교육자료 제작 주제 등록' }[kind];
  const submit = async (force = false) => {
    setBusy(true);
    try { const r = await api.post(`/api/assistant/${kind}`, { ...f, question: data.question, refIds: data.refIds, includesAi: data.includesAi, confirm: ok, confirmAi: okAi, ...(force ? { force: true } : {}) }); await store.sync(); onDone(r, kind); } catch (e) {
      // 5.5-G 같은 업무가 처리 중이면 알려 주고, 사용자가 원하면 그래도 등록
      const d = e.status === 409 && e.body?.duplicates?.[0];
      if (d && !force) { setBusy(false); if (await store.confirm(`같은 업무가 이미 처리 중입니다: ${d.code} ${d.title}\n그래도 새로 등록할까요?`, { ok: '그래도 등록' })) return await submit(true); return; }
      store.toast(e.message, 'error');
    } finally { setBusy(false); }
  };
  return <Modal title={T} onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={busy || !ok || (data.includesAi && !okAi) || (kind === 'to-report' && !f.reportId)} onClick={() => submit()}>확인 후 등록</button></>}>
    {(kind === 'task-draft' || kind === 'edu-topic' || kind === 'save-doc') && <label className="field-block"><span className="lbl">{kind === 'task-draft' ? '업무명' : kind === 'edu-topic' ? '주제명' : '자료명'}</span><input className="input" value={f.title || ''} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} /></label>}
    {kind === 'edu-topic' && <label className="field-block"><span className="lbl">콘텐츠 유형</span><select className="input" value={f.contentType} onChange={(e) => setF({ ...f, contentType: e.target.value })}>{['정기 안전보건교육', '특별안전보건교육', 'TBM 자료', '안전보건 포스터', '안전보건 웹툰', '카드뉴스'].map((x) => <option key={x}>{x}</option>)}</select></label>}
    {kind === 'to-report' && <>
      <label className="field-block"><span className="lbl">작성 중인 경영진 보고서</span>{reports && !reports.length ? <div className="muted small">작성 중인 보고서가 없습니다. 먼저 보고서를 만드세요.</div> : <select className="input" value={f.reportId || ''} onChange={(e) => setF({ ...f, reportId: Number(e.target.value) })}>{(reports || []).map((r) => <option key={r.id} value={r.id}>{r.code} {r.title} ({r.status})</option>)}</select>}</label>
      <label className="field-block"><span className="lbl">추가할 항목</span><select className="input" value={f.itemKey} onChange={(e) => setF({ ...f, itemKey: e.target.value })}><option value="issues">주요 안전보건 이슈</option><option value="law_response">법령 대응 현황</option><option value="incidents">재해사례</option><option value="next">다음 기간 계획</option></select></label>
    </>}
    <label className="field-block"><span className="lbl">{kind === 'task-draft' ? '세부 내용' : kind === 'edu-topic' ? '제작 목적' : '내용'}</span><textarea className="input" rows={8} value={f[data.textKey] || ''} onChange={(e) => setF({ ...f, [data.textKey]: e.target.value })} /></label>
    <div className="small muted mb-8">{kind === 'task-draft' ? '초안으로만 등록됩니다. 담당자·사업장 배정과 기한은 담당자가 직접 정합니다(자동 배정·알림 없음).' : kind === 'to-report' ? '보고서 항목의 "참고 메모"에 추가됩니다. 담당자 작성 칸과 집계 숫자는 바뀌지 않습니다.' : '근거 자료와 연결되어 저장됩니다.'}</div>
    <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> 내용을 확인했고 등록합니다.</label>
    {data.includesAi && <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={okAi} onChange={(e) => setOkAi(e.target.checked)} /> AI 초안(검토 전) 문장이 포함된 것을 확인했습니다.</label>}
  </Modal>;
}

// 상세화면 '보고서 반영': 작성 중인 경영진 보고서의 참고 메모로 추가(확인 후 등록, 집계·담당자 작성 칸 불변)
export function ReportNoteModal({ rec, onClose }) {
  const store = useStore();
  const text = `${rec.code} ${titleOf(rec)}${rec.data.effectiveAt ? ` (시행 ${rec.data.effectiveAt})` : ''}${rec.data.occurredAt ? ` (발생 ${rec.data.occurredAt})` : ''}`;
  const data = { init: { itemKey: rec.type === 'incident' ? 'incidents' : 'law_response', text }, textKey: 'text', refIds: [rec.id], question: titleOf(rec), includesAi: false };
  return <ActionModal kind="to-report" data={data} onClose={onClose} onDone={() => { store.toast('보고서 참고 메모에 추가했습니다.'); onClose(); }} />;
}

// 5-R 답변 평가·오류 신고(관리자 검토 목록으로 들어감)
function Feedback({ question, ai, refIds }) {
  const store = useStore(); const [sent, setSent] = useState(''); const [form, setForm] = useState(null);
  const send = async (kind, note = '') => {
    try { await api.post('/api/assistant/feedback', { kind, question, note, withAi: !!ai, model: ai?.model || '', refIds }); setSent(kind); setForm(null); store.toast(kind === '도움됨' || kind === '도움 안 됨' ? '평가를 저장했습니다.' : '관리자 검토 목록에 등록했습니다.'); }
    catch (e) { store.toast(e.message, 'error'); }
  };
  if (sent) return <div className="small muted mt-8" data-testid="as-feedback-done">답변 평가: {sent} — 감사합니다.</div>;
  return <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="as-feedback">
    <span className="small muted">이 답변이</span>
    <button className="btn xs" onClick={() => send('도움됨')}>도움됨</button>
    <button className="btn xs" onClick={() => send('도움 안 됨')}>도움 안 됨</button>
    <button className="btn xs" onClick={() => setForm({ kind: '오류 신고', note: '' })}>오류 신고</button>
    <button className="btn xs" onClick={() => setForm({ kind: '수정 요청', note: '' })}>수정 요청</button>
    {form && <Modal title={form.kind} onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>취소</button><button className="btn primary" disabled={!form.note.trim()} onClick={() => send(form.kind, form.note)}>보내기</button></>}>
      <p className="small muted">무엇이 틀렸는지(법령명·조문·날짜·근거 누락 등)와 올바른 내용을 알고 있다면 적어 주세요. 관리자가 검토합니다. 개인정보는 적지 마세요.</p>
      <textarea className="input" rows={5} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} aria-label="내용" />
    </Modal>}
  </div>;
}

// 5-C 질문 기록(본인, 최근 50건, 서버 저장) — 지우기 가능
function HistoryButton({ onPick, onFollow }) {
  const store = useStore(); const [list, setList] = useState(null);
  const load = () => api.get('/api/assistant/history').then((r) => setList(r.history)).catch((e) => store.toast(e.message, 'error'));
  const clear = async () => { if (!(await store.confirm('내 질문 기록을 모두 지웁니다.'))) return; await api.del('/api/assistant/history'); setList([]); };
  return <>
    <button className="btn sm" data-testid="as-history-open" onClick={load}>내 질문 기록</button>
    {list && <Modal title="내 질문 기록(최근 50건)" onClose={() => setList(null)} footer={<><button className="btn" disabled={!list.length} onClick={clear}>모두 지우기</button><button className="btn primary" onClick={() => setList(null)}>닫기</button></>}>
      {list.length ? <ul className="plain" data-testid="as-history">{list.map((h) => <li key={h.id} className="mb-4"><button className="btn xs ghost" onClick={() => { setList(null); onPick(h.question); }}>{h.question}</button>
        {onFollow && <button className="btn xs" data-testid="as-history-follow" title="이 질문에 이어서 묻기(짧은 후속 질문은 이 질문과 합쳐 검색)" onClick={() => { setList(null); onFollow(h); }}>이어서</button>}
        <span className="small muted"> {h.domain === 'inspect' ? '현장점검 비서' : DOMAIN[h.domain]?.label || '일반'} · 검색 {h.hits}건 · {fmtDateTime(h.at)}</span></li>)}</ul>
        : <p className="muted">기록이 없습니다.</p>}
      <p className="small muted">질문과 검색 건수만 저장하고 답변 본문은 저장하지 않습니다. 본인만 볼 수 있습니다.</p>
    </Modal>}
  </>;
}

export function AssistantPage() {
  const store = useStore(); const { query } = useRoute();
  const [cfg, setCfg] = useState(null);
  const [q, setQ] = useState(query.q || '');
  const [flt, setFlt] = useState({ sources: [], industries: [], from: '', to: '', includeDemo: false, domain: 'auto' });
  const [res, setRes] = useState(null); const [ai, setAi] = useState(null);
  const [busy, setBusy] = useState(''); const [modal, setModal] = useState(null);
  const [rec, setRec] = useState(recent);
  const [follow, setFollow] = useState(null); const [memOpen, setMemOpen] = useState(false); // 5.5-F 이어서 질문·업무 기억
  useEffect(() => { api.get('/api/assistant/config').then(setCfg).catch((e) => store.toast(e.message, 'error')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (query.q) ask(query.q); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const body = (question, followOf) => ({ question, domain: flt.domain, sources: flt.sources, industries: flt.industries, from: flt.from, to: flt.to, includeDemo: flt.includeDemo, ...(followOf ? { followOf } : {}) });
  const ask = async (question = q) => {
    if (!String(question).trim()) return;
    setBusy('search'); setAi(null);
    try {
      const fo = follow?.id; const r = await api.post('/api/assistant/search', body(question, fo)); setRes({...r, request:body(question, fo)}); setQ(question); setFollow(null);
      const list = [question, ...recent().filter((x) => x !== question)].slice(0, 10); localStorage.setItem(RECENT_KEY, JSON.stringify(list)); setRec(list);
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const askAi = async () => {
    const internal = cfg?.settings?.sendInternal;
    if (!(await store.confirm(`검색된 자료 중 상위 최대 8건의 발췌(자료당 700자 이내)만 AI로 보냅니다. ${internal ? '관리자 설정에 따라 사내 자료도 포함될 수 있습니다(민감 문서 제외).' : '공개 자료(법령·고시·해석·판례·재해사례·기술지침)만 보내고 사내 자료는 보내지 않습니다.'} 개인정보는 가린 뒤 보냅니다. AI 답변은 검토 전 초안이며, 근거 표시가 없거나 자료에 없는 조문·날짜가 들어간 문장은 버립니다. 진행할까요?`))) return;
    setBusy('ai');
    try { setAi(await api.post('/api/assistant/ai', body(res.question))); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const startFollow = (h) => { setFollow({ id: h.id, question: h.question }); setQ(''); setTimeout(() => document.querySelector('[data-testid="as-question"]')?.focus(), 0);
  };
  const onRef = (ref) => { const el = document.getElementById(`ref-${ref}`); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.style.background = '#fef9c3'; setTimeout(() => { el.style.background = ''; }, 1500); } };
  const text = ai?.text || res?.text || '';
  const refIds = useMemo(() => (res?.hits || []).map((h) => h.id).filter((id) => typeof id === 'number'), [res]);
  const copy = async () => { try { await navigator.clipboard.writeText(text); store.toast('답변을 복사했습니다.'); } catch { store.toast('복사하지 못했습니다. 직접 선택해 복사하세요.', 'error'); } };
  const fav = async () => { try { await api.post('/api/assistant/favorites', { question: res.question, text, refIds, includesAi: !!ai }); store.toast('즐겨찾기에 저장했습니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  const open = (kind) => {
    const core = (res.answer.core || []).map((x) => x.text).join('\n');
    const init = { 'save-doc': { title: `AI 업무비서 답변 — ${res.question.slice(0, 60)}`, text }, 'task-draft': { title: res.question.slice(0, 80), details: `${core}\n\n근거: ${res.answer.references.slice(0, 8).map((r) => `${r.code} ${r.title}`).join(' / ')}` }, 'to-report': { itemKey: 'issues', text: core }, 'edu-topic': { title: res.question.replace(/[을를]?\s*(만들어줘|추천해줘|정리해줘|알려줘|찾아줘)\.?$/, '').slice(0, 80), contentType: '정기 안전보건교육', purpose: core } }[kind];
    setModal({ kind, data: { init, question: res.question, refIds, includesAi: !!ai, textKey: kind === 'task-draft' ? 'details' : kind === 'edu-topic' ? 'purpose' : 'text' } });
  };
  const done = (r, kind) => { setModal(null); if (r.record) { store.toast(`${r.record.code} 등록했습니다.`); } else store.toast(`보고서 항목 '${r.label}'에 추가했습니다.`); if (kind === 'to-report') return; };
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const canEdit = store.canEdit;
  const pptLink = res ? `/ppt/new?title=${encodeURIComponent(res.question.replace(/[을를]?\s*(만들어줘|추천해줘|정리해줘|알려줘|찾아줘)\.?$/, '').slice(0, 60))}&sources=${res.hits.filter((h) => ['info', 'law_change', 'incident', 'law', 'hazard', 'ra', 'regdoc'].includes(h.type)).slice(0, 10).map((h) => h.id).join(',')}` : '';
  const setSetting = async (v) => { try { const r = await api.put('/api/assistant/settings', { sendInternal: v }); setCfg({ ...cfg, settings: r.settings }); store.toast(v ? '사내 자료 AI 전송을 허용했습니다(민감 문서 제외).' : '사내 자료 AI 전송을 껐습니다.'); } catch (e) { store.toast(e.message, 'error'); } };

  return <div className="as-page">
    <PageHead crumb={CRUMB} title="안전보건 AI 업무비서" desc="시스템에 등록된 자료만 검색해 답합니다. 공식 법령 해석이 아니며, 자료가 없거나 최신성을 확인할 수 없으면 그렇게 표시합니다. 업무 승인·배정은 하지 않습니다." />
    <Nav />
    <div className="card mb-12">
      {follow && <div className="row mb-4" data-testid="as-follow" style={{ gap: 6, alignItems: 'center' }}><Badge cls="blue">이어서 질문</Badge><span className="small">앞 질문: {follow.question}</span><button className="btn xs ghost" onClick={() => setFollow(null)}>취소</button><span className="small muted">— '그럼 석산은?'처럼 짧게 물으면 앞 질문과 합쳐 검색합니다.</span></div>}
      <textarea className="input" data-testid="as-question" rows={2} value={q} placeholder="예: 레미콘 공장 컨베이어 관련 사고사례를 찾아줘." onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }} maxLength={500} aria-label="질문" />
      <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={!!busy || !q.trim()} onClick={() => ask()}>{busy === 'search' ? '검색 중…' : '질문하기'}</button>
        <label className="small">분야 <select className="input sm" data-testid="as-domain" value={flt.domain} onChange={(e) => setFlt({ ...flt, domain: e.target.value })} title="직접 고르면 그 분야 자료로 검색 범위를 좁힙니다">
          <option value="auto">자동 분류</option>{DOMAINS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select></label>
        <HistoryButton onPick={(x) => { setQ(x); ask(x); }} onFollow={startFollow} />
        <button className="btn sm" data-testid="as-memory-open" onClick={() => setMemOpen(true)} title="반복 설명을 줄이기 위해 내가 등록한 업무 기억(본인만)">업무 기억</button>
        <details><summary className="small">검색 조건(대상·업종·기간)</summary>
          <div className="mt-8"><div className="small muted mb-4">검색 대상 14종 — 선택하지 않으면 질문에서 자동 판단</div>
            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>{(cfg?.sources || []).map((s) => <label key={s.key} className="chip"><input type="checkbox" checked={flt.sources.includes(s.key)} onChange={() => setFlt({ ...flt, sources: toggle(flt.sources, s.key) })} /> {s.label}</label>)}</div>
            <div className="row mt-8" style={{ gap: 8, flexWrap: 'wrap' }}>
              {OPT.industries.filter((x) => x !== '공통').map((i) => <label key={i} className="chip"><input type="checkbox" checked={flt.industries.includes(i)} onChange={() => setFlt({ ...flt, industries: toggle(flt.industries, i) })} /> {i}</label>)}
              <label className="small">기간 <input type="date" className="input sm" value={flt.from} onChange={(e) => setFlt({ ...flt, from: e.target.value })} /> ~ <input type="date" className="input sm" value={flt.to} onChange={(e) => setFlt({ ...flt, to: e.target.value })} /></label>
              <label className="chip"><input type="checkbox" checked={flt.includeDemo} onChange={(e) => setFlt({ ...flt, includeDemo: e.target.checked })} /> DEMO(예시) 자료 포함</label>
            </div></div>
        </details>
      </div>
      <div className="row mt-8" style={{ gap: 4, flexWrap: 'wrap' }}>{(cfg?.examples || []).map((x) => <button key={x} className="btn xs ghost" onClick={() => { setQ(x); ask(x); }}>{x}</button>)}</div>
      {rec.length > 0 && <div className="small muted mt-8">최근 질문: {rec.slice(0, 5).map((x) => <button key={x} className="btn xs ghost" onClick={() => { setQ(x); ask(x); }}>{x.slice(0, 30)}</button>)}</div>}
      {store.isAdmin && cfg && <div className="small mt-8"><label className="row" style={{ gap: 6 }}><input type="checkbox" checked={!!cfg.settings.sendInternal} onChange={(e) => setSetting(e.target.checked)} /> (관리자) AI 답변 초안에 사내 자료 발췌 전송 허용 — 기본 꺼짐, '민감' 등급 문서는 항상 제외</label></div>}
    </div>

    {res && <>
      <div className="card mb-12">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Badge cls="blue">{ORIGIN_LABEL.rule}</Badge>{ai && <Badge cls="orange">{ORIGIN_LABEL.ai} 포함</Badge>}
          {res.domain && <Badge cls="outline" data-testid="as-domain-badge">분야: {res.domain.label}{res.domain.auto ? '(자동)' : ''}</Badge>}
          <span className="small muted">기준일 {res.asOf}(한국 표준시) · 검색 {res.total}건 / 검사 {res.scanned}건{res.demoSkipped ? ` · DEMO ${res.demoSkipped}건 제외` : ''}</span>
          <span className="small">날짜 기준 {res.parsed.field} · 중요도 {res.parsed.grades?.join('·')||'전체'} · 검토 {res.parsed.review||'전체'} · 업무 {res.parsed.overdueOnly?'기한 초과':res.parsed.openOnly?'미완료':'전체'} · 유형 {res.parsed.sources.map(s=>SOURCE[s]?.label||s).join('·')||'전체'}</span>
          <span className="small">직접 {res.counts.direct} · 공통 {res.counts.common} · 우선 {Math.min(5,res.total)} · 추가 {Math.max(0,res.total-5)} · 날짜 미상 제외 {res.counts.missing}
          {res.counts.current!=null&&<> · 지난달 {res.counts.previous}건 → 이번 달 {res.counts.current}건</>}</span>
          <span className="small muted">해석: {[res.parsed.currentReview ? "기한 제한 없음" : res.parsed.rangeLabel && `${res.parsed.rangeLabel}${res.parsed.range ? `(${res.parsed.range.from}~${res.parsed.range.to})` : ''}`, res.parsed.industries.join('·'), res.parsed.terms.length && `검색어 ${res.parsed.terms.join(', ')}`].filter(Boolean).join(' / ') || '조건 없음'}</span>
        </div>
        <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
          {res.historyId && <button className="btn sm" data-testid="as-follow-start" onClick={() => startFollow({ id: res.historyId, question: res.question })}>이어서 질문</button>}
          <button className="btn sm" onClick={copy}>답변 복사</button>
          <button className="btn sm" onClick={fav}>즐겨찾기</button>
          {canEdit && <><button className="btn sm" onClick={() => open('save-doc')}>자료실 저장</button>
            <button className="btn sm" onClick={() => open('task-draft')}>후속조치 초안 등록</button>
            <button className="btn sm" onClick={() => open('to-report')}>보고서 초안에 추가</button>
            <button className="btn sm" onClick={() => open('edu-topic')}>교육자료 제작 주제 등록</button>
            {res.parsed.intents.includes('make_edu') && <button className="btn sm" onClick={() => navigate(pptLink)}>교육 PPT 만들기(근거 자료 선택됨)</button>}</>}
          <button className="btn sm" onClick={() => document.getElementById('as-references')?.scrollIntoView({ behavior: 'smooth' })}>관련 자료 열기</button>
          <button className="btn sm primary" disabled={!!busy || !cfg?.ai?.ok || !res.hits.length} title={cfg?.ai?.ok ? '' : cfg?.ai?.reason} onClick={askAi}>{busy === 'ai' ? 'AI 초안 작성 중…' : 'AI 답변 초안 만들기'}</button>
          {cfg && !cfg.ai.ok && <span className="small muted">AI 사용 불가: {cfg.ai.reason} — 규칙 기반 답변만 표시</span>}
        </div>
        {ai && <div className="small muted mt-8">AI 전송: {ai.sent.map((s) => s.ref).join(', ')} ({ai.sentChars}자{ai.inputCut ? ', 상한으로 일부 잘림' : ''}){ai.notSent ? ` · 사내 자료 ${ai.notSent}건 미전송` : ''}{ai.cached ? ' · 같은 질문의 이전 결과 재사용(추가 호출 없음)' : ''}{ai.dropped ? ` · 검증에서 제외한 문장 ${ai.dropped}건(${ai.dropReasons.join(', ')})` : ''}</div>}
      </div>
      {res.domain?.checks?.length > 0 && <div className="card mb-12" data-testid="as-checks"><div className="card-title">{res.domain.label} — 확인할 항목(안내)</div>
        <ul className="as-list">{res.domain.checks.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="small muted">분야별 일반 확인 항목입니다. 법적 의무·기준값은 근거 자료 원문으로 확인하세요.{res.domain.auto && res.domain.alternatives?.length ? ` 관련 분야: ${res.domain.alternatives.map((k) => DOMAIN[k]?.label).filter(Boolean).join(', ')}` : ''}</p></div>}
      {res.follow?.merged && <p className="small muted mb-8" data-testid="as-follow-merged">이어서 질문: 앞 질문 '{res.follow.from}'과 합쳐 '{res.question}'로 검색했습니다.</p>}
      <ContinuityCard data={res.continuity} onGo={navigate} />
      <UsedMemory memory={ai?.memory || res.memory} />
      <EvidenceStrip counts={ai?.evidence || res.evidence} />
      {ANSWER_PARTS.map(([k, label]) => <Part key={k} k={k} label={label} ans={res.answer} ai={ai?.ai} onRef={onRef} />)}
      <Feedback key={res.question + (ai ? ':ai' : '')} question={res.question} ai={ai} refIds={res.hits.slice(0, 10).map((h) => h.id).filter(Boolean)} />
      {res.topics?.length > 0 && <div className="card mb-12"><div className="card-title">교육 주제 후보(규칙 기반)</div><ul className="as-list">{res.topics.map((t) => <li key={t.no}>{t.topic} <span className="small muted">— {t.criterion} · {t.reason}</span> {canEdit && <button className="btn xs" onClick={() => navigate(`/ppt/new?title=${encodeURIComponent(t.topic)}&target=${encodeURIComponent(t.target || '')}&sources=${t.sourceIds.join(',')}`)}>PPT로 만들기</button>}</li>)}</ul></div>}
      <div className="card mb-12"><div className="card-title">검색 결과 목록</div>
        {res.hits.length<res.total&&<button className="btn sm" disabled={!!busy} onClick={async()=>{
          setBusy('more');
          try{const next=await api.post('/api/assistant/search',{...res.request,offset:res.hits.length,limit:50});
            setRes({...res,hits:[...res.hits,...next.hits],total:next.total});
          }catch(e){store.toast(e.message,'error')}finally{setBusy('')}
        }}>전체 근거 더 보기 ({res.hits.length}/{res.total})</button>}
        {!res.hits.length ? <div className="muted small">일치하는 등록 자료가 없습니다.</div> : <div className="table-wrap"><table className="tbl compact"><thead><tr><th>근거</th><th>자료</th><th>구분</th><th>날짜</th><th>발췌</th></tr></thead><tbody>
          {res.hits.map((h,i) => <tr key={h.ref}><td>{res.parsed.industries.length>0&&h.group==="전 업종 공통"&&res.hits[i-1]?.group!==h.group&&<strong>공통자료 </strong>}{h.ref}</td><td>{h.internal ? <Link to={h.internal}>{h.code} {h.title}</Link> : h.title}{h.draft && <Badge cls="orange">검토 전 초안</Badge>}{h.stale && <Badge cls="red">원문 변경</Badge>}{h.demo && <Badge cls="gray">DEMO</Badge>}{h.suspicious && <Badge cls="red" title="자료에 지시문 형태 문장이 있어 내용으로만 취급">지시문 포함</Badge>}</td><td className="small">{(res.parsed.industries.length>0||res.parsed.commonOnly)&&<strong>{h.group} · </strong>}{h.sourceLabels.join(', ')}</td><td className="small nowrap">{h.date}</td><td className="small">{h.excerpt}{h.locations && <div className="mt-4" data-testid="as-locations">{h.locations.length ? h.locations.map((l, j) => <div key={j}><Badge>{l.loc}</Badge> {l.snippet}</div>) : <span className="muted">{h.locationNote}</span>}</div>}</td></tr>)}
        </tbody></table></div>}
      </div>
    </>}
    {modal && <ActionModal kind={modal.kind} data={modal.data} onClose={() => setModal(null)} onDone={done} />}
    {memOpen && <Modal title="내 AI 업무 기억" size="lg" onClose={() => setMemOpen(false)} footer={<button className="btn primary" onClick={() => setMemOpen(false)}>닫기</button>}>
      <MemoryPanel notify={(m) => store.toast(m)} confirm={(m) => store.confirm(m)} />
    </Modal>}
  </div>;
}

export function AssistantFavoritesPage() {
  const store = useStore();
  const [list, setList] = useState(null);
  const load = () => api.get('/api/assistant/favorites').then((r) => setList(r.favorites)).catch((e) => store.toast(e.message, 'error'));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const del = async (id) => { if (!(await store.confirm('이 즐겨찾기를 지울까요?'))) return; await api.del(`/api/assistant/favorites/${id}`); load(); };
  return <div className="as-page"><PageHead crumb={CRUMB} title="업무비서 즐겨찾기" desc="내가 저장한 질문과 그때의 답변입니다(본인만 볼 수 있음). 다시 질문하면 현재 등록 자료로 새로 답합니다." /><Nav />
    {!list ? <div className="muted">불러오는 중…</div> : !list.length ? <div className="card muted">저장한 즐겨찾기가 없습니다.</div>
      : list.map((f) => <div key={f.id} className="card mb-8">
        <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><b className="grow">{f.question}</b>{f.includesAi && <Badge cls="orange">AI 초안 포함</Badge>}<span className="small muted">{String(f.savedAt).slice(0, 16).replace('T', ' ')}</span>
          <button className="btn xs" onClick={() => navigate(`/assistant?q=${encodeURIComponent(f.question)}`)}>다시 질문</button>
          <button className="btn xs" onClick={() => navigator.clipboard.writeText(f.text).then(() => store.toast('복사했습니다.'))}>복사</button>
          <button className="btn xs ghost" onClick={() => del(f.id)}>삭제</button></div>
        <details><summary className="small">저장한 답변 보기</summary><pre className="small" style={{ whiteSpace: 'pre-wrap' }}>{f.text}</pre></details>
        {f.refs?.length > 0 && <div className="small muted">근거: {f.refs.map((r) => <span key={r.id} className="mr-8">{ENTITIES[r.type] ? <Link to={`/${ENTITIES[r.type].path}/${r.id}`}>{r.code}</Link> : r.code} {r.title}</span>)}</div>}
      </div>)}
  </div>;
}
