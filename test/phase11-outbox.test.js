// 11단계 1차: 사진 보내기 대기열 — 서버의 '이미 등록됨' 신호(409 duplicate)와 대기열 분류 규칙.
// 에뮬레이터 demo-safety 전용(실행 시 에뮬레이터 자료를 지운다. 운영 금지). 시험 이미지는 생성한 가상 이미지다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { retryable } from '../client/src/outbox.js';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const PORT = 3416, BASE = `http://127.0.0.1:${PORT}`;
const makeJpeg = (w, h, seed) => { const data = Buffer.alloc(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const v = 90 + ((x * 5 + y * 3 + seed * 17) % 120); data[o] = v; data[o + 1] = (v + seed * 31) % 255; data[o + 2] = 120; data[o + 3] = 255; } return jpeg.encode({ data, width: w, height: h }, 88).data; };

test('11단계 1차: 대기열 분류 — 다시 시도할 오류', () => {
  for (const s of [0, 401, 408, 429, 500, 502, 503, 504]) assert.equal(retryable(s), true, String(s));
  for (const s of [400, 403, 404, 409, 413, 415]) assert.equal(retryable(s), false, String(s));
});

test('11단계 1차: 같은 사진 다시 보내기 → 409 duplicate(점검·개선 후 사진), 그 밖의 거절은 duplicate 없음', { skip, timeout: 180000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  const call = async (method, url, body, tok) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const send = async (url, buf, tok, extra = {}) => { const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'work.jpg'); for (const [k, v] of Object.entries(extra)) fd.append(k, v); const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  const admin = await signIn('admin@example.com', 'admin1234');
  await call('POST', '/api/users', { email: 'u11@example.com', name: '[시험11] 담당', password: 'user1234', role: 'user', siteIds: [] }, admin);
  const user = await signIn('u11@example.com', 'user1234');
  const ins = (await call('POST', '/api/inspect', { title: '[시험11] 대기열 서버 시험', type: '일상점검', scope: 'staff' }, user)).body.inspection;
  const A = makeJpeg(640, 480, 1); const B = makeJpeg(640, 480, 2);

  // 점검 사진
  const a1 = await send(`/api/inspect/${ins.id}/photos`, A, user, { name: 'A' }); assert.equal(a1.status, 200);
  const a2 = await send(`/api/inspect/${ins.id}/photos`, A, user, { name: 'A 다시' });
  assert.equal(a2.status, 409); assert.equal(a2.body.duplicate, true); assert.equal(a2.body.duplicateOf, a1.body.photo.id);
  assert.equal((await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos.length, 1, '중복 등록 없음');
  // 지운 사진과 같은 사진은 다시 등록 가능(대기열이 지운 뒤 보내도 막히지 않음)
  assert.equal((await call('DELETE', `/api/inspect/photos/${a1.body.photo.id}`, null, user)).status, 200);
  assert.equal((await send(`/api/inspect/${ins.id}/photos`, A, user, { name: 'A 재등록' })).status, 200);
  // 다른 사람 점검·삭제된 점검은 duplicate 없이 거절(대기열은 '확인 필요'로 남김)
  const other = (await call('POST', '/api/inspect', { title: '[시험11] 관리자 점검', type: '일상점검', scope: 'staff' }, admin)).body.inspection;
  const o = await send(`/api/inspect/${other.id}/photos`, B, user); assert.ok([403, 404].includes(o.status), String(o.status)); assert.notEqual(o.body.duplicate, true);
  const gone = (await call('POST', '/api/inspect', { title: '[시험11] 지울 점검', type: '일상점검', scope: 'staff' }, user)).body.inspection;
  await call('DELETE', `/api/inspect/${gone.id}`, null, user);
  const g = await send(`/api/inspect/${gone.id}/photos`, B, user); assert.equal(g.status, 404); assert.notEqual(g.body.duplicate, true);
  assert.equal(retryable(g.status), false);

  // 개선 후 사진
  const p = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos[0];
  await call('POST', `/api/inspect/photos/${p.id}/privacy-ok`, null, user);
  const hz = (await call('PUT', `/api/inspect/photos/${p.id}/hazards`, { hazards: [{ name: '방호덮개 없음', priority: 'high', shape: 'rect', box: { x: 100, y: 100, w: 200, h: 200 }, source: 'user' }] }, user)).body;
  const imp = (await call('POST', '/api/improve', { photoId: p.id, hid: (hz.photo || hz).hazards[0].hid }, user)).body.item;
  const b1 = await send(`/api/improve/${imp.id}/after`, B, user, { name: '개선 후', stage: '개선 후' }); assert.equal(b1.status, 200, JSON.stringify(b1.body));
  const b2 = await send(`/api/improve/${imp.id}/after`, B, user, { name: '개선 후 다시', stage: '개선 후' });
  assert.equal(b2.status, 409); assert.equal(b2.body.duplicate, true);
  const d = (await call('GET', `/api/improve/${imp.id}`, null, user)).body; assert.equal(((d.item || d).after || []).filter((x) => !x.deletedAt).length, 1);
  // 열람 전용은 403(duplicate 없음)
  await call('POST', '/api/users', { email: 'v11@example.com', name: '[시험11] 열람', password: 'view1234', role: 'viewer', siteIds: [] }, admin);
  const viewer = await signIn('v11@example.com', 'view1234');
  const v = await send(`/api/inspect/${ins.id}/photos`, B, viewer); assert.equal(v.status, 403); assert.notEqual(v.body.duplicate, true);
});
