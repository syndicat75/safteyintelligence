// 8.5단계 2차: 메인 대시보드 서버 집계(/api/cc8/dash) · 사업장 상세 점검 조회를 사업장별 색인으로 — 값 일치·권한·캐시 갱신.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험85] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { KPIS, kpiItems, kpiValue, briefing, todayWork, industryTrend, lawSchedule, sitePerformance, periodRange, dashView } from '../shared/dashboard.js';
import { resolveStatsScope } from '../shared/command8.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3401, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// 서버와 같은 변환(자료 → 번호) — 브라우저가 서버 없이 계산한 값과 비교하기 위함
const isRec = (v) => v && typeof v === 'object' && Number.isInteger(v.id) && typeof v.type === 'string' && v.data && typeof v.data === 'object' && 'createdAt' in v;
const refs = (v) => (isRec(v) ? { $r: v.id } : Array.isArray(v) ? v.map(refs) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, refs(x)])) : v);

test('8.5단계 2차: 메인 대시보드 서버 집계·사업장별 점검 색인', { skip, timeout: 600000 }, async (t) => {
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
  const mk = async (type, data, tok = admin) => { const x = await call('POST', '/api/records', { type, force: true, data }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const A = (await mk('site', { name: '[시험85] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험85] 가상 석산 사업장', industry: '석산' })).id;
  for (const [email, role, siteIds] of [['p852user@example.com', 'user'], ['p852site@example.com', 'site', [A]], ['p852view@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험85] ${role}`, password: 'p85pass1234', role, siteIds }, admin)).status, 200);
  }
  const [user, siteU, viewer] = await Promise.all(['p852user', 'p852site', 'p852view'].map((n) => signIn(`${n}@example.com`, 'p85pass1234')));
  const member = (await idt('signUp', 'p852member@id.safety-intelligence.invalid', 'p85pass1234')).idToken;
  const adminUid = (await call('GET', '/api/users', null, admin)).body.users.find((u) => u.email === 'admin@example.com').id;

  // 가상 자료: 사업장 업무(기한 초과·완료·진행), 긴급 법령(조문별 시행일), 긴급 정보, 중대재해 사례
  await mk('task', { title: '[시험85] A 기한 초과', site: A, dueAt: addDays(today, -2), status: '미착수', priority: '높음' });
  await mk('task', { title: '[시험85] A 완료', site: A, dueAt: addDays(today, -1), status: '완료', doneAt: addDays(today, -1) });
  await mk('task', { title: '[시험85] B 기한 초과', site: B, dueAt: addDays(today, -3), status: '진행 중' });
  await mk('task', { title: '[시험85] 본사 오늘 기한', dueAt: today, status: '진행 중' });
  await mk('law_change', { title: '[시험85] 가상 시행규칙', priority: '긴급', effectiveAt: addDays(today, 40), effectiveDates: [addDays(today, 5), addDays(today, 40)], industries: ['레미콘'] });
  await mk('info', { title: '[시험85] 가상 긴급 정보', priority: '긴급', industries: ['레미콘'] });
  const O = await mk('task', { title: '[시험85] 사업장 배정 업무', dueAt: addDays(today, 3), status: '진행 중' }, user); // 사업장별 이행현황은 배정 업무로 센다
  assert.equal((await call('POST', `/api/tasks/${O.id}/assign`, { mode: 'manual', siteIds: [A, B] }, user)).status, 200);
  await mk('incident', { title: '[시험85] 가상 레미콘 끼임 사망', industries: ['레미콘'], occurredAt: addDays(today, -2), accidentType: '끼임', severity: '사망' });

  // 브라우저가 서버 없이 계산하는 값(같은 사용자 동기화 자료 + 같은 집계 범위)
  const localDash = async (tok, period, ind) => {
    const recs = (await call('GET', '/api/records/sync', null, tok)).body.records.filter((r) => !r.deletedAt);
    const sc = resolveStatsScope(recs, 'auto'); const by = new Map();
    for (const r of recs) if (sc.inScope(r)) (by.get(r.type) || by.set(r.type, []).get(r.type)).push(r);
    const list = (ty) => by.get(ty) || []; const range = periodRange(period, { today });
    return refs(dashView({ kpis: Object.keys(KPIS).map((k) => { const items = kpiItems(k, list, { today, range }); return { k, n: items.length, ...kpiValue(k, items) }; }),
      brief: briefing(list, { today }), work: todayWork(list, { today }), sched: lawSchedule(list, { today }), sites: sitePerformance(list, { today }), trend: industryTrend(list, ind, { range, today }) }));
  };
  const pickDash = (b) => ({ kpis: b.kpis, brief: b.brief, work: b.work, sched: b.sched, schedN: b.schedN, sites: b.sites, trend: b.trend });
  for (const [name, tok] of [['admin', admin], ['user', user], ['site', siteU], ['viewer', viewer]]) {
    for (const [period, ind] of [['7d', '레미콘'], ['30d', '석산'], ['today', '공통']]) {
      const r = await call('GET', `/api/cc8/dash?period=${period}&ind=${encodeURIComponent(ind)}`, null, tok); assert.equal(r.status, 200, `${name} ${JSON.stringify(r.body)}`);
      assert.deepEqual(pickDash(r.body), await localDash(tok, period, ind), `${name} ${period} ${ind}: 서버 집계 = 브라우저 계산`);
      assert.equal(r.body.ind, ind); assert.equal(r.body.range.to, today);
    }
  }
  let r = await call('GET', '/api/cc8/dash?period=7d', null, admin);
  const kpi = (b, k) => b.kpis.find((x) => x.k === k);
  assert.ok(kpi(r.body, 'overdue').v >= 2, JSON.stringify(r.body.kpis)); assert.equal(r.body.sites.length, 2);
  assert.ok(!JSON.stringify(r.body).includes('"data"'), '자료 본문 없이 번호만');
  // 화면에 그리는 만큼만(오늘 업무 4건·동향 2건·일정 구간별 5건) 보내고 건수는 전체
  for (let i = 0; i < 5; i++) await mk('task', { title: `[시험85] 본사 기한 초과 ${i}`, dueAt: addDays(today, -1 - i), status: '미착수' });
  r = await call('GET', '/api/cc8/dash?period=7d', null, admin);
  const od = r.body.work.find(([l]) => l === '기한을 초과한 업무');
  assert.equal(od[1].length, 4); assert.ok(od[2] >= 7, JSON.stringify(od));
  assert.ok(Object.values(r.body.trend).every((x) => Array.isArray(x) || x.top.length <= 2));
  assert.deepEqual(Object.keys(r.body.schedN), ['7일 이내', '30일 이내', '60일 이내', '90일 이내', '이후 일정']);
  for (const [b, c] of Object.entries(r.body.schedN)) assert.equal(r.body.sched.filter((x) => x.bucket === b).length, Math.min(c, 5));
  assert.deepEqual(pickDash(r.body), await localDash(admin, '7d', '레미콘'));
  const sd = (await call('GET', '/api/cc8/dash?period=7d', null, siteU)).body;
  assert.deepEqual(sd.sites.map((s) => s.site.$r), [A], '사업장 계정: 자기 사업장만');
  const siteRecIds = new Set((await call('GET', '/api/records/sync', null, siteU)).body.records.map((x) => x.id));
  const allRefs = JSON.stringify(sd).match(/"\$r":\d+/g).map((x) => Number(x.split(':')[1]));
  assert.ok(allRefs.every((id) => siteRecIds.has(id)), '사업장 계정 응답은 볼 수 있는 자료만 가리킴');
  assert.equal((await call('GET', '/api/cc8/dash')).status, 401);
  assert.ok([401, 403].includes((await call('GET', '/api/cc8/dash', null, member)).status), '일반회원 차단');
  assert.equal((await call('GET', '/api/cc8/dash?period=x&ind=x', null, admin)).body.period, '7d', '잘못된 조건은 기본값');
  // 자료가 바뀌면 캐시를 쓰지 않고 새로 계산
  const before = kpi(r.body, 'overdue').v;
  await mk('task', { title: '[시험85] A 기한 초과 둘째', site: A, dueAt: addDays(today, -5), status: '미착수' });
  r = await call('GET', '/api/cc8/dash?period=7d', null, admin); assert.equal(kpi(r.body, 'overdue').v, before + 1, '쓰기 후 갱신');
  assert.deepEqual(pickDash(r.body), await localDash(admin, '7d', '레미콘'));

  // ═════ 사업장별 점검 색인: 사업장 상세(색인 조회) = 사업장 비교표(전체 읽기) ═════
  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (!getApps().length) initializeApp({ projectId: 'demo-safety' });
  const db = getFirestore(); const w = db.batch(); const at = new Date().toISOString(); const d3 = addDays(today, -3);
  const ins = (id, site, scope, owner = 'other-owner') => w.set(db.collection('inspections').doc(id), { title: `[시험85] 가상 점검 ${id}`, date: d3, site, scope, industry: '레미콘', owner, createdAt: at });
  const ph = (id, insId, hz) => w.set(db.collection('inspect_photos').doc(id), { inspectionId: insId, name: id, createdAt: at, hazards: hz.map(([hid, pr]) => ({ hid, name: `[시험85] ${hid}`, category: '끼임 위험요인', priority: pr })) });
  ins('p85insA1', A, 'site'); ins('p85insA2', String(A), 'site'); ins('p85insA3', A, 'private', adminUid); ins('p85insB1', B, 'site'); ins('p85insX', A, 'site'); w.set(db.collection('inspections').doc('p85insX'), { deletedAt: at }, { merge: true });
  ph('p85phA1', 'p85insA1', [['h1', 'high'], ['h2', 'medium'], ['g1', 'good']]); ph('p85phA2', 'p85insA2', [['h1', 'high']]); ph('p85phA3', 'p85insA3', [['h1', 'low']]); ph('p85phB1', 'p85insB1', [['h1', 'high'], ['h2', 'high']]);
  ph('p85phX', 'p85insX', [['h1', 'high']]);
  const apr = { at, by: adminUid };
  w.set(db.collection('inspect_improves').doc('p85imp1'), { insId: 'p85insA1', photoId: 'p85phA1', hid: 'h1', round: 1, state: '완료', approval: apr, dueAt: addDays(today, 5), createdAt: at });
  w.set(db.collection('inspect_improves').doc('p85imp2'), { insId: 'p85insA1', photoId: 'p85phA1', hid: 'h1', round: 2, state: '재발견', approval: null, dueAt: addDays(today, -1), createdAt: at }); // 같은 지적사항 두 번째(문서 순서로 나중 것이 남음)
  w.set(db.collection('inspect_improves').doc('p85imp3'), { insId: 'p85insB1', photoId: 'p85phB1', hid: 'h2', round: 1, state: '완료', approval: apr, createdAt: at });
  w.set(db.collection('imp_equip').doc('p85eq1'), { name: '[시험85] 가상 믹서', site: A, linkedIns: ['p85insA1', 'p85insB1'], createdAt: at });
  await w.commit();
  const pick = (x) => (x ? JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]])) : 'null');
  for (const [name, tok] of [['admin', admin], ['user', user], ['site', siteU]]) {
    const board = (await call('GET', '/api/cc8/sites?inspect=1', null, tok)).body.sites || [];
    for (const id of name === 'site' ? [A] : [A, B]) {
      const det = await call('GET', `/api/cc8/site/${id}`, null, tok); assert.equal(det.status, 200);
      assert.equal(pick(det.body.inspect.total), pick(board.find((x) => x.id === id)?.inspect), `${name} 사업장 ${id}: 상세(색인) = 비교표(전체)`);
    }
  }
  const detA = async (tok) => (await call('GET', `/api/cc8/site/${A}`, null, tok)).body.inspect.total;
  const a = await detA(admin), s = await detA(siteU);
  assert.equal(a.inspections, 3, '숫자·문자 사업장 번호 모두, 삭제 점검 제외(관리자: 자기 비공개 점검 포함)');
  assert.equal(a.hazards, 4, '양호 부위는 위험요인에서 제외');
  assert.equal(s.inspections, 2, '사업장 계정: 남의 비공개 점검 제외');
  assert.equal(s.hazards, 3);
  assert.equal((await call('GET', `/api/cc8/site/${B}`, null, siteU)).status, 404, '다른 사업장 상세 불가');
});
