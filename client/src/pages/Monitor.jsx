// 자동 정보 모니터링 화면: 자동 정보 수집함, 수집 자료 상세(AI 분석), 중요 정보 브리핑, 대시보드 위젯, 수집처 상태, 키워드·AI 설정
import { briefDelta } from '@shared/briefDelta.js';
import { availableLabel } from '@shared/aiAvailable.js';
import { methodType, AutomationBadge } from '../components/sourceMeta.jsx';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore, useRoute, navigate, setQuery } from '../store.jsx';
import { api } from '../api.js';
import { nextEffective, fmtDate, fmtDateTime, kstToday, kstDate, addDays, weekStart, daysBetween, dday, entityPath, OPT } from '../util.js';
import { Badge, Empty, PageHead, Spinner, Tabs, Link, Modal, TagInput } from '../components/ui.jsx';
import { HistoryPanel, LinkedList, RelationNote } from '../components/Panels.jsx';
import { RecBriefCard, useRecs, recLink } from './Recs.jsx';
import { recCounts, isOpenRec } from '@shared/recs.js';
import { aiStateOf, aiStateCounts } from '@shared/aiState.js';
const PENDING_AI = ['wait', 'quota', 'setup', 'changed'];
import { sourceHealth, healthSummary, SOURCE_HEALTH } from '@shared/sourceHealth.js';
import { FOCUS } from '@shared/collectDiag.js';

const LAW_CATS = ['법령 변경', '입법·행정예고', '고시·지침'];
const PRI = { 긴급: 4, 중요: 3, 일반: 2, 참고: 1 };
const U = (v) => v || '미확인';
const isPendingReview = (r) => ['검토 대기', '신규'].includes(r.data.status);

// 서버 수집·AI 상태 (값이 아닌 설정 여부만)
export function useCollectStatus() {
  const store = useStore();
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  // 사업장 계정은 수집 상태 API 권한이 없음 — 호출하지 않음(3.5-B)
  const load = useCallback(async () => { if (store.isSiteUser) { setErr('사업장 계정은 수집 상태를 볼 수 없습니다.'); return; } try { setSt(await api.get('/api/collect/status')); setErr(''); } catch (e) { setErr(e.message); } }, [store.isSiteUser]);
  useEffect(() => { load(); }, [load]);
  return [st, load, err];
}

export function useCollectActions(reload) {
  const store = useStore();
  const [busy, setBusy] = useState('');
  const runAll = async () => {
    setBusy('collect');
    store.toast('전체 수집을 시작했습니다. 수집처 수에 따라 1~4분 걸릴 수 있습니다.');
    try {
      const r = await api.post('/api/collect/run', {});
      if (r.busy) store.toast(r.message, 'error');
      else {
        const ok = (r.results || []).filter((x) => !x.error); const bad = (r.results || []).filter((x) => x.error);
        const added = ok.reduce((a, x) => a + (x.added || 0), 0); const changed = ok.reduce((a, x) => a + (x.changed || 0), 0);
        store.toast(`수집 완료: 성공 ${ok.length}곳 · 실패 ${bad.length}곳 · 신규 ${added}건 · 변경 ${changed}건${r.pending?.length ? ` · 시간 제한으로 ${r.pending.length}곳은 다음 실행에서 처리` : ''}`, bad.length ? 'error' : 'ok');
      }
      await store.sync(); reload?.();
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy('');
  };
  const runAi = async (max) => {
    setBusy('ai');
    try {
      const r = await api.post('/api/ai/queue/run', max ? { max } : {});
      store.toast(`AI 분석 ${r.analyzed || 0}건 완료${r.reused ? ` · 기존 결과 재사용 ${r.reused}건` : ''}${r.failed ? ` · 실패 ${r.failed}건` : ''}${r.stoppedBy ? ` — ${r.stoppedBy}` : ''}${r.availableAt ? ` (다음 사용 가능 ${availableLabel(r.availableAt)})` : ''}`, r.analyzed || r.reused ? 'ok' : 'error');
      await store.sync(); reload?.();
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy('');
  };
  return { busy, runAll, runAi };
}

function StatusLine({ st }) {
  if (!st) return null;
  const ai = st.ai || {};
  const today = ai.usage?.today || {};
  return (
    <div className="notice info mb-16">
      <div>
        <b>마지막 자동 수집</b> {st.meta?.lastRunAt ? `${fmtDateTime(st.meta.lastRunAt)} (${st.meta.lastTrigger === 'cron' ? '정기' : '수동'})` : '아직 없음'}
        {' · '}<b>다음 정기 수집</b> {st.meta?.nextCronAt ? fmtDateTime(st.meta.nextCronAt) : '-'}
        {' · '}<b>AI 분석</b> {!ai.enabled ? <Badge cls="gray">미연동</Badge> : !ai.autoEnabled ? <Badge cls="gray">자동 분석 꺼짐</Badge> : <>오늘 자동 {today.auto || 0}/{ai.dailyLimit}건 · 대기 {ai.waiting}건</>}
        {ai.usage?.blockedUntil && ai.usage.blockedUntil > new Date().toISOString() && <> · <Badge cls="orange">무료 사용량 초과 — {fmtDateTime(ai.usage.blockedUntil)}까지 대기</Badge></>}
        {ai.completed === 0 && (ai.waiting || ai.ineligible || ai.failed) > 0 && (
          <div className="small mt-4">수집함 분석 완료 0건 · 대기 {ai.waiting}건 · 미대상 {ai.ineligible}건 · 실패 {ai.failed}건.
            {!ai.enabled ? ' AI 연결을 확인하세요.' : !ai.autoEnabled ? ' 일반 및 자동 모니터링 설정에서 자동 분석 허용 여부를 확인하세요.' :
              (today.auto || 0) >= ai.dailyLimit ? ' 오늘 자동 분석 한도에 도달했습니다.' :
              ' 법령·신규·누적을 번갈아 처리합니다. 미대상 자료는 관련성 및 원문 유무를 확인하세요.'}
          </div>
        )}
        <div className="small muted mt-4">{st.schedule}</div>
      </div>
    </div>
  );
}

// ───────── 자동 정보 수집함 ─────────
const TABS = [
  { key: 'today', label: '오늘 신규', f: (r, t) => (r.data.collectedAt || kstDate(r.createdAt)) === t && r.data.status !== '제외' },
  { key: 'important', label: '중요', f: (r) => r.data.important && r.data.status !== '제외' },
  { key: 'law', label: '법령 변경', f: (r) => LAW_CATS.includes(r.data.category) && r.data.status !== '제외' },
  { key: 'incident', label: '재해사례', f: (r) => r.data.category === '재해사례' && r.data.status !== '제외' },
  { key: 'aiwait', label: 'AI 분석 대기', f: (r) => PENDING_AI.includes(aiStateOf(r.data)) },
  { key: 'aifail', label: 'AI 분석 실패', f: (r) => r.data.aiStatus === '실패' && r.data.status !== '제외' },
  { key: 'aidone', label: 'AI 분석 완료', f: (r) => r.data.aiStatus === '완료' && r.data.status !== '제외' },
  { key: 'pending', label: '검토 대기', f: (r) => isPendingReview(r) },
  { key: 'reviewed', label: '검토 완료', f: (r) => ['검토 완료', '정식 등록'].includes(r.data.status) },
  { key: 'low', label: '관련성 낮음', f: (r) => r.data.relevance === '낮음' && r.data.status !== '제외' },
  { key: 'changed', label: '기존 자료 변경', f: (r) => r.data.changed && r.data.status !== '제외' },
  { key: 'rel', label: '정정·후속·중복 후보', f: (r) => (!!r.data.relKind || !!r.data.correctedBy) && r.data.status !== '제외' }, // 5.5-E
  { key: 'excluded', label: '제외', f: (r) => r.data.status === '제외' },
  { key: 'all', label: '전체', f: () => true },
];

function InboxBadges({ r }) {
  return (
    <span className="row small" style={{ gap: 4, flexWrap: 'wrap' }}>
      {r.data.category && <Badge cls="outline">{r.data.category}</Badge>}
      {r.data.priority && <Badge v={r.data.priority} />}
      {r.data.important && <Badge cls="orange">중요 후보</Badge>}
      {r.data.changed && <Badge cls="indigo">{r.data.changeImportant ? '원문 중요 변경' : '원문 변경'}</Badge>}
      {r.data.relKind === 'correction' && <Badge cls="red">정정 보도</Badge>}
      {r.data.relKind === 'followup' && <Badge cls="blue">후속 보도</Badge>}
      {r.data.relKind === 'duplicate' && <Badge cls="orange">중복 후보</Badge>}
      {r.data.correctedBy && <Badge cls="red">정정 보도 있음</Badge>}
      {r.data.aiStatus === '완료' && <Badge cls="ai">AI 분석(검토 전)</Badge>}
      {r.data.aiStatus === '대기' && <Badge cls="gray">AI 대기</Badge>}
      {r.data.aiStatus === '실패' && <Badge cls="red">AI 실패</Badge>}
      {r.data.relevance === '낮음' && <Badge cls="gray">관련성 낮음</Badge>}
      {r.data.favorite && <Badge cls="blue">★ 즐겨찾기</Badge>}
    </span>
  );
}

function AddUrlModal({ onClose }) {
  const store = useStore();
  const [url, setUrl] = useState(''); const [title, setTitle] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  async function go() {
    setBusy(true); setMsg('');
    try {
      const r = await api.post('/api/inbox/url', { url, title: title || undefined });
      await store.sync();
      if (r.duplicate) store.toast('이미 수집함에 있는 자료입니다.');
      else store.toast('수집함에 추가했습니다.');
      onClose();
      if (r.record) navigate(`/inbox/${r.record.id}`);
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  }
  return (
    <Modal title="URL로 수집 자료 추가" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={busy || !url} onClick={go}>{busy ? '가져오는 중…' : '추가'}</button></>}>
      <p className="small muted">공개 웹페이지 주소를 입력하면 제목·설명을 가져와 자동 정보 수집함에 추가합니다(키워드 분류·중복 확인 포함). 로그인이 필요한 페이지나 내부망 주소는 가져올 수 없습니다.</p>
      <label className="field-block"><span className="lbl">URL</span><input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></label>
      <label className="field-block mt-8"><span className="lbl">제목 (선택 — 자동으로 못 가져올 때 입력)</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      {msg && <div className="notice warn mt-8">{msg}</div>}
    </Modal>
  );
}

// ───────── 기존 수집 자료 소급 분류·메뉴 반영 ─────────
const RK = [['created', '신규 초안'], ['updated', '초안 갱신'], ['linked', '기존 자료 연결'], ['unchanged', '변경 없음'], ['stale', '원문 변경 표시'], ['skipped', '미반영'], ['queued', 'AI 대기열 등록'], ['failed', '실패']];
function ReflectPanel({ onDone }) {
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(null);
  const [hist, setHist] = useState(null);
  const [open, setOpen] = useState(false);
  const load = useCallback(async () => { if (store.isSiteUser) { setHist({ runs: [], meta: {} }); return; } try { setHist(await api.get('/api/collect/reflect-runs')); } catch { setHist({ runs: [], meta: {} }); } }, [store.isSiteUser]);
  useEffect(() => { load(); }, [load]);
  async function run() {
    if (!window.confirm('수집함의 모든 자료를 다시 분류해 02 메뉴(전체 정보·법령·고시·정책·공지·재해사례·기술지침·AI·위험성평가)에 "검토 전 초안"으로 반영합니다.\n이미 연결된 자료는 중복 생성하지 않고, 담당자가 수정·정식 등록한 자료는 덮어쓰지 않습니다. 진행할까요?')) return;
    setBusy(true);
    const sum = {}; let cursor = 0; let rounds = 0;
    try {
      do {
        const r = await api.post('/api/collect/reflect-all', { cursor });
        for (const [k] of RK) sum[k] = (sum[k] || 0) + (r[k] || 0);
        sum.info = (sum.info || 0) + (r.info || 0); sum.incident = (sum.incident || 0) + (r.incident || 0);
        setProg({ ...sum, done: !r.cursor });
        cursor = r.cursor; rounds++;
      } while (cursor && rounds < 20);
      await store.sync(); await load(); onDone?.();
      store.toast(`소급 반영 완료 — 정보 ${sum.info || 0}건·재해사례 ${sum.incident || 0}건 반영/연결`);
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy(false);
  }
  const last = hist?.meta?.lastRun;
  return (
    <div className="card">
      <div className="card-h"><h2>수집 자료 → 02 메뉴 자동 반영</h2>
        <div className="row">
          <button className="btn sm" onClick={() => setOpen(!open)}>{open ? '이력 닫기' : `실행 이력${hist?.runs?.length ? ` (${hist.runs.length})` : ''}`}</button>
          {store.canEdit && <button className="btn sm primary" disabled={busy} onClick={run}>{busy ? <><Spinner /> 반영 중…</> : '기존 수집 자료 소급 반영'}</button>}
        </div>
      </div>
      <div className="card-b small">
        <div className="muted">새로 수집되거나 AI 분석이 끝난 자료는 자동으로 분류되어 해당 메뉴에 <b>“자동 반영(검토 전 초안)”</b>으로 표시됩니다. 원문·수집 상태·분석 이력은 이 수집함에 그대로 남고, 같은 자료는 여러 메뉴에 보이더라도 원본 레코드와 관리번호는 하나입니다. 담당자가 “검토 완료 — 정식 등록”을 눌러야 확정 자료가 됩니다.</div>
        {prog && <div className="mt-8">{prog.done ? '완료' : <><Spinner /> 진행 중</>} — {RK.map(([k, l]) => `${l} ${prog[k] || 0}`).join(' · ')}</div>}
        {!prog && last && <div className="mt-8">마지막 실행 {fmtDateTime(last.at)}{hist.meta.doneAt ? '' : ' (일부 진행 — 다음 정기 작업에서 이어서 처리)'} — {RK.map(([k, l]) => `${l} ${last[k] || 0}`).join(' · ')}</div>}
        {open && (hist?.runs?.length ? (
          <table className="tbl mt-8"><thead><tr><th>실행 시각</th><th>범위</th><th>결과</th><th>오류</th></tr></thead>
            <tbody>{hist.runs.map((r) => <tr key={r.id}><td className="nowrap">{fmtDateTime(r.at)}{r.by ? '' : ' (정기)'}</td><td className="nowrap">{r.cursorFrom}→{r.cursorTo}{r.done ? '' : ' (계속)'}</td><td>{RK.filter(([k]) => r[k]).map(([k, l]) => `${l} ${r[k]}`).join(' · ') || '-'}</td><td>{r.errors?.length ? r.errors.map((e) => `#${e.id}: ${e.error}`).join(' / ') : '-'}</td></tr>)}</tbody></table>
        ) : <div className="muted mt-8">실행 이력이 없습니다.</div>)}
      </div>
    </div>
  );
}

function ReflectCell({ r }) {
  const store = useStore();
  const id = r.data.infoId || r.data.incidentId;
  const t = id && store.get(id);
  if (t && !t.deletedAt) return <Link className="btn xs" to={entityPath(t)} title={r.data.reflect?.state || ''}>{t.type === 'incident' ? '재해사례' : '정보'}{t.data.draftState === '자동 반영(검토 전 초안)' ? '(초안)' : ''}</Link>;
  if (r.data.reflect?.state === '미반영') return <span className="small muted" title={r.data.reflect.reason || ''}>미반영</span>;
  return null;
}

export function InboxPage() {
  const store = useStore();
  const { query } = useRoute();
  const today = kstToday();
  const tab = query.tab || 'pending';
  const [st, reload] = useCollectStatus();
  const { busy, runAll, runAi } = useCollectActions(reload);
  const [sel, setSel] = useState(new Set());
  const [limit, setLimit] = useState(100);
  const [addUrl, setAddUrl] = useState(false);
  const all = store.list('inbox');
  const t = TABS.find((x) => x.key === tab) || TABS[0];
  const q = (query.q || '').trim().toLowerCase();
  const items = useMemo(() => all.filter((r) => t.f(r, today))
    .filter((r) => !query.source || String(r.data.sourceId) === query.source)
    .filter((r) => !query.category || r.data.category === query.category)
    .filter((r) => !q || `${r.data.title} ${r.data.summary || ''} ${(r.data.tags || []).join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => (tab === 'important' ? (PRI[b.data.priority] || 0) - (PRI[a.data.priority] || 0) : 0) || String(b.data.publishedAt || kstDate(b.createdAt)).localeCompare(String(a.data.publishedAt || kstDate(a.createdAt))) || b.id - a.id),
  [all, t, today, query.source, query.category, q, tab]);
  const counts = useMemo(() => Object.fromEntries(TABS.map((x) => [x.key, all.filter((r) => x.f(r, today)).length])), [all, today]);
  const sources = store.list('source');

  async function bulk(action, value, ids = [...sel]) {
    if (!ids.length) return;
    try {
      const r = await api.post('/api/inbox/bulk', { ids, action, value });
      await store.sync(); setSel(new Set());
      store.toast(action === 'accept' ? `${r.created.length}건을 정식 정보로 등록했습니다.` : `${r.updated}건 처리했습니다.`);
    } catch (e) { store.toast(e.message, 'error'); }
  }
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const shown = items.slice(0, limit);

  return (
    <div>
      <PageHead crumb="02. 산업안전보건 정보 모니터링" title="자동 정보 수집함" desc="공식 RSS·Open API·공개 게시판에서 자동 수집한 자료입니다. 수집 즉시 분류되어 02 메뉴에 '검토 전 초안'으로 반영되고, AI 분석 초안이 함께 연결됩니다. 담당자가 검토 후 정식 등록해야 확정 정보가 됩니다.">
        {store.canEdit && <button className="btn primary" disabled={!!busy} onClick={runAll}>{busy === 'collect' ? <><Spinner /> 수집 중…</> : '지금 전체 수집'}</button>}
        {store.canEdit && st?.ai?.enabled && <button className="btn" disabled={!!busy} onClick={() => runAi(5)} title="대기 중인 자료를 중요도 순으로 최대 5건 분석">{busy === 'ai' ? <><Spinner /> 분석 중…</> : 'AI 분석 실행(5건)'}</button>}
        {store.isAdmin && <button className="btn" onClick={()=>navigate('/ai-center')}>AI 자동 분석 관리센터</button>}
        {store.canEdit && <button className="btn" onClick={() => setAddUrl(true)}>URL로 추가</button>}
        <Link className="btn" to="/briefing">중요 정보 브리핑</Link>
        <Link className="btn" to="/sources">수집처 관리</Link>
      </PageHead>
      <StatusLine st={st} />
      <ReflectPanel />
      <div className="card">
        <Tabs tabs={TABS.map((x) => ({ key: x.key, label: x.label, count: counts[x.key] }))} value={tab} onChange={(k) => { setSel(new Set()); setLimit(100); setQuery({ tab: k }); }} />
        <div className="toolbar">
          <input className="input sm" style={{ width: 220 }} placeholder="제목·내용·태그 검색" defaultValue={query.q || ''} onKeyDown={(e) => { if (e.key === 'Enter') setQuery({ q: e.target.value }); }} aria-label="수집함 검색" />
          <select className="input sm" style={{ width: 'auto' }} value={query.source || ''} onChange={(e) => setQuery({ source: e.target.value })} aria-label="수집처">
            <option value="">전체 수집처</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.data.name}</option>)}
          </select>
          <select className="input sm" style={{ width: 'auto' }} value={query.category || ''} onChange={(e) => setQuery({ category: e.target.value })} aria-label="정보 유형">
            <option value="">전체 유형</option>{OPT.inboxCategories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <div className="grow" />
          {sel.size > 0 && store.canEdit && (
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <b className="small">{sel.size}건 선택</b>
              <button className="btn sm" onClick={() => bulk('review')}>검토 완료</button>
              <button className="btn sm" onClick={() => bulk('accept')}>정식 등록</button>
              <button className="btn sm" onClick={() => bulk('important', true)}>중요 표시</button>
              <button className="btn sm" onClick={() => bulk('favorite', true)}>즐겨찾기</button>
              {st?.ai?.enabled && <button className="btn sm" onClick={() => bulk('queue')}>AI 분석 대기열</button>}
              <select className="input sm" style={{ width: 'auto' }} value="" onChange={(e) => e.target.value && bulk('category', e.target.value)} aria-label="일괄 분류"><option value="">유형 변경…</option>{OPT.inboxCategories.map((c) => <option key={c}>{c}</option>)}</select>
              <select className="input sm" style={{ width: 'auto' }} value="" onChange={(e) => e.target.value && bulk('relevance', e.target.value)} aria-label="관련성 변경"><option value="">관련성…</option>{OPT.relevance.map((c) => <option key={c}>{c}</option>)}</select>
              <button className="btn sm" onClick={() => bulk('exclude')}>제외</button>
              {tab === 'excluded' && <button className="btn sm" onClick={() => bulk('pending')}>검토 대기로 복원</button>}
            </div>
          )}
        </div>
        {!items.length ? <Empty>{tab === 'today' ? '오늘 새로 수집된 자료가 없습니다.' : tab === 'pending' ? '검토 대기 중인 자료가 없습니다. "지금 전체 수집"으로 수집하거나 수집처 설정을 확인하세요.' : '해당 자료가 없습니다.'}</Empty> : (
          <table className="tbl">
            <thead><tr><th className="chk"><input type="checkbox" aria-label="전체 선택" checked={shown.length > 0 && shown.every((r) => sel.has(r.id))} onChange={(e) => setSel(e.target.checked ? new Set(shown.map((r) => r.id)) : new Set())} /></th><th>제목</th><th className="hide-sm">출처</th><th className="hide-sm">게시일</th><th>상태</th><th /></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id} className={sel.has(r.id) ? 'sel' : ''}>
                <td className="chk"><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label="선택" /></td>
                <td className="title-cell">
                  <div className="t-title" onClick={() => navigate(`/inbox/${r.id}`)}>{r.data.title}</div>
                  <InboxBadges r={r} />
                  {r.data.ai?.summary ? <div className="small muted mt-4" style={{ maxWidth: 720 }}>AI 요약(검토 전): {r.data.ai.summary.slice(0, 160)}{r.data.ai.summary.length > 160 ? '…' : ''}</div> : r.data.matchedKeywords?.length ? <div className="small muted mt-4">키워드: {r.data.matchedKeywords.slice(0, 6).join(', ')}</div> : null}
                </td>
                <td className="hide-sm small">{r.data.sourceOrg || store.get(r.data.sourceId)?.data.name || '-'}</td>
                <td className="hide-sm nowrap small">{fmtDate(r.data.publishedAt) || '미확인'}<div className="muted">수집 {fmtDate(r.data.collectedAt || kstDate(r.createdAt))}</div></td>
                <td><Badge v={r.data.status} /></td>
                <td className="nowrap" style={{ textAlign: 'right' }}>
                  {r.data.url && <a className="btn xs" href={r.data.url} target="_blank" rel="noopener noreferrer">원문</a>}{' '}
                  {store.canEdit && isPendingReview(r) && <><button className="btn xs" onClick={() => bulk('review', null, [r.id])}>검토 완료</button> <button className="btn xs" onClick={() => bulk('exclude', null, [r.id])}>제외</button></>}
                  <ReflectCell r={r} />
                </td>
              </tr>))}</tbody>
          </table>
        )}
        {items.length > limit && <div className="card-b" style={{ textAlign: 'center' }}><button className="btn sm" onClick={() => setLimit(limit + 100)}>더 보기 ({items.length - limit}건 남음)</button></div>}
      </div>
      {addUrl && <AddUrlModal onClose={() => setAddUrl(false)} />}
    </div>
  );
}

// ───────── 수집 자료 상세 ─────────
function KV({ k, v }) { return <div className="kv"><div className="k">{k}</div><div className="v">{v}</div></div>; }
function List({ items }) { return items?.length ? <ul style={{ margin: '4px 0 0 18px' }}>{items.map((x, i) => <li key={i}>{typeof x === 'string' ? x : x.title || x.topic || JSON.stringify(x)}</li>)}</ul> : <span className="muted">없음</span>; }

function AiBlock({ rec, onChange }) {
  const store = useStore();
  const ai = rec.data.ai;
  const [previous,setPrevious]=useState(null);
  async function compare(){
    try{
      const {history}=await api.get('/api/records/'+rec.id+'/history');
      const change=history.flatMap(x=>x.changes||[]).find(x=>x.field==='_aiPrevious');
      setPrevious({id:rec.id,reason:change?.to,old:change?JSON.parse(change.from).analysis:null});
    }catch(e){store.toast(e.message,'error')}
  }
  const [busy, setBusy] = useState(false);
  async function analyze() {
    setBusy(true);
    try { const r = await api.post(`/api/inbox/${rec.id}/analyze`, {}); store.patchRecord(r.record); store.toast('AI 분석 초안을 만들었습니다. 원문과 대조해 검토하세요.'); onChange?.(); } catch (e) { store.toast(e.message, 'error'); }
    setBusy(false);
  }
  async function markReviewed(v) {
    try { const r = await api.post(`/api/inbox/${rec.id}/ai-review`, { reviewed: v }); store.patchRecord(r.record); } catch (e) { store.toast(e.message, 'error'); }
  }
  const head = (
    <div className="card-h"><h2>AI 분석</h2>
      <div className="row">
        {ai && <Badge cls={ai.reviewed ? 'green' : 'ai'}>{ai.reviewed ? `담당자 검토 확인 (${ai.reviewedBy || ''})` : 'AI 초안 — 검토 전'}</Badge>}
        {/* 5.5-B AI 미연동이면 누르면 실패하는 버튼 대신 사유 표시 */}
        {store.canEdit && (store.boot?.ai?.enabled
          ? <button className="btn sm" disabled={busy || rec.data.imageOnly} onClick={analyze}>{busy ? <><Spinner /> 분석 중…</> : ai ? '다시 분석' : 'AI 분석'}</button>
          : <span className="small muted" title="GEMINI_API_KEY가 설정되지 않아 AI 분석을 실행할 수 없습니다.">AI 미연동 — 분석 실행 불가</span>)}
      </div>
    </div>
  );
  if (!ai) {
    return <div className="card">{head}<div className="card-b small muted">{rec.data.imageOnly ? '이 자료는 원문 내용이 이미지로 게시되어 AI 분석 대상이 아닙니다. 원문에서 직접 확인하세요.' : rec.data.aiStatus === '대기' ? 'AI 분석 대기열에 있습니다. 07:30·11:30·16:30 정기 분석에서 한도 안에 신규 중요자료와 누적자료를 순환 처리합니다.' : rec.data.aiStatus === '실패' ? `AI 분석 실패: ${rec.data.aiError || ''}` : 'AI 분석 결과가 없습니다.'}</div></div>;
  }
  const ir = ai.industryRelevance || {};
  return (
    <div className="card">
      {head}
      <div className="card-b">
        <div className="notice warn mb-8 small">AI가 공개 원문을 바탕으로 만든 분석 초안입니다. 법적 의무나 확정 사실이 아니며, 원문과 대조해 담당자가 검토한 뒤 활용하세요. 모델: {ai.model || '-'} · {fmtDateTime(ai.at)}{ai.reusedFrom ? ' · 같은 원문의 기존 분석 재사용' : ''}</div>
        <p style={{ whiteSpace: 'pre-wrap' }}>{ai.summary}</p>
        <button className="btn sm" onClick={compare}>이전 분석과 비교</button>
        {previous?.id===rec.id&&(previous.old?<div className="table-wrap"><p>{previous.reason} · 이전 검토 {previous.old.reviewed?'확인':'미확인'}</p>
        <table className="tbl"><thead><tr><th>항목</th><th>이전</th><th>현재</th></tr></thead><tbody>
        {Object.entries({at:'분석일',model:'모델',contentHash:'원문 버전',summary:'요약',importance:'중요도',industryRelevance:'업종',legalObligations:'법적 의무',companyActions:'권장 조치',effectiveAt:'시행일',dueAt:'기한',followups:'추천',evidence:'근거'}).map(([k,label])=><tr key={k}><th>{label}</th>{[previous.old,ai].map((v,i)=><td key={i} style={{overflowWrap:'anywhere'}}>{typeof v[k]==='object'?JSON.stringify(v[k]):v[k]||'—'}</td>)}</tr>)}
        </tbody></table></div>:<p>이전 분석 보관 기록 없음</p>)}
        <div className="kv-grid">
          <KV k="중요도(AI 판단)" v={<><Badge v={ai.importance} /> <span className="small muted">{ai.importanceReason}</span></>} />
          <KV k="산업안전보건 관련성" v={ai.safetyRelevance} />
          <KV k="업종 관련성" v={<span className="small">레미콘 {U(ir['레미콘'])} · 석산 {U(ir['석산'])} · 아스콘 {U(ir['아스콘'])}{ir.reason ? ` — ${ir.reason}` : ''}</span>} />
          <KV k="위험성평가" v={<span className="small">{U(ai.riskAssessment?.need)} · {ai.riskAssessment?.type || '-'}{ai.riskAssessment?.reason ? ` — ${ai.riskAssessment.reason}` : ''}</span>} />
          <KV k="인정·재인정심사 영향" v={<span className="small">{U(ai.certImpact?.impact)}{ai.certImpact?.reason ? ` — ${ai.certImpact.reason}` : ''}</span>} />
        </div>
        <div className="grid g2 mt-8">
          <div><b className="small">법적 의무사항(원문 근거)</b><List items={ai.legalObligations} /></div>
          <div><b className="small">권고·참고사항</b><List items={ai.recommendations} /></div>
          <div><b className="small">회사 업무 적용</b><List items={ai.companyActions} /></div>
          <div><b className="small">후속조치 제안</b><List items={(ai.followups || []).map((f) => `${f.title} (${f.type || ''}${f.priority ? ` · ${f.priority}` : ''})`)} /></div>
          <div><b className="small">교육 주제</b><List items={ai.eduTopics} /></div>
          <div><b className="small">웹툰·포스터·TBM 주제</b><List items={(ai.contentTopics || []).map((c) => `[${c.type}] ${c.topic}`)} /></div>
        </div>
        {ai.incident && (
          <div className="mt-8"><b className="small">재해사례 추출(검토 전)</b>
            <div className="kv-grid small">
              <KV k="발생일" v={U(ai.incident.occurredAt)} /><KV k="업종·작업·설비" v={[ai.incident.industry, ai.incident.work, ai.incident.equipment].filter(Boolean).join(' / ') || '미확인'} />
              <KV k="재해 유형" v={U(ai.incident.accidentType)} /><KV k="원인 확정 여부" v={U(ai.incident.causeStatus)} />
              <KV k="확인된 원인" v={ai.incident.causes || '원문에 원인 미기재'} /><KV k="예방대책" v={U(ai.incident.prevention)} />
              <KV k="당사 유사 설비·작업" v={U(ai.incident.similarWork)} />
            </div>
          </div>
        )}
        <div className="mt-8"><b className="small">근거 문장</b>
          {ai.evidence?.length ? <ul style={{ margin: '4px 0 0 18px' }}>{ai.evidence.map((e, i) => <li key={i} className="small">“{e.quote}” <span className="muted">— {e.about}</span> {e.verified ? <Badge cls="green">원문 확인</Badge> : <Badge cls="orange">원문에서 찾지 못함</Badge>}</li>)}</ul> : <span className="small muted"> 없음</span>}
          {ai.sourceUrl && <div className="small mt-4">공식 원문: <a href={ai.sourceUrl} target="_blank" rel="noopener noreferrer">{ai.sourceUrl}</a></div>}
        </div>
        {store.canEdit && <div className="mt-8"><label className="row small"><input type="checkbox" checked={!!ai.reviewed} onChange={(e) => markReviewed(e.target.checked)} /> 원문과 대조해 AI 분석 내용을 검토했습니다</label></div>}
      </div>
    </div>
  );
}

export function InboxDetail({ id }) {
  const store = useStore();
  const rec = store.get(id);
  const [body, setBody] = useState(null);
  const [showHist, setShowHist] = useState(false);
  useEffect(() => { if (rec) api.get(`/api/inbox/${rec.id}/body`).then((r) => setBody(r.body || '')).catch(() => setBody('')); }, [rec?.id, rec?.data.contentHash]);
  // 5.5-B 방금 수집된 자료(알림 링크 등)는 화면에 아직 없을 수 있어 서버와 한 번 맞춘 뒤 판단한다
  const [checking, setChecking] = useState(!rec);
  useEffect(() => {
    let alive = true;
    Promise.resolve(store.freshen?.(store.get(id) ? 5000 : 0)).catch(() => {}).finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rec && checking) return <Empty>자료를 확인하는 중입니다…</Empty>;
  if (!rec || rec.type !== 'inbox') return <Empty>자료를 찾을 수 없습니다.</Empty>;
  const d = rec.data;
  const src = store.get(d.sourceId);
  async function act(action, value) {
    try { await api.post('/api/inbox/bulk', { ids: [rec.id], action, value }); await store.sync(); store.toast('처리했습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function create(kind) {
    try { const r = await api.post(`/api/inbox/${rec.id}/create`, { kind }); await store.sync(); store.toast('생성했습니다.'); navigate(entityPath(r.record)); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function accept() {
    try { const r = await api.post(`/api/inbox/${rec.id}/accept`, {}); await store.sync(); store.toast('정식 정보로 등록했습니다.'); navigate(`/info/${r.record.id}`); } catch (e) { store.toast(e.message, 'error'); }
  }
  const atts = String(d.attachments || '').split('\n').map((l) => l.split(' | ')).filter((x) => x[1]);
  return (
    <div>
      <PageHead crumb={<><Link to="/inbox">자동 정보 수집함</Link> › {rec.code}</>} title={d.title}>
        {d.url && <a className="btn" href={d.url} target="_blank" rel="noopener noreferrer">원문 보기</a>}
        {store.canEdit && <>
          {isPendingReview(rec) && <button className="btn" onClick={() => act('review')}>검토 완료</button>}
          {!d.infoId ? <button className="btn primary" onClick={accept}>정식 등록</button> : <Link className="btn" to={`/info/${d.infoId}`}>등록된 정보</Link>}
          <button className="btn" onClick={() => act('favorite', !d.favorite)}>{d.favorite ? '★ 즐겨찾기 해제' : '☆ 즐겨찾기'}</button>
          {d.status !== '제외' ? <button className="btn" onClick={() => act('exclude')}>제외</button> : <button className="btn" onClick={() => act('pending')}>검토 대기로 복원</button>}
        </>}
      </PageHead>
      <div className="mb-8"><InboxBadges r={rec} /> <Badge v={d.status} /></div>
      {d.changed && <div className="notice warn mb-16">원문 또는 첨부자료가 이전 수집 이후 변경되었습니다({rec.data.changeCount || 1}회). 아래 "변경 이력"에서 바뀐 내용을 확인하세요.</div>}
      {d.changed && (d.changeImportant || d.lastAttAdded?.length > 0) && <div className="notice danger mb-16 small" data-testid="change-important"><b>중요 변경</b>{d.changeNote ? ` — ${d.changeNote}` : ''}</div>}
      {(d.relKind || d.correctedBy) && <div className="card card-b mb-16"><RelationNote rec={rec} /></div>}
      {store.canEdit && (
        <div className="card mb-16"><div className="card-b row" style={{ flexWrap: 'wrap', gap: 6 }}>
          <b className="small">바로 만들기:</b>
          <button className="btn sm" onClick={() => create('task')}>후속조치 업무</button>
          <button className="btn sm" onClick={() => create('ra')}>위험성평가 검토 과제</button>
          <button className="btn sm" onClick={() => create('content')}>콘텐츠 제작 과제</button>
          {d.category === '재해사례' && <button className="btn sm" onClick={() => create('incident')}>재해사례로 등록</button>}
          {d.lawChangeId && store.get(d.lawChangeId) && <Link className="btn sm" to={`/changes/${d.lawChangeId}`}>자동 생성된 법령 변경사항 보기</Link>}
          {d.created && Object.entries(d.created).map(([k, ids]) => ids.map((x) => store.get(x) && <Link key={x} className="btn sm ghost" to={entityPath(store.get(x))}>{store.get(x).code}</Link>))}
        </div></div>
      )}
      <div className="grid g2">
        <div className="card">
          <div className="card-h"><h2>원문 정보 (자동 수집)</h2></div>
          <div className="card-b">
            <div className="kv-grid">
              <KV k="출처 기관" v={U(d.sourceOrg)} /><KV k="수집처" v={src ? <Link to={`/sources/${src.id}`}>{src.data.name}</Link> : '미확인'} />
              <KV k="정보 유형" v={U(d.category)} /><KV k="게시일" v={U(fmtDate(d.publishedAt))} />
              <KV k="수정일" v={U(fmtDate(d.modifiedAt))} /><KV k="수집일" v={U(fmtDate(d.collectedAt))} />
              <KV k="공포일" v={U(fmtDate(d.promulgatedAt))} /><KV k="시행일" v={U(fmtDate(d.effectiveAt))} />
              {(d.category === '재해사례' || d.occurredAt) && <KV k="사고 발생일" v={U(fmtDate(d.occurredAt))} />}
              <KV k="원문 URL" v={d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer" className="small" style={{ wordBreak: 'break-all' }}>{d.url}</a> : '미확인'} />
            </div>
            {atts.length > 0 && <div className="mt-8"><b className="small">첨부자료</b><ul style={{ margin: '4px 0 0 18px' }}>{atts.map(([n, u], i) => <li key={i} className="small"><a href={u} target="_blank" rel="noopener noreferrer">{n}</a></li>)}</ul></div>}
            <div className="mt-8"><b className="small">원문 내용</b>
              {body === null ? <Spinner /> : <div className="small" style={{ whiteSpace: 'pre-wrap', maxHeight: 420, overflow: 'auto', background: 'var(--surface-2)', padding: 10, borderRadius: 8, marginTop: 4 }}>{body || d.summary || '수집된 본문이 없습니다. 원문에서 확인하세요.'}</div>}
            </div>
          </div>
        </div>
        <div>
          <div className="card mb-16">
            <div className="card-h"><h2>자동 분류 (키워드 규칙)</h2><Badge cls="gray">추정</Badge></div>
            <div className="card-b">
              <div className="kv-grid">
                <KV k="중요도" v={<Badge v={d.priority} />} /><KV k="관련성" v={U(d.relevance)} />
                <KV k="관련 업종" v={(d.industries || []).join(', ') || '미확인'} /><KV k="관련 업무" v={(d.workAreas || []).join(', ') || '미확인'} />
                <KV k="일치 키워드" v={(d.matchedKeywords || []).join(', ') || '없음'} />
              </div>
              {store.canEdit && <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
                <select className="input sm" style={{ width: 'auto' }} value={d.category || ''} onChange={(e) => act('category', e.target.value)} aria-label="정보 유형">{OPT.inboxCategories.map((c) => <option key={c}>{c}</option>)}</select>
                <select className="input sm" style={{ width: 'auto' }} value={d.priority || '일반'} onChange={(e) => act('priority', e.target.value)} aria-label="중요도">{OPT.priority.map((c) => <option key={c}>{c}</option>)}</select>
                <select className="input sm" style={{ width: 'auto' }} value={d.relevance || '미분류'} onChange={(e) => act('relevance', e.target.value)} aria-label="관련성">{OPT.relevance.map((c) => <option key={c}>{c}</option>)}</select>
                <button className="btn sm" onClick={() => act('important', !d.important)}>{d.important ? '중요 후보 해제' : '중요 후보 지정'}</button>
              </div>}
            </div>
          </div>
          <AiBlock rec={rec} />
        </div>
      </div>
      <div className="card mt-16">
        <div className="card-h"><h2>연결 자료</h2></div>
        <div className="card-b"><LinkedList rec={rec} compact emptyText="연결된 자료가 없습니다." /></div>
      </div>
      <div className="card mt-16">
        <div className="card-h"><h2>변경 이력</h2><button className="btn sm" onClick={() => setShowHist(!showHist)}>{showHist ? '접기' : '보기'}</button></div>
        {showHist && <div className="card-b"><HistoryPanel rec={rec} /></div>}
      </div>
    </div>
  );
}

// ───────── 중요 정보 브리핑 ─────────
function periodRange(view, today) {
  if (view === 'week') return [weekStart(today), today, '이번 주'];
  if (view === 'month') return [`${today.slice(0, 7)}-01`, today, '이번 달'];
  return [today, today, '오늘'];
}
function BItem({ r, sub, right }) {
  return <li onClick={() => navigate(entityPath(r))}><div className="wt"><div className="t">{r.data.title || r.data.name}</div>{sub && <div className="small muted">{sub}</div>}</div>{right && <div className="wm">{right}</div>}</li>;
}
function BSection({ title, items, render, note }) {
  return (
    <div className="card">
      <div className="card-h"><h2>{title}</h2><span className="small muted">{items.length}건</span></div>
      <div className="card-b tight">
        {note && <div className="small muted" style={{ padding: '6px 16px 0' }}>{note}</div>}
        {items.length ? <ul className="wlist">{items.slice(0, 8).map(render)}</ul> : <div className="empty" style={{ padding: 18 }}>신규 중요 정보 없음</div>}
      </div>
    </div>
  );
}

export function computeBriefing(store, from, to, today) {
  const inPeriod = (r) => { const d = r.data.collectedAt || kstDate(r.createdAt); return d >= from && d <= to; };
  const inbox = store.list('inbox').filter((r) => r.data.status !== '제외');
  const periodInbox = inbox.filter(inPeriod);
  const byPri = (a, b) => (PRI[b.data.priority] || 0) - (PRI[a.data.priority] || 0) || b.id - a.id;
  const imp = periodInbox.filter((r) => r.data.important || (PRI[r.data.priority] || 0) >= 3 || (PRI[r.data.ai?.importance] || 0) >= 3).sort(byPri);
  const lawInbox = periodInbox.filter((r) => LAW_CATS.includes(r.data.category));
  const lawChanges = store.list('law_change').filter((r) => kstDate(r.createdAt) >= from && kstDate(r.createdAt) <= to);
  const upcoming = store.list('law_change').map((r) => ({ r, d: nextEffective(r, addDays(today, 1)) })).filter((x) => x.d && daysBetween(today, x.d) <= 90).sort((a, b) => a.d.localeCompare(b.d)).map((x) => ({ ...x.r, data: { ...x.r.data, effectiveAt: x.d } }));
  const incidents = periodInbox.filter((r) => r.data.category === '재해사례').sort(byPri);
  const ra = periodInbox.filter((r) => (r.data.workAreas || []).includes('위험성평가') || ['필요', '검토 필요'].includes(r.data.ai?.riskAssessment?.need));
  const cert = periodInbox.filter((r) => (r.data.workAreas || []).includes('인정·재인정심사') || ['있음', '검토 필요'].includes(r.data.ai?.certImpact?.impact));
  const industry = periodInbox.filter((r) => (r.data.industries || []).some((i) => ['레미콘', '석산', '아스콘'].includes(i))).sort(byPri);
  const review = inbox.filter((r) => isPendingReview(r) && (r.data.important || (PRI[r.data.priority] || 0) >= 3)).sort(byPri);
  const followups = periodInbox.flatMap((r) => (r.data.ai?.followups || []).map((f, i) => ({ r, f, i })));
  const topics = periodInbox.flatMap((r) => [...(r.data.ai?.eduTopics || []).map((t) => ({ r, t: `[교육] ${t}` })), ...(r.data.ai?.contentTopics || []).map((c) => ({ r, t: `[${c.type}] ${c.topic}` }))]);
  return { periodInbox, imp, lawInbox, lawChanges, upcoming, incidents, ra, cert, industry, review, followups, topics };
}

// 4.5-K 기간 비교·업무 요약(집계만, AI 없음)
function BriefDeltaCard({ view, from, to, today, label }) {
  const store = useStore();
  const d = useMemo(() => briefDelta((t) => store.scoped(t), { view, from, to, today }), [store.records, view, from, to, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const prevLabel = { day: '전일', week: '전주 같은 구간', month: '전월 같은 구간' }[view];
  const T = (t) => <li key={t.id} onClick={() => navigate(entityPath(t))}><div className="wt"><div className="t">{t.data.title}</div><div className="small muted">{t.data.status} · 기한 {fmtDate(t.data.dueAt || t.data.legalDue) || '-'}</div></div></li>;
  return (
    <div className="card mb-16" data-testid="brief-delta"><div className="card-h"><h2>{label} 변화와 업무</h2><span className="small muted">비교: {prevLabel} ({fmtDate(d.prev[0])}{d.prev[0] !== d.prev[1] ? ` ~ ${fmtDate(d.prev[1])}` : ''})</span></div>
      <div className="card-b">
        <div className="kpis mb-8">{d.metrics.map((m) => <div key={m.label} className="kpi"><div className="k">{m.label}</div><div className="v">{m.cur}</div><div className="small muted">{prevLabel} {m.prev} · {m.diff >= 0 ? '+' : ''}{m.diff}{m.pct != null ? ` (${m.pct >= 0 ? '+' : ''}${m.pct}%)` : m.prev === 0 ? ' (이전 0건 — 증감률 없음)' : ''}</div></div>)}</div>
        <div className="grid g3">
          <div><b className="small">{view === 'day' ? '오늘 처리할 업무' : `${label} 완료 업무`} {view === 'day' ? d.work.today.length : d.work.done.length}건</b><ul className="wlist">{(view === 'day' ? d.work.today : d.work.done).slice(0, 8).map(T)}</ul></div>
          <div><b className="small">미처리 업무 {d.work.open}건 · 기한 초과 {d.work.overdue}건</b><div className="small muted">업무 화면에서 전체 확인</div><Link className="btn xs mt-4" to="/tasks?open=1">미처리 업무</Link></div>
          <div><b className="small">{view === 'month' ? '다음 30일' : '다음 7일'} 업무계획 {d.work.next.length}건</b><ul className="wlist">{d.work.next.slice(0, 8).map(T)}</ul></div>
        </div>
        {view !== 'day' && <div className="small mt-8"><b>교육·점검 추천 근거</b>: {d.hazards.length ? d.hazards.map(([k, n]) => `${k} ${n}건`).join(' · ') + ' — 같은 유형의 TBM·특별점검을 검토하세요(권장).' : '이 기간 재해 유형이 기록된 사고사례가 없습니다.'}</div>}
      </div>
    </div>
  );
}
export function BriefingPage() {
  const store = useStore();
  const { query } = useRoute();
  const today = kstToday();
  const view = query.view || 'day';
  const [from, to, label] = periodRange(view, today);
  const b = useMemo(() => computeBriefing(store, from, to, today), [store, from, to, today]);
  const sub = (r) => `${r.data.sourceOrg || ''} · ${fmtDate(r.data.publishedAt) || '게시일 미확인'}${r.data.aiStatus === '완료' ? ' · AI 분석(검토 전)' : ''}`;
  return (
    <div>
      <PageHead crumb="01. 통합 대시보드" title="중요 정보 브리핑" desc={`${label} (${fmtDate(from)}${from !== to ? ` ~ ${fmtDate(to)}` : ''}) 자동 수집된 정보 ${b.periodInbox.length}건을 바탕으로 정리했습니다. AI 판단과 추천은 검토 전 초안입니다.`}>
        <div className="btn-group">{[['day', '일간'], ['week', '주간'], ['month', '월간']].map(([k, l]) => <button key={k} className={`btn sm ${view === k ? 'on' : ''}`} onClick={() => setQuery({ view: k })}>{l}</button>)}</div>
        {store.canGo('/inbox') && <Link className="btn" to="/inbox">자동 정보 수집함</Link>}
      </PageHead>
      <BriefDeltaCard view={view} from={from} to={to} today={today} label={label} />
      <div className="grid g3">
        <BSection title={`${label}의 핵심 정보`} items={b.imp} render={(r) => <BItem key={r.id} r={r} sub={sub(r)} right={<Badge v={r.data.priority} />} />} />
        <BSection title="신규 법령·고시 변경" items={[...b.lawChanges, ...b.lawInbox.filter((r) => !b.lawChanges.some((c) => c.id === r.data.lawChangeId))]} render={(r) => <BItem key={r.id} r={r} sub={r.type === 'law_change' ? `${r.data.changeType || ''} · ${r.data.lawStatus || ''} · 시행 ${fmtDate(r.data.effectiveAt) || '미확인'}` : `${r.data.category} · ${sub(r)}`} right={r.type === 'law_change' ? <Badge cls="indigo">변경사항</Badge> : r.data.category === '입법·행정예고' ? <Badge cls="gray">예고(미확정)</Badge> : null} />} />
        <BSection title="시행 예정 법령 (90일 이내)" items={b.upcoming} render={(r) => <BItem key={r.id} r={r} sub={`시행 ${fmtDate(r.data.effectiveAt)} · ${r.data.lawStatus || ''}`} right={<Badge cls={daysBetween(today, r.data.effectiveAt) <= 30 ? 'red' : 'orange'}>{dday(r.data.effectiveAt)}</Badge>} />} />
        <BSection title="주요 중대재해" items={b.incidents} render={(r) => <BItem key={r.id} r={r} sub={`발생 ${fmtDate(r.data.occurredAt) || '미확인'} · ${sub(r)}`} />} />
        <BSection title="위험성평가 관련 변경" items={b.ra} render={(r) => <BItem key={r.id} r={r} sub={r.data.ai?.riskAssessment?.reason ? `AI(검토 전): ${r.data.ai.riskAssessment.need} — ${r.data.ai.riskAssessment.reason}` : sub(r)} />} />
        <BSection title="인정·재인정 관련 정보" items={b.cert} render={(r) => <BItem key={r.id} r={r} sub={r.data.ai?.certImpact?.reason ? `AI(검토 전): ${r.data.ai.certImpact.reason}` : sub(r)} />} />
        <BSection title="레미콘·석산·아스콘 업종 이슈" items={b.industry} render={(r) => <BItem key={r.id} r={r} sub={`${(r.data.industries || []).join(', ')} · ${sub(r)}`} />} />
        <BSection title="회사 검토가 필요한 정보" note="검토 대기 상태의 중요 후보(기간 무관)" items={b.review} render={(r) => <BItem key={r.id} r={r} sub={sub(r)} right={<Badge v={r.data.priority} />} />} />
        {store.canGo('/recs') && <RecBriefCard />}
        <BSection title="교육·콘텐츠 제작 주제" note="AI 제안(검토 전)" items={b.topics} render={(x, i) => <li key={`${x.r.id}-${i}`} onClick={() => navigate(`/inbox/${x.r.id}`)}><div className="wt"><div className="t">{x.t}</div><div className="small muted">근거: {x.r.data.title}</div></div></li>} />
      </div>
    </div>
  );
}

// ───────── 대시보드 위젯 ─────────
function MiniWidget({ title, more, children }) {
  return <div className="card"><div className="card-h"><h2>{title}</h2>{more && <a href={more} className="small" onClick={(e) => { e.preventDefault(); navigate(more); }}>전체 보기 →</a>}</div><div className="card-b tight">{children}</div></div>;
}
function MList({ items, render, empty }) {
  return items.length ? <ul className="wlist">{items.map(render)}</ul> : <div className="empty" style={{ padding: 18 }}>{empty}</div>;
}
export function MonitorDashboard() {
  const store = useStore();
  const today = kstToday();
  const [st, reload] = useCollectStatus();
  const { busy, runAll } = useCollectActions(reload);
  const inbox = store.list('inbox').filter((r) => r.data.status !== '제외');
  const todayItems = inbox.filter((r) => (r.data.collectedAt || kstDate(r.createdAt)) === today);
  const weekAgo = addDays(today, -7);
  const recent = inbox.filter((r) => (r.data.collectedAt || kstDate(r.createdAt)) >= weekAgo);
  const statuses = (st?.statuses || []).filter((s) => s.auto && store.get(s.id)?.data.active);
  const okSrc = statuses.filter((s) => s.lastOk === true).length;
  const setupSrc = statuses.filter((s) => s.lastOk === false && s.needsSetup).length;
  const failSrc = statuses.filter((s) => s.lastOk === false && !s.needsSetup).length;
  const byPri = (a, b) => (PRI[b.data.priority] || 0) - (PRI[a.data.priority] || 0) || b.id - a.id;
  const { recs } = useRecs();
  const openRecs = recs.filter(isOpenRec);
  const K = [
    { k: '오늘 신규 정보', v: todayItems.length, to: '/inbox?tab=today' },
    { k: '오늘 중요 정보', v: todayItems.filter((r) => r.data.important).length, to: '/inbox?tab=important', cls: 'warn' },
    { k: '법령·고시 변경', v: recent.filter((r) => LAW_CATS.includes(r.data.category)).length, s: `최근 7일 · 예고(미확정) ${recent.filter((r) => r.data.category === '입법·행정예고').length}건 포함`, to: '/inbox?tab=law' },
    { k: '신규 재해사례', v: recent.filter((r) => r.data.category === '재해사례').length, s: '최근 7일', to: '/inbox?tab=incident' },
    { k: '미검토 수집 정보', v: inbox.filter(isPendingReview).length, to: '/inbox?tab=pending', cls: 'warn' },
    { k: 'AI 분석 완료', v: inbox.filter((r) => r.data.aiStatus === '완료').length, to: '/inbox?tab=aidone' },
    { k: 'AI 분석 대기', v: aiStateCounts(inbox).pending, s: '대기·한도 대기·재분석 필요 · 보류 제외', to: '/inbox?tab=aiwait' },
    { k: '후속조치 필요', v: openRecs.length, s: `전체 미처리 · 자료 ${recCounts(openRecs).sources}건 · 추천 ${openRecs.length}건`, to: recLink('open') },
    { k: '수집처 정상', v: st ? okSrc : '-', to: '/sources', cls: 'good' },
    { k: '수집처 실패', v: st ? failSrc : '-', s: setupSrc ? `추가 설정 필요 ${setupSrc}곳 별도` : '', to: '/sources', cls: failSrc ? 'alert' : '' },
  ];
  const aiBrief = inbox.filter((r) => r.data.ai && (r.data.collectedAt || kstDate(r.createdAt)) >= addDays(today, -3)).sort(byPri).slice(0, 5);
  const lawAlerts = [...store.list('law_change').filter((r) => kstDate(r.createdAt) >= addDays(today, -30)), ...recent.filter((r) => LAW_CATS.includes(r.data.category) && !r.data.lawChangeId)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const industryNews = recent.filter((r) => (r.data.industries || []).some((i) => ['레미콘', '석산', '아스콘'].includes(i))).sort(byPri).slice(0, 6);
  const incidents = inbox.filter((r) => r.data.category === '재해사례').sort((a, b) => String(b.data.publishedAt).localeCompare(String(a.data.publishedAt)) || b.id - a.id).slice(0, 6);

  const topics = recent.flatMap((r) => (r.data.ai?.contentTopics || []).map((c, i) => ({ r, c, i }))).slice(0, 6);
  return (
    <div className="mb-16">
      <div className="row between mb-8" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>자동 정보 모니터링</h2>
        <div className="row small" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="muted">마지막 자동 수집: {st?.meta?.lastRunAt ? fmtDateTime(st.meta.lastRunAt) : st ? '없음' : '확인 중…'}</span>
          {store.canEdit && <button className="btn sm primary" disabled={!!busy} onClick={runAll}>{busy ? <><Spinner /> 수집 중…</> : '지금 전체 수집'}</button>}
          <Link className="btn sm" to="/briefing">중요 정보 브리핑</Link>
        </div>
      </div>
      <div className="kpis">
        {K.map((x) => <button key={x.k} className={`kpi ${x.v ? x.cls || '' : ''}`} onClick={() => navigate(x.to)}><div className="k">{x.k}</div><div className="v">{x.v}<small>{x.v === '-' ? '' : x.k.startsWith('수집처') ? '곳' : '건'}</small></div>{x.s && <div className="s">{x.s}</div>}</button>)}
      </div>
      <div className="grid g3">
        <MiniWidget title="오늘의 AI 브리핑 (검토 전)" more="/briefing">
          <MList items={aiBrief} empty={st?.ai?.enabled ? '최근 AI 분석 결과가 없습니다.' : 'AI 미연동 — 분석 결과 없음'} render={(r) => <li key={r.id} onClick={() => navigate(`/inbox/${r.id}`)}><div className="wt"><div className="t">{r.data.title}</div><div className="small muted">{(r.data.ai.summary || '').slice(0, 90)}</div></div><div className="wm"><Badge v={r.data.ai.importance} /></div></li>} />
        </MiniWidget>
        <MiniWidget title="법령 변경 알림" more="/inbox?tab=law">
          <MList items={lawAlerts} empty="최근 법령 변경 정보가 없습니다." render={(r) => <li key={r.id} onClick={() => navigate(entityPath(r))}><div className="wt"><div className="t">{r.data.title}</div><div className="small muted">{r.type === 'law_change' ? `${r.data.lawStatus || ''} · 시행 ${fmtDate(r.data.effectiveAt) || '미확인'}${nextEffective(r, today) && nextEffective(r, today) !== r.data.effectiveAt ? ` · 다음 시행 ${fmtDate(nextEffective(r, today))}` : ''}` : r.data.category}</div></div>{nextEffective(r, today) && <div className="wm"><Badge cls="orange">{dday(nextEffective(r, today))}</Badge></div>}</li>} />
        </MiniWidget>
        <MiniWidget title="레미콘·석산·아스콘 관련 소식" more="/inbox">
          <MList items={industryNews} empty="최근 7일 업종 관련 수집 자료가 없습니다." render={(r) => <li key={r.id} onClick={() => navigate(`/inbox/${r.id}`)}><div className="wt"><div className="t">{r.data.title}</div><div className="small muted">{(r.data.industries || []).join(', ')} · {r.data.sourceOrg}</div></div></li>} />
        </MiniWidget>
        <MiniWidget title="주요 중대재해 (자동 수집)" more="/inbox?tab=incident">
          <MList items={incidents} empty="수집된 재해사례가 없습니다." render={(r) => <li key={r.id} onClick={() => navigate(`/inbox/${r.id}`)}><div className="wt"><div className="t">{r.data.title}</div><div className="small muted">발생 {fmtDate(r.data.occurredAt) || '미확인'} · 게시 {fmtDate(r.data.publishedAt) || '미확인'}</div></div></li>} />
        </MiniWidget>
        <MiniWidget title="AI 추천 후속조치 (전체 미처리)" more={recLink('open')}>
          <div className="small muted" style={{ padding: '6px 16px 0' }}>자료 {recCounts(openRecs).sources}건 · 추천 업무 {openRecs.length}건</div>
          <MList items={openRecs.slice(0, 6)} empty="미처리 추천 업무가 없습니다. 원인은 'AI 업무 대응센터'에서 확인하세요." render={(r) => <li key={r.key} onClick={() => navigate(recLink('open', { key: r.key }))}><div className="wt"><div className="t">{r.title}</div><div className="small muted">{r.cats[0]} · {r.infoTitle}</div></div><div className="wm"><Badge v={r.priority} /></div></li>} />
        </MiniWidget>
        <MiniWidget title="AI 추천 콘텐츠 주제 (검토 전)" more="/briefing?view=week">
          <MList items={topics} empty="AI 추천 콘텐츠 주제가 없습니다." render={(x) => <li key={`${x.r.id}-${x.i}`} onClick={() => navigate(`/inbox/${x.r.id}`)}><div className="wt"><div className="t">[{x.c.type}] {x.c.topic}</div><div className="small muted">{x.r.data.title}</div></div></li>} />
        </MiniWidget>
      </div>
      <div className="card mt-16">
        <div className="card-h"><h2>수집처 연결 상태</h2><Link className="small" to="/sources">수집처 관리 →</Link></div>
        <div className="card-b tight"><SourceStatusTable st={st} compact /></div>
      </div>
    </div>
  );
}

// ───────── 수집처 상태 ─────────
// 기관 바로가기(수동) 행: 같은 기관(수집처 분류 = 기관명)으로 등록된 자동 수집처를 묶어 실제 상태를 보여 준다(별도 수집은 하지 않음 — 중복 방지)
function orgLinks(src, sources, stMap) {
  if ((src.data.method || '수동') !== '수동') return null;
  const linked = sources.filter((x) => x.id !== src.id && x.data.category === src.data.name && stMap.get(x.id)?.auto);
  if (!linked.length) return null;
  const rows = linked.map((x) => ({ src: x, s: stMap.get(x.id) }));
  const on = rows.filter((r) => r.src.data.active);
  const lastSuccessAt = on.map((r) => r.s?.lastSuccessAt).filter(Boolean).sort().pop() || '';
  return { rows, on, lastSuccessAt, ok: on.filter((r) => r.s?.lastOk === true).length, fail: on.filter((r) => r.s?.lastOk === false && !r.s?.needsSetup).length, setup: on.filter((r) => r.s?.needsSetup).length, newCount: on.reduce((n, r) => n + (r.s?.lastNew || 0), 0), changed: on.reduce((n, r) => n + (r.s?.lastChanged || 0), 0) };
}
function orgBadge(g) {
  if (!g.on.length) return <Badge cls="gray">연결 수집처 모두 사용 안 함</Badge>;
  if (g.fail) return <Badge cls="red">일부 실패 {g.fail}/{g.on.length}</Badge>;
  if (g.setup) return <Badge cls="orange">일부 추가 설정 필요 {g.setup}/{g.on.length}</Badge>;
  if (g.ok === g.on.length) return <Badge cls="green">정상 {g.ok}/{g.on.length}</Badge>;
  return <Badge cls="blue">정상 {g.ok}/{g.on.length} · 대기 {g.on.length - g.ok}</Badge>;
}
function connBadge(src, s, st) {
  const h = sourceHealth(src, s, { collectorEnabled: st?.collectorEnabled });
  return <span data-testid="src-health" data-code={h.code} title={[h.cause, `해결: ${h.fix}`].filter(Boolean).join('\n')}><Badge cls={h.cls}>{h.label}</Badge></span>;
}
function HealthSummary({ st, sources, stMap }) {
  const rows = sources.filter((x) => x.data.active).map((src) => sourceHealth(src, stMap.get(src.id), { collectorEnabled: st?.collectorEnabled }));
  const sum = healthSummary(rows);
  const bad = sources.map((src) => ({ src, h: sourceHealth(src, stMap.get(src.id), { collectorEnabled: st?.collectorEnabled }) })).filter((x) => ['auth', 'quota', 'structure', 'network', 'fail', 'setup'].includes(x.h.code));
  return (
    <div className="card-b" data-testid="src-health-summary" style={{ paddingBottom: 0 }}>
      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>{Object.entries(SOURCE_HEALTH).filter(([k]) => sum[k]).map(([k, v]) => <Badge key={k} cls={v.cls}>{v.label} {sum[k]}</Badge>)}</div>
      {st?.meta?.running && <div className="notice info mt-8 small">수집 작업이 실행 중입니다{st.meta.running.since ? ` (${fmtDateTime(st.meta.running.since)} 시작)` : ''}. 끝나면 새로고침하세요.</div>}
      {bad.length > 0 && <details className="mt-8" open><summary className="small"><b>조치가 필요한 수집처 {bad.length}곳</b> — 원인과 해결 방법</summary>
        <ul className="plain small">{bad.map(({ src, h }) => <li key={src.id} className="mt-4"><Badge cls={h.cls}>{h.label}</Badge> <Link to={`/sources/${src.id}`}>{src.data.name}</Link> — <span className="muted">{String(h.cause).slice(0, 160)}</span><div>해결: {h.fix}</div></li>)}</ul></details>}
    </div>
  );
}
export function SourceStatusTable({ st, compact, onChanged }) {
  const store = useStore();
  const [busy, setBusy] = useState(null);
  const [test, setTest] = useState(null);
  const sources = store.list('source').slice().sort((a, b) => Number(!!b.data.active) - Number(!!a.data.active) || a.id - b.id);
  if (!st) return <div className="card-b"><Spinner /></div>;
  const stMap = new Map((st.statuses || []).map((s) => [s.id, s]));
  async function run(src, kind) {
    setBusy(`${kind}:${src.id}`);
    try {
      if (kind === 'collect') {
        const r = await api.post(`/api/sources/${src.id}/collect`, {});
        store.toast(r.ok ? `${src.data.name}: 신규 ${r.added}건 · 변경 ${r.changed}건${r.partial ? ' (남은 작업은 다음 실행에서 이어서)' : ''}` : `${src.data.name}: ${r.error}`, r.ok ? 'ok' : 'error');
        await store.sync();
      } else if (kind === 'test') {
        setTest({ src, r: await api.post(`/api/sources/${src.id}/test`, {}) });
      } else if (kind === 'recollect') {
        const r = await api.post(`/api/sources/${src.id}/recollect`, {});
        store.toast(r.message);
      }
      onChanged?.();
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy(null);
  }
  async function runOrg(src, g) {
    setBusy(`org:${src.id}`);
    try {
      const r = await api.post('/api/collect/run', { sourceIds: g.on.map((x) => x.src.id) });
      if (r.busy) { store.toast(r.message, 'error'); setBusy(null); return; }
      const res = r.results || [];
      const added = res.reduce((n, x) => n + (x.added || 0), 0); const errs = res.filter((x) => x.error).length;
      store.toast(`${src.data.name}: 연결 수집처 ${g.on.length}곳 수집${res.length ? ` · 신규 ${added}건${errs ? ` · 실패 ${errs}곳` : ''}` : ''}`, errs ? 'error' : 'ok');
      await store.sync(); onChanged?.();
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy(null);
  }
  return (
    <>
      {!compact && <HealthSummary st={st} sources={sources} stMap={stMap} />}
      <div className="table-wrap"><table className="tbl compact">
        <thead><tr><th>수집처</th><th className="hide-sm">수집 방식</th>{!compact && <th className="hide-sm">자동화 검증</th>}<th>연결 상태</th><th className="hide-sm">마지막 성공</th>{!compact && <th className="hide-sm">다음 예정</th>}<th className="hide-sm">최근 결과</th>{!compact && store.canEdit && <th />}</tr></thead>
        <tbody>{sources.filter((s) => !compact || s.data.active).map((src) => {
          const s = stMap.get(src.id);
          const g = orgLinks(src, sources, stMap);
          if (g) return (
            <tr key={src.id}>
              <td><Link to={`/sources/${src.id}`}><b>{src.data.name}</b></Link><div className="small muted">기관 통합 행 — 아래 연결 수집처에서 자동 수집</div></td>
              <td className="hide-sm small"><Badge cls="green">기관 자동 수집 {g.on.length}곳</Badge><div className="muted">{[...new Set(g.rows.map((r) => methodType(r.src.data.method).label))].join(' · ')}{g.rows.length > g.on.length ? ` · 사용 안 함 ${g.rows.length - g.on.length}곳` : ''}</div></td>
              {!compact && <td className="hide-sm small"><AutomationBadge src={src} />{src.data.automationNote && <div className="muted" style={{ maxWidth: 260 }}>{String(src.data.automationNote).slice(0, 90)}{String(src.data.automationNote).length > 90 ? '…' : ''}</div>}</td>}
              <td>{orgBadge(g)}</td>
              <td className="hide-sm small nowrap">{g.lastSuccessAt ? fmtDateTime(g.lastSuccessAt) : '-'}</td>
              {!compact && <td className="hide-sm small nowrap">{g.on.map((r) => r.s?.nextRunAt).filter(Boolean).sort()[0] ? fmtDateTime(g.on.map((r) => r.s?.nextRunAt).filter(Boolean).sort()[0]) : '-'}</td>}
              <td className="hide-sm small" style={{ maxWidth: 380 }}>
                <div>최근 신규 {g.newCount} · 변경 {g.changed} (연결 수집처 합계)</div>
                {!compact && <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 16 }}>{g.rows.map(({ src: x, s: xs }) => <li key={x.id}><Link to={`/sources/${x.id}`}>{x.data.name}</Link> — {!x.data.active ? '사용 안 함' : xs?.needsSetup ? '추가 설정 필요' : xs?.lastOk === true ? `정상(신규 ${xs.lastNew ?? 0})` : xs?.lastOk === false ? `실패: ${String(xs.lastMessage || '').slice(0, 60)}` : '아직 실행되지 않음'}</li>)}</ul>}
              </td>
              {!compact && store.canEdit && (
                <td className="nowrap" style={{ textAlign: 'right' }}>
                  <button className="btn xs" disabled={!!busy || !g.on.length} onClick={() => runOrg(src, g)} title="이 기관의 사용 중인 연결 수집처를 모두 즉시 수집">{busy === `org:${src.id}` ? <Spinner /> : '기관 전체 수집'}</button>
                </td>
              )}
            </tr>
          );
          return (
            <tr key={src.id}>
              <td><Link to={`/sources/${src.id}`}><b>{src.data.name}</b></Link>{!compact && src.data.historyRange && <div className="small muted">과거 자료: {src.data.historyRange}</div>}</td>
              <td className="hide-sm small"><Badge cls={methodType(src.data.method).cls}>{methodType(src.data.method).label}</Badge><div className="muted">{src.data.method || '수동'} · {s?.auto && src.data.active && st?.collectorEnabled!==false ? '정기 수집 대상' : '정기 수집 제외'}</div></td>
              {!compact && <td className="hide-sm small"><AutomationBadge src={src} />{src.data.automationNote && <div className="muted" style={{ maxWidth: 260 }}>{String(src.data.automationNote).slice(0, 90)}{String(src.data.automationNote).length > 90 ? '…' : ''}</div>}</td>}
              <td>{connBadge(src, s, st)}{s?.structureAlert && <div className="mt-4"><span title={s.structureAlert}><Badge cls="red">구조 변경 의심</Badge></span></div>}</td>
              <td className="hide-sm small nowrap">{s?.lastSuccessAt ? fmtDateTime(s.lastSuccessAt) : '-'}</td>
              {!compact && <td className="hide-sm small nowrap">{s?.nextRunAt ? fmtDateTime(s.nextRunAt) : '-'}</td>}
              <td className="hide-sm small" style={{ maxWidth: 380 }}>{s?.lastAttemptAt ? <>{fmtDateTime(s.lastAttemptAt)} · {s.lastOk ? `신규 ${s.lastNew ?? 0} · 변경 ${s.lastChanged ?? 0}${s.lastSkipped != null ? ` · 중복 제외 ${s.lastSkipped}` : ''}` : `연속 실패 ${s.failCount || 1}회`} <span className="muted">{String(s.lastMessage || '').slice(0, compact ? 80 : 240)}</span></> : <span className="muted">{s?.auto ? '아직 실행되지 않음' : (src.data.memo || '').slice(0, 90)}</span>}</td>
              {!compact && store.canEdit && (
                <td className="nowrap" style={{ textAlign: 'right' }}>
                  {s?.auto && <>
                    <button className="btn xs" disabled={!!busy} onClick={() => run(src, 'collect')}>{busy === `collect:${src.id}` ? <Spinner /> : '지금 수집'}</button>{' '}
                    <button className="btn xs" disabled={!!busy} onClick={() => run(src, 'test')} title="저장하지 않고 연결만 확인">{busy === `test:${src.id}` ? <Spinner /> : '연결 테스트'}</button>{' '}
                    <button className="btn xs" disabled={!!busy} onClick={() => run(src, 'recollect')} title="다음 수집에서 최초 수집 기간 전체를 다시 확인(중복 제외)">누락 재수집</button>
                  </>}
                </td>
              )}
            </tr>
          );
        })}</tbody>
      </table></div>
      {test && (
        <Modal title={`연결 테스트 — ${test.src.data.name}`} onClose={() => setTest(null)} footer={<button className="btn" onClick={() => setTest(null)}>닫기</button>}>
          {test.r.ok ? <>
            <div className="notice info mb-8">연결 성공 · 응답 {test.r.count}건 · {test.r.ms}ms {test.r.note ? `· ${test.r.note}` : ''} (저장하지 않음)</div>
            {test.r.readCheck && <div className={`notice ${test.r.readCheck.missed || (test.r.readCheck.fetched && test.r.readCheck.invalid / test.r.readCheck.fetched >= 0.5) ? 'warn' : 'info'} mb-8 small`} data-testid="read-check">
              <b>읽기 진단</b> — 읽은 항목 {test.r.readCheck.fetched}건 · 이미 저장 {test.r.readCheck.stored} · 새 자료 {test.r.readCheck.fresh} · 누락 의심 {test.r.readCheck.missed} · 제목 없음 {test.r.readCheck.invalid}
              {test.r.readCheck.missed > 0 && <><div className="mt-4">마지막 성공 수집일보다 먼저 게시됐는데 저장되지 않은 항목입니다. [누락 재수집]을 누르면 다음 수집에서 다시 확인합니다.</div>
                <ul className="plain mt-4">{test.r.readCheck.missedSamples.map((x, i) => <li key={i}>{x.postedAt} · {x.title}</li>)}</ul></>}
            </div>}
            {test.r.samples?.length ? <ul>{test.r.samples.map((x, i) => <li key={i} className="small">{fmtDate(x.postedAt) || '게시일 미확인'} · {x.title}</li>)}</ul> : <Empty>응답에 항목이 없습니다.</Empty>}
            {!test.r.count && test.r.emptyBody && <div className="notice warn mt-4 small">응답에 항목이 없습니다. 응답 원문 앞부분(인증키 가림): <code>{test.r.emptyBody}</code></div>}
            {test.r.rawSample && <details className="mt-4"><summary className="small">응답 항목 원문(첫 건) — 공식 명세의 항목명과 비교</summary>
              <table className="table small"><tbody>{Object.entries(test.r.rawSample).map(([k, v]) => <tr key={k}><td className="nowrap"><code>{k}</code></td><td>{v}</td></tr>)}</tbody></table></details>}
          </> : <div className={`notice ${test.r.needsSetup ? 'warn' : 'danger'}`}>{test.r.needsSetup ? '추가 설정 필요: ' : '연결 실패: '}{test.r.error}</div>}
        </Modal>
      )}
    </>
  );
}

export function EnvStatus({ st }) {
  if (!st) return <Spinner />;
  const rows = [
    ['LAW_API_OC', '국가법령정보센터 Open API — 법령 변경 자동 추적', 'open.law.go.kr → 공동활용 → OPEN API 신청(승인 후 OC 값 = 신청 이메일 ID)'],
    ['DATA_GO_KR_SERVICE_KEY', '공공데이터포털 Open API', 'data.go.kr 로그인 → 데이터 상세 → 활용신청 → 마이페이지의 일반 인증키(Decoding)'],
    ['NAVER_CLIENT_ID', '네이버 뉴스 검색 API (선택)', '네이버 클라우드 콘솔 → NAVER API HUB → 검색 API 구독 → Application 등록 후 Client ID/Secret (IAM 키 아님). 기존 개발자센터 키도 호환'],
    ['NAVER_CLIENT_SECRET', '네이버 뉴스 검색 API (선택)', '위와 동일'],
    ['GEMINI_API_KEY', 'Gemini AI 분석', 'Google AI Studio에서 발급(무료 등급)'],
    ['CRON_SECRET', '정기 분석 인증 (필수)', '임의의 긴 문자열을 Vercel 환경변수로 등록'],
  ];
  return (
    <table className="tbl compact">
      <thead><tr><th>환경변수</th><th>용도</th><th>상태</th><th className="hide-sm">발급 방법</th></tr></thead>
      <tbody>{rows.map(([k, use, how]) => <tr key={k}><td><code>{k}</code></td><td className="small">{use}</td><td>{st.env?.[k] ? <Badge cls="green">설정됨</Badge> : <Badge cls="orange">미설정</Badge>}</td><td className="hide-sm small muted">{how}</td></tr>)}</tbody>
    </table>
  );
}


// 5.5-E 정보 수집 진단: 수집 요청 성공과 실제로 읽은 자료를 구분하고 누락 가능성·중복률·관련성·원문 링크·접근 제한·중점 기관 대응을 표시(저장값 집계)
const LV_CLS = { 높음: 'red', 중간: 'orange', 낮음: 'green', '확인 불가': 'gray' };
const READ_CLS = { ok: 'green', empty: 'blue', suspect: 'red', unknown: 'gray', none: 'gray' };
const COV_CLS = { '자동 수집 중': 'green', '자동 수집 오류·미실행': 'orange', '수동 확인만': 'gray', '수집처 없음': 'red' };
const FOCUS_LABEL = Object.fromEntries(FOCUS.map((f) => [f.key, f.label]));
function linkSummary(l) {
  if (!l.check) return <span className="muted">점검 전</span>;
  const n = l.check.results?.length || 0; const ok = (l.check.results || []).filter((x) => x.verdict === '정상').length;
  return <span title={(l.check.results || []).map((x) => `${x.verdict}${x.detail ? `(${x.detail})` : ''} · ${x.title}`).join('\n')}><Badge cls={ok === n ? 'green' : 'orange'}>정상 {ok}/{n}</Badge> <span className="muted">{fmtDate(l.check.at)}</span></span>;
}
export function CollectDiagnosis() {
  const store = useStore();
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(null); const [lvl, setLvl] = useState('');
  const load = (fresh) => api.get(`/api/collect/diagnosis${fresh ? '?fresh=1' : ''}`).then((x) => { setD(x); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function linkCheck(row) {
    setBusy(row.id);
    try {
      const r = await api.post(`/api/sources/${row.id}/linkcheck`, {});
      if (!r.ok) store.toast(`${row.name}: ${r.error}`, 'error');
      else { const bad = r.linkCheck.results.filter((x) => x.verdict !== '정상').length; store.toast(`${row.name}: 원문 링크 ${r.linkCheck.results.length}건 점검 · 이상 ${bad}건`, bad ? 'error' : 'ok'); }
      await load(true);
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy(null);
  }
  const rows = (d?.rows || []).filter((r) => !lvl || r.missing.level === lvl);
  return (
    <div className="card mb-16" data-testid="collect-diag">
      <div className="card-h"><h2>정보 수집 진단</h2><span className="small muted">수집 요청 성공과 실제로 읽은 자료를 구분합니다 · 저장된 수집 기록만 집계(외부 호출 없음)</span>
        <div className="row"><button className="btn sm" onClick={() => load(true)}>다시 집계</button></div></div>
      <div className="card-b">
        {err && <div className="notice warn">{err}</div>}
        {!d && !err && <Spinner />}
        {d && <>
          <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }} data-testid="diag-summary">
            {[['높음', d.summary.high], ['중간', d.summary.mid], ['낮음', d.summary.low], ['확인 불가', d.summary.na]].map(([k, n]) => <button key={k} className={`btn xs ${lvl === k ? 'primary' : ''}`} aria-pressed={lvl === k} onClick={() => setLvl(lvl === k ? '' : k)}>누락 가능성 {k} {n}</button>)}
            <Badge cls={d.summary.readSuspect ? 'red' : 'green'}>읽기 이상 {d.summary.readSuspect}곳</Badge>
            <Badge cls={d.summary.restricted ? 'orange' : 'green'}>접근 제한 {d.summary.restricted}곳</Badge>
            {(d.relations || []).map((r) => <Link key={r.key} to="/inbox?tab=rel"><Badge cls="blue">{r.label} {r.count}</Badge></Link>)}
          </div>
          <details className="mb-8" open={d.summary.gaps.length > 0}>
            <summary className="small"><b>중점 기관 수집 대응</b> — {d.summary.gaps.length ? <span className="text-danger">수집처 없음: {d.summary.gaps.join(', ')}</span> : '7개 기관 모두 수집처 있음'}{d.summary.manualOnly.length ? ` · 수동 확인만: ${d.summary.manualOnly.join(', ')}` : ''}</summary>
            <div className="table-wrap"><table className="tbl compact" data-testid="diag-coverage"><thead><tr><th>기관</th><th>대응</th><th className="hide-sm">수집처</th></tr></thead>
              <tbody>{d.coverage.map((c) => <tr key={c.key}><td>{c.label}</td><td><Badge cls={COV_CLS[c.state]}>{c.state}</Badge></td>
                <td className="hide-sm small">{c.sources.length ? c.sources.map((x) => <span key={x.id} className="mr-8"><Link to={`/sources/${x.id}`}>{x.name}</Link>{!x.active ? ' (사용 안 함)' : x.auto ? '' : ' (수동)'}</span>) : <span className="muted">없음 — 공개 범위에서 수집처 추가 검토(로그인·접근 제한 우회 금지)</span>}</td></tr>)}</tbody></table></div>
          </details>
          {!rows.length ? <Empty>{lvl ? `누락 가능성 '${lvl}' 수집처가 없습니다.` : '등록된 수집처가 없습니다.'}</Empty> :
          <div className="table-wrap"><table className="tbl compact" data-testid="diag-table"><thead><tr><th>수집처</th><th className="hide-sm">마지막 성공·주기</th><th>요청·읽은 자료</th><th className="hide-sm">최근 자료</th><th className="hide-sm">오류(30일)</th><th>누락 가능성</th><th className="hide-sm">중복률</th><th className="hide-sm">관련성</th><th className="hide-sm">원문 링크</th><th className="hide-sm">접근 제한</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id} data-testid="diag-row">
              <td><Link to={`/sources/${r.id}`}><b>{r.name}</b></Link>{r.official && <Badge cls="blue">공식기관</Badge>}{!r.active && <Badge cls="gray">사용 안 함</Badge>}
                <div className="small muted">{[r.org, r.target, r.method].filter(Boolean).join(' · ')}</div>
                {r.focus.length > 0 && <div className="small muted">중점: {r.focus.map((k) => FOCUS_LABEL[k]).join(', ')}</div>}</td>
              <td className="hide-sm small nowrap">{r.lastSuccessAt ? fmtDateTime(r.lastSuccessAt) : '성공 기록 없음'}<div className="muted">{r.auto ? `${r.intervalHours}시간 주기` : '수동'}</div></td>
              <td className="small"><Badge cls={r.request.ok === true ? 'green' : r.request.ok === false ? 'red' : 'gray'}>요청 {r.request.label}</Badge> <Badge cls={READ_CLS[r.read.code]}>{r.read.code === 'ok' ? '읽음' : r.read.code === 'empty' ? '0건' : r.read.code === 'suspect' ? '읽기 이상' : '판정 전'}</Badge>
                <div className="muted" style={{ maxWidth: 260 }}>{r.read.label}</div></td>
              <td className="hide-sm small" style={{ maxWidth: 240 }}>{r.recent.length ? r.recent.map((x) => <div key={x.id} className="ellipsis"><Link to={`/inbox/${x.id}`}>{fmtDate(x.date)} {x.title}</Link></div>) : <span className="muted">없음</span>}</td>
              <td className="hide-sm small">{r.errors.count30 ? <span title={r.errors.last}><Badge cls="orange">{r.errors.count30}회</Badge></span> : <span className="muted">없음</span>}</td>
              <td className="small" style={{ maxWidth: 280 }}><Badge cls={LV_CLS[r.missing.level]}>{r.missing.level}</Badge>
                <ul className="plain muted mt-4">{r.missing.reasons.slice(0, 3).map((x, i) => <li key={i}>· {x.text}</li>)}</ul></td>
              <td className="hide-sm small">{r.dupRate.pct == null ? <span className="muted">기록 전</span> : `${r.dupRate.pct}%`}{r.dupRate.estimated && <div className="muted">추정</div>}</td>
              <td className="hide-sm small">{r.relevance.pct == null ? <span className="muted">—</span> : `${r.relevance.pct}%`}</td>
              <td className="hide-sm small nowrap">{linkSummary(r.links)}{r.links.bad > 0 && <div className="text-danger">형식 오류 {r.links.bad}</div>}
                {store.canEdit && r.links.recent > 0 && <div className="mt-4"><button className="btn xs" disabled={!!busy} onClick={() => linkCheck(r)} title="최근 자료 5건의 원문 주소를 robots.txt 확인 후 한 번씩 조회">{busy === r.id ? <Spinner /> : '링크 점검'}</button></div>}</td>
              <td className="hide-sm small" style={{ maxWidth: 200 }}>{r.restricted || <span className="muted">없음</span>}</td>
            </tr>)}</tbody></table></div>}
          <p className="small muted mt-8">누락 가능성은 규칙 판정입니다: 성공 기록 없음·연속 실패·읽기 이상·구조 변경 의심·접근 제한 = 높음, 수집 공백·이월·링크 형식 오류 = 중간. 읽은 건수는 5.5 배포 후 실행부터 기록됩니다. 최근 수집 기록 {d.logWindow}건 기준 · 기준일 {d.asOf}{d.cached ? ' · 10분 내 집계 재사용' : ''}.</p>
        </>}
      </div>
    </div>
  );
}

// 4.5-E 수집처별 정보 품질: 유용성·관련성·수집 성공률·장기 미수집 경고(저장값 집계, AI 호출 없음)
function SourceQuality() {
  const [rows, setRows] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.get('/api/sources/quality').then((r) => setRows(r.rows)).catch((e) => setErr(e.message)); }, []);
  const pct = (v) => (v == null ? '—' : `${v}%`);
  return (
    <div className="card mb-16" data-testid="source-quality">
      <div className="card-h"><h2>수집처별 정보 품질</h2><span className="small muted">최근 90일 · 관련성 낮은 자료도 삭제하지 않고 수집함 '제외'·검색에서 확인할 수 있습니다</span></div>
      <div className="card-b tight">
        {err && <div className="notice warn">{err}</div>}
        {!rows && !err && <Spinner />}
        {rows && !rows.length && <Empty>등록된 수집처가 없습니다.</Empty>}
        {rows && rows.length > 0 && <div className="table-wrap"><table className="tbl compact"><thead><tr><th>수집처</th><th>유용성</th><th className="hide-sm">관련성</th><th className="hide-sm">중요</th><th className="hide-sm">등록·검토</th><th>수집 성공률</th><th>최근 자료</th><th>경고</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.name}{r.official && <Badge cls="blue">공식기관</Badge>}{!r.active && <Badge cls="gray">사용 안 함</Badge>}</td>
            <td><b>{r.usefulness ?? '—'}</b></td><td className="hide-sm">{pct(r.relevantPct)}</td><td className="hide-sm">{pct(r.importantPct)}</td><td className="hide-sm">{pct(r.usedPct)}</td>
            <td>{r.successRate == null ? '기록 전' : `${r.successRate}% (${r.runs}회)`}</td><td className="nowrap">{r.lastItemAt || '—'}</td>
            <td>{r.warn.length ? r.warn.map((w) => <Badge key={w} cls="orange">{w}</Badge>) : <span className="muted small">없음</span>}</td></tr>)}</tbody></table></div>}
        <p className="small muted">유용성 = 관련성 있음 50% + 중요 자료 30% + 정식 등록·검토 완료 20% 비율(규칙 점수). 수집 성공률은 4.5 배포 후 실행부터 집계합니다.</p>
      </div>
    </div>
  );
}

export function SourcesMonitor() {
  const [st, reload] = useCollectStatus();
  const { busy, runAll } = useCollectActions(reload);
  const store = useStore();
  return (
    <>
      <div className="card mb-16">
        <div className="card-h"><h2>수집처 연결 상태</h2>
          <div className="row">{store.canEdit && <button className="btn sm primary" disabled={!!busy} onClick={runAll}>{busy ? <><Spinner /> 수집 중…</> : '지금 전체 수집'}</button>}<button className="btn sm" onClick={reload}>새로고침</button></div>
        </div>
        {st && <div className="card-b small muted" style={{ paddingBottom: 0 }}>{st.schedule} · 마지막 실행 {st.meta?.lastRunAt ? fmtDateTime(st.meta.lastRunAt) : '없음'} · 다음 정기 실행 {st.meta?.nextCronAt ? fmtDateTime(st.meta.nextCronAt) : '-'}{st.meta?.pending?.length ? ` · 다음 실행에서 이어서 처리할 수집처 ${st.meta.pending.length}곳` : ''}</div>}
        <div className="card-b tight"><SourceStatusTable st={st} onChanged={reload} /></div>
      </div>
      <CollectDiagnosis />
      <SourceQuality />
      <div className="card mb-16">
        <div className="card-h"><h2>API 인증값 연결 상태</h2><span className="small muted">값은 서버에만 저장되며 화면에는 설정 여부만 표시합니다</span></div>
        <div className="card-b tight"><EnvStatus st={st} /></div>
      </div>
    </>
  );
}

// ───────── 키워드·AI 설정 ─────────
export function MonitorSettings() {
  const store = useStore();
  const [st, reload] = useCollectStatus();
  const s = store.settings;
  const [kws, setKws] = useState(null);
  const [exclude, setExclude] = useState(s.excludeKeywords || []);
  const [aiAuto, setAiAuto] = useState(s.aiAutoEnabled !== false);
  const [limit, setLimit] = useState(s.aiDailyLimit ?? 15);
  const [impLimit, setImpLimit] = useState(s.impactDailyLimit ?? 5);
  const [fams, setFams] = useState(s.aiAllowedModels || ['flash', 'flash-lite']);
  const [col, setCol] = useState(s.collectorEnabled !== false);
  const [nw, setNw] = useState({ word: '', priority: 2 });
  useEffect(() => { if (st && !kws) setKws(st.keywords.current); }, [st, kws]);
  if (!st || !kws) return <Spinner />;
  async function save(extra = {}) {
    try {
      await api.put('/api/settings', { keywords: kws, excludeKeywords: exclude, aiAutoEnabled: aiAuto, aiDailyLimit: Math.max(0, Math.min(15, Number(limit) || 0)), impactDailyLimit: Math.max(0, Math.min(50, Number(impLimit) || 0)), aiAllowedModels: fams, collectorEnabled: col, ...extra });
      await store.reload(); reload(); store.toast('자동 모니터링 설정을 저장했습니다.');
    } catch (e) { store.toast(e.message, 'error'); }
  }
  const usage = st.ai?.usage;
  return (
    <div>
      <h3>자동 수집</h3>
      <label className="row"><input type="checkbox" checked={col} onChange={(e) => setCol(e.target.checked)} disabled={!store.isAdmin} /> 정기 자동 수집 사용 (매일 06:10 KST 목표)</label>
      <h3 className="mt-16">중요 키워드</h3>
      <p className="small muted">제목·본문에 포함되면 중요도·업종·관련 업무를 추정합니다(제목 일치는 2배 가중). 우선순위 3=높음, 2=보통, 1=낮음. AI 호출 없이 동작합니다.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
        {kws.map((k, i) => (
          <span key={`${k.word}-${i}`} className="chip">
            {k.word}
            <select value={k.priority} disabled={!store.isAdmin} onChange={(e) => setKws(kws.map((x, j) => (j === i ? { ...x, priority: Number(e.target.value) } : x)))} aria-label={`${k.word} 우선순위`} style={{ border: 0, background: 'transparent', fontSize: 11 }}><option value={3}>높음</option><option value={2}>보통</option><option value={1}>낮음</option></select>
            {store.isAdmin && <button aria-label={`${k.word} 삭제`} onClick={() => setKws(kws.filter((_, j) => j !== i))}>×</button>}
          </span>
        ))}
      </div>
      {store.isAdmin && (
        <div className="row mt-8" style={{ gap: 6 }}>
          <input className="input sm" style={{ width: 200 }} placeholder="새 키워드" value={nw.word} onChange={(e) => setNw({ ...nw, word: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && nw.word.trim()) { setKws([...kws, { word: nw.word.trim(), group: '사용자', priority: nw.priority }]); setNw({ ...nw, word: '' }); } }} />
          <select className="input sm" style={{ width: 'auto' }} value={nw.priority} onChange={(e) => setNw({ ...nw, priority: Number(e.target.value) })}><option value={3}>높음</option><option value={2}>보통</option><option value={1}>낮음</option></select>
          <button className="btn sm" onClick={() => { if (nw.word.trim()) { setKws([...kws, { word: nw.word.trim(), group: '사용자', priority: nw.priority }]); setNw({ ...nw, word: '' }); } }}>추가</button>
          <button className="btn sm ghost" onClick={() => setKws(st.keywords.defaults.flatMap((g) => g.words.map((w) => ({ word: w, group: g.group, priority: g.priority }))))}>기본값 복원</button>
        </div>
      )}
      <h3 className="mt-16">제외 키워드</h3>
      <p className="small muted">제목에 포함되면 "관련성 낮음"으로 분류하고 중요 후보·AI 분석에서 제외합니다(예: 채용, 모집 공고).</p>
      {store.isAdmin ? <TagInput value={exclude} onChange={setExclude} placeholder="입력 후 Enter" /> : <div className="small">{exclude.join(', ') || '없음'}</div>}

      <h3 className="mt-16">AI 분석 (Gemini 무료 등급)</h3>
      {!st.ai.enabled ? <div className="notice warn">GEMINI_API_KEY가 설정되지 않아 AI 분석을 사용할 수 없습니다. 자동 수집과 키워드 분류는 AI 없이 동작합니다.</div> : (
        <div className="small mb-8">오늘 사용: 자동 {usage?.today?.auto || 0}건 · 수동 {usage?.today?.manual || 0}건 · 실패 {usage?.today?.fail || 0}건 / 이번 달 {usage?.month?.calls || 0}건 · 최근 모델 {usage?.lastModel || '-'}{usage?.quotaHitAt ? ` · 마지막 사용량 초과 ${fmtDateTime(usage.quotaHitAt)}` : ''}</div>
      )}
      <label className="row"><input type="checkbox" checked={aiAuto} onChange={(e) => setAiAuto(e.target.checked)} disabled={!store.isAdmin} /> 정기 AI 분석 (수집과 별도 실행, 신규 중요자료 우선)</label>
      <label className="row mt-8">하루 최대 자동 분석 <input className="input sm" type="number" min={0} max={15} style={{ width: 80 }} value={limit} onChange={(e) => setLimit(e.target.value)} disabled={!store.isAdmin} /> 건 <span className="small muted">앱 상한 15건이며 공급자 무료 할당량이 더 낮을 수 있습니다. 초과분은 대기열에 보관 후 다음 실행에서 우선 처리합니다.</span></label>
      <label className="row mt-8">그중 당사 영향 분석 최대 <input className="input sm" type="number" min={0} max={50} style={{ width: 80 }} value={impLimit} onChange={(e) => setImpLimit(e.target.value)} disabled={!store.isAdmin} /> 건 <span className="small muted">사업장이 등록되어 있고 규칙 비교로 관련성이 확인된 자료만 분석합니다. 같은 원문·같은 기준정보면 재분석하지 않습니다.</span></label>
      <div className="row mt-8" style={{ gap: 12 }}>
        <span className="small">허용 모델:</span>
        {[['flash', 'Gemini Flash'], ['flash-lite', 'Gemini Flash-Lite']].map(([k, l]) => <label key={k} className="row small"><input type="checkbox" disabled={!store.isAdmin} checked={fams.includes(k)} onChange={(e) => setFams(e.target.checked ? [...new Set([...fams, k])] : fams.filter((x) => x !== k))} /> {l}</label>)}
      </div>
      <p className="small muted">Pro·실험(preview) 모델과 유료 모델로는 자동 전환하지 않습니다. 개인정보로 보이는 값(전화번호·이메일·주민번호 형식)은 가린 뒤 공개 수집 자료만 전송합니다.</p>
      <div className="notice info mt-8"><div><b>AI 전송 데이터 정책</b>
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          <li>보내는 것: 공개 출처에서 수집한 자료 본문(개인정보 형식 가림), 당사 업종·공정·설비 이름과 보유 상태, 사업장 수(그룹 단위).</li>
          <li>보내지 않는 것: 담당자 이름·연락처·계정 정보, 사업장 상세 주소, 메모·검토 의견, 사내 문서 내용, 첨부파일.</li>
          <li>사업장명: 회사 기본정보의 '사내 민감자료 AI 전송 허용'이 켜진 경우에만 포함(현재 {store.list('company')[0]?.data.aiShareSensitive ? <b>허용</b> : <b>허용 안 함</b>}).</li>
          <li>화면 조회·검색·정렬로는 AI를 호출하지 않습니다. 원문·기준정보가 바뀌었거나 담당자가 요청한 경우에만 다시 분석합니다.</li>
        </ul></div></div>
      {store.isAdmin && <button className="btn primary mt-8" onClick={() => save()}>저장</button>}
    </div>
  );
}
