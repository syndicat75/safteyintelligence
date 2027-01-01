// 9단계 3차 통합 시험: 서버 인스턴스 두 개(운영 Vercel처럼 여러 함수 인스턴스)가 같은 자료를 쓸 때
// 1차 '자기 저장분 다시 읽지 않기'와 2차 '재접속 보관본 + 바뀐 것만'이 자료를 놓치지 않는지 확인한다.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험9] 가상 자료. 포트 3409·3410.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PA = 3409, PB = 3410;

test('9단계 3차: 인스턴스 두 개 교차 쓰기·보관본·영구 삭제·역할 변경', { skip, timeout: 600000 }, async (t) => {
  const { mergeBoot, stripNotes } = await import('../client/src/bootCache.js');
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const start = (port) => {
    const env = { ...process.env, PORT: String(port), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
      VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', GEMINI_MODEL: '', OPENAI_API_KEY: '' };
    const p = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
    t.after(async () => { p.kill(); await new Promise((r) => p.once('exit', r)); });
    return p;
  };
  start(PA); start(PB);
  for (const port of [PA, PB]) for (let i = 0; i < 300; i++) { try { await fetch(`http://127.0.0.1:${port}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  const mk = (port) => async (method, url, body, tok) => {
    const r = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* 빈 응답 */ }
    return { status: r.status, body: j };
  };
  const A = mk(PA), B = mk(PB);
  assert.equal((await A('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const adm = await signIn('admin@example.com', 'admin1234');
  const site = (await A('POST', '/api/records', { type: 'site', force: true, data: { name: '[시험9] 가상 아스콘 사업장', industry: '아스콘' } }, adm)).body.record.id;
  // 서버는 조회(GET) 때 다른 인스턴스 변경을 2초 간격으로 확인한다(server/store.js sync maxAgeMs). 그 뒤에 비교한다.
  const settle = () => new Promise((r) => setTimeout(r, 2100));
  const ids = (recs) => recs.map((r) => r.id).sort((a, b) => a - b);
  const same = async (label) => { // 두 인스턴스의 전체 자료가 같아야 한다
    await settle();
    const [a, b] = [(await A('GET', '/api/bootstrap', null, adm)).body, (await B('GET', '/api/bootstrap', null, adm)).body];
    assert.deepEqual(ids(a.records), ids(b.records), `${label}: 두 인스턴스 자료 번호 같음`);
    const bm = new Map(b.records.map((r) => [r.id, r]));
    for (const r of a.records) assert.deepEqual(r.data, bm.get(r.id).data, `${label}: 자료 ${r.id} 내용 같음`);
    return a;
  };
  const inbox = (call, i) => call('POST', '/api/records', { type: 'inbox', force: true, data: { title: `[시험9] 가상 수집 ${i}`, url: `https://example.org/p9t/${i}`, status: '검토 대기' } }, adm);

  // 시나리오 1: 교차 쓰기 — A·B·A 순서로 쓰면 A의 두 번째 저장은 번호가 건너뛰어 캐시 번호를 올리지 않고, 다음 요청에서 B 변경을 읽는다
  const base = (await A('GET', '/api/bootstrap', null, adm)).body.stamp;
  const a1 = (await A('POST', '/api/records', { type: 'task', force: true, data: { title: '[시험9] A 업무 1', site, status: '진행 중' } }, adm)).body.record.id;
  const b1 = (await B('POST', '/api/records', { type: 'task', force: true, data: { title: '[시험9] B 업무 1', site, status: '진행 중' } }, adm)).body.record.id;
  const a2 = (await A('POST', '/api/records', { type: 'task', force: true, data: { title: '[시험9] A 업무 2', site, status: '진행 중' } }, adm)).body.record.id;
  // 2초 안: B가 막 확인한 직후라 A의 마지막 변경이 아직 안 보일 수 있다 — 그래도 받은 번호(stamp) 뒤에 오므로 다음 동기화에서 받는다
  const early = (await B('GET', `/api/records/sync?since=${base.rev}&epoch=${encodeURIComponent(base.epoch)}`, null, adm)).body;
  const got = new Set(early.records.map((x) => x.id));
  const later = (await (async () => { await settle(); return B('GET', `/api/records/sync?since=${early.stamp.rev}&epoch=${encodeURIComponent(base.epoch)}`, null, adm); })()).body;
  for (const x of later.records) got.add(x.id);
  assert.ok([a1, b1, a2].every((x) => got.has(x)), '2초 안에 못 본 변경도 다음 동기화에서 받음(놓침 없음)');
  await settle();
  for (const [call, n] of [[A, 'A'], [B, 'B']]) {
    const s = (await call('GET', `/api/records/sync?since=${base.rev}&epoch=${encodeURIComponent(base.epoch)}`, null, adm)).body;
    assert.deepEqual(ids(s.records.filter((x) => x.type === 'task')), [a1, b1, a2].sort((x, y) => x - y), `${n} 동기화에 세 업무 모두`);
  }
  await same('교차 쓰기 뒤');

  // 시나리오 2: 동시 쓰기 30건(A·B 섞어 6건씩 동시에) → 두 인스턴스 모두 30건을 같은 내용으로
  // 동시 6건씩 5번(A·B 섞어). 30건을 한꺼번에 보내면 에뮬레이터가 상태 문서 잠금 대기로 일부를 거절한다(9단계 이전부터 같음 — 시험 보고 참고)
  const many = [];
  for (let k = 0; k < 5; k++) many.push(...await Promise.all(Array.from({ length: 6 }, (_, i) => inbox((k * 6 + i) % 2 ? B : A, k * 6 + i))));
  assert.ok(many.every((r) => r.status === 200), `동시 쓰기 모두 성공: ${JSON.stringify(many.filter((r) => r.status !== 200).map((r) => [r.status, r.body.error]).slice(0, 3))}`);
  const full = await same('동시 쓰기 뒤');
  assert.equal(full.records.filter((r) => r.type === 'inbox').length, 30);
  await settle();
  const s2 = (await B('GET', `/api/records/sync?since=${base.rev}&epoch=${encodeURIComponent(base.epoch)}`, null, adm)).body;
  assert.equal(s2.records.filter((x) => x.type === 'inbox').length, 30, 'B 동기화에 A가 쓴 것까지 30건');

  // 시나리오 3: A에서 만든 보관본으로 B에 재접속 — B에서 고치고, A에서 지우고, 메모를 달아도 합친 결과 = 전체
  const inb = ids(full.records.filter((r) => r.type === 'inbox'));
  const cache = { epoch: full.stamp.epoch, rev: full.stamp.rev, records: full.records.filter((r) => r.type === 'inbox').map(stripNotes) };
  await B('PATCH', `/api/records/${inb[1]}`, { data: { status: '검토 완료' } }, adm);
  assert.equal((await A('DELETE', `/api/records/${inb[2]}`, null, adm)).status, 200);
  await A('PATCH', `/api/records/${inb[3]}`, { data: { trackNote: '[시험9] 후속 확인 메모' } }, adm);
  await inbox(B, 'new');
  await settle();
  for (const [call, n] of [[A, 'A'], [B, 'B']]) {
    const r = (await call('GET', `/api/bootstrap?cacheType=inbox&cacheSince=${cache.rev}&cacheEpoch=${encodeURIComponent(cache.epoch)}`, null, adm)).body;
    assert.ok(r.cached, `${n}: 보관본 사용`);
    assert.ok(r.records.filter((x) => x.type === 'inbox').length <= 4, `${n}: 수집함은 바뀐 것만(${r.records.filter((x) => x.type === 'inbox').length})`);
    const f = (await call('GET', '/api/bootstrap', null, adm)).body;
    const m = mergeBoot(cache, r.records);
    assert.deepEqual(ids([...m.values()]), ids(f.records), `${n}: 합친 결과 = 전체`);
    for (const x of f.records) assert.deepEqual(m.get(x.id).data, x.data, `${n}: 자료 ${x.id} 내용`);
  }

  // 시나리오 4: 휴지통 영구 삭제(epoch 바뀜) → 두 인스턴스 모두 보관본을 쓰지 않고 전체
  const before = (await A('GET', '/api/bootstrap', null, adm)).body.stamp;
  assert.equal((await A('DELETE', `/api/trash/${inb[2]}`, null, adm)).status, 200);
  await settle();
  for (const [call, n] of [[A, 'A'], [B, 'B']]) {
    const r = (await call('GET', `/api/bootstrap?cacheType=inbox&cacheSince=${before.rev}&cacheEpoch=${encodeURIComponent(before.epoch)}`, null, adm)).body;
    assert.equal(r.cached, null, `${n}: epoch가 바뀌면 전체`);
    assert.notEqual(r.stamp.epoch, before.epoch);
    assert.ok(!r.records.some((x) => x.id === inb[2]), `${n}: 영구 삭제 자료 없음`);
  }
  await same('영구 삭제 뒤');

  // 시나리오 5: 일반 담당자가 보관본을 쓰다가 사업장 계정으로 바뀌면 보관본을 쓰지 않고 볼 수 있는 자료만
  const u = await A('POST', '/api/users', { email: 'p9tuser@example.com', name: '[시험9] 담당자', password: 'p9tpass1234', role: 'user' }, adm);
  assert.equal(u.status, 200);
  const uid = u.body.users.find((x) => x.email === 'p9tuser@example.com'); const uTok = await signIn('p9tuser@example.com', 'p9tpass1234');
  await settle(); // A에서 만든 사용자를 B가 알 때까지
  const ub = await B('GET', '/api/bootstrap', null, uTok); assert.equal(ub.status, 200, JSON.stringify(ub.body));
  const st = ub.body.stamp;
  const uc = (await B('GET', `/api/bootstrap?cacheType=inbox&cacheSince=${st.rev}&cacheEpoch=${encodeURIComponent(st.epoch)}`, null, uTok)).body;
  assert.ok(uc.cached, '담당자는 보관본 사용');
  assert.equal((await A('PATCH', `/api/users/${uid.uid || uid.id}`, { role: 'site', siteIds: [site] }, adm)).status, 200);
  await settle();
  for (const [call, n] of [[A, 'A'], [B, 'B']]) {
    const r = (await call('GET', `/api/bootstrap?cacheType=inbox&cacheSince=${st.rev}&cacheEpoch=${encodeURIComponent(st.epoch)}`, null, uTok)).body;
    assert.equal(r.cached, null, `${n}: 사업장 계정으로 바뀐 직후 보관본 안 씀`);
    assert.equal(r.user.role, 'site');
    assert.ok(!r.records.some((x) => x.type === 'inbox'), `${n}: 사업장 계정에 수집함 자료 없음`);
  }
});
