// 7.5단계 7차(7-T) 실무 통합 시나리오 5종 + 기존 시험에 없던 항목 보강.
// 시나리오 1 레미콘 B/P 계량층 안전난간 · 2 석산 컨베이어 방호장치 · 3 믹서트럭 이동통로 · 4 동일 설비 반복 지적 · 5 여러 사업장 분기 실적.
// 보강: 05 복수사진(개선 중·개선 후), 22 담당자 지정, 24 개선계획, 26 추가자료 요청 → 28 재제출, 74 백업 → 복원(없는 기록만 되살림·현재 기록 유지).
// Gemini는 로컬 모의 서버만 사용한다(에뮬레이터 demo-safety 전용, 실행 시 자료를 지운다. 운영 금지). 사진은 시험용 생성 그림(실제 현장 사진 아님).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3382, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function makeJpeg(w, h, seed = 0) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r = 130 + seed * 7, g = 150, b = 165 - seed * 5;
    if (y > h * 0.3 && y < h * 0.36 && (x < w * 0.4 || x > w * 0.6 || seed % 2 === 0)) { r = 240; g = 200; b = 20; }
    if ((x * 2 + y + seed) % 11 === 0) { r -= 40; g -= 40; b -= 40; }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return jpeg.encode({ data, width: w, height: h }, 85).data;
}
// 모의 AI 위험요인(시나리오별): 테스트가 다음 응답을 고른다
const HAZ = {
  rail: { name: '[모의] 계량층 안전난간 훼손', category: '안전난간 상태', fact: '난간 중간대가 끊겨 있음', improvement: '난간 교체' },
  guard: { name: '[모의] 컨베이어 방호덮개 없음', category: '방호장치 상태', fact: '회전부 덮개가 보이지 않음', improvement: '방호덮개 설치' },
  path: { name: '[모의] 믹서트럭 이동통로 보행자 동선 혼재', category: '차량과 근로자 동선 혼재', fact: '보행 통로 표시 없음', improvement: '보행 통로 구획' },
  screw: { name: '[모의] 스크류 컨베이어 점검구 개방', category: '끼임 위험요인', fact: '점검구 덮개가 열려 있음', improvement: '덮개 고정' },
};
const CMP = {
  improved: { status: 'improved', sameTarget: 'same', beforeFacts: ['[모의] 기존 위험'], afterFacts: ['[모의] 교체된 모습'], changes: ['[모의] 교체'], improved: ['[모의] 외관상 개선'], remaining: [], newHazards: [], improvedAreas: [], fieldChecks: ['[모의] 고정 상태 현장 확인'], recommendations: [], basis: '[모의]', cannotJudge: [] },
  field: { status: 'field', sameTarget: 'same', beforeFacts: ['[모의] 덮개 없음'], afterFacts: ['[모의] 덮개 외관 보임'], changes: ['[모의] 덮개 설치'], improved: [], remaining: [], newHazards: [], improvedAreas: [], fieldChecks: ['[모의] 방호장치 작동·연동 상태 현장 확인'], recommendations: [], basis: '[모의]', cannotJudge: ['[모의] 방호장치 내부 기능은 사진으로 확인 불가'] },
};

test('7.5 7차: 실무 통합 시나리오 5종·복수사진·담당자 지정·재제출·백업 복원', { skip, timeout: 900000 }, async (t) => {
  let nextHaz = 'rail', nextCmp = 'improved'; const calls = [];
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      calls.push(b);
      const isCmp = b.includes('사진 순서: 개선 전');
      const out = isCmp ? CMP[nextCmp] : { sceneFacts: ['[모의] 시험 장면'], hazards: [{ ...HAZ[nextHaz], priority: 'high', box_2d: [290, 380, 360, 620], confidence: 0.7 }], goods: [], cannotJudge: [] };
      rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } }));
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

  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} }); return { status: r.status, type: r.headers.get('content-type') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
  const postFile = async (url, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'f.jpg'); fd.append('thumb', new Blob([makeJpeg(160, 120)], { type: 'image/jpeg' }), 't.jpg');
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const today = kstToday();

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mkSite = async (name, industry) => (await call('POST', '/api/records', { type: 'site', force: true, data: { name, industry } }, admin)).body.record.id;
  const siteR = await mkSite('[DEMO] 가상 레미콘 사업장', '레미콘'); const siteQ = await mkSite('[DEMO] 가상 석산 사업장', '석산'); const siteA = await mkSite('[DEMO] 가상 아스콘 사업장', '아스콘');
  for (const [email, role, siteIds] of [['p757user@example.com', 'user'], ['p757site@example.com', 'site', [siteR]], ['p757siteq@example.com', 'site', [siteQ]]]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험77] ${role}`, password: 'p77pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, siteU, siteUQ] = await Promise.all(['p757user', 'p757site', 'p757siteq'].map((n) => signIn(`${n}@example.com`, 'p77pass123')));
  const userUid = (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'p757user@example.com', password: 'p77pass123', returnSecureToken: true }) })).json()).localId;
  assert.ok(userUid, '담당자 uid');
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true, userDaily: 60 }, admin)).status, 200);

  // 점검 → 사진 → 개인정보 확인 → AI 분석(모의) → 위험요인
  let seed = 1;
  const inspect = async (tok, haz, data) => {
    nextHaz = haz;
    const ins = (await call('POST', '/api/inspect', { scope: 'site', ...data }, tok)).body.inspection; assert.ok(ins?.id, JSON.stringify(data));
    const up = await postFile(`/api/inspect/${ins.id}/photos`, makeJpeg(800, 600, seed++), tok, { name: `${data.equipment} 사진` }); assert.equal(up.status, 200, JSON.stringify(up.body));
    await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, tok);
    assert.equal((await call('POST', `/api/inspect/photos/${up.body.photo.id}/analyze`, { consent: true }, tok)).status, 200);
    const ph = (await call('GET', `/api/inspect/${ins.id}`, null, tok)).body.photos[0];
    const h = ph.hazards.find((x) => x.name === HAZ[haz].name); assert.ok(h, `${haz} 위험요인`);
    return { ins, ph, hid: h.hid, key: `${ph.id}:${h.hid}` };
  };
  const after = async (imp, tok, stage = '개선 후') => {
    const r = await postFile(`/api/improve/${imp}/after`, makeJpeg(1000, 750, seed++), tok, { name: stage, stage }); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await call('POST', `/api/improve/${imp}/after/${r.body.photo.id}/privacy-ok`, {}, tok)).status, 200); return r.body.photo.id;
  };
  const state = async (imp, st, tok, extra = {}) => { const r = await call('POST', `/api/improve/${imp}/state`, { state: st, ...extra }, tok); assert.equal(r.status, 200, `${st}: ${JSON.stringify(r.body)}`); return r.body.item; };
  const review = async (imp, judgement, fieldNote) => { const r = await call('PATCH', `/api/improve/${imp}`, { judgement, fieldResult: '현장 확인 — 적정', fieldNote, opinion: '[시험77] 현장 확인 후 적정', improveKind: '근본 개선' }, user); assert.equal(r.status, 200, JSON.stringify(r.body)); };
  const approve = async (imp) => { const r = await call('POST', `/api/improve/${imp}/approve`, { opinion: '[시험77] 승인' }, user); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.item.state, '승인 완료'); return r.body.item; };
  const sig = (buf, s) => buf.subarray(0, s.length).toString() === s;

  // ══ 시나리오 1: 레미콘 B/P 계량층 안전난간 훼손 → 개선요청 → 난간 교체 후 사진 → 비교 → 현장 확인 기록 → 수시위험성평가 초안 → 개선결과보고서 ══
  const s1 = await inspect(user, 'rail', { title: '[시험77] B/P 계량층 점검', date: addDays(today, -12), site: siteR, industry: '레미콘', area: 'B/P 계량층', equipment: '안전난간', process: '계량' });
  let r = await call('POST', '/api/improve', { photoId: s1.ph.id, hid: s1.hid, dueAt: addDays(today, 7) }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const imp1 = r.body.item.id; assert.equal(r.body.item.state, '신규');
  { const dup = await call('POST', '/api/improve', { photoId: s1.ph.id, hid: s1.hid }, user); assert.equal(dup.body.duplicate, true, '같은 지적사항은 새로 만들지 않고 진행 중 검토를 돌려줌'); assert.equal(dup.body.item.id, imp1); }
  // 22 담당자 지정(본사 담당자만) · 23 기한 · 24 개선계획
  assert.equal((await call('PATCH', `/api/improve/${imp1}`, { assignee: userUid }, siteU)).status, 403, '사업장 계정은 담당자 지정 불가');
  r = await call('PATCH', `/api/improve/${imp1}`, { assignee: userUid, dueAt: addDays(today, 10) }, admin); assert.equal(r.status, 200); assert.equal(r.body.item.dueAt, addDays(today, 10));
  assert.equal((await call('GET', `/api/improve/${imp1}`, null, user)).body.item.assignee, userUid, '담당자 지정 저장');
  await state(imp1, '개선 요청', user);
  r = await call('PATCH', `/api/improve/${imp1}`, { adequacy: { rootPlan: '[시험77] 계량층 난간 전체 교체(용접 고정)', rootDue: addDays(today, 9) } }, siteU); assert.equal(r.status, 200, '사업장 담당자가 개선계획 입력');
  await state(imp1, '계획 수립', siteU); await state(imp1, '개선 진행 중', siteU);
  // 05 복수사진: 개선 중 + 개선 후 두 장
  await after(imp1, siteU, '개선 중'); await after(imp1, siteU, '개선 후');
  let it = (await call('GET', `/api/improve/${imp1}`, null, user)).body.item;
  assert.equal(it.after.filter((a) => !a.deletedAt).length, 2, '개선 중·개선 후 두 장'); assert.equal(it.state, '개선결과 등록');
  nextCmp = 'improved'; calls.length = 0;
  r = await call('POST', `/api/improve/${imp1}/compare`, { consent: true }, siteU); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.item.compare.status, 'improved'); assert.equal(r.body.item.state, '개선결과 등록', 'AI 비교는 상태를 바꾸지 않음'); assert.equal(r.body.item.compare.mock, true);
  assert.equal(calls.length, 1, '비교 AI 호출 1회');
  await state(imp1, '검토 요청', siteU);
  await review(imp1, 'improved', '[시험77] 난간 교체·용접 고정 현장 확인, 중간대 높이 확인');
  it = await approve(imp1); assert.match(JSON.stringify(it.approval), /현장 확인/);
  r = await call('POST', `/api/inspect/${s1.ins.id}/ra-draft`, { kind: '수시 위험성평가', hids: [s1.hid] }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.rows, 1); assert.match(r.body.notice, /초안/);
  const ra = (await call('GET', '/api/records/sync', null, user)).body.records.find((y) => y.id === r.body.record.id); assert.equal(ra?.type, 'ra', '위험성평가 작업표 생성'); assert.equal(ra.demo, true, '모의 분석 초안은 [DEMO]');
  assert.ok(JSON.stringify(ra.data).includes('안전난간'), '위험요인이 작업표에 들어감');
  let x = await raw(`/api/improve/report?ids=${imp1}&format=pdf`, user); assert.equal(x.status, 200); assert.ok(sig(x.buf, '%PDF'), '개선결과보고서 PDF');
  x = await raw(`/api/improve/report?ids=${imp1}&format=pptx`, user); assert.equal(x.status, 200); assert.ok(sig(x.buf, 'PK'), '개선결과보고서 PPTX');

  // ══ 시나리오 2: 석산 컨베이어 방호장치 → 기존 점검이력 → 개선조치 → 외관 비교 → 추가 현장확인(추가자료 요청) → 재제출 → 검토 → 교육자료 ══
  const s2old = await inspect(user, 'guard', { title: '[시험77] 석산 지난 점검', date: addDays(today, -40), site: siteQ, industry: '석산', area: '파쇄장', equipment: '컨베이어', process: '선별' });
  const s2 = await inspect(user, 'guard', { title: '[시험77] 석산 컨베이어 점검', date: addDays(today, -9), site: siteQ, industry: '석산', area: '파쇄장', equipment: '컨베이어', process: '선별' });
  const eq = (await call('POST', '/api/ims/equip', { name: '컨베이어', site: siteQ, location: '파쇄장', cycleDays: 30 }, user)).body.item; assert.ok(eq?.id);
  assert.equal((await call('POST', `/api/ims/equip/${eq.id}/link`, { insIds: [s2old.ins.id, s2.ins.id] }, user)).status, 200);
  const eqd = (await call('GET', `/api/ims/equip/${eq.id}`, null, siteUQ)).body; assert.ok(JSON.stringify(eqd).includes('[시험77] 석산 지난 점검'), '설비별 기존 점검이력');
  const imp2 = (await call('POST', '/api/improve', { photoId: s2.ph.id, hid: s2.hid, dueAt: addDays(today, 5) }, user)).body.item.id;
  const cand = (await call('GET', `/api/improve/${imp2}/before-candidates`, null, user)).body.items;
  assert.ok(cand.some((c) => c.insId === s2old.ins.id), '지난 점검 사진을 개선 전 사진 후보로'); assert.ok(cand.some((c) => c.same));
  await state(imp2, '개선 진행 중', siteUQ); await after(imp2, siteUQ);
  nextCmp = 'field';
  r = await call('POST', `/api/improve/${imp2}/compare`, { consent: true }, siteUQ); assert.equal(r.status, 200);
  assert.equal(r.body.item.compare.status, 'field', '외관만으로 확정하지 않고 현장확인 필요'); assert.ok(r.body.item.compare.cannotJudge.some((c) => /내부 기능/.test(c)));
  await state(imp2, '검토 요청', siteUQ);
  r = await call('POST', `/api/improve/${imp2}/reject`, { kind: '추가자료 요청', reason: '[시험77] 덮개 고정 볼트·연동장치 사진 추가' }, user); assert.equal(r.status, 200); assert.equal(r.body.item.state, '추가자료 요청');
  assert.equal((await call('POST', `/api/improve/${imp2}/approve`, {}, user)).status, 409, '추가자료 요청 중에는 판단 없이 승인 불가');
  // 28 재제출: 추가 사진 → 검토 요청
  await after(imp2, siteUQ);
  it = (await call('GET', `/api/improve/${imp2}`, null, user)).body.item; assert.ok(['추가자료 요청', '개선결과 등록'].includes(it.state), it.state);
  if (it.state !== '검토 요청') await state(imp2, '검토 요청', siteUQ);
  await review(imp2, 'improved', '[시험77] 덮개 고정·인터록 작동 현장 확인');
  await approve(imp2);
  it = (await call('GET', `/api/improve/${imp2}`, null, user)).body.item;
  assert.ok(it.approvals.some((a) => a.act === '추가자료 요청') && it.approvals.some((a) => a.act === '승인'), '추가자료 요청·승인 기록 모두 보존');
  x = await raw(`/api/imp5/edu?kind=regular&format=pptx&ids=${imp2}&modes=find,discuss,compare`, user); assert.equal(x.status, 200, x.buf.toString().slice(0, 200)); assert.ok(sig(x.buf, 'PK'), '교육자료 PPTX');

  // ══ 시나리오 3: 믹서트럭 이동통로 → 위험지도 표시 → 개선요청 → 비교 → 우수 개선사례 검토 → TBM 자료 ══
  const s3 = await inspect(user, 'path', { title: '[시험77] 출하장 점검', date: addDays(today, -8), site: siteR, industry: '레미콘', area: '출하장', equipment: '믹서트럭', process: '출하' });
  const map = (await call('POST', '/api/ims/maps', { name: '[시험77] 출하장 배치', site: siteR, kind: '구역만 등록(도면 없음)', zones: [{ name: '출하장', x: 0, y: 0, w: 600, h: 1000 }, { name: '세차장', x: 600, y: 0, w: 400, h: 1000 }] }, user)).body.item;
  assert.ok(map?.id); assert.equal(map.scope, 'private', '도면·위치는 기본 비공개');
  const hzList = (await call('GET', `/api/ims/maps/${map.id}/hazards`, null, user)).body.items; assert.ok(hzList.some((h) => h.key === s3.key), '지도에 올릴 위험요인 후보');
  r = await call('POST', `/api/ims/maps/${map.id}/pins`, { x: 300, y: 500, photoId: s3.ph.id, hid: s3.hid }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.item.pins[0].status, 'high'); const zs = Object.fromEntries(r.body.item.zones.map((z) => [z.name, z]));
  assert.equal(zs['출하장'].total, 1); assert.match(zs['세차장'].label, /미점검/, '점검 없는 구역은 미점검(안전 아님)');
  const imp3 = (await call('POST', '/api/improve', { photoId: s3.ph.id, hid: s3.hid, dueAt: addDays(today, 5) }, user)).body.item.id;
  await state(imp3, '개선 요청', user); await state(imp3, '개선 진행 중', siteU); await after(imp3, siteU);
  nextCmp = 'improved'; assert.equal((await call('POST', `/api/improve/${imp3}/compare`, { consent: true }, siteU)).status, 200);
  await state(imp3, '검토 요청', siteU); await review(imp3, 'improved', '[시험77] 보행 통로 구획·안전펜스 설치 확인'); await approve(imp3);
  assert.equal((await call('GET', `/api/ims/maps/${map.id}`, null, user)).body.item.pins[0].status, 'done', '승인 후 지도 핀 개선 완료');
  const cands = (await call('GET', '/api/imp5/candidates', null, user)).body.items; assert.ok(cands.some((c) => c.improveId === imp3), '우수사례 후보(승인 완료만)');
  r = await call('POST', '/api/imp5/best', { improveId: imp3, criteria: ['hazard'], source: 'program' }, user); assert.equal(r.status, 201, JSON.stringify(r.body)); const best = r.body.item;
  assert.equal((await call('POST', `/api/imp5/best/${best.id}/state`, { to: '검토 요청' }, user)).status, 400, '개선내용 없이 검토 요청 불가');
  assert.equal((await call('PUT', `/api/imp5/best/${best.id}`, { problem: '[시험77] 믹서트럭과 보행자 동선 혼재', work: '[시험77] 보행 통로 구획·안전펜스 설치' }, user)).status, 200);
  assert.equal((await call('POST', `/api/imp5/best/${best.id}/state`, { to: '검토 요청' }, user)).status, 200);
  r = await call('POST', `/api/imp5/best/${best.id}/approve`, { opinion: '[시험77] 우수' }, admin); assert.equal(r.status, 200); assert.equal(r.body.item.state, '우수사례 승인');
  x = await raw(`/api/imp5/edu?kind=tbm&format=pdf&ids=${imp3}&best=${best.id}`, user); assert.equal(x.status, 200, x.buf.toString().slice(0, 200)); assert.ok(sig(x.buf, '%PDF'), 'TBM 자료 PDF');

  // ══ 시나리오 4: 동일 설비 반복 지적 → 과거 개선이력 → 재발 의심 → 원인 검토 → 특별점검표 → 후속 업무 ══
  const s4a = await inspect(user, 'screw', { title: '[시험77] 스크류 컨베이어 1차', date: addDays(today, -30), site: siteR, industry: '레미콘', area: '시멘트 사일로', equipment: '스크류 컨베이어', process: '저장' });
  const imp4 = (await call('POST', '/api/improve', { photoId: s4a.ph.id, hid: s4a.hid, dueAt: addDays(today, -20) }, user)).body.item.id;
  await state(imp4, '개선 진행 중', user); await after(imp4, user); await state(imp4, '검토 요청', user); await review(imp4, 'improved', '[시험77] 점검구 덮개 고정 확인'); await approve(imp4);
  const s4b = await inspect(user, 'screw', { title: '[시험77] 스크류 컨베이어 2차', date: today, site: siteR, industry: '레미콘', area: '시멘트 사일로', equipment: '스크류 컨베이어', process: '저장' });
  r = await call('GET', '/api/ims/recur?period=12m', null, user); assert.equal(r.status, 200);
  const cg = r.body.candidates.find((c) => JSON.stringify(c).includes(s4a.key) && JSON.stringify(c).includes(s4b.key)); assert.ok(cg, `반복 후보: ${JSON.stringify(r.body.candidates).slice(0, 300)}`);
  r = await call('POST', '/api/ims/recur', { members: [s4a.key, s4b.key], title: '[시험77] 스크류 컨베이어 점검구' }, user); assert.equal(r.status, 200, JSON.stringify(r.body)); const gid = r.body.item.id;
  let g = (await call('GET', `/api/ims/recur/${gid}`, null, user)).body.item;
  assert.ok(JSON.stringify(g).includes('개선완료 후 재발 의심'), '승인된 개선 뒤 다시 발견 → 재발 의심'); assert.ok(g.members.some((m) => m.improveId === imp4 && m.doneAt && m.state === '승인 완료'), '과거 개선이력(승인일) 함께 표시');
  r = await call('PATCH', `/api/ims/recur/${gid}`, { rootCause: '[시험77] 덮개 고정 방식이 진동에 약함' }, user); assert.equal(r.status, 200);
  r = await call('POST', '/api/ims/cl/generate', { ctype: '특별 안전점검', site: siteR }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.item.items.some((i) => /반복 위험요인 묶음/.test(i.source)), '특별점검표에 반복 위험요인 반영'); assert.ok(r.body.item.items.every((i) => i.result === '미점검'));
  r = await call('POST', `/api/ims/recur/${gid}/task`, { kind: '특별점검 추천' }, user); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.task.code, '후속 업무 등록');

  // ══ 시나리오 5: 여러 사업장 분기 실적 → 완료율 → 미개선·기한초과 → 반복 위험요인 → 경영진 보고서 ══
  const s5 = await inspect(user, 'rail', { title: '[시험77] 아스콘 점검', date: addDays(today, -2), site: siteA, industry: '아스콘', area: '플랜트', equipment: '계단', process: '생산' });
  const imp5 = (await call('POST', '/api/improve', { photoId: s5.ph.id, hid: s5.hid, dueAt: addDays(today, -1) }, user)).body.item.id; // 기한 지난 미완료
  assert.equal((await call('POST', '/api/improve', { photoId: s4b.ph.id, hid: s4b.hid, dueAt: addDays(today, 20) }, user)).status, 200); // 재발 건 개선요청(미완료, 기한 전)
  r = await call('GET', `/api/imp4/perf?period=custom&from=${addDays(today, -60)}&to=${today}&unit=site`, null, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const G = Object.fromEntries(r.body.groups.map((x) => [x.label, x]));
  const gR = G['[DEMO] 가상 레미콘 사업장'], gQ = G['[DEMO] 가상 석산 사업장'], gA = G['[DEMO] 가상 아스콘 사업장'];
  assert.deepEqual([gR.requested, gR.done, gR.open, gR.overdue], [4, 3, 1, 0], JSON.stringify(gR));
  assert.equal(gR.doneRate.text, '75% (3/4)'); assert.equal(gQ.doneRate.text, '100% (1/1)');
  assert.deepEqual([gA.requested, gA.done, gA.open, gA.overdue], [1, 0, 1, 1], '아스콘: 기한 초과 미완료 1');
  assert.equal(gA.doneRate.text, '0% (0/1)'); assert.equal(gA.avgDays, null, '완료 없음 → 평균 소요일 없음(0으로 표시 안 함)');
  assert.ok(gR.repeat >= 1, '반복 지적 묶음 반영');
  x = await raw(`/api/imp5/outputs/quarterly?format=pdf`, user); assert.equal(x.status, 200, x.buf.toString().slice(0, 200)); assert.ok(sig(x.buf, '%PDF'), '분기 실적 보고서');
  x = await raw(`/api/imp5/outputs/exec?format=pptx&month=${today.slice(0, 7)}`, user); assert.equal(x.status, 200); assert.ok(sig(x.buf, 'PK'), '경영진 1페이지 요약(PPTX)');
  x = await raw(`/api/imp5/outputs/open?format=xlsx&from=${addDays(today, -60)}&to=${today}`, user); assert.equal(x.status, 200); assert.ok(sig(x.buf, 'PK'), '사업장별 미개선 현황 Excel');
  x = await raw(`/api/imp5/outputs/exec?format=pdf&month=${today.slice(0, 7)}`, siteUQ); assert.equal(x.status, 200, '사업장 계정은 자기 사업장 범위로 생성');

  // ══ 74 백업 → 복원: 지금 없는 기록만 되살리고 현재 기록(승인 이력 포함)은 덮어쓰지 않음 ══
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const path = r.body.path || r.body.backup?.path || (await call('GET', '/api/admin/backups', null, admin)).body.list?.[0]?.path; assert.match(String(path), /^backups\//, JSON.stringify(r.body));
  // 백업 뒤: imp3 기록을 직접 지워 장애를 흉내(에뮬레이터 전용), imp1은 승인 후 수정(현재 기록이 더 새로움)
  const del = await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/inspect_improves/${imp3}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }); assert.equal(del.status, 200);
  assert.equal((await call('GET', `/api/improve/${imp3}`, null, user)).status, 404);
  assert.equal((await call('PATCH', `/api/improve/${imp1}`, { opinion: '[시험77] 백업 후 수정', reason: '[시험77] 의견 보완' }, user)).status, 200);
  assert.equal((await call('POST', '/api/admin/restore', { path, preview: true }, user)).status, 403, '복원은 관리자만');
  r = await call('POST', '/api/admin/restore', { path, preview: true }, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.inspect.inspect_improves, { restore: 1, kept: 5 }, JSON.stringify(r.body.inspect)); assert.equal(r.body.inspect.inspections.restore, 0);
  r = await call('POST', '/api/admin/restore', { path, checksum: r.body.checksum }, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.report.inspect.inspect_improves, { restored: 1, kept: 5 });
  it = (await call('GET', `/api/improve/${imp3}`, null, user)).body.item; assert.equal(it?.state, '승인 완료', '지워진 개선 검토가 승인 기록과 함께 돌아옴'); assert.ok(it.approvals.length >= 1);
  assert.equal((await raw(`/api/improve/${imp3}/after/${it.after[0].id}/image?kind=thumb`, user)).status, 200, '사진 파일은 Storage에 남아 다시 보임');
  it = (await call('GET', `/api/improve/${imp1}`, null, user)).body.item; assert.equal(it.review.opinion, '[시험77] 백업 후 수정', '현재 기록은 백업 시점으로 덮어쓰지 않음'); assert.equal(it.revisions.length, 1, '승인 후 수정 이력 유지');
  assert.equal((await call('GET', `/api/ims/maps/${map.id}`, null, user)).body.item.pins[0].status, 'done', '지도 핀과 연결 유지');
});
