// 5.5단계 순수 함수 시험(에뮬레이터 불필요)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableAt, availableLabel } from '../shared/aiAvailable.js';

test('5.5-C AI 한도 다음 사용 가능 시점: 한국시간 0시·다음 달 1일·무료 대기 종료·관리자 설정은 시점 없음', () => {
  const kst2359 = Date.parse('2026-12-23T14:59:00Z'); // 한국시간 12월 23일 23:59
  const kst0030 = Date.parse('2026-12-23T15:30:00Z'); // 한국시간 12월 24일 00:30
  // 하루 한도: 다음 한국시간 0시(UTC로 15:00) — 자정 직전·직후 모두 정확히 다음 날
  assert.equal(availableAt('오늘 이 기능의 AI 사용 한도(30건)에 도달했습니다. 내일 다시 사용할 수 있습니다.', { nowMs: kst2359 }), '2026-12-23T15:00:00.000Z');
  assert.equal(availableAt('하루 자동 분석 한도 도달', { nowMs: kst0030 }), '2026-12-24T15:00:00.000Z');
  assert.equal(availableAt('오늘 AI 사용 한도(5회)를 모두 사용했습니다.', { nowMs: kst0030 }), '2026-12-24T15:00:00.000Z');
  // 월간 한도: 다음 달 1일 0시(연도 넘김 포함)
  assert.equal(availableAt('이번 달 AI 호출이 월간 한도(100건)에 도달했습니다.', { nowMs: kst0030 }), '2026-12-31T15:00:00.000Z');
  assert.equal(availableAt('월간 AI 한도 도달', { nowMs: Date.parse('2026-06-10T03:00:00Z') }), '2026-06-30T15:00:00.000Z');
  // 무료 사용량 초과: 기록된 대기 종료 시각만(지났거나 없으면 시점 없음)
  const future = '2026-12-24T02:00:00.000Z';
  assert.equal(availableAt('무료 사용량 초과로 2026-12-24 02:00(UTC)까지 대기', { nowMs: kst0030, blockedUntil: future }), future);
  assert.equal(availableAt('무료 한도 초과 대기 중', { nowMs: Date.parse('2026-12-25T00:00:00Z'), blockedUntil: future }), null);
  assert.equal(availableAt('무료 한도 초과 대기 중', { nowMs: kst0030 }), null);
  // 시간이 지나도 풀리지 않는 사유(관리자 확인 필요)·알 수 없는 사유는 시점을 만들지 않는다
  for (const r of ['관리자 설정에서 이 기능의 일일 AI 한도가 0입니다(aiDaily).', '관리자 설정으로 자동 분석 중지', 'AI 미연동(GEMINI_API_KEY 없음)', '다른 분석 작업 실행 중', '', null]) {
    assert.equal(availableAt(r, { nowMs: kst0030 }), null, String(r));
  }
  // 화면 표시(한국시간)
  assert.equal(availableLabel('2026-12-24T15:00:00.000Z'), '12월 25일 00:00');
  assert.equal(availableLabel('2026-12-31T15:00:00.000Z'), '1월 1일 00:00');
  assert.equal(availableLabel(null), ''); assert.equal(availableLabel('잘못된 값'), '');
});

test('5.5-B 권한별 메뉴 규칙: 사업장 계정은 허용 목록 화면만, 조회 전용은 만들기·편집 화면 제외, 담당자·관리자는 전부', async () => {
  const { menuVisible, settingsTabVisible } = await import('../shared/menuAccess.js');
  const { MENU } = await import('../shared/schema.js');
  const all = MENU.flatMap((s) => (s.children || [{ path: s.path }]).map((c) => c.path));
  // 사업장 계정: 서버가 자료를 주는 화면(공개 정보·자기 사업장 업무·AI 업무비서·캘린더)만
  for (const p of ['/', '/tasks', '/tasks?open=1', '/calendar', '/notifications', '/search', '/assistant', '/info', '/info?infoTypes=%EB%B2%95%EB%A0%B9', '/incidents', '/changes', '/ra', '/checklists', '/sites', '/certs/hub', '/obligations', '/industry/%EB%A0%88%EB%AF%B8%EC%BD%98', '/settings']) {
    assert.equal(menuVisible(p, 'site'), true, p);
  }
  // 본사 내부 화면(서버 403 또는 '본사 담당자 전용' 안내, 늘 빈 목록)
  for (const p of ['/recs', '/recs?period=open', '/inbox', '/inbox?tab=today', '/base', '/base/legal', '/base/company', '/sources', '/pubadmin', '/contents', '/library', '/reports', '/execreports', '/ppt/new', '/creative/new', '/regdocs', '/docs/hub', '/guardians', '/ai', '/settings?tab=trash', '/settings?tab=monitor', '/tasksx', '/infox']) {
    assert.equal(menuVisible(p, 'site'), false, p);
  }
  // 조회 전용: 만들기·편집 권한이 필요한 화면만 숨김(목록·상세 조회 화면은 유지)
  for (const p of ['/ppt/new', '/ppt/topics', '/creative/new', '/execreport/new', '/execreport/items', '/docs/run', '/pubadmin', '/guardians', '/guardians/outbox?status=x']) assert.equal(menuVisible(p, 'viewer'), false, p);
  for (const p of ['/ppts', '/creatives', '/execreports', '/reports', '/recs', '/inbox', '/contents', '/docs/hub']) assert.equal(menuVisible(p, 'viewer'), true, p);
  // 담당자·관리자: 규칙으로 숨기는 메뉴 없음(관리자 전용은 MENU의 adminOnly가 따로 처리)
  for (const role of ['user', 'admin']) assert.ok(all.every((p) => menuVisible(p, role)), role);
  // 사업장 계정의 메뉴는 비어 있지 않고 대부분의 본사 메뉴는 숨는다
  const siteN = all.filter((p) => menuVisible(p, 'site')).length;
  assert.ok(siteN >= 20 && siteN < all.length / 2 + 20, String(siteN));
  // 환경설정 탭: 사업장 계정은 휴지통 탭 없음(서버 403)
  assert.equal(settingsTabVisible('trash', 'site'), false);
  assert.equal(settingsTabVisible('trash', 'viewer'), true);
  assert.equal(settingsTabVisible('account', 'site'), true);
});
