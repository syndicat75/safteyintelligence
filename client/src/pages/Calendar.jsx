import React, { useMemo, useState } from 'react';
import { useStore, navigate, useRoute, setQuery } from '../store.jsx';
import { effectiveDatesOf, titleOf, fmtDate, kstToday, addDays, weekStart, entityPath, dday, isOverdue, FLOW_CLOSED } from '../util.js';
import { PageHead, Empty, DemoBadge, Link } from '../components/ui.jsx';

// 일정 유형별 색상 (구분 가능한 색상 + 텍스트 라벨 병기)
export const KIND_COLOR = {
  '법령 공포일': '#6a4ce2', '법령 시행일': '#c8282e', '신규 제도 적용일': '#e24d8b', '정기위험성평가': '#00a888', '수시위험성평가': '#008a17',
  '인정·재인정심사': '#257de0', '인정 유효기간 만료': '#f47230', '후속조치 완료 예정': '#12284a', '콘텐츠 제작': '#d28e05', '정기교육 자료 제작': '#a27100',
  '월간 보고서 작성': '#5f6b7c', '기타 안전보건 일정': '#8592a5',
  '사내 적용 준비기한': '#7a3fb0', '특별점검': '#b3261e', '교육 준비': '#8a6d00', '사업장 조치결과 제출기한': '#0b6e99', '법정 기한': '#9c1c4b',
};

// 각 자료에 입력된 날짜를 캘린더 일정으로 자동 변환 (중복 등록 불필요)
export function buildEvents(store) {
  const ev = [];
  const add = (rec, date, kind, label) => { if (date) ev.push({ key: `${rec.id}:${kind}:${date}`, date, kind, title: label || titleOf(rec), rec }); };
  for (const r of store.list('law_change')) { add(r, r.data.promulgatedAt, '법령 공포일'); { const ds = effectiveDatesOf(r); for (const d of ds) add(r, d, '법령 시행일', ds.length > 1 ? `${titleOf(r)} (조문별 시행일 ${ds.indexOf(d) + 1}/${ds.length})` : undefined); } add(r, r.data.companyApplyAt, '신규 제도 적용일', `[사내 적용] ${titleOf(r)}`); }
  for (const r of store.list('info')) { add(r, r.data.effectiveAt, '법령 시행일', `[시행] ${titleOf(r)}`); add(r, r.data.applyAt, '신규 제도 적용일'); if (r.data.followupNeeded && r.data.followupStatus !== '완료') add(r, r.data.followupDue, '후속조치 완료 예정'); }
  // 업무: 원본 업무의 기한을 그대로 일정으로 표시(별도 일정 등록 없음 → 중복 없음, 원본 변경 시 자동 반영)
  const tasks = store.list('task');
  const parents = new Set(tasks.map((t) => Number(t.data.parentTask)).filter(Boolean));
  const open = (t) => (t.data.flow ? !FLOW_CLOSED.includes(t.data.flow) : !['완료', '보류'].includes(t.data.status));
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
  for (const r of store.list('event')) {
    if (r.data.endDate && r.data.endDate > r.data.date) { let d = r.data.date; while (d <= r.data.endDate) { add(r, d, r.data.kind || '기타 안전보건 일정'); d = addDays(d, 1); } } else add(r, r.data.date, r.data.kind || '기타 안전보건 일정');
  }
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

const DOW = ['월', '화', '수', '목', '금', '토', '일'];

export default function CalendarPage() {
  const store = useStore();
  const { query } = useRoute();
  const today = kstToday();
  const view = query.view || (window.innerWidth < 720 ? 'list' : 'month');
  const cur = query.date || today;
  const [hidden, setHidden] = useState(() => new Set(JSON.parse(localStorage.getItem('si:calHidden') || '[]')));
  const [onlyDemo] = useState(false);
  const events = useMemo(() => buildEvents(store).filter((e) => !hidden.has(e.kind) && (!onlyDemo || e.rec?.demo)), [store, hidden, onlyDemo]);
  const byDate = useMemo(() => { const m = new Map(); for (const e of events) { if (!m.has(e.date)) m.set(e.date, []); m.get(e.date).push(e); } return m; }, [events]);
  const go = (e) => navigate(e.link || entityPath(e.rec));
  const toggleKind = (k) => setHidden((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); localStorage.setItem('si:calHidden', JSON.stringify([...n])); return n; });

  const move = (dir) => {
    const d = new Date(cur + 'T00:00:00Z');
    if (view === 'month' || view === 'list') d.setUTCMonth(d.getUTCMonth() + dir, 1);
    else if (view === 'week') d.setUTCDate(d.getUTCDate() + 7 * dir);
    else d.setUTCDate(d.getUTCDate() + dir);
    setQuery({ date: d.toISOString().slice(0, 10) });
  };
  const Ev = ({ e }) => <span className="cal-ev" style={{ borderLeftColor: KIND_COLOR[e.kind] }} title={`${e.kind} · ${e.title}`} onClick={() => go(e)}>{e.rec?.demo && !e.title.includes('[DEMO]') ? '[DEMO] ' : ''}{e.title}</span>;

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
  } else if (view === 'day') {
    const list = byDate.get(cur) || [];
    body = list.length ? <ul className="wlist card">{list.map((e) => <li key={e.key} onClick={() => go(e)}><span className="badge" style={{ background: KIND_COLOR[e.kind], color: '#fff' }}>{e.kind}</span><div className="wt"><div className="t">{e.rec && <DemoBadge rec={e.rec} />} {e.title}</div>{e.rec && <div className="small muted">{e.rec.code}{isOverdue(e.rec) ? ' · 기한 초과' : ''}</div>}</div></li>)}</ul> : <div className="card"><Empty>이 날짜에 일정이 없습니다.</Empty></div>;
  } else {
    const ym = cur.slice(0, 7);
    const list = events.filter((e) => e.date.startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date));
    body = list.length ? (
      <div className="card"><table className="tbl"><thead><tr><th>일자</th><th>유형</th><th>일정</th><th className="hide-sm">D-day</th></tr></thead><tbody>{list.map((e) => (
        <tr key={e.key} onClick={() => go(e)} style={{ cursor: 'pointer' }} className={e.date === today ? 'sel' : ''}><td className="nowrap">{fmtDate(e.date)}</td><td><span className="badge" style={{ background: KIND_COLOR[e.kind], color: '#fff' }}>{e.kind}</span></td><td>{e.rec && <DemoBadge rec={e.rec} />} {e.title}</td><td className="hide-sm small muted">{dday(e.date)}</td></tr>))}</tbody></table></div>
    ) : <div className="card"><Empty>이 달의 일정이 없습니다.</Empty></div>;
  }

  const title = view === 'day' ? fmtDate(cur) : view === 'week' ? `${fmtDate(weekStart(cur))} ~ ${fmtDate(addDays(weekStart(cur), 6))}` : `${cur.slice(0, 4)}년 ${Number(cur.slice(5, 7))}월`;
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
          <div className="btn-group">{[['month', '월간'], ['week', '주간'], ['day', '일간'], ['list', '목록']].map(([k, l]) => <button key={k} className={`btn sm ${view === k ? 'on' : ''}`} onClick={() => setQuery({ view: k })}>{l}</button>)}</div>
        </div>
        <div className="legend mt-8">{Object.entries(KIND_COLOR).map(([k, c]) => <span key={k} style={{ cursor: 'pointer', opacity: hidden.has(k) ? 0.35 : 1 }} onClick={() => toggleKind(k)} title="클릭하여 표시/숨김"><i style={{ background: c }} />{k}</span>)}</div>
      </div>
      {body}
    </div>
  );
}
