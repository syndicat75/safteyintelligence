// 5.5-G 업무 후속관리 화면(/tasks/followup).
// 기록된 기한·상태·변경일만으로 계산한다(AI 호출 없음). 완료·조치결과는 담당자가 확인하며 이 화면은 업무를 완료로 바꾸지 않는다.
import React, { useMemo, useState } from 'react';
import { useStore, navigate, useRoute, setQuery } from '../store.jsx';
import { api } from '../api.js';
import { fmtDate, kstToday } from '../util.js';
import { PageHead, Badge, Empty, Link } from '../components/ui.jsx';
import { StateBadge } from '../components/TaskFollowPanel.jsx';
import {
  FOLLOW_STATES, FOLLOW_STATE_HELP, followState, isOpenTask, classify, OPEN_CLASSES, recommendOrder, effectChecks,
  taskDue, foundOf, REPEAT_TEMPLATES, suggestFollowupAt, STALE_DAYS,
} from '@shared/followup.js';

const touch = (t) => String(t.updatedAt || t.createdAt || '').slice(0, 10);
const CLASS_TONE = { overdue: 'red', dueSoon: 'orange', stale: 'red', fix: 'orange', waiting: 'indigo', noOwner: 'gray', noDue: 'gray', new: '', going: 'blue' };

function TaskRow({ t, today, extra }) {
  const store = useStore();
  return (
    <tr data-testid="fu-row">
      <td><Link to={`/tasks/${t.id}`}><span className="muted small">{t.code}</span> {t.data.title}</Link>{extra && <div className="small muted">{extra}</div>}</td>
      <td><StateBadge s={followState(t, today)} /></td>
      <td className="small">{taskDue(t) ? fmtDate(taskDue(t)) : <span className="muted">미지정</span>}</td>
      <td className="small">{store.userName(t.data.assignee) || (t.data.site ? store.get(t.data.site)?.data?.name || '사업장' : <span className="muted">미지정</span>)}</td>
      <td className="small muted">{fmtDate(touch(t))}</td>
    </tr>
  );
}
function TaskTable({ rows, today, extraOf, empty = '해당 업무가 없습니다.' }) {
  if (!rows.length) return <Empty icon="✅">{empty}</Empty>;
  return (
    <div className="table-wrap"><table className="tbl compact">
      <thead><tr><th>업무</th><th>상태</th><th>처리기한</th><th>담당</th><th>최근 변경</th></tr></thead>
      <tbody>{rows.map((t) => <TaskRow key={t.id} t={t} today={today} extra={extraOf?.(t)} />)}</tbody>
    </table></div>
  );
}

function CarryPanel() {
  const store = useStore();
  const [data, setData] = useState(null);
  const [pick, setPick] = useState(() => new Set());
  const [dueMode, setDueMode] = useState('keep');
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    try { const r = await api.get('/api/tasks/carry'); setData(r); setPick(new Set(r.candidates.map((c) => c.id))); } catch (e) { store.toast(e.message, 'error'); }
    setBusy(false);
  }
  async function run() {
    if (!pick.size) return;
    if (!(await store.confirm(`선택한 미완료 업무 ${pick.size}건을 ${data.month}로 이월합니다.\n상태·완료 여부는 바꾸지 않으며${dueMode === 'monthEnd' ? ', 기한은 이번 달 말일로 바꾸고 원래 기한을 기록합니다' : ', 기한은 그대로 둡니다'}. 되돌리기로 이전 값으로 복구할 수 있습니다. 계속할까요?`, { ok: '이월' }))) return;
    setBusy(true);
    try { const r = await api.post('/api/tasks/carry', { ids: [...pick], dueMode }); await store.sync(r.ids); store.toast(`${r.carried}건을 이월했습니다.${r.skipped ? ` 대상이 아닌 ${r.skipped}건은 건너뛰었습니다.` : ''}`); await load(); } catch (e) { store.toast(e.message, 'error'); }
    setBusy(false);
  }
  async function undo() {
    if (!(await store.confirm(`${data.month} 이월 ${data.undoable}건을 이전 값(이월 전 기한·표시)으로 되돌립니다. 계속할까요?`, { ok: '되돌리기' }))) return;
    setBusy(true);
    try { const r = await api.post('/api/tasks/carry/undo', { month: data.month }); await store.sync(); store.toast(`${r.restored}건을 되돌렸습니다.`); await load(); } catch (e) { store.toast(e.message, 'error'); }
    setBusy(false);
  }
  const toggle = (id) => setPick((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="card mb-16" data-testid="fu-carry">
      <div className="card-h"><h3>월간 미완료 업무 이월</h3><button className="btn sm" data-testid="fu-carry-preview" disabled={busy} onClick={load}>{data ? '다시 미리보기' : '이월 대상 미리보기'}</button></div>
      <div className="card-b">
        <div className="small muted mb-8">이번 달 1일 전이 기한인 미완료 업무를 이번 달 업무로 넘깁니다. 미리보기 → 선택 실행 → 되돌리기 순서이며, 업무를 완료로 바꾸지 않습니다.</div>
        {data && (
          <>
            {data.candidates.length ? (
              <>
                <div className="row mb-8" style={{ gap: 12, flexWrap: 'wrap' }}>
                  <label className="small"><input type="radio" name="fu-due" checked={dueMode === 'keep'} onChange={() => setDueMode('keep')} /> 기한 유지(기한 초과로 계속 표시)</label>
                  <label className="small"><input type="radio" name="fu-due" data-testid="fu-carry-monthend" checked={dueMode === 'monthEnd'} onChange={() => setDueMode('monthEnd')} /> 기한을 이번 달 말일로 변경(원래 기한 기록)</label>
                </div>
                <div className="table-wrap"><table className="tbl compact">
                  <thead><tr><th style={{ width: 32 }} /><th>업무</th><th>기존 기한</th><th>상태</th><th>이월 횟수</th></tr></thead>
                  <tbody>{data.candidates.map((c) => (
                    <tr key={c.id} data-testid="fu-carry-row"><td><input type="checkbox" checked={pick.has(c.id)} onChange={() => toggle(c.id)} aria-label={`${c.title} 선택`} /></td>
                      <td><Link to={`/tasks/${c.id}`}><span className="muted small">{c.code}</span> {c.title}</Link></td><td className="small">{fmtDate(c.due)}</td><td><StateBadge s={c.state} /></td><td className="small">{c.carryCount}</td></tr>
                  ))}</tbody>
                </table></div>
                <button className="btn primary mt-8" data-testid="fu-carry-run" disabled={busy || !pick.size} onClick={run}>선택한 {pick.size}건 {data.month}로 이월</button>
              </>
            ) : <Empty icon="✅">{data.month}로 이월할 미완료 업무가 없습니다.</Empty>}
            {data.undoable > 0 && <button className="btn mt-8" style={{ marginLeft: 8 }} data-testid="fu-carry-undo" disabled={busy} onClick={undo}>{data.month} 이월 되돌리기({data.undoable}건)</button>}
          </>
        )}
      </div>
    </div>
  );
}

function TemplatePanel() {
  const store = useStore();
  const [busy, setBusy] = useState('');
  async function addTask(t, force = false) {
    setBusy(t.key);
    try {
      const r = await api.post(`/api/tasks/templates/${t.key}`, force ? { force: true } : {});
      await store.sync([r.record.id]); store.toast(`'${r.record.data.title}' 업무를 등록했습니다.`);
    } catch (e) {
      if (e.status === 409 && e.body?.duplicates?.length) {
        const d = e.body.duplicates[0];
        if (await store.confirm(`같은 업무가 이미 처리 중입니다: ${d.code} ${d.title}\n그래도 새로 등록할까요?`, { ok: '그래도 등록' })) { setBusy(''); return addTask(t, true); }
      } else store.toast(e.message, 'error');
    }
    setBusy('');
  }
  async function addRule(t) {
    setBusy(`r:${t.key}`);
    try { await api.post('/api/admin/automations', t.rule); store.toast(`'${t.rule.name}' 자동화 규칙을 꺼진 상태로 만들었습니다. 자동화 화면에서 사전 점검 후 켜세요.`); } catch (e) { store.toast(e.message, 'error'); }
    setBusy('');
  }
  return (
    <div className="card mb-16" data-testid="fu-templates">
      <div className="card-h"><h3>반복업무 템플릿</h3>{store.isAdmin && <Link className="btn sm" to="/automations">자동화 규칙 관리</Link>}</div>
      <div className="card-b">
        <div className="small muted mb-8">업무 등록은 같은 업무가 처리 중이면 먼저 알려 줍니다. 자동화 규칙은 기존 자동화(앱 안 알림)로 만들며 <b>항상 꺼진 상태</b>로 저장됩니다 — 사전 점검 후 관리자가 켭니다. 주기·대상은 사내 기준에 맞게 조정하세요(법정 주기를 단정하지 않음).</div>
        <div className="table-wrap"><table className="tbl compact">
          <thead><tr><th>템플릿</th><th>반복</th><th>자동화 규칙(꺼진 상태로 생성)</th><th /></tr></thead>
          <tbody>{REPEAT_TEMPLATES.map((t) => (
            <tr key={t.key} data-testid={`fu-tpl-${t.key}`}>
              <td><b>{t.label}</b>{t.task && <div className="small muted">{t.task.deliverable}</div>}</td>
              <td className="small">{t.repeat || '—'}</td>
              <td className="small">{t.rule.name}</td>
              <td><div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                {t.task && store.canEdit && <button className="btn xs" data-testid="fu-tpl-task" disabled={!!busy} onClick={() => addTask(t)}>업무 등록</button>}
                {store.isAdmin && <button className="btn xs" data-testid="fu-tpl-rule" disabled={!!busy} onClick={() => addRule(t)}>규칙 만들기</button>}
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>
    </div>
  );
}

export function TaskFollowupPage() {
  const store = useStore();
  const { query } = useRoute();
  const today = kstToday();
  const tasks = useMemo(() => store.scoped('task').filter((t) => !t.deletedAt), [store.records]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => { const m = Object.fromEntries(FOLLOW_STATES.map((s) => [s, 0])); for (const t of tasks) m[followState(t, today)]++; return m; }, [tasks, today]);
  const open = useMemo(() => tasks.filter(isOpenTask), [tasks]);
  const byClass = useMemo(() => { const m = Object.fromEntries(OPEN_CLASSES.map(([k]) => [k, []])); for (const t of open) for (const c of classify(t, today)) m[c].push(t); return m; }, [open, today]);
  const recs = useMemo(() => recommendOrder(tasks, today, { linkedIncidentsOf: (t) => store.linked(t.id, 'incident').length, limit: 10 }), [tasks, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const eff = useMemo(() => effectChecks(tasks, today), [tasks, today]);
  const cls = OPEN_CLASSES.some(([k]) => k === query.cls) ? query.cls : 'overdue';
  const state = FOLLOW_STATES.includes(query.state) ? query.state : '';
  const sortDue = (a, b) => String(taskDue(a) || '9999').localeCompare(String(taskDue(b) || '9999')) || a.id - b.id;
  const list = state ? tasks.filter((t) => followState(t, today) === state).sort(sortDue) : [...byClass[cls]].sort(cls === 'stale' ? (a, b) => touch(a).localeCompare(touch(b)) : sortDue);
  async function setFollowup(t) {
    try { const r = await api.patch(`/api/records/${t.id}`, { data: { followupAt: suggestFollowupAt(t, today) } }); store.patchRecord(r.record); store.toast('효과 확인일을 지정했습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div>
      <PageHead crumb="07" title="업무 후속관리" desc="기록된 처리기한·상태·최근 변경일로 미처리 업무를 자동 분류합니다(AI 판단 없음). 업무 완료와 조치결과는 담당자가 확인하며, 이 화면은 업무를 완료로 바꾸지 않습니다.">
        <Link className="btn" to="/tasks">업무 목록</Link>
        <Link className="btn" to="/today">업무총괄센터</Link>
      </PageHead>

      <div className="card mb-16" data-testid="fu-states">
        <div className="card-h"><h3>업무 상태 11종</h3><span className="small muted">저장 값 '미착수'=신규, '검토 중'=승인 대기로 묶고, 기한 초과는 날짜로 계산</span></div>
        <div className="card-b row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {FOLLOW_STATES.map((s) => (
            <button key={s} className={`btn sm ${state === s ? 'on' : ''}`} title={FOLLOW_STATE_HELP[s]} data-testid={`fu-state-${s}`} onClick={() => setQuery({ state: state === s ? '' : s, cls: '' })}>{s} <b>{counts[s]}</b></button>
          ))}
        </div>
      </div>

      <div className="card mb-16" data-testid="fu-classes">
        <div className="card-h"><h3>미처리 업무 자동 분류</h3><span className="small muted">미완료 {open.length}건 · 한 업무가 여러 분류에 들 수 있음</span></div>
        <div className="card-b">
          {byClass.stale.length > 0 && <div className="notice warn mb-8" data-testid="fu-stale-warn">장기 미처리 경고: {STALE_DAYS}일 이상 변동이 없는 미완료 업무 {byClass.stale.length}건이 있습니다.</div>}
          {byClass.dueSoon.length > 0 && <div className="notice mb-8" data-testid="fu-soon-notice">기한 임박: 7일 안에 처리기한이 오는 업무 {byClass.dueSoon.length}건.</div>}
          <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}>
            {OPEN_CLASSES.map(([k, label]) => (
              <button key={k} className={`btn sm ${!state && cls === k ? 'on' : ''}`} data-testid={`fu-cls-${k}`} onClick={() => setQuery({ cls: k, state: '' })}>
                <Badge cls={byClass[k].length ? CLASS_TONE[k] : 'gray'}>{byClass[k].length}</Badge> {label}
              </button>
            ))}
          </div>
          <div className="small muted mb-8">{state ? `상태 '${state}' 업무` : `분류 '${OPEN_CLASSES.find(([k]) => k === cls)[1]}' 업무`} {list.length}건</div>
          <TaskTable rows={list.slice(0, 100)} today={today} />
        </div>
      </div>

      <div className="card mb-16" data-testid="fu-priority">
        <div className="card-h"><h3>업무 우선순위 추천</h3><span className="small muted">기한·법정기한·중요도·긴급도·관련 사고사례·장기 미처리로 계산한 규칙 점수(AI 아님) — 순서는 담당자가 정합니다</span></div>
        <div className="card-b">
          {recs.length ? (
            <ol className="small" style={{ paddingLeft: 18 }}>
              {recs.map((x) => <li key={x.t.id} data-testid="fu-pri-row" className="mb-8"><Link to={`/tasks/${x.t.id}`}><b>{x.t.data.title}</b></Link> <StateBadge s={followState(x.t, today)} /> <span className="muted">점수 {x.score} — {x.why.join(' · ')}</span></li>)}
            </ol>
          ) : <Empty icon="✅">추천할 미완료 업무가 없습니다.</Empty>}
        </div>
      </div>

      {store.canEdit && <CarryPanel />}

      <div className="card mb-16" data-testid="fu-effect">
        <div className="card-h"><h3>완료 후 효과 확인</h3><span className="small muted">완료된 업무의 조치 효과를 다시 확인할 날짜 — 결과는 담당자가 입력</span></div>
        <div className="card-b">
          <div className="small mb-8"><b>확인일이 됐거나 14일 안에 오는 업무(결과 미입력)</b> {eff.due.length}건</div>
          <TaskTable rows={eff.due} today={today} extraOf={(t) => `후속 확인일 ${fmtDate(t.data.followupAt)}`} empty="효과 확인이 필요한 업무가 없습니다." />
          <div className="small mt-16 mb-8"><b>확인일 미지정(최근 60일 완료)</b> {eff.unset.length}건</div>
          {eff.unset.length ? eff.unset.slice(0, 30).map((t) => (
            <div key={t.id} className="row small mb-8" style={{ gap: 6, alignItems: 'center' }} data-testid="fu-effect-unset">
              <Link to={`/tasks/${t.id}`}>{t.code} {t.data.title}</Link><span className="muted">완료 {fmtDate(t.data.doneAt || t.updatedAt)} · 최초 발굴 {fmtDate(foundOf(t))}</span>
              {store.canEdit && <button className="btn xs" data-testid="fu-effect-set" onClick={() => setFollowup(t)}>완료일+30일로 지정</button>}
            </div>
          )) : <Empty icon="✅">확인일을 지정할 최근 완료 업무가 없습니다.</Empty>}
        </div>
      </div>

      {store.canEdit && <TemplatePanel />}
      <div className="small muted">동일 업무 중복 등록 방지: 처리 중인 업무와 제목(공백·기호 무시)·사업장·기한이 같으면 등록 전에 알려 줍니다(그래도 등록 가능). 관련 문서 자동연결: 발생 근거·세부 내용에 적은 관리번호와 '관련 사고사례'로 고른 자료는 자동 연결되고, 제목이 비슷한 자료는 업무 상세에서 후보로 보여 줍니다. <button className="btn xs ghost" onClick={() => navigate('/tasks?open=1')}>미완료 업무 목록</button></div>
    </div>
  );
}
