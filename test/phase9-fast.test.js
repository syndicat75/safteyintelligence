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
