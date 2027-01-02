// 11단계 2차: 음성 메모(점검 사진·모바일 점검표 항목) 서버 시험 — 형식·크기·개수·중복·권한·삭제(파일까지)·동시 저장, 설비 QR 조회 권한,
// 사업장 계정 자기 점검·사진 삭제 허용(10단계 2차에서 빠졌던 허용 목록 되살림).
// 에뮬레이터 demo-safety 전용(실행 시 에뮬레이터 자료를 지운다. 운영 금지). 녹음·사진은 시험용으로 만든 가상 자료다(실제 목소리 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { sniffAudio } from '../server/voice.js';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3418, BASE = `http://127.0.0.1:${PORT}`;
const makeJpeg = (w, h, seed) => { const data = Buffer.alloc(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const v = 90 + ((x * 5 + y * 3 + seed * 17) % 120); data[o] = v; data[o + 1] = (v + seed * 31) % 255; data[o + 2] = 120; data[o + 3] = 255; } return jpeg.encode({ data, width: w, height: h }, 88).data; };
// 가상 녹음: 형식별 파일 머리 + 시드별 내용(서로 다른 해시)
const fakeAudio = (seed, kind = 'webm', size = 600) => {
  const body = Buffer.alloc(size); for (let i = 0; i < size; i++) body[i] = (i * 7 + seed * 13) % 251;
  const head = { webm: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), ogg: Buffer.from('OggS'), m4a: Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypM4A ')]), wav: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]) }[kind];
  return Buffer.concat([head, body]);
};

test('11단계 2차: 녹음 형식 판별(파일 머리)', () => {
  assert.deepEqual(sniffAudio(fakeAudio(1, 'webm')), { type: 'audio/webm', ext: 'webm' });
  assert.equal(sniffAudio(fakeAudio(1, 'ogg')).type, 'audio/ogg');
  assert.equal(sniffAudio(fakeAudio(1, 'm4a')).type, 'audio/mp4');
  assert.equal(sniffAudio(fakeAudio(1, 'wav')).type, 'audio/wav');
  assert.equal(sniffAudio(Buffer.alloc(600, 1)), null, '모르는 형식');
  assert.equal(sniffAudio(makeJpeg(64, 64, 1)), null, '사진은 녹음 아님');
  assert.equal(sniffAudio(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])), null, '너무 짧음');
});

test('11단계 2차: 음성 메모·설비 QR·사업장 계정 삭제 권한', { skip, timeout: 240000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  const call = async (method, url, body, tok) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${tok}` } }); return { status: r.status, type: r.headers.get('content-type') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
  const post = async (url, field, buf, tok, extra = {}, type = 'application/octet-stream', fname = 'memo.webm') => { const fd = new FormData(); fd.append(field, new Blob([buf], { type }), fname); for (const [k, v] of Object.entries(extra)) fd.append(k, v); const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const fsDoc = async (path) => (await (await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })).json()).fields;
  const stObj = async (path) => (await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(path)}?alt=media`, { headers: { Authorization: 'Bearer owner' } })).status;

  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  const admin = await signIn('admin@example.com', 'admin1234');
  const site1 = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 레미콘 사업장', industry: '레미콘' } }, admin)).body.record.id;
  const site2 = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 석산 사업장', industry: '석산' } }, admin)).body.record.id;
  for (const [email, role, siteIds] of [['v11user@example.com', 'user', []], ['v11user2@example.com', 'user', []], ['v11view@example.com', 'viewer', []], ['v11site@example.com', 'site', [site1]], ['v11site2@example.com', 'site', [site2]]]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험11] ${role}`, password: 'v11pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, user2, viewer, siteU, siteU2] = await Promise.all(['v11user', 'v11user2', 'v11view', 'v11site', 'v11site2'].map((n) => signIn(`${n}@example.com`, 'v11pass123')));

  // ── 점검 사진 음성 메모 ──
  const ins = (await call('POST', '/api/inspect', { title: '[시험11] 음성 메모 점검', type: '일상점검', scope: 'staff' }, user)).body.inspection;
  const ph = (await post(`/api/inspect/${ins.id}/photos`, 'work', makeJpeg(640, 480, 1), user, { name: '사진1' }, 'image/jpeg', 'w.jpg')).body.photo;
  const V = (pid) => `/api/inspect/photos/${pid}/voice`;
  let r = await post(V(ph.id), 'audio', fakeAudio(1), user, { sec: '12.4' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const v1 = r.body.voice; assert.equal(v1.type, 'audio/webm'); assert.equal(v1.sec, 12); assert.equal(v1.by, '[시험11] user');
  assert.ok(!('path' in v1) && !('hash' in v1), '경로·해시는 내보내지 않음');
  assert.equal(r.body.photo.voices.length, 1); assert.ok(!JSON.stringify(r.body.photo.voices).includes('voice11/'));
  let g = await raw(`${V(ph.id)}/${v1.id}`, user); assert.equal(g.status, 200); assert.equal(g.type, 'audio/webm'); assert.ok(g.buf.equals(fakeAudio(1)), '저장한 녹음 그대로');
  // 보낸 형식 이름은 믿지 않는다(머리로 판정)
  r = await post(V(ph.id), 'audio', fakeAudio(2, 'ogg'), user, { sec: '999' }, 'audio/webm'); assert.equal(r.status, 200); assert.equal(r.body.voice.type, 'audio/ogg'); assert.equal(r.body.voice.sec, 120, '길이는 0~120초로 맞춤');
  r = await post(V(ph.id), 'audio', fakeAudio(3, 'm4a'), user, { sec: 'abc' }); assert.equal(r.status, 200); assert.equal(r.body.voice.sec, null);
  // 거절: 같은 녹음(409 duplicate), 모르는 형식 415, 사진 파일 415, 빈 요청 400, 3MB 초과 413
  r = await post(V(ph.id), 'audio', fakeAudio(1), user); assert.equal(r.status, 409); assert.equal(r.body.duplicate, true); assert.equal(r.body.duplicateOf, v1.id);
  assert.equal((await post(V(ph.id), 'audio', Buffer.alloc(800, 3), user)).status, 415);
  assert.equal((await post(V(ph.id), 'audio', makeJpeg(64, 64, 2), user)).status, 415);
  assert.equal((await call('POST', V(ph.id), {}, user)).status, 400);
  assert.equal((await post(V(ph.id), 'audio', fakeAudio(4, 'webm', 3 * 1024 * 1024 + 10), user)).status, 413);
  // 권한: 다른 담당자·열람자는 듣기만, 다른 사업장 계정은 못 봄
  assert.equal((await post(V(ph.id), 'audio', fakeAudio(5), user2)).status, 403);
  assert.equal((await post(V(ph.id), 'audio', fakeAudio(5), viewer)).status, 403);
  assert.equal((await raw(`${V(ph.id)}/${v1.id}`, user2)).status, 200);
  assert.equal((await raw(`${V(ph.id)}/${v1.id}`, viewer)).status, 200);
  assert.equal((await raw(`${V(ph.id)}/${v1.id}`, siteU)).status, 404, '본사 공유 점검은 사업장 계정이 못 봄');
  assert.equal((await call('DELETE', `${V(ph.id)}/${v1.id}`, null, user2)).status, 403);
  // 개수 5개까지(지금 3개) → 동시에 4개 보내면 2개만 저장(덮어쓰기 없음)
  const many = await Promise.all([6, 7, 8, 9].map((s) => post(V(ph.id), 'audio', fakeAudio(s), user)));
  assert.equal(many.filter((x) => x.status === 200).length, 2, JSON.stringify(many.map((x) => x.status)));
  assert.ok(many.filter((x) => x.status !== 200).every((x) => x.status === 409 && !x.body.duplicate));
  let list = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos[0].voices; assert.equal(list.length, 5);
  // 지우기 → 파일까지 지움, 기록 남김, 같은 녹음 다시 저장 가능
  const f0 = await fsDoc(`inspect_photos/${ph.id}`); const path1 = f0.voices.arrayValue.values.map((x) => x.mapValue.fields).find((x) => x.id.stringValue === v1.id).path.stringValue;
  assert.equal(await stObj(path1), 200);
  r = await call('DELETE', `${V(ph.id)}/${v1.id}`, null, user); assert.equal(r.status, 200); assert.equal(r.body.photo.voices.length, 4);
  assert.equal(await stObj(path1), 404, '녹음 파일 삭제');
  assert.equal((await raw(`${V(ph.id)}/${v1.id}`, user)).status, 404);
  assert.equal((await call('DELETE', `${V(ph.id)}/${v1.id}`, null, user)).status, 404, '두 번 지우기');
  const f1 = await fsDoc(`inspect_photos/${ph.id}`); const gone = f1.voices.arrayValue.values.map((x) => x.mapValue.fields).find((x) => x.id.stringValue === v1.id);
  assert.ok(gone.deletedAt && !gone.path && !gone.hash, '지운 메모는 표시만(경로·해시 없음)');
  assert.ok(f1.history.arrayValue.values.some((x) => x.mapValue.fields.act.stringValue === '음성 메모 삭제'));
  assert.equal((await post(V(ph.id), 'audio', fakeAudio(1), user)).status, 200, '지운 녹음과 같은 파일은 다시 저장 가능');
  assert.equal((await post(V(ph.id), 'audio', fakeAudio(10), user)).status, 409, '다시 5개');
  // 사진을 지우면 듣기·녹음 불가
  const ph2 = (await post(`/api/inspect/${ins.id}/photos`, 'work', makeJpeg(640, 480, 2), user, { name: '사진2' }, 'image/jpeg', 'w.jpg')).body.photo;
  const v2 = (await post(V(ph2.id), 'audio', fakeAudio(11), user)).body.voice;
  assert.equal((await call('DELETE', `/api/inspect/photos/${ph2.id}`, null, user)).status, 200);
  assert.equal((await raw(`${V(ph2.id)}/${v2.id}`, user)).status, 404);
  assert.equal((await post(V(ph2.id), 'audio', fakeAudio(12), user)).status, 404);

  // ── 사업장 계정: 자기 사업장 공유 점검 — 녹음·듣기·지우기, 사진·점검 삭제(허용 목록 되살림) ──
  const sIns = (await call('POST', '/api/inspect', { title: '[시험11] 사업장 점검', type: '일상점검', scope: 'site', site: site1 }, siteU)).body.inspection; assert.ok(sIns?.id);
  const sPh = (await post(`/api/inspect/${sIns.id}/photos`, 'work', makeJpeg(640, 480, 3), siteU, { name: '사업장 사진' }, 'image/jpeg', 'w.jpg')).body.photo; assert.ok(sPh?.id);
  r = await post(V(sPh.id), 'audio', fakeAudio(20), siteU); assert.equal(r.status, 200, JSON.stringify(r.body)); const sv = r.body.voice;
  assert.equal((await raw(`${V(sPh.id)}/${sv.id}`, siteU)).status, 200);
  assert.equal((await raw(`${V(sPh.id)}/${sv.id}`, siteU2)).status, 404, '다른 사업장');
  assert.equal((await raw(`${V(sPh.id)}/${sv.id}`, user)).status, 200, '본사는 사업장 공유 점검을 봄');
  assert.equal((await post(V(sPh.id), 'audio', fakeAudio(21), user)).status, 403, '작성자만 녹음');
  assert.equal((await call('DELETE', `${V(sPh.id)}/${sv.id}`, null, siteU)).status, 200);
  assert.equal((await call('DELETE', `/api/inspect/photos/${sPh.id}`, null, siteU)).status, 200, '사업장 계정 자기 사진 삭제');
  assert.equal((await call('DELETE', `/api/inspect/${sIns.id}`, null, siteU2)).status, 404, '다른 사업장 계정은 볼 수 없음');
  assert.equal((await call('DELETE', `/api/inspect/${sIns.id}`, null, siteU)).status, 200, '사업장 계정 자기 점검 삭제');

  // ── 모바일 점검표 항목 음성 메모 ──
  r = await call('POST', '/api/ims/cl/generate', { ctype: '정기 안전점검', site: site1, userItems: ['[시험11] 항목 A'] }, user); assert.equal(r.status, 200, JSON.stringify(r.body)); const tpl = r.body.item;
  r = await call('POST', `/api/ims/cl/${tpl.id}/copy`, { kind: 'run' }, siteU); assert.equal(r.status, 200, JSON.stringify(r.body)); let run = r.body.item;
  const iid = run.items[0].id; const CV = `/api/ims/cl/${run.id}/items/${iid}/voice`;
  r = await post(CV, 'audio', fakeAudio(30), siteU, { sec: '5' }); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.item.voices[iid].length, 1); const cv1 = r.body.item.voices[iid][0]; assert.ok(!('path' in cv1) && !('hash' in cv1));
  assert.equal(r.body.item.version, run.version, '음성 메모는 점검 입력 버전과 무관(저장 충돌 없음)');
  g = await raw(`/api/ims/cl/${run.id}/voices/${cv1.id}`, user); assert.equal(g.status, 200); assert.ok(g.buf.equals(fakeAudio(30)));
  assert.equal((await raw(`/api/ims/cl/${run.id}/voices/${cv1.id}`, siteU2)).status, 404);
  assert.equal((await post(CV, 'audio', fakeAudio(30), siteU)).status, 409);
  assert.equal((await post(`/api/ims/cl/${run.id}/items/ffffffffff/voice`, 'audio', fakeAudio(31), siteU)).status, 404, '없는 항목');
  assert.equal((await post(CV, 'audio', fakeAudio(31), viewer)).status, 403);
  const cmany = await Promise.all([32, 33, 34].map((s) => post(CV, 'audio', fakeAudio(s), siteU)));
  assert.equal(cmany.filter((x) => x.status === 200).length, 2, '항목당 3개');
  run = (await call('GET', `/api/ims/cl/${run.id}`, null, user)).body.item; assert.equal(run.voices[iid].length, 3);
  // 점검 입력 저장이 음성 메모를 지우지 않음
  r = await call('PUT', `/api/ims/cl/${run.id}`, { version: run.version, items: run.items.map((x, i) => (i === 0 ? { ...x, result: '적정' } : x)) }, siteU); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.item.voices[iid].length, 3);
  assert.equal((await call('DELETE', `${CV}/${cv1.id}`, null, siteU)).status, 200);
  // 제출 후 잠금(듣기는 됨)
  r = await call('POST', `/api/ims/cl/${run.id}/submit`, { version: r.body.item.version, confirmUnchecked: true }, siteU); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await post(CV, 'audio', fakeAudio(40), siteU)).status, 409);
  const left = r.body.item.voices[iid][0];
  assert.equal((await call('DELETE', `${CV}/${left.id}`, null, siteU)).status, 409);
  assert.equal((await raw(`/api/ims/cl/${run.id}/voices/${left.id}`, siteU)).status, 200);

  // ── 설비 QR 조회: 볼 수 있는 사업장만, 잘못된 토큰 404 ──
  const eq = (await call('POST', '/api/ims/equip', { name: '[시험11] 믹서', site: site1 }, user)).body.item; assert.ok(eq?.id);
  const tok = (await fsDoc(`imp_equip/${eq.id}`))?.qrToken?.stringValue || (await (async () => { const svg = await raw(`/api/ims/equip/${eq.id}/qr`, user); return /\/q\/([0-9a-f]{32})/.exec(svg.buf.toString())?.[1]; })());
  assert.match(tok, /^[0-9a-f]{32}$/);
  r = await call('GET', `/api/ims/qr/${tok}`, null, siteU); assert.equal(r.status, 200); assert.deepEqual(Object.keys(r.body).sort(), ['id', 'name', 'no'], '설비 번호·이름만');
  assert.equal((await call('GET', `/api/ims/qr/${tok}`, null, siteU2)).status, 404, '다른 사업장');
  assert.equal((await call('GET', `/api/ims/qr/${'0'.repeat(32)}`, null, user)).status, 404);
  assert.equal((await call('GET', '/api/ims/qr/zz', null, user)).status, 404);
});
