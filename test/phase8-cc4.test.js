// 8단계 4차: 8-K 연간 업무계획(회차·실적·업무 연결·일정 변경 반영·법정 주기 확정·다음 연도 초안) · 8-L 업무지시(진행상태 10종·기한 초과·일괄 확인·기한 변경·Excel·결과 보고·초안)
// · 8-M 경영진 보고(새 종류 5종·종합상황실 항목·전년 동기·이전 보고 미완료 진행결과·인쇄용 HTML·4:3 PPTX)·권한·백업.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험8] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3390, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const requireCjs = createRequire(import.meta.url);

test('8단계 4차: 연간 업무계획·업무지시 후속관리·경영진 종합보고·권한', { skip, timeout: 600000 }, async (t) => {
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
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${tok}` } }); return { status: r.status, type: r.headers.get('content-type') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
  const today = kstToday();
  const Y0 = Number(today.slice(0, 4)) - 1; // 지난해 계획(모든 회차가 지난 날짜)
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mk = async (type, data, tok = admin) => { const x = await call('POST', '/api/records', { type, force: true, data }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const A = (await mk('site', { name: '[시험8] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험8] 가상 석산 사업장', industry: '석산' })).id;
  for (const [email, role, siteIds] of [['p84user@example.com', 'user'], ['p84site@example.com', 'site', [A]], ['p84siteb@example.com', 'site', [B]], ['p84view@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험8] ${role}`, password: 'p8pass1234', role, siteIds }, admin)).status, 200);
  }
  const [user, siteU, siteB, viewer] = await Promise.all(['p84user', 'p84site', 'p84siteb', 'p84view'].map((n) => signIn(`${n}@example.com`, 'p8pass1234')));
  const recOf = async (id, tok = admin) => (await call('GET', '/api/records/sync', null, tok)).body.records.find((x) => x.id === id);

  // ═════ 8-K 연간 업무계획 ═════
  const P = { year: Y0, title: '[시험8] 월간 안전교육', category: '안전보건교육', cycle: '매월', startDate: `${Y0}-01-10`, dueDate: `${Y0}-01-15`, owner: '[시험8] 안전팀 담당', importance: '상', procedure: '계획→실시→기록', outputs: '교육일지', evidence: '서명부' };
  assert.equal((await call('POST', '/api/cc8/plan', { ...P, title: '' }, user)).status, 400);
  assert.equal((await call('POST', '/api/cc8/plan', { ...P, dueDate: `${Y0}-03-30` }, user)).status, 400, '매월 회차 기간 31일 초과');
  assert.equal((await call('POST', '/api/cc8/plan', P, viewer)).status, 403);
  assert.equal((await call('POST', '/api/cc8/plan', P, siteU)).status, 403);
  let r = await call('POST', '/api/cc8/plan', P, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const P1 = r.body.item.id; assert.equal(r.body.item.occCount, 12);
  r = await call('POST', '/api/cc8/plan', { year: Y0, title: '[시험8] 작업환경측정', category: '작업환경측정', cycle: '반기', legalCycle: true, startDate: `${Y0}-01-05`, dueDate: `${Y0}-01-31` }, user); assert.equal(r.status, 200);
  const P2 = r.body.item.id; assert.equal(r.body.item.cycleOk, false);
  r = await call('POST', '/api/cc8/plan', { year: Y0, title: '[시험8] A 특별점검', category: '사업장 안전점검', cycle: '1회', special: true, site: A, startDate: `${Y0}-06-01`, dueDate: `${Y0}-06-05` }, user); assert.equal(r.status, 200);
  const P3 = r.body.item.id;
  assert.equal((await call('POST', '/api/cc8/plan', { year: Y0, title: '[시험8] 수시 위험성평가', category: '위험성평가', cycle: '수시' }, user)).status, 200);

  // 보기: 연간표·월별·일일
  r = await call('GET', `/api/cc8/plan?year=${Y0}&view=year`, null, user); assert.equal(r.status, 200);
  assert.equal(r.body.grid.find((g) => g.category === '안전보건교육').months.filter((m) => m.total === 1).length, 12);
  assert.equal(r.body.summary.unconfirmed, 1); assert.equal(r.body.adhoc.length, 1, '수시 업무는 회차 없이 따로');
  r = await call('GET', `/api/cc8/plan?year=${Y0}&view=month&date=${Y0}-06-01&kind=special`, null, user); assert.deepEqual(r.body.rows.map((x) => x.id), [P3]);
  r = await call('GET', `/api/cc8/plan?year=${Y0}&view=day&date=${today}`, null, user);
  assert.ok(r.body.rows.length >= 12 && r.body.rows.every((x) => x.late && x.carry), '지난해 미완료 회차는 일일 목록에 기한 초과로');

  // 회차 실적: 완료일 필수·미래 불가·보류/해당 없음 사유 필수
  assert.equal((await call('PUT', `/api/cc8/plan/${P1}/occ`, { key: `${Y0}-01-10`, status: '완료' }, user)).status, 400);
  assert.equal((await call('PUT', `/api/cc8/plan/${P1}/occ`, { key: `${Y0}-01-10`, status: '완료', doneAt: addDays(today, 1) }, user)).status, 400);
  assert.equal((await call('PUT', `/api/cc8/plan/${P1}/occ`, { key: `${Y0}-01-11`, status: '완료', doneAt: `${Y0}-01-12` }, user)).status, 400, '없는 회차');
  r = await call('PUT', `/api/cc8/plan/${P1}/occ`, { key: `${Y0}-01-10`, status: '완료', doneAt: `${Y0}-01-20` }, user); assert.equal(r.status, 200); assert.equal(r.body.state.lateDone, true);
  assert.equal((await call('PUT', `/api/cc8/plan/${P1}/occ`, { key: `${Y0}-03-10`, status: '해당 없음' }, user)).status, 400);
  assert.equal((await call('PUT', `/api/cc8/plan/${P1}/occ`, { key: `${Y0}-03-10`, status: '해당 없음', note: '[시험8] 휴지 기간' }, user)).status, 200);
  assert.equal((await call('PUT', `/api/cc8/plan/${P1}/occ`, { key: `${Y0}-04-10`, status: '완료', doneAt: `${Y0}-04-12` }, viewer)).status, 403);

  // 회차 → 업무 연결, 법정 주기 확정 전 차단
  r = await call('POST', `/api/cc8/plan/${P1}/task`, { key: `${Y0}-02-10` }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const TK = r.body.task.id;
  r = await call('POST', `/api/cc8/plan/${P1}/task`, { key: `${Y0}-02-10` }, user); assert.equal(r.body.existed, true, '같은 회차는 한 번만');
  let tk = await recOf(TK); assert.equal(tk.data.dueAt, `${Y0}-02-15`); assert.equal(tk.data.planRef, `${P1}|${Y0}-02-10`);
  assert.equal((await call('POST', `/api/cc8/plan/${P2}/task`, { key: `${Y0}-01-05` }, user)).status, 409, '법정 주기 확정 전');
  assert.equal((await call('PUT', `/api/cc8/plan/${P2}/confirm-cycle`, { basis: 'x' }, user)).status, 403);
  assert.equal((await call('PUT', `/api/cc8/plan/${P2}/confirm-cycle`, {}, admin)).status, 400, '근거 필수');
  assert.equal((await call('PUT', `/api/cc8/plan/${P2}/confirm-cycle`, { basis: '[시험8] 사내 기준 확인' }, admin)).status, 200);
  assert.equal((await call('POST', `/api/cc8/plan/${P2}/task`, { key: `${Y0}-01-05` }, user)).status, 200);
  // 일정 변경 → 회차 기록·연결 업무 일정 함께 이동, 법정 주기 업무는 재확정 필요
  r = await call('PUT', `/api/cc8/plan/${P1}`, { startDate: `${Y0}-01-12`, dueDate: `${Y0}-01-17`, reason: '[시험8] 교육장 일정' }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.synced.length, 1, JSON.stringify(r.body.synced)); tk = await recOf(TK); assert.equal(tk.data.dueAt, `${Y0}-02-17`, '연결 업무 기한도 이동(캘린더 반영)'); assert.equal(tk.data.planRef, `${P1}|${Y0}-02-12`);
  assert.equal(r.body.item.occ[`${Y0}-01-12`].status, '완료', '회차 기록도 순서대로 이동'); assert.equal(r.body.item.revisions.length, 3, '실적 기록 2 + 일정 변경 1'); assert.match(r.body.item.revisions[2].reason, /교육장 일정/);
  r = await call('PUT', `/api/cc8/plan/${P2}`, { dueDate: `${Y0}-02-10` }, user); assert.equal(r.body.reconfirm, true); assert.equal(r.body.item.cycleOk, false);
  // 연결 업무 완료 → 회차 완료(연결 업무 기준)
  assert.equal((await call('PATCH', `/api/records/${TK}`, { data: { status: '완료', doneAt: `${Y0}-02-16` } }, user)).status, 200);
  r = await call('GET', `/api/cc8/plan?year=${Y0}&view=month&date=${Y0}-02-20`, null, user);
  const feb = r.body.rows.find((x) => x.id === P1); assert.equal(feb.state, '완료'); assert.equal(feb.source, '연결 업무 완료');

  // 계획 대비 실적·다음 연도 초안
  r = await call('GET', `/api/cc8/plan/compare?year=${Y0}`, null, user);
  const c1 = r.body.rows.find((x) => x.id === P1); assert.equal(c1.planned, 11); assert.equal(c1.done, 2); assert.equal(c1.lateDone, 1); assert.ok(c1.advice.some((x) => /미완료/.test(x)));
  assert.ok(r.body.rows.find((x) => x.id === P2).advice.some((x) => /법정 주기 확정 필요/.test(x)));
  r = await call('POST', '/api/cc8/plan/next-year', { year: Y0 }, user); assert.equal(r.body.preview, true); assert.equal(r.body.drafts.length, 3, '특별업무 제외'); assert.equal(r.body.create, 3);
  assert.equal((await call('POST', '/api/cc8/plan/next-year', { year: Y0, preview: false }, viewer)).status, 403);
  r = await call('POST', '/api/cc8/plan/next-year', { year: Y0, preview: false }, user); assert.equal(r.body.created, 3);
  r = await call('POST', '/api/cc8/plan/next-year', { year: Y0, preview: false }, user); assert.equal(r.body.created, 0, '두 번 실행해도 중복 없음'); assert.equal(r.body.skipped, 3);
  r = await call('GET', `/api/cc8/plan?year=${Y0 + 1}&view=year`, null, user);
  assert.equal(r.body.items.length, 3); assert.ok(r.body.items.every((x) => x.draft)); assert.equal(r.body.summary.draft, 3);
  const D1 = r.body.items.find((x) => x.title === P.title); assert.equal(D1.startDate, `${Y0 + 1}-01-12`); assert.ok(D1.advice.length > 0);
  assert.equal((await call('POST', `/api/cc8/plan/${D1.id}/task`, { key: D1.startDate }, user)).status, 409, '초안으로는 업무를 만들지 않음');
  assert.equal(r.body.items.find((x) => x.legalCycle).cycleOk, false, '다음 연도 법정 주기는 다시 확정');

  // 권한: 사업장 계정은 자기 사업장 계획만
  r = await call('GET', `/api/cc8/plan?year=${Y0}`, null, siteU); assert.equal(r.status, 200); assert.deepEqual(r.body.items.map((x) => x.id), [P3]); assert.equal(r.body.canEdit, false);
  r = await call('GET', `/api/cc8/plan?year=${Y0}`, null, siteB); assert.equal(r.body.items.length, 0);
  assert.equal((await call('PUT', `/api/cc8/plan/${P3}`, { title: 'x' }, siteU)).status, 403);
  assert.equal((await call('GET', `/api/cc8/plan?year=${Y0}`, null, viewer)).status, 200);
  assert.equal((await call('DELETE', `/api/cc8/plan/${P3}`, { reason: '[시험8]' }, user)).status, 200);
  r = await call('GET', `/api/cc8/plan?year=${Y0}`, null, siteU); assert.equal(r.body.items.length, 0, '삭제 표시 후 숨김');

  // ═════ 8-L 업무지시 ═════
  const O = await mk('task', { title: '[시험8] 사업장 점검표 제출', orderKind: '자료제출 요청', background: '[시험8] 동절기 점검', details: '[시험8] 점검표 작성', needDocs: '점검표', submitForm: '[시험8] 첨부 양식', mustCheck: '[시험8] 사진 2장', dueAt: addDays(today, -1), status: '미착수' }, user);
  r = await call('POST', `/api/tasks/${O.id}/assign`, { mode: 'manual', siteIds: [A, B] }, user); assert.equal(r.status, 200); assert.equal(r.body.created.length, 2);
  const [kidA, kidB] = [r.body.created[0], r.body.created[1]];
  const kA = Number((await recOf(kidA)).data.site) === A ? kidA : kidB; const kB = kA === kidA ? kidB : kidA;
  assert.equal((await recOf(kA)).data.orderKind, '자료제출 요청', '지시 유형도 사업장 업무에 반영');
  r = await call('GET', '/api/cc8/orders', null, user); assert.equal(r.status, 200);
  let ord = r.body.orders.find((x) => x.id === O.id); assert.equal(ord.summary.total, 2); assert.equal(ord.summary.unconfirmed, 2); assert.equal(ord.summary.late, 2);
  assert.equal((await call('GET', '/api/cc8/orders', null, siteU)).status, 403, '업무지시 관제는 본사 화면');
  assert.equal((await call('GET', `/api/cc8/orders/${O.id}`, null, siteU)).status, 403);
  assert.equal((await call('GET', '/api/cc8/orders', null, viewer)).status, 200);
  // 사업장 이행: A 접수→제출→보완요청→재제출, B 접수
  const flow = async (id, body, tok) => { const x = await call('POST', `/api/tasks/${id}/flow`, body, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); };
  await flow(kA, { to: '접수' }, siteU); await flow(kA, { to: '조치결과 제출', result: '[시험8] 1차 제출' }, siteU);
  await flow(kA, { to: '보완 요청', note: '[시험8] 사진 보완' }, user); await flow(kA, { to: '조치결과 제출', result: '[시험8] 2차 제출' }, siteU);
  await flow(kB, { to: '접수' }, siteB);
  r = await call('GET', `/api/cc8/orders/${O.id}`, null, user); assert.equal(r.status, 200);
  const rA = r.body.rows.find((x) => x.id === kA); const rB = r.body.rows.find((x) => x.id === kB);
  assert.equal(rA.state, '재제출'); assert.equal(rA.versions, 2); assert.equal(rA.submissions[1].result, '[시험8] 2차 제출'); assert.ok(rA.reviews.some((x) => x.to === '보완 요청' && /사진 보완/.test(x.note)));
  assert.equal(rB.state, '확인'); assert.equal(rB.late, true, '기한 초과는 상태와 따로');
  assert.equal((await call('GET', `/api/cc8/orders/${O.id}?filter=unconfirmed`, null, user)).body.rows.length, 0);
  assert.deepEqual((await call('GET', `/api/cc8/orders/${O.id}?filter=unsubmitted`, null, user)).body.rows.map((x) => x.id), [kB]);
  assert.deepEqual((await call('GET', `/api/cc8/orders/${O.id}?filter=review`, null, user)).body.rows.map((x) => x.id), [kA]);
  // 제출자료 일괄 확인 → 검토 중, 최종 완료
  assert.equal((await call('POST', `/api/cc8/orders/${O.id}/review-all`, {}, viewer)).status, 403);
  r = await call('POST', `/api/cc8/orders/${O.id}/review-all`, {}, user); assert.equal(r.body.moved, 1);
  await flow(kA, { to: '최종 완료', note: '[시험8] 확인' }, user);
  r = await call('GET', `/api/cc8/orders/${O.id}`, null, user); assert.equal(r.body.rows.find((x) => x.id === kA).state, '완료'); assert.equal(r.body.summary.late, 1); assert.equal(r.body.summary.rate, 50);
  // 기한 변경(사유 필수·선택 사업장)
  assert.equal((await call('PUT', `/api/cc8/orders/${O.id}/due`, { dueAt: addDays(today, 7) }, user)).status, 400);
  assert.equal((await call('PUT', `/api/cc8/orders/${O.id}/due`, { dueAt: addDays(today, 7), reason: 'x' }, viewer)).status, 403);
  r = await call('PUT', `/api/cc8/orders/${O.id}/due`, { dueAt: addDays(today, 7), reason: '[시험8] 장비 점검 일정', siteIds: [B] }, user); assert.equal(r.status, 200); assert.equal(r.body.changed, 1);
  r = await call('GET', `/api/cc8/orders/${O.id}`, null, user); assert.equal(r.body.summary.late, 0); assert.equal((await recOf(O.id)).data.dueAt, addDays(today, -1), '선택 변경은 공통 업무 기한을 바꾸지 않음');
  // Excel·결과 보고·초안
  let f = await raw(`/api/cc8/orders/${O.id}/xlsx`, user); assert.equal(f.status, 200); assert.match(f.type, /spreadsheetml/);
  const ExcelJS = requireCjs('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(f.buf);
  const vals = []; wb.getWorksheet('처리현황').eachRow((row) => vals.push(row.values.slice(1).join('|')));
  assert.ok(vals.some((v) => v.includes('[시험8] 가상 레미콘 사업장') && v.includes('완료'))); assert.ok(vals.some((v) => v.includes('확인')));
  let subs = 0; wb.getWorksheet('제출 이력').eachRow((row, n) => { if (n > 1) subs++; }); assert.equal(subs, 2, '제출 판 2개 보존');
  f = await raw(`/api/cc8/orders/${O.id}/report`, user); assert.equal(f.status, 200); assert.match(f.type, /text\/html/);
  const html = f.buf.toString('utf8'); assert.match(html, /처리결과 종합보고서/); assert.ok(!/<script/i.test(html)); assert.match(html, /완료율 50%/);
  for (const k of ['guide', 'coop', 'submit', 'special', 'remind', 'result']) { r = await call('POST', `/api/cc8/orders/${O.id}/draft`, { kind: k }, user); assert.equal(r.status, 200, k); assert.match(r.body.notice, /발송하지 않습니다/); }
  r = await call('POST', `/api/cc8/orders/${O.id}/draft`, { kind: 'remind' }, user); assert.match(r.body.text, /석산/); assert.ok(!/레미콘/.test(r.body.text.split('대상 사업장')[1] || ''), '미제출 사업장만');
  r = await call('POST', `/api/cc8/orders/${O.id}/draft`, { kind: 'result' }, user); assert.match(r.body.text, /완료 1/);
  assert.equal((await call('POST', `/api/cc8/orders/${O.id}/draft`, { kind: 'x' }, user)).status, 400);
  assert.equal((await call('POST', `/api/cc8/orders/${O.id}/draft`, { kind: 'guide' }, viewer)).status, 403);
  assert.equal((await call('GET', `/api/cc8/orders/${kA}`, null, user)).status, 404, '사업장별 업무는 지시 단위가 아님');

  // ═════ 8-M 경영진 종합보고 ═════
  r = await call('GET', '/api/execreport/config', null, user); assert.equal(Object.keys(r.body.kinds).length, 21);
  for (const k of ['사업장별 성과분석', '안전보건목표 달성현황', '주요 미해결 위험요인 보고', '개선조치 추진실적', '다음 연도 업무계획']) assert.ok(r.body.kinds[k], k);
  assert.equal(r.body.items.find((i) => i.key === 'cc_goals').enabled, false, '기존 월간 보고 구성은 그대로');
  // 다음 연도 업무계획 보고: 지난해 계획 대비 실적 + 올해(다음 연도) 계획 초안
  r = await call('POST', '/api/execreports', { kind: '다음 연도 업무계획', from: `${Y0}-01-01`, to: `${Y0}-12-31` }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  let it = Object.fromEntries(r.body.content.items.map((x) => [x.key, x]));
  assert.ok(it.cc_plan.list.rows.some((x) => x[1] === P.title)); assert.ok(it.cc_plan.list.rows.some((x) => x[0] === '합계'));
  assert.equal(it.cc_nextplan.list.rows.length, 3); assert.ok(it.cc_nextplan.list.rows.every((x) => /초안/.test(x[6])));
  assert.match(it.cc_goals.list.empty, /목표 없음/); assert.match(it.cc_edu.list.empty, /계획 미등록/);
  // 목표 달성현황: 전년 동기 비교(전년에 자료가 없으면 0이 아니라 '자료 없음')
  r = await call('POST', '/api/execreports', { kind: '안전보건목표 달성현황', from: addDays(today, -30), to: today }, user); assert.equal(r.status, 200);
  it = Object.fromEntries(r.body.content.items.map((x) => [x.key, x]));
  assert.ok(it.yoy.list.rows.length > 0); assert.ok(it.yoy.list.rows.every((x) => /자료 없음|데이터 없음/.test(x[2])), '전년 동기 자료 없음을 0으로 쓰지 않음');
  // 사업장별 성과·미해결 위험요인
  r = await call('POST', '/api/execreports', { kind: '사업장별 성과분석', from: addDays(today, -30), to: today }, user); assert.equal(r.status, 200);
  it = Object.fromEntries(r.body.content.items.map((x) => [x.key, x]));
  assert.equal(it.cc_siteperf.list.rows.length, 2); assert.ok(it.cc_siteperf.list.rows.every((x) => x[5] === '자료 없음' && x[7] === '점검 없음'), '점검 없는 사업장을 좋게 평가하지 않음');
  assert.match(it.cc_improve.list.empty, /자료 없음/);
  r = await call('POST', '/api/execreports', { kind: '주요 미해결 위험요인 보고', from: addDays(today, -30), to: today }, user); assert.equal(r.status, 200);
  assert.ok(r.body.content.items.find((x) => x.key === 'cc_risks').list, '조기경보 연결');
  // 이전 보고 미완료 업무의 진행결과
  const X = await mk('task', { title: '[시험8] 개선 지연 업무', dueAt: addDays(today, -3), status: '진행 중' }, user);
  r = await call('POST', '/api/execreports', { kind: '개선조치 추진실적', from: addDays(today, -7), to: addDays(today, -1) }, user); assert.equal(r.status, 200);
  const R1 = r.body.record; assert.ok(r.body.content.items.find((x) => x.key === 'overdue').list.rows.some((x) => x[1] === X.data.title));
  assert.equal((await call('PATCH', `/api/records/${X.id}`, { data: { status: '완료', doneAt: today } }, user)).status, 200);
  r = await call('POST', '/api/execreports', { kind: '개선조치 추진실적', from: today, to: today }, user); assert.equal(r.status, 200);
  const carry = r.body.content.items.find((x) => x.key === 'carry').list;
  const cr = carry.rows.find((x) => x[2] === X.data.title); assert.ok(cr, JSON.stringify(carry)); assert.equal(cr[4], '완료'); assert.match(cr[0], new RegExp(R1.code));
  const R2 = r.body.record.id;
  // 출력: 인쇄용 HTML, 4:3 PPTX
  f = await raw(`/api/execreports/${R2}/out?format=html&mode=detail`, user); assert.equal(f.status, 200); assert.match(f.type, /text\/html/);
  const h2 = f.buf.toString('utf8'); assert.match(h2, /개선조치 추진실적/); assert.match(h2, /이전 보고 미완료 업무의 진행결과/); assert.ok(!/<script/i.test(h2));
  f = await raw(`/api/execreports/${R2}/out?format=pptx&mode=ppt3&ratio=4:3`, user); assert.equal(f.status, 200);
  const JSZip = requireCjs('jszip'); let z = await JSZip.loadAsync(f.buf); let pres = await z.file('ppt/presentation.xml').async('string');
  assert.match(pres, /sldSz cx="9144000" cy="6858000"/, '4:3 슬라이드');
  f = await raw(`/api/execreports/${R2}/out?format=pptx&mode=ppt3`, user); z = await JSZip.loadAsync(f.buf); pres = await z.file('ppt/presentation.xml').async('string');
  assert.match(pres, /sldSz cx="12192000" cy="6858000"/, '기본 16:9');
  assert.equal((await raw(`/api/execreports/${R2}/out?format=pptx&mode=ppt3&ratio=5:4`, user)).status, 400);
  f = await raw(`/api/execreports/${R2}/out?format=html&mode=ppt1`, user); assert.equal(f.status, 200);
  // 확정 후에도 작성 당시 목록 보존(다시 집계 차단)
  assert.equal((await call('POST', `/api/execreports/${R2}/finalize`, { confirmMissing: true }, user)).status, 200);
  assert.equal((await call('POST', `/api/execreports/${R2}/regenerate`, {}, user)).status, 409);
  r = await call('GET', `/api/execreports/${R2}/content`, null, user); assert.equal(r.body.content.items.find((x) => x.key === 'carry').list.rows.length, carry.rows.length);
  assert.equal((await call('POST', '/api/execreports', { kind: '사업장별 성과분석', from: addDays(today, -30), to: today }, siteU)).status, 403);

  // 백업에 계획 포함
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const bk = await (await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(r.body.path)}?alt=media`, { headers: { Authorization: `Firebase ${admin}` } })).json();
  assert.equal(bk.extra.inspect.cc8_plan.length, 7, '삭제 표시 계획 포함');
  assert.equal((await call('GET', '/api/cc8/plan', null, null)).status, 401);
});
