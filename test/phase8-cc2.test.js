// 8단계 2차: 종합상황실 탭 API — 8-C 일일 브리핑(분량·상태·순서 고정)·8-D 사업장 카드/묶음/상세·8-B 외부 동향·현장점검·8-E KPI·목표관리(평가·이력·권한)·백업.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험8] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3386, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

test('8단계 2차: 브리핑 상태·사업장 현황·외부 동향·목표관리·권한', { skip, timeout: 600000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', GEMINI_MODEL: '', OPENAI_API_KEY: '' };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
  t.after(async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const idt = (ep, email, password) => fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${ep}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
  const signIn = async (email, password) => (await idt('signInWithPassword', email, password)).idToken;
  const call = async (method, url, body, tok) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const today = kstToday();
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mk = async (type, data, tok = admin) => { const x = await call('POST', '/api/records', { type, force: true, data }, tok); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body.record; };
  const A = (await mk('site', { name: '[시험8] 가상 레미콘 사업장', industry: '레미콘', address: '경기도 가상시 1' })).id;
  const B = (await mk('site', { name: '[시험8] 가상 석산 사업장', industry: '석산', address: '강원도 가상군 2' })).id;
  const C = (await mk('site', { name: '[시험8] 가상 아스콘 사업장', industry: '아스콘' })).id;
  for (const [email, role, siteIds] of [['p82user@example.com', 'user'], ['p82site@example.com', 'site', [A]], ['p82view@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험8] ${role}`, password: 'p8pass1234', role, siteIds }, admin)).status, 200);
  }
  const [user, siteU, viewer] = await Promise.all(['p82user', 'p82site', 'p82view'].map((n) => signIn(`${n}@example.com`, 'p8pass1234')));

  // 자료: 법령(긴급·20일 후 시행)·정보(중요)·재해사례(레미콘)·업무(A: 완료 1·기한 초과 1, B: 진행 1)·위험성평가(A)
  const law = await mk('law_change', { title: '[시험8] 긴급 법령 변경', priority: '긴급', effectiveDates: [addDays(today, 20)], effectiveAt: addDays(today, 20) });
  const info = await mk('info', { title: '[시험8] 긴급 정보', priority: '긴급' }); // 중요(2점)만으로는 브리핑 기준(3점) 미달
  await mk('incident', { title: '[시험8] 가상 레미콘 끼임 사례', industries: ['레미콘'], occurredAt: addDays(today, -3), accidentType: '끼임' });
  const done = await mk('task', { title: '[시험8] A 완료 업무', status: '완료', site: A, dueAt: addDays(today, -1), doneAt: addDays(today, -2) });
  const late = await mk('task', { title: '[시험8] A 기한 초과 업무', status: '미착수', site: A, dueAt: addDays(today, -1) });
  const tB = await mk('task', { title: '[시험8] B 진행 업무', status: '진행 중', site: B, dueAt: addDays(today, 5) });
  await mk('ra', { title: '[시험8] A 위험성평가', site: A, evalDate: addDays(today, -1) });
  assert.ok(done && late && tB);

  // ── 8-C 일일 브리핑 ──
  let r = await call('GET', '/api/cc8/brief?len=full', null, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const ids1 = r.body.items.map((x) => x.id);
  assert.ok(ids1.includes(law.id) && ids1.includes(info.id), '긴급 법령·중요 정보');
  const lawItem = r.body.items.find((x) => x.id === law.id);
  assert.ok(lawItem.reasons.some((x) => /긴급/.test(x)) && lawItem.reasons.some((x) => /30일 이내 시행/.test(x)), `선정 이유 ${JSON.stringify(lawItem)}`);
  assert.ok(lawItem.action || lawItem.ruleAction, '확인 행동');
  r = await call('GET', '/api/cc8/brief?len=1', null, admin); assert.ok(r.body.items.length <= 3); assert.equal(r.body.items[0].summary, undefined, '1분 요약은 간단히');
  // 같은 날에는 새 자료가 생겨도 기존 순서 유지, 새 자료는 끝(오늘 추가)
  const info2 = await mk('info', { title: '[시험8] 오늘 추가 긴급 정보', priority: '긴급' });
  r = await call('GET', '/api/cc8/brief?len=full', null, admin);
  assert.deepEqual(r.body.items.map((x) => x.id).slice(0, ids1.length), ids1, '순서 고정');
  assert.equal(r.body.items.at(-1).id, info2.id); assert.equal(r.body.items.at(-1).addedToday, true);
  // 상태: 확인완료 → 숨김, 처리 항목 보기로 다시 보임, 상태는 사용자별
  assert.equal((await call('PUT', `/api/cc8/brief/${info.id}`, { state: '확인완료' }, admin)).status, 200);
  r = await call('GET', '/api/cc8/brief?len=full', null, admin);
  assert.ok(!r.body.items.some((x) => x.id === info.id)); assert.equal(r.body.hiddenDone, 1);
  r = await call('GET', '/api/cc8/brief?len=full&done=1', null, admin); assert.equal(r.body.items.find((x) => x.id === info.id).state, '확인완료');
  r = await call('GET', '/api/cc8/brief?len=full', null, user); assert.ok(r.body.items.some((x) => x.id === info.id), '다른 사용자 상태와 무관');
  assert.equal((await call('PUT', `/api/cc8/brief/${law.id}`, { state: '보류' }, admin)).status, 200);
  r = await call('GET', '/api/cc8/brief?len=full', null, admin); assert.equal(r.body.items.find((x) => x.id === law.id).state, '보류');
  assert.equal((await call('PUT', `/api/cc8/brief/${law.id}`, { state: '' }, admin)).status, 200, '상태 지우기');
  assert.equal((await call('PUT', `/api/cc8/brief/${law.id}`, { state: '임의값' }, admin)).status, 400);
  assert.equal((await call('PUT', `/api/cc8/brief/${law.id}`, { state: '업무등록', taskId: 999999 }, admin)).status, 400, '없는 업무 연결 불가');
  assert.equal((await call('PUT', `/api/cc8/brief/${law.id}`, { state: '업무등록', taskId: done.id }, admin)).status, 200);
  r = await call('GET', '/api/cc8/brief?len=full', null, admin); assert.equal(r.body.items.find((x) => x.id === law.id).taskId, done.id);
  assert.equal((await call('PUT', `/api/cc8/brief/${done.id}`, { state: '읽음' }, admin)).status, 404, '브리핑 대상이 아닌 자료');
  assert.equal((await call('PUT', `/api/cc8/brief/${law.id}`, { state: '읽음' }, siteU)).status, 200, '사업장 계정도 공개 정보 상태 표시');
  assert.equal((await call('PUT', `/api/cc8/brief/${law.id}`, { state: '읽음' })).status, 401);

  // ── 8-D 사업장 현황·묶음·상세 ──
  r = await call('GET', '/api/cc8/sites?inspect=1&period=30d', null, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.sites.map((s) => s.name), ['[시험8] 가상 레미콘 사업장', '[시험8] 가상 석산 사업장', '[시험8] 가상 아스콘 사업장'].sort((a, b) => a.localeCompare(b, 'ko')));
  const sa = r.body.sites.find((s) => s.id === A); assert.equal(sa.region, '경기도'); assert.equal(sa.overdue, 1); assert.equal(sa.open, 1);
  assert.equal(r.body.sites.find((s) => s.id === C).status, '등록된 업무 없음(안전 여부와 무관)'); assert.equal(r.body.sites.find((s) => s.id === C).region, '소재지 미등록');
  assert.equal(r.body.inspect.any, false, '현장점검 자료 없음');
  assert.deepEqual(r.body.groups.industry.map((g) => g.key), ['레미콘', '석산', '아스콘']);
  assert.equal(r.body.groups.region.find((g) => g.key === '소재지 미등록').noTask, 1);
  r = await call('GET', `/api/cc8/site/${A}`, null, admin); assert.equal(r.status, 200);
  assert.equal(r.body.counts.find((c) => c.type === 'ra').n, 1); assert.equal(r.body.counts.find((c) => c.type === 'task').n, 2); assert.equal(r.body.inspect.any, false);
  // 사업장 계정: A만
  r = await call('GET', '/api/cc8/sites?inspect=1', null, siteU); assert.deepEqual(r.body.sites.map((s) => s.id), [A]);
  assert.equal((await call('GET', `/api/cc8/site/${B}`, null, siteU)).status, 404);
  assert.equal((await call('GET', `/api/cc8/site/${A}`, null, siteU)).status, 200);
  assert.equal((await call('GET', '/api/cc8/site/999999', null, admin)).status, 404);
  assert.ok(!JSON.stringify((await call('GET', `/api/cc8/inspect?sites=${A}`, null, siteU)).body).includes('석산'));
  assert.equal((await call('GET', `/api/cc8/inspect?sites=${B}`, null, siteU)).status, 404);

  // ── 8-B 외부 동향·현장점검 ──
  r = await call('GET', '/api/cc8/trends?period=30d', null, admin); assert.equal(r.status, 200);
  assert.ok(r.body.law.in30 >= 1 && r.body.law.upcoming.some((x) => x.id === law.id)); assert.match(r.body.notice, /공식 산업재해 통계/);
  assert.deepEqual(r.body.industries.map((x) => x.industry), ['레미콘', '석산', '아스콘']); assert.equal(r.body.industries[0].incidents, 1);
  r = await call('GET', '/api/cc8/inspect?period=30d', null, admin); assert.equal(r.status, 200); assert.equal(r.body.any, false);

  // ── 8-E KPI·목표관리 ──
  r = await call('GET', '/api/cc8/goal-meta', null, admin); assert.equal(r.status, 200); assert.ok(r.body.metrics.length >= 10 && r.body.metrics.every((m) => m.formula && m.num && m.den && m.source));
  // 목표 연도는 목표 지표가 세는 시험 자료 날짜(업무 완료기한·위험성평가일 = 1일 전)가 속한 해 — 1월 1~2일 실행 때 자료가 지난해라 올해 누적 범위 밖이 되는 날짜 의존 결함 수정(2027-01-01),
  // 처음 고칠 때 2일 전으로 잡아 1월 2일에 다시 실패한 것을 1일 전으로 바로잡음(2027-01-02)
  const goalY = Number(addDays(today, -1).slice(0, 4));
  const g = async (body, tok = user) => call('POST', '/api/cc8/goals', { year: goalY, cycle: 'ytd', ...body }, tok);
  const g1 = await g({ metric: 'taskDoneRate', target: 80, weight: 50, owner: '안전팀' }); assert.equal(g1.status, 200, JSON.stringify(g1.body));
  const g2 = (await g({ metric: 'overdueTasks', target: 0, weight: 50 })).body.goal;
  const g3 = (await g({ metric: 'inspections', target: 12, weight: 0 })).body.goal;
  const g4 = (await g({ metric: 'nearmissCount', direction: 'observe' })).body.goal;
  const g5 = (await g({ metric: 'siteRate', target: 90, weight: 0 })).body.goal;
  const g6 = (await g({ metric: 'raDone', target: 1, site: A, weight: 0 })).body.goal;
  for (const [b, why] of [[{ metric: 'taskDoneRate', target: 120 }, '비율 100 초과'], [{ metric: 'taskDoneRate', direction: 'range', target: 50, targetMax: 40 }, '범위 거꾸로'], [{ metric: 'x', target: 1 }, '없는 지표'], [{ metric: 'raDone', target: 1, site: 999999 }, '없는 사업장'], [{ metric: 'raDone', target: -1 }, '음수'], [{ metric: 'raDone', target: 1, weight: 101 }, '가중치']]) {
    assert.equal((await g(b)).status, 400, why);
  }
  assert.equal((await g({ metric: 'raDone', target: 1 }, viewer)).status, 403, '조회 전용 등록 불가');
  assert.equal((await g({ metric: 'raDone', target: 1, site: A }, siteU)).status, 403, '사업장 계정 등록 불가');
  r = await call('GET', `/api/cc8/goals?year=${goalY}`, null, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const row = (id) => r.body.goals.find((x) => x.goal.id === id);
  const r1 = row(g1.body.goal.id);
  assert.equal(r1.actual.value, 50); assert.equal(r1.actual.text, '50% (1/2)'); assert.equal(r1.eval.status, '미달'); assert.equal(r1.goal.owner, '안전팀');
  assert.equal(row(g2.id).actual.value, 1); assert.equal(row(g2.id).eval.status, '미달');
  assert.equal(row(g3.id).actual.value, null); assert.match(row(g3.id).actual.text, /자료 없음/); assert.equal(row(g3.id).eval.status, '평가 불가', '현장점검 미등록을 0건 실적으로 보지 않음');
  assert.equal(row(g4.id).eval.status, '관찰 지표');
  assert.equal(row(g5.id).actual.value, null); assert.match(row(g5.id).actual.text, /대상 없음/); assert.equal(row(g5.id).eval.status, '평가 불가', '분모 0은 0%·100%로 만들지 않음');
  assert.equal(row(g6.id).actual.value, 1); assert.equal(row(g6.id).eval.status, '달성'); assert.equal(row(g6.id).siteName, '[시험8] 가상 레미콘 사업장');
  assert.equal(r.body.overall.value, 0); assert.equal(r.body.overall.text, '0% (달성 가중치 0/100)');
  // 분기·월 평가 기간 바꿔 보기
  const gm = addDays(today, -1).slice(5, 7);
  const q = await call('GET', `/api/cc8/goals?year=${goalY}&period=m${gm}`, null, admin); assert.equal(q.status, 200); assert.ok(q.body.goals.length > 0 && q.body.goals.every((x) => x.range.period === `m${gm}`));
  // 수정 → 변경 이력(이전 값·이유) 보존, 달라진 것 없으면 이력 추가 안 함
  let u = await call('PUT', `/api/cc8/goals/${g1.body.goal.id}`, { target: 40, reason: '[시험8] 1차 목표 조정' }, user); assert.equal(u.status, 200, JSON.stringify(u.body));
  assert.equal(u.body.goal.revisions.length, 1); assert.deepEqual(u.body.goal.revisions[0].changes.target, [80, 40]); assert.equal(u.body.goal.revisions[0].reason, '[시험8] 1차 목표 조정');
  u = await call('PUT', `/api/cc8/goals/${g1.body.goal.id}`, { target: 40 }, user); assert.equal(u.body.changed, false);
  assert.equal((await call('PUT', `/api/cc8/goals/${g1.body.goal.id}`, { target: 30 }, viewer)).status, 403);
  r = await call('GET', `/api/cc8/goals?year=${goalY}`, null, admin);
  assert.equal(r.body.goals.find((x) => x.goal.id === g1.body.goal.id).eval.status, '달성'); assert.equal(r.body.overall.text, '50% (달성 가중치 50/100)');
  // 사업장 계정은 자기 사업장 목표만, 조회 전용은 전체(수정 불가)
  r = await call('GET', `/api/cc8/goals?year=${goalY}`, null, siteU); assert.equal(r.status, 200); assert.deepEqual(r.body.goals.map((x) => x.goal.id), [g6.id]); assert.equal(r.body.canEdit, false);
  r = await call('GET', `/api/cc8/goals?year=${goalY}`, null, viewer); assert.equal(r.body.goals.length, 6); assert.equal(r.body.canEdit, false);
  // 삭제(표시만) → 목록에서 빠짐, 두 번 삭제 404
  assert.equal((await call('DELETE', `/api/cc8/goals/${g3.id}`, { reason: '[시험8] 중복' }, user)).status, 200);
  assert.equal((await call('DELETE', `/api/cc8/goals/${g3.id}`, {}, user)).status, 404);
  r = await call('GET', `/api/cc8/goals?year=${goalY}`, null, admin); assert.equal(r.body.goals.length, 5);
  const fsDoc = await (await fetch(`http://${FS}/v1/projects/demo-safety/databases/(default)/documents/cc8_goals/${g3.id}`, { headers: { Authorization: 'Bearer owner' } })).json();
  assert.ok(fsDoc.fields?.deletedAt?.stringValue, '삭제 표시만(문서 보존)');
  // 백업에 목표 포함
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const bk = await (await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(r.body.path)}?alt=media`, { headers: { Authorization: `Firebase ${admin}` } })).json();
  assert.equal(bk.extra.inspect.cc8_goals.length, 6);
});
