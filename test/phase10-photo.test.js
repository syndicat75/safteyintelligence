// 10단계 2차: 점검 사진 편의 — 손그림(자유영역) 위험부위 표시·결과물 반영, 사진 순서 바꾸기, 여러 사진 공통 설명.
// 에뮬레이터 demo-safety 전용(실행 시 에뮬레이터 자료를 지운다. 운영 금지). 시험 이미지는 생성한 가상 이미지다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const PORT = 3413, BASE = `http://127.0.0.1:${PORT}`;

function makeJpeg(w, h, seed = 0) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; const v = 150 + ((x * 7 + y * 3 + seed * 11) % 5);
    data[o] = v; data[o + 1] = v; data[o + 2] = v + 3; data[o + 3] = 255;
  }
  return jpeg.encode({ data, width: w, height: h }, 90).data;
}
const px = (img, x, y) => { const o = (Math.round(y) * img.width + Math.round(x)) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('10단계 2차: 손그림 위험부위·사진 순서·공통 설명(권한·하위 호환·결과물)', { skip, timeout: 300000 }, async (t) => {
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
  const uploadPhoto = async (id, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'w.jpg'); fd.append('thumb', new Blob([makeJpeg(160, 120)], { type: 'image/jpeg' }), 't.jpg');
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(`${BASE}/api/inspect/${id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  for (const [email, role, siteIds] of [['p10u@example.com', 'user'], ['p10u2@example.com', 'user'], ['p10v@example.com', 'viewer'], ['p10s@example.com', 'site', []]]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험10] ${role}`, password: 'p10pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, user2, viewer, siteU] = await Promise.all(['p10u', 'p10u2', 'p10v', 'p10s'].map((n) => signIn(`${n}@example.com`, 'p10pass123')));

  const c = await call('POST', '/api/inspect', { title: '[시험10] 사진 편의 점검', type: '일상점검', industry: '레미콘', area: '배처플랜트', scope: 'staff' }, user);
  assert.equal(c.status, 200, JSON.stringify(c.body)); const insId = c.body.inspection.id;
  const ids = [];
  for (let i = 0; i < 4; i++) {
    const up = await uploadPhoto(insId, makeJpeg(1200, 900, i + 1), user, { name: `사진${i + 1}`, note: i === 0 ? '기존 설명' : '' });
    assert.equal(up.status, 200, JSON.stringify(up.body)); ids.push(up.body.photo.id);
    assert.equal((await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, user)).status, 200);
  }
  const detail = async (tok = user) => (await call('GET', `/api/inspect/${insId}`, null, tok)).body;

  // ── 1) 손그림(자유영역) 위험부위 ──
  const tri = [{ x: 100, y: 100 }, { x: 500, y: 100 }, { x: 100, y: 500 }];
  const many = Array.from({ length: 200 }, (_, i) => ({ x: 500 + Math.round(200 * Math.cos((i / 200) * Math.PI * 2)), y: 700 + Math.round(150 * Math.sin((i / 200) * Math.PI * 2)) }));
  const put = await call('PUT', `/api/inspect/photos/${ids[0]}/hazards`, { hazards: [
    { name: '손그림 삼각 영역', priority: 'urgent', shape: 'poly', pts: tri, box: { x: 0, y: 0, w: 999, h: 999 }, source: 'user' },
    { name: '기존 사각형', priority: 'high', shape: 'rect', box: { x: 700, y: 100, w: 200, h: 150 }, source: 'user' },
    { name: '범위 밖 점', priority: 'check', shape: 'poly', pts: [{ x: -50, y: 1200 }, { x: 300, y: 900 }, { x: -10, y: 800 }], source: 'user' },
    { name: '점 2개(무효)', priority: 'check', shape: 'poly', pts: [{ x: 10, y: 10 }, { x: 300, y: 300 }], box: { x: 10, y: 10, w: 290, h: 290 }, source: 'user' },
    { name: '점 200개', priority: 'check', shape: 'poly', pts: many, source: 'user' },
    { name: '점 형식 오류', priority: 'check', shape: 'poly', pts: [{ x: 1, y: 2 }, { x: 'x', y: 3 }, { x: 5, y: 6 }], source: 'user' },
    { name: '납작한 영역', priority: 'check', shape: 'poly', pts: [{ x: 100, y: 100 }, { x: 300, y: 101 }, { x: 500, y: 102 }], source: 'user' },
  ] }, user);
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const hz = put.body.photo.hazards;
  assert.equal(hz[0].shape, 'poly'); assert.deepEqual(hz[0].pts, tri);
  assert.deepEqual(hz[0].box, { x: 100, y: 100, w: 400, h: 400 }, '손그림 영역은 바깥 사각형(box)을 점에서 다시 계산(보낸 box 무시)');
  assert.equal(hz[0].located, true);
  assert.equal(hz[1].shape, 'rect'); assert.equal('pts' in hz[1], false, '사각형은 점 필드 없음(하위 호환)');
  assert.deepEqual(hz[2].pts, [{ x: 0, y: 1000 }, { x: 300, y: 900 }, { x: 0, y: 800 }], '범위 밖 점은 0~1000으로 맞춤');
  assert.equal(hz[3].shape, 'rect', '점 3개 미만이면 손그림 아님 → 사각형'); assert.equal('pts' in hz[3], false); assert.deepEqual(hz[3].box, { x: 10, y: 10, w: 290, h: 290 });
  assert.equal(hz[4].pts.length, 80, '점은 80개까지'); assert.equal(hz[4].shape, 'poly');
  assert.equal(hz[5].box, null, '형식 오류 점 + box 없음 → 위치 미확정'); assert.equal(hz[5].shape, null); assert.equal(hz[5].located, false);
  assert.equal(hz[6].box, null, '높이 5 미만 납작 영역은 거절');

  // 표시본(JPG)에 손그림 영역이 칠해지고, 삼각형 밖(바깥 사각형 안)은 칠하지 않음
  const work = jpeg.decode((await raw(`/api/inspect/photos/${ids[0]}/image`, user)).buf, { useTArray: true });
  const ann = await raw(`/api/inspect/photos/${ids[0]}/image?kind=annotated&format=jpg`, user);
  assert.equal(ann.status, 200); assert.equal(ann.type, 'image/jpeg');
  const a = jpeg.decode(ann.buf, { useTArray: true });
  assert.equal(a.width, 1200);
  const sx = 1.2, sy = 0.9;
  const inside = dist(px(a, 200 * sx, 250 * sy), px(work, 200 * sx, 250 * sy));
  const outside = dist(px(a, 450 * sx, 450 * sy), px(work, 450 * sx, 450 * sy));
  const edge = px(a, 400 * sx, 100 * sy); // 위쪽 변(빨강 선)
  assert.ok(inside > 20, `영역 안은 색이 칠해짐(${inside.toFixed(1)})`);
  assert.ok(outside < 12, `삼각형 밖은 칠하지 않음(${outside.toFixed(1)})`);
  assert.ok(edge[0] > edge[1] + 60, `테두리 선은 긴급(빨강) 색 ${edge}`);
  const png = await raw(`/api/inspect/photos/${ids[0]}/image?kind=annotated&format=png`, user);
  assert.equal(png.status, 200); assert.equal(png.type, 'image/png');
  // 결과물(보고서 PDF·PPTX·지적사항 시트)도 손그림이 있어도 만들어짐
  for (const u of [`/api/inspect/${insId}/report?format=pdf`, `/api/inspect/${insId}/report?format=pptx`, `/api/inspect/${insId}/output/sheet?format=pdf&layout=landscape&per=2`]) {
    const r = await raw(u, user); assert.equal(r.status, 200, `${u} ${r.buf.toString().slice(0, 200)}`); assert.ok(r.buf.length > 2000);
  }
  // 모양을 사각형으로 바꾸면 사각형으로 그림(점은 남아 다시 손그림으로 바꿀 수 있음)
  const back = await call('PUT', `/api/inspect/photos/${ids[0]}/hazards`, { hazards: hz.map((h, i) => (i === 0 ? { ...h, shape: 'rect' } : h)) }, user);
  assert.equal(back.status, 200); assert.equal(back.body.photo.hazards[0].shape, 'rect'); assert.deepEqual(back.body.photo.hazards[0].box, { x: 100, y: 100, w: 400, h: 400 });
  const back2 = await call('PUT', `/api/inspect/photos/${ids[0]}/hazards`, { hazards: back.body.photo.hazards.map((h, i) => (i === 0 ? { ...h, shape: 'poly' } : h)) }, user);
  assert.equal(back2.body.photo.hazards[0].shape, 'poly'); assert.deepEqual(back2.body.photo.hazards[0].pts, tri);
  // 다른 담당자(공유 점검 열람 가능)·조회 전용은 수정 불가
  assert.equal((await call('PUT', `/api/inspect/photos/${ids[0]}/hazards`, { hazards: [] }, user2)).status, 403);
  assert.equal((await call('PUT', `/api/inspect/photos/${ids[0]}/hazards`, { hazards: [] }, viewer)).status, 403);
  assert.equal((await call('PUT', `/api/inspect/photos/${ids[0]}/hazards`, { hazards: [] }, siteU)).status, 404);
  assert.equal((await detail(user2)).photos[0].hazards[0].shape, 'poly', '열람자에게도 손그림 그대로 보임');

  // ── 2) 사진 순서 바꾸기 ──
  let d = await detail(); assert.deepEqual(d.photos.map((p) => p.id), ids);
  const rev = [...ids].reverse();
  let o = await call('PUT', `/api/inspect/${insId}/photo-order`, { ids: rev }, user);
  assert.equal(o.status, 200, JSON.stringify(o.body)); assert.equal(o.body.changed, 4);
  d = await detail(); assert.deepEqual(d.photos.map((p) => p.id), rev); assert.deepEqual(d.photos.map((p) => p.order), [1, 2, 3, 4]);
  assert.deepEqual((await detail(user2)).photos.map((p) => p.id), rev, '다른 담당자 화면도 같은 순서');
  o = await call('PUT', `/api/inspect/${insId}/photo-order`, { ids: rev }, user); assert.equal(o.body.changed, 0, '같은 순서면 바뀐 것 없음');
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, { ids: rev.slice(0, 3) }, user)).status, 409, '빠진 사진');
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, { ids: [rev[0], rev[0], rev[1], rev[2]] }, user)).status, 409, '중복');
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, { ids: [...rev.slice(0, 3), 'nope'] }, user)).status, 409, '다른 사진');
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, {}, user)).status, 409, '목록 없음');
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, { ids }, user2)).status, 403, '작성자만');
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, { ids }, viewer)).status, 403);
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, { ids }, siteU)).status, 404, '사업장 계정은 전 직원 공유 점검을 못 봄');
  assert.deepEqual((await detail()).photos.map((p) => p.id), rev, '거절된 요청은 순서를 바꾸지 않음');
  // 사업장 계정도 자기가 만든 점검은 순서·설명을 바꿀 수 있음
  const sc = await call('POST', '/api/inspect', { title: '[시험10] 사업장 자체 점검' }, siteU); assert.equal(sc.status, 200, JSON.stringify(sc.body));
  const sIds = []; for (let i = 0; i < 2; i++) { const u = await uploadPhoto(sc.body.inspection.id, makeJpeg(640, 480, 20 + i), siteU); assert.equal(u.status, 200); sIds.push(u.body.photo.id); }
  assert.equal((await call('PUT', `/api/inspect/${sc.body.inspection.id}/photo-order`, { ids: [...sIds].reverse() }, siteU)).status, 200);
  assert.equal((await call('POST', `/api/inspect/${sc.body.inspection.id}/photo-note`, { ids: sIds, note: '사업장 설명' }, siteU)).status, 200);
  assert.deepEqual((await call('GET', `/api/inspect/${sc.body.inspection.id}`, null, siteU)).body.photos.map((p) => p.id), [...sIds].reverse());
  assert.equal((await call('PUT', `/api/inspect/${sc.body.inspection.id}/photo-order`, { ids: sIds }, user)).status, 404, '비공개 점검은 다른 사람이 못 봄');
  // 사진 하나를 지우면 남은 사진만으로 순서를 받음
  assert.equal((await call('DELETE', `/api/inspect/photos/${rev[0]}`, null, user)).status, 200);
  const left = [rev[3], rev[1], rev[2]]; // = ids[0], ids[2], ids[1]
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, { ids: [...left, rev[0]] }, user)).status, 409, '지운 사진 포함 거절');
  o = await call('PUT', `/api/inspect/${insId}/photo-order`, { ids: left }, user); assert.equal(o.status, 200);
  d = await detail(); assert.deepEqual(d.photos.map((p) => p.id), left);
  // 보고서도 새 순서로 나옴(HTML 결과물의 사진 이름 순서)
  const html = (await raw(`/api/inspect/${insId}/output/report?format=html`, user)).buf.toString();
  const names = left.map((x) => d.photos.find((p) => p.id === x).name);
  const pos = names.map((n) => html.indexOf(n)); assert.ok(pos.every((p) => p >= 0), `${names} ${pos}`);
  assert.deepEqual([...pos].sort((x, y) => x - y), pos, `보고서 사진 순서 ${names} ${pos}`);

  // ── 3) 여러 사진 공통 설명 ──
  let n = await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[1], left[2]], note: '2호기 배처플랜트 상부', mode: 'replace' }, user);
  assert.equal(n.status, 200, JSON.stringify(n.body)); assert.equal(n.body.changed, 2);
  d = await detail();
  const noteOf = (id) => d.photos.find((p) => p.id === id).note;
  assert.equal(noteOf(left[1]), '2호기 배처플랜트 상부'); assert.equal(noteOf(left[2]), '2호기 배처플랜트 상부'); assert.equal(noteOf(left[0]), '기존 설명', '고르지 않은 사진은 그대로');
  const orig0 = noteOf(ids[0]);
  n = await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[1], ids[0]], note: '우천 후', mode: 'append' }, user);
  assert.equal(n.status, 200); d = await detail();
  assert.equal(noteOf(left[1]), '2호기 배처플랜트 상부 / 우천 후'); assert.equal(noteOf(left[2]), '2호기 배처플랜트 상부');
  assert.equal(noteOf(ids[0]), `${orig0} / 우천 후`, '기존 설명 뒤에 덧붙임');
  n = await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[2]], note: '2호기 배처플랜트 상부', mode: 'replace' }, user);
  assert.equal(n.body.changed, 0, '같은 설명이면 바꾸지 않음');
  assert.equal((await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[0]], note: '', mode: 'append' }, user)).status, 400, '빈 설명 덧붙이기');
  assert.equal((await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [], note: 'x' }, user)).status, 400, '사진 미선택');
  assert.equal((await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [rev[0]], note: 'x' }, user)).status, 404, '지운 사진');
  assert.equal((await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[0]], note: 'x' }, user2)).status, 403);
  assert.equal((await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[0]], note: 'x' }, viewer)).status, 403);
  assert.equal((await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[0]], note: 'x' }, siteU)).status, 404);
  // 다른 점검 사진은 섞을 수 없음
  const c2 = await call('POST', '/api/inspect', { title: '[시험10] 다른 점검' }, user); const up2 = await uploadPhoto(c2.body.inspection.id, makeJpeg(640, 480, 9), user);
  assert.equal((await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[0], up2.body.photo.id], note: 'x' }, user)).status, 404);
  assert.equal((await call('PUT', `/api/inspect/${insId}/photo-order`, { ids: [...left.slice(0, 2), up2.body.photo.id] }, user)).status, 409);
  // 500자 제한: 덧붙여 넘치면 자르고 알림, 바꾸기는 500자로 자름
  n = await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[2]], note: '가'.repeat(600), mode: 'replace' }, user);
  assert.equal(n.status, 200); d = await detail(); assert.equal(noteOf(left[2]).length, 500);
  n = await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[2]], note: '나', mode: 'append' }, user);
  assert.equal(n.body.truncated, true); d = await detail(); assert.equal(noteOf(left[2]).length, 500);
  // 설명 지우기(바꾸기 + 빈 설명)
  n = await call('POST', `/api/inspect/${insId}/photo-note`, { ids: [left[2]], note: '', mode: 'replace' }, user);
  assert.equal(n.status, 200); d = await detail(); assert.equal(noteOf(left[2]), '');
  // 사진 기록에 남음(누가 했는지는 uid, 개인정보 문구 없음)
  const phDoc = d.photos.find((p) => p.id === ids[0]);
  assert.ok(phDoc.history.some((h) => h.act === '공통 설명 덧붙임'));
  assert.ok(!JSON.stringify(phDoc.history).includes('@'), '기록에 메일 주소 없음');
  // 사진대지에 공통 설명이 실림(장소 칸)
  const html2 = (await raw(`/api/inspect/${insId}/output/sheet?format=html`, user)).buf.toString();
  assert.ok(html2.includes('기존 설명 / 우천 후'), '사진대지 장소 칸에 덧붙인 설명 반영');
});
