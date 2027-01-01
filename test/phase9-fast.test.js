// 9단계 1차: 첫 화면 속도 개선 — 한국 시간 날짜 계산(결과 동일), 반복 위험요인 후보 응답 줄이기(연결은 전체), 변경 없는 증분 동기화.
// 날짜 시험은 에뮬레이터 불필요. 나머지는 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험9] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { kstDateOf } from '../shared/schema.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3403, BASE = `http://127.0.0.1:${PORT}`;

test('9단계: 한국 시간 날짜 계산이 형식기와 같다(일광절약시간 시기·숫자·잘못된 값 포함)', () => {
  const F = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
  for (let i = 0; i < 30000; i++) { const v = new Date(Date.UTC(1950, 0, 1) + Math.floor(((i * 7919) % 30000) / 30000 * 3e12) + i).toISOString(); assert.equal(kstDateOf(v), F.format(new Date(v)), v); }
  for (const v of ['2026-12-31', '2026-12-31T23:30:00+09:00', '2027-01-01T14:59:59.999Z', '2027-01-01T15:00:00Z', '1987-07-01T15:30:00Z', '1988-08-01T14:30:00Z', 1767225600000]) assert.equal(kstDateOf(v), F.format(new Date(v)), String(v));
  assert.equal(kstDateOf(''), ''); assert.equal(kstDateOf(null), '');
  assert.throws(() => kstDateOf('날짜 아님'), RangeError, '잘못된 값은 이전과 같이 오류');
});

test('9단계 1차: 반복 위험요인 후보 응답 줄이기·변경 없는 동기화', { skip, timeout: 300000 }, async (t) => {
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
    return { status: r.status, body: j, bytes: text.length };
  };
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const site = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[시험9] 가상 레미콘 사업장', industry: '레미콘' } }, admin)).body.record.id;
  const uid = (await call('GET', '/api/users', null, admin)).body.users.find((u) => u.email === 'admin@example.com').id;

  // 같은 사업장·위치·위험유형 지적 30건(점검 30회) — 사진 파일 없이 기록만(에뮬레이터 직접 기록)
  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (!getApps().length) initializeApp({ projectId: 'demo-safety' });
  const db = getFirestore(); const w = db.batch(); const N = 30;
  for (let i = 0; i < N; i++) {
    const d = new Date(Date.now() - (i + 1) * 86400000).toISOString().slice(0, 10);
    w.set(db.collection('inspections').doc(`p9ins${String(i).padStart(2, '0')}`), { title: `[시험9] 가상 점검 ${i}`, date: d, site, scope: 'site', industry: '레미콘', area: '플랜트', equipment: '컨베이어', owner: uid, createdBy: uid, createdAt: new Date().toISOString() });
    w.set(db.collection('inspect_photos').doc(`p9ph${String(i).padStart(2, '0')}`), { inspectionId: `p9ins${String(i).padStart(2, '0')}`, name: `사진${i}`, createdAt: new Date().toISOString(), hazards: [{ hid: 'h1', name: '[시험9] 컨베이어 덮개 없음', category: '끼임 위험요인', priority: 'high' }] });
  }
  await w.commit();

  let r = await call('GET', '/api/ims/recur?period=12m', null, admin);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.candidates.length, 1, '후보 1개');
  const c = r.body.candidates[0];
  assert.equal(c.n, N, '전체 건수'); assert.equal(c.keys.length, N, '연결할 전체 번호'); assert.equal(new Set(c.keys).size, N);
  assert.equal(c.items.length, 24, '사진 목록은 앞 24건만'); assert.deepEqual(c.items.map((x) => x.key), c.keys.slice(0, 24), '같은 순서');
  assert.equal(r.body.totals.occurrences, N, '기간 내 발견 수는 전체');
  // 연결은 전체 번호로(화면이 keys를 보낸다) → 묶음에 30건 모두, 후보에서 빠짐
  const g = await call('POST', '/api/ims/recur', { members: c.keys, title: '[시험9] 컨베이어 덮개 반복' }, admin);
  assert.equal(g.status, 200, JSON.stringify(g.body));
  const det = await call('GET', `/api/ims/recur/${g.body.item.id}`, null, admin);
  assert.equal(det.body.item.members.length, N, '묶음 상세는 전체');
  r = await call('GET', '/api/ims/recur?period=12m', null, admin);
  assert.equal(r.body.candidates.length, 0); assert.equal(r.body.groups[0].count, N);

  // 변경 없는 증분 동기화: 자료를 다시 보내지 않는다(화면은 이전 값을 그대로 둔다 — client/src/store.jsx)
  const boot = await call('GET', '/api/bootstrap', null, admin);
  const s1 = await call('GET', `/api/records/sync?since=${boot.body.stamp.rev}&epoch=${encodeURIComponent(boot.body.stamp.epoch)}`, null, admin);
  assert.equal(s1.status, 200); assert.equal(s1.body.full, false); assert.equal(s1.body.records.length, 0, '바뀐 자료 없음');
  await call('POST', '/api/records', { type: 'task', force: true, data: { title: '[시험9] 새 업무', site, status: '진행 중' } }, admin);
  const s2 = await call('GET', `/api/records/sync?since=${boot.body.stamp.rev}&epoch=${encodeURIComponent(boot.body.stamp.epoch)}`, null, admin);
  assert.equal(s2.body.records.filter((x) => x.type === 'task').length, 1, '새 자료만');
});

// 9단계 2차: 재접속 시 공개 수집자료(수집함)는 바뀐 것만 — 보관본 + 응답 = 전체 자료와 같아야 한다
test('9단계 2차: 재접속 시작 정보 — 수집함 보관본 + 바뀐 것만(메모·삭제·권한·설정 포함)', { skip, timeout: 300000 }, async (t) => {
  const { mergeBoot, stripNotes } = await import('../client/src/bootCache.js');
  const P2 = 3408, B2 = `http://127.0.0.1:${P2}`;
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(P2), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', GEMINI_MODEL: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${B2}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(B2 + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* 빈 응답 */ }
    return { status: r.status, body: j, bytes: text.length };
  };
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const site = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[시험9] 가상 석산 사업장', industry: '석산' } }, admin)).body.record.id;
  const inb = [];
  for (let i = 0; i < 12; i++) inb.push((await call('POST', '/api/records', { type: 'inbox', force: true, data: { title: `[시험9] 가상 수집 자료 ${i}`, summary: `가상 본문 ${i}`, url: `https://example.org/p9/${i}`, status: '검토 대기' } }, admin)).body.record.id);
  await call('POST', '/api/records', { type: 'task', force: true, data: { title: '[시험9] 가상 업무', site, status: '진행 중' } }, admin);
  await call('PATCH', `/api/records/${inb[0]}`, { data: { memo: '[시험9] 담당자 검토 메모' } }, admin);

  const ids = (recs) => recs.map((r) => r.id).sort((a, b) => a - b);
  const q = (st, since = st.rev, epoch = st.epoch) => `/api/bootstrap?cacheType=inbox&cacheSince=${since}&cacheEpoch=${encodeURIComponent(epoch)}`;
  const full0 = (await call('GET', '/api/bootstrap', null, admin)).body;
  assert.equal(full0.cached, null, '보관본 없이 요청하면 전체');
  // 브라우저 보관본: 수집함만, 메모 제외
  const cache0 = { epoch: full0.stamp.epoch, rev: full0.stamp.rev, records: full0.records.filter((r) => r.type === 'inbox').map(stripNotes) };
  assert.equal(cache0.records.length, 12); assert.ok(!cache0.records.some((r) => r.data.memo), '보관본에 메모 없음');

  // 바뀐 것 없음 → 수집함은 메모 있는 1건만, 나머지 유형은 전체
  let r = await call('GET', q(full0.stamp), null, admin);
  assert.ok(r.body.cached, '보관본 사용'); assert.deepEqual(ids(r.body.records.filter((x) => x.type === 'inbox')), [inb[0]], '메모 있는 자료는 늘 보냄');
  assert.deepEqual(ids(r.body.records.filter((x) => x.type !== 'inbox')), ids(full0.records.filter((x) => x.type !== 'inbox')), '다른 유형은 전체');
  assert.ok(r.bytes < JSON.stringify(full0).length, '응답이 더 작다');
  assert.deepEqual(ids([...mergeBoot(cache0, r.body.records).values()]), ids(full0.records));
  assert.equal(mergeBoot(cache0, r.body.records).get(inb[0]).data.memo, '[시험9] 담당자 검토 메모', '메모는 서버 것');

  // 고침·삭제·새 자료 → 그것만 온다, 합친 결과 = 전체
  await call('PATCH', `/api/records/${inb[3]}`, { data: { status: '검토 완료' } }, admin);
  assert.equal((await call('DELETE', `/api/records/${inb[5]}`, null, admin)).status, 200);
  const added = (await call('POST', '/api/records', { type: 'inbox', force: true, data: { title: '[시험9] 새 수집 자료', url: 'https://example.org/p9/new', status: '검토 대기' } }, admin)).body.record.id;
  r = await call('GET', q(full0.stamp), null, admin);
  const inbR = r.body.records.filter((x) => x.type === 'inbox');
  assert.deepEqual(ids(inbR), [inb[0], inb[3], inb[5], added].sort((a, b) => a - b), '바뀐 것·삭제·새 자료·메모만');
  assert.ok(inbR.find((x) => x.id === inb[5]).deletedAt, '삭제는 deletedAt과 함께');
  const full1 = (await call('GET', '/api/bootstrap', null, admin)).body;
  const merged = mergeBoot(cache0, r.body.records);
  assert.deepEqual(ids([...merged.values()]), ids(full1.records), '합친 결과 = 전체(삭제 반영)');
  for (const x of full1.records) assert.deepEqual(merged.get(x.id).data, x.data, `자료 ${x.id} 내용 같음`);
  assert.equal(merged.get(inb[3]).data.status, '검토 완료');

  // 보관본을 쓰지 않는 경우: 다른 epoch·앞선 번호·유형 이름 다름 → 전체
  for (const u of [q(full1.stamp, full1.stamp.rev, 'other'), q(full1.stamp, full1.stamp.rev + 1000), q(full1.stamp, 'x'), `/api/bootstrap?cacheType=task&cacheSince=${full1.stamp.rev}&cacheEpoch=${encodeURIComponent(full1.stamp.epoch)}`]) {
    const x = (await call('GET', u, null, admin)).body; assert.equal(x.cached, null, u); assert.deepEqual(ids(x.records), ids(full1.records), u);
  }
  // 사업장 계정: 보관하지 않음(보관본 요청도 무시) — 볼 수 있는 자료만
  const su = await call('POST', '/api/users', { email: 'p9site@example.com', name: '[시험9] 사업장', password: 'p9pass1234', role: 'site', siteIds: [site] }, admin);
  assert.equal(su.status, 200);
  const siteTok = await signIn('p9site@example.com', 'p9pass1234');
  const sb = (await call('GET', q(full1.stamp), null, siteTok)).body;
  assert.equal(sb.cached, null, '사업장 계정은 보관본 안 씀');
  assert.deepEqual(ids(sb.records), ids((await call('GET', '/api/bootstrap', null, siteTok)).body.records), '권한 범위 그대로');
  // 관리자가 끄면 보관본을 쓰지 않고 브라우저가 지운다(settings.bootCache === false)
  assert.equal((await call('PUT', '/api/settings', { bootCache: false }, admin)).status, 200);
  const off = (await call('GET', q(full1.stamp), null, admin)).body;
  assert.equal(off.cached, null); assert.equal(off.settings.bootCache, false);
  assert.equal((await call('PUT', '/api/settings', { bootCache: 'yes' }, admin)).status, 200);
  assert.equal((await call('GET', '/api/bootstrap', null, admin)).body.settings.bootCache, true, '불리언만 저장');
});
