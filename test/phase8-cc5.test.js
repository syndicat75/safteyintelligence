// 8단계 5차: 8-N 인사이트(근거·중복 방지·확인상태·범위별 상태·새 근거 재표시) · 8-O 대화형 분석(허용 조회만·읽기 전용·범위 밖 사업장 제외·Excel)
// · 8-P 역할별 내 화면(프리셋·개인 설정 격리·검증·복원) · 8-Q 대형 모니터(공개 모드 서버 단계 정리·캐시)·권한.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). Gemini는 로컬 모의 서버만 쓴다. 자료는 모두 [시험85] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const PORT = 3392, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function makeJpeg(w, h, seed = 0) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const v = (x + y + seed) % 7 === 0 ? 110 : 150; data[o] = v; data[o + 1] = v; data[o + 2] = v + 5; data[o + 3] = 255; }
  return jpeg.encode({ data, width: w, height: h }, 85).data;
}

test('8단계 5차: 인사이트·대화형 분석·내 화면·대형 모니터·권한', { skip, timeout: 600000 }, async (t) => {
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      const out = { sceneFacts: ['[모의] 컨베이어 측면'], hazards: [{ name: '[모의] 컨베이어 회전체 노출', category: '끼임 위험요인', fact: '덮개 없음', priority: 'high', improvement: '방호덮개 설치', box_2d: [290, 400, 350, 600] }] };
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
  const idt = (ep, email, password) => fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${ep}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
  const signIn = async (email, password) => (await idt('signInWithPassword', email, password)).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${tok}` } }); return { status: r.status, type: r.headers.get('content-type') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
  const postFile = async (url, field, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append(field, new Blob([buf], { type: 'image/jpeg' }), 'f.jpg'); for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const today = kstToday();
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mk = async (type, data, tok = admin) => { const x = await call('POST', '/api/records', { type, force: true, data }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const A = (await mk('site', { name: '[시험85] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험85] 가상 석산 사업장', industry: '석산' })).id;
  for (const [email, role, siteIds] of [['p85user@example.com', 'user'], ['p85site@example.com', 'site', [A]], ['p85siteb@example.com', 'site', [B]], ['p85view@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험85] ${role}`, password: 'p8pass1234', role, siteIds }, admin)).status, 200);
  }
  const [user, siteU, siteB, viewer] = await Promise.all(['p85user', 'p85site', 'p85siteb', 'p85view'].map((n) => signIn(`${n}@example.com`, 'p8pass1234')));
  const member = (await idt('signUp', 'p85member@id.safety-intelligence.invalid', 'p8pass1234')).idToken;
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true, userDaily: 30 }, admin)).status, 200);

  // 현장점검: A 오래된 점검(후속조치 없음)·A 최근 점검(기한 지난 개선요청)·B 점검
  const mkIns = async (data, seed) => {
    const ins = (await call('POST', '/api/inspect', { scope: 'site', industry: '레미콘', area: '플랜트', equipment: '1호 컨베이어', ...data }, user)).body.inspection; assert.ok(ins?.id);
    const up = await postFile(`/api/inspect/${ins.id}/photos`, 'work', makeJpeg(640, 480, seed), user, { name: `사진${seed}` }); assert.equal(up.status, 200, JSON.stringify(up.body));
    await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, user);
    assert.equal((await call('POST', `/api/inspect/photos/${up.body.photo.id}/analyze`, { consent: true }, user)).status, 200);
    const ph = (await call('GET', `/api/inspect/${ins.id}`, null, user)).body.photos[0];
    return { ins, ph, hid: ph.hazards[0].hid };
  };
  const i1 = await mkIns({ title: '[시험85] A 오래된 점검', date: addDays(today, -100), site: A }, 1);
  const i2 = await mkIns({ title: '[시험85] A 최근 점검', date: addDays(today, -20), site: A }, 2);
  await mkIns({ title: '[시험85] B 점검', date: addDays(today, -5), site: B, industry: '석산', equipment: '크러셔' }, 3);
  const imp2 = (await call('POST', '/api/improve', { photoId: i2.ph.id, hid: i2.hid, dueAt: addDays(today, -3) }, user)).body.item; assert.ok(imp2?.id);
  assert.ok(i1.hid);

  // 기록: 법령(대응 필요·업무 없음, 다음 달 시행)·사내문서(검토일 지남)·지연 업무 3건·중복 업무·심사관리·사고사례(외부 2, 내부 1)·우수사례·홍보물·교육계획
  const L1 = await mk('law_change', { title: '[시험85] 예시 기준규칙 개정', applicability: '적용 대상', effectiveAt: addDays(today, 10), reviewStatus: '검토 중' });
  const nm = (() => { const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })();
  const L2 = await mk('law_change', { title: '[시험85] 다음 달 시행 예시 고시', effectiveAt: addDays(nm, 4), reviewStatus: '검토 완료' });
  await mk('regdoc', { title: '[시험85] 작업허가 절차서', status: '사용 중', nextReviewAt: addDays(today, -30) });
  for (let i = 1; i <= 3; i++) await mk('task', { title: `[시험85] 분기 점검 보고 ${i}`, workKind: '특별 안전점검', dueAt: addDays(today, -60 * i), status: '진행 중' });
  await mk('task', { title: '[시험85] 컨베이어 덮개 보수', site: A, status: '진행 중' }); await mk('task', { title: '[시험85] 컨베이어 덮개 보수!', site: A, status: '미착수' });
  await mk('cert', { title: '[시험85] A 재인정 심사', site: A, status: '준비 중', validUntil: addDays(today, 60) });
  for (let i = 0; i < 2; i++) await mk('incident', { title: `[시험85] 끼임 사례 ${i}(예시)`, draftState: '정식 등록(담당자 확인)', accidentType: '끼임', occurredAt: addDays(today, -10 - i), industries: ['레미콘'] });
  await mk('incident', { title: '[시험85] 당사 내부 사고(예시)', draftState: '정식 등록(담당자 확인)', accidentType: '넘어짐', occurredAt: addDays(today, -3), origin: '당사 내부 사고' });
  await mk('incident', { title: '[시험85] 검토 전 사고 초안', draftState: '자동 반영 초안(검토 전)', accidentType: '끼임', occurredAt: addDays(today, -2) });
  const GC = await mk('goodcase', { title: '[시험85] 우수사례 문의 good85@example.com 010-1234-5678', site: A, improvement: '덮개 설치', memo: '[시험85] 개인 메모' });
  assert.equal((await call('PATCH', `/api/records/${GC.id}`, { data: { status: '확정 우수사례' } }, admin)).status, 200, '양호사례 확정(새 등록은 검토 전으로 시작)');
  assert.equal((await call('POST', '/api/cc8/edu', { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)), eduType: '정기안전보건교육', targets: ['사무직 외 근로자'], topic: '[시험85] 추락 예방' }, user)).status, 200);

  // ═════ 8-N 인사이트 ═════
  assert.equal((await call('GET', '/api/cc8/insights', null)).status, 401);
  assert.ok([401, 403].includes((await call('GET', '/api/cc8/insights', null, member)).status), '일반회원 거부');
  let r = await call('GET', '/api/cc8/insights', null, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const T = new Set(r.body.items.map((x) => x.type));
  for (const k of ['lawOpen', 'staleDoc', 'delay', 'dup', 'follow', 'eduIncident']) assert.ok(T.has(k), `${k} ${[...T]}`);
  assert.equal(r.body.types.length, 12); assert.equal(r.body.choices.length, 7); assert.match(r.body.notice, /사고 발생확률|원인으로 단정하지/);
  assert.equal(new Set(r.body.items.map((x) => x.key)).size, r.body.items.length, '중복 추천 없음');
  const follow = r.body.items.find((x) => x.type === 'follow'); assert.ok(follow.evidence.some((e) => e.label.includes('[시험85] 가상 레미콘')));
  assert.ok(!r.body.items.some((x) => 'score' in x), '위험 점수 없음');
  // 사업장 계정: 다른 사업장 자료가 근거에도 없다
  r = await call('GET', '/api/cc8/insights', null, siteB); assert.equal(r.status, 200);
  assert.doesNotMatch(JSON.stringify(r.body.items), /가상 레미콘|컨베이어 덮개/);
  r = await call('GET', '/api/cc8/insights', null, siteU); assert.ok(r.body.items.some((x) => x.type === 'dup'), '자기 사업장 중복 업무');
  // 확인상태
  assert.equal((await call('PUT', '/api/cc8/insights/law%3AnoTask', { status: 'na' }, viewer)).status, 403);
  assert.equal((await call('PUT', '/api/cc8/insights/law%3AnoTask', { status: 'zzz' }, user)).status, 400);
  assert.equal((await call('PUT', '/api/cc8/insights/nope', { status: 'na' }, user)).status, 404);
  assert.equal((await call('PUT', '/api/cc8/insights/law%3AnoTask', { status: 'task' }, user)).status, 400, '업무 없이 업무 등록 불가');
  assert.equal((await call('PUT', '/api/cc8/insights/law%3AnoTask', { status: 'na', note: '[시험85] 담당자 판단' }, user)).status, 200);
  r = await call('GET', '/api/cc8/insights', null, user); assert.ok(!r.body.items.some((x) => x.key === 'law:noTask'), '해당 없음은 숨김'); assert.ok(r.body.hiddenCount >= 1);
  r = await call('GET', '/api/cc8/insights?hidden=1', null, user); assert.equal(r.body.items.find((x) => x.key === 'law:noTask').status, 'na');
  r = await call('GET', '/api/cc8/insights', null, siteU);
  const siteLaw = r.body.items.find((x) => x.key === 'law:noTask'); if (siteLaw) assert.equal(siteLaw.status, 'new', '사업장 범위 상태는 따로');
  await mk('law_change', { title: '[시험85] 새 대응 필요 법령', applicability: '일부 적용', effectiveAt: addDays(today, 40) });
  r = await call('GET', '/api/cc8/insights', null, user); const re = r.body.items.find((x) => x.key === 'law:noTask');
  assert.ok(re && re.status === 'new' && re.reopened && re.newEvidence.length === 1, '새 근거로 다시 표시');
  const tk = await mk('task', { title: '[시험85] 인사이트 업무', status: '미착수' }, user);
  const dupKey = r.body.items.find((x) => x.type === 'dup').key;
  assert.equal((await call('PUT', `/api/cc8/insights/${encodeURIComponent(dupKey)}`, { status: 'task', taskId: tk.id }, user)).status, 200);
  r = await call('GET', '/api/cc8/insights', null, user); assert.equal(r.body.items.find((x) => x.key === dupKey).task.id, tk.id);
  assert.equal(r.body.items.find((x) => x.key === dupKey).history.length, 1);

  // ═════ 8-O 대화형 분석 ═════
  r = await call('GET', '/api/cc8/ask/catalog', null, user); assert.equal(r.body.queries.length, 12);
  assert.equal((await call('POST', '/api/cc8/ask', { q: '미처리 법령' })).status, 401);
  assert.equal((await call('POST', '/api/cc8/ask', { q: '' }, user)).status, 400);
  const ask = async (q, tok = user) => { const x = await call('POST', '/api/cc8/ask', { q }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); assert.equal(x.body.readOnly, true); return x.body; };
  let a = await ask('아직 처리되지 않은 법령 개정사항을 정리해줘.');
  assert.equal(a.query.id, 'lawOpen'); assert.ok(a.table.rows.some((x) => x[0] === L1.code)); assert.ok(a.table.rowLinks.length === a.table.rows.length); assert.ok(a.basis.scope && a.basis.source);
  a = await ask('다음 달 시행되는 법령을 알려줘.'); assert.ok(a.table.rows.some((x) => x[0] === L2.code), '다음 달 시행 법령'); assert.match(a.basis.period, /\d{4}년 \d+월/);
  a = await ask('재인정 심사 준비가 필요한 사업장을 알려줘.'); assert.equal(a.table.rows.length, 1); assert.equal(a.table.rows[0][7], '있음');
  a = await ask('재인정 심사 준비가 필요한 사업장을 알려줘.', siteB); assert.ok(!a.table?.rows.length, '다른 사업장 심사 자료 제외');
  a = await ask('이번 달 개선조치가 지연되고 있는 사업장을 보여줘.'); assert.equal(a.table.rows[0][0], '[시험85] 가상 레미콘 사업장'); assert.ok(a.chart?.points.length >= 1);
  a = await ask('이번 달 개선조치가 지연되고 있는 사업장을 보여줘.', siteB); assert.doesNotMatch(JSON.stringify(a), /가상 레미콘/);
  a = await ask('[시험85] 가상 레미콘 사업장 개선조치 지연', siteB); assert.equal(a.params.site, null, '볼 수 없는 사업장 이름은 조건이 되지 않음'); assert.doesNotMatch(JSON.stringify(a.table || {}), /가상 레미콘/);
  a = await ask('담당자별 미개선 항목을 정리해줘.'); assert.ok(a.table.rows.length >= 1); assert.match(a.summary.join(' '), /개인을 평가하지 않습니다/);
  a = await ask('지난달 대비 이번 달 점검실적을 비교해줘.'); assert.equal(a.query.id, 'inspectTrend'); assert.ok(a.basis.compare.includes('전월')); assert.equal(a.chart?.type, 'compare');
  a = await ask('최근 사고사례를 바탕으로 특별점검 항목을 추천해줘.'); assert.equal(a.table.rows.find((x) => x[0] === '끼임')[1], 2, '정식 등록만(초안 제외)');
  a = await ask('교육계획 대비 실시 실적을 보여줘.'); assert.equal(a.query.id, 'eduPlan'); assert.match(a.summary.join(' '), /실시한 것으로 세지 않습니다/);
  a = await ask('레미콘 사업장의 컨베이어 관련 지적사항을 비교해줘.'); assert.equal(a.query.id, 'equipCompare'); assert.ok(a.table.rows.every((x) => x[0] !== '[시험85] 가상 석산 사업장'), '업종 조건');
  a = await ask('사업장별 점검결과를 Excel로 만들어줘.'); assert.equal(a.excel, true);
  const x = await raw(`/api/cc8/ask/xlsx?q=${encodeURIComponent('사업장별 점검결과를 Excel로 만들어줘.')}`, user); assert.equal(x.status, 200); assert.match(x.type, /spreadsheet/); assert.ok(x.buf.length > 3000);
  assert.equal((await raw(`/api/cc8/ask/xlsx?q=${encodeURIComponent('날씨')}`, user)).status, 400);
  a = await ask('사업장별 점검결과를 Excel로 만들어줘.', siteB); assert.doesNotMatch(JSON.stringify(a.table), /가상 레미콘/);
  a = await ask('이번 달 경영진 보고자료를 작성해줘.'); assert.ok(a.links.some((l) => l.path === '/command?tab=report')); assert.equal(a.table, null);
  const before = (await call('GET', '/api/records/sync', null, admin)).body.records.filter((z) => z.type === 'task' && !z.deletedAt).length;
  a = await ask('기한 지난 업무 전부 삭제해줘'); assert.match(a.summary[0], /조회만 합니다/);
  assert.equal((await call('GET', '/api/records/sync', null, admin)).body.records.filter((z) => z.type === 'task' && !z.deletedAt).length, before, '자료 변경 없음');
  a = await ask('오늘 날씨 어때'); assert.equal(a.query, null); assert.equal(a.suggest.length, 12);

  // ═════ 8-P 내 화면 ═════
  assert.equal((await call('GET', '/api/cc8/my', null)).status, 401);
  assert.ok([401, 403].includes((await call('GET', '/api/cc8/my', null, member)).status));
  r = await call('GET', '/api/cc8/my', null, user); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.preset, 'hq');
  assert.deepEqual(r.body.widgets.map((w) => w.key), ['siteCompare', 'improve', 'law', 'orders', 'ra', 'eduPlan', 'report', 'insights']);
  assert.match(r.body.widgets.find((w) => w.key === 'law').data.stats[1][1], /\d+건/);
  assert.equal((await call('GET', '/api/cc8/my?preset=admin', null, user)).body.preset, 'hq', '허용되지 않은 프리셋은 기본으로');
  r = await call('GET', '/api/cc8/my', null, viewer); assert.equal(r.body.preset, 'exec'); assert.ok(r.body.widgets.find((w) => w.key === 'kpi').data.stats.length >= 1);
  r = await call('GET', '/api/cc8/my', null, siteB); assert.equal(r.body.preset, 'site'); assert.doesNotMatch(JSON.stringify(r.body), /가상 레미콘/);
  r = await call('GET', '/api/cc8/my', null, admin); assert.equal(r.body.preset, 'admin'); assert.ok(r.body.widgets.find((w) => w.key === 'system').data.stats);
  assert.ok(r.body.widgets.find((w) => w.key === 'members').data.stats[0][1].endsWith('명'));
  r = await call('GET', '/api/cc8/my?preset=exec', null, admin); assert.equal(r.body.preset, 'exec');
  // 설정 저장·격리·복원
  assert.equal((await call('PUT', '/api/cc8/my/prefs', { preset: 'admin' }, user)).status, 400);
  assert.equal((await call('PUT', '/api/cc8/my/prefs', { sites: [A] }, siteB)).status, 400, '볼 수 없는 사업장');
  r = await call('PUT', '/api/cc8/my/prefs', { preset: 'hq', widgets: { hq: { order: ['law', 'improve'], hidden: ['ra'], size: { law: 'l' } } }, favorites: ['/command?tab=alerts', 'javascript:x'], period: '30d', interests: ['추락'], font: 'lg', theme: 'dark', sites: [A] }, user);
  assert.equal(r.status, 200); assert.deepEqual(r.body.prefs.favorites, ['/command?tab=alerts']);
  r = await call('GET', '/api/cc8/my', null, user); assert.deepEqual(r.body.widgets.slice(0, 2).map((w) => w.key), ['law', 'improve']); assert.equal(r.body.widgets.find((w) => w.key === 'ra').hidden, true);
  assert.equal(r.body.widgets.find((w) => w.key === 'ra').data, null, '숨긴 위젯은 계산하지 않음'); assert.equal(r.body.period, '30d'); assert.deepEqual(r.body.sites, [A]);
  assert.equal((await call('GET', '/api/cc8/my/prefs', null, viewer)).body.prefs, null, '다른 사용자 설정에 영향 없음');
  assert.equal((await call('GET', '/api/cc8/my', null, viewer)).body.period, '7d');
  r = await call('GET', '/api/cc8/my/prefs', null, user); assert.equal(r.body.prefs.theme, 'dark'); assert.equal(r.body.prefs.font, 'lg');
  assert.equal((await call('DELETE', '/api/cc8/my/prefs', null, user)).status, 200);
  assert.equal((await call('GET', '/api/cc8/my/prefs', null, user)).body.prefs, null, '기본설정 복원');
  assert.equal((await call('PUT', '/api/cc8/my/prefs', { period: 'today' }, viewer)).status, 200, '조회 전용도 자기 화면 설정은 저장');

  // ═════ 8-Q 대형 모니터 ═════
  assert.equal((await call('GET', '/api/cc8/monitor', null)).status, 401);
  assert.ok([401, 403].includes((await call('GET', '/api/cc8/monitor', null, member)).status));
  r = await call('GET', '/api/cc8/monitor', null, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.public, true, '기본은 공개 표시 모드'); assert.equal(r.body.modes.length, 6); assert.equal(r.body.refreshMin, 60);
  const pubS = JSON.stringify(r.body);
  assert.doesNotMatch(pubS, /good85@example\.com|010-1234-5678|개인 메모|당사 내부 사고\(예시\)|검토 전 사고 초안/);
  assert.doesNotMatch(pubS, /"(owner|assignee|assigneeName|memo|note|photos|thumb|createdBy|link)":/);
  assert.deepEqual(r.body.urgent.items, []); assert.ok(r.body.sites.every((s) => s.top === undefined));
  assert.ok(r.body.best.length === 1 && /이메일 가림/.test(r.body.best[0].title));
  assert.ok(r.body.incidents.length === 2, '정식 등록 외부 사례만');
  assert.equal((await call('GET', '/api/cc8/monitor', null, user)).body.cache, true, '같은 자료는 서버 캐시 재사용');
  r = await call('GET', '/api/cc8/monitor?public=0', null, user); assert.equal(r.body.public, false);
  assert.ok(r.body.incidents.some((x) => x.title.includes('당사 내부 사고')), '내부 모드는 내부 사고 포함'); assert.ok(r.body.best[0].link);
  r = await call('GET', '/api/cc8/monitor', null, siteB); assert.equal(r.status, 200); assert.doesNotMatch(JSON.stringify(r.body.sites), /가상 레미콘/); assert.equal(r.body.best.length, 0);
  // 백업에 새 컬렉션 포함
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const bk = await (await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(r.body.path)}?alt=media`, { headers: { Authorization: `Firebase ${admin}` } })).json();
  assert.ok(bk.extra?.inspect?.cc8_insights?.length >= 2 && bk.extra.inspect.cc8_prefs?.length === 1, '인사이트 상태·개인 설정 백업');
});
