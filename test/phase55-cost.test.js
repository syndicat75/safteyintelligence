// 5.5-P 비용 절감: 동시 요청 1회 호출, 저장된 결과 재사용, 자동화 하루 실행횟수 설정. Gemini 는 로컬 모의 서버.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { cleanRule, AUTO_LIMIT } from '../shared/automation.js';

test('5.5-P 자동화 하루 실행횟수: 기본 5, 최대 24', () => {
  const base = { name: 'r', trigger: 'manual', target: { type: 'task', where: [{ field: 'title', op: 'notEmpty' }] }, action: { kind: 'notify' } };
  const fields = () => [{ key: 'title', label: '제목', type: 'text' }];
  assert.equal(cleanRule(base, fields).rule.maxRunsPerDay, AUTO_LIMIT.defaultRunsPerDay);
  assert.equal(cleanRule({ ...base, maxRunsPerDay: 999 }, fields).rule.maxRunsPerDay, 24);
});

test('5.5-P 같은 AI 요청이 동시에 와도 호출은 1번, 이후에는 저장 결과 재사용', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  let calls = 0;
  const srv = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET') return res.end(JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }));
    calls++;
    req.resume(); req.on('end', () => setTimeout(() => res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }], usageMetadata: { totalTokenCount: 10 } })), 200));
  });
  await new Promise((r) => srv.listen(0, r));
  process.env.GEMINI_API_KEY = 'test-key'; process.env.GEMINI_BASE_URL = `http://127.0.0.1:${srv.address().port}`;
  try {
    const { aiJson } = await import('../server/ai3.js');
    const req = { kind: 'assistant', system: '시험', input: `동시 요청 ${Date.now()}` };
    const [a, b] = await Promise.all([aiJson(req), aiJson(req)]);
    assert.equal(calls, 1); assert.deepEqual(a.data, { ok: true }); assert.deepEqual(b.data, { ok: true });
    assert.equal([a.cached, b.cached].filter(Boolean).length, 1);
    assert.equal((await aiJson(req)).cached, true); assert.equal(calls, 1);
  } finally { srv.close(); delete process.env.GEMINI_API_KEY; delete process.env.GEMINI_BASE_URL; }
});
