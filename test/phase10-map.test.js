// 10단계 1차: 위험지도 편의 — 핀 옮김·메모 수정·구역 옮김/크기/이름·되돌리기 기록, 동시 핀 등록·옮김에서 자료를 잃지 않음(트랜잭션), 권한.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험10] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3411, BASE = `http://127.0.0.1:${PORT}`;

test('10단계 1차: 위험지도 핀·구역 옮기기와 동시 변경', { skip, timeout: 300000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', GEMINI_MODEL: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* 빈 응답 */ }
    return { status: r.status, body: j };
  };
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const site = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[시험10] 가상 레미콘 사업장', industry: '레미콘' } }, admin)).body.record.id;
  const site2 = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[시험10] 다른 사업장', industry: '아스콘' } }, admin)).body.record.id;
  for (const [email, role, siteIds] of [['v10@example.com', 'viewer', []], ['s10@example.com', 'site', [site]], ['o10@example.com', 'site', [site2]], ['e10@example.com', 'user', []]]) assert.equal((await call('POST', '/api/users', { email, name: `[시험10] ${role}`, password: 'test1234', role, siteIds }, admin)).status, 200, email);
  const viewer = await signIn('v10@example.com', 'test1234'), siteU = await signIn('s10@example.com', 'test1234'), other = await signIn('o10@example.com', 'test1234'), editor = await signIn('e10@example.com', 'test1234');

  const m = (await call('POST', '/api/ims/maps', { name: '[시험10] 플랜트 배치', site, scope: 'site', zones: [{ name: '1구역', x: 0, y: 0, w: 500, h: 500 }, { name: '2구역', x: 500, y: 0, w: 500, h: 500 }] }, admin)).body.item;
  assert.equal(m.zones.length, 2); const mapUrl = `/api/ims/maps/${m.id}`;

  // 1) 동시 핀 등록 20건(관리자·본사 담당자 섞어): 모두 남는다(이전 코드는 마지막 저장이 앞 저장을 덮어쓸 수 있었다)
  const adds = await Promise.all(Array.from({ length: 20 }, (_, i) => call('POST', `${mapUrl}/pins`, { x: 20 + i * 40, y: 100, note: `[시험10] 핀 ${i}` }, i % 2 ? editor : admin)));
  assert.deepEqual(adds.filter((r) => r.status !== 200).map((r) => `${r.status} ${r.body.error}`), [], '동시 등록 모두 성공');
  let cur = (await call('GET', mapUrl, null, admin)).body.item;
  assert.equal(cur.pins.length, 20, '동시 등록 20건 모두 남음');
  assert.equal(new Set(cur.pins.map((p) => p.note)).size, 20);

  // 2) 핀 옮김: 구역이 다시 계산되고 기록이 남음, 범위 밖 값은 0~1000으로
  const p0 = cur.pins.find((p) => p.note === '[시험10] 핀 0');
  assert.equal(p0.zoneId, cur.zones[0].id);
  let r = await call('PATCH', `${mapUrl}/pins/${p0.id}`, { x: 800, y: 200 }, admin); assert.equal(r.status, 200);
  let q = r.body.item.pins.find((p) => p.id === p0.id); assert.deepEqual([q.x, q.y, q.zoneId], [800, 200, cur.zones[1].id], '옮긴 뒤 구역 다시 계산');
  assert.match(r.body.item.history[0].act, /핀 옮김/);
  r = await call('PATCH', `${mapUrl}/pins/${p0.id}`, { x: 5000, y: -30 }, admin); q = r.body.item.pins.find((p) => p.id === p0.id); assert.deepEqual([q.x, q.y], [1000, 0], '범위 밖 값은 가장자리로');
  r = await call('PATCH', `${mapUrl}/pins/${p0.id}`, { x: 'abc', y: null }, admin); q = r.body.item.pins.find((p) => p.id === p0.id); assert.deepEqual([q.x, q.y], [1000, 0], '잘못된 값은 그대로 둠');
  const hLen = r.body.item.history.length;
  r = await call('PATCH', `${mapUrl}/pins/${p0.id}`, { x: 1000, y: 0 }, admin); assert.equal(r.body.item.history.length, hLen, '위치가 같으면 기록하지 않음');
  r = await call('PATCH', `${mapUrl}/pins/${p0.id}`, { note: '[시험10] 메모 고침' }, admin); assert.equal(r.body.item.pins.find((p) => p.id === p0.id).note, '[시험10] 메모 고침'); assert.match(r.body.item.history[0].act, /핀 메모 수정/);
  assert.equal((await call('PATCH', `${mapUrl}/pins/없는핀`, { x: 1 }, admin)).status, 404);

  // 3) 동시 옮김 10건 + 등록 5건: 옮긴 위치와 새 핀이 모두 남음
  cur = (await call('GET', mapUrl, null, admin)).body.item; const ten = cur.pins.slice(1, 11);
  const mix = await Promise.all([...ten.map((p, i) => call('PATCH', `${mapUrl}/pins/${p.id}`, { x: 100 + i * 10, y: 900 }, i % 2 ? editor : admin)), ...Array.from({ length: 5 }, (_, i) => call('POST', `${mapUrl}/pins`, { x: 300, y: 300 + i * 10, note: `[시험10] 추가 ${i}` }, admin))]);
  assert.deepEqual(mix.map((x) => x.status).filter((s) => s !== 200), []);
  cur = (await call('GET', mapUrl, null, admin)).body.item;
  assert.equal(cur.pins.length, 25, '등록 5건 추가');
  ten.forEach((p, i) => { const n = cur.pins.find((x) => x.id === p.id); assert.deepEqual([n.x, n.y], [100 + i * 10, 900], `옮김 ${i} 유지`); });

  // 4) 구역 옮김·크기·이름 + 기록 이름(허용 목록만), 핀의 구역 다시 계산, 되돌리기
  const before = cur.zones.map(({ id, name, x, y, w, h, equipId }) => ({ id, name, x, y, w, h, equipId }));
  r = await call('PATCH', mapUrl, { zones: before.map((z, i) => (i === 0 ? { ...z, y: 500, h: 500 } : z)), act: '구역 옮김' }, admin);
  assert.equal(r.status, 200); assert.equal(r.body.item.history[0].act, '구역 옮김');
  assert.equal(r.body.item.pins.find((p) => p.id === ten[0].id).zoneId, r.body.item.zones[0].id, '옮긴 구역 안의 핀은 그 구역');
  r = await call('PATCH', mapUrl, { zones: before, act: '<script>' }, admin); assert.equal(r.body.item.history[0].act, '지도 수정', '허용하지 않은 기록 이름은 기본값');
  r = await call('PATCH', mapUrl, { zones: before.map((z, i) => (i === 1 ? { ...z, name: '2구역(건조기)' } : z)), act: '구역 이름 변경' }, admin); assert.equal(r.body.item.zones[1].name, '2구역(건조기)');
  r = await call('PATCH', mapUrl, { zones: before, act: '되돌리기' }, admin); assert.equal(r.body.item.zones[1].name, '2구역'); assert.equal(r.body.item.history[0].act, '되돌리기');
  assert.equal(r.body.item.pins.length, 25, '구역 수정은 핀을 지우지 않음');
  // 구역 수정과 핀 등록 동시: 핀이 사라지지 않음
  const both = await Promise.all([call('PATCH', mapUrl, { zones: before, act: '구역 크기 변경' }, admin), call('POST', `${mapUrl}/pins`, { x: 50, y: 50, note: '[시험10] 동시' }, editor)]);
  assert.deepEqual(both.map((x) => x.status), [200, 200]);
  assert.equal((await call('GET', mapUrl, null, admin)).body.item.pins.length, 26, '구역 수정과 동시에 등록한 핀 유지');

  // 5) 권한: 열람자·사업장 계정(남의 공유 지도)은 못 고침, 다른 사업장 계정은 지도 자체가 안 보임, 본사 담당자는 공유 지도 고침
  const pid = cur.pins[0].id;
  assert.equal((await call('PATCH', `${mapUrl}/pins/${pid}`, { x: 1, y: 1 }, viewer)).status, 403);
  assert.equal((await call('PATCH', mapUrl, { zones: before }, viewer)).status, 403);
  assert.equal((await call('PATCH', `${mapUrl}/pins/${pid}`, { x: 1, y: 1 }, siteU)).status, 403, '사업장 계정은 남이 만든 공유 지도를 보기만(기존 규칙)');
  assert.equal((await call('GET', mapUrl, null, siteU)).status, 200);
  assert.equal((await call('PATCH', `${mapUrl}/pins/${pid}`, { x: 1, y: 1 }, other)).status, 404);
  assert.equal((await call('GET', mapUrl, null, other)).status, 404);
  assert.equal((await call('PATCH', `${mapUrl}/pins/${pid}`, { x: 2, y: 2 }, editor)).status, 200);
  // 비공개 지도: 작성자만
  const priv = (await call('POST', '/api/ims/maps', { name: '[시험10] 비공개', site, scope: 'private' }, siteU)).body.item;
  const pp = (await call('POST', `/api/ims/maps/${priv.id}/pins`, { x: 10, y: 10 }, siteU)).body.item.pins[0];
  assert.equal((await call('PATCH', `/api/ims/maps/${priv.id}/pins/${pp.id}`, { x: 20, y: 20 }, editor)).status, 404);
  assert.equal((await call('PATCH', `/api/ims/maps/${priv.id}/pins/${pp.id}`, { x: 20, y: 20 }, siteU)).status, 200);
  // 기록에 이름만(계정 주소 없음)
  const h = (await call('GET', mapUrl, null, siteU)).body.item.history;
  assert.ok(h.length > 0 && h.length <= 20); assert.ok(!JSON.stringify(h).includes('@example.com'), '기록에 계정 주소 없음');
  // 삭제된 지도는 핀 변경 불가
  assert.equal((await call('DELETE', `/api/ims/maps/${priv.id}`, null, siteU)).status, 200);
  assert.equal((await call('PATCH', `/api/ims/maps/${priv.id}/pins/${pp.id}`, { x: 30, y: 30 }, siteU)).status, 404);
});
