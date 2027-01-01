// 8.5단계 1차: G1 법령 진행 단계 직접 지정 · L1 업무지시 제출 첨부 묶음·담당자별 통계 · P1 내 화면 구성 간 위젯 섞기 — API·권한.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험85] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { unzipSync, strFromU8 } from 'fflate';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3399, BASE = `http://127.0.0.1:${PORT}`;
const BUCKET = 'demo-safety.appspot.com';
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const requireCjs = createRequire(import.meta.url);

test('8.5단계 1차: 법령 단계 지정·업무지시 첨부 묶음·담당자별 통계·위젯 섞기·권한', { skip, timeout: 600000 }, async (t) => {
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
  const raw = async (method, url, body, tok) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, type: r.headers.get('content-type') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
  const upload = (path, bytes, tok) => fetch(`http://${ST}/v0/b/${BUCKET}/o?name=${encodeURIComponent(path)}`, { method: 'POST', headers: { 'Content-Type': 'text/plain', Authorization: `Firebase ${tok}` }, body: bytes });
  const attach = async (recordId, name, text, tok) => {
    const p = (await call('POST', '/api/files/prepare', { recordId, files: [{ name, size: Buffer.byteLength(text) }] }, tok)).body.files[0];
    assert.ok(p && !p.rejected, JSON.stringify(p));
    assert.equal((await upload(p.path, text, tok)).status, 200);
    const cm = await call('POST', '/api/files/commit', { recordId, files: [{ id: p.id, path: p.path, name }] }, tok); assert.equal(cm.status, 200, JSON.stringify(cm.body));
    return p.id;
  };
  const today = kstToday();
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mk = async (type, data, tok = admin) => { const x = await call('POST', '/api/records', { type, force: true, data }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const A = (await mk('site', { name: '[시험85] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험85] 가상 석산 사업장', industry: '석산' })).id;
  for (const [email, role, siteIds] of [['p85user@example.com', 'user'], ['p85site@example.com', 'site', [A]], ['p85siteb@example.com', 'site', [B]], ['p85view@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험85] ${role}${siteIds ? siteIds[0] === A ? 'A' : 'B' : ''}`, password: 'p85pass1234', role, siteIds }, admin)).status, 200);
  }
  const [user, siteU, siteB, viewer] = await Promise.all(['p85user', 'p85site', 'p85siteb', 'p85view'].map((n) => signIn(`${n}@example.com`, 'p85pass1234')));
  const users = (await call('GET', '/api/users', null, admin)).body.users;
  const uidOf = (email) => users.find((u) => u.email === email).id;

  // ═════ G1 법령 진행 단계 직접 지정 ═════
  const L = await mk('law_change', { title: '[시험85] 가상 시행규칙 개정안', lawStatus: '입법예고', draftState: '정식 등록(담당자 확인)' });
  let r = await call('GET', `/api/cc8/law/${L.id}`, null, user); assert.equal(r.status, 200);
  assert.equal(r.body.stage.now, '입법예고'); assert.equal(r.body.stage.manual, ''); assert.equal(r.body.stage.canEdit, true); assert.ok(r.body.stage.options.includes('심의 및 검토'));
  assert.equal((await call('GET', `/api/cc8/law/${L.id}`, null, viewer)).body.stage.canEdit, false);
  assert.equal((await call('PUT', `/api/cc8/law/${L.id}/stage`, { stage: '심의 및 검토' }, user)).status, 400, '근거 없으면 거부');
  assert.equal((await call('PUT', `/api/cc8/law/${L.id}/stage`, { stage: '없는 단계', note: 'x' }, user)).status, 400);
  assert.equal((await call('PUT', `/api/cc8/law/${L.id}/stage`, { stage: '심의 및 검토', note: 'x' }, viewer)).status, 403, '조회 전용 불가');
  assert.equal((await call('PUT', `/api/cc8/law/${L.id}/stage`, { stage: '심의 및 검토', note: 'x' }, siteU)).status, 403, '사업장 계정 불가');
  assert.equal((await call('PUT', `/api/cc8/law/${L.id}/stage`, { stage: '심의 및 검토', note: 'x' })).status, 401);
  const info = await mk('info', { title: '[시험85] 가상 공지' });
  assert.equal((await call('PUT', `/api/cc8/law/${info.id}/stage`, { stage: '공포', note: 'x' }, user)).status, 404, '법령 변경만');
  r = await call('PUT', `/api/cc8/law/${L.id}/stage`, { stage: '심의 및 검토', note: '[시험85] 규제심사 진행 공고' }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.stage, '심의 및 검토');
  r = await call('GET', '/api/cc8/law', null, user);
  assert.equal(r.body.stages['심의 및 검토'], 1); assert.equal(r.body.stages['입법예고'], 0);
  const lrow = r.body.lists.reviewWait.find((x) => x.id === L.id); assert.equal(lrow.stageManual, true); assert.match(lrow.stageNote, /규제심사/);
  r = await call('GET', `/api/cc8/law/${L.id}`, null, user); assert.equal(r.body.stage.manual, '심의 및 검토'); assert.match(r.body.stage.by, /시험85/); assert.ok(r.body.stage.at);
  const hist = await call('GET', `/api/records/${L.id}/history`, null, admin); assert.equal(hist.status, 200);
  assert.ok(JSON.stringify(hist.body).includes('lawStageManual'), '변경 이력에 남음');
  r = await call('PUT', `/api/cc8/law/${L.id}/stage`, { stage: '' }, user); assert.equal(r.status, 200); assert.equal(r.body.stage, '입법예고', '해제 → 자동 분류');
  assert.equal((await call('GET', '/api/cc8/law', null, user)).body.stages['심의 및 검토'], 0);

  // ═════ L1 업무지시 첨부 묶음·담당자별 통계 ═════
  const O = await mk('task', { title: '[시험85] 동절기 점검표 제출', orderKind: '자료제출 요청', needDocs: '점검표', dueAt: addDays(today, 5) }, user);
  r = await call('POST', `/api/tasks/${O.id}/assign`, { mode: 'manual', siteIds: [A, B] }, user); assert.equal(r.status, 200);
  const recOf = async (id) => (await call('GET', '/api/records/sync', null, admin)).body.records.find((x) => x.id === id);
  const [k1, k2] = r.body.created; const kA = Number((await recOf(k1)).data.site) === A ? k1 : k2; const kB = kA === k1 ? k2 : k1;
  assert.equal((await call('PATCH', `/api/records/${kA}`, { data: { assignee: uidOf('p85user@example.com') } }, admin)).status, 200);
  const fA1 = await attach(kA, '점검표_A.txt', '[시험85] A 점검표 1차', siteU);
  const flow = async (id, body, tok) => { const x = await call('POST', `/api/tasks/${id}/flow`, body, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); };
  await flow(kA, { to: '접수' }, siteU); await flow(kA, { to: '조치결과 제출', result: '[시험85] 1차 제출', fileIds: [fA1] }, siteU);
  await flow(kA, { to: '보완 요청', note: '[시험85] 사진 보완' }, user);
  const fA2 = await attach(kA, '점검표_A.txt', '[시험85] A 점검표 2차(보완)', siteU);
  await flow(kA, { to: '조치결과 제출', result: '[시험85] 2차 제출', fileIds: [fA2] }, siteU);
  const fB = await attach(kB, '점검표_B.txt', '[시험85] B 점검표', siteB);
  const other = await attach(O.id, '공통_안내.txt', '[시험85] 본사 안내문', user); // 공통 업무 첨부는 사업장 제출 묶음에 넣지 않음

  r = await call('GET', `/api/cc8/orders/${O.id}/files`, null, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.total, 3); assert.deepEqual(r.body.sites.sort(), ['[시험85] 가상 레미콘 사업장', '[시험85] 가상 석산 사업장']);
  assert.deepEqual(r.body.files.filter((f) => f.taskId === kA).map((f) => f.version), [1, 2], '제출 판 표시');
  assert.equal(r.body.files.find((f) => f.id === fB).version, null, '제출 전 첨부는 판 없음');
  assert.ok(r.body.files.every((f) => !('path' in f)), '저장 경로는 내보내지 않음');
  assert.ok(r.body.zipMax > 0);
  assert.equal((await call('GET', `/api/cc8/orders/${O.id}/files`, null, siteU)).status, 403, '사업장 계정은 본사 관제 불가');
  assert.equal((await call('GET', `/api/cc8/orders/${O.id}/files`, null, viewer)).status, 200, '조회 전용은 볼 수 있음');
  let z = await raw('POST', `/api/cc8/orders/${O.id}/files/zip`, {}, user); assert.equal(z.status, 200); assert.match(z.type, /zip/);
  let ent = unzipSync(new Uint8Array(z.buf)); const names = Object.keys(ent);
  assert.ok(names.includes('처리현황.xlsx'), names.join(','));
  assert.equal(names.filter((n) => n.endsWith('.txt')).length, 3);
  assert.ok(names.some((n) => /레미콘.*\/제출1판_점검표_A\.txt$/.test(n)) && names.some((n) => /레미콘.*\/제출2판_점검표_A\.txt$/.test(n)), names.join(','));
  assert.equal(strFromU8(ent[names.find((n) => n.endsWith('제출2판_점검표_A.txt'))]), '[시험85] A 점검표 2차(보완)');
  assert.ok(!names.some((n) => n.includes('공통_안내')));
  z = await raw('POST', `/api/cc8/orders/${O.id}/files/zip`, { fileIds: [fB] }, user); assert.equal(z.status, 200);
  assert.deepEqual(Object.keys(unzipSync(new Uint8Array(z.buf))).filter((n) => n.endsWith('.txt')).length, 1, '선택 사업장만');
  assert.equal((await raw('POST', `/api/cc8/orders/${O.id}/files/zip`, { fileIds: [other] }, user)).status, 403, '이 지시 밖 파일 거부');
  assert.equal((await raw('POST', `/api/cc8/orders/${O.id}/files/zip`, {}, siteU)).status, 403);
  // 처리현황 Excel: 담당자·첨부 수·담당자별 시트
  const ExcelJS = requireCjs('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(ent['처리현황.xlsx'].buffer.slice(ent['처리현황.xlsx'].byteOffset, ent['처리현황.xlsx'].byteOffset + ent['처리현황.xlsx'].byteLength));
  assert.ok(wb.getWorksheet('담당자별')); const vals = JSON.stringify(wb.getWorksheet('처리현황').getSheetValues());
  assert.ok(vals.includes('업무 담당자') && vals.includes('[시험85] user') && vals.includes('미지정'), '담당자 열');
  // 담당자별 통계
  r = await call('GET', `/api/cc8/orders/${O.id}`, null, user);
  assert.equal(r.body.rows.find((x) => x.id === kA).assignee, '[시험85] user'); assert.equal(r.body.rows.find((x) => x.id === kB).assignee, '');
  assert.equal(r.body.rows.find((x) => x.id === kA).fileCount, 2, '제출 판에 연결된 파일 수');
  const by = Object.fromEntries(r.body.byAssignee.map((g) => [g.name, g]));
  assert.equal(by['[시험85] user'].total, 1); assert.equal(by['[시험85] user'].reviewWait, 1); assert.equal(by['담당자 미지정'].unsubmitted, 1);
  r = await call('GET', '/api/cc8/orders', null, user); assert.ok(r.body.byAssignee.some((g) => g.name === '[시험85] user' && g.orders === 1)); assert.match(r.body.byAssigneeNotice, /업무 담당자/);
  assert.ok(!JSON.stringify(r.body.byAssignee).includes('@example.com'), '통계에 이메일 없음');

  // ═════ P1 구성 간 위젯 섞기 ═════
  r = await call('GET', '/api/cc8/my/prefs', null, user);
  const hqMeta = r.body.presets.find((p) => p.k === 'hq'); assert.ok(hqMeta.mixable.some((w) => w.k === 'kpi')); assert.ok(!hqMeta.mixable.some((w) => w.k === 'system'), '관리자 전용 제외');
  assert.equal(r.body.extraMax, 8);
  r = await call('PUT', '/api/cc8/my/prefs', { preset: 'hq', widgets: { hq: { extra: ['kpi', 'system'], order: ['kpi'] } } }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.prefs.widgets.hq.extra, ['kpi']);
  r = await call('GET', '/api/cc8/my?preset=hq', null, user); assert.equal(r.status, 200);
  assert.equal(r.body.widgets[0].key, 'kpi'); assert.equal(r.body.widgets[0].extra, true); assert.ok(r.body.widgets[0].data && !r.body.widgets[0].data.error, JSON.stringify(r.body.widgets[0].data));
  assert.ok(!r.body.widgets.some((w) => w.key === 'system'));
  r = await call('GET', '/api/cc8/my/prefs', null, siteU); assert.deepEqual(r.body.presets.map((p) => p.mixable.length), [0], '사업장 계정은 섞을 구성이 없음');
  r = await call('PUT', '/api/cc8/my/prefs', { preset: 'site', widgets: { site: { extra: ['law', 'kpi'] } } }, siteU); assert.equal(r.status, 200); assert.deepEqual(r.body.prefs.widgets.site.extra, [], '다른 역할 위젯은 저장 안 됨');
  r = await call('PUT', '/api/cc8/my/prefs', { preset: 'admin', widgets: { admin: { extra: ['siteCompare', 'improve', 'law', 'orders', 'ra', 'eduPlan', 'report', 'insights', 'kpi'] } } }, admin); assert.equal(r.status, 400, '상한 초과');
  r = await call('PUT', '/api/cc8/my/prefs', { preset: 'admin', widgets: { admin: { extra: ['kpi', 'law'] } } }, admin); assert.equal(r.status, 200);
  r = await call('GET', '/api/cc8/my?preset=admin', null, admin); assert.ok(['kpi', 'law'].every((k) => r.body.widgets.some((w) => w.key === k && w.extra)));
});
