// 4단계 회원·개인화 규칙 단위 시험(에뮬레이터 불필요)
import test from 'node:test';
import assert from 'node:assert/strict';
import { passwordProblem, idProblem, memberAiCheck, MEMBER_AI_DEFAULTS } from '../shared/member.js';
import { recommend, reasonsFor, tabOf, expandEvent, toIcs, dueForNotify, inQuiet, notifyTargets, briefing } from '../shared/personal.js';
import { safePublicUrl, publicFeed } from '../server/member.js';

const art = (o) => ({ pid: o.pid || o.title, title: o.title, date: o.date || '2026-12-20', agency: '고용노동부', url: 'https://www.moel.go.kr/x', category: o.category || '', industries: o.industries || [], tags: o.tags || [], priority: o.priority || '일반', effectiveAt: o.effectiveAt || '', summary: '' });

test('아이디·비밀번호 규칙 안내', () => {
  assert.ok(idProblem('a')); assert.equal(idProblem('safe_01'), '');
  assert.ok(passwordProblem('short1', 'x')); assert.ok(passwordProblem('abcdefgh', 'x'), '숫자 필요');
  assert.ok(passwordProblem('worker123', 'worker'), '아이디 포함 금지');
  assert.equal(passwordProblem('Safe2026!', 'worker'), '');
});

test('일반회원 AI 한도: 기본 꺼짐 → 등급 → 정지 → 일·월·전체·간격', () => {
  const day = '2026-12-22'; const month = '2026-12';
  assert.equal(MEMBER_AI_DEFAULTS.enabled, false);
  assert.equal(memberAiCheck({}, { level: 'plus' }, { day, month }).ok, false);
  const on = { enabled: true, plusOnly: true, perDay: 2, perMonth: 3, totalDay: 5, minIntervalSec: 20 };
  assert.match(memberAiCheck(on, { level: 'basic' }, { day, month }).reason, /등급/);
  assert.match(memberAiCheck(on, { level: 'plus', restrict: { ai: true } }, { day, month }).reason, /제한/);
  assert.equal(memberAiCheck(on, { level: 'plus' }, { day, month }).ok, true);
  assert.match(memberAiCheck(on, { level: 'plus', ai: { day, dayCount: 2 } }, { day, month }).reason, /오늘/);
  assert.equal(memberAiCheck(on, { level: 'plus', ai: { day: '2026-12-21', dayCount: 2, month, monthCount: 2 } }, { day, month }).ok, true, '날짜 바뀌면 일 한도 초기화');
  assert.match(memberAiCheck(on, { level: 'plus', ai: { month, monthCount: 3 } }, { day, month }).reason, /이번 달/);
  assert.match(memberAiCheck(on, { level: 'plus' }, { day, month, totalToday: 5 }).reason, /전체/);
  const nowMs = Date.parse('2026-12-22T00:00:10Z');
  assert.match(memberAiCheck(on, { level: 'plus', ai: { lastAt: '2026-12-22T00:00:00Z' } }, { day, month, nowMs }).reason, /잦/);
});

test('규칙 기반 맞춤 추천: 이유 표시·개인화 끄기·설정 없으면 최신순', () => {
  const arts = [art({ title: '석산 발파 점검', industries: ['석산'], date: '2026-12-10' }), art({ title: '일반 공지', date: '2026-12-21' }), art({ title: '시행규칙 개정', category: '법령', effectiveAt: '2027-01-05' })];
  const r = recommend(arts, { industries: ['석산'], keywords: ['발파'] }, { today: '2026-12-22' });
  assert.equal(r.personalized, true); assert.equal(r.items[0].title, '석산 발파 점검');
  assert.ok(r.items[0].reasons.length >= 2);
  assert.equal(recommend(arts, { industries: ['석산'], personalize: false }).personalized, false);
  assert.deepEqual(recommend(arts, {}).items.map((x) => x.title), arts.map((x) => x.title), '설정 없으면 입력(최신순 피드) 순서 유지');
  assert.ok(reasonsFor(arts[2], { laws: ['산업안전보건법'] }, { today: '2026-12-22' }).reasons.some((x) => /시행일/.test(x)));
  assert.equal(tabOf(arts[2]), '법령 개정');
});

test('반복 일정·ICS·알림 주기·방해 금지 시간', () => {
  assert.deepEqual(expandEvent({ date: '2027-01-31', repeat: 'monthly' }, '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual(expandEvent({ date: '2027-01-01', repeat: 'weekly', until: '2027-01-15' }, '2027-01-01', '2027-12-31'), ['2027-01-01', '2027-01-08', '2027-01-15']);
  const ics = toIcs([{ id: 'e1', title: '교육, 점검', date: '2027-01-10', repeat: 'monthly' }]);
  assert.match(ics, /BEGIN:VCALENDAR/); assert.match(ics, /DTSTART;VALUE=DATE:20270110/); assert.match(ics, /RRULE:FREQ=MONTHLY/); assert.match(ics, /교육\\, 점검/);
  assert.equal(dueForNotify('off', null, '2026-12-22T00:00:00Z'), false);
  assert.equal(dueForNotify('daily', '2026-12-21T00:00:00Z', '2026-12-22T01:00:00Z'), true);
  assert.equal(dueForNotify('weekly', '2026-12-20T00:00:00Z', '2026-12-22T00:00:00Z'), false);
  assert.equal(inQuiet(23, { from: 22, to: 7 }), true); assert.equal(inQuiet(12, { from: 22, to: 7 }), false);
  const t = notifyTargets([art({ title: '석산 발파', industries: ['석산'] })], { industries: ['석산'] }, { since: '2026-12-01' });
  assert.equal(t.length, 1);
  assert.equal(notifyTargets([art({ title: '석산 발파', industries: ['석산'] })], { industries: ['석산'] }, { since: '2026-12-01', seen: new Set(['석산 발파']) }).length, 0, '중복 알림 방지');
});

test('개인 브리핑: 규칙 기반·신규 없음 표시', () => {
  const b = briefing([], {}, { today: '2026-12-22' });
  assert.ok(b.sections); assert.equal(b.newCount, 0);
});

test('공개 주소 판별: 공공기관 https만, 인증값·계정·포트 거부', () => {
  assert.ok(safePublicUrl('https://portal.kosha.or.kr/a'));
  for (const u of ['http://www.moel.go.kr/a', 'https://evil.example/a', 'https://www.law.go.kr/a?OC=abc', 'https://u:p@www.moel.go.kr/', 'https://www.moel.go.kr:8443/']) assert.equal(safePublicUrl(u), null, u);
  const rec = (d) => ({ data: { title: 't', sourceId: 1, firstSeenAt: 'x', url: 'https://www.moel.go.kr/a', collectedAt: '2026-12-20', ...d } });
  assert.equal(publicFeed([rec({ pubVisibility: 'suspended' })]).length, 0);
  assert.equal(publicFeed([rec({})], { guest: true }).length, 0);
  assert.equal(publicFeed([rec({ pubVisibility: 'public' })], { guest: true }).length, 1);
  assert.equal(publicFeed([rec({ ai: { summary: 'AI 요약' }, aiStatus: '완료' })])[0].summary, '', 'AI 요약은 관리자가 허용할 때만');
  assert.equal(publicFeed([rec({ ai: { summary: 'AI 요약' }, aiStatus: '완료' })], { showAi: true })[0].summaryKind, 'AI 요약(검토 전 초안)');
});
