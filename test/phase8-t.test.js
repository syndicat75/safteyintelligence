// 8단계 7차(8-T) 실무 통합 시나리오(API) — 시나리오 1~6을 처음부터 끝까지 이어서 확인한다. 시나리오 7(일반회원)은 화면 시험 ui-member.mjs·ui-command8g.mjs.
// 1 정부 감독계획 → 관련성 → 대상 사업장 → 특별점검표 → 업무 요청안 → 사업장별 처리현황 → 경영진 보고
// 2 믹서트럭 추락 사고 → 유사사고 → 현장점검 이력 → 위험성평가 검토 → 교육자료 → 후속조치
// 3 미개선사항 → 긴급 확인 → 담당자 처리 → 개선 전후 비교(모의 AI) → 결과제출·승인 → KPI 반영
// 4 다음 달 정기교육 → 교육주제 추천 → 법령·사고 근거 → 교육자료 → 연간 교육계획 연결 → 교육실적 별도
// 5 월말 업무보고 → 외부 동향 → 사업장별 실적 → 미완료·지연 → 다음 달 계획 → PPTX·PDF
// 6 대형 모니터 → 개인정보 제외 → 사업장별 현황 → 화면 목록 → 권한 변경 반영(오류 안내는 화면 시험)
// 보강: 09 기기 간 설정 유지(서버 저장, 다른 로그인 토큰에서 같은 값), 74 신규 자료 백업 포함.
// Gemini는 로컬 모의 서버만 쓴다(에뮬레이터 demo-safety 전용, 실행 시 자료를 지운다. 운영 금지). 자료는 모두 [시험8T] 가상 자료, 사진은 생성 그림.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3397, BASE = `http://127.0.0.1:${PORT}`;
const SAMPLES = process.env.P8T_SAMPLES || ''; // 지정하면 보고서 결과물을 저장한다 → node test/render8.mjs <폴더>
if (SAMPLES) mkdirSync(SAMPLES, { recursive: true });
const save = (name, buf) => { if (SAMPLES) writeFileSync(`${SAMPLES}/out-${name}`, buf); };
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
const HAZ = { name: '[모의] 믹서트럭 사다리 발판 미끄럼', category: '떨어짐 위험요인', fact: '사다리 발판 미끄럼 방지 패드가 닳아 있음', improvement: '미끄럼 방지 패드 교체' };
const CMP = { status: 'improved', sameTarget: 'same', beforeFacts: ['[모의] 닳은 패드'], afterFacts: ['[모의] 새 패드'], changes: ['[모의] 패드 교체'], improved: ['[모의] 외관상 교체됨'], remaining: [], newRisks: [], cannotJudge: [], fieldCheck: ['[모의] 고정 상태 현장 확인'] };

test('8단계 7차: 실무 통합 시나리오 1~6(감독계획·추락사고·미개선·정기교육·월말보고·대형 모니터)', { skip, timeout: 900000 }, async (t) => {
  const calls = [];
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      calls.push(b.includes('사진 순서: 개선 전') ? 'compare' : 'inspect');
      const out = b.includes('사진 순서: 개선 전') ? CMP : { sceneFacts: ['[모의] 믹서트럭 사다리'], hazards: [{ ...HAZ, priority: 'urgent', box_2d: [290, 380, 360, 620], confidence: 0.7 }], goods: [], cannotJudge: [] };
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

  const idt = async (email, password) => (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json();
  const signIn = async (email, password) => (await idt(email, password)).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${tok}` } }); return { status: r.status, type: r.headers.get('content-type') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
  const postFile = async (url, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'f.jpg'); fd.append('thumb', new Blob([makeJpeg(160, 120)], { type: 'image/jpeg' }), 't.jpg');
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const today = kstToday();
  const Y = Number(today.slice(0, 4));
  const nextMonthDay = (() => { const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })();
  const sig = (buf, s) => buf.subarray(0, s.length).toString() === s;

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mk = async (type, data, tok = admin, links) => { const x = await call('POST', '/api/records', { type, force: true, data, ...(links ? { links } : {}) }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const A = (await mk('site', { name: '[시험8T] 가상 레미콘 사업장', industry: '레미콘', manager: '[시험8T] 공장장', phone: '010-1234-5678' })).id;
  const B = (await mk('site', { name: '[시험8T] 가상 석산 사업장', industry: '석산' })).id;
  const C = (await mk('site', { name: '[시험8T] 가상 아스콘 사업장', industry: '아스콘' })).id;
  for (const [email, role, siteIds] of [['p8tuser@example.com', 'user'], ['p8tsite@example.com', 'site', [A]], ['p8tsiteb@example.com', 'site', [B]], ['p8tview@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험8T] ${role}`, password: 'p8tpass123', role, siteIds }, admin)).status, 200);
  }
  const [user, siteA, siteB, viewer] = await Promise.all(['p8tuser', 'p8tsite', 'p8tsiteb', 'p8tview'].map((n) => signIn(`${n}@example.com`, 'p8tpass123')));
  const recOf = async (id, tok = admin) => (await call('GET', '/api/records/sync', null, tok)).body.records.find((x) => x.id === id);
  const flow = async (id, body, tok) => { const x = await call('POST', `/api/tasks/${id}/flow`, body, tok); assert.equal(x.status, 200, `${body.to}: ${JSON.stringify(x.body)}`); };

  // ══ 시나리오 1: 정부 감독계획 발표 ══
  const plan = await mk('info', { title: '[시험8T] 고용노동부 레미콘·석산 기획감독 계획(모의)', priority: '긴급', infoType: '정책·감독', industries: ['레미콘', '석산'], summary: '[모의] 끼임·떨어짐 다발 업종 대상 기획감독' });
  let r = await call('GET', '/api/cc8/brief?len=full', null, user); assert.equal(r.status, 200);
  assert.ok(r.body.items.some((x) => x.id === plan.id), '브리핑에 긴급 감독계획');
  r = await call('GET', `/api/impact/${plan.id}`, null, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const rows = r.body.rule.industryRows; assert.ok(rows.find((x) => x.industry === '레미콘').mentioned && rows.find((x) => x.industry === '석산').mentioned, '관련성: 언급 업종');
  assert.ok(!rows.find((x) => x.industry === '아스콘')?.mentioned, '아스콘은 언급 없음');
  r = await call('GET', '/api/cc8/sites', null, user); const targets = r.body.sites.filter((s) => ['레미콘', '석산'].includes(s.industry)).map((s) => s.id);
  assert.deepEqual(targets.sort(), [A, B].sort(), '대상 사업장: 레미콘·석산');
  const chk = await mk('checklist', { title: '[시험8T] 기획감독 대비 특별점검표', ctype: '특별점검', items: ['안전보건관리규정', '위험성평가 실시 기록', '정기교육 실시 기록', '작업계획서'].map((text, i) => ({ id: `d${i}`, text })) }, user, [plan.id]);
  assert.equal(chk.data.items.length, 4);
  const order = await mk('task', { title: '[시험8T] 기획감독 대비 서류 점검 제출', orderKind: '자료제출 요청', background: '[시험8T] 기획감독 계획', details: '[시험8T] 특별점검표 작성 후 제출', needDocs: '특별점검표', dueAt: addDays(today, 10), cause: plan.code }, user, [plan.id, chk.id]);
  r = await call('POST', `/api/cc8/orders/${order.id}/draft`, { kind: 'guide' }, user); assert.equal(r.status, 200); assert.match(r.body.notice, /발송하지 않습니다/, '업무 요청안: 초안만(발송 없음)');
  r = await call('POST', `/api/tasks/${order.id}/assign`, { mode: 'manual', siteIds: targets }, user); assert.equal(r.status, 200); assert.equal(r.body.created.length, 2);
  const kids = {}; for (const id of r.body.created) kids[Number((await recOf(id)).data.site)] = id;
  await flow(kids[A], { to: '접수' }, siteA); await flow(kids[A], { to: '조치결과 제출', result: '[시험8T] 4종 서류 확인' }, siteA);
  await flow(kids[A], { to: '최종 완료', note: '[시험8T] 확인' }, user);
  await flow(kids[B], { to: '접수' }, siteB);
  r = await call('GET', `/api/cc8/orders/${order.id}`, null, user); assert.equal(r.status, 200);
  assert.equal(r.body.summary.total, 2); assert.equal(r.body.summary.rate, 50, '처리현황: 1/2 완료');
  assert.deepEqual((await call('GET', `/api/cc8/orders/${order.id}?filter=unsubmitted`, null, user)).body.rows.map((x) => x.id), [kids[B]], '미제출 사업장 집계');
  assert.equal((await call('GET', `/api/cc8/orders/${order.id}`, null, siteA)).status, 403, '사업장 계정은 지시 관제를 못 봄');
  r = await call('POST', '/api/execreports', { kind: '수시 보고(특정 주제)', from: `${today.slice(0, 7)}-01`, to: today, title: '[시험8T] 기획감독 대비 현황 보고' }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  let x = await raw(`/api/execreports/${r.body.record.id}/out?format=html&mode=detail`, user); assert.equal(x.status, 200); assert.ok(!/<script/i.test(x.buf.toString()));
  x = await raw(`/api/cc8/orders/${order.id}/report`, user); assert.match(x.buf.toString(), /완료율 50%/, '경영진 보고용 처리결과 보고서');

  // ══ 시나리오 2: 믹서트럭 추락사고 ══
  // 이전 위험성평가(사고 전), 현장점검(사고와 같은 위험) 준비
  await mk('ra', { title: '[시험8T] A 정기 위험성평가', site: A, raKind: '정기 위험성평가', evalDate: addDays(today, -40), sheetRows: [{ process: '[시험8T] 믹서트럭 상부 점검', hazard: '[시험8T] 사다리 추락', grade3: '중' }] });
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true, userDaily: 60 }, admin)).status, 200);
  const ins = (await call('POST', '/api/inspect', { scope: 'site', title: '[시험8T] 믹서트럭 상부 점검', date: addDays(today, -12), site: A, industry: '레미콘', area: '출하장', equipment: '믹서트럭', process: '상부 점검' }, user)).body.inspection;
  assert.ok(ins?.id);
  const up = await postFile(`/api/inspect/${ins.id}/photos`, makeJpeg(800, 600, 1), user, { name: '믹서트럭 사다리' }); assert.equal(up.status, 200, JSON.stringify(up.body));
  await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, user);
  assert.equal((await call('POST', `/api/inspect/photos/${up.body.photo.id}/analyze`, { consent: true }, user)).status, 200);
  const ph = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos[0]; const hz = ph.hazards.find((h) => h.name === HAZ.name); assert.ok(hz, '모의 AI 위험요인');
  const inc1 = await mk('incident', { title: '[시험8T] 믹서트럭 상부 점검 중 추락 사망(모의 보도)', industries: ['레미콘'], occurredAt: addDays(today, -5), accidentType: '떨어짐', damage: '사망 1명', overview: '[모의] 믹서트럭 사다리에서 추락', prevention: '[시험8T] 3점 지지·발판 점검' });
  const inc2 = await mk('incident', { title: '[시험8T] 같은 사고 후속 보도', industries: ['레미콘'], occurredAt: addDays(today, -5), accidentType: '떨어짐', parentIncident: inc1.id });
  r = await call('GET', '/api/cc8/incidents?industry=레미콘'.replace('레미콘', encodeURIComponent('레미콘')), null, user); assert.equal(r.status, 200);
  assert.equal(r.body.totals.externalCases, 1, '후속 보도는 같은 사례'); assert.equal(r.body.totals.externalArticles, 2, '기사 2건'); assert.match(r.body.notice, /공식 산업재해 통계/);
  assert.ok(inc2);
  r = await call('GET', `/api/cc8/site/${A}?period=30d`, null, user); assert.equal(r.status, 200);
  assert.ok(r.body.inspect.any && r.body.inspect.total.inspections >= 1 && r.body.inspect.total.hazards >= 1, `관련 현장점검 이력(사업장 상세) ${JSON.stringify(r.body.inspect.total)}`);
  r = await call('GET', '/api/cc8/inspect?period=30d', null, siteB); assert.ok(!r.body.sites.some((s) => s.key === `s${A}`), '다른 사업장 점검 이력 비노출');
  r = await call('GET', '/api/cc8/ra', null, user);
  assert.ok(r.body.recs.some((y) => y.site === A && /신규 사고/.test(y.kind)), '사고 후 위험성평가 재검토 추천'); assert.match(r.body.notice, /AI가 만들지 않음/);
  const ppt = await call('POST', '/api/ppts', { title: '[시험8T] 믹서트럭 추락 예방', target: '근로자 정기교육', sourceIds: [inc1.id], blocks: ['cover', 'incident', 'cause', 'rules', 'quiz', 'closing'], durationMin: 30 }, user);
  assert.equal(ppt.status, 200, JSON.stringify(ppt.body)); const pptId = ppt.body.record.id;
  const follow = await mk('task', { title: '[시험8T] 믹서트럭 사다리 발판 일제 점검', site: A, dueAt: addDays(today, 7), status: '미착수', cause: inc1.code }, user, [inc1.id]);
  r = await call('GET', '/api/cc8/overview', null, siteA); assert.equal(r.status, 200);
  assert.ok(JSON.stringify(r.body).length > 100); assert.equal((await recOf(follow.id, siteA))?.id, follow.id, '후속조치가 사업장 계정에 보임');
  assert.equal(await recOf(follow.id, siteB), undefined, '다른 사업장 계정에는 안 보임');

  // ══ 시나리오 3: 미개선사항 → 긴급 확인 → 처리 → 비교 → 승인 → KPI ══
  r = await call('POST', '/api/improve', { photoId: ph.id, hid: hz.hid, dueAt: addDays(today, 5) }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const imp = r.body.item.id;
  r = await call('GET', '/api/cc8/alert-rules', null, admin);
  assert.equal((await call('PUT', '/api/cc8/alert-rules', { rules: { ...r.body.rules, longOpenDays: 10 } }, admin)).status, 200);
  r = await call('GET', '/api/cc8/alerts', null, user); const lo = r.body.alerts.find((a) => a.type === 'longOpen');
  assert.ok(lo && lo.level === '긴급 확인', `긴급 확인 경보 ${JSON.stringify(r.body.alerts.map((a) => [a.type, a.level]))}`);
  assert.ok(!(await call('GET', '/api/cc8/alerts', null, siteB)).body.alerts.some((a) => a.key === lo.key), '다른 사업장 계정에는 경보 없음');
  // 목표 연도는 점검(12일 전)이 속한 해 — 1월 초 실행 때의 날짜 의존 결함 수정(2027-01-01)
  const goalY = Number(addDays(today, -12).slice(0, 4));
  const goal = (await call('POST', '/api/cc8/goals', { year: goalY, cycle: 'ytd', metric: 'improveDoneRate', target: 80, weight: 100 }, user)).body.goal; assert.ok(goal?.id);
  const goalRow = async () => (await call('GET', `/api/cc8/goals?year=${goalY}`, null, user)).body.goals.find((g) => g.goal.id === goal.id);
  const before = await goalRow(); assert.equal(before.actual.value, 0, JSON.stringify(before.actual)); assert.equal(before.eval.status, '미달');
  const state = async (st, tok) => { const y = await call('POST', `/api/improve/${imp}/state`, { state: st }, tok); assert.equal(y.status, 200, `${st}: ${JSON.stringify(y.body)}`); };
  await state('개선 요청', user); await state('계획 수립', siteA); await state('개선 진행 중', siteA);
  const af = await postFile(`/api/improve/${imp}/after`, makeJpeg(900, 700, 2), siteA, { name: '개선 후', stage: '개선 후' }); assert.equal(af.status, 200, JSON.stringify(af.body));
  assert.equal((await call('POST', `/api/improve/${imp}/after/${af.body.photo.id}/privacy-ok`, {}, siteA)).status, 200);
  calls.length = 0;
  r = await call('POST', `/api/improve/${imp}/compare`, { consent: true }, siteA); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.item.compare.status, 'improved'); assert.equal(r.body.item.compare.mock, true, '모의 AI 표시'); assert.deepEqual(calls, ['compare']);
  assert.notEqual(r.body.item.state, '승인 완료', 'AI 비교만으로 승인하지 않음');
  await state('검토 요청', siteA);
  r = await call('PATCH', `/api/improve/${imp}`, { judgement: 'improved', fieldResult: '현장 확인 — 적정', fieldNote: '[시험8T] 패드 교체 확인', opinion: '[시험8T] 적정', improveKind: '근본 개선' }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call('POST', `/api/improve/${imp}/approve`, { opinion: '[시험8T] 승인' }, siteA)).status, 403, '사업장 계정은 승인 불가');
  r = await call('POST', `/api/improve/${imp}/approve`, { opinion: '[시험8T] 승인' }, user); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.item.state, '승인 완료');
  const after = await goalRow(); assert.equal(after.actual.value, 100, `KPI 반영 ${JSON.stringify(after.actual)}`); assert.equal(after.eval.status, '달성');
  r = await call('GET', '/api/cc8/alerts', null, user); assert.ok(!r.body.alerts.some((a) => a.key === lo.key), '승인 후 장기 미개선 경보 해소');

  // ══ 시나리오 4: 다음 달 정기교육 준비 ══
  await mk('law_change', { title: '[시험8T] 사다리 작업 안전기준 개정(모의)', priority: '긴급', effectiveAt: addDays(today, 20), lawStatus: '공포(시행 예정)', eduNeeded: true });
  r = await call('GET', `/api/cc8/edu/candidates?year=${Number(nextMonthDay.slice(0, 4))}`, null, user); assert.equal(r.status, 200);
  const cand = r.body.candidates.find((c) => c.evidence.length && /떨어짐|추락|사다리/.test(c.topic + JSON.stringify(c.evidence)));
  assert.ok(cand, `근거 있는 교육주제 추천 ${JSON.stringify(r.body.candidates.map((c) => c.topic))}`); assert.match(r.body.note, /AI 아님/);
  r = await call('GET', '/api/cc8/law', null, user); assert.ok(r.body.lists.upcoming30.some((y) => /사다리 작업/.test(y.title)), '관련 법령 확인');
  const ep = await call('POST', '/api/cc8/edu', { year: Number(nextMonthDay.slice(0, 4)), eduType: '정기안전보건교육', targets: ['사무직 외 근로자'], topic: '[시험8T] 믹서트럭 추락 예방', month: Number(nextMonthDay.slice(5, 7)), hours: 2, materials: [pptId], site: A }, user);
  assert.equal(ep.status, 200, JSON.stringify(ep.body));
  r = await call('GET', `/api/cc8/edu?year=${Number(nextMonthDay.slice(0, 4))}`, null, user);
  const epr = r.body.plans.find((p) => p.id === ep.body.plan.id); assert.ok(epr.materialsInfo.some((m) => m.id === pptId), '교육자료 연결');
  assert.notEqual(epr.state, '실시 완료', '자료가 있어도 실시 완료 아님'); assert.ok(r.body.summary.progress.den === 0 || r.body.summary.progress.value === 0, '실시 실적 없음');
  assert.equal((await call('PUT', `/api/cc8/edu/${ep.body.plan.id}/held`, { at: addDays(today, 1), count: 10, hours: 2 }, user)).status, 400, '미래 실시일 기록 불가(실적은 실제 실시 후)');
  assert.equal((await call('POST', '/api/cc8/edu', { year: Y, eduType: '정기안전보건교육', targets: ['사무직 외 근로자'], topic: 'x', materials: [plan.id] }, user)).status, 400, '교육자료가 아닌 자료 연결 거부');

  // ══ 시나리오 5: 월말 업무보고 ══
  await mk('task', { title: '[시험8T] B 지연 업무', site: B, dueAt: addDays(today, -3), status: '진행 중' });
  r = await call('GET', '/api/cc8/trends?period=30d', null, user); assert.equal(r.status, 200, '외부 동향');
  r = await call('GET', '/api/cc8/sites?period=month', null, user); assert.equal(r.status, 200);
  const sB = r.body.sites.find((s) => s.id === B); assert.ok(sB.overdue >= 1, `사업장별 지연 ${JSON.stringify(sB)}`);
  const sC = r.body.sites.find((s) => s.id === C); assert.notEqual(sC.rate?.text, '0%', '업무 없는 사업장을 0%로 만들지 않음');
  await call('POST', '/api/cc8/plan', { year: Number(nextMonthDay.slice(0, 4)), title: '[시험8T] 다음 달 사업장 순회점검', category: '사업장 안전점검', cycle: '1회', startDate: nextMonthDay, dueDate: addDays(nextMonthDay, 5) }, user);
  r = await call('GET', `/api/cc8/plan?year=${Number(nextMonthDay.slice(0, 4))}&view=month&date=${nextMonthDay}`, null, user); assert.ok(r.body.rows.some((y) => /순회점검/.test(y.title)), '다음 달 업무계획');
  r = await call('POST', '/api/execreports', { kind: '월간 업무보고', from: `${today.slice(0, 7)}-01`, to: today }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const items = Object.fromEntries(r.body.content.items.map((y) => [y.key, y]));
  assert.ok(JSON.stringify(items.overdue || {}).includes('B 지연 업무'), '미완료·지연 업무');
  const mid = r.body.record.id;
  x = await raw(`/api/execreports/${mid}/out?format=pptx&mode=ppt3`, user); assert.equal(x.status, 200); assert.ok(sig(x.buf, 'PK'), 'PPTX');
  save('monthly-16x9.pptx', x.buf);
  x = await raw(`/api/execreports/${mid}/out?format=pptx&mode=ppt3&ratio=4:3`, user); assert.equal(x.status, 200); assert.ok(sig(x.buf, 'PK'), 'PPTX 4:3'); save('monthly-4x3.pptx', x.buf);
  x = await raw(`/api/execreports/${mid}/out?format=pdf&mode=detail`, user); assert.equal(x.status, 200); assert.ok(sig(x.buf, '%PDF'), 'PDF'); save('monthly.pdf', x.buf);
  x = await raw(`/api/execreports/${mid}/out?format=xlsx`, user); assert.equal(x.status, 200); assert.ok(sig(x.buf, 'PK'), 'Excel'); save('monthly.xlsx', x.buf);
  x = await raw(`/api/execreports/${mid}/out?format=html&mode=detail`, user); save('monthly.html', x.buf);
  // 50 경영진 1페이지 · 52 분기 · 53 연간 보고서
  for (const [kind, from, name] of [['경영진 1페이지 요약', `${today.slice(0, 7)}-01`, 'onepage'], ['분기 업무보고', addDays(today, -80), 'quarter'], ['연간 업무보고', `${Y}-01-01`, 'year']]) {
    const rr = await call('POST', '/api/execreports', { kind, from, to: today }, user); assert.equal(rr.status, 200, `${kind} ${JSON.stringify(rr.body)}`);
    x = await raw(`/api/execreports/${rr.body.record.id}/out?format=pdf&mode=${name === 'onepage' ? 'a4' : 'detail'}`, user); assert.equal(x.status, 200, kind); assert.ok(sig(x.buf, '%PDF'), `${kind} PDF`); save(`${name}.pdf`, x.buf);
  }
  x = await raw(`/api/cc8/orders/${order.id}/xlsx`, user); save('orders.xlsx', x.buf);
  assert.equal((await call('POST', '/api/execreports', { kind: '월간 업무보고', from: `${today.slice(0, 7)}-01`, to: today }, siteA)).status, 403, '사업장 계정은 경영진 보고 생성 불가');

  // ══ 시나리오 6: 대형 모니터(API 측) ══
  r = await call('GET', '/api/cc8/monitor?public=1', null, user); assert.equal(r.status, 200);
  const pub = JSON.stringify(r.body);
  assert.ok(!pub.includes('010-1234-5678') && !pub.includes('@example.com'), '공개 모드: 연락처·이메일 없음');
  assert.ok(pub.includes('[시험8T] 가상 석산 사업장'), '사업장별 현황');
  r = await call('GET', '/api/cc8/monitor?public=1', null, siteB); assert.equal(r.status, 200);
  assert.ok(!JSON.stringify(r.body).includes('가상 레미콘'), '사업장 계정 모니터: 자기 사업장만');
  // 권한 변경 반영: B 사업장 계정에 A 추가 → 즉시 A가 보임
  const ub = (await call('GET', '/api/users', null, admin)).body.users.find((u) => u.email === 'p8tsiteb@example.com');
  assert.equal((await call('PATCH', `/api/users/${ub.id}`, { siteIds: [A, B] }, admin)).status, 200);
  r = await call('GET', '/api/cc8/monitor?public=1', null, siteB); assert.ok(JSON.stringify(r.body).includes('가상 레미콘'), '권한 변경 후 바로 반영(캐시 재사용 안 함)');
  assert.equal((await call('PATCH', `/api/users/${ub.id}`, { siteIds: [B] }, admin)).status, 200);
  r = await call('GET', '/api/cc8/monitor?public=1', null, siteB); assert.ok(!JSON.stringify(r.body).includes('가상 레미콘'), '권한 축소도 바로 반영');
  assert.equal((await call('GET', '/api/cc8/monitor', null, null)).status, 401);

  // ── 09 기기 간 설정 유지: 서버 저장 → 다른 로그인(새 토큰)에서 같은 값 ──
  assert.equal((await call('PUT', '/api/cc8/my/prefs', { preset: 'exec', period: '30d', theme: 'dark', font: 'lg' }, user)).status, 200);
  const user2 = await signIn('p8tuser@example.com', 'p8tpass123');
  r = await call('GET', '/api/cc8/my/prefs', null, user2); assert.equal(r.status, 200);
  const pf = r.body.prefs || r.body; assert.equal(pf.preset, 'exec'); assert.equal(pf.period, '30d'); assert.equal(pf.theme, 'dark');
  assert.equal((await call('GET', '/api/cc8/my/prefs', null, viewer)).body.prefs?.preset ?? '', '', '다른 사용자 설정과 섞이지 않음');

  // ── 74 신규 자료 백업 포함 ──
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const bk = await (await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(r.body.path)}?alt=media`, { headers: { Authorization: `Firebase ${admin}` } })).json();
  const ex = bk.extra.inspect;
  for (const k of ['cc8_goals', 'cc8_edu', 'cc8_plan', 'cc8_prefs']) assert.ok(Array.isArray(ex[k]) && ex[k].length >= 1, `백업에 ${k}`);
  // 백업 뒤 목표 문서가 사라진 상황(에뮬레이터에서 직접 삭제) → 미리보기 → 복원: 없는 문서만 되살리고 나머지는 그대로
  const bpath = r.body.path;
  const gdel = await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/cc8_goals/${goal.id}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }); assert.equal(gdel.status, 200);
  assert.equal(await goalRow(), undefined, '목표가 사라짐');
  r = await call('POST', '/api/admin/restore', { path: bpath, preview: true }, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.inspect.cc8_goals, { restore: 1, kept: 0 }, JSON.stringify(r.body.inspect)); assert.equal(r.body.inspect.cc8_plan.restore, 0);
  r = await call('POST', '/api/admin/restore', { path: bpath, checksum: r.body.checksum }, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const back = await goalRow(); assert.ok(back, '목표 복원'); assert.equal(back.actual.value, 100, '복원 뒤에도 같은 실적 계산');
  assert.equal(calls.length, 1, 'AI 호출은 개선 비교 1회(시나리오 3)뿐 — 종합상황실 조회는 AI를 쓰지 않음');
});
