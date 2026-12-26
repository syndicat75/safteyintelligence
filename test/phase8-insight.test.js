// 8단계 5차 규칙 시험(에뮬레이터 불필요): 8-N 인사이트 규칙·중복 방지, 8-O 질문 해석, 8-P 개인 설정 검증, 8-Q 공개 모드 정리.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInsights, applyInsightStates, insightCounts, INSIGHT_TYPES, normTitle } from '../shared/insight8.js';
import { parseAsk8, ASK8_QUERIES, prevRange, barOf } from '../shared/ask8.js';
import { validateMyPrefs, arrangeWidgets, presetsFor, publicSafe, MY8_PRESETS } from '../shared/my8.js';

const today = '2026-12-26';
let id = 1;
const rec = (type, data, extra = {}) => ({ id: id++, type, code: `${type.toUpperCase()}-${id}`, data, createdAt: '2026-01-05T00:00:00.000Z', updatedAt: '2026-01-05T00:00:00.000Z', ...extra });

test('8-N 인사이트: 자료가 없으면 카드 대신 분석 한계를 적는다(점수·확률 없음)', () => {
  const r = buildInsights({ today, lists: {}, prio: null, edu: [], plans: [] });
  assert.equal(r.items.length, 0);
  assert.ok(r.gaps.length >= 3, '현장점검·문서·교육·교육자료 한계');
  assert.ok(r.gaps.every((g) => !/0건/.test(g.note) || /아니/.test(g.note)));
  const noIns = buildInsights({ today, lists: {}, prio: { counts: { inspections: 0 }, open: [], views: {} } });
  assert.match(noIns.gaps[0].note, /위험요인이 없다는 뜻은 아닙니다/);
});

test('8-N 인사이트: 12개 분석 대상 규칙과 근거·한계', () => {
  assert.equal(INSIGHT_TYPES.length, 12);
  const site = rec('site', { name: '가 사업장' });
  const law = rec('law_change', { title: '산업안전보건기준 개정', applicability: '적용 대상', effectiveAt: '2027-01-10', reviewStatus: '검토 중' });
  const reg = rec('regdoc', { title: '작업허가 절차', status: '사용 중', nextReviewAt: '2026-06-30' });
  const late = [1, 2, 3].map((i) => rec('task', { title: `월간 점검 보고 ${i}`, workKind: '특별 안전점검', dueAt: `2026-0${i + 3}-10`, status: '완료', doneAt: `2026-0${i + 3}-20` }));
  const dup = [rec('task', { title: '컨베이어 방호덮개 보수', site: site.id, status: '진행 중' }), rec('task', { title: '[긴급] 컨베이어 방호덮개 보수!', site: site.id, status: '미착수' })];
  const rep = ['2026-03-02', '2026-05-02', '2026-07-02'].map((d) => rec('task', { title: '소화기 점검표 제출', status: '완료' }, { createdAt: `${d}T01:00:00.000Z` }));
  const incs = [1, 2].map(() => rec('incident', { title: '끼임 사망', accidentType: '끼임', occurredAt: '2026-11-01', draftState: '정식 등록(담당자 확인)' }));
  const ppt = rec('ppt', { title: '추락 예방 교육', status: '검토 완료' }, { updatedAt: '2025-01-01T00:00:00.000Z' });
  const open = [
    { key: 'a', site: site.id, siteName: '가 사업장', equipId: 'E1', equipName: '1호 컨베이어', category: '끼임 위험요인', name: '방호덮개 없음', date: '2026-09-01', age: 116, insId: 'I1' },
    { key: 'b', site: 99, siteName: '나 사업장', category: '끼임 위험요인', name: '회전체 노출', date: '2026-12-01', age: 25, insId: 'I2', improveId: 'P2' },
  ];
  const prio = { counts: { inspections: 5 }, open, views: {
    repeat: [{ target: '컨베이어 끼임', site: site.id, siteName: '가 사업장', repeat: 3, recur: 1, lastAt: '2026-12-01', link: '/inspect/recur/G1', evidence: [{ label: '재발 의심 (2026-12-01)', link: '/inspect/I1' }] }],
    incident: [{ related: 1, incidents: [{ id: incs[0].id, code: incs[0].code, title: '끼임 사망', type: '끼임', date: '2026-11-01', link: `/incidents/${incs[0].id}` }], evidence: [{ label: '가 사업장 방호덮개 없음', link: '/inspect/I1' }] }],
  } };
  const lists = { site: [site], law_change: [law], regdoc: [reg], task: [...late, ...dup, ...rep], incident: incs, ppt: [ppt] };
  const edu = [{ year: 2026, topic: '추락 예방', eduType: '정기안전보건교육', targets: ['근로자'], status: '계획' }];
  const r = buildInsights({ today, lists, prio, edu, plans: [] });
  const types = new Set(r.items.map((x) => x.type));
  for (const t of ['repeat', 'longEquip', 'lawOpen', 'staleDoc', 'delay', 'incident', 'eduIncident', 'common', 'follow', 'material', 'dup', 'auto']) assert.ok(types.has(t), `${t} 카드`);
  for (const it of r.items) {
    for (const f of ['title', 'why', 'impact', 'action', 'due', 'link', 'evidence', 'data']) assert.ok(it[f] !== undefined && it[f] !== '', `${it.type}.${f}`);
    assert.ok(it.evidence.length > 0, `${it.type} 근거 있음`);
    assert.equal(it.score, undefined, '점수 없음');
    assert.doesNotMatch(JSON.stringify(it), /확률|사고 예측값|원인입니다/);
  }
  assert.match(r.items.find((x) => x.type === 'incident').limits, /같은 원인이나 같은 결과를 뜻하지 않습니다/);
  assert.match(r.items.find((x) => x.type === 'eduIncident').impact, /사고 원인이라는 뜻이 아님/);
  // 계획에 있는 반복업무는 자동화 후보에서 뺀다
  const r2 = buildInsights({ today, lists, prio, edu, plans: [{ title: '소화기 점검표 제출' }] });
  assert.ok(!r2.items.some((x) => x.type === 'auto'));
  assert.equal(normTitle('[긴급] 컨베이어 방호덮개 보수!'), normTitle('컨베이어 방호덮개 보수'));
  // 중복 방지: 같은 대상은 같은 키 하나
  assert.equal(new Set(r.items.map((x) => x.key)).size, r.items.length);
});

test('8-N 확인상태: 닫은 추천은 새 근거가 생길 때만 다시 보인다', () => {
  const it = { key: 'law:noTask', type: 'lawOpen', evIds: ['1', '2'] };
  const s1 = applyInsightStates([it], { 'law:noTask': { status: 'na', evIds: ['1', '2'] } });
  assert.equal(s1[0].hidden, true); assert.equal(s1[0].status, 'na');
  const s2 = applyInsightStates([{ ...it, evIds: ['1', '2', '3'] }], { 'law:noTask': { status: 'hide', evIds: ['1', '2'] } });
  assert.equal(s2[0].status, 'new'); assert.equal(s2[0].reopened, true); assert.deepEqual(s2[0].newEvidence, ['3']);
  const s3 = applyInsightStates([it], { 'law:noTask': { status: 'later', evIds: ['1'] } });
  assert.equal(s3[0].status, 'later'); assert.ok(!s3[0].hidden);
  assert.equal(insightCounts(s1).total, 0, '숨긴 추천은 개수에서 뺌');
});

test('8-O 질문 해석: 예시 12종이 모두 정해진 조회로, 변경 요청은 읽기 전용 안내', () => {
  assert.equal(ASK8_QUERIES.length, 12);
  for (const q of ASK8_QUERIES) assert.equal(parseAsk8(q.example, today).query?.id, q.id, q.example);
  const t = parseAsk8('지난달 대비 이번 달 점검실적을 비교해줘.', today);
  assert.equal(t.query.id, 'inspectTrend'); assert.equal(t.params.period.from, '2026-12-01'); assert.equal(t.params.period.to, today);
  assert.equal(t.params.compare.from, '2026-11-01'); assert.equal(t.params.compare.to, '2026-11-26', '날 수를 맞춘 전월 같은 기간');
  assert.deepEqual(prevRange({ from: '2026-11-01', to: '2026-11-30' }).from, '2026-10-01');
  assert.equal(parseAsk8('다음 달 시행되는 법령', today).params.period.from, '2027-01-01');
  const ch = parseAsk8('기한 지난 업무 전부 삭제해줘', today); assert.equal(ch.change, true);
  assert.equal(parseAsk8('오늘 날씨', today).query, null);
  assert.ok(parseAsk8('', today).error);
  // 사업장은 볼 수 있는 이름만 조건으로
  const s = parseAsk8('가 사업장 반복 지적', today, { sites: [{ id: 7, name: '가 사업장' }] }); assert.equal(s.params.site, 7);
  assert.equal(parseAsk8('다 사업장 반복 지적', today, { sites: [{ id: 7, name: '가 사업장' }] }).params.site, null);
  assert.equal(barOf([['a', 0], ['b', 0]], 0, 1), null, '모두 0이면 그래프 없음');
});

test('8-P 개인 설정 검증: 역할별 프리셋·볼 수 없는 사업장 거부·알 수 없는 값 버림', () => {
  assert.deepEqual(presetsFor('site'), ['site']); assert.deepEqual(presetsFor('viewer'), ['exec']); assert.deepEqual(presetsFor('member'), []);
  assert.ok(validateMyPrefs({ preset: 'admin' }, { role: 'user' }).error);
  assert.ok(validateMyPrefs({ sites: [5] }, { role: 'site', siteIds: new Set([1]) }).error);
  const v = validateMyPrefs({ preset: 'hq', widgets: { hq: { order: ['law', 'zzz', 'improve'], hidden: ['ra'], size: { law: 'l', improve: 'xx' } }, admin: { order: ['system'] } }, favorites: ['/command', 'javascript:alert(1)', 'http://x'], period: '99d', interests: ['추락', '없는 분야'], stats: ['urgent', 'nope'], font: 'xl', theme: 'neon' }, { role: 'user', siteIds: new Set() });
  assert.equal(v.prefs.preset, 'hq'); assert.deepEqual(v.prefs.widgets.hq.order, ['law', 'improve']); assert.deepEqual(v.prefs.widgets.hq.size, { law: 'l' });
  assert.equal(v.prefs.widgets.admin, undefined, '허용되지 않은 프리셋 설정은 버림');
  assert.deepEqual(v.prefs.favorites, ['/command']); assert.equal(v.prefs.period, '7d'); assert.deepEqual(v.prefs.interests, ['추락']); assert.deepEqual(v.prefs.stats, ['urgent']);
  assert.equal(v.prefs.font, 'xl'); assert.equal(v.prefs.theme, '');
  const w = arrangeWidgets('hq', v.prefs.widgets.hq);
  assert.deepEqual(w.slice(0, 2).map((x) => x.key), ['law', 'improve']); assert.equal(w.length, MY8_PRESETS.hq.widgets.length); assert.equal(w.find((x) => x.key === 'ra').hidden, true);
});

test('8-Q 공개 모드: 막힌 키를 빼고 이메일·전화번호를 가린다(어느 깊이든)', () => {
  const out = publicSafe({ title: '담당 kim@example.com 010-1234-5678', owner: '홍길동', items: [{ note: '메모', assigneeName: '김', title: '문의 02-123-4567' }], top: { photos: ['x.jpg'], ok: 1 } });
  const s = JSON.stringify(out);
  assert.doesNotMatch(s, /@example|010-1234|02-123-4567|홍길동|메모|x\.jpg/);
  assert.match(s, /이메일 가림/); assert.equal(out.top.ok, 1);
});
