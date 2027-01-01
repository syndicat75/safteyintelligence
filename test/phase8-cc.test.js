// 8단계 1차: 안전보건 종합상황실 API(공통 집계기준·권한 범위·사업장 선택·캐시·핵심 업무흐름).
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험8] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { kpiItems, periodRange } from '../shared/dashboard.js';
import { basisList } from '../shared/command8.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3384, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

test('8단계 1차: 종합상황실 종합현황·사업장별 미처리·권한·집계 일치·캐시·업무 등록', { skip, timeout: 600000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', GEMINI_MODEL: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const idt = (ep, email, password) => fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${ep}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
  const signIn = async (email, password) => (await idt('signInWithPassword', email, password)).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const today = kstToday();

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');

  // 회사자료 미등록 상태: 사업장·업무가 없어도 200, 카드는 0·'대상 없음'(0%나 100%로 쓰지 않음)
  let r = await call('GET', '/api/cc8/overview', null, admin);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const empty = Object.fromEntries(r.body.top.map((c) => [c.key, c]));
  assert.equal(empty.siteRate.value, null); assert.equal(empty.siteRate.text, '대상 없음');
  assert.deepEqual(r.body.sites, []); assert.ok(r.body.basis.length >= 5); assert.match(r.body.weekday, /^[일월화수목금토]$/);

  const mkSite = async (name, industry) => (await call('POST', '/api/records', { type: 'site', force: true, data: { name, industry } }, admin)).body.record.id;
  const A = await mkSite('[시험8] 가상 레미콘 사업장', '레미콘'); const B = await mkSite('[시험8] 가상 석산 사업장', '석산');
  for (const [email, role, siteIds] of [['p8user@example.com', 'user'], ['p8site@example.com', 'site', [A]], ['p8view@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험8] ${role}`, password: 'p8pass1234', role, siteIds }, admin)).status, 200);
  }
  const [user, siteU, viewer] = await Promise.all(['p8user', 'p8site', 'p8view'].map((n) => signIn(`${n}@example.com`, 'p8pass1234')));
  const member = (await idt('signUp', 'p8member@id.safety-intelligence.invalid', 'p8pass1234')).idToken; assert.ok(member);

  // 공개 수집정보: 긴급 법령 변경(10일 후 시행) · 중요 정보
  const mk = async (type, data, tok = admin) => { const x = await call('POST', '/api/records', { type, force: true, data }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const law = await mk('law_change', { title: '[시험8] 긴급 법령 변경', priority: '긴급', effectiveDates: [addDays(today, 10)], effectiveAt: addDays(today, 10) });
  const info = await mk('info', { title: '[시험8] 중요 안전보건 정보', priority: '중요' });
  // 업무: 공통 업무(어제 기한) → 사업장 A·B 배정, 사업장 B 오늘 마감 업무
  const parent = await mk('task', { title: '[시험8] 컨베이어 방호덮개 일제 점검', status: '미착수', dueAt: addDays(today, -1) });
  const as = await call('POST', `/api/tasks/${parent.id}/assign`, { mode: 'manual', siteIds: [A, B] }, admin); assert.equal(as.status, 200, JSON.stringify(as.body));
  const sync = async (tok) => (await call('GET', '/api/records/sync', null, tok)).body.records;
  let all = await sync(admin);
  const kidA = all.find((x) => x.type === 'task' && x.data.parentTask === parent.id && Number(x.data.site) === A);
  const kidB = all.find((x) => x.type === 'task' && x.data.parentTask === parent.id && Number(x.data.site) === B);
  assert.ok(kidA && kidB);
  const tB = await mk('task', { title: '[시험8] 석산 비산먼지 확인', status: '미착수', dueAt: today, site: B });
  assert.equal((await call('POST', `/api/tasks/${kidA.id}/flow`, { to: '접수' }, siteU)).status, 200);
  assert.equal((await call('POST', `/api/tasks/${kidA.id}/flow`, { to: '조치결과 제출', result: '[시험8] 덮개 보강' }, siteU)).status, 200);

  // 관리자 종합현황
  r = await call('GET', '/api/cc8/overview?period=7d', null, admin); assert.equal(r.status, 200);
  const ov = r.body; const C = Object.fromEntries(ov.top.map((c) => [c.key, c]));
  const ids = (c) => c.items.map((x) => x.id);
  assert.ok(ids(C.urgent).includes(law.id), '긴급 확인'); assert.ok(ids(C.newImportant).includes(info.id), '신규 중요정보');
  assert.ok(ids(C.overdue).includes(kidB.id) && !ids(C.overdue).includes(parent.id), '기한 초과(공통 업무는 사업장 업무로 집계)');
  assert.ok(ids(C.todayDue).includes(tB.id), '오늘 마감'); assert.ok(ids(C.waiting).includes(kidA.id), '승인·검토 대기(제출된 조치결과)');
  assert.equal(C.siteRate.numerator, 0); assert.equal(C.siteRate.denominator, 2); assert.equal(C.siteRate.text, '0% (0/2)');
  assert.ok(ov.briefing.some((b) => b.id === law.id), '브리핑에 긴급 법령');
  const sA = ov.sites.find((s) => s.id === A), sB = ov.sites.find((s) => s.id === B);
  assert.equal(sA.submitted, 1); assert.equal(sB.open, 2); assert.equal(sB.overdue, 1); assert.equal(sA.rateText, '0% (0/1)');
  assert.equal(ov.selection.all, true); assert.equal(ov.siteOptions.length, 2);

  // 8-R 같은 기준이면 기존 대시보드 카드(shared/dashboard.js kpiItems, 화면 자료 목록)와 건수가 같다
  const base = basisList(all.filter((x) => !x.deletedAt).concat([]), {});
  all = await sync(admin);
  const b2 = basisList(all, {});
  for (const key of ['urgent', 'overdue', 'openTasks', 'newImportant']) {
    const dash = kpiItems(key, b2.list, { today, range: periodRange('7d', { today }) }).length;
    assert.equal(C[key].value, dash, `${key}: 종합상황실 ${C[key].value} = 대시보드 ${dash}`);
  }
  assert.ok(base);

  // 사업장 선택: A만 고르면 업무 수치는 A 것만, 공개 정보는 그대로
  r = await call('GET', `/api/cc8/overview?sites=${A}`, null, admin); assert.equal(r.status, 200);
  const CA = Object.fromEntries(r.body.top.map((c) => [c.key, c]));
  assert.ok(!ids(CA.overdue).includes(kidB.id) && !ids(CA.todayDue).includes(tB.id)); assert.equal(CA.urgent.value, C.urgent.value);
  assert.deepEqual(r.body.sites.map((s) => s.id), [A]); assert.equal(r.body.excluded.otherSite >= 2, true);
  r = await call('GET', `/api/cc8/overview?sites=${A},${B}`, null, admin); assert.equal(r.body.sites.length, 2);
  assert.equal((await call('GET', '/api/cc8/overview?sites=999999', null, admin)).status, 404, '없는 사업장');

  // 8-S 사업장 계정: 자기 사업장만(다른 사업장 업무 id가 응답 어디에도 없음), 다른 사업장 요청 404
  r = await call('GET', '/api/cc8/overview', null, siteU); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.selection.forced, true); assert.deepEqual(r.body.sites.map((s) => s.id), [A]); assert.deepEqual(r.body.siteOptions.map((s) => s.id), [A]);
  const txt = JSON.stringify(r.body);
  for (const id of [kidB.id, tB.id]) assert.ok(!txt.includes(`"id":${id},`), `사업장 B 업무 ${id} 노출 없음`);
  assert.ok(!txt.includes('석산 비산먼지'));
  assert.equal((await call('GET', `/api/cc8/overview?sites=${B}`, null, siteU)).status, 404);
  assert.equal((await call('GET', `/api/cc8/overview?sites=${A},${B}`, null, siteU)).status, 404);
  assert.equal((await call('GET', `/api/cc8/sites?sites=${B}`, null, siteU)).status, 404);
  r = await call('GET', '/api/cc8/sites', null, siteU); assert.equal(r.status, 200); assert.deepEqual(r.body.sites.map((s) => s.id), [A]);

  // 조회 전용·본사 담당자 200, 일반회원·비로그인 거부
  assert.equal((await call('GET', '/api/cc8/overview', null, viewer)).status, 200);
  assert.equal((await call('GET', '/api/cc8/overview', null, user)).status, 200);
  assert.ok([401, 403].includes((await call('GET', '/api/cc8/overview', null, member)).status), '일반회원 거부');
  assert.equal((await call('GET', '/api/cc8/overview')).status, 401);

  // 캐시: 자료 변경이 없으면 재사용, 자료가 바뀌면 다시 계산
  const c1 = await call('GET', '/api/cc8/overview?period=30d', null, user); const c2 = await call('GET', '/api/cc8/overview?period=30d', null, user);
  assert.equal(c1.body.cache, false); assert.equal(c2.body.cache, true);

  // 핵심 흐름: 브리핑 항목 → 확인 업무 등록 → 같은 업무 다시 등록하면 409 → 진행현황(미완료 업무 +1) 반영
  const before = Object.fromEntries((await call('GET', '/api/cc8/overview?period=30d', null, user)).body.top.map((c) => [c.key, c.value]));
  const tk = await call('POST', '/api/records', { type: 'task', links: [law.id], data: { title: `확인: ${law.data.title}`, status: '미착수', startAt: today, priority: '긴급', memo: `근거: ${law.code}` } }, user);
  assert.equal(tk.status, 200, JSON.stringify(tk.body));
  assert.equal((await call('POST', '/api/records', { type: 'task', links: [law.id], data: { title: `확인: ${law.data.title}`, status: '미착수', startAt: today } }, user)).status, 409, '같은 업무 중복 등록 방지');
  const after = await call('GET', '/api/cc8/overview?period=30d', null, user);
  assert.equal(after.body.cache, false, '자료 변경 후 다시 계산');
  const A2 = Object.fromEntries(after.body.top.map((c) => [c.key, c]));
  assert.equal(A2.openTasks.value, before.openTasks + 1); assert.ok(ids(A2.openTasks).includes(tk.body.record.id));
  assert.equal((await call('POST', '/api/records', { type: 'task', data: { title: '[시험8] 조회 전용 등록 시도' } }, viewer)).status, 403, '조회 전용은 업무 등록 불가');
});
