// 3.5단계 단위 시험(에뮬레이터 없이 실행)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceHealth, healthSummary } from '../shared/sourceHealth.js';

const src = (d = {}) => ({ id: 1, data: { name: '시험 수집처', active: true, method: '공식 RSS', ...d } });
const code = (d, s, o) => sourceHealth(src(d), s, o).code;

test('3.5-C 수집처 상태 11종 판정: 운영 로그의 실제 실패 문구로 원인 구분', () => {
  assert.equal(code({ active: false }, { auto: true, lastOk: true }), 'off');
  assert.equal(code({}, { auto: false }), 'manual');
  assert.equal(code({}, { auto: true, lastOk: true }, { collectorEnabled: false }), 'off');
  assert.equal(code({}, { auto: true }), 'waiting');
  assert.equal(code({}, { auto: true, lastOk: true, lastNew: 3 }), 'ok');
  assert.equal(code({}, { auto: true, lastOk: true, lastNew: 0, lastChanged: 0 }), 'empty');
  assert.equal(code({}, { auto: true, lastOk: true, lastNew: 0, cursor: true }), 'running');
  assert.equal(code({}, { auto: true, lastOk: true }, { running: true }), 'running');
  assert.equal(code({}, { auto: true, needsSetup: true, lastOk: false, lastMessage: '수집 주소가 설정되지 않았습니다.' }), 'setup');
  // 12월 19일 운영 로그 문구
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '네이버 검색 API 오류 (HTTP 401) NID AUTH Result Invalid (1000) : Authentication failed.' }), 'auth');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '공공데이터포털 오류: SERVICE_KEY_IS_NOT_REGISTERED_ERROR 등록되지 않은 서비스키 (코드 30)' }), 'auth');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '공공데이터포털 오류: LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR (코드 22)' }), 'quota');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '응답 시간 초과' }), 'network');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: 'HTTP 503' }), 'network');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: 'x', structureAlert: '항목 구성 변경' }), 'structure');
  assert.equal(code({}, { auto: true, lastOk: true, lastNew: 0, structureAlert: '0건으로 감소' }), 'structure');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '알 수 없는 오류' }), 'fail');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '' }), 'fail');
  const h = sourceHealth(src(), { auto: true, lastOk: false, lastMessage: 'HTTP 401' });
  assert.ok(h.fix.includes('환경변수') && h.cause === 'HTTP 401' && h.label === 'API 인증 오류');
  assert.deepEqual(healthSummary([{ code: 'ok' }, { code: 'ok' }, { code: 'auth' }]), { ok: 2, auth: 1 });
});
