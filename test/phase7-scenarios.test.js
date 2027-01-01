// 7단계 7차(7-T) 시나리오 보강: 기존 phase7-inspect 시험에 없던 항목만 따로 확인한다.
// 07 대용량 파일 거부, 15 흐린 사진 품질 표시·AI 요청에 품질 참고, 31·32 석산·아스콘 업종 관점, 42 여러 장 중 일부 실패 후 재시도(실패 기록 보존),
// 65·66 썸네일·표시본 권한, 45 근거자료 부족, 54 개선조치 기한 → 업무 일정(캘린더가 읽는 dueAt), 70 같은 사진 동시 요청 시 사용량 1건만 차감.
// Gemini는 로컬 모의 서버만 사용(에뮬레이터 demo-safety 전용, 실행 시 에뮬레이터 자료를 지운다. 운영 금지). 사진은 시험용 생성 이미지.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const PORT = 3370, BASE = `http://127.0.0.1:${PORT}`;

function makeJpeg(w, h, { seed = 0, smooth = false, noise = false } = {}) {
  const data = Buffer.alloc(w * h * 4);
  let s = seed * 7919 + 1; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r, g, b;
    if (smooth) { r = 110 + (x / w) * 40; g = 120 + (y / h) * 30; b = 130; } // 경계 없는 완만한 그림(흐린 사진 모사)
    else if (noise) { r = rnd() * 255; g = rnd() * 255; b = rnd() * 255; } // 큰 용량용
    else { r = 150; g = 150; b = 155; if ((x + y + seed) % 7 === 0) { r -= 40; g -= 40; b -= 40; } if (y > h * 0.3 && y < h * 0.34) { r = 240; g = 200; b = 20; } }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return jpeg.encode({ data, width: w, height: h }, noise ? 100 : 85).data;
}

test('7-T 시나리오 보강: 대용량·흐린 사진·업종 관점·일부 실패 재시도·기한 일정·중복 차감 방지', { skip, timeout: 300000 }, async (t) => {
  const calls = []; let failNext = 0; let slow = false;
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      calls.push(JSON.parse(b || '{}'));
      if (failNext > 0) { failNext--; rs.statusCode = 503; return rs.end(JSON.stringify({ error: { code: 503, message: 'overloaded (모의)' } })); }
      const out = { sceneFacts: ['[모의] 시험 장면'], hazards: [{ name: '[모의] 통로 확인', category: '통로 확보 상태', priority: 'medium', fact: '바닥', box_2d: [100, 100, 400, 400] }], fieldChecks: [], cannotJudge: ['조도 측정값'] };
      const send = () => rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
      if (slow) return setTimeout(send, 800); send();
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

  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const uploadPhoto = async (id, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'w.jpg'); fd.append('thumb', new Blob([makeJpeg(160, 120, { seed: buf.length % 97 })], { type: 'image/jpeg' }), 't.jpg');
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(`${BASE}/api/inspect/${id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const ready = async (id, buf, tok, name) => { const u = await uploadPhoto(id, buf, tok, { name }); assert.equal(u.status, 200, JSON.stringify(u.body)); assert.equal((await call('POST', `/api/inspect/photos/${u.body.photo.id}/privacy-ok`, {}, tok)).status, 200); return u.body.photo; };
  const analyze = (pid, tok) => call('POST', `/api/inspect/photos/${pid}/analyze`, { consent: true }, tok);

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  assert.equal((await call('POST', '/api/users', { email: 'p7s@example.com', name: '[시험7] 담당자', password: 'p7pass123', role: 'user' }, admin)).status, 200);
  const user = await signIn('p7s@example.com', 'p7pass123');
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true, userDaily: 50 }, admin)).status, 200);

  // 07 대용량: 서버 제한(4MB) 넘는 파일은 413, 기록·파일 남지 않음
  const ins = (await call('POST', '/api/inspect', { title: '[시험7] 석산 파쇄장 점검', type: '일상점검', industry: '석산' }, user)).body.inspection;
  const big = makeJpeg(2400, 2000, { noise: true });
  assert.ok(big.length > 4 * 1024 * 1024, `시험 파일 ${big.length}바이트`);
  const bigUp = await uploadPhoto(ins.id, big, user);
  assert.equal(bigUp.status, 413, JSON.stringify(bigUp.body));
  assert.equal((await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos.length, 0, '대용량 거부 후 사진 없음');

  // 15 흐린 사진: 품질 '흐림' 표시, 분석은 가능하되 AI 요청에 품질 참고를 함께 보냄(결과는 AI 초안)
  const blurry = await ready(ins.id, makeJpeg(1000, 750, { smooth: true }), user, '흐린 사진');
  assert.ok(blurry.qualityFlags.includes('흐림'), JSON.stringify(blurry.quality));
  calls.length = 0; const bA = await analyze(blurry.id, user);
  assert.equal(bA.status, 200, JSON.stringify(bA.body));
  const prompt = calls[0].contents[0].parts.map((p) => p.text || '').join('\n');
  assert.match(prompt, /사진 품질 참고: [^\n]*흐림/);
  // 31 석산 업종 관점
  assert.match(prompt, /업종 점검 관점\(석산\)/); assert.equal(bA.body.photo.analysis.templateName, '석산');
  assert.equal(bA.body.photo.analysis.mock, true, '모의 응답 표시');

  // 32 아스콘 업종 관점
  const insA = (await call('POST', '/api/inspect', { title: '[시험7] 아스콘 플랜트 점검', type: '일상점검', industry: '아스콘' }, user)).body.inspection;
  const pa = await ready(insA.id, makeJpeg(900, 600, { seed: 11 }), user, '아스콘 사진');
  calls.length = 0; assert.equal((await analyze(pa.id, user)).status, 200);
  assert.match(calls[0].contents[0].parts.map((p) => p.text || '').join('\n'), /업종 점검 관점\(아스콘\)/);

  // 42 여러 장 중 일부 실패 → 실패 사진만 결과 없이 '분석 실패'(기록 남김) → 재시도 성공, 실패 기록 보존
  const p3 = []; for (let i = 0; i < 3; i++) p3.push(await ready(insA.id, makeJpeg(700, 500, { seed: 20 + i }), user, `일괄 ${i + 1}`));
  failNext = 20; // 첫 사진: 상대 서버 혼잡(대체 모델 재시도까지 모두 실패)
  const r1 = await analyze(p3[0].id, user); failNext = 0;
  assert.notEqual(r1.status, 200, '첫 사진은 실패해야 함(시험 조건)');
  const st = [r1.status, (await analyze(p3[1].id, user)).status, (await analyze(p3[2].id, user)).status];
  let d = (await call('GET', `/api/inspect/${insA.id}`, null, user)).body;
  t.diagnostic(`일부 실패 단계 응답: ${st.join(',')}`);
  const failed = d.photos.filter((x) => x.state === '분석 실패');
  {
    assert.equal(failed.length, 1); assert.equal(failed[0].analysis, null, '실패 사진에 임의 결과 없음'); assert.equal(failed[0].hazards.length, 0);
    const re = await analyze(failed[0].id, user); assert.equal(re.status, 200, '재시도 성공');
    d = (await call('GET', `/api/inspect/${insA.id}`, null, user)).body;
  }
  assert.equal(d.photos.filter((x) => x.state === '분석 완료').length, 4, JSON.stringify(d.photos.map((x) => x.state)));
  const q = (await call('GET', '/api/inspect/quality', null, user)).body;
  assert.ok(q.stats.failedEver >= 1 && q.failures.length >= 1, '재시도 후에도 실패 기록 보존');

  // 70 같은 사진 동시 2회 요청 → 1회만 처리(다른 요청 409), 사용량 1건만 차감. 다시 요청하면 저장 결과(차감 없음)
  const pd = await ready(insA.id, makeJpeg(640, 480, { seed: 40 }), user, '중복 요청');
  const used0 = (await call('GET', '/api/inspect/meta', null, user)).body.ai.mine.used;
  slow = true; calls.length = 0;
  const [x1, x2] = await Promise.all([analyze(pd.id, user), new Promise((r) => setTimeout(r, 150)).then(() => analyze(pd.id, user))]);
  slow = false;
  assert.deepEqual([x1.status, x2.status].sort(), [200, 409], `${x1.status} ${x2.status}`);
  assert.equal(calls.length, 1, 'AI 호출 1회');
  const used1 = (await call('GET', '/api/inspect/meta', null, user)).body.ai.mine.used;
  assert.equal(used1 - used0, 1, `사용량 ${used0} → ${used1}`);
  const again = await analyze(pd.id, user); assert.equal(again.body.cached, true);
  assert.equal((await call('GET', '/api/inspect/meta', null, user)).body.ai.mine.used, used1, '저장 결과 재사용은 차감 없음');

  // 65·66 썸네일·표시본(AI 결과 그림)도 같은 권한: 비공개 점검은 다른 담당자·관리자에게 404, 작성자는 200
  assert.equal((await call('POST', '/api/users', { email: 'p7s2@example.com', name: '[시험7] 담당자2', password: 'p7pass123', role: 'user' }, admin)).status, 200);
  const user2 = await signIn('p7s2@example.com', 'p7pass123');
  for (const q of ['kind=thumb', 'kind=annotated', 'kind=annotated&format=jpg']) {
    const get = async (tok) => (await fetch(`${BASE}/api/inspect/photos/${pa.id}/image?${q}`, { headers: { Authorization: `Bearer ${tok}` } })).status;
    assert.equal(await get(user), 200, q); assert.equal(await get(user2), 404, q); assert.equal(await get(admin), 404, q);
  }

  // 45 근거자료 부족: 등록된 법령·사고 자료가 없으면 후보 0건, 안내만(조문·사고사례를 만들지 않음)
  const ev = await call('GET', `/api/inspect/${insA.id}/evidence`, null, user);
  assert.equal(ev.status, 200); assert.ok(ev.body.notice.length > 0);
  assert.ok(ev.body.hazards.length > 0 && ev.body.hazards.every((h) => h.candidates.length === 0 && h.pinned.length === 0), JSON.stringify(ev.body.hazards.map((h) => h.candidates.length)));

  // 54 개선조치 기한 → 업무(task) dueAt(캘린더·업무 화면이 읽는 값)
  const hz = (await call('GET', `/api/inspect/${insA.id}`, null, user)).body.photos.find((x) => x.id === pa.id).hazards[0];
  const act = await call('POST', `/api/inspect/${insA.id}/actions`, { items: [{ photoId: pa.id, hid: hz.hid, dueAt: '2027-01-15' }] }, user);
  assert.equal(act.status, 200, JSON.stringify(act.body));
  const boot = (await call('GET', '/api/bootstrap', null, user)).body; // 업무·캘린더 화면이 받는 자료
  const tk = (boot.records || []).find((r) => r.type === 'task' && r.data?.inspectId === insA.id);
  assert.ok(tk, '개선조치가 업무로 등록됨'); assert.equal(tk.data.dueAt, '2027-01-15', '업무 기한 = 개선 기한(캘린더 표시 근거)');
});
