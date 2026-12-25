// 7.5단계 2차(B·C·D·K): 개선 전 사진 후보(이전 점검), 업무 완료사진 가져오기, 상태 전환표, 적정성 검토, 담당자 입력 위험성 점수·감소율,
// 2단계 승인(관리자 최종·서로 다른 사람), 개정 요청, 재점검(적정·재발견), 개선효과 관리대장(Excel).
// Gemini는 로컬 모의 서버만 사용한다(에뮬레이터 demo-safety 전용, 실행 시 에뮬레이터 자료를 지운다. 운영 금지).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const PORT = 3373, BASE = `http://127.0.0.1:${PORT}`;

// 시험용 생성 이미지(가상 현장). fixed=true면 난간 틈이 메워진 '개선 후' 모양
function makeJpeg(w, h, { fixed = false, seed = 0, dark = false } = {}) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r = 150, g = 150, b = 155;
    if (y > h * 0.3 && y < h * 0.34 && (fixed || x < w * 0.4 || x > w * 0.6)) { r = 240; g = 200; b = 20; }
    if (x > w * 0.55 && x < w * 0.8 && y > h * 0.5 && y < h * 0.85) { r = 200; g = 40; b = 40; }
    if ((x + y + seed) % 7 === 0) { r -= 40; g -= 40; b -= 40; }
    const k = dark ? 0.12 : 1; data[o] = r * k; data[o + 1] = g * k; data[o + 2] = b * k; data[o + 3] = 255;
  }
  return jpeg.encode({ data, width: w, height: h }, 85).data;
}

test('7.5 2차: 개선 전 사진 후보·업무 완료사진 가져오기·상태 전환표·적정성 검토·위험성 점수·2단계 승인·개정 요청·재점검·관리대장', { skip, timeout: 300000 }, async (t) => {
  const calls = []; let mode = 'analyze';
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      const body = JSON.parse(b || '{}'); calls.push(body);
      if (mode === 'busy') { rs.statusCode = 503; return rs.end(JSON.stringify({ error: { code: 503, message: 'overloaded (모의)' } })); }
      const out = mode === 'analyze' ? { sceneFacts: ['[모의] 노란 난간 중앙에 틈'], hazards: [
        { name: '[모의] 난간 중앙 틈', category: '안전난간 상태', fact: '난간 가운데가 끊겨 있음', priority: 'high', improvement: '난간 연결', fieldChecks: ['난간 높이 실측'], box_2d: [290, 400, 350, 600] },
        { name: '[모의] 양호 표시', category: '정리정돈', priority: 'good', box_2d: [10, 10, 100, 100] }] }
        // 비교: 개선된 것처럼 보이지만 새 위험도 함께 → 일관성 규칙으로 newHazard로 바뀌어야 한다
        : { sameTarget: 'same', sameTargetNote: '[모의] 같은 난간·적재물', status: 'improved', beforeFacts: ['[모의] 난간 중앙 틈'], afterFacts: ['[모의] 난간이 이어져 보임'], changes: ['난간 중앙 연결'],
          improved: ['[모의] 난간 연속성'], remaining: [], newHazards: [{ name: '[모의] 바닥 자재', fact: '통로에 자재', priority: 'check', box_2d: [700, 100, 800, 300] }],
          improvedAreas: [{ label: '난간', box_2d: [290, 400, 350, 600] }], fieldChecks: ['[모의] 난간 고정 상태 확인'], recommendations: [], basis: '[모의] 사진 비교', cannotJudge: ['난간 강도'] };
      rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 120 } }));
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
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${tok}` } }); return { status: r.status, type: r.headers.get('content-type'), buf: Buffer.from(await r.arrayBuffer()) }; };
  const upload = async (url, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'w.jpg'); fd.append('thumb', new Blob([makeJpeg(160, 120)], { type: 'image/jpeg' }), 't.jpg');
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const site = await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 아스콘 사업장', industry: '아스콘' } }, admin);
  const siteId = site.body.record.id;
  for (const [email, role, siteIds] of [['p752user@example.com', 'user'], ['p752user2@example.com', 'user'], ['p752view@example.com', 'viewer'], ['p752site@example.com', 'site', [siteId]], ['p752site2@example.com', 'site', []]]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험75] ${role}`, password: 'p75pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, user2, viewer, siteU, siteU2] = await Promise.all(['p752user', 'p752user2', 'p752view', 'p752site', 'p752site2'].map((n) => signIn(`${n}@example.com`, 'p75pass123')));
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true }, admin)).status, 200);

  // 준비: 사업장 공유 점검 1건 + 사진 1장 → 개인정보 확인 → AI 분석(모의) → 위험요인 저장
  const old = (await call('POST', '/api/inspect', { title: '[시험75] 지난달 플랜트 점검', date: '2026-01-05', site: siteId, scope: 'site', industry: '아스콘', area: '플랜트 2층', equipment: '건조기' }, user)).body.inspection;
  const oldUp = await upload(`/api/inspect/${old.id}/photos`, makeJpeg(1000, 750, { seed: 9 }), user, { name: '지난달 난간 사진' });
  assert.equal(oldUp.status, 200, JSON.stringify(oldUp.body));
  const other = (await call('POST', '/api/inspect', { title: '[시험75] 다른 사람 개인 점검', scope: 'private' }, user2)).body.inspection;
  const otherUp = await upload(`/api/inspect/${other.id}/photos`, makeJpeg(800, 600, { seed: 4 }), user2, { name: '개인 사진' });
  assert.equal(otherUp.status, 200);
  const ins = (await call('POST', '/api/inspect', { title: '[시험75] 아스콘 플랜트 점검', site: siteId, scope: 'site', industry: '아스콘', area: '플랜트 2층', equipment: '건조기' }, user)).body.inspection;
  const before = makeJpeg(1200, 900);
  const up = await upload(`/api/inspect/${ins.id}/photos`, before, user, { name: '난간 개선 전' });
  assert.equal(up.status, 200, JSON.stringify(up.body)); const ph = up.body.photo;
  await call('POST', `/api/inspect/photos/${ph.id}/privacy-ok`, {}, user);
  assert.equal((await call('POST', `/api/inspect/photos/${ph.id}/analyze`, { consent: true }, user)).status, 200);
  let p1 = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos.find((x) => x.id === ph.id);
  const hz = p1.hazards.find((h) => h.priority === 'high'); assert.ok(hz?.hid, JSON.stringify(p1.hazards));
  const act = await call('POST', `/api/inspect/${ins.id}/actions`, { items: [{ photoId: ph.id, hid: hz.hid, dueAt: '2099-12-31' }] }, user);
  assert.equal(act.status, 200, JSON.stringify(act.body)); const taskId = act.body.created[0].id ?? act.body.created[0];
  const imp = (await call('POST', '/api/improve', { photoId: ph.id, hid: hz.hid }, user)).body.item;
  const taskState = async () => (await call('GET', `/api/inspect/actions?inspectionId=${ins.id}`, null, user)).body.actions[0].state;
  const get = async (tok = user) => (await call('GET', `/api/improve/${imp.id}`, null, tok)).body.item;

  // B) 개선 전 사진 후보: 같은 점검 + 같은 사업장·장소·설비의 지난 점검, 볼 수 없는 개인 점검은 제외
  const cand = await call('GET', `/api/improve/${imp.id}/before-candidates`, null, siteU);
  assert.equal(cand.status, 200, JSON.stringify(cand.body));
  const oldC = cand.body.items.find((x) => x.id === oldUp.body.photo.id);
  assert.ok(oldC, '지난 점검 사진 후보'); assert.ok(oldC.match.includes('같은 장소') && oldC.match.includes('같은 설비'));
  assert.ok(cand.body.items.some((x) => x.id === ph.id && x.same));
  assert.ok(!cand.body.items.some((x) => x.id === otherUp.body.photo.id), '다른 사람 개인 점검 사진 제외');
  assert.match(cand.body.note, /담당자가 확인/);
  assert.equal((await call('GET', `/api/improve/${imp.id}/before-candidates`, null, siteU2)).status, 404);
  const pb = await call('PUT', `/api/improve/${imp.id}/before`, { photoIds: [oldUp.body.photo.id, otherUp.body.photo.id] }, siteU);
  assert.equal(pb.status, 200); assert.deepEqual(pb.body.item.beforeIds, [ph.id, oldUp.body.photo.id], '볼 수 없는 사진은 반영 안 됨, 최초 사진 유지');

  // B) 업무 완료사진 가져오기(성공 경로): 개선조치 업무에 완료사진 등록 → 개선 후 사진으로 가져옴(중복은 409)
  const fd = new FormData(); fd.append('file', new Blob([makeJpeg(1000, 750, { fixed: true, seed: 3 })], { type: 'image/jpeg' }), 'done.jpg');
  assert.equal((await fetch(`${BASE}/api/inspect/actions/${taskId}/photo`, { method: 'POST', headers: { Authorization: `Bearer ${siteU}` }, body: fd })).status, 200);
  const imt = await call('POST', `/api/improve/${imp.id}/after/import-task`, {}, siteU);
  assert.equal(imt.status, 200, JSON.stringify(imt.body));
  assert.equal(imt.body.item.after.length, 1); assert.equal(imt.body.item.after[0].source, 'task'); assert.equal(imt.body.item.after[0].stage, '개선 후');
  assert.equal((await call('POST', `/api/improve/${imp.id}/after/import-task`, {}, siteU)).status, 409);
  assert.equal(imt.body.item.state, '신규', '가져오기만으로 상태를 바꾸지 않음');

  // D) 상태 전환표: 허용되지 않은 전환 409, 보류는 사유 필수, 사업장 계정은 허용 상태만, 다음 상태 목록 제공
  assert.deepEqual((await get(siteU)).nextStates, ['계획 수립', '개선 진행 중']);
  assert.ok((await get()).nextStates.includes('보류'));
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '검토 요청' }, user)).status, 409, '신규 → 검토 요청 불가');
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '보류' }, user)).status, 400, '보류 사유 필수');
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '보류' }, siteU)).status, 403);
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '없는 상태' }, user)).status, 400);
  assert.equal((await call('POST', `/api/improve/${imp.id}/approve`, {}, user)).status, 409, '신규 상태 승인 불가');
  for (const st of ['계획 수립', '개선 진행 중', '개선결과 등록']) assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: st }, siteU)).status, 200, st);
  assert.equal(await taskState(), '조치 진행');
  await call('PATCH', `/api/improve/${imp.id}`, { actualWork: '[시험75] 난간 임시 결속', improveKind: '임시 조치' }, siteU);
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '검토 요청' }, siteU)).status, 200);

  // C) 적정성 검토: 질문 답·판단은 본사 담당자만, 근본 개선 계획은 사업장 담당자도. 답 분포만 집계(점수 없음)
  assert.equal((await call('PATCH', `/api/improve/${imp.id}`, { adequacy: { answers: { cause: '예' } } }, siteU)).status, 403);
  assert.equal((await call('PATCH', `/api/improve/${imp.id}`, { adequacy: { result: '적정' } }, siteU)).status, 403);
  const aq = await call('PATCH', `/api/improve/${imp.id}`, { adequacy: { answers: { cause: '예', noNewRisk: '아니오', bogus: '예', shared: '아무말' }, result: '부적정', newRiskNote: '[시험75] 결속끈 돌출' }, judgement: 'partial', fieldResult: '현장 확인 — 적정', sameTargetOk: true }, user);
  assert.equal(aq.status, 200, JSON.stringify(aq.body));
  assert.equal(aq.body.item.adequacySummary['예'], 1); assert.equal(aq.body.item.adequacySummary['아니오'], 1); assert.equal(aq.body.item.adequacySummary['미확인'], 4);
  assert.equal(aq.body.item.adequacy.answers.bogus, undefined); assert.equal(aq.body.item.adequacy.answers.shared, '미확인');
  let ap = await call('POST', `/api/improve/${imp.id}/approve`, {}, user);
  assert.equal(ap.status, 409); assert.match(ap.body.error, /부적정/);
  await call('PATCH', `/api/improve/${imp.id}`, { adequacy: { result: '부분 적정' } }, user);
  ap = await call('POST', `/api/improve/${imp.id}/approve`, {}, user);
  assert.equal(ap.status, 409); assert.match(ap.body.error, /근본 개선 계획/, '임시 조치는 근본 개선 계획 필요');
  assert.equal((await call('PATCH', `/api/improve/${imp.id}`, { adequacy: { rootPlan: '[시험75] 난간 용접 교체', rootDue: '2099-06-30' } }, siteU)).status, 200);

  // K) 위험성 점수: 본사 담당자 입력값만, 척도 검증, 개선 후 점수는 근거 필수, 감소율은 프로그램 계산(사고확률 아님)
  const R = { method: '빈도·강도법', freqMax: 5, sevMax: 5, freq: 4, sev: 3, basis: '[시험75] 난간 틈' };
  assert.equal((await call('PATCH', `/api/improve/${imp.id}`, { risk: R }, siteU)).status, 403);
  assert.equal((await call('PATCH', `/api/improve/${imp.id}`, { risk: { ...R, method: '체크리스트법' } }, user)).status, 400);
  assert.equal((await call('PATCH', `/api/improve/${imp.id}`, { risk: { ...R, freq: 9 } }, user)).status, 400, '척도 초과');
  assert.equal((await call('PATCH', `/api/improve/${imp.id}`, { risk: { ...R, freqMax: null, sevMax: null } }, user)).status, 400, '척도 없음(사내 기준 미등록)');
  assert.equal((await call('PATCH', `/api/improve/${imp.id}`, { risk: { ...R, freqAfter: 2, sevAfter: 2 } }, user)).status, 400, '개선 후 근거 필수');
  let rk = await call('PATCH', `/api/improve/${imp.id}`, { risk: R }, user);
  assert.equal(rk.status, 200); assert.equal(rk.body.item.riskEffect.before, 12); assert.equal(rk.body.item.riskEffect.after, null); assert.equal(rk.body.item.riskEffect.rate, null, '개선 후 미입력이면 감소율 없음');
  assert.equal(rk.body.item.riskEffect.label, '개선 후 점수 미입력');
  rk = await call('PATCH', `/api/improve/${imp.id}`, { risk: { ...R, freqAfter: 2, sevAfter: 2, afterBasis: '[시험75] 현장 확인: 결속 상태 양호', bands: '1-4:낮음, 5-9:보통, 10-25:높음' } }, user);
  assert.equal(rk.status, 200, JSON.stringify(rk.body)); const e = rk.body.item.riskEffect;
  assert.equal(e.before, 12); assert.equal(e.after, 4); assert.equal(e.rate, 66.7); assert.equal(e.label, '위험성 점수 감소'); assert.equal(e.level, '높음'); assert.equal(e.levelAfter, '낮음');
  assert.equal(rk.body.item.risk.source, 'user');
  assert.ok(!JSON.stringify(rk.body.item.compare || {}).includes('risk'), 'AI 비교가 점수를 만들지 않음');

  // D) 2단계 승인: 설정은 관리자만, 담당자 = 1차 검토(승인 대기), 최종 승인은 관리자 + 1차 검토자와 다른 사람
  assert.equal((await call('PUT', '/api/improve/settings', { approvalSteps: 2 }, user)).status, 403);
  assert.equal((await call('PUT', '/api/improve/settings', { approvalSteps: 3 }, admin)).status, 400);
  assert.equal((await call('PUT', '/api/improve/settings', { approvalSteps: 2 }, admin)).status, 200);
  ap = await call('POST', `/api/improve/${imp.id}/approve`, { opinion: '[시험75] 1차 검토' }, user);
  assert.equal(ap.status, 200, JSON.stringify(ap.body)); assert.equal(ap.body.step, 1); assert.equal(ap.body.item.state, '승인 대기'); assert.ok(ap.body.item.step1);
  assert.equal(await taskState(), '완료 확인 요청', '승인 대기는 업무 완료가 아님');
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '보류', note: 'x' }, user)).status, 409, '승인 대기에서는 승인·반려만');
  assert.equal((await call('POST', `/api/improve/${imp.id}/approve`, {}, user2)).status, 403, '최종 승인은 관리자');
  assert.equal((await call('POST', `/api/improve/${imp.id}/reject`, { reason: '[시험75] 사진 추가', kind: '추가자료 요청' }, admin)).status, 200);
  let it = await get(); assert.equal(it.state, '추가자료 요청'); assert.equal(it.step1, null, '반려 시 1차 검토 초기화');
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '검토 요청' }, siteU)).status, 200);
  assert.equal((await call('POST', `/api/improve/${imp.id}/approve`, {}, admin)).body.item.state, '승인 대기', '관리자도 1차 검토 가능');
  ap = await call('POST', `/api/improve/${imp.id}/approve`, {}, admin);
  assert.equal(ap.status, 409); assert.match(ap.body.error, /달라야/);
  await call('POST', `/api/improve/${imp.id}/reject`, { reason: '[시험75] 재검토', kind: '보완 필요' }, user);
  await call('POST', `/api/improve/${imp.id}/state`, { state: '검토 요청' }, siteU);
  await call('POST', `/api/improve/${imp.id}/approve`, { opinion: '[시험75] 1차' }, user);
  ap = await call('POST', `/api/improve/${imp.id}/approve`, { opinion: '[시험75] 최종' }, admin);
  assert.equal(ap.status, 200, JSON.stringify(ap.body)); assert.equal(ap.body.item.state, '승인 완료'); assert.equal(ap.body.step, 2);
  assert.equal(ap.body.item.approval.snapshot.risk.freqAfter, 2, '승인 당시 점수 보존'); assert.equal(ap.body.item.approval.snapshot.adequacy.result, '부분 적정');
  assert.ok(ap.body.item.approvals.some((x) => x.act === '1차 검토 승인') && ap.body.item.approvals.some((x) => x.act === '최종 승인'));
  assert.equal(await taskState(), '완료');

  // D) 개정 요청: 사유 필수·중복 방지·볼 수 없는 계정 404·조회 전용 403, 처리는 본사 담당자(반려/수용 → 승인 취소·재검토)
  const rr = `/api/improve/${imp.id}/revision-requests`;
  assert.equal((await call('POST', rr, {}, siteU)).status, 400);
  assert.equal((await call('POST', rr, { reason: 'x' }, viewer)).status, 403);
  assert.equal((await call('POST', rr, { reason: 'x' }, siteU2)).status, 404);
  let q = await call('POST', rr, { reason: '[시험75] 개선 후 사진 날짜 오기' }, siteU);
  assert.equal(q.status, 200); const rid = q.body.item.revReqs[0].id;
  assert.equal((await call('POST', rr, { reason: '또' }, siteU)).status, 409);
  assert.equal((await call('POST', `${rr}/${rid}`, { accept: true, note: 'x' }, siteU)).status, 403);
  assert.equal((await call('POST', `${rr}/${rid}`, { accept: false }, user)).status, 400, '처리 의견 필수');
  q = await call('POST', `${rr}/${rid}`, { accept: false, note: '[시험75] 날짜는 업무 기록과 같음' }, user);
  assert.equal(q.status, 200); assert.equal(q.body.item.revReqs[0].status, '반려'); assert.equal(q.body.item.state, '승인 완료');
  q = await call('POST', rr, { reason: '[시험75] 판단 재검토 요청' }, siteU); const rid2 = q.body.item.revReqs[1].id;
  q = await call('POST', `${rr}/${rid2}`, { accept: true, note: '[시험75] 재검토' }, user);
  assert.equal(q.status, 200); assert.equal(q.body.item.state, '검토 필요'); assert.equal(q.body.item.approval.at, ap.body.item.approval.at, '최초 승인 기록 보존');
  assert.equal(await taskState(), '검토 중');
  assert.equal((await call('POST', `${rr}/${rid2}`, { accept: true, note: 'x' }, user)).status, 404, '이미 처리된 요청');

  // 다시 승인(2단계) 후 재점검: 예정일 필수 → 적정이면 승인 완료 유지, 재발견이면 재발견(승인 취소 표시)
  await call('POST', `/api/improve/${imp.id}/approve`, {}, user); await call('POST', `/api/improve/${imp.id}/approve`, {}, admin);
  assert.equal((await get()).state, '승인 완료');
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '재점검 예정' }, user)).status, 400, '재점검 예정일 필수');
  assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: '재점검 예정', recheckAt: '2099-03-01' }, user)).status, 200);
  assert.equal(await taskState(), '완료', '재점검 예정 동안 업무 완료 유지');
  assert.equal((await call('POST', `/api/improve/${imp.id}/recheck`, { result: '적정', note: 'x' }, siteU)).status, 403);
  assert.equal((await call('POST', `/api/improve/${imp.id}/recheck`, { result: '적정' }, user)).status, 400);
  q = await call('POST', `/api/improve/${imp.id}/recheck`, { result: '적정', note: '[시험75] 재점검 이상 없음' }, user);
  assert.equal(q.status, 200); assert.equal(q.body.item.state, '승인 완료'); assert.equal(q.body.item.recheck.length, 1);
  assert.equal((await call('POST', `/api/improve/${imp.id}/recheck`, { result: '적정', note: 'x' }, user)).status, 409);
  await call('POST', `/api/improve/${imp.id}/state`, { state: '재점검 예정' }, user);
  q = await call('POST', `/api/improve/${imp.id}/recheck`, { result: '재발견', note: '[시험75] 결속 풀림' }, user);
  assert.equal(q.status, 200); assert.equal(q.body.item.state, '재발견'); assert.ok(q.body.item.approvals.some((x) => x.act === '재점검 재발견'));
  assert.equal(await taskState(), '개선 요청', '재발견 → 개선조치 상태 개선 요청');
  assert.ok((await get()).nextStates.includes('개선 요청'));

  // K) 개선효과 관리대장(Excel): 점수·감소율·주의 문구, 볼 수 없는 계정은 0건
  const ExcelJS = (await import('exceljs')).default;
  const x1 = await raw('/api/improve/export', user); assert.equal(x1.status, 200); assert.equal(x1.buf.subarray(0, 2).toString(), 'PK');
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(x1.buf); const ws = wb.worksheets[0];
  const rows = []; ws.eachRow((r) => rows.push(r.values.slice(1)));
  assert.match(String(rows[1][0]), /사고 발생확률의 감소를 뜻하지 않습니다/);
  const dr = rows.find((r) => r[3] === hz.name); assert.ok(dr, JSON.stringify(rows.slice(0, 7)));
  assert.equal(dr[11], 12); assert.equal(dr[12], 4); assert.equal(dr[14], 66.7); assert.equal(dr[8], '부분 적정');
  assert.match(String(rows[rows.length - 1][0]), /대상 1건 · 개선 전·후 점수가 모두 입력된 건 1건/);
  const x2 = await raw('/api/improve/export', siteU2); const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(x2.buf);
  const last = []; wb2.worksheets[0].eachRow((r) => last.push(r.values.slice(1)));
  assert.match(String(last[last.length - 1][0]), /대상 0건/);
  // 보고서에 적정성·점수 포함(PDF 생성 확인)
  const pdf = await raw(`/api/improve/report?ids=${imp.id}&format=pdf`, user); assert.equal(pdf.status, 200); assert.equal(pdf.buf.subarray(0, 4).toString(), '%PDF');
  assert.equal((await call('PUT', '/api/improve/settings', { approvalSteps: 1 }, admin)).status, 200);
  // 설정 키 보호: 일반 설정 저장으로는 바뀌지 않음
  await call('PUT', '/api/settings', { improve: { approvalSteps: 2 } }, admin);
  assert.equal((await call('GET', '/api/improve/settings', null, user)).body.settings.approvalSteps, 1);
});
