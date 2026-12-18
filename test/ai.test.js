// Gemini 연동 테스트 — 실제 Google API 대신 같은 형식으로 응답하는 모의 서버를 사용한다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

let server; const seen = [];
let mode = 'ok';
before(async () => {
  server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, key: req.headers['x-goog-api-key'], body: body ? JSON.parse(body) : null });
      res.setHeader('Content-Type', 'application/json');
      if (req.url.startsWith('/models?')) return res.end(JSON.stringify({ models: [
        { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-9.9-flash-preview', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.5-flash-image', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
      ] }));
      if (mode === 'blocked') return res.end(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }));
      if (mode === 'quota' && req.url.includes('gemini-2.5-flash:')) { res.statusCode = 429; return res.end(JSON.stringify({ error: { message: 'You exceeded your current quota. Quota exceeded for metric: generate_content_free_tier_requests, limit: 20 per day' } })); }
      if (mode === 'nothink' && JSON.parse(body).generationConfig?.thinkingConfig) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: 'Thinking is not supported by this model.' } })); }
      if (mode === 'flaky') { mode = 'ok'; res.statusCode = 503; return res.end(JSON.stringify({ error: { message: 'overloaded' } })); }
      if (mode === 'error') { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: 'API key not valid' } })); }
      const used = decodeURIComponent(req.url).match(/models\/([^:]+):/)?.[1] || 'gemini-2.5-flash';
      res.end(JSON.stringify({ modelVersion: used, candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '생각', thought: true }, { text: '요약 결과 [INF-2026-0001]' }] } }] }));
    });
  }).listen(0);
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  delete process.env.GEMINI_MODEL; delete process.env.OPENAI_API_KEY;
});
after(() => server.close());

test('Gemini: 모델 자동 선택(정식 Flash 우선)과 요청 형식', async () => {
  const { runAi, aiStatus, pickGeminiModel } = await import('../server/ai.js');
  assert.equal(aiStatus().provider, 'Google Gemini');
  assert.equal(aiStatus().enabled, true);
  const out = await runAi({ task: 'report', extraText: '이번 달 집계: 정보 3건' });
  assert.equal(out.output, '요약 결과 [INF-2026-0001]'); // thought 파트 제외
  assert.equal(out.model, 'gemini-2.5-flash');
  assert.equal(out.truncated, false);
  const gen = seen.find((x) => x.url.includes(':generateContent'));
  assert.equal(gen.url, '/models/gemini-2.5-flash:generateContent');
  assert.equal(gen.key, 'test-gemini-key');
  assert.ok(gen.body.systemInstruction.parts[0].text.includes('확인되지 않은 법령'));
  assert.ok(gen.body.contents[0].parts[0].text.includes('정보 3건'));
  assert.deepEqual(gen.body.generationConfig.thinkingConfig, { thinkingBudget: 512 });
  assert.equal(pickGeminiModel([{ name: 'models/gemini-3-pro-preview', supportedGenerationMethods: ['generateContent'] }]), 'gemini-3-pro-preview');
});

test('Gemini: 차단·오류 응답은 결과를 만들지 않고 오류로 알린다', async () => {
  const { runAi } = await import('../server/ai.js');
  mode = 'blocked';
  await assert.rejects(runAi({ task: 'report', extraText: 'x' }), /처리하지 않았습니다/);
  mode = 'error';
  await assert.rejects(runAi({ task: 'report', extraText: 'x' }), /Gemini API 오류 \(HTTP 400\): API key not valid/);
  mode = 'ok';
});

test('Gemini: 일시 오류(503)는 1회 재시도해 결과를 받는다', async () => {
  const { runAi } = await import('../server/ai.js');
  mode = 'flaky';
  const n = seen.filter((x) => x.url.includes(':generateContent')).length;
  const out = await runAi({ task: 'report', extraText: 'x' });
  assert.equal(out.output, '요약 결과 [INF-2026-0001]');
  assert.equal(seen.filter((x) => x.url.includes(':generateContent')).length, n + 2);
});

test('Gemini: thinking 설정을 지원하지 않는 모델이면 설정 없이 다시 요청', async () => {
  const { runAi } = await import('../server/ai.js');
  mode = 'nothink';
  const out = await runAi({ task: 'report', extraText: 'x' });
  mode = 'ok';
  assert.equal(out.output, '요약 결과 [INF-2026-0001]');
  const last = seen.filter((x) => x.url.includes(':generateContent')).at(-1);
  assert.equal(last.body.generationConfig.thinkingConfig, undefined);
});

test('Gemini: 일일 한도(429) 초과 시 다른 모델로 전환하고 이후에도 그 모델을 사용', async () => {
  const { runAi, geminiFallbacks } = await import('../server/ai.js');
  assert.deepEqual(geminiFallbacks([{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] }], 'gemini-2.5-flash'), ['gemini-2.5-flash-lite', 'gemini-2.5-pro']);
  mode = 'quota';
  const out = await runAi({ task: 'report', extraText: 'x' });
  assert.equal(out.model, 'gemini-2.0-flash');
  const n = seen.filter((x) => x.url.includes('gemini-2.5-flash:')).length;
  const out2 = await runAi({ task: 'report', extraText: 'y' });
  assert.equal(out2.model, 'gemini-2.0-flash');
  assert.equal(seen.filter((x) => x.url.includes('gemini-2.5-flash:')).length, n); // 한도 초과 모델은 다시 호출하지 않음
  mode = 'ok';
});
