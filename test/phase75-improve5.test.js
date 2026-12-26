// 7.5단계 5차(M·N·O): 우수 개선사례(후보 추천·선정·승인·승인 후 수정 보존·사내 공유 별도 승인·다른 사업장 적용 승인),
// 결과물 18종(12종 + 우수사례 6종)·용지 5종·페이지당 1/2/4건·형식(PDF·PPTX·Excel·HTML·비교 이미지·ZIP), 교육자료 10종(교육모드·가림·개인정보 확인 사진만).
// Gemini는 로컬 모의 서버만 사용한다(에뮬레이터 demo-safety 전용, 실행 시 자료를 지운다. 운영 금지).
// P75_SAMPLES=<폴더> 를 주면 만든 결과물을 저장한다(렌더 점검: node test/render-improve75.mjs <폴더>).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js'); const { unzipSync } = req('fflate');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const PORT = 3378, BASE = `http://127.0.0.1:${PORT}`; const SAMPLES = process.env.P75_SAMPLES || '';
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
const pdfPages = async (buf) => (await req('pdf-lib').PDFDocument.load(buf)).getPageCount();

test('7.5 5차: 우수 개선사례·결과물 18종·교육자료·권한 범위', { skip, timeout: 600000 }, async (t) => {
  const calls = [];
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      calls.push(b);
      const out = b.includes('<기준>') ? { picks: [{ no: 1, criteria: ['newgear', 'bogus'], reason: '[모의] 방호덮개 설치' }, { no: 2, criteria: ['remove'], reason: '[모의] 비용 300만원 절감' }, { no: 9, criteria: ['env'], reason: '없는 번호' }, { no: 1, criteria: ['tidy'], reason: '중복 번호' }] }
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

  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${tok}` } }); return { status: r.status, type: r.headers.get('content-type') || '', name: decodeURIComponent((r.headers.get('content-disposition') || '').split("''")[1] || ''), buf: Buffer.from(await r.arrayBuffer()) }; };
  const postFile = async (url, buf, tok, extra = {}, field = 'work', thumb = false) => {
    const fd = new FormData(); fd.append(field, new Blob([buf], { type: 'image/jpeg' }), 'f.jpg'); if (thumb) fd.append('thumb', new Blob([makeJpeg(160, 120)], { type: 'image/jpeg' }), 't.jpg');
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const today = kstToday(); const month = today.slice(0, 7);
  if (SAMPLES) mkdirSync(SAMPLES, { recursive: true });
  const save = (name, buf) => { if (SAMPLES) writeFileSync(`${SAMPLES}/${name}`, buf); };

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mkSite = async (name, industry) => (await call('POST', '/api/records', { type: 'site', force: true, data: { name, industry } }, admin)).body.record.id;
  const site1 = await mkSite('[DEMO] 가상 레미콘 사업장', '레미콘'); const site2 = await mkSite('[DEMO] 가상 석산 사업장', '석산'); await mkSite('[DEMO] 점검 없는 사업장', '레미콘');
  for (const [email, name, role, siteIds] of [['p755user@example.com', '[시험75] 담당자', 'user'], ['p755view@example.com', '[시험75] 조회', 'viewer'], ['p755site@example.com', '[시험75] 사업장1', 'site', [site1]], ['p755site2@example.com', '[시험75] 사업장2', 'site', [site2]]]) {
    assert.equal((await call('POST', '/api/users', { email, name, password: 'p75pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, viewer, siteU, siteU2] = await Promise.all(['p755user', 'p755view', 'p755site', 'p755site2'].map((n) => signIn(`${n}@example.com`, 'p75pass123')));
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true, userDaily: 40 }, admin)).status, 200);

  const mk = async (tok, data, seed) => {
    const ins = (await call('POST', '/api/inspect', { scope: 'site', industry: '레미콘', area: '플랜트 2층', equipment: '건조기', process: '배합', ...data }, tok)).body.inspection; assert.ok(ins?.id);
    const up = await postFile(`/api/inspect/${ins.id}/photos`, makeJpeg(800, 600, seed), tok, { name: `사진${seed}` }); assert.equal(up.status, 200, JSON.stringify(up.body));
    await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, tok);
    assert.equal((await call('POST', `/api/inspect/photos/${up.body.photo.id}/analyze`, { consent: true }, tok)).status, 200);
    const ph = (await call('GET', `/api/inspect/${ins.id}`, null, tok)).body.photos[0];
    const hid = ph.hazards.find((h) => h.priority === 'high').hid; return { ins, ph, hid, key: `${ph.id}:${hid}` };
  };
  const approve = async (imp, tok, body) => { for (const st of ['계획 수립', '개선 진행 중', '개선결과 등록', '검토 요청']) assert.ok([200, 409].includes((await call('POST', `/api/improve/${imp}/state`, { state: st }, tok)).status), st); assert.equal((await call('GET', `/api/improve/${imp}`, null, tok)).body.item.state, '검토 요청'); const r = await call('POST', `/api/improve/${imp}/approve`, body, tok); assert.equal(r.status, 200, JSON.stringify(r.body)); };
  const i1 = await mk(user, { title: '[시험75] 특별점검', date: addDays(today, -20), site: site1, type: '특별점검' }, 1);
  const i2 = await mk(user, { title: '[시험75] 정기점검', date: addDays(today, -8), site: site1, type: '정기점검' }, 2);
  const iS2 = await mk(admin, { title: '[시험75] 석산 점검', date: addDays(today, -5), site: site2, industry: '석산', area: '파쇄장', equipment: '크러셔' }, 3);
  // imp1: 근본 개선·근로자 제안·설치·위험성 점수·개선 후 사진(개인정보 확인 전) → 승인
  const imp1 = (await call('POST', '/api/improve', { photoId: i1.ph.id, hid: i1.hid, dueAt: addDays(today, 5) }, user)).body.item.id;
  assert.equal((await call('PATCH', `/api/improve/${imp1}`, { judgement: 'improved', fieldResult: '현장 확인 — 적정', actualWork: '[시험75] 난간 연결부 용접 및 회전체 방호덮개 설치 — 근로자 제안 반영', improveKind: '근본 개선', remainingNote: '[시험75] 덮개 고정 볼트 정기 확인',
    risk: { method: '빈도·강도법', freqMax: 5, sevMax: 5, freq: 4, sev: 3, basis: '[시험75] 난간 틈', freqAfter: 2, sevAfter: 2, afterBasis: '[시험75] 현장 확인' } }, user)).status, 200);
  const af = await postFile(`/api/improve/${imp1}/after`, makeJpeg(1000, 750, 4), user, { name: '개선 후', stage: '개선 후' }, 'work', true); assert.equal(af.status, 200, JSON.stringify(af.body)); const aid = af.body.photo.id;
  await approve(imp1, user, { opinion: '[시험75] 현장 확인' });
  const imp2 = (await call('POST', '/api/improve', { photoId: i2.ph.id, hid: i2.hid, dueAt: addDays(today, -3) }, user)).body.item.id; // 미승인·기한 초과
  const impS = (await call('POST', '/api/improve', { photoId: iS2.ph.id, hid: iS2.hid, dueAt: addDays(today, 3) }, admin)).body.item.id;
  await call('PATCH', `/api/improve/${impS}`, { judgement: 'improved', fieldResult: '현장 확인 — 적정', actualWork: '[시험75] 통로 정리정돈 및 적재 구역 표시' }, admin); await approve(impS, admin, { noPhoto: true, opinion: '[시험75] 사진 없이 확인' });
  assert.equal((await call('POST', '/api/ims/recur', { members: [i1.key, i2.key], title: '[시험75] 건조기 난간' }, user)).status, 200);
  assert.equal((await call('POST', '/api/records', { type: 'incident', force: true, data: { title: '[시험75] 안전난간 추락 사례(예시)', draftState: '정식 등록(담당자 확인)', accidentType: '떨어짐', occurredAt: addDays(today, -30) } }, admin)).status, 200);

  // ── M: 메타·후보 ──
  assert.equal((await call('GET', '/api/imp5/meta', null)).status, 401);
  let r = await call('GET', '/api/imp5/meta', null, user); assert.equal(r.status, 200); assert.equal(r.body.criteria.length, 9); assert.equal(r.body.outputs.filter((o) => o.no).length, 12); assert.equal(Object.keys(r.body.layouts).length, 5); assert.equal(r.body.eduModes.length, 8); assert.equal(r.body.eduKinds.length, 10);
  assert.equal(r.body.canApprove, true); assert.equal(r.body.canShare, false);
  r = await call('GET', '/api/imp5/meta', null, siteU); assert.equal(r.status, 200); assert.equal(r.body.canApprove, false); assert.deepEqual(r.body.sites.map((s) => s.id), [site1]);
  r = await call('GET', '/api/imp5/candidates', null, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const C = Object.fromEntries(r.body.items.map((c) => [c.improveId, c]));
  assert.ok(C[imp1] && C[impS], '승인 완료된 개선만 후보'); assert.ok(!C[imp2], '승인 전 개선은 후보 아님');
  for (const k of ['hazard', 'remove', 'newgear', 'worker']) assert.ok(C[imp1].criteria.includes(k), `imp1 기준 ${k}: ${C[imp1].criteria}`);
  assert.ok(C[imp1].reasons.some((x) => /66.7%/.test(x.why)), '담당자 입력 위험성 점수 감소 근거'); assert.ok(C[impS].criteria.includes('tidy'));
  r = await call('GET', '/api/imp5/candidates', null, siteU); assert.deepEqual(r.body.items.map((c) => c.improveId), [imp1], '사업장 계정은 자기 사업장만');
  // AI 추천: 동의·권한·정리(없는 기준·없는 번호·중복·숫자 효과 제거)·사업장명 미전송
  assert.equal((await call('POST', '/api/imp5/candidates/ai', { ids: [imp1, impS], consent: true }, viewer)).status, 403);
  assert.equal((await call('POST', '/api/imp5/candidates/ai', { ids: [imp1, impS] }, user)).status, 400);
  r = await call('POST', '/api/imp5/candidates/ai', { ids: [imp1, impS], consent: true }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.picks.length, 2); assert.deepEqual(r.body.picks[0], { improveId: imp1, criteria: ['newgear'], reason: '[모의] 방호덮개 설치' }); assert.match(r.body.picks[1].reason, /표시하지 않음/); assert.match(r.body.source, /모의시험/);
  const aiBody = calls.find((b) => b.includes('<기준>')); assert.ok(aiBody && !aiBody.includes('[DEMO] 가상') && !aiBody.includes('[시험75] 담당자'), '사업장명·이름 미전송');

  // ── M: 등록·수정·검토·승인 ──
  assert.equal((await call('POST', '/api/imp5/best', { improveId: imp2 }, user)).status, 409, '승인 전 개선은 등록 불가');
  assert.equal((await call('POST', '/api/imp5/best', { improveId: imp1 }, viewer)).status, 403);
  assert.equal((await call('POST', '/api/imp5/best', { improveId: impS }, siteU)).status, 404, '다른 사업장 개선');
  r = await call('POST', '/api/imp5/best', { improveId: imp1, criteria: ['hazard', 'newgear'], source: 'program', recommend: C[imp1].reasons }, siteU); assert.equal(r.status, 201, JSON.stringify(r.body));
  const b1 = r.body.item; assert.equal(b1.state, '작성 중'); assert.match(b1.title, /개선$/); assert.match(b1.work, /방호덮개/); assert.equal(b1.source, 'program'); assert.ok(b1.recommend.length >= 3);
  assert.equal((await call('POST', '/api/imp5/best', { improveId: imp1 }, user)).status, 409, '중복 등록');
  assert.equal((await call('PUT', `/api/imp5/best/${b1.id}`, { metrics: { saving: { value: 3000000 } } }, user)).status, 400, '근거 없는 비용');
  assert.equal((await call('PUT', `/api/imp5/best/${b1.id}`, { metrics: { productivity: { value: 5000, basis: 'x' } } }, user)).status, 400);
  assert.equal((await call('PUT', `/api/imp5/best/${b1.id}`, { criteria: ['bogus'] }, user)).status, 400);
  r = await call('PUT', `/api/imp5/best/${b1.id}`, { title: '[시험75] 건조기 난간·덮개 개선', effect: '[시험75] 난간 틈 없음 확인(현장)', transferability: '같은 형식 건조기', caution: '설비 형식 확인', metrics: { saving: { value: 1200000, basis: '[시험75] 견적서(예시)' } } }, siteU);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.item.metricsText, ['실제 절감비용(원): 1,200,000원 (근거: [시험75] 견적서(예시))']);
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/state`, { to: '우수사례 승인' }, user)).status, 409, '승인은 승인 기능으로만');
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/state`, { to: '검토 요청' }, siteU)).status, 200);
  assert.equal((await call('PUT', `/api/imp5/best/${b1.id}`, { effect: 'x' }, user)).status, 409, '검토 요청 중 수정 불가');
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/approve`, {}, siteU)).status, 403, '사업장 계정 승인 불가');
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/approve`, {}, viewer)).status, 403);
  r = await call('POST', `/api/imp5/best/${b1.id}/approve`, { opinion: '[시험75] 우수' }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.item.state, '우수사례 승인'); assert.equal(r.body.item.approval.snapshot, undefined); const firstAt = r.body.item.firstApproval.at;
  // 승인 후 수정: 사업장 계정 불가 · 사유 필수 · 최초 승인 보존 · 이력
  assert.equal((await call('PUT', `/api/imp5/best/${b1.id}`, { caution: '바뀜' }, siteU)).status, 403);
  assert.equal((await call('PUT', `/api/imp5/best/${b1.id}`, { caution: '바뀜' }, user)).status, 400);
  r = await call('PUT', `/api/imp5/best/${b1.id}`, { caution: '[시험75] 설비 형식·회전 방향 확인', reason: '[시험75] 주의사항 보완' }, user); assert.equal(r.status, 200);
  assert.equal(r.body.item.revisions.length, 1); assert.deepEqual(r.body.item.revisions[0].fields, ['caution']); assert.equal(r.body.item.firstApproval.at, firstAt); assert.equal(r.body.item.state, '우수사례 승인');
  // 반려(사유 필수)·원래 개선 승인 취소 후 승인 불가
  const b2 = (await call('POST', '/api/imp5/best', { improveId: impS, criteria: ['tidy'] }, admin)).body.item; assert.ok(b2?.id);
  assert.equal((await call('POST', `/api/imp5/best/${b2.id}/state`, { to: '검토 요청' }, admin)).status, 200);
  assert.equal((await call('POST', `/api/imp5/best/${b2.id}/reject`, {}, admin)).status, 400);
  assert.equal((await call('POST', `/api/imp5/best/${b2.id}/reject`, { opinion: '[시험75] 효과 확인 필요' }, admin)).body.item.state, '반려');
  assert.equal((await call('POST', `/api/imp5/best/${b2.id}/state`, { to: '작성 중' }, admin)).status, 200);
  assert.equal((await call('POST', `/api/imp5/best/${b2.id}/state`, { to: '검토 요청' }, admin)).status, 200);
  assert.equal((await call('POST', `/api/improve/${impS}/revoke`, { reason: '[시험75] 재확인' }, admin)).status, 200);
  assert.equal((await call('POST', `/api/imp5/best/${b2.id}/approve`, {}, admin)).status, 409, '원래 개선 승인 취소');
  r = await call('GET', '/api/imp5/best', null, siteU); assert.deepEqual(r.body.items.map((x) => x.id), [b1.id], '사업장 계정은 자기 사업장 우수사례만');
  assert.equal((await call('GET', `/api/imp5/best/${b1.id}`, null, siteU2)).status, 404, '공유 전 다른 사업장은 못 봄');

  // ── M: 사내 공유(관리자 별도 승인)·다른 사업장 적용(본사 승인 → 업무) ──
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/share`, { action: 'request' }, viewer)).status, 403);
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/share`, { action: 'request', note: '[시험75] 전사 공유' }, user)).body.item.share.state, 'requested');
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/share`, { action: 'approve' }, user)).status, 403, '공유 승인은 관리자');
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/share`, { action: 'approve' }, admin)).body.item.share.state, 'company');
  r = await call('GET', `/api/imp5/best/${b1.id}`, null, siteU2); assert.equal(r.status, 200, '사내 공유 후 다른 사업장도 봄'); assert.equal(r.body.item.own, false); assert.equal(r.body.item.canEdit, false);
  assert.equal((await call('PUT', `/api/imp5/best/${b1.id}`, { caution: 'x' }, siteU2)).status, 403);
  let img = await raw(`/api/imp5/best/${b1.id}/image?which=before`, siteU2); assert.equal(img.status, 200, '개인정보 확인된 개선 전 사진'); assert.equal(img.type, 'image/jpeg');
  assert.equal((await raw(`/api/imp5/best/${b1.id}/image?which=after`, siteU2)).status, 404, '개인정보 확인 전 개선 후 사진은 공유로 볼 수 없음');
  assert.equal((await raw(`/api/imp5/best/${b1.id}/image?which=after`, user)).status, 200, '원래 범위 사용자는 봄');
  assert.equal((await raw(`/api/inspect/photos/${i1.ph.id}/image?kind=thumb`, siteU2)).status, 404, '점검 사진 경로는 여전히 막힘');
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/apply`, { site: site1 }, user)).status, 400, '원래 사업장');
  r = await call('POST', `/api/imp5/best/${b1.id}/apply`, { site: site2, note: '[시험75] 크러셔 적용 검토' }, user); assert.equal(r.status, 201); const rid = r.body.item.applyReqs[0].id;
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/apply`, { site: site2 }, user)).status, 409);
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/apply/${rid}`, { action: 'approve' }, siteU2)).status, 403);
  r = await call('POST', `/api/imp5/best/${b1.id}/apply/${rid}`, { action: 'approve' }, user); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.taskId);
  const task = (await call('GET', '/api/records/sync?since=0&epoch=x', null, siteU2)).body.records.find((x) => x.id === r.body.taskId); assert.equal(Number(task?.data?.site), site2); assert.equal(task.data.taskType, '현장 적용 검토'); assert.match(task.data.details, /그대로 적용하지 말고/);

  // ── N: 결과물 ──
  const sig = { pdf: '%PDF', pptx: 'PK', xlsx: 'PK', zip: 'PK', jpg: 'PK', html: '<!doctype' };
  const get = async (kind, q, tok = user) => raw(`/api/imp5/outputs/${kind}?${new URLSearchParams(q)}`, tok);
  assert.equal((await get('nope', { format: 'pdf' })).status, 404);
  assert.equal((await get('sheet', { format: 'pdf' })).status, 400, '선택 없음');
  assert.equal((await get('ledger', { format: 'pptx' })).status, 400, '지원하지 않는 형식');
  assert.equal((await get('sheet', { format: 'pdf', ids: imp1 }, siteU2)).status, 404, '다른 사업장 개선 검토');
  // 1·2·7 개선 검토 선택형: 모든 형식
  const OUT = r = (await call('GET', '/api/imp5/meta', null, user)).body.outputs; const byK = Object.fromEntries(OUT.map((o) => [o.k, o]));
  const sel = { improve: { ids: `${imp1},${imp2}` }, best: { ids: b1.id }, bestmonth: { month }, period: { from: addDays(today, -60), to: today }, month: { month }, quarter: {} };
  let made = 0;
  for (const o of OUT) for (const fmt of o.formats) {
    const x = await get(o.k, { ...sel[o.src], format: fmt }); assert.equal(x.status, 200, `${o.k}.${fmt}: ${x.buf.toString().slice(0, 200)}`);
    assert.ok(x.buf.slice(0, 10).toString().toLowerCase().startsWith(sig[fmt].toLowerCase()), `${o.k}.${fmt} 형식`); assert.ok(x.buf.length > 800, `${o.k}.${fmt} 크기 ${x.buf.length}`);
    save(`out-${o.k}.${fmt === 'jpg' ? 'jpg.zip' : fmt}`, x.buf); made++;
  }
  assert.ok(made >= 60, `결과물 ${made}개`);
  // 용지 5종 × 페이지당 1/2/4건(쪽 수)
  for (const layout of ['A4P', 'A4L', 'A3L', 'PPT43', 'PPT169']) for (const [per, pages] of [[1, 2], [2, 1], [4, 1]]) {
    const x = await get('sheet', { ids: `${imp1},${imp2}`, format: 'pdf', layout, per }); assert.equal(x.status, 200); assert.equal(await pdfPages(x.buf), pages, `${layout} ${per}건 → ${pages}쪽`); save(`out-sheet-${layout}-${per}.pdf`, x.buf);
    if (per === 2) { const p = await get('sheet', { ids: `${imp1},${imp2}`, format: 'pptx', layout, per }); assert.equal(p.status, 200); save(`out-sheet-${layout}-${per}.pptx`, p.buf); }
  }
  let x = await get('sheet', { ids: `${imp1},${imp2}`, format: 'pdf', marks: '0' }); assert.equal(x.status, 200, '표시 끄기');
  // 비교 이미지·ZIP 구성
  x = await get('sheet', { ids: `${imp1},${imp2}`, format: 'jpg' }); let z = unzipSync(new Uint8Array(x.buf)); assert.equal(Object.keys(z).length, 2); assert.ok(Object.values(z).every((v) => v[0] === 0xff && v[1] === 0xd8));
  x = await get('sheet', { ids: `${imp1},${imp2}`, format: 'zip' }); z = unzipSync(new Uint8Array(x.buf)); const zn = Object.keys(z);
  for (const ext of ['.pdf', '.html', '.xlsx', '.pptx']) assert.ok(zn.some((n) => n.endsWith(ext)), `ZIP ${ext}`); assert.equal(zn.filter((n) => n.startsWith('비교이미지/')).length, 2); assert.ok(zn.includes('읽어보기.txt'));
  // 내용: 사진대지 항목·미완료 표시·사업장 현황(점검 없음 평가 제외·분모)·반복 구분·위험성 점수·특별점검·사업장 계정 범위
  const html = async (kind, q, tok = user) => { const y = await get(kind, { ...q, format: 'html' }, tok); assert.equal(y.status, 200); assert.ok(!/<script/i.test(y.buf.toString())); return y.buf.toString(); };
  let h = await html('sheet', { ids: `${imp1},${imp2}` });
  for (const w of ['사업장명', '점검일', '점검장소', '공정', '설비명', '지적사항', '개선내용', '관련 근거', '담당자', '개선완료일', '확인자', '추가 확인사항', '미완료(승인 전)', '[시험75] 담당자']) assert.ok(h.includes(w), `사진대지 ${w}`);
  h = await html('open', sel.period);
  assert.ok(h.includes('점검 기록 없음(평가 제외)')); assert.ok(h.includes('50% (1/2)'), '사업장1 미개선 1/2'); assert.ok(h.includes('기한 초과'));
  h = await html('repeat', sel.period); assert.ok(h.includes('[시험75] 건조기 난간')); assert.ok(h.includes('개선완료 후 재발 의심')); assert.ok(h.includes('반복 발견'));
  h = await html('risk', sel.period); assert.ok(h.includes('66.7%')); assert.ok(h.includes('사고 발생확률'));
  h = await html('special', sel.period); assert.ok(h.includes('[모의] 난간 중앙 틈')); assert.match(h, /점검 종류 (&#39;|')특별점검/);
  h = await html('ledger', sel.period, siteU); assert.ok(h.includes('가상 레미콘')); assert.ok(!h.includes('가상 석산'), '사업장 계정 범위');
  h = await html('confirm', { ids: `${imp1},${imp2}` }); assert.ok(h.includes('승인 전(확인서로 사용 불가)')); assert.ok(h.includes('확인·서명'));
  h = await html('exec', { month }); assert.ok(h.includes('사고 발생확률 예측이 아닙니다')); assert.ok(h.includes('[시험75] 건조기 난간·덮개 개선'));
  // 우수사례 결과물: 가림(사업장명·이름)·개인정보 확인 전 사진 제외 → 확인 후 포함
  h = await html('newsletter', { month }); assert.ok(!h.includes('가상 레미콘') && !h.includes('[시험75] 담당자'), '뉴스레터 가림'); assert.ok(h.includes('[시험75] 건조기 난간·덮개 개선') && h.includes('이달의 개선활동'));
  let pv = (await call('GET', `/api/imp5/outputs/card/preview?ids=${b1.id}`, null, user)).body; assert.equal(pv.sections.length, 3);
  pv = (await call('GET', `/api/imp5/outputs/best1/preview?ids=${b1.id}&mask=1`, null, user)).body; const pc = pv.sections.find((s) => s.t === 'cases').cases[0];
  assert.equal(pc.after, false); assert.match(pc.afterNote, /개인정보 확인 전/); assert.equal(pc.siteName, 'A 사업장');
  assert.equal((await call('POST', `/api/improve/${imp1}/after/${aid}/privacy-ok`, {}, user)).status, 200);
  pv = (await call('GET', `/api/imp5/outputs/best1/preview?ids=${b1.id}&mask=1`, null, user)).body; assert.equal(pv.sections.find((s) => s.t === 'cases').cases[0].after, true);
  h = await html('apply', { ids: b1.id }); assert.ok(h.includes('적용 검토 확인표')); assert.ok(h.includes('승인(업무 생성)'));
  h = await html('bestbook', {}); assert.ok(h.includes('수록 사례')); assert.ok(h.includes('견적서(예시)'), '근거 있는 수치만'); assert.ok(!h.includes('[시험75] 통로 정리정돈'), '승인 안 된 우수사례 제외');

  // ── O: 교육자료 ──
  const edu = async (q, tok = user) => raw(`/api/imp5/edu?${new URLSearchParams(q)}`, tok);
  assert.equal((await edu({ kind: 'regular', format: 'pptx' })).status, 400);
  assert.equal((await edu({ kind: 'regular', format: 'pptx', ids: imp2 })).status, 404, '승인 전 개선만 고르면 없음');
  assert.equal((await edu({ kind: 'poster', format: 'pptx', ids: imp1 })).status, 400, '지원하지 않는 형식');
  const KINDS = (await call('GET', '/api/imp5/meta', null, user)).body.eduKinds;
  for (const k of KINDS) for (const fmt of k.formats) {
    const y = await edu({ kind: k.k, format: fmt, ids: imp1, best: b1.id, modes: 'find,discuss,compare,extra,choose,incident,apply,quiz' });
    assert.equal(y.status, 200, `${k.k}.${fmt}: ${y.buf.toString().slice(0, 200)}`); assert.ok(y.buf.length > 300); save(`edu-${k.k}.${fmt}`, y.buf);
  }
  pv = (await call('GET', `/api/imp5/edu/preview?kind=regular&ids=${imp1}&modes=find,incident,quiz`, null, user)).body;
  const titles = pv.sections.map((s) => s.title);
  assert.ok(titles.includes('이 사진에서 위험요인을 찾아보세요')); assert.ok(titles.includes('관련 사고사례(등록 자료)')); assert.ok(titles.some((x) => /^확인퀴즈/.test(x))); assert.ok(titles.includes('정리 — 핵심 안전수칙'));
  assert.ok(!titles.includes('개선방법 의견 모으기'), '고르지 않은 모드는 빠짐'); assert.equal(pv.cases[0].siteName, 'A 사업장', '기본 가림'); assert.equal(pv.cases[0].incidents, 1); assert.match(pv.notice, /표준 정답이 아닙니다/);
  assert.equal(pv.sections.find((s) => s.title === '이 사진에서 위험요인을 찾아보세요').photo, 'yes');
  assert.equal((await call('GET', `/api/imp5/edu/preview?kind=regular&ids=${imp1}&mask=0`, null, user)).body.cases[0].siteName, '[DEMO] 가상 레미콘 사업장', '본사 담당자는 가림 해제 가능');
  assert.equal((await call('GET', `/api/imp5/edu/preview?kind=regular&ids=${imp1}&mask=0`, null, siteU)).body.cases[0].siteName, 'A 사업장', '사업장 계정은 항상 가림');
  assert.equal((await call('GET', `/api/imp5/edu/preview?kind=regular&ids=${imp1}`, null, siteU2)).status, 404, '다른 사업장 개선');
  pv = (await call('GET', `/api/imp5/edu/preview?kind=regular&best=${b1.id}`, null, siteU2)).body; assert.equal(pv.cases.length, 1, '공유된 우수사례는 교육자료에 사용'); assert.equal(pv.cases[0].siteName, 'A 사업장');
  const wt = await edu({ kind: 'webtoon', format: 'txt', ids: imp1 }); assert.match(wt.buf.toString(), /가상 인물/);
  const tbm = (await call('GET', `/api/imp5/edu/preview?kind=tbm&ids=${imp1}`, null, user)).body; assert.ok(tbm.sections.length <= 9, 'TBM은 짧게');

  // 조회 전용 계정: 결과물·교육자료는 볼 수 있고 변경은 못 함 · 비로그인 401 · 공유 끝내기
  assert.equal((await get('ledger', { format: 'xlsx' }, viewer)).status, 200);
  assert.equal((await call('DELETE', `/api/imp5/best/${b1.id}`, null, viewer)).status, 403);
  assert.equal((await call('DELETE', `/api/imp5/best/${b1.id}`, null, user)).status, 403, '승인 기록 있는 사례 삭제는 관리자');
  assert.equal((await raw('/api/imp5/outputs/ledger?format=xlsx', '')).status, 401);
  assert.equal((await call('POST', `/api/imp5/best/${b1.id}/share`, { action: 'cancel' }, admin)).body.item.share.state, 'none');
  assert.equal((await call('GET', `/api/imp5/best/${b1.id}`, null, siteU2)).status, 404, '공유 끝나면 다시 못 봄');
});
