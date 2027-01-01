// 10단계 3차 통합 시험: 현장점검 편의(위험지도 + 점검 사진) 실무 시나리오.
// 에뮬레이터 demo-safety 전용(실행 시 에뮬레이터 자료를 지운다. 운영 금지). AI 호출 없음. 사진·도면은 시험용으로 만든 가상 이미지다.
// P10T_SAMPLES=<폴더> 를 주면 결과물(PDF·PPTX)을 저장한다 → node test/render10.mjs <폴더> 로 렌더 점검(LibreOffice·pdftotext 필요).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3415, BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.env.P10T_SAMPLES || '';

function makeJpeg(w, h, seed = 0) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; const v = 140 + ((x * 3 + y * 5 + seed * 13) % 20);
    data[o] = v; data[o + 1] = v; data[o + 2] = v + 4; data[o + 3] = 255;
  }
  return jpeg.encode({ data, width: w, height: h }, 88).data;
}

test('10단계 통합 시나리오: 위험지도·손그림 위험부위·사진 순서·공통 설명·동시 작업·백업 복원·이전 자료', { skip, timeout: 600000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', OPENAI_API_KEY: '' };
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
  const upload = async (id, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'w.jpg'); fd.append('thumb', new Blob([makeJpeg(160, 120)], { type: 'image/jpeg' }), 't.jpg');
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(`${BASE}/api/inspect/${id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const save = (name, buf) => { if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${name}`, buf); } };

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const siteA = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 레미콘 A', industry: '레미콘' } }, admin)).body.record.id;
  const siteB = (await call('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 석산 B', industry: '석산' } }, admin)).body.record.id;
  for (const [email, role, siteIds] of [['t10u@example.com', 'user'], ['t10v@example.com', 'viewer'], ['t10a@example.com', 'site', [siteA]], ['t10b@example.com', 'site', [siteB]]]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험10T] ${role}`, password: 't10pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, viewer, siteUA, siteUB] = await Promise.all(['t10u', 't10v', 't10a', 't10b'].map((n) => signIn(`${n}@example.com`, 't10pass123')));

  // ── 시나리오 1: 본사 담당자 현장 순회 점검(사업장 A 공유) ──
  const ins = (await call('POST', '/api/inspect', { title: '[시험10T] 배처플랜트 순회 점검', type: '정기점검', industry: '레미콘', area: '배처플랜트', site: siteA, scope: 'site' }, user)).body.inspection;
  assert.ok(ins?.id);
  const pids = [];
  for (let i = 0; i < 5; i++) {
    const up = await upload(ins.id, makeJpeg(1200, 900, i + 1), user, { name: `순회${i + 1}` }); assert.equal(up.status, 200, JSON.stringify(up.body)); pids.push(up.body.photo.id);
    assert.equal((await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, user)).status, 200);
  }
  const poly = [{ x: 150, y: 200 }, { x: 420, y: 180 }, { x: 480, y: 520 }, { x: 200, y: 560 }];
  let r = await call('PUT', `/api/inspect/photos/${pids[2]}/hazards`, { hazards: [
    { name: '[시험] 컨베이어 하부 협착 부위', priority: 'urgent', shape: 'poly', pts: poly, source: 'user', improvement: '방호덮개 설치 검토' },
    { name: '[시험] 통로 적재물', priority: 'high', shape: 'rect', box: { x: 600, y: 500, w: 250, h: 300 }, source: 'user' },
  ], notes: [{ kind: 'arrow', x1: 700, y1: 100, x2: 300, y2: 350, color: '#d92d20', text: '' }] }, user);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const polyHz = r.body.photo.hazards[0]; assert.equal(polyHz.shape, 'poly'); assert.ok(polyHz.hid);
  // 순서: 지적이 있는 사진을 맨 앞으로 → 나머지 순서 유지
  const order1 = [pids[2], pids[0], pids[1], pids[3], pids[4]];
  assert.equal((await call('PUT', `/api/inspect/${ins.id}/photo-order`, { ids: order1 }, user)).status, 200);
  // 공통 설명: 1~2번 장소, 전체에 날씨 덧붙이기
  assert.equal((await call('POST', `/api/inspect/${ins.id}/photo-note`, { ids: [pids[2], pids[0]], note: '2호기 컨베이어 주변' }, user)).status, 200);
  assert.equal((await call('POST', `/api/inspect/${ins.id}/photo-note`, { ids: pids, note: '맑음', mode: 'append' }, user)).status, 200);
  r = await call('PUT', `/api/inspect/photos/${pids[2]}/hazards`, { hazards: r.body.photo.hazards, notes: r.body.photo.notes, complete: true }, user);
  assert.equal(r.status, 200); assert.equal(r.body.photo.hazards[0].hid, polyHz.hid, '검토 완료 저장에도 위험요인 번호(hid) 유지'); assert.deepEqual(r.body.photo.hazards[0].pts, poly);
  let d = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body;
  assert.deepEqual(d.photos.map((p) => p.id), order1);
  assert.equal(d.photos[0].note, '2호기 컨베이어 주변 / 맑음'); assert.equal(d.photos[2].note, '맑음');
  // 결과물: 보고서·사진대지(배치별)·PPTX — 사진 이름이 새 순서로
  const rep = await raw(`/api/inspect/${ins.id}/report?format=pdf`, user); assert.equal(rep.status, 200); save('s1-report.pdf', rep.buf);
  const pptx = await raw(`/api/inspect/${ins.id}/report?format=pptx`, user); assert.equal(pptx.status, 200); save('s1-report.pptx', pptx.buf);
  for (const [layout, per] of [['portrait', 1], ['portrait', 2], ['landscape', 4]]) {
    const s = await raw(`/api/inspect/${ins.id}/output/sheet?format=pdf&layout=${layout}&per=${per}`, user); assert.equal(s.status, 200, `${layout}/${per}`); save(`s1-sheet-${layout}-${per}.pdf`, s.buf);
  }
  const sheetHtml = (await raw(`/api/inspect/${ins.id}/output/sheet?format=html`, user)).buf.toString();
  const pos = ['순회3', '순회1', '순회2', '순회4', '순회5'].map((n) => sheetHtml.indexOf(`· ${n}`));
  assert.ok(pos.every((p) => p >= 0) && pos.every((p, i) => !i || p > pos[i - 1]), `사진대지 순서 ${pos}`);
  assert.ok(sheetHtml.includes('배처플랜트 / 2호기 컨베이어 주변 / 맑음'), '사진대지 장소 칸 = 구역 / 공통 설명');
  const reqHtml = await raw(`/api/inspect/${ins.id}/output/request?format=html`, user); assert.equal(reqHtml.status, 200);
  assert.ok(reqHtml.buf.toString().includes('컨베이어 하부 협착 부위'), '개선요청서에 손그림 위험요인');
  const reqPdf = await raw(`/api/inspect/${ins.id}/output/request?format=pdf`, user); assert.equal(reqPdf.status, 200); save('s1-request.pdf', reqPdf.buf);
  const sheetPptx = await raw(`/api/inspect/${ins.id}/output/sheet?format=pptx&per=2`, user); assert.equal(sheetPptx.status, 200); save('s1-sheet.pptx', sheetPptx.buf);
  const findings = (await raw(`/api/inspect/${ins.id}/output/findings?format=html`, user)).buf.toString();
  assert.ok(findings.includes('컨베이어 하부 협착 부위') && findings.includes('통로 적재물'), '지적사항 목록에 손그림·사각형 위험요인 모두');

  // ── 시나리오 2: 위험지도 핀을 손그림 위험요인과 연결 → 사진 순서·재저장 뒤에도 연결 유지 ──
  const m = (await call('POST', '/api/ims/maps', { name: '[시험10T] A 사업장 배치도', site: siteA, scope: 'staff', zones: [{ name: '배처동', x: 0, y: 0, w: 500, h: 500 }] }, user)).body.item;
  const cand = (await call('GET', `/api/ims/maps/${m.id}/hazards`, null, user)).body.items;
  const c1 = cand.find((x) => x.hid === polyHz.hid); assert.ok(c1, `핀 연결 후보에 손그림 위험요인 ${JSON.stringify(cand.map((x) => x.name))}`);
  r = await call('POST', `/api/ims/maps/${m.id}/pins`, { x: 250, y: 250, photoId: pids[2], hid: polyHz.hid, note: '컨베이어' }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const pin = r.body.item.pins[0]; assert.equal(pin.zoneId, r.body.item.zones[0].id);
  assert.equal((await call('PUT', `/api/inspect/${ins.id}/photo-order`, { ids: [...order1].reverse() }, user)).status, 200);
  r = await call('GET', `/api/ims/maps/${m.id}`, null, user);
  const p2 = r.body.item.pins.find((x) => x.id === pin.id); assert.equal(p2.hid, polyHz.hid); assert.equal(p2.photoId, pids[2], '사진 순서를 바꿔도 핀 연결 유지');
  assert.equal((await call('GET', `/api/ims/maps/${m.id}/hazards`, null, user)).body.items.some((x) => x.hid === polyHz.hid), false, '이미 연결한 위험요인은 후보에서 빠짐');
  assert.equal((await call('PATCH', `/api/ims/maps/${m.id}/pins/${pin.id}`, { x: 300, y: 320 }, user)).status, 200);

  // ── 시나리오 3: 사업장 계정(자기 사업장 점검) ──
  assert.equal((await call('GET', `/api/inspect/${ins.id}`, null, siteUA)).status, 200, '사업장 A 공유 점검은 A 계정이 봄');
  assert.equal((await call('PUT', `/api/inspect/${ins.id}/photo-order`, { ids: order1 }, siteUA)).status, 403, '남의 점검 순서는 못 바꿈');
  assert.equal((await call('POST', `/api/inspect/${ins.id}/photo-note`, { ids: [pids[0]], note: 'x' }, siteUA)).status, 403);
  assert.equal((await call('GET', `/api/inspect/${ins.id}`, null, siteUB)).status, 404, '다른 사업장은 못 봄');
  assert.equal((await call('PUT', `/api/inspect/${ins.id}/photo-order`, { ids: order1 }, siteUB)).status, 404);
  assert.equal((await call('GET', `/api/inspect/${ins.id}`, null, viewer)).status, 200);
  assert.equal((await call('PUT', `/api/inspect/${ins.id}/photo-order`, { ids: order1 }, viewer)).status, 403);
  const own = (await call('POST', '/api/inspect', { title: '[시험10T] A 사업장 자체 점검', site: siteA, scope: 'site' }, siteUA)).body.inspection;
  const oids = []; for (let i = 0; i < 3; i++) { const u = await upload(own.id, makeJpeg(800, 600, 30 + i), siteUA, { name: `자체${i + 1}` }); assert.equal(u.status, 200); oids.push(u.body.photo.id); }
  assert.equal((await call('PUT', `/api/inspect/${own.id}/photo-order`, { ids: [oids[2], oids[0], oids[1]] }, siteUA)).status, 200);
  assert.equal((await call('POST', `/api/inspect/${own.id}/photo-note`, { ids: oids, note: '자체 순회' }, siteUA)).status, 200);
  r = await call('PUT', `/api/inspect/photos/${oids[0]}/hazards`, { hazards: [{ name: '자체 손그림', priority: 'check', shape: 'poly', pts: poly, source: 'user' }] }, siteUA);
  assert.equal(r.status, 200); assert.equal(r.body.photo.hazards[0].shape, 'poly');
  assert.equal((await call('PUT', `/api/inspect/${own.id}/photo-order`, { ids: oids }, user)).status, 403, '본사 담당자도 남의 점검은 못 바꿈');

  // ── 시나리오 4: 동시 작업 ──
  // 같은 점검에 서로 다른 순서 요청 2개 동시 → 둘 중 하나로 끝나고 번호는 1~n, 겹침 없음
  const oa = [pids[4], pids[3], pids[2], pids[1], pids[0]], ob = [pids[1], pids[0], pids[4], pids[2], pids[3]];
  const rs = await Promise.all([call('PUT', `/api/inspect/${ins.id}/photo-order`, { ids: oa }, user), call('PUT', `/api/inspect/${ins.id}/photo-order`, { ids: ob }, user)]);
  assert.ok(rs.every((x) => x.status === 200));
  d = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body;
  const got = d.photos.map((p) => p.id); const ords = d.photos.map((p) => p.order).sort((a, b) => a - b);
  assert.deepEqual(ords, [1, 2, 3, 4, 5], `번호 겹침 없음 ${ords}`);
  assert.ok(JSON.stringify(got) === JSON.stringify(oa) || JSON.stringify(got) === JSON.stringify(ob), `둘 중 하나의 순서 ${got}`);
  // 순서 변경과 설명 변경을 동시에 → 둘 다 반영(서로 다른 값)
  const oc = [pids[0], pids[1], pids[2], pids[3], pids[4]];
  const rs2 = await Promise.all([call('PUT', `/api/inspect/${ins.id}/photo-order`, { ids: oc }, user), call('POST', `/api/inspect/${ins.id}/photo-note`, { ids: [pids[3], pids[4]], note: '동시 설명' }, user)]);
  assert.ok(rs2.every((x) => x.status === 200));
  d = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body;
  assert.deepEqual(d.photos.map((p) => p.id), oc); assert.equal(d.photos[3].note, '동시 설명'); assert.equal(d.photos[4].note, '동시 설명');
  // 같은 사진에 위험요인 저장과 공통 설명을 동시에 → 위험요인·설명 둘 다 남음
  const rs3 = await Promise.all([
    call('PUT', `/api/inspect/photos/${pids[3]}/hazards`, { hazards: [{ name: '[시험] 동시 손그림', priority: 'high', shape: 'poly', pts: poly, source: 'user' }] }, user),
    call('POST', `/api/inspect/${ins.id}/photo-note`, { ids: [pids[3]], note: '동시 설명2' }, user),
  ]);
  assert.ok(rs3.every((x) => x.status === 200));
  d = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body;
  const p3 = d.photos.find((p) => p.id === pids[3]); assert.equal(p3.hazards[0].shape, 'poly'); assert.equal(p3.note, '동시 설명2');
  // 지도: 핀 옮김 동시 10건 + 핀 등록 5건 → 모두 남음(1차 트랜잭션 회귀)
  const mm = (await call('POST', '/api/ims/maps', { name: '[시험10T] 동시 지도', site: siteA, scope: 'staff' }, user)).body.item;
  const mp = []; for (let i = 0; i < 10; i++) mp.push((await call('POST', `/api/ims/maps/${mm.id}/pins`, { x: 50 + i * 50, y: 100 }, user)).body.item.pins.at(-1).id);
  await Promise.all([...mp.map((id, i) => call('PATCH', `/api/ims/maps/${mm.id}/pins/${id}`, { x: 50 + i * 50, y: 800 }, user)), ...Array.from({ length: 5 }, (_, i) => call('POST', `/api/ims/maps/${mm.id}/pins`, { x: 900, y: 100 + i * 100 }, user))]);
  const mmNow = (await call('GET', `/api/ims/maps/${mm.id}`, null, user)).body.item;
  assert.equal(mmNow.pins.length, 15); assert.ok(mp.every((id) => mmNow.pins.find((p) => p.id === id).y === 800), '동시 옮김 모두 반영');

  // ── 시나리오 5: 이전 자료(10단계 이전 형식) 호환 ──
  // 사진 문서에 order 가 없고 위험요인에 shape 가 없는 예전 자료를 에뮬레이터에 직접 만든 뒤 조회·순서·결과물
  const old = (await call('POST', '/api/inspect', { title: '[시험10T] 예전 점검' }, user)).body.inspection;
  const olds = []; for (let i = 0; i < 3; i++) { const u = await upload(old.id, makeJpeg(640, 480, 50 + i), user, { name: `예전${i + 1}` }); olds.push(u.body.photo.id); }
  const fsPatch = async (id, fields) => {
    const r0 = await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/inspect_photos/${id}?${Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join('&')}`, {
      method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) }) });
    assert.equal(r0.status, 200, await r0.text());
  };
  // order 필드 지우기 + 예전 형식 위험요인(shape 없음, box 만)
  const oldHz = { arrayValue: { values: [{ mapValue: { fields: { no: { integerValue: '1' }, name: { stringValue: '예전 위험요인' }, priority: { stringValue: 'high' }, box: { mapValue: { fields: { x: { integerValue: '100' }, y: { integerValue: '100' }, w: { integerValue: '300' }, h: { integerValue: '200' } } } }, source: { stringValue: 'user' } } } }] } };
  for (const id of olds) await fsPatch(id, { order: undefined });
  await fsPatch(olds[1], { hazards: oldHz });
  d = (await call('GET', `/api/inspect/${old.id}`, null, user)).body;
  assert.equal(d.photos.length, 3); assert.ok(d.photos.every((p) => p.order === 0), '예전 사진은 order 0으로 보임');
  const ann = await raw(`/api/inspect/photos/${olds[1]}/image?kind=annotated&format=jpg`, user); assert.equal(ann.status, 200, '예전 위험요인 표시본');
  assert.equal((await raw(`/api/inspect/${old.id}/report?format=pdf`, user)).status, 200);
  assert.equal((await call('PUT', `/api/inspect/${old.id}/photo-order`, { ids: [olds[2], olds[1], olds[0]] }, user)).status, 200);
  d = (await call('GET', `/api/inspect/${old.id}`, null, user)).body;
  assert.deepEqual(d.photos.map((p) => p.id), [olds[2], olds[1], olds[0]]); assert.deepEqual(d.photos.map((p) => p.order), [1, 2, 3]);
  // 예전 위험요인을 그대로 다시 저장해도 사각형·점 없음
  r = await call('PUT', `/api/inspect/photos/${olds[1]}/hazards`, { hazards: d.photos[1].hazards }, user);
  assert.equal(r.body.photo.hazards[0].shape, 'rect'); assert.equal('pts' in r.body.photo.hazards[0], false);

  // ── 시나리오 6: 백업·복원(손그림 점·순서·설명 보존) ──
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const bpath = r.body.path;
  const bk = await (await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(bpath)}?alt=media`, { headers: { Authorization: `Firebase ${admin}` } })).json();
  const bph = bk.extra.inspect.inspect_photos.find((p) => p.id === pids[2] || p._id === pids[2]);
  assert.ok(bph, '백업에 점검 사진'); assert.deepEqual((bph.hazards || bph.data?.hazards)[0].pts, poly, '백업에 손그림 점');
  d = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body; const before = d.photos.map((p) => ({ id: p.id, order: p.order, note: p.note }));
  const del = await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/inspect_photos/${pids[2]}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }); assert.equal(del.status, 200);
  assert.equal((await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos.length, 4, '사진 문서가 사라짐');
  r = await call('POST', '/api/admin/restore', { path: bpath, preview: true }, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.inspect.inspect_photos.restore, 1, JSON.stringify(r.body.inspect.inspect_photos));
  r = await call('POST', '/api/admin/restore', { path: bpath, checksum: r.body.checksum }, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  d = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body;
  assert.deepEqual(d.photos.map((p) => ({ id: p.id, order: p.order, note: p.note })), before, '복원 뒤 순서·설명 같음');
  const rp = d.photos.find((p) => p.id === pids[2]); assert.deepEqual(rp.hazards[0].pts, poly); assert.equal(rp.hazards[0].shape, 'poly');
  assert.equal((await raw(`/api/inspect/photos/${pids[2]}/image?kind=annotated&format=png`, user)).status, 200, '복원 사진 표시본');

  // ── 기록에 계정 주소가 없음 ──
  const all = JSON.stringify((await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos.map((p) => p.history));
  assert.ok(!all.includes('@'), '사진 기록에 메일 주소 없음');
});
