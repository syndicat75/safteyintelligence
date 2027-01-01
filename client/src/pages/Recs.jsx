// AI 업무 대응센터(구 'AI 업무 추천 및 대응전략') — 저장된 분석 결과에서 만든 통합 추천(shared/recs.js). Gemini 재분석·추가 조회 없음.
import React, { useMemo, useState } from 'react';
import { useStore, useRoute, navigate, setQuery } from '../store.jsx';
import { api } from '../api.js';
import { fmtDate, fmtDateTime, kstToday, addDays, weekStart, entityPath } from '../util.js';
import { Badge, PageHead, Modal, Link, Spinner } from '../components/ui.jsx';
import { useCollectStatus } from './Monitor.jsx';
import { aiStateCounts, sideQueues } from '@shared/aiState.js';
import { qualityOptions, buildRecs, filterRecs, recCounts, emptyReasons, letterDraft, noticeDraft, isOpenRec, recSummary, nearestDue, REC_CATS, REC_SOURCES, REC_STATUS, REC_PERIODS, REC_ACTIONS, REC_P, REC_LEGAL, LEGAL_HELP, periodLabel } from '@shared/recs.js';
import { findMasters, textOf } from '@shared/match.js';

const P_CLS = { P1: 'red', P2: 'orange', P3: 'blue', P4: 'gray' };
const LEGAL_CLS = { '법적 의무': 'red', '적용 여부 확인 필요': 'orange', '행정기관 권고': 'blue', '사내 개선 권고': 'indigo', '교육 및 전파 권장': 'green', '단순 참고': 'gray', '당사 비해당': 'gray', '판단자료 부족': 'gray' };
export const PBadge = ({ p }) => <Badge cls={P_CLS[p]} title={REC_P[p]?.help}>{p}</Badge>;
export const LegalBadge = ({ r }) => <Badge cls={LEGAL_CLS[r.legal]} title={`${LEGAL_HELP[r.legal]} · ${r.legalWhy || ''}`}>{r.legal}{r.confirmed ? ' ✓' : ''}</Badge>;
const DUE_FILTERS = [['overdue', '기한 경과'], ['7d', '7일 이내 기한'], ['legal30', '법정기한 30일 이내'], ['changed', '원문 변경(재확인 필요)']];
const ST_CLS = { 미처리: 'orange', '담당자 지정': 'blue', '업무 등록': 'green', '조치 요청': 'green', '검토 완료': 'gray', '해당 없음': 'gray', 보류: 'gray' };

// 공통 데이터: 브라우저에 이미 있는 자료로만 계산
export function useRecs() {
  const store = useStore();
  const today = kstToday();
  return useMemo(() => buildRecs({ list: store.list, get: store.get, today }), [store.records, today]); // eslint-disable-line react-hooks/exhaustive-deps
}
export function useRecEnv(st) {
  const store = useStore();
  return useMemo(() => {
    const inbox = store.list('inbox').filter((r) => r.data.status !== '제외');
    return {
      aiEnabled: st ? !!st.ai?.enabled : !!store.boot?.ai?.enabled,
      blockedUntil: st?.ai?.usage?.blockedUntil || null,
      // 4.5-D 공통 집계(수집함 분석 대기 + 법령 변경 + 당사 영향 대기)
      waiting: (() => { const q = sideQueues(store.list); return aiStateCounts(store.list('inbox')).pending + q.law + q.impact; })(),
      failed: inbox.filter((r) => r.data.aiStatus === '실패').length + store.list('impact').filter((r) => r.data.status === '실패').length + store.list('law_change').filter((r) => r.data.aiStatus === '실패').length,
      nowIso: new Date().toISOString(),
    };
  }, [st, store.records]); // eslint-disable-line react-hooks/exhaustive-deps
}
export const recLink = (period, extra = {}) => `/recs?${new URLSearchParams({ period, ...extra }).toString()}`;

export function PeriodPicker({ value, from, to, onChange }) {
  return (
    <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      <select className="input sm" aria-label="조회기간" value={value} onChange={(e) => onChange({ period: e.target.value })}>{REC_PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {value === 'custom' && <><input type="date" className="input sm" aria-label="시작일" value={from || ''} onChange={(e) => onChange({ from: e.target.value })} /><span className="small muted">~</span><input type="date" className="input sm" aria-label="종료일" value={to || ''} onChange={(e) => onChange({ to: e.target.value })} /></>}
    </span>
  );
}

export function CountLine({ list }) {
  const c = recCounts(list);
  return <span className="small muted" data-testid="rec-count">자료 {c.sources}건 · 추천 업무 {c.recs}건</span>;
}

export function EmptyReasons({ reasons }) {
  return (
    <div className="empty-reasons" data-testid="rec-empty" style={{ padding: 12 }}>
      {reasons.map((x, i) => (
        <div key={x.code + i} className="mb-8">
          <Badge cls={i ? 'gray' : 'orange'}>{x.label}</Badge> <span className="small">{x.fix}</span>
          <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>{x.links.map(([to, l]) => <Link key={to} className="btn xs" to={to}>{l}</Link>)}</div>
        </div>
      ))}
    </div>
  );
}

function RecRow({ r, onOpen, compact }) {
  return (
    <li onClick={() => onOpen(r)} data-testid="rec-row">
      <div className="wt">
        <div className="t">{r.title}</div>
        <div className="small muted">{r.cats[0]} · {r.source}{compact ? '' : ` · 근거: ${r.infoTitle}`} · {r.ai ? `AI 분석 ${fmtDate(r.aiDate)}` : '규칙 기반'}{nearestDue(r) ? ` · 가장 이른 기한 ${fmtDate(nearestDue(r))}` : ''}{r.sourceChanged ? ' · 원문 변경됨' : ''}</div>
      </div>
      <div className="wm"><PBadge p={r.p} /> <LegalBadge r={r} /> <Badge cls={ST_CLS[r.status]}>{r.status}</Badge></div>
    </li>
  );
}
export function RecList({ list, onOpen, limit = 0, compact }) {
  const items = limit ? list.slice(0, limit) : list;
  return <ul className="wlist">{items.map((r) => <RecRow key={r.key} r={r} onOpen={onOpen} compact={compact} />)}</ul>;
}

function Field({ k, children }) {
  return <div className="rec-f"><div className="small muted">{k}</div><div>{children || <span className="muted">—</span>}</div></div>;
}
const Lines = ({ v }) => (v?.length ? <ul className="plain">{v.map((x, i) => <li key={i}>{x}</li>)}</ul> : null);

export function RecDetail({ r, onClose }) {
  const store = useStore();
  const today = kstToday();
  const [busy, setBusy] = useState('');
  const [modal, setModal] = useState(null);
  const info = store.get(r.infoId);
  const masters = useMemo(() => {
    if (r.processes.length || r.equipment.length || !info) return null;
    const m = findMasters(textOf(info), [...store.list('process'), ...store.list('equipment')]);
    return { processes: m.filter((x) => x.type === 'process').map((x) => x.name), equipment: m.filter((x) => x.type === 'equipment').map((x) => x.name) };
  }, [r, info, store]);
  const proc = r.processes.length ? r.processes : masters?.processes || [];
  const eqp = r.equipment.length ? r.equipment : masters?.equipment || [];
  const created = Object.values(r.createdIds || {}).map((id) => store.get(id)).filter(Boolean);
  const act = async (action, body = {}) => {
    setBusy(action);
    try {
      const res = await api.post('/api/recs/action', { key: r.key, action, ...body });
      await store.sync();
      if (res.created) store.toast(res.duplicate ? `이미 생성된 ${res.created.code}가 있어 새로 만들지 않았습니다.` : `${REC_ACTIONS[action]}: ${res.created.code} 생성`);
      else store.toast(`${REC_ACTIONS[action]} 처리했습니다.`);
      if (res.assigned?.created?.length) store.toast(`사업장 업무 ${res.assigned.created.length}건 배정(앱 내 알림만)`);
      setModal(null);
      return res;
    } catch (e) { store.toast(e.message, 'error'); return null; } finally { setBusy(''); }
  };
  const registerTask = async () => {
    const ok = await store.confirm(`다음 내용으로 업무를 등록합니다.\n\n업무명: ${r.title}\n중요도: ${r.priority}\n권장 완료기한: ${r.dueAt || '미정'}${r.dueBasis ? ` (${r.dueBasis})` : ''}\n대상 사업장: ${r.sites.join(', ') || '미지정'}\n\n${r.ai ? 'AI 분석 결과(검토 전 초안)를 바탕으로 한 추천입니다. ' : ''}내용을 확인했으면 등록하세요.`, { ok: '확인 후 등록' });
    if (ok) act('task', { confirm: true });
  };
  const can = store.canEdit;
  const users = store.users.filter((u) => u.active && u.role !== 'site');
  const B = ({ a, onClick, cls = '' }) => <button className={`btn sm ${cls}`} disabled={!can || !!busy} onClick={onClick || (() => act(a))} data-testid={`rec-act-${a}`}>{busy === a ? <Spinner /> : REC_ACTIONS[a]}</button>;
  return (
    <Modal title="AI 업무 대응 상세" onClose={onClose} size="lg">
      {r.sourceChanged && <div className="notice warn mb-8" data-testid="rec-src-changed">AI 분석 후 원문이 바뀌었습니다. 아래 AI 내용은 이전 원문 기준이므로 원문을 다시 확인하세요{store.isAdmin ? "(필요하면 'AI 재분석 요청')" : ''}.</div>}
      <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}>
        <PBadge p={r.p} /> <LegalBadge r={r} /> <Badge cls={ST_CLS[r.status]}>{r.status}</Badge>{r.exec ? <Badge cls="indigo">경영진 보고 항목</Badge> : null} {r.cats.map((c) => <Badge key={c} cls="indigo">{c}</Badge>)}
        <Badge cls={r.ai ? 'blue' : 'gray'}>{r.ai ? 'AI 분석 결과(검토 전)' : '규칙 기반'}</Badge>
      </div>
      <div className="rec-grid">
        <Field k="대응 우선순위">{REC_P[r.p]?.label} <span className="small muted">— {REC_P[r.p]?.help}</span></Field>
        <Field k="법적 구분"><span data-testid="rec-legal">{r.legal}</span> <span className="small muted">({r.confirmed ? r.legalWhy : `추정: ${r.legalWhy}`})</span>{r.confirmed && r.legalAuto !== r.legal ? <div className="small muted">자동 추정값: {r.legalAuto}</div> : null}<div className="small muted">{LEGAL_HELP[r.legal]}</div></Field>
        <Field k="기한(3종 구분)"><div data-testid="rec-dues" className="small">
          <div>법정기한: {r.dues?.legal ? <><b>{fmtDate(r.dues.legal)}</b> <span className="muted">({r.dues.legalBasis})</span></> : <span className="muted">없음·확인 안 됨(임의로 만들지 않음)</span>}</div>
          <div>회사 목표기한: {r.dues?.company ? <><b>{fmtDate(r.dues.company)}</b> <span className="muted">({r.dues.companyBasis})</span></> : <span className="muted">미정 — '담당자 확정'에서 입력</span>}</div>
          <div>AI·규칙 권장기한: {r.dues?.ai ? <>{fmtDate(r.dues.ai)} <span className="muted">({r.dues.aiBasis})</span></> : <span className="muted">없음</span>}</div></div></Field>
        <Field k="원문 정보(사실)"><div className="small" data-testid="rec-facts">
          {r.facts?.url ? <div>원문: <a href={r.facts.url} target="_blank" rel="noopener noreferrer">{r.facts.url.slice(0, 80)}</a></div> : <div className="muted">원문 주소 기록 없음</div>}
          {r.facts?.publishedAt && <div>게시일: {fmtDate(r.facts.publishedAt)}</div>}{r.facts?.collectedAt && <div>수집일: {fmtDate(r.facts.collectedAt)}</div>}
          {r.facts?.promulgatedAt && <div>공포일: {fmtDate(r.facts.promulgatedAt)}</div>}{r.facts?.effectiveAt && <div>시행일: {fmtDate(r.facts.effectiveAt)}</div>}</div></Field>
        <Field k="추천 업무명"><b>{r.title}</b></Field>
        <Field k="추천 이유">{r.reason}</Field>
        <Field k="수집정보 제목">{info ? <a href={entityPath(info)} onClick={(e) => { e.preventDefault(); onClose(); navigate(entityPath(info)); }}>{r.infoCode} {r.infoTitle}</a> : r.infoTitle}</Field>
        <Field k="관련 법령 및 근거"><Lines v={r.basis} />{!r.basis.length && <span className="muted">저장된 근거 없음 — 공식 원문 확인 필요</span>}{r.basisNote && <div className="small muted">{r.basisNote}</div>}</Field>
        <Field k="회사에서 해야 할 일"><Lines v={r.companyTodo} /></Field>
        <Field k="본사 업무담당자가 해야 할 일"><Lines v={r.hqTodo.length ? r.hqTodo : [`${r.title} — 검토·결정 후 업무 배정`]} /></Field>
        <Field k="사업장에서 해야 할 일"><Lines v={r.siteTodo} /></Field>
        <Field k="대상 사업장">{r.sites.join(', ') || <span className="muted">미지정(담당자 확인)</span>}</Field>
        <Field k="관련 공정 및 설비">{[...proc, ...eqp].join(', ') || <span className="muted">기준정보와 일치 항목 없음</span>}{!r.processes.length && !r.equipment.length && (proc.length || eqp.length) ? <div className="small muted">기준정보 이름 일치(규칙)</div> : null}</Field>
        <Field k="구체적인 실행방법"><Lines v={r.steps} />{!r.stepsAi && <div className="small muted">분석 결과에 실행방법이 없어 일반 절차를 표시</div>}</Field>
        <Field k="권장 완료기한">{r.dueAt ? <>{fmtDate(r.dueAt)} <span className="small muted">({r.dueBasis})</span></> : null}</Field>
        <Field k="예상 산출물">{r.output}</Field>
        <Field k="AI 분석일(추론)">{r.ai ? <>{fmtDateTime(r.aiAt)}{r.model ? <span className="small muted"> · 모델 {r.model}</span> : null}<div className="small muted">추천 이유·해야 할 일·실행방법은 AI 추론(검토 전 초안)입니다. 사실 항목은 위 '원문 정보'를 기준으로 하세요.</div></> : <span className="muted">AI 분석 아님(규칙 기반 · 기준일 {fmtDate(r.aiDate)})</span>}</Field>
        {r.ai && <Field k="AI 결과 평가">{r.feedback ? <>{r.feedback.rating || (r.feedback.useful ? '도움 됨' : '도움 안 됨')} · {store.userName(r.feedback.by)} {fmtDate(r.feedback.at)}{r.feedback.note ? ` — ${r.feedback.note}` : ''}</> : <span className="muted">평가 없음</span>}</Field>}
        {r.links?.length ? <Field k="연결한 기존 자료">{r.links.map((id) => store.get(id)).filter(Boolean).map((x) => <div key={x.id}><a href={entityPath(x)} onClick={(e) => { e.preventDefault(); onClose(); navigate(entityPath(x)); }}>{x.code} {x.data.title || x.data.name}</a></div>)}</Field> : null}
        <Field k="진행상태">{r.reviewNeeded && <span className="badge warn mr-8" data-testid="rec-review-needed">원본 변경 — 재검토 필요</span>}{r.snoozeUntil && <span className="badge mr-8">{fmtDate(r.snoozeUntil)}까지 알림 미룸</span>}{r.status}{r.assignee && ` · 담당자 ${store.userName(r.assignee)}`}{r.from && r.from !== 'saved' ? <div className="small muted">기존 처리 기록에서 소급</div> : null}</Field>
        <Field k="추천 출처">{r.source}</Field>
      </div>
      {created.length > 0 && <div className="mt-8 small">생성된 자료: {created.map((c) => <a key={c.id} className="mr-8" href={entityPath(c)} onClick={(e) => { e.preventDefault(); onClose(); navigate(entityPath(c)); }}>{c.code} {c.data.title}</a>)}</div>}
      {r.state?.log?.length > 0 && <details className="mt-8"><summary className="small">처리 이력 {r.state.log.length}건</summary><ul className="plain small">{r.state.log.slice().reverse().map((l, i) => <li key={i}>{fmtDateTime(l.at)} · {store.userName(l.by) || '시스템'} · {REC_ACTIONS[l.action] || l.action}: {l.from || ''} → {l.to}{l.note ? ` — ${l.note}` : ''}</li>)}</ul></details>}
      {!can && <div className="small muted mt-8">조회 권한 — 처리 버튼은 본사 담당자(일반 사용자 이상)만 사용할 수 있습니다.</div>}
      <div className="rec-actions mt-16" data-testid="rec-actions">
        <B a="task" cls="primary" onClick={registerTask} />
        <B a="assign" onClick={() => setModal({ kind: 'assign', v: r.assignee || '' })} />
        <B a="siteReq" onClick={() => setModal({ kind: 'siteReq', v: r.siteIds })} />
        <B a="draft" onClick={() => setModal({ kind: 'draft', v: letterDraft(r, { today }) })} />
        <B a="checklist" />
        <B a="ra" />
        <B a="edu" />
        <B a="calendar" onClick={() => (r.dueAt ? act('calendar') : setModal({ kind: 'calendar', v: '' }))} />
        <B a="tbm" />
        <B a="notice" onClick={() => setModal({ kind: 'notice', v: noticeDraft(r, { today }) })} />
        <B a="ruleRev" onClick={async () => { if (await store.confirm(`'사내 규정 개정 검토: ${r.title}' 업무를 등록합니다(규정 원본은 바꾸지 않음). 진행할까요?`, { ok: '확인 후 등록' })) act('ruleRev', { confirm: true }); }} />
        <B a="exec" onClick={() => act('exec', r.exec ? { off: true } : {})} />
        <B a="link" onClick={() => setModal({ kind: 'link', v: '' })} />
        {store.isAdmin && r.ownerType === 'inbox' && r.ai && <B a="reanalyze" onClick={async () => { if (await store.confirm('이 자료를 AI 분석 대기열에 다시 등록합니다. 즉시 호출하지 않고 다음 정기 실행 또는 관리센터 선택 분석에서 처리되며 무료 사용량 1건을 사용합니다. 진행할까요?', { ok: '대기열 등록' })) act('reanalyze'); }} />}
        <B a="confirm" onClick={() => setModal({ kind: 'confirm', legal: r.legal, p: r.p, companyDue: r.dues?.company || '' })} />
        {r.ai && <B a="feedback" onClick={() => setModal({ kind: 'feedback', v: '' })} />}
        <B a="progress" />
        <B a="done" onClick={() => setModal({ kind: 'done', v: '' })} />
        <B a="complete" onClick={() => setModal({ kind: 'complete', v: '' })} />
        <B a="snooze" onClick={() => setModal({ kind: 'snooze', v: '' })} />
        <B a="na" onClick={() => setModal({ kind: 'na', v: '' })} />
        <B a="hold" onClick={() => setModal({ kind: 'hold', v: '' })} />
        {!isOpenRec(r) && <B a="reopen" />}
      </div>
      {modal?.kind === 'assign' && <Modal title="담당자 지정" onClose={() => setModal(null)} footer={<button className="btn primary" disabled={!modal.v || !!busy} onClick={() => act('assign', { assignee: modal.v })}>지정</button>}>
        <select className="input" aria-label="담당자" value={modal.v} onChange={(e) => setModal({ ...modal, v: e.target.value })}><option value="">선택</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <div className="small muted mt-8">업무가 이미 등록되어 있으면 그 업무의 담당자도 함께 바뀝니다. 알림·메일은 보내지 않습니다.</div>
      </Modal>}
      {modal?.kind === 'siteReq' && <Modal title="사업장별 조치요청" onClose={() => setModal(null)} footer={<button className="btn primary" disabled={!modal.v?.length || !!busy} onClick={async () => { if (await store.confirm(`선택한 사업장 ${modal.v.length}곳에 조치요청 업무를 배정합니다(앱 내 알림만, 이메일·문자 없음). 진행할까요?`, { ok: '확인 후 요청' })) act('siteReq', { siteIds: modal.v, confirm: true }); }}>조치요청</button>}>
        <div className="small muted mb-8">추천 업무를 본사 공통 업무로 등록(이미 있으면 재사용)한 뒤 선택한 사업장별 이행 업무를 만듭니다. 같은 사업장은 한 번만 배정됩니다.</div>
        <div className="site-picks">{store.sites.filter((s) => s.data.active !== false && !s.demo).map((s) => <label key={s.id} className="row small" style={{ gap: 6 }}><input type="checkbox" checked={modal.v.includes(s.id)} onChange={(e) => setModal({ ...modal, v: e.target.checked ? [...modal.v, s.id] : modal.v.filter((x) => x !== s.id) })} />{s.data.name} <span className="muted">{s.data.industry}</span></label>)}</div>
        {!store.sites.length && <div className="small muted">등록된 사업장이 없습니다(당사 기준정보 → 사업장).</div>}
      </Modal>}
      {modal?.kind === 'draft' && <Modal title="공문 초안(검토 전)" onClose={() => setModal(null)} footer={<button className="btn primary" onClick={async () => { try { await navigator.clipboard.writeText(modal.v); store.toast('복사했습니다.'); } catch { store.toast('복사하지 못했습니다. 직접 선택해 복사하세요.', 'error'); } }}>복사</button>}>
        <textarea className="input" rows={18} value={modal.v} onChange={(e) => setModal({ ...modal, v: e.target.value })} aria-label="공문 초안" />
        <div className="small muted mt-8">저장된 분석 결과로 만든 초안입니다. 시스템은 공문·메일을 발송하지 않습니다.</div>
      </Modal>}
      {modal?.kind === 'notice' && <Modal title="사내 공지 초안(검토 전)" onClose={() => setModal(null)} footer={<button className="btn primary" onClick={async () => { try { await navigator.clipboard.writeText(modal.v); store.toast('복사했습니다.'); } catch { store.toast('복사하지 못했습니다. 직접 선택해 복사하세요.', 'error'); } }}>복사</button>}>
        <textarea className="input" rows={16} value={modal.v} onChange={(e) => setModal({ ...modal, v: e.target.value })} aria-label="공지 초안" />
        <div className="small muted mt-8">시스템은 공지를 게시하거나 발송하지 않습니다. 복사해 사내 게시판 등에 직접 올리세요.</div>
      </Modal>}
      {modal?.kind === 'link' && <Modal title="기존 자료와 연결" onClose={() => setModal(null)} footer={<button className="btn primary" disabled={!modal.v || !!busy} onClick={() => { const t = store.records.find((x) => !x.deletedAt && (x.code === modal.v.trim() || String(x.id) === modal.v.trim())); if (!t) { store.toast('해당 관리번호의 자료가 없습니다.', 'error'); return; } act('link', { linkId: t.id }); }}>연결</button>}>
        <input className="input" placeholder="관리번호(예: TSK-2026-0001) 또는 자료 번호" value={modal.v} onChange={(e) => setModal({ ...modal, v: e.target.value })} aria-label="연결할 관리번호" />
        <div className="small muted mt-8">이미 등록된 업무·점검표·교육자료 등과 연결만 합니다(새 자료를 만들지 않음).</div>
      </Modal>}
      {modal?.kind === 'confirm' && <Modal title="담당자 확정" onClose={() => setModal(null)} footer={<button className="btn primary" disabled={!!busy} onClick={() => act('confirm', { legal: modal.legal, p: modal.p, companyDue: modal.companyDue, note: modal.note || '' })} data-testid="rec-confirm-save">확정 저장</button>}>
        <label className="small">법적 구분<select className="input" value={modal.legal} onChange={(e) => setModal({ ...modal, legal: e.target.value })} aria-label="법적 구분">{REC_LEGAL.map((x) => <option key={x}>{x}</option>)}</select></label>
        <div className="small muted mb-8">{LEGAL_HELP[modal.legal]}</div>
        <label className="small">대응 우선순위<select className="input" value={modal.p} onChange={(e) => setModal({ ...modal, p: e.target.value })} aria-label="대응 우선순위">{Object.entries(REC_P).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label className="small mt-8">회사 목표기한<input type="date" className="input" value={modal.companyDue} onChange={(e) => setModal({ ...modal, companyDue: e.target.value })} aria-label="회사 목표기한" /></label>
        <textarea className="input mt-8" rows={2} placeholder="확정 사유(선택)" value={modal.note || ''} onChange={(e) => setModal({ ...modal, note: e.target.value })} aria-label="확정 사유" />
        <div className="small muted mt-8">확정값은 AI 추정값과 구분해 저장되고 변경 이력에 남습니다. 법정기한은 공식 원문 값만 표시하며 여기서 입력하지 않습니다.</div>
      </Modal>}
      {modal?.kind === 'feedback' && <Modal title="AI 결과 평가" onClose={() => setModal(null)}>
        <p>내부 평가만 저장하며 업무 상태는 바뀌지 않습니다.</p>
        <select className="input" aria-label="분석 품질" value={modal.rating||''} onChange={e=>setModal({...modal,rating:e.target.value})}><option value="">평가 선택</option>{qualityOptions.map(x=><option key={x}>{x}</option>)}</select>
        <textarea className="input" rows={3} placeholder="의견(선택) — 예: 당사 공정과 맞지 않음, 근거 조문 확인 필요" value={modal.v} onChange={(e) => setModal({ ...modal, v: e.target.value })} aria-label="평가 의견" />
        <button className="btn primary" disabled={!!busy||!modal.rating} onClick={()=>act('feedback',{rating:modal.rating,note:modal.v})}>평가 저장</button>
        <div className="small muted mt-8">평가는 AI 분석 품질 점검용으로만 저장되며 외부로 보내지 않습니다.</div>
      </Modal>}
      {modal?.kind === 'calendar' && <Modal title="캘린더 등록" onClose={() => setModal(null)} footer={<button className="btn primary" disabled={!modal.v || !!busy} onClick={() => act('calendar', { date: modal.v })}>등록</button>}>
        <input type="date" className="input" aria-label="일자" value={modal.v} onChange={(e) => setModal({ ...modal, v: e.target.value })} />
      </Modal>}
      {modal?.kind === 'snooze' && <Modal title="나중에 알림" onClose={() => setModal(null)} footer={<button className="btn primary" disabled={!!busy || !modal.v} onClick={() => act('snooze', { date: modal.v })}>저장</button>}>
        <input type="date" className="input" aria-label="다시 알릴 날짜" value={modal.v} onChange={(e) => setModal({ ...modal, v: e.target.value })} />
        <div className="small muted mt-8">이 날짜까지 'AI 업무총괄센터'에서 숨깁니다. 처리 상태는 바뀌지 않습니다.</div>
      </Modal>}
      {['done', 'complete', 'na', 'hold'].includes(modal?.kind) && <Modal title={REC_ACTIONS[modal.kind]} onClose={() => setModal(null)} footer={<button className="btn primary" disabled={!!busy || (modal.kind === 'na' && !modal.v.trim())} onClick={() => act(modal.kind, { note: modal.v })}>저장</button>}>
        <textarea className="input" rows={3} placeholder={modal.kind === 'na' ? '해당 없음 사유(필수)' : '메모(선택)'} value={modal.v} onChange={(e) => setModal({ ...modal, v: e.target.value })} aria-label="메모" />
        <div className="small muted mt-8">처리 기록은 원본 자료의 변경 이력에 남습니다. '미처리로 되돌리기'로 다시 열 수 있습니다.</div>
      </Modal>}
    </Modal>
  );
}

// 브리핑·대시보드에서 쓰는 카드: 기본값 '전체 미처리 추천'
export function RecBriefCard({ title = 'AI 추천 후속조치', limit = 8, testid = 'rec-brief' }) {
  const store = useStore();
  const today = kstToday();
  const [p, setP] = useState({ period: 'open', from: '', to: '' });
  const [open, setOpen] = useState(null);
  const { recs, stats } = useRecs();
  const [st] = useCollectStatus();
  const env = useRecEnv(st);
  const list = useMemo(() => filterRecs(recs, p, today), [recs, p, today]);
  const reasons = list.length ? [] : emptyReasons({ recs, stats, filtered: list, period: p.period, env });
  return (
    <div className="card" data-testid={testid}>
      <div className="card-h"><h2>{title}</h2><CountLine list={list} /></div>
      <div className="card-b tight">
        <div className="row" style={{ padding: '6px 16px 0', gap: 8, flexWrap: 'wrap' }}>
          <PeriodPicker value={p.period} from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })} />
          <Link className="small" to={recLink(p.period, p.period === 'custom' ? { from: p.from, to: p.to } : {})}>전체 보기 →</Link>
        </div>
        <div className="small muted" style={{ padding: '4px 16px 0' }}>AI 제안·규칙 기반 추천(검토 전) — 처리 전까지 날짜와 관계없이 '전체 미처리'에 남습니다.</div>
        {list.length ? <RecList list={list} onOpen={setOpen} limit={limit} /> : <EmptyReasons reasons={reasons} />}
      </div>
      {open && <RecDetail r={recs.find((x) => x.key === open.key) || open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Section({ title, list, onOpen, empty, testid, more }) {
  return (
    <div className="card" data-testid={testid}>
      <div className="card-h"><h2>{title}</h2><span className="small muted">{list.length}건{more ? <> · <a href={more} onClick={(e) => { e.preventDefault(); navigate(more); }}>목록 →</a></> : null}</span></div>
      <div className="card-b tight">{list.length ? <RecList list={list} onOpen={onOpen} limit={5} compact /> : <div className="empty" style={{ padding: 14 }}>{empty}</div>}</div>
    </div>
  );
}

export function RecsPage() {
  const store = useStore();
  const { query } = useRoute();
  const today = kstToday();
  const { recs, stats } = useRecs();
  const [st] = useCollectStatus();
  const env = useRecEnv(st);
  const period = REC_PERIODS.some(([k]) => k === query.period) ? query.period : 'open';
  const f = { period, from: query.from || '', to: query.to || '', status: query.status || '', cat: query.cat || '', source: query.source || '', q: query.q || '', p: query.p || '', legal: query.legal || '', due: query.due || '' };
  const list = useMemo(() => filterRecs(recs, f, today), [recs, today, f.period, f.from, f.to, f.status, f.cat, f.source, f.q, f.p, f.legal, f.due]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = useMemo(() => recSummary(recs, today), [recs, today]);
  const [limit, setLimit] = useState(50);
  const openRec = recs.find((x) => x.key === query.key) || null;
  const onOpen = (r) => setQuery({ key: r.key });
  const opens = recs.filter(isOpenRec);
  const weekEnd = addDays(weekStart(today), 6);
  const S = {
    now: opens.filter((r) => r.priority === '긴급'),
    today: opens.filter((r) => r.dueAt && r.dueAt <= today),
    week: opens.filter((r) => r.dueAt && r.dueAt > today && r.dueAt <= weekEnd),
    company: opens.filter((r) => r.cats.includes('회사 차원 대응사항')),
    law: opens.filter((r) => r.cats.includes('법령 개정 대응') && /시행/.test(`${r.dueBasis} ${r.reason}`)).sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt))),
  };
  const bySite = useMemo(() => {
    const m = new Map();
    for (const r of opens.filter((x) => x.cats.includes('사업장 담당자 업무') || x.cats.includes('안전점검 관련 업무'))) for (const s of r.sites.length ? r.sites : ['대상 사업장 미지정']) m.set(s, [...(m.get(s) || []), r]);
    return [...m.entries()].sort((a, b) => (a[0] === '대상 사업장 미지정') - (b[0] === '대상 사업장 미지정') || b[1].length - a[1].length);
  }, [recs]); // eslint-disable-line react-hooks/exhaustive-deps
  const reasons = list.length ? [] : emptyReasons({ recs, stats, filtered: list, period, env });
  const set = (x) => setQuery({ ...x, key: undefined });
  if (store.isSiteUser) return <div className="card"><div className="card-b">본사 담당자 전용 화면입니다. 배정된 업무는 '업무 및 후속조치 관리'에서 확인하세요.</div></div>;
  return (
    <div>
      <PageHead crumb="01. 통합 대시보드" title="AI 업무 대응센터" desc="자동수집 AI 분석·법령 변경 분석·당사 영향 분석·재해사례·사내 문서 대조·심사 일정의 저장된 결과에서 당사가 조치할 항목만 모았습니다(재분석 없음). 우선순위(P1~P4)와 법적 구분은 서로 다른 기준이며, AI 추정값은 담당자가 확정하기 전까지 초안입니다.">
        <Link className="btn" to="/briefing">중요 정보 브리핑</Link>
      </PageHead>
      <div className="kpis mb-16">
        {[['전체 미처리', opens.length, recLink('open')], ['즉시 확인', S.now.length, null], ['기한 도래·경과', S.today.length, null], ['이번 주 준비', S.week.length, null], ['오늘 생성', recs.filter((r) => r.aiDate === today).length, recLink('today')], ['처리 완료', recs.filter((r) => !isOpenRec(r)).length, recLink('all', { status: '검토 완료' })]].map(([k, v, to]) => (
          <button key={k} className={`kpi ${v && k !== '처리 완료' ? 'warn' : ''}`} onClick={() => to && navigate(to)} data-testid={`rec-kpi-${k}`}><div className="k">{k}</div><div className="v">{v}<small>건</small></div></button>
        ))}
      </div>
      <div className="card mb-16" data-testid="rec-summary">
        <div className="card-h"><h2>중요 업무 통합 보기</h2><span className="small muted">미처리 {sum.open}건 · 숫자를 누르면 아래 목록이 그 조건으로 바뀝니다</span></div>
        <div className="card-b">
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {Object.entries(REC_P).map(([k, v]) => <button key={k} className={`btn sm ${f.p === k ? 'primary' : ''}`} onClick={() => set({ period: 'open', p: f.p === k ? undefined : k })} title={v.help} data-testid={`rec-sum-${k}`}>{v.label} <b>{sum.byP[k]}</b></button>)}
          </div>
          <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
            {REC_LEGAL.filter((k) => sum.byLegal[k] || f.legal === k).map((k) => <button key={k} className={`btn sm ${f.legal === k ? 'primary' : ''}`} onClick={() => set({ period: 'open', legal: f.legal === k ? undefined : k })} title={LEGAL_HELP[k]} data-testid={`rec-sum-legal-${k}`}>{k} <b>{sum.byLegal[k]}</b></button>)}
          </div>
          <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
            {DUE_FILTERS.map(([k, l]) => { const n = { overdue: sum.overdue, '7d': sum.due7, legal30: sum.legalSoon, changed: sum.changed }[k]; return <button key={k} className={`btn sm ${f.due === k ? 'primary' : ''} ${n && k !== '7d' ? 'warn' : ''}`} onClick={() => set({ period: 'open', due: f.due === k ? undefined : k })} data-testid={`rec-sum-due-${k}`}>{l} <b>{n}</b></button>; })}
            <span className="small muted">담당자 미확정 {sum.unconfirmed}건 · 경영진 보고 항목 {sum.exec}건</span>
          </div>
        </div>
      </div>
      <div className="grid g3 mb-16">
        <p className="small muted">추천은 제안 단위입니다. 업무 등록·조치 요청 이후의 실제 이행 완료는 업무관리에서 확인합니다.</p>
        <Section testid="rec-sec-now" title="지금 즉시 확인해야 하는 사항" list={S.now} onOpen={onOpen} empty="긴급 미처리 추천 없음" />
        <Section testid="rec-sec-today" title="오늘 해야 할 업무" list={S.today} onOpen={onOpen} empty="오늘까지 기한인 미처리 추천 없음" />
        <Section testid="rec-sec-week" title="이번 주 준비해야 할 업무" list={S.week} onOpen={onOpen} empty={`이번 주(~${fmtDate(weekEnd)}) 기한 추천 없음`} />
        <Section testid="rec-sec-company" title="회사 차원의 대응사항" list={S.company} onOpen={onOpen} empty="회사 차원 대응 추천 없음" more={recLink('open', { cat: '회사 차원 대응사항' })} />
        <div className="card" data-testid="rec-sec-site"><div className="card-h"><h2>사업장별 점검 필요사항</h2><span className="small muted">{bySite.length}곳</span></div>
          <div className="card-b tight">{bySite.length ? <ul className="wlist">{bySite.slice(0, 6).map(([s, l]) => <li key={s} onClick={() => navigate(recLink('open', { q: s === '대상 사업장 미지정' ? '' : s, cat: '사업장 담당자 업무' }))}><div className="wt"><div className="t">{s}</div><div className="small muted">{l.slice(0, 2).map((r) => r.title).join(' / ')}</div></div><div className="wm"><Badge cls="orange">{l.length}건</Badge></div></li>)}</ul> : <div className="empty" style={{ padding: 14 }}>사업장 점검 추천 없음</div>}</div></div>
        <Section testid="rec-sec-law" title="법령 시행 전 준비사항" list={S.law} onOpen={onOpen} empty="시행 예정 법령 준비 추천 없음" more={recLink('open', { cat: '법령 개정 대응' })} />
      </div>
      <div className="card" data-testid="rec-list">
        <div className="card-h"><h2>추천 업무 목록 — {periodLabel(period)}</h2><CountLine list={list} /></div>
        <div className="card-b">
          <div className="row mb-8" style={{ gap: 8, flexWrap: 'wrap' }}>
            <PeriodPicker value={period} from={f.from} to={f.to} onChange={(x) => set(x)} />
            <select className="input sm" aria-label="진행상태" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">{period === 'open' ? '미처리(담당자 지정 포함)' : '전체 상태'}</option><option value="open">미처리 전체</option><option value="all">전체 상태</option>{REC_STATUS.map((x) => <option key={x}>{x}</option>)}</select>
            <select className="input sm" aria-label="대응 우선순위" value={f.p} onChange={(e) => set({ p: e.target.value || undefined })}><option value="">전체 우선순위</option>{Object.entries(REC_P).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
            <select className="input sm" aria-label="법적 구분" value={f.legal} onChange={(e) => set({ legal: e.target.value || undefined })}><option value="">전체 법적 구분</option>{REC_LEGAL.map((x) => <option key={x}>{x}</option>)}</select>
            <select className="input sm" aria-label="기한" value={f.due} onChange={(e) => set({ due: e.target.value || undefined })}><option value="">전체 기한</option>{DUE_FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            {(f.p || f.legal || f.due || f.cat || f.source || f.q || f.status) && <button className="btn sm" onClick={() => set({ p: undefined, legal: undefined, due: undefined, cat: undefined, source: undefined, q: undefined, status: undefined })} data-testid="rec-filter-reset">조건 초기화</button>}
            <select className="input sm" aria-label="업무 구분" value={f.cat} onChange={(e) => set({ cat: e.target.value })}><option value="">전체 구분</option>{REC_CATS.map((x) => <option key={x}>{x}</option>)}</select>
            <select className="input sm" aria-label="분석 출처" value={f.source} onChange={(e) => set({ source: e.target.value })}><option value="">전체 분석 출처</option>{REC_SOURCES.map((x) => <option key={x}>{x}</option>)}</select>
            <input className="input sm" placeholder="검색(업무명·자료 제목·사업장)" defaultValue={f.q} onKeyDown={(e) => { if (e.key === 'Enter') set({ q: e.target.value }); }} aria-label="검색" />
          </div>
          <div className="small muted mb-8">기준일: 추천이 만들어진 날(AI 분석일, 규칙 기반은 기준 자료 변경일). 어제 수집해 오늘 분석된 자료는 '오늘 생성된 추천'에 포함됩니다.</div>
          {list.length ? <><div className="tight"><RecList list={list} onOpen={onOpen} limit={limit} /></div>{list.length > limit && <button className="btn sm mt-8" onClick={() => setLimit(limit + 100)}>더 보기 ({list.length - limit}건)</button>}</> : <EmptyReasons reasons={reasons} />}
        </div>
      </div>
      <details className="card mt-16" open={query.tab === 'check'} data-testid="rec-check">
        <summary className="card-h"><h2>데이터 점검(소급 반영 결과)</h2></summary>
        <div className="card-b small">
          <div>분석 결과가 있는 자료: {stats.analyzed}건 · 선별 제외(관련성 낮음·제외 처리·미적용 결정 등): {stats.filtered}건 · 추천 업무: {recs.length}건(자료 {recCounts(recs).sources}건)</div>
          <div>출처별: {REC_SOURCES.map((s) => `${s} ${recs.filter((r) => r.source === s).length}`).join(' · ')}</div>
          <div>기존 처리 기록에서 소급: 추천 과제 확정·제외 {recs.filter((r) => r.from === 'aiSuggestions').length}건, 파생 업무 {recs.filter((r) => r.from === 'origin').length}건, 법령 검토 최종 완료 {recs.filter((r) => r.from === 'workflow').length}건 · 이 화면에서 저장한 처리 {recs.filter((r) => r.from === 'saved').length}건</div>
          <div>연결 오류: {stats.linkErrors.length ? <ul className="plain">{stats.linkErrors.slice(0, 20).map((x, i) => <li key={i}>{x.code} — {x.why}</li>)}</ul> : '없음'}</div>
          <div className="muted mt-8">이 점검은 브라우저에 이미 받은 자료로 계산합니다(추가 Firestore 조회·Gemini 호출 없음).</div>
        </div>
      </details>
      {openRec && <RecDetail r={openRec} onClose={() => setQuery({ key: undefined })} />}
    </div>
  );
}
