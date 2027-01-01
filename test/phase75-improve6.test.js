// 7.5단계 6차(Q·R·S): AI 비교 정확성 관리(최초 결과 보존·담당자 수정·오류신고·평가자료 기준·버전별 집계),
// 비교 사용량·운영비(재사용·중복 요청 차단·기능별 기록·다운로드량·예상·모의 계산·예산), 보안(역할 전수·직접 접근 규칙·백업 포함·사용 중지 계정).
// Gemini는 로컬 모의 서버만 사용한다(에뮬레이터 demo-safety 전용, 실행 시 자료를 지운다. 운영 금지).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3380, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function makeJpeg(w, h, seed = 0) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r = 140 + seed * 9, g = 150, b = 160 - seed * 7;
    if (y > h * 0.3 && y < h * 0.36 && (x < w * 0.4 || x > w * 0.6 || seed % 2 === 0)) { r = 240; g = 200; b = 20; }
    if ((x + y + seed) % 9 === 0) { r -= 40; g -= 40; b -= 40; }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return jpeg.encode({ data, width: w, height: h }, 85).data;
}

test('7.5 6차: AI 비교 정확성·비교 사용량·보안 전수', { skip, timeout: 600000 }, async (t) => {
  const calls = [];
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', async () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      calls.push(b);
      const isCmp = b.includes('사진 순서: 개선 전');
      if (isCmp) await new Promise((r) => setTimeout(r, 500)); // 동시 요청 시험용 지연
      const out = isCmp
        ? { status: 'remain', sameTarget: 'same', sameTargetNote: '', beforeFacts: ['[모의] 난간 중앙 틈'], afterFacts: ['[모의] 틈 일부 남음'], changes: ['[모의] 일부 연결'], improved: [], remaining: ['[모의] 난간 틈 일부'], newHazards: [], improvedAreas: [], fieldChecks: ['[모의] 고정 상태'], recommendations: [], basis: '[모의]', cannotJudge: [] }
        : { sceneFacts: ['[모의] 노란 난간 중앙에 틈'], hazards: [{ name: '[모의] 난간 중앙 틈', category: '안전난간 상태', fact: '난간 가운데가 끊겨 있음', priority: 'high', improvement: '난간 연결', box_2d: [290, 400, 350, 600], confidence: 0.7 }], goods: [], cannotJudge: [] };
      rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 80 } }));
    });
  });
  await new Promise((r) => gem.listen(0, '127.0.0.1', r));
  t.after(() => gem.close());

  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const idp = async (op, body) => (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${op}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, returnSecureToken: true }) })).json();
  const signIn = async (email, password) => (await idp('signInWithPassword', { email, password })).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} }); return { status: r.status, type: r.headers.get('content-type') || '', cache: r.headers.get('cache-control') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
  const postFile = async (url, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'f.jpg'); fd.append('thumb', new Blob([makeJpeg(160, 120)], { type: 'image/jpeg' }), 't.jpg');
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const fsDoc = async (path) => (await (await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })).json()).fields;
  const today = kstToday();

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mkSite = async (name) => (await call('POST', '/api/records', { type: 'site', force: true, data: { name, industry: '레미콘' } }, admin)).body.record.id;
  const site1 = await mkSite('[DEMO] 가상 레미콘 1공장'); const site2 = await mkSite('[DEMO] 가상 레미콘 2공장');
  for (const [email, name, role, siteIds] of [['p756user@example.com', '[시험76] 담당자', 'user'], ['p756user2@example.com', '[시험76] 담당자2', 'user'], ['p756view@example.com', '[시험76] 조회', 'viewer'], ['p756site@example.com', '[시험76] 사업장1', 'site', [site1]], ['p756site2@example.com', '[시험76] 사업장2', 'site', [site2]]]) {
    assert.equal((await call('POST', '/api/users', { email, name, password: 'p76pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, viewer, siteU, siteU2] = await Promise.all(['p756user', 'p756view', 'p756site', 'p756site2'].map((n) => signIn(`${n}@example.com`, 'p76pass123')));
  const u2 = await idp('signInWithPassword', { email: 'p756user2@example.com', password: 'p76pass123' }); const user2 = u2.idToken;
  const mem = await idp('signUp', { email: 'q76_member@id.safety-intelligence.invalid', password: 'pass1234q' }); assert.equal((await call('GET', '/api/me', null, mem.idToken)).status, 200); const member = mem.idToken;
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true, userDaily: 40 }, admin)).status, 200);

  const mk = async (tok, data, seed) => {
    const ins = (await call('POST', '/api/inspect', { scope: 'site', industry: '레미콘', area: '플랜트', equipment: '건조기', process: '배합', ...data }, tok)).body.inspection; assert.ok(ins?.id);
    const up = await postFile(`/api/inspect/${ins.id}/photos`, makeJpeg(800, 600, seed), tok, { name: `사진${seed}` }); assert.equal(up.status, 200, JSON.stringify(up.body));
    await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, tok);
    assert.equal((await call('POST', `/api/inspect/photos/${up.body.photo.id}/analyze`, { consent: true }, tok)).status, 200);
    const ph = (await call('GET', `/api/inspect/${ins.id}`, null, tok)).body.photos[0];
    return { ins, ph, hid: ph.hazards.find((h) => h.priority === 'high').hid };
  };
  const iA = await mk(user, { title: '[시험76] 1공장 점검', date: addDays(today, -10), site: site1 }, 1);
  const iB = await mk(admin, { title: '[시험76] 2공장 점검', date: addDays(today, -6), site: site2 }, 2);
  const impA = (await call('POST', '/api/improve', { photoId: iA.ph.id, hid: iA.hid, dueAt: addDays(today, 5) }, user)).body.item.id;
  const impB = (await call('POST', '/api/improve', { photoId: iB.ph.id, hid: iB.hid, dueAt: addDays(today, 5) }, admin)).body.item.id;
  const afA = await postFile(`/api/improve/${impA}/after`, makeJpeg(1000, 750, 4), user, { name: '개선 후', stage: '개선 후' }); assert.equal(afA.status, 200, JSON.stringify(afA.body)); const aidA = afA.body.photo.id;
  const afB = await postFile(`/api/improve/${impB}/after`, makeJpeg(1000, 750, 5), admin, { name: '개선 후', stage: '개선 후' }); assert.equal(afB.status, 200); // impB 개선 후 사진은 개인정보 확인 전으로 둔다
  assert.equal((await call('POST', `/api/improve/${impA}/after/${aidA}/privacy-ok`, {}, user)).status, 200);

  // ── Q: 메타·AI 비교 전에는 품질 기록 없음 ──
  let r = await call('GET', '/api/imp6/meta', null, user); assert.equal(r.status, 200); assert.equal(r.body.cases.length, 15); assert.match(r.body.notice, /학습되거나 바뀌지 않습니다/); assert.equal(r.body.staff, true);
  assert.equal((await call('GET', `/api/imp6/qa/${impA}`, null, user)).status, 404, 'AI 비교 전');
  assert.equal((await call('PUT', `/api/imp6/qa/${impA}`, { status: 'remain' }, user)).status, 409);

  // ── R: 실행 전 예상(호출 없음) — impA 새 호출 1, impB 개인정보 확인 전 차단 ──
  calls.length = 0;
  r = await call('GET', `/api/imp6/estimate?ids=${impA},${impB},nope`, null, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual({ call: r.body.call, reuse: r.body.reuse, blocked: r.body.blocked.length, skipped: r.body.skipped }, { call: 1, reuse: 0, blocked: 1, skipped: 1 }, '없는 번호 제외, impB 개인정보 확인 전 차단');
  r = await call('GET', `/api/imp6/estimate?ids=${impA},${impB}`, null, admin); assert.equal(r.body.call, 1); assert.equal(r.body.blocked.length, 1); assert.match(r.body.blocked[0].why, /개인정보/);
  assert.ok(r.body.sendBytes > 0); assert.equal(calls.length, 0, '예상은 AI를 호출하지 않음');
  assert.equal((await call('GET', `/api/imp6/estimate?ids=${impA}`, null, viewer)).status, 403);
  assert.equal((await call('GET', `/api/imp6/estimate?ids=${impA}`, null, siteU2)).status, 404, '다른 사업장 개선은 예상에서도 제외');

  // ── R: 같은 개선의 동시 비교 요청 → 하나만 실행(중복 요청·중복 차감 방지) ──
  const used0 = (await call('GET', '/api/inspect/meta', null, user)).body.ai.mine.used;
  const [c1, c2] = await Promise.all([call('POST', `/api/improve/${impA}/compare`, { consent: true }, user), new Promise((res) => setTimeout(res, 100)).then(() => call('POST', `/api/improve/${impA}/compare`, { consent: true }, user))]);
  assert.deepEqual([c1.status, c2.status].sort(), [200, 409], `동시 요청 ${c1.status}/${c2.status}`);
  const used1 = (await call('GET', '/api/inspect/meta', null, user)).body.ai.mine.used; assert.equal(used1, used0 + 1, '한 번만 차감');
  let item = (c1.status === 200 ? c1 : c2).body.item;
  assert.equal(item.aiFirst.status, 'remain'); assert.equal(item.compareRuns.length, 1); assert.equal(item.compareRuns[0].promptVer, 'c75-1'); assert.equal(item.compareRuns[0].mock, true);
  // 같은 사진 조합 다시 비교 → 저장 결과 재사용(호출·차감 없음), 재분석 기록 추가, 최초 결과 보존
  calls.length = 0;
  r = await call('POST', `/api/improve/${impA}/compare`, { consent: true }, siteU); assert.equal(r.status, 200); assert.equal(r.body.cached, true); assert.equal(calls.length, 0);
  assert.equal(r.body.item.compareRuns.length, 2); assert.equal(r.body.item.compareRuns[1].cached, true); assert.equal(r.body.item.aiFirst.at, item.aiFirst.at, '최초 결과 그대로');
  assert.equal((await call('GET', '/api/inspect/meta', null, user)).body.ai.mine.used, used1);
  r = await call('GET', `/api/imp6/estimate?ids=${impA}`, null, user); assert.deepEqual({ call: r.body.call, reuse: r.body.reuse }, { call: 0, reuse: 1 }, '같은 조합·같은 지침 → 재사용 예상');

  // ── Q: 담당자 수정 기록(본사 담당자만) — AI 결과는 바뀌지 않음 ──
  r = await call('GET', `/api/imp6/qa/${impA}`, null, siteU); assert.equal(r.status, 200); assert.equal(r.body.item.canQa, false); assert.equal(r.body.item.canReport, true);
  assert.equal((await call('GET', `/api/imp6/qa/${impA}`, null, siteU2)).status, 404, '다른 사업장');
  assert.equal((await call('PUT', `/api/imp6/qa/${impA}`, { status: 'remain' }, siteU)).status, 403, '사업장 계정 수정 불가');
  assert.equal((await call('PUT', `/api/imp6/qa/${impA}`, { status: 'remain' }, viewer)).status, 403);
  assert.equal((await call('PUT', `/api/imp6/qa/${impA}`, { status: 'remain', verified: true }, user)).status, 400, '평가자료는 근거 필요');
  assert.equal((await call('PUT', `/api/imp6/qa/${impA}`, { status: 'field', verified: true, verifyBasis: 'x' }, user)).status, 400, '판단 보류는 평가자료 아님');
  r = await call('PUT', `/api/imp6/qa/${impA}`, { status: 'partial', falsePositives: [], misses: ['[시험76] 고정 볼트 풀림 누락'], markFixes: [{ label: '난간 틈 위치', box: [280, 380, 360, 620] }], lawFixes: '[시험76] 법령 연결 없음 확인', opinion: '[시험76] 일부 개선' }, user);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.item.qa.status, 'partial'); assert.equal(r.body.item.qa.markFixes[0].box.length, 4);
  r = await call('PUT', `/api/imp6/qa/${impA}`, { status: 'remain', misses: ['[시험76] 고정 볼트 풀림 누락'], verified: true, verifyBasis: '[시험76] 현장 직접 확인' }, user);
  assert.equal(r.body.item.qaHistory.length, 1, '이전 수정 요약 보존'); assert.equal(r.body.item.qaHistory[0].status, 'partial');
  const det = (await call('GET', `/api/improve/${impA}`, null, user)).body.item;
  assert.equal(det.aiOriginal.status, 'remain'); assert.equal(det.compare.status, 'remain', 'AI 결과 그대로'); assert.equal(det.state, item.state, '수정 기록은 상태를 바꾸지 않음');
  assert.ok(det.history.some((h) => /AI 결과 수정 기록\(평가자료 지정\)/.test(h.act)));

  // ── Q: 오류신고(사업장 계정 가능) · 처리(본사 담당자) ──
  assert.equal((await call('POST', `/api/imp6/qa/${impA}/reports`, { kind: '누락(있는 위험을 못 찾음)', text: 'x' }, viewer)).status, 403);
  assert.equal((await call('POST', `/api/imp6/qa/${impA}/reports`, { kind: '누락(있는 위험을 못 찾음)', text: 'x' }, siteU2)).status, 404);
  assert.equal((await call('POST', `/api/imp6/qa/${impA}/reports`, { kind: '없는 종류', text: 'x' }, siteU)).status, 400);
  r = await call('POST', `/api/imp6/qa/${impA}/reports`, { kind: '위치표시 오류', text: '[시험76] 표시가 난간 아래쪽' }, siteU); assert.equal(r.status, 201); const rid = r.body.item.reports[0].id; assert.equal(r.body.item.reports[0].state, '접수');
  assert.equal((await call('POST', `/api/imp6/qa/${impA}/reports`, { kind: '기타', text: '[시험76] 담당자2 신고' }, user2)).status, 201);
  assert.equal((await call('PATCH', `/api/imp6/qa/${impA}/reports/${rid}`, { state: '반영(지침 개선 자료)' }, siteU)).status, 403);
  assert.equal((await call('PATCH', `/api/imp6/qa/${impA}/reports/${rid}`, { state: '없는 상태' }, user)).status, 400);
  r = await call('PATCH', `/api/imp6/qa/${impA}/reports/${rid}`, { state: '반영(지침 개선 자료)', note: '[시험76] 다음 지침에 반영 검토' }, user); assert.equal(r.status, 200); assert.equal(r.body.item.reports.find((x) => x.id === rid).doneByName, '[시험76] 담당자');

  // ── Q: 집계 — 평가자료 1건 < 기준 20건 → 수치 없음, 기준을 낮추면 계산 ──
  r = await call('GET', '/api/imp6/quality', null, user); assert.equal(r.status, 200);
  let T = r.body.stats.total; assert.equal(T.compared, 1); assert.equal(T.reviewed, 1); assert.equal(T.evalSamples, 1); assert.equal(T.precision, null); assert.match(T.why, /기준 20건/);
  assert.equal(T.missItems, 1); assert.equal(T.reports, 2); assert.equal(r.body.mock, true); assert.equal(r.body.stats.byVersion[0].promptVer, 'c75-1');
  assert.deepEqual((await call('GET', '/api/imp6/quality', null, siteU)).body.items.map((x) => x.id), [impA]);
  assert.deepEqual((await call('GET', '/api/imp6/quality', null, siteU2)).body.items, [], '다른 사업장 자료 없음');
  assert.equal((await call('PUT', '/api/imp6/settings', { evalMin: 1 }, user)).status, 403);
  assert.equal((await call('PUT', '/api/imp6/settings', { evalMin: 1 }, admin)).status, 400, '범위 밖');
  assert.equal((await call('PUT', '/api/imp6/settings', { evalMin: 5 }, admin)).status, 200);
  T = (await call('GET', '/api/imp6/quality', null, user)).body.stats.total; assert.equal(T.evalMin, 5); assert.equal(T.precision, null, '여전히 표본 부족');
  r = await raw('/api/imp6/quality/export', user); assert.equal(r.status, 200); assert.equal(r.buf.slice(0, 2).toString(), 'PK');
  assert.ok(!r.buf.includes(Buffer.from('[DEMO] 가상')), '사업장명 없음(압축 전 문자열 확인)');
  assert.equal((await raw('/api/imp6/quality/export', siteU)).status, 403); assert.equal((await raw('/api/imp6/quality/export', viewer)).status, 403);

  // ── R: 다운로드 전송량 기록 ──
  assert.equal((await raw(`/api/improve/report?ids=${impA}&format=pdf`, user)).status, 200);
  assert.equal((await raw(`/api/imp5/outputs/sheet?ids=${impA}&format=pdf`, user)).status, 200);

  // ── R: 관리자 비용·사용량 ──
  assert.equal((await call('GET', '/api/imp6/cost', null, user)).status, 403); assert.equal((await call('GET', '/api/imp6/cost', null, siteU)).status, 403);
  r = await call('GET', '/api/imp6/cost', null, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const A = r.body.actual; assert.equal(A.compares, 1); assert.equal(A.compareRuns, 2); assert.equal(A.photoAnalyses, 2); assert.equal(A.monthCalls, 3, '사진 2 + 비교 1');
  assert.equal(A.monthCached, 1); assert.equal(A.untrackedCalls, 0); assert.equal(A.downloadCount, 2); assert.ok(A.downloadBytes > 1000);
  const F = Object.fromEntries(r.body.features.map((f) => [f.k, f])); assert.deepEqual([F.photo.calls, F.compare.calls, F.compare.cached], [2, 1, 1]); assert.ok(F.compare.bytes > 0);
  assert.deepEqual(r.body.perUser.map((u) => u.n).reduce((a, b) => a + b, 0), 3); assert.ok(r.body.perUser.some((u) => u.name === '[시험76] 담당자'));
  assert.equal(r.body.monthCost, null, '단가 없음 → 금액 없음'); assert.equal(r.body.budgetUse, null);
  assert.deepEqual(r.body.sim.photos.map((x) => x.scale), [100, 1000, 10000]); assert.deepEqual(r.body.sim.compares.map((x) => x.scale), [100, 500, 1000]); assert.deepEqual(r.body.sim.sites.map((x) => x.scale), [10, 50, 100]);
  assert.equal(r.body.simBasis.assumed.workBytes, false, '실제 평균 크기 사용'); assert.ok(r.body.sim.photos[0].cost === null);
  assert.ok(r.body.notes.some((n) => /모의 계산/.test(n)));
  assert.equal((await call('PUT', '/api/inspect/settings', { prices: { currency: '원', aiPerCall: 10 } }, admin)).status, 200);
  assert.equal((await call('PUT', '/api/imp6/settings', { monthlyBudget: -5 }, admin)).status, 400);
  assert.equal((await call('PUT', '/api/imp6/settings', { monthlyBudget: 120 }, admin)).status, 200);
  r = await call('GET', '/api/imp6/cost', null, admin); assert.equal(r.body.monthCost, 30); assert.equal(r.body.budgetUse, 25); assert.equal(r.body.currency, '원'); assert.equal(r.body.sim.photos[0].cost.total, Math.round(r.body.sim.photos[0].calls * 10 * 100) / 100);

  // ── S: 보안 점검 화면 ──
  assert.equal((await call('GET', '/api/imp6/security', null, user)).status, 403);
  r = await call('GET', '/api/imp6/security', null, admin); assert.equal(r.status, 200); const SI = Object.fromEntries(r.body.items.map((x) => [x.k, x]));
  assert.equal(r.body.items.length, 15); assert.equal(SI.storageRules.state, 'ok'); assert.equal(SI.firestoreRules.state, 'ok'); assert.equal(SI.privacy.state, 'warn', 'impB 개선 후 사진 확인 전'); assert.equal(r.body.data.length, 14);

  // ── S: 역할 전수(같은 자료, 서버 확인) ──
  const mapId = (await call('POST', '/api/ims/maps', { site: site1, name: '[시험76] 1공장 배치도', scope: 'site' }, user)).body.item?.id; assert.ok(mapId, '배치도 생성');
  const eqId = (await call('POST', '/api/ims/equip', { site: site1, name: '[시험76] 건조기 1호' }, user)).body.item?.id; assert.ok(eqId, '설비 생성');
  const urls = [`/api/improve/${impA}`, `/api/improve/${impA}/after/${aidA}/image?kind=thumb`, `/api/improve/${impA}/after/${aidA}/image?kind=annotated`, `/api/inspect/photos/${iA.ph.id}/image?kind=thumb`, `/api/inspect/photos/${iA.ph.id}/image?kind=annotated`, `/api/ims/maps/${mapId}/hazards`, `/api/ims/equip/${eqId}/qr`,
    `/api/imp6/qa/${impA}`, `/api/improve/report?ids=${impA}&format=pdf`, `/api/imp5/outputs/sheet?ids=${impA}&format=pdf`, `/api/ims/maps/${mapId}`, `/api/ims/equip/${eqId}`, `/api/ims/equip/${eqId}/card`];
  const expect = { anon: [401], member: [401, 403], siteB: [404], siteA: [200], viewer: [200], user: [200], admin: [200] };
  const who = { anon: null, member, siteB: siteU2, siteA: siteU, viewer, user, admin };
  const bad = [];
  for (const u of urls) for (const [k, tok] of Object.entries(who)) { const x = await raw(u, tok); if (!expect[k].includes(x.status)) bad.push(`${k} ${u} → ${x.status}`); if (x.status === 200 && /image/.test(x.type) && !/private/.test(x.cache)) bad.push(`${u} 공용 캐시`); }
  assert.deepEqual(bad, []);
  // 쓰기: 조회 전용·일반회원·다른 사업장
  for (const [k, tok, st] of [['viewer', viewer, 403], ['member', member, [401, 403]], ['siteB', siteU2, 404]]) {
    const x = await call('PATCH', `/api/improve/${impA}`, { actualWork: 'x' }, tok); assert.ok([].concat(st).includes(x.status), `${k} 수정 ${x.status}`);
    const y = await call('POST', `/api/imp6/qa/${impA}/reports`, { kind: '기타', text: 'x' }, tok); assert.ok([].concat(st).includes(y.status), `${k} 신고 ${y.status}`);
  }
  for (const u of ['/api/imp6/cost', '/api/imp6/security']) for (const tok of [member, siteU, viewer, user]) assert.ok([401, 403].includes((await call('GET', u, null, tok)).status), u);

  // ── S: 직접 접근(Firestore·Storage 규칙) — 로그인한 본사 담당자도 서버를 거치지 않으면 못 읽음 ──
  for (const col of ['inspect_improves', 'imp_maps', 'imp_equip']) {
    const id = col === 'inspect_improves' ? impA : col === 'imp_maps' ? mapId : eqId;
    const x = await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/${col}/${id}`, { headers: { Authorization: `Bearer ${user}` } });
    assert.equal(x.status, 403, `${col} 직접 읽기 ${x.status}`);
  }
  const wp = (await fsDoc(`inspect_improves/${impA}`)).after.arrayValue.values[0].mapValue.fields.workPath.stringValue; assert.match(wp, /^improve\//);
  for (const tok of [user, admin]) { const x = await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(wp)}?alt=media`, { headers: { Authorization: `Firebase ${tok}` } }); assert.equal(x.status, 403, `개선 후 사진 직접 읽기 ${x.status}`); }

  // ── S: 백업에 7.5 기록 포함(사진 파일 제외) ──
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const bf = await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(r.body.path)}?alt=media`, { headers: { Authorization: `Firebase ${admin}` } }); assert.equal(bf.status, 200);
  const bk = await bf.json(); const X = bk.extra.inspect;
  for (const c of ['inspect_improves', 'imp_maps', 'imp_equip', 'imp_best', 'imp_cl', 'imp_recur']) assert.ok(Array.isArray(X[c]), `백업 ${c}`);
  assert.ok(X.inspect_improves.some((d) => d._id === impA && d.qa?.status === 'remain' && d.aiFirst?.status === 'remain')); assert.ok(X.imp_maps.some((d) => d._id === mapId));
  assert.ok(!JSON.stringify(bk).includes('/9j/'), '사진 파일(JPEG base64) 미포함');
  assert.equal((await call('GET', '/api/admin/backups', null, admin)).body.scope.included.some((s) => /개선 전후 비교/.test(s)), true);

  // ── S: 사용 중지 계정 — 로그인·API 차단, 남긴 기록은 보존 ──
  assert.equal((await call('PATCH', `/api/users/${u2.localId}`, { active: false }, admin)).status, 200);
  assert.ok([401, 403].includes((await call('GET', `/api/imp6/qa/${impA}`, null, user2)).status), '사용 중지 계정 차단');
  r = await call('GET', `/api/imp6/qa/${impA}`, null, user); assert.ok(r.body.item.reports.some((x) => x.text === '[시험76] 담당자2 신고' && x.byName === '[시험76] 담당자2'), '기록 보존');
  r = await call('GET', '/api/imp6/security', null, admin); assert.equal(Object.fromEntries(r.body.items.map((x) => [x.k, x])).leave.state, 'ok');
});
