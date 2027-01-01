import test from 'node:test';
import assert from 'node:assert/strict';
import { failureStreaks } from '../shared/incidents.js';

test('5.5-R 실패 묶음: 처음·마지막·복구 시각, 반복 오류, 열린 장애 우선', () => {
  const ev = (target, at, ok, message = '') => ({ kind: '정보 수집', target, at, ok, message });
  const out = failureStreaks([
    ev('A', '2026-12-01T03', false, '시간 초과'), ev('A', '2026-12-01T01', false, 'HTTP 500'), ev('A', '2026-12-01T02', false), ev('B', '2026-12-01T01', false, '형식 변경'), ev('B', '2026-12-01T02', true), ev('C', '2026-12-01T01', true),
  ]);
  assert.deepEqual(out.map((x) => [x.target, x.count, x.recoveredAt, x.repeated]), [['A', 3, null, true], ['B', 1, '2026-12-01T02', false]]);
  assert.equal(out[0].firstAt, '2026-12-01T01'); assert.equal(out[0].lastAt, '2026-12-01T03'); assert.equal(out[0].message, '시간 초과');
});
