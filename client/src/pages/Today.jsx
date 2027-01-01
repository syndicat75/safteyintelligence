// 4.5-G 오늘의 업무비서: 기존 오늘의 브리핑 문장(todayBrief) + 항목별 오늘 할 일(shared/today.js).
// 브라우저에 있는 자료만 사용(AI 호출·추가 조회 없음). 처리는 기존 AI 업무 대응센터(/recs)의 처리 API를 그대로 쓴다.
import React, { useMemo, useState } from 'react';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { fmtDate, kstToday, entityPath, addDays } from '../util.js';
import { PageHead, Badge, Empty } from '../components/ui.jsx';
import { useRecs, PBadge, LegalBadge } from './Recs.jsx';
import { todayBoard, TODAY_SECTIONS } from '@shared/today.js';
import { todayBrief } from '@shared/todayBrief.js';

const PAGE = 50;
const titleOf = (r) => r.data?.title || r.data?.name || r.code;
const TONE = { alert: 'danger', warn: 'warn', info: '' };

function RecRow({ r, onAct, busy, canEdit }) {
  const store = useStore();
  const recHref = `/recs?key=${encodeURIComponent(r.key)}`;
  return (
    <li className="today-row" data-testid={`today-rec-${r.key}`}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <PBadge p={r.p} /><LegalBadge r={r} /><Badge>{r.status}</Badge>
        {/* 5.5-B 추천 업무 화면은 본사 전용 — 사업장 계정은 제목만 표시 */}
        {store.canGo('/recs') ? <a href={recHref} onClick={(e) => { e.preventDefault(); navigate(recHref); }}><b>{r.title}</b></a> : <b>{r.title}</b>}
      </div>
      <div className="small muted">{r.reason}</div>
      <div className="small">
        {r.dues.legal && <span className="mr-8">법정기한 {fmtDate(r.dues.legal)} <span className="muted">({r.dues.legalBasis})</span></span>}
        {r.dues.ai && <span className="mr-8">AI 권장기한 {fmtDate(r.dues.ai)} <span className="muted">(권장·법적 기한 아님)</span></span>}
        {r.facts?.url && <a className="mr-8" href={r.facts.url} target="_blank" rel="noopener noreferrer">원문 ↗</a>}
        {r.facts?.source && <span className="muted">출처 {r.facts.source}</span>}
      </div>
      {canEdit && <div className="row mt-4" style={{ gap: 4, flexWrap: 'wrap' }}>
        {[['progress', '진행 중'], ['done', '검토 완료'], ['complete', '완료'], ['hold', '보류']].map(([a, l]) => <button key={a} className="btn xs" disabled={!!busy} onClick={() => onAct(r, a)}>{l}</button>)}
        <button className="btn xs" disabled={!!busy} onClick={() => onAct(r, 'snooze', { date: addDays(kstToday(), 1) })}>내일 다시 알림</button>
        <button className="btn xs" disabled={!!busy} onClick={() => navigate(`/recs?key=${encodeURIComponent(r.key)}`)}>업무 등록·담당자·일정…</button>
      </div>}
    </li>
  );
}
function RecordRow({ rec, extra }) {
  const d = rec.data;
  return (
    <li className="today-row">
      <a href={entityPath(rec)} onClick={(e) => { e.preventDefault(); navigate(entityPath(rec)); }}>{rec.code} {titleOf(rec)}</a>
      <span className="small muted"> {[d.priority, d.status || d.reviewStatus, d.dueAt && `기한 ${fmtDate(d.dueAt)}`, d.legalDue && `법정기한 ${fmtDate(d.legalDue)}`, d.effectiveAt && `시행 ${fmtDate(d.effectiveAt)}`, extra].filter(Boolean).join(' · ')}</span>
    </li>
  );
}

// 5-B 계절 위험(참고): 일반 주제 + 등록 자료만. 위험도·확률은 표시하지 않음
function SeasonRow({ topic, hits }) {
  return <li className="today-row"><b>{topic.label}</b> <span className="small muted">— 일반 계절 주제(참고), 법적 의무 판단 아님</span>
    {hits.length ? <ul className="plain small">{hits.map((r) => <li key={r.id}><a href={entityPath(r)} onClick={(e) => { e.preventDefault(); navigate(entityPath(r)); }}>{r.code} {titleOf(r)}</a></li>)}</ul>
      : <div className="small muted">관련 등록 자료 없음 · <a href={`/search?q=${encodeURIComponent(topic.words[0])}`} onClick={(e) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(topic.words[0])}`); }}>자료 검색</a></div>}
  </li>;
}
// 5-B 반복 업무: 사용자가 확인하면 다음 회차 업무를 새로 만든다(자동 생성 없음)
function RepeatRow({ rec, nextDue, canEdit }) {
  const store = useStore(); const [busy, setBusy] = useState(false);
  const make = async () => {
    if (!(await store.confirm(`'${titleOf(rec)}' 다음 회차 업무(완료 예정일 ${nextDue})를 새로 등록합니다. 담당자·사업장·절차·결과물은 이전 업무에서 복사하고, 진행상태는 미착수로 둡니다.`))) return;
    setBusy(true);
    const d = rec.data; const keep = ['title', 'taskType', 'workKind', 'priority', 'urgency', 'assignee', 'ownerDept', 'relatedLaw', 'industries', 'site', 'processes', 'equipmentRefs', 'estHours', 'procedure', 'deliverable', 'repeat', 'repeatUntil'];
    const data = Object.fromEntries(keep.filter((k) => d[k] !== undefined && d[k] !== '').map((k) => [k, d[k]]));
    try { await api.post('/api/records', { type: 'task', data: { ...data, dueAt: nextDue, status: '미착수', cause: `반복 업무(${d.repeat}) 다음 회차 — 이전 ${rec.code}` } }); await store.sync(); store.toast('다음 회차 업무를 등록했습니다.'); }
    catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return <li className="today-row"><a href={entityPath(rec)} onClick={(e) => { e.preventDefault(); navigate(entityPath(rec)); }}>{rec.code} {titleOf(rec)}</a>
    <span className="small muted"> 반복 {rec.data.repeat} · 다음 회차 {fmtDate(nextDue)} 미등록</span>
    {canEdit && <button className="btn xs ml-4" disabled={busy} onClick={make}>다음 회차 업무 만들기</button>}</li>;
}

export function TodayPage() {
  const store = useStore();
  const today = kstToday();
  const { recs } = useRecs();
  // 9단계: 항목이 수천 건이면 한꺼번에 그리느라 화면이 멈춘다. 영역마다 PAGE건씩 보여 주고 '더 보기'로 늘린다(건수 배지는 전체 수).
  const [more, setMore] = useState({}); const shown = (k) => more[k] || PAGE;
  const interest = store.settings?.aiInterest || [];
  const board = useMemo(() => todayBoard({ list: (t) => store.scoped(t), recs, today, interest }), [store.records, recs, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const brief = useMemo(() => todayBrief({ list: (t) => store.scoped(t), get: store.get, today }), [store.records, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(() => new Set(['urgent', 'overdue', 'dueSoon', 'review', 'lawSoon', 'newFound', 'afterDone']));
  const act = async (r, action, body = {}) => {
    setBusy(r.key);
    try { await api.post('/api/recs/action', { key: r.key, action, ...body }); await store.sync(); store.toast('처리했습니다.'); }
    catch (e) { store.toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const toggle = (k) => setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  return (
    <div>
      <PageHead title="AI 업무총괄센터" desc={`${fmtDate(today)} 기준. 저장된 자료와 AI 업무 추천만으로 계산합니다(새 AI 호출 없음). 추천은 권장사항이며 법적 의무 여부는 담당자 확정(법적 구분)으로만 표시합니다.`} />
      {brief.lines?.length > 0 && <div className="card card-b mb-16"><ul className="plain">{brief.lines.map((l, i) => <li key={i} className={`notice ${TONE[l.tone] || ''} small mb-4`}>{l.to ? <a href={l.to} onClick={(e) => { e.preventDefault(); navigate(l.to); }}>{l.text}</a> : l.text}</li>)}</ul></div>}
      {board.snoozed > 0 && <p className="small muted">나중에 알림으로 미룬 추천 {board.snoozed}건은 목록에서 숨겼습니다(AI 업무 대응센터에서 볼 수 있음).</p>}
      <div className="today-grid">
        {TODAY_SECTIONS.map(([k, label]) => {
          const items = board.sections[k];
          return (
            <section key={k} className="card card-b" data-testid={`today-${k}`}>
              <button className="today-head" aria-expanded={open.has(k)} onClick={() => toggle(k)}><b>{label}</b> <Badge cls={items.length && ['urgent', 'overdue', 'review'].includes(k) ? 'red' : ''}>{items.length}</Badge></button>
              {open.has(k) && (items.length ? <><ul className="plain mt-8">{items.slice(0, shown(k)).map((x) => x.kind === 'rec'
                ? <RecRow key={`r${x.rec.key}`} r={x.rec} onAct={act} busy={busy} canEdit={store.canEdit} />
                : x.kind === 'season' ? <SeasonRow key={`s${x.topic.key}`} topic={x.topic} hits={x.hits} />
                : x.kind === 'repeat' ? <RepeatRow key={`p${x.rec.id}`} rec={x.rec} nextDue={x.nextDue} canEdit={store.canEdit} />
                : <RecordRow key={`d${x.rec.id}-${x.extra || ''}`} rec={x.rec} extra={x.dday !== undefined ? `D-${x.dday}` : x.extra || ''} />)}</ul>
                {items.length > shown(k) && <button className="btn sm mt-8" onClick={() => setMore((m) => ({ ...m, [k]: shown(k) + PAGE }))} data-testid={`today-more-${k}`}>더 보기({shown(k).toLocaleString()} / {items.length.toLocaleString()}건)</button>}</>
                : <Empty>해당 항목이 없습니다.</Empty>)}
            </section>
          );
        })}
      </div>
    </div>
  );
}
