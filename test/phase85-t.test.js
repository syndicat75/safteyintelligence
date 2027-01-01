// 8.5단계 3차: 1·2차 기능을 이어서 쓰는 실무 시나리오 — 법령 단계 지정 → 업무지시 제출·보완·재제출 → 첨부 묶음·담당자별 현황
// → 메인 대시보드 서버 집계(= 브라우저 계산) → 사업장 상세(색인) → 내 화면 위젯 섞기(다른 로그인에서도 유지) → 집계 점검 불일치 0 → 백업 포함.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음(키 비움). 자료는 모두 [시험85] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { unzipSync } from 'fflate';
import { KPIS, kpiItems, kpiValue, briefing, todayWork, industryTrend, lawSchedule, sitePerformance, periodRange, dashView } from '../shared/dashboard.js';
import { resolveStatsScope } from '../shared/command8.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3402, BASE = `http://127.0.0.1:${PORT}`;
const BUCKET = 'demo-safety.appspot.com';
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isRec = (v) => v && typeof v === 'object' && Number.isInteger(v.id) && typeof v.type === 'string' && v.data && typeof v.data === 'object' && 'createdAt' in v;
const refs = (v) => (isRec(v) ? { $r: v.id } : Array.isArray(v) ? v.map(refs) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, refs(x)])) : v);

test('8.5단계 3차: 실무 시나리오(법령 단계 → 업무지시 → 대시보드·사업장 상세 → 내 화면 → 집계 점검 → 백업)', { skip, timeout: 900000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: BUCKET, GEMINI_API_KEY: '', GEMINI_MODEL: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const idt = (ep, email, password) => fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${ep}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
  const signIn = async (email, password) => (await idt('signInWithPassword', email, password)).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const zip = async (url, body, tok) => { const r = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify(body) }); return { status: r.status, buf: Buffer.from(await r.arrayBuffer()) }; };
  const upload = (path, bytes, tok) => fetch(`http://${ST}/v0/b/${BUCKET}/o?name=${encodeURIComponent(path)}`, { method: 'POST', headers: { 'Content-Type': 'text/plain', Authorization: `Firebase ${tok}` }, body: bytes });
  const attach = async (recordId, name, text, tok) => {
    const p = (await call('POST', '/api/files/prepare', { recordId, files: [{ name, size: Buffer.byteLength(text) }] }, tok)).body.files[0];
    assert.ok(p && !p.rejected, JSON.stringify(p)); assert.equal((await upload(p.path, text, tok)).status, 200);
    assert.equal((await call('POST', '/api/files/commit', { recordId, files: [{ id: p.id, path: p.path, name }] }, tok)).status, 200);
    return p.id;
  };
  const today = kstToday();
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mk = async (type, data, tok = admin) => { const x = await call('POST', '/api/records', { type, force: true, data }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const A = (await mk('site', { name: '[시험85] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험85] 가상 아스콘 사업장', industry: '아스콘' })).id;
  for (const [email, role, siteIds] of [['p85tuser@example.com', 'user'], ['p85tsiteA@example.com', 'site', [A]], ['p85tsiteB@example.com', 'site', [B]], ['p85tview@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험85] ${role}${siteIds ? (siteIds[0] === A ? 'A' : 'B') : ''}`, password: 'p85pass1234', role, siteIds }, admin)).status, 200);
  }
  const [user, siteA, siteB, viewer] = await Promise.all(['p85tuser', 'p85tsiteA', 'p85tsiteB', 'p85tview'].map((n) => signIn(`${n}@example.com`, 'p85pass1234')));
  const uidOf = async (email) => (await call('GET', '/api/users', null, admin)).body.users.find((u) => u.email === email).id;
  const localDash = async (tok, period, ind) => {
    const recs = (await call('GET', '/api/records/sync', null, tok)).body.records.filter((r) => !r.deletedAt);
    const sc = resolveStatsScope(recs, 'auto'); const by = new Map();
    for (const r of recs) if (sc.inScope(r)) (by.get(r.type) || by.set(r.type, []).get(r.type)).push(r);
    const list = (ty) => by.get(ty) || []; const range = periodRange(period, { today });
    return refs(dashView({ kpis: Object.keys(KPIS).map((k) => { const items = kpiItems(k, list, { today, range }); return { k, n: items.length, ...kpiValue(k, items) }; }),
      brief: briefing(list, { today }), work: todayWork(list, { today }), sched: lawSchedule(list, { today }), sites: sitePerformance(list, { today }), trend: industryTrend(list, ind, { range, today }) }));
  };
  const pick = (b) => ({ kpis: b.kpis, brief: b.brief, work: b.work, sched: b.sched, schedN: b.schedN, sites: b.sites, trend: b.trend });
  const dash = async (tok, period = '7d', ind = '레미콘') => { const r = await call('GET', `/api/cc8/dash?period=${period}&ind=${encodeURIComponent(ind)}`, null, tok); assert.equal(r.status, 200); return r.body; };
  const sameAsLocal = async (label) => {
    for (const [name, tok] of [['admin', admin], ['user', user], ['siteA', siteA], ['siteB', siteB], ['viewer', viewer]]) {
      assert.deepEqual(pick(await dash(tok)), await localDash(tok, '7d', '레미콘'), `${label} · ${name}: 서버 집계 = 브라우저 계산`);
    }
  };
  const work = (b, label) => b.work.find(([l]) => l === label);

  // ── 시나리오 1: 입법예고로 수집된 법령을 담당자가 근거와 함께 '심의 및 검토'로 지정 → 법령 관제 집계·대시보드 일정 ──
  const L = await mk('law_change', { title: '[시험85] 가상 산업안전보건기준에 관한 규칙 일부개정(입법예고)', priority: '긴급', effectiveAt: addDays(today, 20), industries: ['레미콘'], changeType: '입법예고' });
  let r = await call('GET', `/api/cc8/law/${L.id}`, null, user); assert.equal(r.status, 200); const before = r.body.stage.now;
  r = await call('PUT', `/api/cc8/law/${L.id}/stage`, { stage: '심의 및 검토', note: '[시험85] 규제심사 진행 공고 확인' }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call('GET', '/api/cc8/law', null, user); assert.equal(r.body.stages['심의 및 검토'], 1);
  assert.equal((await call('GET', `/api/cc8/law/${L.id}`, null, viewer)).body.stage.manual, '심의 및 검토', '조회 전용도 지정 결과는 봄');
  let d = await dash(user); assert.ok(d.sched.some((x) => x.rec.$r === L.id), '법령 시행 일정에 표시');
  assert.ok(d.schedN['30일 이내'] >= 1);
  await sameAsLocal('법령 지정 후');

  // ── 시나리오 2: 법령 대응 업무지시(두 사업장) → A 제출 → 보완 요청 → A 재제출, B 제출 → 대시보드 오늘 업무 ──
  const O = await mk('task', { title: '[시험85] 개정 규칙 대비 점검표 제출', orderKind: '자료제출 요청', needDocs: '점검표', dueAt: addDays(today, 4), origin: { id: L.id } }, user);
  r = await call('POST', `/api/tasks/${O.id}/assign`, { mode: 'manual', siteIds: [A, B] }, user); assert.equal(r.status, 200);
  const sync = async () => (await call('GET', '/api/records/sync', null, admin)).body.records;
  const kids = (await sync()).filter((x) => r.body.created.includes(x.id)); const kA = kids.find((x) => Number(x.data.site) === A).id; const kB = kids.find((x) => Number(x.data.site) === B).id;
  assert.equal((await call('PATCH', `/api/records/${kA}`, { data: { assignee: await uidOf('p85tuser@example.com') } }, admin)).status, 200);
  const flow = async (id, body, tok) => { const x = await call('POST', `/api/tasks/${id}/flow`, body, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); };
  const fA1 = await attach(kA, '점검표_A.txt', '[시험85] A 점검표 1차', siteA);
  await flow(kA, { to: '접수' }, siteA); await flow(kA, { to: '조치결과 제출', result: '[시험85] 1차 제출', fileIds: [fA1] }, siteA);
  d = await dash(user); assert.ok(work(d, '사업장이 제출한 조치결과')[1].some((x) => x.$r === kA), '제출 → 오늘 처리 업무');
  await flow(kA, { to: '보완 요청', note: '[시험85] 사진 보완' }, user);
  const fA2 = await attach(kA, '점검표_A.txt', '[시험85] A 점검표 2차', siteA);
  await flow(kA, { to: '조치결과 제출', result: '[시험85] 2차 제출', fileIds: [fA2] }, siteA);
  const fB = await attach(kB, '점검표_B.txt', '[시험85] B 점검표', siteB);
  await flow(kB, { to: '접수' }, siteB); await flow(kB, { to: '조치결과 제출', result: '[시험85] B 제출', fileIds: [fB] }, siteB);
  d = await dash(user);
  assert.ok(work(d, '보완 요청 후 재제출된 업무')[1].some((x) => x.$r === kA), '재제출 구분');
  assert.ok(!work(d, '사업장이 제출한 조치결과')[1].some((x) => x.$r === kA) && work(d, '사업장이 제출한 조치결과')[1].some((x) => x.$r === kB));
  const rowA = d.sites.find((s) => s.site.$r === A); assert.equal(rowA.assigned, 1); assert.equal(rowA.done, 0);
  await sameAsLocal('제출·보완·재제출 후');
  // 사업장 계정 대시보드: 자기 사업장 업무만, 다른 사업장 업무 번호 없음
  const dA = await dash(siteA); assert.deepEqual(dA.sites.map((s) => s.site.$r), [A]); assert.ok(!JSON.stringify(dA).includes(`"$r":${kB}}`), 'B 업무는 A 계정에 없음');

  // ── 시나리오 3: 본사 담당자가 제출 첨부를 한 번에 내려받고 담당자별 현황 확인 ──
  r = await call('GET', `/api/cc8/orders/${O.id}/files`, null, user); assert.equal(r.status, 200); assert.equal(r.body.total, 3);
  let z = await zip(`/api/cc8/orders/${O.id}/files/zip`, {}, user); assert.equal(z.status, 200);
  const names = Object.keys(unzipSync(new Uint8Array(z.buf))); assert.ok(names.includes('처리현황.xlsx')); assert.equal(names.filter((n) => n.endsWith('.txt')).length, 3, names.join(','));
  assert.equal((await zip(`/api/cc8/orders/${O.id}/files/zip`, {}, siteA)).status, 403, '사업장 계정은 묶음 불가');
  r = await call('GET', `/api/cc8/orders/${O.id}`, null, user); const by = Object.fromEntries(r.body.byAssignee.map((g) => [g.name, g]));
  assert.equal(by['[시험85] user'].total, 1); assert.equal(by['담당자 미지정'].total, 1);
  assert.equal(r.body.rows.find((x) => x.id === kA).fileCount, 2);
  // 승인 → 대시보드 사업장 이행률 반영
  await flow(kA, { to: '본사 검토 중' }, user);
  d = await dash(user); assert.ok(work(d, '담당자 최종 확인 대기')[1].some((x) => x.$r === kA), '본사 검토 → 최종 확인 대기');
  await flow(kB, { to: '최종 완료', note: '[시험85] 확인' }, user);
  d = await dash(user); assert.equal(d.sites.find((s) => s.site.$r === B).done, 1, 'B 완료 → 이행현황');
  await sameAsLocal('완료 후');

  // ── 시나리오 4: 현장점검(가상 기록) → 사업장 상세(사업장별 색인) = 사업장 비교표 ──
  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (!getApps().length) initializeApp({ projectId: 'demo-safety' });
  const db = getFirestore(); const w = db.batch(); const at = new Date().toISOString();
  for (const [i, site] of [[1, A], [2, A], [3, B]]) {
    w.set(db.collection('inspections').doc(`p85tins${i}`), { title: `[시험85] 가상 점검 ${i}`, date: addDays(today, -i), site: i === 2 ? String(site) : site, scope: 'site', industry: '레미콘', owner: 'other', createdAt: at });
    w.set(db.collection('inspect_photos').doc(`p85tph${i}`), { inspectionId: `p85tins${i}`, name: `p${i}`, createdAt: at, hazards: [{ hid: 'h1', name: '[시험85] 컨베이어 끼임', category: '끼임 위험요인', priority: 'high' }, { hid: 'h2', name: '[시험85] 추락', category: '추락 위험요인', priority: 'medium' }] });
  }
  w.set(db.collection('inspect_improves').doc('p85timp1'), { insId: 'p85tins1', photoId: 'p85tph1', hid: 'h1', round: 1, state: '완료', approval: { at, by: 'x' }, createdAt: at });
  await w.commit();
  const js = (x) => (x ? JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]])) : 'null');
  for (const [name, tok, ids] of [['user', user, [A, B]], ['siteA', siteA, [A]], ['viewer', viewer, [A, B]]]) {
    const board = (await call('GET', '/api/cc8/sites?inspect=1', null, tok)).body.sites || [];
    for (const id of ids) {
      const det = await call('GET', `/api/cc8/site/${id}`, null, tok); assert.equal(det.status, 200, `${name} ${id}`);
      assert.equal(js(det.body.inspect.total), js(board.find((x) => x.id === id)?.inspect), `${name} 사업장 ${id}: 상세 = 비교표`);
    }
  }
  const insA = (await call('GET', `/api/cc8/site/${A}`, null, user)).body.inspect.total; assert.equal(insA.inspections, 2, '숫자·문자 사업장 번호 모두'); assert.equal(insA.hazards, 4);
  assert.equal((await call('GET', `/api/cc8/site/${B}`, null, siteA)).status, 404);

  // ── 시나리오 5: 본사 담당자가 내 화면에 다른 구성 위젯을 추가 → 다른 로그인에서도 유지 ──
  r = await call('GET', '/api/cc8/my/prefs', null, user); const mix = r.body.presets.find((p) => p.k === 'hq')?.mixable || [];
  assert.ok(mix.length >= 1, JSON.stringify(r.body.presets.map((p) => [p.k, p.mixable])));
  const add = mix.slice(0, 2).map((x) => x.k);
  r = await call('PUT', '/api/cc8/my/prefs', { preset: 'hq', widgets: { hq: { extra: add } } }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const user2 = await signIn('p85tuser@example.com', 'p85pass1234');
  r = await call('GET', '/api/cc8/my?preset=hq', null, user2); assert.ok(add.every((k) => r.body.widgets.some((x) => x.key === k && x.extra)), '새 로그인에서도 추가 위젯');

  // ── 시나리오 6: 집계 점검 — 같은 조건 수치 불일치 없음 ──
  r = await call('GET', '/api/cc8/diag?period=30d', null, user); assert.equal(r.status, 200);
  assert.deepEqual(r.body.rows.filter((x) => x.ok === false).map((x) => `${x.label}: ${x.values.map((v) => `${v.screen}=${v.value}`).join(', ')}`), [], '불일치 없음');

  // ── 시나리오 7: 백업에 1·2차 새 값 포함(법령 단계 지정값·내 화면 추가 위젯) ──
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const bk = await (await fetch(`http://${ST}/v0/b/${BUCKET}/o/${encodeURIComponent(r.body.path)}?alt=media`, { headers: { Authorization: `Firebase ${admin}` } })).json();
  const lawRow = bk.collections.records.find((x) => Number(x.id) === L.id); assert.equal(lawRow.data.lawStageManual, '심의 및 검토'); assert.match(lawRow.data.lawStageNote, /규제심사/);
  assert.ok(JSON.stringify(bk.extra.inspect.cc8_prefs).includes(add[0]), '내 화면 추가 위젯 백업');
  assert.ok(before, '지정 전 자동 분류 단계 있음');
});
