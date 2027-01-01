// 7.5단계 3차(E·F·G·H·I): 반복 위험요인 후보·확정·재발 분류, 설비 이력·QR(로그인·권한 재확인), 위험지도(비공개 기본·미점검 표시),
// 맞춤 점검표(근거 구분·배점·AI 추천 동의·개정), 모바일 점검(버전 충돌 409·미점검 자동 적정 없음·개선요청 업무), 사업장 계정 노출.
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
const PORT = 3374, BASE = `http://127.0.0.1:${PORT}`;

function makeJpeg(w, h, seed = 0) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r = 150, g = 150, b = 155;
    if (y > h * 0.3 && y < h * 0.34 && (x < w * 0.4 || x > w * 0.6)) { r = 240; g = 200; b = 20; }
    if ((x + y + seed) % 7 === 0) { r -= 40; g -= 40; b -= 40; }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return jpeg.encode({ data, width: w, height: h }, 85).data;
}

test('7.5 3차: 반복 위험요인·설비 이력·QR·위험지도·맞춤 점검표·모바일 점검·사업장 노출', { skip, timeout: 300000 }, async (t) => {
  const calls = [];
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      calls.push(b); const cl = b.includes('자체 안전점검표');
      const out = cl ? { items: [{ field: '[모의] 전기', target: '분전반', content: '[모의] 분전반 문 닫힘·잠금 상태', method: '눈으로 확인', criterion: '문 닫힘' }, { field: '중복', content: '[시험75] 직접 넣은 항목' }] }
        : { sceneFacts: ['[모의] 노란 난간 중앙에 틈'], hazards: [{ name: '[모의] 난간 중앙 틈', category: '안전난간 상태', fact: '난간 가운데가 끊겨 있음', priority: 'high', improvement: '난간 연결', box_2d: [290, 400, 350, 600] }] };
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
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${tok}` } }); return { status: r.status, type: r.headers.get('content-type') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
  const postFile = async (url, field, buf, tok, extra = {}, type = 'image/jpeg') => {
    const fd = new FormData(); fd.append(field, new Blob([buf], { type }), 'f.jpg'); for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const fsDoc = async (path) => (await (await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })).json()).fields;

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const site1 = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 레미콘 사업장', industry: '레미콘' } }, admin)).body.record.id;
  const site2 = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 석산 사업장', industry: '석산' } }, admin)).body.record.id;
  for (const [email, role, siteIds] of [['p753user@example.com', 'user'], ['p753user2@example.com', 'user'], ['p753view@example.com', 'viewer'], ['p753site@example.com', 'site', [site1]], ['p753site2@example.com', 'site', [site2]]]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험75] ${role}`, password: 'p75pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, user2, viewer, siteU, siteU2] = await Promise.all(['p753user', 'p753user2', 'p753view', 'p753site', 'p753site2'].map((n) => signIn(`${n}@example.com`, 'p75pass123')));
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true, userDaily: 30 }, admin)).status, 200);

  // 준비: 점검 → 사진 → 개인정보 확인 → AI 분석(모의) → 위험요인
  const mk = async (tok, data, seed) => {
    const ins = (await call('POST', '/api/inspect', { scope: 'site', industry: '레미콘', area: '플랜트 2층', equipment: '건조기', ...data }, tok)).body.inspection; assert.ok(ins?.id, JSON.stringify(data));
    const up = await postFile(`/api/inspect/${ins.id}/photos`, 'work', makeJpeg(800, 600, seed), tok, { name: `사진${seed}` }); assert.equal(up.status, 200, JSON.stringify(up.body));
    await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, tok);
    const an = await call('POST', `/api/inspect/photos/${up.body.photo.id}/analyze`, { consent: true }, tok); assert.equal(an.status, 200, JSON.stringify(an.body));
    const ph = (await call('GET', `/api/inspect/${ins.id}`, null, tok)).body.photos[0]; const hid = ph.hazards.find((h) => h.priority === 'high').hid;
    return { ins, ph, hid, key: `${ph.id}:${hid}` };
  };
  const i1 = await mk(user, { title: '[시험75] 1월 점검', date: '2026-01-05', site: site1 }, 1);
  const i2 = await mk(user, { title: '[시험75] 3월 점검', date: '2026-03-05', site: site1 }, 2);
  const iP = await mk(user2, { title: '[시험75] 다른 사람 개인 점검', date: '2026-02-01', site: site1, scope: 'private' }, 3);
  const iS2 = await mk(admin, { title: '[시험75] 다른 사업장 점검', date: '2026-02-10', site: site2, industry: '석산', area: '파쇄장', equipment: '크러셔' }, 4);

  // E) 반복 위험요인 후보: 볼 수 있는 점검만, 같은 사업장·위치·유형 2개 점검 이상
  let r = await call('GET', '/api/ims/recur?period=12m', null, user);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.candidates.length, 1); assert.deepEqual(r.body.candidates[0].items.map((x) => x.key).sort(), [i1.key, i2.key].sort(), '개인 점검·다른 사업장 제외');
  assert.equal(r.body.groups.length, 0); assert.match(r.body.note, /담당자가 확인/);
  assert.equal((await call('GET', '/api/ims/recur?period=12m', null, siteU)).body.candidates.length, 1);
  r = await call('GET', '/api/ims/recur?period=12m', null, siteU2); assert.equal(r.body.candidates.length, 0); assert.equal(r.body.totals.occurrences, 1, '자기 사업장(석산) 기록만');
  assert.equal((await call('POST', '/api/ims/recur', { members: [i1.key, iP.key] }, user)).status, 404, '볼 수 없는 기록 연결 불가');
  assert.equal((await call('POST', '/api/ims/recur', { members: [i1.key, iS2.key] }, admin)).status, 400, '다른 사업장은 한 묶음 불가');
  assert.equal((await call('POST', '/api/ims/recur', { members: [i1.key] }, user)).status, 400);
  assert.equal((await call('POST', '/api/ims/recur', { members: [i1.key, i2.key] }, viewer)).status, 403);
  r = await call('POST', '/api/ims/recur', { members: [i1.key, i2.key], title: '[시험75] 건조기 난간 틈' }, user);
  assert.equal(r.status, 200, JSON.stringify(r.body)); const gid = r.body.item.id;
  assert.deepEqual(r.body.item.members.map((x) => x.cls), ['최초 발견', '기존 미완료 사항'], '개선 확인 전 재확인은 재발 아님'); assert.equal(r.body.item.recur, 0);
  assert.equal((await call('POST', '/api/ims/recur', { members: [i1.key, i2.key] }, user)).status, 409, '이미 연결된 기록');
  assert.equal((await call('GET', '/api/ims/recur?period=12m', null, user)).body.candidates.length, 0, '확정 후 후보에서 빠짐');
  assert.equal((await call('GET', `/api/ims/recur/${gid}`, null, siteU2)).status, 404);
  r = await call('GET', `/api/ims/recur/${gid}`, null, user);
  assert.ok(r.body.similar.some((x) => x.key === iS2.key && x.cls === '다른 사업장의 유사사례'), JSON.stringify(r.body.similar.map((x) => x.cls)));
  assert.ok(!r.body.similar.some((x) => x.key === iP.key));
  assert.equal((await call('GET', `/api/ims/recur/${gid}`, null, siteU)).body.similar.length, 0, '사업장 계정은 다른 사업장 유사사례를 볼 수 없음');
  assert.equal((await call('PATCH', `/api/ims/recur/${gid}`, { rootCause: 'x' }, siteU)).status, 403);
  r = await call('PATCH', `/api/ims/recur/${gid}`, { rootCause: '[시험75] 난간 고정 방식 취약', points: ['위험요인 자체를 없앨 수 있는가(제거)', '임의 관점'] }, user);
  assert.equal(r.status, 200); assert.deepEqual(r.body.item.points, ['위험요인 자체를 없앨 수 있는가(제거)'], '정해진 관점만');
  assert.equal((await call('POST', `/api/ims/recur/${gid}/task`, { kind: '아무거나' }, user)).status, 400);
  r = await call('POST', `/api/ims/recur/${gid}/task`, { kind: '특별점검 추천' }, user); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.task.code, /\w/);
  assert.equal((await call('POST', `/api/ims/recur/${gid}/task`, { kind: '특별점검 추천' }, user)).status, 409, '처리 중인 같은 업무');

  // E) 개선 확인(승인) 뒤 다시 발견 → 재발 의심
  const imp = (await call('POST', '/api/improve', { photoId: i1.ph.id, hid: i1.hid }, user)).body.item;
  await call('PATCH', `/api/improve/${imp.id}`, { judgement: 'improved', fieldResult: '현장 확인 — 적정', actualWork: '[시험75] 난간 용접' }, user);
  for (const st of ['계획 수립', '개선 진행 중', '개선결과 등록', '검토 요청']) assert.equal((await call('POST', `/api/improve/${imp.id}/state`, { state: st }, user)).status, 200, st);
  assert.equal((await call('POST', `/api/improve/${imp.id}/approve`, { noPhoto: true, opinion: '[시험75] 현장 확인' }, user)).status, 200);
  const i3 = await mk(user, { title: '[시험75] 이후 점검', date: '2099-01-10', site: site1 }, 5);
  r = await call('PATCH', `/api/ims/recur/${gid}`, { add: [i3.key] }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const cls = Object.fromEntries(r.body.item.members.map((x) => [x.key, x.cls]));
  assert.equal(cls[i3.key], '개선완료 후 재발 의심'); assert.equal(cls[i2.key], '기존 미완료 사항', '당시에는 개선 확인 전'); assert.equal(r.body.item.recur, 1);
  assert.equal((await call('PATCH', `/api/ims/recur/${gid}`, { add: [iS2.key] }, admin)).status, 400, '다른 사업장 추가 불가');

  // G) 설비: 등록·수정은 본사 담당자, 연결은 담당자 확인, 다음 점검일은 기록+주기 있을 때만
  assert.equal((await call('POST', '/api/ims/equip', { name: '건조기', site: site1 }, siteU)).status, 403);
  assert.equal((await call('POST', '/api/ims/equip', { name: '', site: site1 }, user)).status, 400);
  assert.equal((await call('POST', '/api/ims/equip', { name: '건조기' }, user)).status, 400, '사업장 필수');
  r = await call('POST', '/api/ims/equip', { name: '건조기', site: site1, location: '플랜트 2층', cycleDays: 30, custom: [{ k: '제조사', v: '[DEMO]' }] }, user);
  assert.equal(r.status, 200, JSON.stringify(r.body)); const eq = r.body.item; assert.match(eq.no, /^EQ-\d{4}-001$/);
  assert.equal((await call('POST', '/api/ims/equip', { name: '다른 설비', site: site1, no: eq.no }, user)).status, 409);
  let e = await call('GET', `/api/ims/equip/${eq.id}`, null, user);
  assert.equal(e.body.nextCheck, ''); assert.match(e.body.nextCheckNote, /점검 기록이 없어/);
  const sug = await call('GET', `/api/ims/equip/${eq.id}/suggest`, null, user);
  assert.ok(sug.body.items.length >= 3 && sug.body.items.slice(0, 3).every((x) => x.match.includes('건조기'))); assert.ok(!sug.body.items.some((x) => x.id === iP.ins.id), '볼 수 없는 점검 제외');
  assert.match(sug.body.note, /자동 연결하지 않음/);
  assert.equal((await call('POST', `/api/ims/equip/${eq.id}/link`, { insIds: [iS2.ins.id] }, admin)).status, 400, '다른 사업장 점검');
  assert.equal((await call('POST', `/api/ims/equip/${eq.id}/link`, { insIds: [i1.ins.id] }, siteU)).status, 403);
  assert.equal((await call('POST', `/api/ims/equip/${eq.id}/link`, { insIds: [i1.ins.id, i2.ins.id, i3.ins.id] }, user)).status, 200);
  e = await call('GET', `/api/ims/equip/${eq.id}`, null, siteU);
  assert.equal(e.status, 200); assert.equal(e.body.lastInspection, '2099-01-10'); assert.equal(e.body.nextCheck, '2099-02-09');
  const kinds = new Set(e.body.timeline.map((x) => x.kind));
  for (const k of ['최초등록', '점검', '위험요인', '확인 및 승인', '반복 발생이력']) assert.ok(kinds.has(k), k);
  assert.equal(e.body.open.length, 2, '승인된 1건 제외 미완료 2건'); assert.equal(e.body.canEdit, false);
  assert.equal((await call('PATCH', `/api/ims/equip/${eq.id}`, { cycleDays: 7 }, siteU)).status, 403);
  assert.equal((await call('PATCH', `/api/ims/equip/${eq.id}`, { cycleDays: 7, laws: '[시험75] 담당자 확인 메모' }, user)).body.item.cycleDays, 7);
  assert.equal((await call('GET', `/api/ims/equip/${eq.id}`, null, siteU2)).status, 404);
  assert.equal((await call('GET', '/api/ims/equip', null, siteU2)).body.items.length, 0);
  assert.equal((await call('GET', '/api/ims/equip', null, siteU)).body.items[0].openCount, 2);
  // QR: 토큰 주소만, 로그인·권한 재확인, 재발급하면 이전 QR 무효
  const qr = await raw(`/api/ims/equip/${eq.id}/qr`, siteU); assert.equal(qr.status, 200); assert.match(qr.type, /svg/);
  assert.ok(!/example\.com|건조기|EQ-|api\//.test(qr.buf.toString()), 'QR 그림에 개인정보·설비정보 문자열 없음');
  const tok1 = (await fsDoc(`imp_equip/${eq.id}`)).qrToken.stringValue; assert.match(tok1, /^[0-9a-f]{32}$/);
  assert.equal((await call('GET', `/api/ims/qr/${tok1}`)).status, 401, '로그인 필요');
  assert.deepEqual((await call('GET', `/api/ims/qr/${tok1}`, null, siteU)).body, { id: eq.id, no: eq.no, name: '건조기' });
  assert.equal((await call('GET', `/api/ims/qr/${tok1}`, null, siteU2)).status, 404, '다른 사업장은 QR로도 못 봄');
  assert.equal((await call('GET', '/api/ims/qr/zzzz', null, user)).status, 404);
  assert.equal((await call('POST', `/api/ims/equip/${eq.id}/qr-reset`, {}, siteU)).status, 403);
  assert.equal((await call('POST', `/api/ims/equip/${eq.id}/qr-reset`, {}, user)).status, 200);
  assert.equal((await call('GET', `/api/ims/qr/${tok1}`, null, user)).status, 404, '재발급 후 이전 QR 무효');
  const card = await raw(`/api/ims/equip/${eq.id}/card`, siteU); assert.equal(card.status, 200); assert.equal(card.buf.subarray(0, 4).toString(), '%PDF');
  const zip = await raw(`/api/ims/equip/${eq.id}/bundle`, user); assert.equal(zip.status, 200); assert.equal(zip.buf.subarray(0, 2).toString(), 'PK');
  assert.ok(zip.buf.includes(Buffer.from('사진/')), '볼 수 있는 점검사진 포함');

  // F) 위험지도: 기본 비공개, 미점검 구역 표시, 핀 상태는 연결 자료 기준
  assert.equal((await call('POST', '/api/ims/maps', { name: 'x', site: site1 }, viewer)).status, 403);
  assert.equal((await call('POST', '/api/ims/maps', { name: 'x', site: site1 }, siteU2)).status, 403, '다른 사업장 지도 생성 불가');
  r = await call('POST', '/api/ims/maps', { name: '[시험75] 플랜트 배치', site: site1, kind: '구역만 등록(도면 없음)', zones: [{ name: '플랜트', x: 0, y: 0, w: 500, h: 1000 }, { name: '야적장', x: 500, y: 0, w: 500, h: 1000 }] }, user);
  assert.equal(r.status, 200, JSON.stringify(r.body)); const map = r.body.item;
  assert.equal(map.scope, 'private'); assert.equal(map.hasImage, false); assert.ok(map.zones.every((z) => /미점검/.test(z.label) && !z.dense));
  assert.match(map.notice, /AI로 보내지 않습니다/);
  assert.equal((await call('GET', `/api/ims/maps/${map.id}`, null, siteU)).status, 404, '비공개 지도');
  assert.equal((await call('GET', `/api/ims/maps/${map.id}`, null, user2)).status, 404);
  r = await call('POST', `/api/ims/maps/${map.id}/pins`, { x: 100, y: 100, photoId: i2.ph.id, hid: i2.hid }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.item.pins[0].status, 'high'); assert.equal(r.body.item.pins[0].firstAt, '2026-01-05', '반복 묶음 최초 발견일');
  r = await call('POST', `/api/ims/maps/${map.id}/pins`, { x: 200, y: 300, photoId: i1.ph.id, hid: i1.hid }, user); assert.equal(r.body.item.pins[1].status, 'done', '승인된 개선');
  assert.equal((await call('POST', `/api/ims/maps/${map.id}/pins`, { x: 210, y: 300, photoId: i1.ph.id, hid: i1.hid }, user)).status, 409);
  assert.equal((await call('POST', `/api/ims/maps/${map.id}/pins`, { x: 210, y: 300, photoId: iP.ph.id, hid: iP.hid }, user)).status, 404, '볼 수 없는 사진');
  assert.equal((await call('POST', `/api/ims/maps/${map.id}/pins`, { x: 210, y: 300, photoId: iS2.ph.id, hid: iS2.hid }, admin)).status, 404, '관리자도 비공개 지도는 못 봄');
  r = await call('POST', `/api/ims/maps/${map.id}/pins`, { x: 700, y: 500, note: '[시험75] 위치 메모' }, user);
  const z = Object.fromEntries(r.body.item.zones.map((x) => [x.name, x]));
  assert.deepEqual([z['플랜트'].total, z['플랜트'].open], [2, 1]); assert.deepEqual([z['야적장'].total, z['야적장'].open, z['야적장'].memos], [0, 0, 1], '7차: 위치 메모는 위험요인으로 세지 않음'); assert.match(z['야적장'].label, /미점검.*위치 메모 1건/); assert.equal(r.body.item.pins[2].status, 'none');
  assert.equal((await call('PATCH', `/api/ims/maps/${map.id}`, { scope: 'site' }, user)).status, 200);
  assert.equal((await call('GET', `/api/ims/maps/${map.id}`, null, siteU)).status, 200);
  assert.equal((await call('GET', `/api/ims/maps/${map.id}`, null, siteU2)).status, 404);
  assert.equal((await call('PATCH', `/api/ims/maps/${map.id}`, { name: 'x' }, siteU)).status, 403, '사업장 계정은 보기만');
  assert.equal((await call('PATCH', `/api/ims/maps/${map.id}`, { scope: 'private' }, admin)).status, 403, '공유 범위는 작성자만');
  assert.equal((await postFile(`/api/ims/maps/${map.id}/image`, 'file', Buffer.from('%PDF-1.4 fake'), user, {}, 'application/pdf')).status, 415);
  r = await postFile(`/api/ims/maps/${map.id}/image`, 'file', makeJpeg(1000, 600, 7), user); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.item.hasImage, true); assert.equal(r.body.item.imgW, 1000);
  const plan = await raw(`/api/ims/maps/${map.id}/image`, siteU); assert.equal(plan.status, 200); assert.match(plan.type, /jpeg/);
  assert.equal((await raw(`/api/ims/maps/${map.id}/image`, siteU2)).status, 404);
  r = await call('PATCH', `/api/ims/maps/${map.id}`, { zones: [{ name: '전체', x: 0, y: 0, w: 1000, h: 1000 }] }, user);
  assert.ok(r.body.item.pins.every((p) => p.zoneId === r.body.item.zones[0].id), '구역 변경 시 핀 구역 다시 계산');

  // H) 맞춤 점검표: 프로그램 생성(업종 템플릿·과거 지적사항·반복 위험요인·직접 입력), 근거 구분, 버전 충돌
  assert.equal((await call('POST', '/api/ims/cl/generate', { ctype: '정기 안전점검', site: site2 }, siteU)).status, 403);
  assert.equal((await call('POST', '/api/ims/cl/generate', { ctype: '없는 유형' }, user)).status, 400);
  r = await call('POST', '/api/ims/cl/generate', { ctype: '정기 안전점검', site: site1, userItems: ['[시험75] 직접 넣은 항목', '[시험75] 직접 넣은 항목'] }, user);
  assert.equal(r.status, 200, JSON.stringify(r.body)); let cl = r.body.item;
  assert.ok(cl.items.some((x) => /업종 점검 템플릿\(레미콘\)/.test(x.source)), '업종 템플릿');
  assert.ok(cl.items.some((x) => /과거 지적사항/.test(x.source)) && cl.items.some((x) => /반복 위험요인 묶음/.test(x.source)), '과거 지적·반복');
  assert.equal(cl.items.filter((x) => x.content === '[시험75] 직접 넣은 항목').length, 1, '중복 제거');
  assert.ok(cl.items.every((x) => x.basis.kind === 'self' && x.result === '미점검' && x.score == null), '법령·배점·결과 임의 생성 없음');
  assert.equal(cl.scope, 'site'); assert.match(r.body.notIncluded, /사고사례/);
  assert.equal((await call('GET', `/api/ims/cl/${cl.id}`, null, siteU2)).status, 404);
  const items0 = [...cl.items.slice(0, 2), cl.items.find((x) => x.content === '[시험75] 직접 넣은 항목')];
  assert.equal((await call('PUT', `/api/ims/cl/${cl.id}`, { version: cl.version, items: [{ ...items0[0], basis: { kind: 'law', text: '' } }] }, user)).status, 400, '법령 근거는 근거 입력 필수');
  assert.equal((await call('PUT', `/api/ims/cl/${cl.id}`, { version: cl.version, items: [{ ...items0[0], score: 300 }] }, user)).status, 400);
  r = await call('PUT', `/api/ims/cl/${cl.id}`, { version: cl.version, items: [{ ...items0[0], basis: { kind: 'law', text: '[시험75] 담당자 확인 근거' }, score: 10, result: '적정' }, { ...items0[1], score: 20 }, items0[2]], scoring: { method: 'points' } }, user);
  assert.equal(r.status, 200, JSON.stringify(r.body)); cl = r.body.item;
  assert.equal(cl.items.length, 3); assert.equal(cl.items[0].basis.kind, 'law'); assert.equal(cl.items[0].result, '미점검', '템플릿에는 결과 저장 안 함'); assert.equal(cl.scoring.method, 'points');
  r = await call('PUT', `/api/ims/cl/${cl.id}`, { version: cl.version - 1, items: cl.items }, user2);
  assert.equal(r.status, 409); assert.equal(r.body.conflict, true); assert.equal(r.body.current.version, cl.version, '서버 판을 돌려주고 덮어쓰지 않음');
  assert.equal((await call('PUT', `/api/ims/cl/${cl.id}`, { version: cl.version, items: cl.items }, siteU)).status, 403, '공유 템플릿 편집은 작성자·본사');
  // AI 추천: 동의 필요, 조건만 전송(사업장명 없음), 제안만 돌려주고 저장 안 함, 근거 미확인 표시
  assert.equal((await call('POST', `/api/ims/cl/${cl.id}/ai-suggest`, {}, user)).status, 400);
  const before = calls.length;
  r = await call('POST', `/api/ims/cl/${cl.id}/ai-suggest`, { consent: true }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(calls.length, before + 1); assert.ok(!calls[calls.length - 1].includes('가상 레미콘 사업장'), '사업장명 전송 안 함');
  assert.equal(r.body.suggestions.length, 1, '이미 있는 항목은 빼고 제안'); assert.equal(r.body.suggestions[0].basis.kind, 'ai'); assert.equal(r.body.mock, true);
  assert.equal((await call('GET', `/api/ims/cl/${cl.id}`, null, user)).body.item.items.length, 3, '제안은 저장하지 않음');
  r = await call('PUT', `/api/ims/cl/${cl.id}`, { version: cl.version, items: [...cl.items, { ...r.body.suggestions[0], id: '' }] }, user);
  assert.equal(r.status, 200); cl = r.body.item; assert.equal(cl.items[3].basis.kind, 'ai');
  r = await call('PUT', `/api/ims/cl/${cl.id}`, { version: cl.version, items: cl.items.map((x, i) => (i === 3 ? { ...x, basis: { kind: 'self', text: '' } } : x)) }, user);
  assert.equal(r.body.item.items[3].basis.kind, 'ai', 'AI 추천 표시는 근거 입력 없이 지워지지 않음'); cl = r.body.item;
  assert.equal((await call('POST', `/api/ims/cl/${cl.id}/revise`, {}, user)).status, 400);
  r = await call('POST', `/api/ims/cl/${cl.id}/revise`, { note: '[시험75] AI 항목 추가' }, user); assert.equal(r.body.item.rev, 2); assert.equal(r.body.item.revisions[0].count, 4); cl = r.body.item;
  const xl = await raw(`/api/ims/cl/${cl.id}/export`, user); assert.equal(xl.buf.subarray(0, 2).toString(), 'PK');

  // I) 모바일 점검: 실행본(사업장 공유), 다른 기기 충돌 409, 항목 추가·내용 변경 불가, 미점검은 그대로(자동 적정 없음)
  assert.equal((await call('POST', `/api/ims/cl/${cl.id}/copy`, { kind: 'run', site: site2 }, siteU)).status, 403);
  r = await call('POST', `/api/ims/cl/${cl.id}/copy`, { kind: 'run' }, siteU); assert.equal(r.status, 200, JSON.stringify(r.body)); let run = r.body.item;
  assert.equal(run.kind, 'run'); assert.equal(run.scope, 'site'); assert.equal(run.fromRev, 2); assert.ok(run.items.every((x) => x.result === '미점검'));
  const it = run.items;
  r = await call('PUT', `/api/ims/cl/${run.id}`, { version: run.version, items: it.map((x, i) => (i === 0 ? { ...x, result: '적정' } : i === 1 ? { ...x, result: '부적정', finding: '[시험75] 덮개 없음', requestImprove: true, dueAt: '2099-02-01' } : i === 2 ? { ...x, result: '미흡', requestImprove: false } : x)) }, siteU);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.item.status, '점검 중'); const v2 = r.body.item.version;
  r = await call('PUT', `/api/ims/cl/${run.id}`, { version: run.version, items: it.map((x) => ({ ...x, result: '미흡' })) }, user);
  assert.equal(r.status, 409, '다른 기기의 이전 판'); assert.equal(r.body.current.items[0].result, '적정', '서버 내용 보존');
  run = (await call('GET', `/api/ims/cl/${run.id}`, null, user)).body.item; assert.equal(run.version, v2);
  assert.equal((await call('PUT', `/api/ims/cl/${run.id}`, { version: v2, items: [...run.items, { content: '새 항목' }] }, user)).status, 409, '점검 중 항목 추가 불가');
  assert.equal((await call('PUT', `/api/ims/cl/${run.id}`, { version: v2, scoring: { method: 'ratio' } }, user)).status, 409, '점검 중 평가 방법 변경 불가');
  r = await call('PUT', `/api/ims/cl/${run.id}`, { version: v2, items: run.items.map((x, i) => (i === 0 ? { ...x, content: '바꾼 내용', basis: { kind: 'law', text: 'x' } } : x)) }, user);
  assert.equal(r.status, 200); assert.notEqual(r.body.item.items[0].content, '바꾼 내용'); assert.equal(r.body.item.items[0].basis.kind, 'law', '근거는 템플릿 그대로'); run = r.body.item;
  assert.equal((await postFile(`/api/ims/cl/${run.id}/items/${run.items[1].id}/photo`, 'file', Buffer.from('not jpeg'), siteU, {}, 'image/png')).status, 415);
  r = await postFile(`/api/ims/cl/${run.id}/items/${run.items[1].id}/photo`, 'file', makeJpeg(640, 480, 8), siteU); assert.equal(r.status, 200, JSON.stringify(r.body));
  const cph = r.body.item.photos[run.items[1].id][0]; assert.equal((await raw(`/api/ims/cl/${run.id}/photos/${cph.id}`, user)).status, 200);
  assert.equal((await raw(`/api/ims/cl/${run.id}/photos/${cph.id}`, siteU2)).status, 404);
  assert.equal((await call('GET', `/api/ims/cl/${run.id}`, null, siteU2)).status, 404);
  assert.ok(!(await call('GET', '/api/ims/cl', null, siteU2)).body.items.some((x) => x.id === run.id));
  assert.equal((await call('POST', `/api/ims/cl/${run.id}/submit`, { version: run.version - 1 }, siteU)).status, 409);
  r = await call('POST', `/api/ims/cl/${run.id}/submit`, { version: run.version }, siteU);
  assert.equal(r.status, 409); assert.equal(r.body.unchecked.length, 1, '미점검 확인 요구');
  r = await call('POST', `/api/ims/cl/${run.id}/submit`, { version: run.version, confirmUnchecked: true }, siteU);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.summary.unchecked, 1); assert.equal(r.body.summary.tasks, 1, '개선요청 표시한 부적정 1건만 업무');
  assert.equal(r.body.item.items[3].result, '미점검', '미점검 항목을 적정으로 바꾸지 않음'); assert.equal(r.body.item.status, '제출');
  assert.equal(r.body.item.score.method, 'points'); assert.equal(r.body.item.score.value, 33.3, '배점: 적정 10 / (10+20+0)… 미흡 배점 없음은 계산 제외');
  assert.equal((await call('PUT', `/api/ims/cl/${run.id}`, { version: r.body.item.version, items: r.body.item.items }, siteU)).status, 409, '제출 후 잠금');
  assert.equal((await call('DELETE', `/api/ims/cl/${run.id}`, null, siteU)).status, 409);
  const pdf = await raw(`/api/ims/cl/${run.id}/export?format=pdf`, siteU); assert.equal(pdf.status, 200); assert.equal(pdf.buf.subarray(0, 4).toString(), '%PDF');

  // 조회 전용: 볼 수는 있고 바꿀 수 없음
  assert.equal((await call('GET', '/api/ims/equip', null, viewer)).status, 200);
  assert.equal((await call('POST', `/api/ims/cl/${cl.id}/copy`, { kind: 'run' }, viewer)).status, 403);
  assert.equal((await call('DELETE', `/api/ims/recur/${gid}`, null, viewer)).status, 403);
  assert.equal((await call('DELETE', `/api/ims/recur/${gid}`, null, user)).status, 200);
  assert.equal((await call('GET', `/api/ims/recur/${gid}`, null, user)).status, 404);
  assert.equal((await call('GET', '/api/ims/recur?period=12m', null, user)).body.candidates.length, 1, '연결 해제하면 다시 후보');
});
