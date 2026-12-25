import React, { useMemo, useState } from 'react';
import { useStore, navigate, useRoute, setQuery } from '../store.jsx';
import { effectiveDatesOf, titleOf, fmtDate, kstToday, addDays, weekStart, entityPath, dday, isOverdue, FLOW_CLOSED } from '../util.js';
import { PageHead, Empty, DemoBadge, Link, Modal } from '../components/ui.jsx';
import { expandRepeat, dueState, toICS, yearSummary, scheduleConflicts } from '@shared/calendarPlus.js';
import { OBL_CLOSED } from '@shared/obligation.js';
import { api } from '../api.js';
import { useRecs } from './Recs.jsx';

const STATE_CLS = { '기한 초과': 'red', '기한 임박': 'orange', 완료: 'green' };
// 4.5-M 브라우저 알림: 사용자가 버튼을 눌러 허용한 경우에만, 이 화면이 열려 있을 때 오늘·임박 일정을 한 번 알려 준다(서버 발송 없음).
const notifySupport = () => (typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported');

// 일정 유형별 색상 (구분 가능한 색상 + 텍스트 라벨 병기)
export const KIND_COLOR = {
  '법령 공포일': '#6a4ce2', '법령 시행일': '#c8282e', '신규 제도 적용일': '#e24d8b', '정기위험성평가': '#00a888', '수시위험성평가': '#008a17',
  '인정·재인정심사': '#257de0', '인정 유효기간 만료': '#f47230', '후속조치 완료 예정': '#12284a', '콘텐츠 제작': '#d28e05', '정기교육 자료 제작': '#a27100',
  '월간 보고서 작성': '#5f6b7c', '기타 안전보건 일정': '#8592a5',
  '사내 적용 준비기한': '#7a3fb0', '특별점검': '#b3261e', '교육 준비': '#8a6d00', '사업장 조치결과 제출기한': '#0b6e99', '법정 기한': '#9c1c4b',
  '안전보건교육': '#8a6d00', '안전검사': '#6b4f1d', '사업장 점검': '#b3261e', '업무보고': '#3d4b5f', '개인 일정': '#2f6f4f', 'AI 추천 업무 기한': '#c05a00', '법규 이행 기한': '#7b1fa2',
};

// 각 자료에 입력된 날짜를 캘린더 일정으로 자동 변환 (중복 등록 불필요)
export function buildEvents(store, recs = []) {
  const ev = [];
  const add = (rec, date, kind, label) => { if (date) ev.push({ key: `${rec.id}:${kind}:${date}`, date, kind, title: label || titleOf(rec), rec }); };
  for (const r of store.list('law_change')) { add(r, r.data.promulgatedAt, '법령 공포일'); { const ds = effectiveDatesOf(r); for (const d of ds) add(r, d, '법령 시행일', ds.length > 1 ? `${titleOf(r)} (조문별 시행일 ${ds.indexOf(d) + 1}/${ds.length})` : undefined); } add(r, r.data.companyApplyAt, '신규 제도 적용일', `[사내 적용] ${titleOf(r)}`); }
  for (const r of store.list('info')) { add(r, r.data.effectiveAt, '법령 시행일', `[시행] ${titleOf(r)}`); add(r, r.data.applyAt, '신규 제도 적용일'); if (r.data.followupNeeded && r.data.followupStatus !== '완료') add(r, r.data.followupDue, '후속조치 완료 예정'); }
  // 업무: 원본 업무의 기한을 그대로 일정으로 표시(별도 일정 등록 없음 → 중복 없음, 원본 변경 시 자동 반영)
  const tasks = store.list('task');
  const parents = new Set(tasks.map((t) => Number(t.data.parentTask)).filter(Boolean));
  const open = (t) => (t.data.flow ? !FLOW_CLOSED.includes(t.data.flow) : !['완료', '보류', '해당 없음'].includes(t.data.status));
  for (const r of tasks) {
    if (!open(r)) continue;
    const kind = r.data.workKind === '특별 안전점검' ? '특별점검' : r.data.workKind === '안전보건교육' ? '교육 준비' : r.data.workKind === '인정·재인정 심사 준비' ? '인정·재인정심사' : /위험성평가/.test(r.data.workKind || '') ? '수시위험성평가' : '후속조치 완료 예정';
    if (parents.has(r.id)) {
      const kids = tasks.filter((k) => Number(k.data.parentTask) === r.id);
      const left = kids.filter(open).length;
      if (left) add(r, r.data.dueAt, '사업장 조치결과 제출기한', `[사업장 제출 ${left}/${kids.length}곳 미완료] ${titleOf(r)}`);
    } else if (r.data.parentTask) {
      const p = store.get(r.data.parentTask);
      if (!p || p.data.dueAt !== r.data.dueAt) add(r, r.data.dueAt, '사업장 조치결과 제출기한'); // 공통 기한과 같으면 공통 업무 일정 하나로 표시
    } else add(r, r.data.dueAt, kind);
    if (r.data.internalDue && r.data.internalDue !== r.data.dueAt) add(r, r.data.internalDue, '사내 적용 준비기한', `[사내 준비] ${titleOf(r)}`);
    if (r.data.legalDue) add(r, r.data.legalDue, '법정 기한', `[법정 기한] ${titleOf(r)}`);
  }
  for (const r of store.list('content')) if (!['배포 완료', '보류'].includes(r.data.status)) { const k = r.data.contentType === '정기 안전보건교육' ? '정기교육 자료 제작' : '콘텐츠 제작'; add(r, r.data.planAt, k, `[제작 시작] ${titleOf(r)}`); add(r, r.data.dueAt, k); }
  for (const r of store.list('cert')) { add(r, r.data.auditAt, '인정·재인정심사', `[심사] ${titleOf(r)}`); add(r, r.data.validUntil, '인정 유효기간 만료', `[유효기간 만료] ${titleOf(r)}`); }
  for (const r of store.list('ra')) add(r, r.data.dueAt, r.data.section === '수시위험성평가' ? '수시위험성평가' : r.data.section === '우수사업장 인정·재인정' ? '인정·재인정심사' : '정기위험성평가');
  for (const r of store.list('checklist')) if (!r.data.isTemplate) add(r, r.data.dueAt, /인정/.test(r.data.ctype || '') ? '인정·재인정심사' : /위험성평가/.test(r.data.ctype || '') ? '정기위험성평가' : '기타 안전보건 일정', `[체크리스트] ${titleOf(r)}`);
  // 5-F 법규 이행 항목: 법정기한(있으면) 또는 내부 목표일, 종결 전만
  for (const r of store.list('obligation')) if (!OBL_CLOSED.includes(r.data.status)) { if (r.data.legalDue) add(r, r.data.legalDue, '법규 이행 기한', `[법정기한] ${titleOf(r)}`); else add(r, r.data.dueAt, '법규 이행 기한'); }
  const today0 = kstToday(); const winFrom = addDays(today0, -400); const winTo = addDays(today0, 730);
  for (const r of store.list('event')) {
    const k = r.data.kind || '기타 안전보건 일정';
    if (r.data.repeat && r.data.repeat !== '반복 안 함') { for (const d of expandRepeat(r.data.date, r.data.repeat, r.data.repeatUntil, winFrom, winTo)) add(r, d, k, `↻ ${titleOf(r)}`); }
    else if (r.data.endDate && r.data.endDate > r.data.date) { let d = r.data.date; while (d <= r.data.endDate) { add(r, d, k); d = addDays(d, 1); } } else add(r, r.data.date, k);
  }
  // AI 추천 업무: 처리 전 추천의 권장 기한(법적 기한 아님)
  for (const x of recs || []) if (x.dueAt && !['검토 완료', '완료', '해당 없음', '보류'].includes(x.status) && !(x.snoozeUntil)) ev.push({ key: `rec:${x.key}`, date: x.dueAt, kind: 'AI 추천 업무 기한', title: `[권장] ${x.title}`, link: `/recs?key=${encodeURIComponent(x.key)}` });
  for (const e of ev) { const rec = e.rec; const done = rec?.type === 'event' ? !!rec.data.done : false; e.done = done; e.state = dueState(e.date, today0, done); e.priority = rec?.data.priority || ''; }
  // 월간 보고서 작성일 (설정의 작성 기준일)
  const day = String(store.settings.reportDay || 5).padStart(2, '0');
  const today = kstToday();
  for (let i = -2; i <= 6; i++) {
    const d = new Date(today.slice(0, 7) + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + i);
    const ym = d.toISOString().slice(0, 7);
    ev.push({ key: `report:${ym}`, date: `${ym}-${day}`, kind: '월간 보고서 작성', title: '월간 업무 보고서 작성', link: '/reports' });
  }
  return ev;
}

function ConflictButton({ events, today }) {
  const store = useStore(); const [open, setOpen] = useState(false);
  const list = useMemo(() => scheduleConflicts(events, { from: today, to: addDays(today, 90) }), [events, today]);
  return <>
    <button className={`btn sm ${list.length ? 'warn' : ''}`} data-testid="cal-conflicts" onClick={() => setOpen(true)}>일정 겹침 확인{list.length ? ` (${list.length})` : ''}</button>
    {open && <Modal title="일정 겹침 확인(앞으로 90일)" onClose={() => setOpen(false)}>
      <p className="small muted">같은 날·같은 사업장에 주요 일정(심사·법정 기한·점검·교육·위험성평가·법령 시행·법규 이행 기한)이 2건 이상인 날입니다. 자동으로 옮기지 않으니 담당자가 확인하세요.</p>
      {!list.length ? <p>겹치는 주요 일정이 없습니다.</p> : <ul>{list.map((c) => <li key={`${c.date}${c.site}`}><b>{fmtDate(c.date)}</b> · {c.site ? store.get(c.site)?.data?.name || `사업장 ${c.site}` : '사업장 미지정'}<ul className="small">{c.items.map((e) => <li key={e.key}><a href="#" onClick={(ev) => { ev.preventDefault(); navigate(e.link || entityPath(e.rec)); }}>{e.kind} — {e.title}</a></li>)}</ul></li>)}</ul>}
    </Modal>}
  </>;
}

const DOW = ['월', '화', '수', '목', '금', '토', '일'];

export default function CalendarPage() {
  const store = useStore();
  const { query } = useRoute();
  const today = kstToday();
  const view = query.view || (window.innerWidth < 720 ? 'list' : 'month');
  const cur = query.date || today;
  const [hidden, setHidden] = useState(() => new Set(JSON.parse(localStorage.getItem('si:calHidden') || '[]')));
  const [onlyDemo] = useState(false);
  const { recs } = useRecs();
  const q = (query.q || '').trim().toLowerCase();
  const events = useMemo(() => buildEvents(store, recs).filter((e) => !hidden.has(e.kind) && (!onlyDemo || e.rec?.demo) && (!q || `${e.title} ${e.kind}`.toLowerCase().includes(q)) && (query.st !== 'open' || e.state !== '완료')), [store, recs, hidden, onlyDemo, q, query.st]);
  const [perm, setPerm] = useState(notifySupport);
  const askNotify = async () => { if (perm === 'unsupported') return; const p = await window.Notification.requestPermission(); setPerm(p); if (p === 'granted') store.toast('이 브라우저에서 일정 알림을 허용했습니다.'); };
  React.useEffect(() => {
    if (perm !== 'granted') return;
    const k = `si:calNotified:${today}`; if (localStorage.getItem(k)) return; // 하루 한 번만(중복 알림 방지)
    const due = events.filter((e) => e.date === today && e.state !== '완료');
    const over = events.filter((e) => e.state === '기한 초과' && e.rec?.type === 'event').length;
    if (!due.length && !over) return;
    try { new window.Notification('오늘의 안전보건 일정', { body: `오늘 ${due.length}건${over ? ` · 기한 초과 ${over}건` : ''}`, tag: k }); localStorage.setItem(k, '1'); } catch { /* 모바일 일부 브라우저는 서비스 워커 없이는 표시 불가 */ }
  }, [perm, events, today]);
  const exportIcs = () => {
    const rows = events.filter((e) => e.state !== '완료').map((e) => ({ ...e, url: `${location.origin}${e.link || (e.rec ? entityPath(e.rec) : '')}` }));
    const blob = new Blob([toICS(rows, { stamp: new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', host: location.host })], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `safety-calendar-${today}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    store.toast(`일정 ${rows.length}건을 .ics 파일로 내보냈습니다(완료 일정 제외).`);
  };
  const toggleDone = async (e, ev) => { ev.stopPropagation(); if (!e.rec || e.rec.type !== 'event' || !store.canEdit) return; try { await api.patch(`/api/records/${e.rec.id}`, { data: { done: !e.rec.data.done } }); await store.sync(); } catch (er) { store.toast(er.message, 'error'); } };
  const byDate = useMemo(() => { const m = new Map(); for (const e of events) { if (!m.has(e.date)) m.set(e.date, []); m.get(e.date).push(e); } return m; }, [events]);
  const go = (e) => navigate(e.link || entityPath(e.rec));
  const toggleKind = (k) => setHidden((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); localStorage.setItem('si:calHidden', JSON.stringify([...n])); return n; });

  const move = (dir) => {
    const d = new Date(cur + 'T00:00:00Z');
    if (view === 'year') d.setUTCFullYear(d.getUTCFullYear() + dir, 0, 1);
    else if (view === 'month' || view === 'list') d.setUTCMonth(d.getUTCMonth() + dir, 1);
    else if (view === 'week') d.setUTCDate(d.getUTCDate() + 7 * dir);
    else d.setUTCDate(d.getUTCDate() + dir);
    setQuery({ date: d.toISOString().slice(0, 10) });
  };
  const Ev = ({ e }) => <span className={`cal-ev ${e.state === '완료' ? 'done' : e.state === '기한 초과' ? 'over' : ''}`} style={{ borderLeftColor: KIND_COLOR[e.kind] }} title={`${e.kind} · ${e.title}${e.state ? ` · ${e.state}` : ''}`} onClick={() => go(e)}>{e.priority === '긴급' ? '❗' : ''}{e.rec?.demo && !e.title.includes('[DEMO]') ? '[DEMO] ' : ''}{e.title}</span>;

  let body;
  if (view === 'month') {
    const first = cur.slice(0, 8) + '01';
    const start = weekStart(first);
    const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
    body = (
      <div className="cal-grid">
        {DOW.map((d, i) => <div key={d} className={`cal-dow ${i === 6 ? 'sun' : i === 5 ? 'sat' : ''}`}>{d}</div>)}
        {days.map((d, i) => {
          const list = byDate.get(d) || [];
          return (
            <div key={d} className={`cal-cell ${d.slice(0, 7) !== cur.slice(0, 7) ? 'other' : ''} ${d === today ? 'today' : ''}`}>
              <div className={`cal-day ${i % 7 === 6 ? 'sun' : i % 7 === 5 ? 'sat' : ''}`} onClick={() => setQuery({ view: 'day', date: d })}>{Number(d.slice(8))}</div>
              {list.slice(0, 3).map((e) => <Ev key={e.key} e={e} />)}
              {list.length > 3 && <span className="cal-more" onClick={() => setQuery({ view: 'day', date: d })}>+{list.length - 3}건 더보기</span>}
            </div>
          );
        })}
      </div>
    );
  } else if (view === 'week') {
    const start = weekStart(cur);
    body = <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>{Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d, i) => (
      <div key={d} className="card" style={{ minHeight: 200, outline: d === today ? '2px solid var(--primary)' : '' }}><div className="card-h"><b className={i === 6 ? 'sun' : i === 5 ? 'sat' : ''}>{DOW[i]} {fmtDate(d).slice(5)}</b></div><div className="card-b" style={{ padding: 6 }}>{(byDate.get(d) || []).map((e) => <Ev key={e.key} e={e} />)}</div></div>))}</div>;
  } else if (view === 'year') {
    const y = cur.slice(0, 4); const months = yearSummary(events, y);
    body = <div className="card card-b" data-testid="cal-year"><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
      {months.map((m) => <button key={m.ym} className="kpi" style={{ textAlign: 'left' }} onClick={() => setQuery({ view: 'month', date: `${m.ym}-01` })}>
        <div className="k">{Number(m.ym.slice(5))}월 {m.ym === today.slice(0, 7) && <span className="badge">이번 달</span>}</div>
        <div className="v">{m.total}<small>건</small>{m.over ? <small className="text-danger"> · 기한 초과 {m.over}</small> : null}</div>
        <div className="small muted">{Object.entries(m.kinds).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} ${n}`).join(' · ') || '일정 없음'}</div>
      </button>)}</div></div>;
  } else if (view === 'day') {
    const list = byDate.get(cur) || [];
    body = list.length ? <ul className="wlist card">{list.map((e) => <li key={e.key} onClick={() => go(e)}><span className="badge" style={{ background: KIND_COLOR[e.kind], color: '#fff' }}>{e.kind}</span><div className="wt"><div className="t">{e.rec && <DemoBadge rec={e.rec} />} {e.title}</div>{e.rec && <div className="small muted">{e.rec.code}{isOverdue(e.rec) && e.state !== '기한 초과' ? ' · 기한 초과' : ''}</div>}</div>{e.state && e.state !== '예정' && <span className={`badge ${STATE_CLS[e.state] || ''}`}>{e.state}</span>}{e.rec?.type === 'event' && store.canEdit && <button className="btn xs" onClick={(ev) => toggleDone(e, ev)}>{e.done ? '완료 취소' : '완료'}</button>}</li>)}</ul> : <div className="card"><Empty>이 날짜에 일정이 없습니다.</Empty></div>;
  } else {
    const ym = cur.slice(0, 7);
    const list = events.filter((e) => e.date.startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date));
    body = list.length ? (
      <div className="card"><table className="tbl"><thead><tr><th>일자</th><th>유형</th><th>일정</th><th className="hide-sm">D-day</th><th>상태</th></tr></thead><tbody>{list.map((e) => (
        <tr key={e.key} onClick={() => go(e)} style={{ cursor: 'pointer' }} className={e.date === today ? 'sel' : ''}><td className="nowrap">{fmtDate(e.date)}</td><td><span className="badge" style={{ background: KIND_COLOR[e.kind], color: '#fff' }}>{e.kind}</span></td><td>{e.rec && <DemoBadge rec={e.rec} />} {e.title}</td><td className="hide-sm small muted">{dday(e.date)}</td><td>{e.state && e.state !== '예정' && <span className={`badge ${STATE_CLS[e.state] || ''}`}>{e.state}</span>}{e.rec?.type === 'event' && store.canEdit && <button className="btn xs ml-8" onClick={(ev) => toggleDone(e, ev)}>{e.done ? '완료 취소' : '완료'}</button>}</td></tr>))}</tbody></table></div>
    ) : <div className="card"><Empty>이 달의 일정이 없습니다.</Empty></div>;
  }

  const title = view === 'year' ? `${cur.slice(0, 4)}년` : view === 'day' ? fmtDate(cur) : view === 'week' ? `${fmtDate(weekStart(cur))} ~ ${fmtDate(addDays(weekStart(cur), 6))}` : `${cur.slice(0, 4)}년 ${Number(cur.slice(5, 7))}월`;
  return (
    <div>
      <PageHead crumb="08" title="안전보건 캘린더" desc="각 정보·업무에 입력된 날짜가 자동으로 표시됩니다. 일정을 클릭하면 해당 상세화면으로 이동합니다.">
        {store.canEdit && <button className="btn" onClick={() => store.openForm({ type: 'event', defaults: { date: view === 'day' ? cur : today, kind: '기타 안전보건 일정' }, goAfter: false })}>+ 기타 일정 등록</button>}
        <Link className="btn" to="/events">직접 등록 일정 관리</Link>
        {store.isAdmin && <Link className="btn ghost" to="/settings?tab=alerts">알림 기준({(store.settings.alertDays || []).join('·')}일 전)</Link>}
      </PageHead>
      <div className="card card-b mb-16">
        <div className="row between">
          <div className="row"><button className="btn sm" onClick={() => move(-1)}>‹</button><b style={{ minWidth: 160, textAlign: 'center' }}>{title}</b><button className="btn sm" onClick={() => move(1)}>›</button><button className="btn sm" onClick={() => setQuery({ date: '' })}>오늘</button></div>
          <div className="btn-group">{[['year', '연간'], ['month', '월간'], ['week', '주간'], ['day', '일간'], ['list', '목록']].map(([k, l]) => <button key={k} className={`btn sm ${view === k ? 'on' : ''}`} onClick={() => setQuery({ view: k })}>{l}</button>)}</div>
        </div>
        <div className="row mt-8" style={{ gap: 8, flexWrap: 'wrap' }} data-testid="cal-tools">
          <input className="input" style={{ minWidth: 180 }} placeholder="일정 검색" value={query.q || ''} onChange={(e) => setQuery({ q: e.target.value })} aria-label="일정 검색" />
          <label className="check small"><input type="checkbox" checked={query.st === 'open'} onChange={(e) => setQuery({ st: e.target.checked ? 'open' : '' })} /> 완료 일정 숨기기</label>
          <button className="btn sm" onClick={exportIcs} data-testid="cal-ics">캘린더 내보내기(.ics)</button>
          <button className="btn sm no-print" onClick={() => window.print()} data-testid="cal-print">인쇄</button>
          <ConflictButton events={events} today={today} />
          {perm === 'unsupported' ? <span className="small muted">이 브라우저는 알림을 지원하지 않습니다 — 앱 내부 알림센터를 이용하세요.</span>
            : perm === 'granted' ? <span className="small muted">브라우저 알림 허용됨(이 화면이 열려 있을 때 하루 한 번)</span>
            : perm === 'denied' ? <span className="small muted">브라우저 알림이 차단되어 있습니다 — 브라우저 사이트 설정에서 바꿀 수 있습니다.</span>
            : <button className="btn sm ghost" onClick={askNotify}>브라우저 알림 받기</button>}
        </div>
        <div className="legend mt-8">{Object.entries(KIND_COLOR).map(([k, c]) => <span key={k} style={{ cursor: 'pointer', opacity: hidden.has(k) ? 0.35 : 1 }} onClick={() => toggleKind(k)} title="클릭하여 표시/숨김"><i style={{ background: c }} />{k}</span>)}</div>
      </div>
      {body}
    </div>
  );
}
