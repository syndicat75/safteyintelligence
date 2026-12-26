// 5.5-Q 역할별 접근 전수(에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지)
// 서버 소스의 모든 API 경로를 모아, 권한이 없어야 하는 계정이 차단되는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, PORT = 3361, BASE = `http://127.0.0.1:${PORT}`;
const skip = !AUTH || !FS;

function routes() {
  const dir = new URL('../server/', import.meta.url); const out = new Set();
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/app\.(get|post|put|patch|delete)\(\s*(?:'([^']+)'|P\('([^']*)'\))\s*,/g)) out.add(`${m[1].toUpperCase()} ${m[2] ?? `/api/me${m[3]}`}`);
  }
  return [...out].filter((x) => x.includes(' /api/')).map((x) => x.split(' ')).map(([method, path]) => ({ method, path, key: `${method} ${path}` }));
}
const idp = async (op, body) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${op}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, returnSecureToken: true }) })).json());
const call = async (method, url, body, token) => {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* 파일 응답 */ }
  return { status: r.status, body: j, text };
};

test('5.5-Q 역할별 접근 전수: 비로그인·일반회원·정지·탈퇴·사업장·열람자·본사 담당자', { skip, timeout: 420000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, GCLOUD_PROJECT: 'demo-safety', PORT: String(PORT), VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', CRON_SECRET: 'q55-cron-secret', GEMINI_API_KEY: '', KOSHA_API_KEY: 'q55-secret-kosha', LAW_API_OC: 'q55-secret-oc' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(() => proc.kill());
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = (await idp('signInWithPassword', { email: 'admin@example.com', password: 'admin1234' })).idToken;
  const S = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[시험Q] A사업장' } }, admin)).body.record;
  const user = async (email, role, siteIds) => {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험Q] ${role}`, password: 'q55pass123', role, siteIds }, admin)).status, 200);
    return (await idp('signInWithPassword', { email, password: 'q55pass123' })).idToken;
  };
  const member = async (id) => { const j = await idp('signUp', { email: `${id}@id.safety-intelligence.invalid`, password: 'pass1234q' }); assert.equal((await call('GET', '/api/me', null, j.idToken)).status, 200); return { token: j.idToken, uid: j.localId }; };
  const M = await member('q55_active'); const Sus = await member('q55_susp'); const Wd = await member('q55_gone');
  assert.equal((await call('POST', `/api/admin/members/${Sus.uid}/state`, { state: 'suspended', reason: '시험' }, admin)).status, 200);
  assert.equal((await call('POST', '/api/me/withdraw', { confirm: '탈퇴' }, Wd.token)).status, 200);
  const actors = { anon: null, member: M.token, suspended: Sus.token, withdrawn: Wd.token, site: await user('q55site@example.com', 'site', [S.id]), viewer: await user('q55view@example.com', 'viewer'), staff: await user('q55user@example.com', 'user') };
  const all = routes(); assert.ok(all.length > 200, String(all.length));
  const seen = {};
  for (const [name, token] of Object.entries(actors)) {
    seen[name] = [];
    for (const r of all) {
      if (/^\/api\/auth\/(setup|recover)/.test(r.path)) continue;
      const res = await call(r.method, r.path.replace(/:[A-Za-z]+/g, '999999'), ['GET', 'DELETE'].includes(r.method) ? null : {}, token);
      seen[name].push({ ...r, status: res.status, text: res.text.slice(0, 4000) });
    }
  }
  // 권한 변경 이력: 추가·변경이 기록되고 비밀번호 값은 없으며 관리자만 읽는다
  const viewerUid = (await call('GET', '/api/users', null, admin)).body.users.find((u) => u.email === 'q55view@example.com').id;
  assert.equal((await call('PATCH', `/api/users/${viewerUid}`, { role: 'user', password: 'newpass123q' }, admin)).status, 200);
  const log = await call('GET', '/api/users/log', null, admin);
  assert.equal(log.status, 200);
  assert.ok(log.body.log.some((l) => l.action === '계정 추가') && log.body.log.some((l) => l.uid === viewerUid && /권한 viewer → user, 비밀번호 재설정/.test(l.detail)), log.text);
  assert.ok(!/newpass123q|q55pass123/.test(log.text));
  assert.equal((await call('GET', '/api/users/log', null, actors.staff)).status, 403);
  if (process.env.Q55_OUT) writeFileSync(process.env.Q55_OUT, JSON.stringify(seen));
  // 1) 비로그인: 공개 경로 밖은 모두 401/403
  const open = /^\/api\/(health|config|auth\/|pub\/|guardians\/inbound|(ppt|creative)\/selftest)/; // selftest 는 배포 확인용 공개 점검(자료 없음)
  const bad = (name, fn) => seen[name].filter(fn).map((x) => `${x.key} → ${x.status}`);
  assert.deepEqual(bad('anon', (x) => !open.test(x.path) && ![401, 403].includes(x.status)), []);
  // 2) 정지·탈퇴 회원: 공개 경로 밖은 모두 차단
  for (const n of ['suspended', 'withdrawn']) assert.deepEqual(bad(n, (x) => !open.test(x.path) && ![401, 403].includes(x.status)), [], n);
  // 3) 일반회원: 내 영역(/api/me)·공개 밖은 차단(사내 자료 접근 불가)
  assert.deepEqual(bad('member', (x) => !open.test(x.path) && !/^\/api\/me(\/|$)/.test(x.path) && ![401, 403].includes(x.status)), []);
  // 4) 관리자 전용·회원관리 API: 사업장·열람자·본사 담당자 차단
  for (const n of ['site', 'viewer', 'staff']) assert.deepEqual(bad(n, (x) => /^\/api\/(admin|users)(\/|$)/.test(x.path) && ![401, 403].includes(x.status)), [], n);
  // 5) 열람자: 업무 자료를 바꾸는 요청은 성공하지 않는다(본인 설정·알림·저장 검색·읽기용 검색 제외)
  // 8단계 5차: cc8/my/prefs 는 본인 '내 화면' 설정(사용자별 문서, 다른 사용자·업무 자료에 영향 없음 — phase8-cc5에서 격리 확인)
  const own = /^\/api\/(me(\/|$)|auth\/|notifications|saved-searches|assistant|memory|desk|search|feedback|cc8\/my\/prefs$)/;
  assert.deepEqual(bad('viewer', (x) => x.method !== 'GET' && !own.test(x.path) && x.status >= 200 && x.status < 300), [], '열람자 쓰기 성공');
  // 6) 응답에 서버 비밀값이 섞이지 않는다
  for (const [n, list] of Object.entries(seen)) assert.deepEqual(list.filter((x) => /q55-cron-secret|q55-secret-kosha|q55-secret-oc|PRIVATE KEY/.test(x.text)).map((x) => x.key), [], `${n} 비밀값`);
  // 7) 예약 작업은 비밀값 없이는 실행되지 않는다
  assert.deepEqual(bad('anon', (x) => x.path.startsWith('/api/cron/') && x.status < 400), []);
  assert.equal((await call('GET', '/api/cron/daily', null, 'wrong-secret')).status, 401);
});
