import React, { useEffect, useMemo, useState } from 'react';
import { useStore, navigate, useRoute } from '../store.jsx';
import { api } from '../api.js';
import { effectiveDatesOf, titleOf, fmtDate, fmtDateTime, kstToday, kstDate, prevYm, nextYm, isOverdue, checklistRate, taskProgress, download } from '../util.js';
import { PageHead, Empty, Badge, Spinner } from '../components/ui.jsx';
import { markdownToPlain } from '../components/Markdown.jsx';
import { FLOW_CLOSED } from '../util.js';
import { sitePerformance } from '@shared/dashboard.js';

const SECTION_TITLES = [
  '월간 업무 총괄', '주요 안전보건 이슈', '신규 수집 정보 현황', '법령 및 제도 변경사항', '중대재해 및 주요 산업재해 사례', '업종별 주요 안전보건 정보',
  '위험성평가 관련 주요 업무', '인정·재인정심사 대비 현황', '후속조치 업무 수행 현황', '안전보건 콘텐츠 제작 실적', '미완료 및 지연 업무',
  '미수행 업무 및 미수행 사유', '개선 제안사항', '다음 달 주요 업무계획', '종합 검토 의견',
];
const inMonth = (d, ym) => !!d && d.startsWith(ym);
const created = (r) => kstDate(r.createdAt);
const updated = (r) => kstDate(r.updatedAt);
const pct = (a, b) => (b === 0 ? (a ? '신규' : '-') : `${a - b >= 0 ? '+' : ''}${a - b} (${Math.round(((a - b) / b) * 100)}%)`);

// 등록 데이터 기반 월간 보고서 자동 생성
export function generateReport(store, ym, { excludeReported = true, logs = [] } = {}) {
  const pm = prevYm(ym); const nm = nextYm(ym);
  const inScope = (t) => store.scoped(t);
  const info = inScope('info'); const changes = inScope('law_change'); const inc = inScope('incident'); const tasks = inScope('task'); const contents = inScope('content'); const ra = inScope('ra'); const certs = inScope('cert');
  const endOfMonth = `${ym}-31`;
  // 이전 확정 보고서에 포함된 정보: 이후 변경·후속조치가 없으면 반복 보고에서 제외
  const reported = {};
  for (const r of store.boot.reports || []) if (r.status === 'final' && r.ym < ym) Object.assign(reported, r.reported_ids || {});
  const isStale = (rec) => {
    const at = reported[rec.id];
    if (!at || !excludeReported) return false;
    const linkedChanged = store.linked(rec.id).some((x) => x.updatedAt > at);
    return rec.updatedAt <= at && !linkedChanged;
  };
  const flagged = (r) => (r.data.reportMonths || []).includes(ym); // '월간보고서 반영'으로 지정한 자료는 항상 포함
  const newInfo = info.filter((r) => inMonth(created(r), ym));
  const prevInfo = info.filter((r) => inMonth(created(r), pm));
  const activeInfo = info.filter((r) => flagged(r) || ((inMonth(created(r), ym) || inMonth(updated(r), ym)) && !isStale(r)));
  const monthChanges = changes.filter((r) => flagged(r) || ((inMonth(created(r), ym) || inMonth(updated(r), ym) || effectiveDatesOf(r).some((d) => inMonth(d, ym)) || inMonth(r.data.promulgatedAt, ym)) && !isStale(r)));
  const monthInc = inc.filter((r) => flagged(r) || ((inMonth(created(r), ym) || inMonth(updated(r), ym) || inMonth(r.data.occurredAt, ym) || inMonth(r.data.disclosedAt, ym)) && !isStale(r)));
  // 중복 집계 방지: 자료 1건은 한 가지 구분에만 집계(우선순위 순)
  const lawClass = (r) => (effectiveDatesOf(r).some((d) => inMonth(d, ym)) ? '해당 월 시행' : inMonth(r.data.promulgatedAt, ym) ? '해당 월 공포' : inMonth(created(r), ym) ? ((r.data.promulgatedAt || '9999') < `${ym}-01` ? '과거 공포분 소급 등록' : '신규 등록(공포 전·예고)') : flagged(r) ? '보고 지정' : '내용 갱신');
  const incClass = (r) => (inMonth(r.data.occurredAt, ym) ? '해당 월 발생' : inMonth(r.data.disclosedAt, ym) ? '해당 월 공개(과거 발생)' : inMonth(created(r), ym) ? (r.data.occurredAt ? '과거 사고 수집(소급 등록)' : '수집(발생일 미확인)') : flagged(r) ? '보고 지정' : '정보 갱신');
  const incUnits = monthInc.filter((r) => !monthInc.some((x) => Number(x.data.parentIncident) === r.id)); // 동일 사고 선행 자료 제외
  const countBy = (list, f) => { const m = {}; for (const r of list) m[f(r)] = (m[f(r)] || 0) + 1; return Object.entries(m); };
  const parentIds = new Set(tasks.map((t) => Number(t.data.parentTask)).filter(Boolean));
  const units = tasks.filter((t) => !parentIds.has(t.id)); // 공통 업무는 사업장별 업무로 집계(중복 방지)
  const isDone = (t) => (t.data.flow ? t.data.flow === '최종 완료' : t.data.status === '완료');
  const doneAt = (t) => (t.data.flow ? t.data.finalAt || t.data.doneAt || updated(t) : t.data.doneAt || updated(t));
  const doneTasks = units.filter((t) => isDone(t) && inMonth(doneAt(t), ym));
  const prevDone = units.filter((t) => isDone(t) && inMonth(doneAt(t), pm));
  const openTasks = units.filter((t) => (t.data.flow ? !FLOW_CLOSED.includes(t.data.flow) && t.data.flow !== '초안' : !['완료', '보류', '해당 없음'].includes(t.data.status)) && created(t) <= endOfMonth);
  const delayed = openTasks.filter((t) => t.data.dueAt && t.data.dueAt <= endOfMonth && t.data.dueAt < kstToday());
  const held = tasks.filter((t) => t.data.status === '보류' && inMonth(updated(t), ym));
  const doneContents = contents.filter((c) => ['제작 완료', '배포 완료'].includes(c.data.status) && inMonth(updated(c), ym));
  const prevContents = contents.filter((c) => ['제작 완료', '배포 완료'].includes(c.data.status) && inMonth(updated(c), pm));
  const monthRa = ra.filter((r) => inMonth(created(r), ym) || inMonth(updated(r), ym) || inMonth(r.data.dueAt, ym));
  const important = activeInfo.filter((r) => ['긴급', '중요'].includes(r.data.priority));
  const nextItems = [
    ...units.filter((t) => !isDone(t) && !FLOW_CLOSED.includes(t.data.flow) && inMonth(t.data.dueAt, nm)).map((t) => ['업무', titleOf(t), fmtDate(t.data.dueAt), t.data.flow || t.data.status]),
    ...changes.flatMap((c) => effectiveDatesOf(c).filter((d) => inMonth(d, nm)).map((d) => ['법령 시행', titleOf(c), fmtDate(d), c.data.applicability || ''])),
    ...contents.filter((c) => inMonth(c.data.dueAt, nm)).map((c) => ['콘텐츠', titleOf(c), fmtDate(c.data.dueAt), c.data.status]),
    ...certs.filter((c) => inMonth(c.data.auditAt, nm)).map((c) => ['인정·재인정심사', titleOf(c), fmtDate(c.data.auditAt), c.data.status]),
  ];
  const D = (r) => (r.demo ? '[DEMO] ' : '');
  const reportedIdsAuto = [];
  const sections = SECTION_TITLES.map((title, i) => ({ no: i + 1, title, text: '', tables: [] }));
  const S = (n) => sections[n - 1];
  S(1).text = `• 신규 수집 정보 ${newInfo.length}건 (전월 대비 ${pct(newInfo.length, prevInfo.length)})\n• 법령·제도 변경사항 ${monthChanges.length}건 (${countBy(monthChanges, lawClass).map(([k, n]) => `${k} ${n}`).join(', ') || '없음'})\n• 산업재해 사례 ${incUnits.length}건 (${countBy(incUnits, incClass).map(([k, n]) => `${k} ${n}`).join(', ') || '없음'})\n• 후속조치 완료 ${doneTasks.length}건 (전월 대비 ${pct(doneTasks.length, prevDone.length)}), 미완료 ${openTasks.length}건(지연 ${delayed.length}건)\n• 콘텐츠 제작 완료 ${doneContents.length}건 (전월 대비 ${pct(doneContents.length, prevContents.length)})`;
  S(1).tables = [{ columns: ['구분', '당월', '전월', '증감'], rows: [['신규 수집 정보', newInfo.length, prevInfo.length, pct(newInfo.length, prevInfo.length)], ['완료 업무', doneTasks.length, prevDone.length, pct(doneTasks.length, prevDone.length)], ['콘텐츠 제작 완료', doneContents.length, prevContents.length, pct(doneContents.length, prevContents.length)]] }];
  S(2).tables = [{ columns: ['중요도', '제목', '검토상태', '당사 적용'], rows: important.map((r) => [r.data.priority, D(r) + titleOf(r), r.data.reviewStatus, r.data.applicability || '']) }];
  if (!important.length) S(2).text = '당월 긴급·중요 등급 정보 없음';
  const byType = {}; for (const r of newInfo) for (const t of r.data.infoTypes?.length ? r.data.infoTypes : ['미분류']) byType[t] = (byType[t] || 0) + 1;
  S(3).tables = [{ columns: ['정보 유형', '건수'], rows: Object.entries(byType) }, { columns: ['관리번호', '제목', '출처', '검토상태'], rows: activeInfo.map((r) => [r.code, D(r) + titleOf(r), r.data.sourceOrg || '', r.data.reviewStatus]) }];
  S(4).tables = [{ columns: ['구분', '변경사항', '개정 유형', '공포일', '시행일', '당사 적용', '대응'], rows: monthChanges.map((r) => [lawClass(r), D(r) + titleOf(r), r.data.changeType || '', fmtDate(r.data.promulgatedAt), effectiveDatesOf(r).map(fmtDate).join(', ') || '-', r.data.applicability || '', r.data.responseNeeded ? (r.data.responseDone ? '대응 완료' : '대응 필요') : '-']) }];
  S(5).text = '※ 구분: 해당 월 발생 / 해당 월 공개(과거 발생) / 과거 사고 수집(소급 등록) — 한 사례는 한 구분에만 집계합니다. 동일 사고의 선행 자료(속보 등)는 후속 자료로 연결되어 별도 사고로 세지 않습니다.';
  S(5).tables = [{ columns: ['구분', '사고명', '발생일', '공개일', '재해 유형', '업종', '원인'], rows: incUnits.map((r) => [incClass(r), D(r) + titleOf(r), fmtDate(r.data.occurredAt) || '미확인', fmtDate(r.data.disclosedAt) || '-', r.data.accidentType || '', (r.data.industries || []).join(', '), r.data.causeStatus || '']) }];
  S(6).tables = [{ columns: ['업종', '신규 정보', '재해 사례', '관련 콘텐츠'], rows: ['레미콘', '석산', '아스콘', '공통'].map((ind) => [ind, newInfo.filter((r) => (r.data.industries || []).includes(ind)).length, incUnits.filter((r) => (r.data.industries || []).includes(ind)).length, contents.filter((c) => (c.data.industries || []).includes(ind) && inMonth(updated(c), ym)).length]) }];
  S(7).tables = [{ columns: ['구분', '세부 항목', '제목', '예정일'], rows: monthRa.map((r) => [r.data.section, r.data.topic || '', D(r) + titleOf(r), fmtDate(r.data.dueAt)]) }];
  S(8).tables = [{ columns: ['사업장', '구분', '진행 상태', '심사 예정일', '내부 준비율', '공식 심사점수'], rows: certs.map((c) => { const ch = store.get(c.data.checklistId); const rate = ch ? checklistRate(ch.data.items) : null; return [D(c) + (store.get(c.data.site)?.data.name || titleOf(c)), c.data.kind || '', c.data.status || '', fmtDate(c.data.auditAt), rate === null ? '-' : `${rate}%`, c.data.officialScore || '미통보']; }) }];
  S(8).text = '※ 내부 준비율은 체크리스트 완료 기준이며 공식 심사점수와 다릅니다.';
  S(9).tables = [{ columns: ['업무명', '유형', '담당자', '완료일', '처리 결과'], rows: doneTasks.map((t) => [D(t) + titleOf(t), t.data.workKind || t.data.taskType || '', store.userName(t.data.assignee), fmtDate(doneAt(t)), t.data.result || '']) }];
  { const perf = sitePerformance((t) => store.scoped(t)); if (perf.length) { S(9).tables.push({ columns: ['사업장(작성 시점 기준)', '배정', '완료', '진행 중', '기한 초과', '보완 필요', '이행률'], rows: perf.map((p) => [p.site.data.name, p.assigned, p.done, p.inProgress, p.overdue, p.supplement, p.rate === null ? '대상 없음' : `${p.rate}%`]) }); S(9).text = '※ 사업장별 이행 현황은 순위·평가가 아니며 사업장명 순으로 표시합니다.'; } }
  S(10).tables = [{ columns: ['콘텐츠', '유형', '상태', '게시 URL'], rows: doneContents.map((c) => [D(c) + titleOf(c), c.data.contentType || '', c.data.status, c.data.publishUrl || '']) }];
  S(11).tables = [{ columns: ['업무명', '담당자', '완료 예정일', '상태', '진행률', '지연'], rows: openTasks.map((t) => [D(t) + titleOf(t), store.userName(t.data.assignee), fmtDate(t.data.dueAt), t.data.flow || t.data.status, `${taskProgress(t.data)}%`, isOverdue(t) ? '기한 초과' : '']) }];
  S(12).tables = [{ columns: ['업무명', '상태', '사유(메모)'], rows: held.map((t) => [D(t) + titleOf(t), t.data.status, t.data.memo || '사유 입력 필요']) }];
  S(12).text = held.length ? '' : '보류 처리된 업무 없음. 미수행 사유가 있으면 직접 기재하세요.';
  // ───── 자동 정보 모니터링(자동 수집함) 집계: 정식 등록 전 자료 포함, 이미 보고된 자료는 변경이 없으면 제외 ─────
  const inbox = store.list('inbox').filter((r) => inMonth(r.data.collectedAt || created(r), ym) || (r.data.changed && inMonth(updated(r), ym)));
  const inboxActive = inbox.filter((r) => r.data.status !== '제외' && !isStale(r));
  const orgCount = {}; for (const r of inbox) { const k = r.data.sourceOrg || store.get(r.data.sourceId)?.data.name || '미확인'; orgCount[k] = (orgCount[k] || 0) + 1; }
  const aiDone = inboxActive.filter((r) => r.data.aiStatus === '완료');
  const lawAuto = inboxActive.filter((r) => ['법령 변경', '입법·행정예고', '고시·지침'].includes(r.data.category));
  const incAuto = inboxActive.filter((r) => r.data.category === '재해사례');
  const raAuto = inboxActive.filter((r) => (r.data.workAreas || []).includes('위험성평가') || ['필요', '검토 필요'].includes(r.data.ai?.riskAssessment?.need));
  const certAuto = inboxActive.filter((r) => (r.data.workAreas || []).includes('인정·재인정심사') || ['있음', '검토 필요'].includes(r.data.ai?.certImpact?.impact));
  const topics = inboxActive.flatMap((r) => (r.data.ai?.contentTopics || []).map((c) => [c.type, c.topic, r.data.title]));
  const createdContents = contents.filter((c) => inMonth(created(c), ym) && store.linked(c.id, 'inbox').length);
  const monthLogs = logs.filter((l) => inMonth(kstDate(l.at), ym));
  const fails = monthLogs.filter((l) => !l.ok);
  S(3).tables.push(
    { columns: ['자동 수집 구분', '건수'], rows: [['자동 수집 합계', inbox.length], ['중요 후보', inbox.filter((r) => r.data.important).length], ['검토 완료·정식 등록', inbox.filter((r) => ['검토 완료', '정식 등록'].includes(r.data.status)).length], ['정식 등록', inbox.filter((r) => r.data.status === '정식 등록').length], ['검토 대기', inbox.filter((r) => ['검토 대기', '신규'].includes(r.data.status)).length], ['제외', inbox.filter((r) => r.data.status === '제외').length], ['AI 분석 완료(검토 전 초안 포함)', inbox.filter((r) => r.data.aiStatus === '완료').length], ['원문 변경 감지', inbox.filter((r) => r.data.changed).length]] },
    { columns: ['기관(자동 수집)', '건수'], rows: Object.entries(orgCount).sort((a, b) => b[1] - a[1]) },
    { columns: ['중요 정보 분석(AI 초안)', '중요도', '검토', '요약'], rows: aiDone.filter((r) => ['긴급', '중요'].includes(r.data.ai?.importance)).map((r) => [r.data.title, r.data.ai.importance, r.data.ai.reviewed ? '검토 확인' : '검토 전', (r.data.ai.summary || '').slice(0, 120)]) },
  );
  S(4).tables.push({ columns: ['자동 수집 법령·고시 정보', '유형', '공포일', '시행일', 'AI 분석'], rows: lawAuto.map((r) => [r.data.title, r.data.category, fmtDate(r.data.promulgatedAt), fmtDate(r.data.effectiveAt), r.data.ai ? (r.data.ai.reviewed ? '검토 확인' : '초안(검토 전)') : '-']) });
  S(5).tables.push({ columns: ['자동 수집 재해사례', '발생일', '게시일', '출처', '분석'], rows: incAuto.map((r) => [r.data.title, fmtDate(r.data.occurredAt) || '미확인', fmtDate(r.data.publishedAt) || '미확인', r.data.sourceOrg || '', r.data.ai?.incident ? `원인 ${r.data.ai.incident.causeStatus || '확인 필요'}` : r.data.imageOnly ? '원문 이미지 확인 필요' : '-']) });
  S(7).tables.push({ columns: ['위험성평가 관련 수집 정보', 'AI 판단(검토 전)', '근거'], rows: raAuto.map((r) => [r.data.title, r.data.ai?.riskAssessment?.need ? `${r.data.ai.riskAssessment.need} · ${r.data.ai.riskAssessment.type || ''}` : '키워드 분류', (r.data.ai?.riskAssessment?.reason || '').slice(0, 100)]) });
  S(8).tables.push({ columns: ['인정·재인정 관련 수집 정보', '영향(AI 초안)', '근거'], rows: certAuto.map((r) => [r.data.title, r.data.ai?.certImpact?.impact || '키워드 분류', (r.data.ai?.certImpact?.reason || '').slice(0, 100)]) });
  S(10).tables.push({ columns: ['AI 추천 콘텐츠 주제(검토 전)', '주제', '근거 자료'], rows: topics }, { columns: ['수집 자료에서 생성한 콘텐츠', '유형', '상태'], rows: createdContents.map((c) => [titleOf(c), c.data.contentType || '', c.data.status]) });
  S(13).tables = [{ columns: ['자동 수집 실패 일시', '수집처', '원인'], rows: fails.map((l) => [fmtDateTime(l.at), store.get(l.source_id)?.data.name || '-', l.message || '']) }];
  S(13).text = monthLogs.length ? `자동 수집 실행 ${monthLogs.length}회 중 실패 ${fails.length}회. 반복 실패 수집처는 수집 주소·인증값(환경변수) 확인이 필요합니다.` : '';
  for (const r of inboxActive) reportedIdsAuto.push(r);
  S(14).tables = [{ columns: ['구분', '항목', '예정일', '상태'], rows: nextItems }];
  S(15).text = '';
  const reportedIds = {};
  const at = new Date().toISOString();
  for (const r of [...activeInfo, ...monthChanges, ...monthInc, ...reportedIdsAuto]) reportedIds[r.id] = at;
  const demoIncluded = [...activeInfo, ...monthChanges, ...monthInc, ...tasks, ...contents].some((r) => r.demo);
  return { sections, reportedIds, demoIncluded, excludedCount: info.filter((r) => (inMonth(created(r), ym) || inMonth(updated(r), ym)) && isStale(r)).length };
}

function useCollectLogs() {
  const store = useStore();
  const [logs, setLogs] = useState([]);
  useEffect(() => { if (store.isSiteUser) return; api.get('/api/collect/logs').then((r) => setLogs(r.logs || [])).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return logs;
}

function ReportDoc({ title, ym, sections, meta }) {
  return (
    <div className="report-doc">
      <h1>{title}</h1>
      <div className="r-meta">보고 기간: {ym.replace('-', '년 ')}월 · {meta}</div>
      {sections.map((s) => (
        <div key={s.no}>
          <h2>{s.no}. {s.title}</h2>
          {s.text && <div className="r-text">{s.text}</div>}
          {(s.tables || []).map((t, i) => t.rows.length ? (
            <table key={i}><thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{t.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody></table>
          ) : <div key={i} style={{ color: '#777' }}>해당 없음</div>)}
        </div>
      ))}
    </div>
  );
}

function ReportEditor({ id }) {
  const store = useStore();
  const [rep, setRep] = useState(null);
  const [mode, setMode] = useState('edit');
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  useEffect(() => { api.get(`/api/reports/${id}`).then((r) => { setRep(r.report); if (r.report.status === 'final') setMode('preview'); }).catch((e) => store.toast(e.message, 'error')); }, [id]); // eslint-disable-line
  if (!rep) return <Spinner />;
  const final = rep.status === 'final';
  const sections = final ? rep.snapshot.sections : rep.sections;
  const setSec = (no, patch) => setRep({ ...rep, sections: rep.sections.map((s) => (s.no === no ? { ...s, ...patch } : s)) });
  async function save() { setSaving(true); try { await api.put(`/api/reports/${rep.id}`, { title: rep.title, sections: rep.sections, reportedIds: rep.reported_ids }); store.toast('저장되었습니다.'); } catch (e) { store.toast(e.message, 'error'); } finally { setSaving(false); } }
  async function finalize() {
    if (!(await store.confirm('보고서를 확정하시겠습니까?\n확정된 보고서는 스냅샷으로 저장되어 이후 원본 데이터가 변경되어도 내용이 바뀌지 않으며 수정할 수 없습니다.', { ok: '확정' }))) return;
    try { await api.put(`/api/reports/${rep.id}`, { title: rep.title, sections: rep.sections, reportedIds: rep.reported_ids }); await api.post(`/api/reports/${rep.id}/finalize`); const r = await api.get(`/api/reports/${rep.id}`); setRep(r.report); setMode('preview'); store.toast('확정되었습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function regenerate() {
    if (!(await store.confirm('현재 등록 데이터로 표(집계)를 다시 생성합니다. 직접 작성한 서술 내용은 유지됩니다. 계속할까요?'))) return;
    const logs = await api.get('/api/collect/logs').then((r) => r.logs).catch(() => []);
    const g = generateReport(store, rep.ym, { logs });
    setRep({ ...rep, reported_ids: g.reportedIds, sections: g.sections.map((s) => { const old = rep.sections.find((o) => o.no === s.no); const manual = [13, 15].includes(s.no) || (old?.text && old.text !== s.text && old.edited); return { ...s, text: manual ? old?.text || '' : s.text, edited: old?.edited }; }) });
  }
  async function aiDraft() {
    setAiBusy(true);
    try {
      const summary = rep.sections.map((s) => `${s.no}. ${s.title}\n${s.text || ''}\n${(s.tables || []).map((t) => [t.columns.join(' | '), ...t.rows.map((r) => r.join(' | '))].join('\n')).join('\n')}`).join('\n\n');
      const r = await api.post('/api/ai/run', { task: 'report', extraText: summary });
      setSec(15, { text: `${rep.sections[14].text ? rep.sections[14].text + '\n\n' : ''}[AI 초안 — 검토 후 수정하세요]\n${markdownToPlain(r.record.data.output)}`, edited: true });
      store.toast('AI 초안이 종합 검토 의견에 추가되었습니다. 반드시 검토·수정하세요.', 'warn');
    } catch (e) { store.toast(e.message, 'error'); } finally { setAiBusy(false); }
  }
  const meta = final ? `확정 ${fmtDateTime(rep.finalized_at)} (${rep.snapshot.finalizedBy})` : `작성 중 · 최종 수정 ${fmtDateTime(rep.updated_at)}`;
  return (
    <div>
      <div className="page-head no-print">
        <div><div className="crumb"><a href="/reports" onClick={(e) => { e.preventDefault(); navigate('/reports'); }}>월간 업무 보고서</a></div><h1>{rep.title}</h1><div className="row mt-8">{final ? <Badge cls="green">확정(스냅샷)</Badge> : <Badge cls="orange">작성 중</Badge>}<span className="small muted">{meta}</span></div></div>
        <div className="row">
          <div className="btn-group">{!final && <button className={`btn sm ${mode === 'edit' ? 'on' : ''}`} onClick={() => setMode('edit')}>편집</button>}<button className={`btn sm ${mode === 'preview' ? 'on' : ''}`} onClick={() => setMode('preview')}>미리보기</button></div>
          <button className="btn" onClick={() => { setMode('preview'); setTimeout(() => window.print(), 100); }}>인쇄 / PDF 저장</button>
          <button className="btn" onClick={async () => download(await api.blob('GET', `/api/reports/${rep.id}/xlsx`), `${rep.title}.xlsx`)}>엑셀 내보내기</button>
          {!final && store.canEdit && <><button className="btn" onClick={regenerate}>데이터 재집계</button><button className="btn" disabled={saving} onClick={save}>저장</button><button className="btn primary" onClick={finalize}>확정</button></>}
        </div>
      </div>
      {mode === 'preview' ? <><div className="notice info mb-16 no-print">PDF가 필요하면 [인쇄 / PDF 저장]을 누른 뒤 인쇄 대상에서 'PDF로 저장'을 선택하세요. A4 용지에 맞게 최적화되어 있습니다.</div><ReportDoc title={rep.title} ym={rep.ym} sections={sections} meta={meta} /></> : (
        <div>
          <div className="card card-b mb-16 row"><label className="label" style={{ margin: 0 }}>보고서 제목</label><input className="input grow" value={rep.title} onChange={(e) => setRep({ ...rep, title: e.target.value })} />
            {store.boot.ai.enabled && <button className="btn" disabled={aiBusy} onClick={aiDraft}>{aiBusy ? 'AI 작성 중…' : 'AI로 종합 의견 초안'}</button>}</div>
          {rep.sections.map((s) => (
            <div key={s.no} className="report-section-edit">
              <div className="hd"><span>{s.no}. {s.title}</span><span className="small muted">{(s.tables || []).reduce((a, t) => a + t.rows.length, 0)}행 자동 집계</span></div>
              <div className="bd">
                <textarea className="input" rows={[13, 15].includes(s.no) ? 5 : 3} placeholder={[13, 15].includes(s.no) ? '직접 작성하세요.' : '서술 내용 (자동 생성 내용 수정 가능)'} value={s.text || ''} onChange={(e) => setSec(s.no, { text: e.target.value, edited: true })} />
                {(s.tables || []).map((t, i) => t.rows.length > 0 && (
                  <div key={i} className="table-wrap mt-8"><table className="tbl compact"><thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}<th /></tr></thead>
                    <tbody>{t.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}<td><button className="btn xs ghost" title="보고서에서 이 행 제외" onClick={() => setSec(s.no, { tables: s.tables.map((tt, ii) => (ii === i ? { ...tt, rows: tt.rows.filter((_, jj) => jj !== j) } : tt)) })}>제외</button></td></tr>)}</tbody></table></div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ReportsPage({ id }) {
  const store = useStore();
  const { query } = useRoute();
  const today = kstToday();
  const [ym, setYm] = useState(query.ym || prevYm(today.slice(0, 7)));
  const [exclude, setExclude] = useState(true);
  const reports = store.boot.reports || [];
  const logs = useCollectLogs();
  const preview = useMemo(() => generateReport(store, ym, { excludeReported: exclude, logs }), [store, ym, exclude, logs]);
  if (id) return <ReportEditor id={id} />;
  async function create() {
    try {
      const r = await api.post('/api/reports', { ym, sections: preview.sections, reportedIds: preview.reportedIds });
      const list = await api.get('/api/reports'); store.setBoot((b) => ({ ...b, reports: list.reports }));
      navigate(`/reports/${r.id}`);
    } catch (e) { store.toast(e.message, 'error'); }
  }
  async function remove(r) {
    if (!(await store.confirm(`'${r.title}' 보고서를 삭제하시겠습니까?`, { danger: true, ok: '삭제' }))) return;
    try { await api.del(`/api/reports/${r.id}`); const list = await api.get('/api/reports'); store.setBoot((b) => ({ ...b, reports: list.reports })); } catch (e) { store.toast(e.message, 'error'); }
  }
  const years = [...new Set([today.slice(0, 4), ...reports.map((r) => r.ym.slice(0, 4))])].sort().reverse();
  return (
    <div>
      <PageHead crumb="10" title="월간 업무 보고서" desc={`등록된 정보와 업무 데이터를 기반으로 보고서를 자동 생성합니다. 작성 기준일: 매월 ${store.settings.reportDay}일.`} />
      <div className="grid g2">
        <div className="card">
          <div className="card-h"><h2>새 보고서 작성</h2></div>
          <div className="card-b">
            <div className="row mb-16">
              <label className="label" style={{ margin: 0 }}>조회 연월</label>
              <select className="input" style={{ width: 110 }} value={ym.slice(0, 4)} onChange={(e) => setYm(`${e.target.value}-${ym.slice(5)}`)}>{[...new Set([...years, String(Number(today.slice(0, 4)) - 1)])].sort().reverse().map((y) => <option key={y}>{y}</option>)}</select>
              <select className="input" style={{ width: 90 }} value={ym.slice(5)} onChange={(e) => setYm(`${ym.slice(0, 4)}-${e.target.value}`)}>{Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => <option key={m} value={m}>{Number(m)}월</option>)}</select>
            </div>
            <label className="check mb-8"><input type="checkbox" checked={exclude} onChange={(e) => setExclude(e.target.checked)} /> 이미 확정 보고한 정보 중 새로운 변경·후속조치가 없는 정보는 제외 {preview.excludedCount > 0 && <Badge cls="gray">{preview.excludedCount}건 제외</Badge>}</label>
            {preview.demoIncluded && <div className="notice demo mb-8">집계에 예시(DEMO) 데이터가 포함되어 있습니다. 실제 보고 전에 환경설정에서 예시 데이터를 삭제하거나 집계 범위를 '실제 데이터만'으로 설정하세요.</div>}
            <table className="tbl compact mb-16"><tbody>{preview.sections.slice(0, 11).map((s) => <tr key={s.no}><td>{s.no}. {s.title}</td><td style={{ textAlign: 'right' }}>{(s.tables || []).reduce((a, t) => a + t.rows.length, 0)}행</td></tr>)}</tbody></table>
            {store.canEdit && <button className="btn primary" onClick={create}>{ym.replace('-', '년 ')}월 보고서 초안 생성</button>}
          </div>
        </div>
        <div className="card">
          <div className="card-h"><h2>과거 월간 보고서</h2></div>
          {!reports.length ? <Empty>작성된 보고서가 없습니다.</Empty> : (
            <table className="tbl"><thead><tr><th>보고 연월</th><th>제목</th><th>상태</th><th /></tr></thead>
              <tbody>{reports.map((r) => <tr key={r.id}><td className="nowrap">{r.ym}</td><td><a href={`/reports/${r.id}`} onClick={(e) => { e.preventDefault(); navigate(`/reports/${r.id}`); }}>{r.title}</a><div className="small muted">{r.status === 'final' ? `확정 ${fmtDateTime(r.finalized_at)} ${r.finalized_by_name || ''}` : `수정 ${fmtDateTime(r.updated_at)}`}</div></td><td>{r.status === 'final' ? <Badge cls="green">확정</Badge> : <Badge cls="orange">작성 중</Badge>}</td>
                <td>{store.canEdit && (r.status !== 'final' || store.isAdmin) && <button className="btn xs ghost" onClick={() => remove(r)}>삭제</button>}</td></tr>)}</tbody></table>
          )}
        </div>
      </div>
    </div>
  );
}

export { fmtDate, created };
