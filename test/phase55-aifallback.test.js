// 자동 분석 대체 모델(2026-12-25 운영 정체 대응): Gemini 혼잡(503) 시 허용된 무료 Flash 계열 모델로 1회만 다시 요청하고,
// 혼잡으로 처리되지 않은 요청은 하루·월간 한도에서 돌려준다. 사용량 한도(429)는 대체하지 않는다.
// Gemini는 로컬 모의 서버만 사용한다(에뮬레이터 demo-safety 전용, 실행 시 에뮬레이터 자료를 지운다. 운영 금지).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS;
const PORT = 3366, BASE = `http://127.0.0.1:${PORT}`;

test('자동 분석 혼잡 대응: 무료 Flash 대체 1회·Pro/실험 모델 금지·한도 반환·429는 대체 안 함', { skip, timeout: 240000 }, async (t) => {
  // 모의 Gemini: behave[모델] = 'ok' | 'busy'(503) | 'quota'(429 일일 한도)
  const behave = {}; const calls = [];
  const gem = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.method === 'GET') return res.end(JSON.stringify({ models: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.8-flash-lite', 'gemini-3.8-pro', 'gemini-3.9-flash-preview']
        .map((m) => ({ name: `models/${m}`, supportedGenerationMethods: ['generateContent'] })) }));
      const model = decodeURIComponent(req.url).match(/models\/([^:]+):/)?.[1];
      calls.push(model);
      const mode = behave[model] || 'ok';
      if (mode === 'busy') { res.statusCode = 503; return res.end(JSON.stringify({ error: { code: 503, message: 'The model is overloaded (모의)' } })); }
      if (mode === 'quota') { res.statusCode = 429; return res.end(JSON.stringify({ error: { code: 429, message: 'You exceeded your current quota, requests per day (모의)' } })); }
      const out = { summary: '자료 요약', importance: '일반', safetyRelevance: '보통', categories: [], industries: [] };
      res.end(JSON.stringify({ modelVersion: model, candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { totalTokenCount: 10 } }));
    });
  });
  await new Promise((r) => gem.listen(0, '127.0.0.1', r));
  t.after(() => gem.close());

  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  let token = '';
  const call = async (method, url, body) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  token = (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.com', password: 'admin1234', returnSecureToken: true }) })).json()).idToken;

  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  const addInbox = async (title) => {
    const r = await call('POST', '/api/records', { type: 'inbox', force: true, data: { title: `[시험AF] ${title}`, summary: `레미콘 설비 점검 공지 본문 ${title}`, collectedAt: day, priority: '중요', status: '검토 대기' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    await call('POST', '/api/inbox/bulk', { ids: [r.body.record.id], action: 'queue' });
    return r.body.record.id;
  };
  const usage = async () => (await call('GET', '/api/ai/center')).body.usage.today || {};
  const rec = async (id) => (await call('GET', '/api/bootstrap')).body.records.find((r) => r.id === id).data;

  // 1) 기본 모델(3.8-flash) 혼잡 → 허용된 무료 Flash(3.6-flash)로 1회 대체해 분석 완료. Pro·preview 호출 없음.
  behave['gemini-3.8-flash'] = 'busy';
  const a = await addInbox('대체 성공');
  calls.length = 0;
  const u0 = await usage();
  let run = await call('POST', '/api/ai/queue/run', { max: 1 });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.equal(run.body.analyzed, 1, JSON.stringify(run.body));
  assert.deepEqual(calls, ['gemini-3.8-flash', 'gemini-3.6-flash']);
  assert.ok(!calls.some((m) => /pro|preview/.test(m)), '유료·실험 모델로 바꾸지 않음');
  const da = await rec(a);
  assert.equal(da.aiStatus, '완료'); assert.equal(da.ai.model, 'gemini-3.6-flash');
  assert.equal(((await usage()).auto || 0) - (u0.auto || 0), 1, '성공 1건만 한도 차감');

  // 2) 무료 Flash 계열이 모두 혼잡 → 기본+대체 1개, 총 2회만 요청. 실패로 남기지 않고 한도도 돌려줌(재시도 횟수 증가 없음).
  behave['gemini-3.6-flash'] = 'busy'; behave['gemini-3.8-flash-lite'] = 'busy';
  const b = await addInbox('모두 혼잡');
  calls.length = 0;
  const u1 = await usage();
  run = await call('POST', '/api/ai/queue/run', { max: 1 });
  assert.equal(run.body.analyzed, 0); assert.equal(run.body.failed, 1);
  assert.match(run.body.stoppedBy, /혼잡/); assert.equal(run.body.busyReleased, 1);
  assert.equal(calls.length, 2, `요청 ${calls.join(',')}`);
  assert.ok(!calls.some((m) => /pro|preview/.test(m)));
  const u2 = await usage();
  assert.equal((u2.auto || 0) - (u1.auto || 0), 0, '혼잡으로 처리되지 않은 요청은 하루 한도에서 돌려줌');
  assert.equal((u2.fail || 0) - (u1.fail || 0), 1, '실패 기록은 남김');
  const db = await rec(b);
  assert.equal(db.aiStatus, '대기'); assert.ok(!db.aiTries, '혼잡은 재시도 횟수에 넣지 않음');

  // 3) 사용량 한도(429): 자동 분석은 다른 모델로 바꾸지 않는다(1회만 요청).
  behave['gemini-3.8-flash'] = 'quota'; behave['gemini-3.6-flash'] = 'ok'; behave['gemini-3.8-flash-lite'] = 'ok';
  calls.length = 0;
  run = await call('POST', '/api/ai/queue/run', { max: 1 });
  assert.deepEqual(calls, ['gemini-3.8-flash']);
  assert.match(run.body.stoppedBy, /사용량 초과|대기 중/);

  // 4) 관리자가 허용 모델을 'flash-lite'만 두면 대체도 그 안에서만(3.8-flash-lite). 기본 모델이 허용 밖이면 처음부터 허용 모델 사용.
  behave['gemini-3.8-flash'] = 'ok';
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents/meta/ai_usage`, { method: 'DELETE' }); // 429 차단 기록 해제(에뮬레이터)
  assert.equal((await call('PUT', '/api/settings', { aiAllowedModels: ['flash-lite'] })).status, 200);
  behave['gemini-3.8-flash-lite'] = 'busy';
  calls.length = 0;
  run = await call('POST', '/api/ai/queue/run', { max: 1 });
  assert.ok(calls.length >= 1 && calls.every((m) => /flash-lite/.test(m)), `허용 밖 모델 호출 없음: ${calls.join(',')}`);
  assert.match(run.body.stoppedBy, /혼잡/);
});
