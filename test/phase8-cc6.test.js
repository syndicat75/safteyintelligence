// 8단계 6차: 8-R 집계 점검(화면별 수치 일치·자료 누락 감지·자료 기준 시각·캐시 재사용) · 8-S 8단계 API 역할 전수(비로그인·일반회원·사업장·열람자·본사·관리자),
// 다른 사업장 자료가 응답·통계·다운로드·모니터에 섞이지 않음, 권한 변경 직후 캐시·조회 범위 갱신, 직접 저장소 접근 차단, 로그에 비밀값 없음.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험86] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const PORT = 3394, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

test('8단계 6차: 집계 점검·캐시·역할 전수·권한 변경 후 갱신', { skip, timeout: 600000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; proc.stdout.on('data', (c) => { log += c; }); proc.stderr.on('data', (c) => { log += c; });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const idt = (ep, email, password) => fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${ep}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
  const signIn = async (email, password) => (await idt('signInWithPassword', email, password)).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text(); let json = {}; try { json = JSON.parse(text); } catch { /* 파일 응답 */ }
    return { status: r.status, body: json, text };
  };
  const today = kstToday();
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mk = async (type, data, tok = admin) => { const x = await call('POST', '/api/records', { type, force: true, data }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const A = (await mk('site', { name: '[시험86] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험86] 비공개 석산 사업장', industry: '석산' })).id;
  let users = [];
  for (const [email, role, siteIds] of [['p86user@example.com', 'user'], ['p86site@example.com', 'site', [A]], ['p86view@example.com', 'viewer'], ['p86rolechg@example.com', 'user']]) {
    const x = await call('POST', '/api/users', { email, name: `[시험86] ${role}`, password: 'p86pass1234', role, siteIds }, admin); assert.equal(x.status, 200); users = x.body.users;
  }
  const uidOf = (email) => { const u = users.find((x) => x.email === email); return u?.uid || u?.id; };
  const [user, siteU, viewer, roleChg] = await Promise.all(['p86user', 'p86site', 'p86view', 'p86rolechg'].map((n) => signIn(`${n}@example.com`, 'p86pass1234')));
  const member = (await idt('signUp', 'p86member@id.safety-intelligence.invalid', 'p86pass1234')).idToken;

  // ── 자료: 공통 업무(사업장 배정 2건)·사업장 업무·사업장 미지정 업무·기한 없는 업무·중복 업무·미래 날짜·사업장 없는 위험성평가·법령 ──
  const P = await mk('task', { title: '[시험86] 공통 보호구 점검', dueAt: addDays(today, -5), status: '진행 중' });
  await mk('task', { title: '[시험86] 공통 보호구 점검(A)', parentTask: P.id, site: A, dueAt: addDays(today, -5), status: '완료' });
  await mk('task', { title: '[시험86] 공통 보호구 점검(B)', parentTask: P.id, site: B, dueAt: addDays(today, -5), status: '진행 중' });
  await mk('task', { title: '[시험86] A 컨베이어 보수', site: A, dueAt: addDays(today, -2), status: '진행 중' });
  await mk('task', { title: '[시험86] B 크러셔 비밀 보수', site: B, dueAt: addDays(today, -1), status: '진행 중' });
  await mk('task', { title: '[시험86] 사업장 미지정 기한 초과', dueAt: addDays(today, -3), status: '미착수' });
  await mk('task', { title: '[시험86] 기한 없는 업무', status: '미착수' });
  await mk('task', { title: '[시험86] 중복 안전교육 준비', site: A, dueAt: addDays(today, 5), status: '미착수' });
  await mk('task', { title: '[시험86] 중복 안전교육 준비!', site: A, dueAt: addDays(today, 5), status: '미착수' });
  await mk('nearmiss', { title: '[시험86] 미래 날짜 아차사고', site: A, occurredAt: addDays(today, 3) });
  await mk('ra', { title: '[시험86] 사업장 없는 위험성평가', evalDate: addDays(today, -10) });
  await mk('law_change', { title: '[시험86] 30일 내 시행 고시', effectiveAt: addDays(today, 7), reviewStatus: '검토 중' });

  // ═════ 8-R 집계 점검 ═════
  assert.equal((await call('GET', '/api/cc8/diag', null)).status, 401);
  for (const tok of [member, siteU, viewer]) assert.ok([401, 403].includes((await call('GET', '/api/cc8/diag', null, tok)).status), '관리자·본사만');
  let r = await call('GET', '/api/cc8/diag?period=30d', null, user); assert.equal(r.status, 200, r.text);
  const D = r.body; const row = (k) => D.rows.find((x) => x.key === k);
  assert.match(D.notice, /자동으로 고치지 않습니다/);
  for (const k of ['overdue', 'openTasks', 'siteRate', 'inspections', 'improveOpen', 'law30']) assert.ok(row(k), k);
  assert.deepEqual(D.rows.filter((x) => x.ok === false).map((x) => `${x.label}: ${x.values.map((v) => `${v.screen}=${v.value}`).join(', ')}`), [], '같은 조건 수치 불일치 없음');
  assert.equal(row('overdue').ok, true); assert.ok(row('overdue').compared >= 4, '대시보드·카드·사업장별·지표·모니터 비교');
  assert.equal(row('overdue').values.find((v) => v.screen === '메인 대시보드').value, 4, '기한 초과: 공통 하위 B·A 보수·B 보수·미지정 (부모 공통 업무는 빼고 사업장 업무만)');
  assert.equal(row('siteRate').ok, true); assert.match(row('siteRate').values[0].value, /\/2$/, '배정 업무 2건이 분모(사업장 업무는 이행 절차로 완료 판정)');
  assert.equal(row('inspections').ok, null, '현장점검 자료 없음 → 비교 불가(0건으로 표시하지 않음)');
  assert.ok(row('inspections').values.every((v) => v.value === null));
  assert.equal(row('law30').ok, true);
  const gap = (k) => D.gaps.find((g) => g.key === k);
  assert.equal(gap('taskNoDue').count, 1); assert.match(gap('taskNoDue').items[0].title, /기한 없는 업무/);
  assert.equal(gap('dupTask').count, 2); assert.equal(gap('futureDate').count, 1); assert.equal(gap('siteMissing').count, 1, `사업장 없는 위험성평가만(체크리스트 템플릿 제외) ${JSON.stringify(gap('siteMissing').items)}`);
  assert.ok(D.times.length >= 2 && D.times.every((x) => 'at' in x), '자료 기준 시각');
  assert.ok(D.basis.scope && D.basis.excluded);
  // 사업장 선택: 메인 대시보드(사업장 선택 없음)는 비교에서 빠지고 나머지는 일치
  r = await call('GET', `/api/cc8/diag?sites=${A}`, null, user); assert.equal(r.status, 200);
  assert.equal(r.body.rows.find((x) => x.key === 'overdue').values.find((v) => v.screen === '메인 대시보드').value, null);
  assert.deepEqual(r.body.rows.filter((x) => x.ok === false).map((x) => x.key), []);
  assert.equal(r.body.rows.find((x) => x.key === 'overdue').values.find((v) => v.screen === '종합상황실 카드').value, 1, 'A 사업장 업무만');
  assert.equal((await call('GET', '/api/cc8/diag?sites=99999', null, user)).status, 404);
  // 대시보드 화면과 직접 대조: 메인 대시보드 자료(/api/bootstrap 없이 종합현황 카드) — 종합상황실 카드와 같은 값
  const ov = (await call('GET', '/api/cc8/overview?period=30d', null, user)).body;
  assert.equal(ov.top.find((c) => c.key === 'overdue').value, 4); assert.equal(ov.top.find((c) => c.key === 'openTasks').value, row('openTasks').values[1].value);

  // ── 계산 캐시: 같은 조건 재요청은 재사용, 쓰기 후 즉시 새 값 ──
  const c0 = (await call('GET', '/api/cc8/diag', null, user)).body.cache;
  await call('GET', '/api/cc8/my', null, user); await call('GET', '/api/cc8/my', null, user);
  const c1 = (await call('GET', '/api/cc8/diag', null, user)).body.cache;
  assert.ok(c1.calc.hits > c0.calc.hits, `계산 캐시 재사용 ${JSON.stringify(c0.calc)} → ${JSON.stringify(c1.calc)}`);
  const before = (await call('POST', '/api/cc8/ask', { q: '이번 달 개선조치가 지연되고 있는 사업장을 보여줘.' }, user)).body;
  const again = (await call('POST', '/api/cc8/ask', { q: '이번 달 개선조치가 지연되고 있는 사업장을 보여줘.' }, user)).body;
  assert.deepEqual(again.table || again.empty, before.table || before.empty, '같은 질문 같은 결과');
  const insA = (await call('GET', '/api/cc8/insights', null, user)).body;
  await mk('task', { title: '[시험86] 캐시 확인 신규 지연 업무', site: A, dueAt: addDays(today, -40), status: '진행 중' });
  const insB = (await call('GET', '/api/cc8/insights', null, user)).body;
  assert.notDeepEqual(insB.items.map((x) => x.key + JSON.stringify(x.evidence?.length)), insA.items.map((x) => x.key + JSON.stringify(x.evidence?.length)), '자료 변경 후 인사이트 즉시 갱신(캐시 재사용 안 함)');
  assert.equal((await call('GET', '/api/cc8/diag', null, user)).body.rows.find((x) => x.key === 'overdue').values[1].value, 5, '새 지연 업무 즉시 반영');

  // ═════ 8-S 역할 전수: 8단계 조회 API ═════
  const GETS = ['/api/cc8/overview', '/api/cc8/sites', `/api/cc8/site/${A}`, '/api/cc8/trends', '/api/cc8/inspect', '/api/cc8/brief', '/api/cc8/goals', '/api/cc8/goal-meta',
    '/api/cc8/plan', '/api/cc8/plan/compare', '/api/cc8/orders', '/api/cc8/alerts', '/api/cc8/alert-rules', '/api/cc8/law', '/api/cc8/incidents', '/api/cc8/ra', '/api/cc8/edu', '/api/cc8/edu/candidates',
    '/api/cc8/insights', '/api/cc8/ask/catalog', '/api/cc8/my/prefs', '/api/cc8/my', '/api/cc8/monitor', '/api/cc8/monitor?public=0', '/api/cc8/diag'];
  const seen = {};
  for (const [name, tok] of [['anon', null], ['member', member], ['site', siteU], ['viewer', viewer], ['user', user], ['admin', admin]]) {
    seen[name] = {}; for (const u of GETS) { const x = await call('GET', u, null, tok); seen[name][u] = x; }
  }
  const bad = (name, pred) => GETS.filter((u) => !pred(u, seen[name][u])).map((u) => `${u} → ${seen[name][u].status}`);
  assert.deepEqual(bad('anon', (u, x) => x.status === 401), [], '비로그인 401');
  assert.deepEqual(bad('member', (u, x) => [401, 403].includes(x.status)), [], '일반회원 차단(회사정보 없음)');
  assert.deepEqual(bad('user', (u, x) => x.status === 200), [], '본사 담당자 전부 조회');
  assert.deepEqual(bad('admin', (u, x) => x.status === 200), [], '관리자 전부 조회');
  assert.deepEqual(bad('viewer', (u, x) => (u === '/api/cc8/diag' ? x.status === 403 : x.status === 200)), [], '열람자 조회(집계 점검 제외)');
  const SITE_DENY = new Set(['/api/cc8/diag', '/api/cc8/orders']); // 집계 점검·업무지시 관제는 본사 화면(사업장은 기존 업무 후속관리 화면)
  assert.deepEqual(bad('site', (u, x) => (SITE_DENY.has(u) ? [401, 403].includes(x.status) : x.status === 200)), [], '사업장 계정 조회(본사 화면 제외)');
  // 사업장 계정 응답(통계·차트·브리핑·모니터·내 화면·인사이트)에 다른 사업장 자료가 섞이지 않는다
  assert.deepEqual(GETS.filter((u) => /비공개 석산|B 크러셔 비밀|공통 보호구 점검\(B\)/.test(seen.site[u].text)), [], '사업장 계정 응답에 B 자료 없음');
  assert.ok(/가상 레미콘|A 컨베이어/.test(seen.site['/api/cc8/overview'].text), '자기 사업장 자료는 보임');
  for (const u of [`/api/cc8/site/${B}`, `/api/cc8/overview?sites=${B}`, `/api/cc8/monitor?sites=${B}`, `/api/cc8/inspect?sites=${B}`]) assert.ok([403, 404].includes((await call('GET', u, null, siteU)).status), `사업장 B 직접 지정 차단 ${u}`);
  // 질문·다운로드도 같은 범위
  r = await call('POST', '/api/cc8/ask', { q: '담당자별 미개선 항목을 정리해줘.' }, siteU); assert.equal(r.status, 200); assert.doesNotMatch(r.text, /비공개 석산|B 크러셔/);
  r = await call('POST', '/api/cc8/ask', { q: '아직 처리되지 않은 법령 개정사항을 정리해줘.' }, siteU); assert.equal(r.status, 200);
  const xl = await fetch(`${BASE}/api/cc8/ask/xlsx?q=${encodeURIComponent('아직 처리되지 않은 법령 개정사항을 정리해줘.')}`, { headers: { Authorization: `Bearer ${siteU}` } });
  assert.equal(xl.status, 200); const xb = Buffer.from(await xl.arrayBuffer()); assert.equal(xb.subarray(0, 2).toString(), 'PK'); assert.ok(!xb.includes(Buffer.from('비공개 석산')));
  // 공개 표시 모니터(기본): 개인·내부 정보 없음(사업장 계정·본사 모두)
  for (const name of ['site', 'user']) assert.doesNotMatch(seen[name]['/api/cc8/monitor'].text, /@example\.com|p86pass|당사 내부 사고\(예시/);
  // 쓰기: 비로그인·일반회원·열람자는 업무 자료를 바꾸지 못한다
  const WRITES = [['PUT', '/api/cc8/insights/law%3AnoTask', { status: 'na' }], ['POST', '/api/cc8/goals', { year: Number(today.slice(0, 4)), metric: 'overdueTasks', direction: 'down', target: 1 }],
    ['POST', '/api/cc8/plan', { year: Number(today.slice(0, 4)), title: '[시험86] 계획', cycle: 'monthly' }], ['POST', '/api/cc8/edu', { year: Number(today.slice(0, 4)), month: 1, eduType: '정기안전보건교육', topic: '[시험86]' }],
    ['POST', '/api/cc8/alerts/manual', { title: '[시험86] 수동 경보', level: '주의' }]];
  for (const [name, tok] of [['anon', null], ['member', member], ['viewer', viewer]]) for (const [m, u, b] of WRITES) {
    const x = await call(m, u, b, tok); assert.ok([401, 403].includes(x.status), `${name} ${m} ${u} → ${x.status}`);
  }
  // 직접 저장소 접근(서버 거치지 않음): 8단계 컬렉션은 본사·관리자도 직접 못 읽는다
  await call('PUT', '/api/cc8/my/prefs', { preset: 'hq', period: '30d' }, user);
  for (const [path, tok] of [['cc8_prefs/' + uidOf('p86user@example.com'), user], ['cc8_insights/x', user], ['cc8_goals/x', admin], ['cc8_plan/x', user], ['cc8_edu/x', user], ['cc8_alerts/x', user], [`users/${uidOf('p86user@example.com')}/cc8/brief`, user]]) {
    const x = await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/${path}`, { headers: { Authorization: `Bearer ${tok}` } });
    assert.equal(x.status, 403, `${path} 직접 읽기 ${x.status}`);
  }

  // ═════ 권한 변경 직후 조회 범위·캐시 갱신 ═════
  const siteUid = uidOf('p86site@example.com'); assert.ok(siteUid);
  const ovA = (await call('GET', '/api/cc8/overview', null, siteU)).text; assert.doesNotMatch(ovA, /비공개 석산/);
  assert.equal((await call('PATCH', `/api/users/${siteUid}`, { siteIds: [A, B] }, admin)).status, 200);
  let ovAB = (await call('GET', '/api/cc8/overview', null, siteU)).text; assert.match(ovAB, /비공개 석산/, '사업장 추가 직후 B가 보임(이전 캐시 재사용 안 함)');
  assert.match((await call('GET', '/api/cc8/my', null, siteU)).text, /B 크러셔|비공개 석산/);
  assert.equal((await call('PATCH', `/api/users/${siteUid}`, { siteIds: [A] }, admin)).status, 200);
  ovAB = (await call('GET', '/api/cc8/overview', null, siteU)).text; assert.doesNotMatch(ovAB, /비공개 석산/, '사업장 회수 직후 B가 사라짐');
  for (const u of ['/api/cc8/my', '/api/cc8/insights', '/api/cc8/monitor?public=0']) assert.doesNotMatch((await call('GET', u, null, siteU)).text, /비공개 석산|B 크러셔 비밀/, `회수 후 ${u}`);
  // 역할 변경(본사 → 열람자 → 사업장): 같은 로그인 토큰이라도 서버가 현재 권한으로 판단
  const rcUid = uidOf('p86rolechg@example.com');
  assert.equal((await call('GET', '/api/cc8/diag', null, roleChg)).status, 200);
  assert.equal((await call('PATCH', `/api/users/${rcUid}`, { role: 'viewer' }, admin)).status, 200);
  assert.equal((await call('GET', '/api/cc8/diag', null, roleChg)).status, 403, '열람자로 바뀐 직후 집계 점검 차단');
  assert.equal((await call('PUT', '/api/cc8/insights/law%3AnoTask', { status: 'na' }, roleChg)).status, 403);
  assert.equal((await call('PATCH', `/api/users/${rcUid}`, { role: 'site', siteIds: [A] }, admin)).status, 200);
  assert.doesNotMatch((await call('GET', '/api/cc8/overview', null, roleChg)).text, /비공개 석산/, '사업장 계정으로 바뀐 직후 B 자료 없음');
  assert.equal((await call('PATCH', `/api/users/${rcUid}`, { active: false }, admin)).status, 200);
  assert.ok([401, 403].includes((await call('GET', '/api/cc8/overview', null, roleChg)).status), '사용 중지 직후 차단');

  // ── 로그: 비밀번호·토큰이 남지 않는다 ──
  assert.doesNotMatch(log, /p86pass1234|admin1234/, '로그에 비밀번호 없음');
  assert.ok(!log.includes(user.slice(20, 80)) && !log.includes(siteU.slice(20, 80)), '로그에 로그인 토큰 없음');
});
