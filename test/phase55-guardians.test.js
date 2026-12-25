// 5.5-S Safety Guardians 연동 사전검증 — 모의 서버 10개 상황(에뮬레이터 demo-safety 전용, 실행 시 에뮬레이터 자료를 지운다. 운영 금지)
// 실제 Safety Guardians 시스템에는 아무것도 보내지 않는다. 상대측 규격(서명·응답 서명·중복키)을 흉내 낸 로컬 모의 서버만 사용한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { missingRequired, GX_REQUIRED, GX_SEND } from '../shared/guardians.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS;
const SECRET = 'mock-gx-secret-55s';
const PORT = 3363, MOCK = 3364, BASE = `http://127.0.0.1:${PORT}`;
const H = (s) => crypto.createHash('sha256').update(s).digest('hex');

test('5.5-S 필수 항목 규격: 모든 보내기 유형에 정의, 빈 값·빈 목록은 누락', () => {
  assert.deepEqual(Object.keys(GX_REQUIRED).sort(), Object.keys(GX_SEND).sort());
  assert.deepEqual(missingRequired('calendar_event', { title: '점검' }), ['date']);
  assert.deepEqual(missingRequired('ra_worksheet', { title: 'x', sheetRows: [] }), ['sheetRows']);
  assert.deepEqual(missingRequired('action_request', { title: '조치' }), []);
});

test('5.5-S 모의 서버 10개 상황: 정상·중복·필수 누락·인증 미설정·연결 실패·시간 초과·재시도·개정본·매핑 실패·완료 결과 수신', { skip, timeout: 240000 }, async (t) => {
  // ── 모의 가디언스 서버: mode = ok | reset(연결 끊음) | slow(응답 지연) ──
  const sg = { mode: 'ok', received: [], keys: new Map(), nonces: new Set() };
  const mock = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      if (sg.mode === 'reset') return req.socket.destroy();
      const path = req.url.split('?')[0];
      const expect = crypto.createHmac('sha256', SECRET).update(`${req.method}\n${path}\n${req.headers['x-si-timestamp']}\n${req.headers['x-si-nonce']}\n${H(b)}`).digest('hex');
      const send = (status, obj) => {
        const body = JSON.stringify(obj); const ts = Math.floor(Date.now() / 1000);
        res.writeHead(status, { 'Content-Type': 'application/json', 'X-SG-Timestamp': String(ts), 'X-SG-Signature': crypto.createHmac('sha256', SECRET).update(`${status}\n${ts}\n${H(body)}`).digest('hex') });
        res.end(body);
      };
      if (sg.mode === 'slow') { setTimeout(() => { try { send(200, { results: [] }); } catch { /* 연결 종료 */ } }, 20000); return; }
      if (expect !== req.headers['x-si-signature'] || sg.nonces.has(req.headers['x-si-nonce'])) return send(401, { error: 'bad signature' });
      sg.nonces.add(req.headers['x-si-nonce']);
      if (path.endsWith('/si/v1/ping')) return send(200, { ok: true, schema: 'si-sg/1' });
      const env = JSON.parse(b);
      const dup = sg.keys.has(env.idempotencyKey);
      if (!dup) { sg.keys.set(env.idempotencyKey, `SG-${sg.keys.size + 1}`); sg.received.push(env); }
      send(200, { results: [{ idempotencyKey: env.idempotencyKey, result: dup ? 'duplicate' : 'accepted', sgId: sg.keys.get(env.idempotencyKey) }] });
    });
  });
  await new Promise((r) => mock.listen(MOCK, '127.0.0.1', r));
  t.after(() => mock.close());

  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const baseEnv = { ...process.env, GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', ALLOW_PRIVATE_FETCH_HOSTS: `127.0.0.1:${MOCK}` };
  let proc;
  const start = async (extra) => {
    proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env: { ...baseEnv, PORT: String(PORT), ...extra }, stdio: ['ignore', 'ignore', 'inherit'] });
    for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  const stop = async () => { if (!proc) return; const p = proc; proc = null; p.kill(); await new Promise((r) => p.once('exit', r)); };
  t.after(stop);
  let token = '';
  const call = async (method, url, body) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const login = async () => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', password: 'admin1234', returnSecureToken: true }) })).json()).idToken;

  // 4) 인증정보 미설정: 연동 주소·비밀키 없이 시작 → 연결 단계 '없음', 전송 불가(외부 호출 없음)
  await start({});
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  token = await login();
  const mk = async (type, data) => (await call('POST', '/api/records', { type, force: true, data })).body.record;
  const site = await mk('site', { name: '[시험S] 가상 A공장', industry: '레미콘' });
  const site2 = await mk('site', { name: '[시험S] 가상 B공장', industry: '석산' });
  const task = await mk('task', { title: '[시험S] 안전난간 보수 요청', site: site.id, details: '난간 보수' });
  let r = await call('GET', '/api/guardians/status');
  assert.equal(r.body.state.configured, false); assert.equal(r.body.state.level, 'none');
  const ob0 = (await call('POST', '/api/guardians/outbox', { recordId: task.id, type: 'action_request' })).body.id;
  await call('POST', `/api/guardians/outbox/${ob0}/approve`);
  r = await call('POST', `/api/guardians/outbox/${ob0}/send`);
  assert.equal(r.status, 400); assert.match(r.body.error, /설정되지 않아/);
  assert.equal(sg.received.length, 0, '미설정 상태에서는 아무것도 보내지 않음');
  await stop();

  // 이후 상황은 연동 정보를 넣고 다시 시작
  await start({ GUARDIANS_API_URL: `http://127.0.0.1:${MOCK}/sg`, GUARDIANS_SHARED_SECRET: SECRET });
  token = await login();
  await call('PUT', '/api/guardians/settings', { enabled: true, send: { action_request: true, calendar_event: true }, recv: { improvement_status: true } });
  assert.equal((await call('POST', '/api/guardians/test')).body.result.ok, true);
  assert.equal((await call('PUT', `/api/guardians/sites/${site.id}`, { sgId: 'W1', sgName: '가상 1사업장' })).status, 200);
  const sendOne = async (id) => (await call('POST', `/api/guardians/outbox/${id}/send`)).body.results[0];
  const item = async (id) => (await call('GET', '/api/guardians/outbox')).body.items.find((x) => x.id === id);

  // 1) 정상 전송
  r = await sendOne(ob0);
  assert.equal(r.result, 'sent', JSON.stringify(r));
  assert.equal(sg.received.length, 1); assert.equal(sg.received[0].targets[0].sgWorkplaceId, 'W1', '보내기 직전 매핑으로 대상 갱신');

  // 2) 중복 전송: 같은 내용 요청은 409, 전송 완료 항목 재전송은 건너뜀, 상대가 duplicate 로 답해도 완료로 처리
  assert.equal((await call('POST', '/api/guardians/outbox', { recordId: task.id, type: 'action_request' })).status, 409);
  assert.equal((await sendOne(ob0)).result, 'skip');
  assert.equal(sg.received.length, 1);

  // 3) 필수자료 누락: 점검 항목이 없는 점검표는 요청 단계에서 거부
  const ck0 = await mk('checklist', { title: '[시험S] 항목 없는 점검표', site: site.id });
  assert.ok(ck0?.id, '점검표 생성');
  r = await call('POST', '/api/guardians/outbox', { recordId: ck0.id, type: 'checklist_template' });
  assert.equal(r.status, 400, JSON.stringify(r.body)); assert.match(r.body.error, /필수 항목.*items/);
  const pv = await call('GET', `/api/guardians/preview/${ck0.id}`);
  assert.ok(pv.body.preview.warnings.some((w) => /필수 항목/.test(w)));

  // 5) 서버 연결 실패 → 전송 실패(원인 한국어), 7) 재시도 → 성공
  const ev = await mk('event', { title: '[시험S] 합동 점검', kind: '기타 안전보건 일정', date: '2099-03-02' });
  const ob1 = (await call('POST', '/api/guardians/outbox', { recordId: ev.id, type: 'calendar_event' })).body.id;
  await call('POST', `/api/guardians/outbox/${ob1}/approve`);
  sg.mode = 'reset';
  r = await sendOne(ob1);
  assert.equal(r.result, 'failed'); assert.match(r.reason, /연결할 수 없습니다/, r.reason);
  let it = await item(ob1); assert.equal(it.status, '전송 실패'); assert.equal(it.attempts, 1);

  // 6) 응답시간 초과(15초) → 전송 실패
  sg.mode = 'slow';
  const t0 = Date.now(); r = await sendOne(ob1);
  assert.equal(r.result, 'failed'); assert.match(r.reason, /시간 초과/, r.reason);
  assert.ok(Date.now() - t0 < 19000, '15초 제한 안에서 끊음');
  sg.mode = 'ok';
  r = await sendOne(ob1);
  assert.equal(r.result, 'sent', JSON.stringify(r));
  it = await item(ob1); assert.equal(it.status, '전송 완료'); assert.equal(it.attempts, 3);
  assert.equal(sg.received.filter((e) => e.source.id === String(ev.id)).length, 1, '재시도해도 상대에는 한 번만 들어감');

  // 8) 같은 자료의 개정본: 내용을 바꾸면 새 요청(새 중복키·새 판) → 둘 다 원본 번호는 같음
  await call('PATCH', `/api/records/${task.id}`, { data: { details: '난간 보수 + 발판 교체(개정)' } });
  const ob2 = (await call('POST', '/api/guardians/outbox', { recordId: task.id, type: 'action_request' })).body.id;
  assert.ok(ob2 && ob2 !== ob0);
  await call('POST', `/api/guardians/outbox/${ob2}/approve`);
  assert.equal((await sendOne(ob2)).result, 'sent');
  const revs = sg.received.filter((e) => e.type === 'action_request' && e.source.id === String(task.id));
  assert.equal(revs.length, 2); assert.notEqual(revs[0].idempotencyKey, revs[1].idempotencyKey); assert.notEqual(revs[0].source.version, revs[1].source.version);
  assert.match(revs[1].payload.details, /개정/);

  // 9) 사업장 매핑 실패: 매핑 없는 사업장 자료는 상대에 보내지 않고 원인 표시 → 매핑 후 재전송 성공
  const task2 = await mk('task', { title: '[시험S] B공장 조치 요청', site: site2.id, details: '배수로 정비' });
  const ob3 = (await call('POST', '/api/guardians/outbox', { recordId: task2.id, type: 'action_request' })).body.id;
  await call('POST', `/api/guardians/outbox/${ob3}/approve`);
  const before = sg.received.length;
  r = await sendOne(ob3);
  assert.equal(r.result, 'failed'); assert.match(r.reason, /매핑되지 않은 사업장.*B공장/, r.reason);
  assert.equal(sg.received.length, before, '매핑 실패 시 상대에 보내지 않음');
  await call('PUT', `/api/guardians/sites/${site2.id}`, { sgId: 'W2' });
  r = await sendOne(ob3); assert.equal(r.result, 'sent', JSON.stringify(r));
  assert.equal(sg.received.at(-1).targets[0].sgWorkplaceId, 'W2');

  // 10) 처리완료 결과 수신: 상대가 개선조치 완료를 보내면 검토 대기 → 관리자 반영 시 업무에 결과 반영(자동 반영 없음)
  const sgReq = (await call('GET', '/api/guardians/map')).body.items.find((m) => m.siId === String(task2.id)).sgId;
  const env = { schema: 'si-sg/1', direction: 'sg→si', type: 'improvement_status', idempotencyKey: `sg:imp:${sgReq}:1`, source: { system: 'safety-guardians', id: 'IMP-1', version: '1' }, payload: { workplaceId: 'W2', requestKey: sgReq, status: '최종완료', completedAt: '2099-03-05', actionSummary: '배수로 정비 완료', managerPhone: '010-0000-0000' } };
  const body = JSON.stringify(env); const ts = Math.floor(Date.now() / 1000); const nonce = crypto.randomUUID();
  const sig = crypto.createHmac('sha256', SECRET).update(`POST\n/api/guardians/inbound\n${ts}\n${nonce}\n${H(body)}`).digest('hex');
  r = await fetch(`${BASE}/api/guardians/inbound`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SI-Timestamp': String(ts), 'X-SI-Nonce': nonce, 'X-SI-Signature': sig }, body }).then(async (x) => ({ status: x.status, body: await x.json() }));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.results[0].result, 'accepted');
  let boot = (await call('GET', '/api/bootstrap')).body.records;
  assert.doesNotMatch(String(boot.find((x) => x.id === task2.id).data.result || ''), /배수로 정비 완료/, '수신 즉시 자동 반영하지 않음');
  const inbox = (await call('GET', '/api/guardians/inbox')).body.items.find((x) => x.type === 'improvement_status');
  assert.ok(!JSON.stringify(inbox).includes('010-0000'), '개인정보 제거');
  assert.equal((await call('POST', `/api/guardians/inbox/${inbox.id}/decide`, { action: 'apply' })).status, 200);
  boot = (await call('GET', '/api/bootstrap')).body.records;
  const t2 = boot.find((x) => x.id === task2.id);
  assert.equal(t2.data.flow, '조치결과 제출'); assert.match(t2.data.result, /배수로 정비 완료/);

  // 전송·수신 이력이 남는다
  const log = (await call('GET', '/api/guardians/log')).body;
  const actions = JSON.stringify(log);
  for (const a of ['request', 'approve', 'send-ok', 'send-fail']) assert.ok(actions.includes(a), a);
});
