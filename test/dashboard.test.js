// 2-E 대시보드 집계 단위 시험(외부 연결 없음) — 카드 숫자와 상세 목록이 같은 함수로 계산되는지, 중복 집계·순위 표시가 없는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, kpiItems, kpiValue, briefing, todayWork, lawSchedule, sitePerformance, industryTrend, KPIS } from '../shared/dashboard.js';

const T = '2026-12-19';
let id = 0;
const R = (type, data, extra = {}) => ({ id: ++id, type, code: `${type}-${id}`, data, createdAt: '2026-12-18T01:00:00Z', updatedAt: '2026-12-18T01:00:00Z', ...extra });
const site1 = R('site', { name: '나 사업장', industry: '레미콘' }); const site2 = R('site', { name: '가 사업장', industry: '석산' });
const parent = R('task', { title: '공통 업무', flow: '조치 요청', dueAt: '2026-12-10' });
const kids = [
  R('task', { title: '공통 업무 — 가', parentTask: String(parent.id), site: String(site2.id), flow: '최종 완료', dueAt: '2026-12-10' }),
  R('task', { title: '공통 업무 — 나', parentTask: String(parent.id), site: String(site1.id), flow: '조치결과 제출', dueAt: '2026-12-10', flowLog: [{ to: '보완 요청' }] }),
  R('task', { title: '공통 업무 — 나2', parentTask: String(parent.id), site: String(site1.id), flow: '해당 없음 승인', dueAt: '2026-12-10' }),
];
const solo = R('task', { title: '단독 업무', status: '진행중', dueAt: T });
const chg = R('law_change', { title: '시행 임박 개정', priority: '긴급', reviewStatus: '미검토', effectiveAt: '2027-01-05', effectiveDates: ['2027-01-05', '2027-06-01'], industries: ['레미콘'] });
const oldDone = R('law_change', { title: '검토 완료 자료', priority: '긴급', reviewStatus: '검토 완료', effectiveAt: '2027-01-02' });
const imp = R('impact', { targetId: chg.id, ai: { relevance: '높음' }, siteIds: [site1.id] });
const fatal = R('incident', { title: '레미콘 공장 컨베이어 끼임 사망', industries: ['레미콘'], occurredAt: '2026-12-15', accidentType: '끼임' });
const otherInd = R('incident', { title: '건설현장 추락 사망', industries: ['건설'], occurredAt: '2026-12-15' });
const oldFatal = R('incident', { title: '석산 발파 사망(2023년 사고, 이번에 수집)', industries: ['석산'], occurredAt: '2023-05-02' }); // 등록일은 최근
const noDate = R('incident', { title: '[SIF] 컨베이어 / 2017년 12월경 레미콘 공장 끼임 사망', industries: ['레미콘'] }); // 날짜 필드 없음, 등록일 최근
const policyNews = R('incident', { title: '지역 중대재해 예방 지원 사업 성과 공유…사고사망자 감소', industries: ['레미콘'], disclosedAt: '2026-12-17' });
const dupInfo = R('info', { title: '시행 임박 개정', priority: '긴급', reviewStatus: '미검토', effectiveAt: '2027-01-05' }); // 같은 개정이 정보로도 등록됨
const all = [site1, site2, parent, ...kids, solo, chg, oldDone, imp, fatal, otherInd, oldFatal, noDate, dupInfo, policyNews];
const list = (t) => all.filter((r) => r.type === t);
const range = periodRange('7d', { today: T });

test('기간 계산', () => {
  assert.deepEqual(periodRange('today', { today: T }), { from: T, to: T });
  assert.deepEqual(range, { from: '2026-12-13', to: T });
  assert.deepEqual(periodRange('lastMonth', { today: T }), { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(periodRange('month', { today: T }), { from: '2026-12-01', to: T });
  assert.deepEqual(periodRange('custom', { today: T, from: '2026-01-01', to: '2026-01-31' }), { from: '2026-01-01', to: '2026-01-31' });
  assert.equal(Object.keys(KPIS).length, 8);
});

test('핵심 지표 = 상세 목록, 공통 업무 중복 집계 없음', () => {
  const ids = (k) => kpiItems(k, list, { today: T, range }).map((r) => r.id);
  assert.deepEqual(ids('urgent').sort(), [chg.id, dupInfo.id].sort()); // 검토 완료 자료 제외
  assert.deepEqual(ids('effective30'), [chg.id, oldDone.id]);
  assert.deepEqual(ids('highImpact'), [chg.id]);
  assert.deepEqual(ids('fatal'), [fatal.id]); // 정책·통계 기사 제외 // 동종업종만, 과거 사고 소급 수집분 제외
  assert.ok(!ids('openTasks').includes(parent.id)); // 공통 업무는 사업장 업무로 집계
  assert.deepEqual(ids('openTasks').sort(), [kids[1].id, solo.id].sort());
  assert.deepEqual(ids('overdue'), [kids[1].id]);
  const v = kpiValue('siteRate', kpiItems('siteRate', list, { today: T, range }));
  assert.equal(v.v, 50); // 완료 1 ÷ (3 − 해당 없음 승인 1)
  assert.equal(kpiValue('siteRate', []).v, '대상 없음'); // 0% 로 표시하지 않음
});

test('브리핑·오늘 업무·법령 일정·사업장 현황', () => {
  const b = briefing(list, { today: T });
  assert.ok(b.length <= 10 && b[0].rec.id === chg.id);
  assert.ok(!b.some((x) => x.rec.id === oldDone.id)); // 검토 완료는 반복 노출 안 함
  assert.ok(!b.some((x) => x.rec.id === dupInfo.id)); // 같은 개정 중복 노출 안 함
  assert.ok(!b.some((x) => x.rec.id === noDate.id || x.rec.id === oldFatal.id)); // 과거 사고는 브리핑 제외
  assert.equal(b[0].siteCount, 1);
  const w = Object.fromEntries(todayWork(list, { today: T }));
  assert.deepEqual(w['오늘 완료해야 할 업무'].map((r) => r.id), [solo.id]);
  assert.deepEqual(w['보완 요청 후 재제출된 업무'].map((r) => r.id), [kids[1].id]);
  assert.equal(w['사업장이 제출한 조치결과'].length, 0); // 재제출과 중복 없음
  const s = lawSchedule(list, { today: T });
  assert.deepEqual(s.filter((r) => r.rec.id === chg.id).map((r) => [r.date, r.bucket, r.multi]), [['2027-01-05', '30일 이내', true], ['2027-06-01', '이후 일정', true]]);
  const p = sitePerformance(list, { today: T });
  assert.deepEqual(p.map((x) => x.site.data.name), ['가 사업장', '나 사업장']); // 이름순(순위 아님)
  assert.equal(p[1].rate, 0); assert.equal(p[0].rate, 100);
  const tr = industryTrend(list, '레미콘', { range, today: T });
  assert.deepEqual(tr.fatal.map((r) => r.id), [fatal.id]);
  assert.deepEqual(tr.hazards, [['끼임', 1]]);
});
