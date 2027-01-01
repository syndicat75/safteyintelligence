// 8단계 3차: 8-F 조기경보(유형·등급·병합·해제 후 새 근거 재알림·직접 등록·기준값) · 8-G 법령 관제 · 8-H 재해 분석 · 8-I 위험성평가 통합 · 8-J 교육계획(실시≠제작)·권한·백업.
// 에뮬레이터 demo-safety 전용(실행 시 자료를 지운다. 운영 금지). AI 호출 없음. 자료는 모두 [시험8] 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST, ST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const skip = !AUTH || !FS || !ST;
const PORT = 3388, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

test('8단계 3차: 조기경보·법령 관제·재해 분석·위험성평가·교육계획·권한', { skip, timeout: 600000 }, async (t) => {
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
  const A = (await mk('site', { name: '[시험8] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험8] 가상 석산 사업장', industry: '석산' })).id;
  for (const [email, role, siteIds] of [['p83user@example.com', 'user'], ['p83site@example.com', 'site', [A]], ['p83siteb@example.com', 'site', [B]], ['p83view@example.com', 'viewer']]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험8] ${role}`, password: 'p8pass1234', role, siteIds }, admin)).status, 200);
  }
  const [user, siteU, siteB, viewer] = await Promise.all(['p83user', 'p83site', 'p83siteb', 'p83view'].map((n) => signIn(`${n}@example.com`, 'p8pass1234')));

  // ── 자료 ──
  const L1 = await mk('law_change', { title: '[시험8] 임박 법령 변경', priority: '긴급', effectiveAt: addDays(today, 5), lawStatus: '공포(시행 예정)', reviewStatus: '검토 예정', responseNeeded: true, eduNeeded: true, raImpact: '[시험8] 평가표 항목 추가 검토', applicability: '적용 대상', url: 'https://www.law.go.kr/' });
  const L2 = await mk('law_change', { title: '[시험8] 입법예고 법령', effectiveAt: addDays(today, 60), lawStatus: '입법예고' });
  const I1 = await mk('incident', { title: '[시험8] 레미콘 끼임 사망 사례', industries: ['레미콘'], occurredAt: addDays(today, -3), accidentType: '끼임', damage: '사망 1명', raNeeded: true, prevention: '[시험8] 공식 예방대책 예시' });
  const I2 = await mk('incident', { title: '[시험8] 같은 사고 후속 보도', industries: ['레미콘'], occurredAt: addDays(today, -3), accidentType: '끼임', parentIncident: I1.id });
  const I3 = await mk('incident', { title: '[시험8] 당사 내부 떨어짐 사고', industries: ['석산'], occurredAt: addDays(today, -2), accidentType: '떨어짐', origin: '당사 내부 사고' });
  const I4 = await mk('incident', { title: '[시험8] 연결 안 된 같은 날 끼임 보도', industries: ['레미콘'], occurredAt: addDays(today, -3), accidentType: '끼임' });
  const R1 = await mk('ra', { title: '[시험8] A 정기 위험성평가', site: A, raKind: '정기 위험성평가', evalDate: addDays(today, -10), reviewFlag: true, raMethod: '3단계 판단법',
    sheetRows: [{ process: '[시험8] 믹서 청소', hazard: '[시험8] 회전체 끼임', measures: '[시험8] 잠금장치', grade3: '상', dueAt: addDays(today, 10) }, { process: '[시험8] 상하차', hazard: '[시험8] 넘어짐', grade3: '하' }] });
  await mk('cert', { title: '[시험8] A 위험성평가 인정', site: A, validUntil: addDays(today, 100), status: '인정 유지' });

  // ── 8-F 경보 기준값(관리자만·검증·이력) ──
  let r = await call('GET', '/api/cc8/alert-rules', null, user); assert.equal(r.status, 200); assert.equal(r.body.rules.followDays, 14); assert.equal(r.body.types.length, 14);
  assert.equal((await call('PUT', '/api/cc8/alert-rules', { rules: { ...r.body.rules, followDays: 0 } }, user)).status, 403);
  assert.equal((await call('PUT', '/api/cc8/alert-rules', { rules: { ...r.body.rules, lawUrgentDays: 40 } }, admin)).status, 400, '긴급 기준 ≥ 임박 기준');
  assert.equal((await call('PUT', '/api/cc8/alert-rules', { rules: { ...r.body.rules, longOpenDays: 'x' } }, admin)).status, 400);
  assert.equal((await call('PUT', '/api/cc8/alert-rules', { rules: { ...r.body.rules, followDays: 0 } }, admin)).status, 200);
  assert.equal((await call('PUT', '/api/settings', { cc8Alert: { rules: { followDays: 99 } } }, admin)).status, 200);
  r = await call('GET', '/api/cc8/alert-rules', null, admin); assert.equal(r.body.rules.followDays, 0, '일반 설정 저장으로는 바뀌지 않음'); assert.equal(r.body.history.length, 1);

  // ── 8-F 경보 목록 ──
  r = await call('GET', '/api/cc8/alerts', null, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const byKey = Object.fromEntries(r.body.alerts.map((a) => [a.key, a]));
  const need = [`law_${L1.id}`, 'inc_레미콘_끼임', `follow_${L1.id}`, `edu_${L1.id}`, `raLaw_${L1.id}`, `raInc_${I1.id}`, `raFlag_${R1.id}`, `stale_${A}`, `stale_${B}`];
  for (const k of need) assert.ok(byKey[k], `경보 ${k} 없음: ${Object.keys(byKey).join(',')}`);
  assert.equal(byKey[`law_${L1.id}`].level, '긴급 확인'); assert.equal(byKey[`stale_${A}`].level, '자료 부족', '점검자료 없음 = 자료 부족(안전 아님)');
  assert.ok(r.body.alerts.some((a) => a.type === 'season'), '계절 경보');
  const inc = byKey['inc_레미콘_끼임']; assert.equal(inc.evidence.length, 1, '후속 보도·사망 미기재 보도는 근거로 합치지 않음'); assert.match(inc.typeLabel, /수집 사례/);
  for (const a of r.body.alerts) { assert.ok(a.evidence.length && a.checks.length && a.action.label && a.typeBasis, `필수 표시 ${a.key}`); assert.ok(!('probability' in a) && !('score' in a), '확률·점수 없음'); }
  assert.ok(!byKey[`law_${L2.id}`], '60일 뒤 시행은 임박 아님');
  assert.equal(r.body.counts['긴급 확인'] >= 1, true); assert.match(r.body.notice, /확률을 계산하지 않/);
  r = await call('GET', '/api/cc8/alerts?level=자료 부족'.replace(' ', '%20'), null, admin); assert.ok(r.body.alerts.every((a) => a.level === '자료 부족'));
  // 사업장 계정: 자기 사업장 경보만(공통 경보는 보임), 다른 사업장 경보 없음
  r = await call('GET', '/api/cc8/alerts', null, siteU); assert.equal(r.status, 200);
  assert.ok(r.body.alerts.some((a) => a.key === `stale_${A}`) && !r.body.alerts.some((a) => a.site && Number(a.site) !== A), '다른 사업장 경보 제외');
  // 처리상태: 뷰어 403, 사업장 계정은 공통 경보 403·자기 사업장 200, 업무등록은 실제 업무만
  assert.equal((await call('PUT', `/api/cc8/alerts/stale_${A}`, { status: '확인 중' }, viewer)).status, 403);
  assert.equal((await call('PUT', `/api/cc8/alerts/law_${L1.id}`, { status: '확인 중' }, siteU)).status, 403);
  assert.equal((await call('PUT', `/api/cc8/alerts/stale_${B}`, { status: '확인 중' }, siteU)).status, 404, "다른 사업장 경보는 존재도 알리지 않음");
  assert.equal((await call('PUT', `/api/cc8/alerts/stale_${A}`, { status: '확인 중', owner: '[시험8] 공장장' }, siteU)).status, 200);
  assert.equal((await call('PUT', `/api/cc8/alerts/stale_${A}`, { status: '업무등록', taskId: 999999 }, admin)).status, 400);
  assert.equal((await call('PUT', `/api/cc8/alerts/nope_1`, { status: '확인 중' }, admin)).status, 404);
  assert.equal((await call('PUT', `/api/cc8/alerts/stale_${A}`, { status: '완료' }, admin)).status, 400);
  r = await call('GET', '/api/cc8/alerts', null, admin); const sa = r.body.alerts.find((a) => a.key === `stale_${A}`);
  assert.equal(sa.status, '확인 중'); assert.equal(sa.owner, '[시험8] 공장장'); assert.equal(sa.stateHistory.length, 1);
  // 해제 → 목록에서 빠짐 → 같은 원인 새 근거가 생기면 '재검토 필요(새 근거)'로 다시 올라옴
  assert.equal((await call('PUT', '/api/cc8/alerts/inc_레미콘_끼임'.replace('레미콘_끼임', encodeURIComponent('레미콘_끼임')), { status: '해제', note: '[시험8] 확인 완료' }, admin)).status, 200);
  r = await call('GET', '/api/cc8/alerts', null, admin); assert.ok(!r.body.alerts.some((a) => a.key === 'inc_레미콘_끼임'), '해제 후 숨김'); assert.ok(r.body.resolvedCount >= 1);
  r = await call('GET', '/api/cc8/alerts?resolved=1', null, admin); assert.equal(r.body.alerts.find((a) => a.key === 'inc_레미콘_끼임').status, '해제');
  const I5 = await mk('incident', { title: '[시험8] 레미콘 끼임 사망 추가 사례', industries: ['레미콘'], occurredAt: addDays(today, -1), accidentType: '끼임', damage: '사망' });
  r = await call('GET', '/api/cc8/alerts', null, admin); const re = r.body.alerts.find((a) => a.key === 'inc_레미콘_끼임');
  assert.ok(re, '새 근거로 재알림'); assert.equal(re.status, '재검토 필요(새 근거)'); assert.deepEqual(re.newEvidence, [`incident:${I5.id}`]); assert.equal(re.evidence.length, 2, '같은 원인 경보 병합');
  // 직접 등록(긴급): 뷰어 403, 사업장 계정은 자기 사업장만, 다른 사업장 계정에는 안 보임
  assert.equal((await call('POST', '/api/cc8/alerts/manual', { title: '[시험8] 직접 등록' }, viewer)).status, 403);
  assert.equal((await call('POST', '/api/cc8/alerts/manual', { title: '[시험8] B 등록 시도', site: B }, siteU)).status, 400);
  assert.equal((await call('POST', '/api/cc8/alerts/manual', { title: '' }, admin)).status, 400);
  const man = await call('POST', '/api/cc8/alerts/manual', { title: '[시험8] 컨베이어 덮개 탈락', site: A, equipment: '[시험8] 1번 컨베이어', detail: '[시험8] 즉시 확인 필요' }, siteU); assert.equal(man.status, 200);
  r = await call('GET', '/api/cc8/alerts', null, admin); const mm = r.body.alerts.find((a) => a.key === man.body.key);
  assert.ok(mm && mm.level === '긴급 확인' && mm.manual, 'AI 대기 없이 긴급 경보'); assert.equal(r.body.alerts[0].level, '긴급 확인');
  r = await call('GET', '/api/cc8/alerts', null, siteB); assert.ok(!r.body.alerts.some((a) => a.key === man.body.key), '다른 사업장 계정 비노출');
  assert.equal((await call('PUT', `/api/cc8/alerts/${man.body.key}`, { status: '보류' }, siteU)).status, 200);
  // 경보 유형 끄기
  r = await call('GET', '/api/cc8/alert-rules', null, admin);
  assert.equal((await call('PUT', '/api/cc8/alert-rules', { rules: { ...r.body.rules, disabled: ['season'] } }, admin)).status, 200);
  r = await call('GET', '/api/cc8/alerts', null, admin); assert.ok(!r.body.alerts.some((a) => a.type === 'season'), '끈 유형 제외');

  // ── 8-G 법령 관제 ──
  r = await call('GET', '/api/cc8/law', null, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.lists.upcoming30.some((x) => x.id === L1.id) && r.body.lists.upcoming90.some((x) => x.id === L2.id));
  assert.equal(r.body.stages['입법예고'], 1); assert.equal(r.body.stages['시행 예정'], 1);
  assert.ok(r.body.lists.noTask.some((x) => x.id === L1.id), '적용 대상·업무 없음');
  const l1row = r.body.lists.upcoming30.find((x) => x.id === L1.id);
  assert.equal(l1row.dl.legal.date, addDays(today, 5)); assert.equal(l1row.dl.manager, null); assert.equal(l1row.dl.ai, null, 'AI 권장기한 섞지 않음');
  assert.match(r.body.notice, /확정하지 않/);
  const task = await mk('task', { title: '[시험8] 임박 법령 대응', status: '미착수', cause: L1.code, dueAt: addDays(today, 3) });
  r = await call('GET', '/api/cc8/law', null, admin); assert.ok(!r.body.lists.noTask.some((x) => x.id === L1.id), '업무 등록 후 제외');
  r = await call('GET', `/api/cc8/law/${L1.id}`, null, admin); assert.equal(r.status, 200);
  assert.ok(r.body.links.tasks.some((x) => x.id === task.id)); assert.equal(r.body.deadlines.manager.date, addDays(today, 3)); assert.equal(r.body.links.url, 'https://www.law.go.kr/');
  assert.equal((await call('GET', `/api/cc8/law/${I1.id}`, null, admin)).status, 404);
  r = await call('GET', '/api/cc8/alerts', null, admin); assert.ok(!r.body.alerts.some((a) => a.key === `follow_${L1.id}`), '업무 연결 후 누락 경보 해소');

  // ── 8-H 산업재해 분석 ──
  r = await call('GET', '/api/cc8/incidents', null, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.totals.externalCases, 3, 'I1(+I2 묶음)·I4·I5'); assert.equal(r.body.totals.externalArticles, 4, '기사 4건 → 사례 3건'); assert.equal(r.body.totals.internalCases, 1);
  assert.equal(r.body.totals.deaths, 2); assert.match(r.body.notice, /공식 산업재해 통계\(발생건수\)가 아니며/);
  assert.ok(r.body.dupSuspects.some((g) => g.some((c) => c.id === I1.id) && g.some((c) => c.id === I4.id)), '동일 사고 의심(자동 병합 안 함)');
  assert.ok(r.body.internal.some((c) => c.id === I3.id)); assert.ok(r.body.prevention.some((p) => p.id === I1.id));
  assert.equal(r.body.byIndustry.find((x) => x.industry === '레미콘').cases, 3);
  r = await call('GET', '/api/cc8/incidents?industry=석산', null, admin); assert.equal(r.body.totals.externalCases, 0); assert.equal(r.body.totals.internalCases, 1);
  assert.ok(I2);

  // ── 8-I 위험성평가 통합 ──
  r = await call('GET', '/api/cc8/ra', null, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const sA = r.body.sites.find((s) => s.site === A); const sB = r.body.sites.find((s) => s.site === B);
  assert.equal(sA.records, 1); assert.equal(sA.important, 1); assert.equal(sA.openMeasures, 1); assert.deepEqual(sA.participants, { recorded: 0, of: 1 }, '참여 기록 없음 그대로');
  assert.equal(sB.records, 0); assert.ok(r.body.unevaluated.some((s) => s.site === B));
  assert.ok(r.body.recs.some((x) => x.site === A && /신규 사고/.test(x.kind)), '평가 후 신규 사고');
  assert.ok(r.body.recs.some((x) => x.unavailable && /설비 변경/.test(x.kind)), '설비 변경 추천 불가 표시');
  assert.equal(r.body.certs.length, 1); assert.equal(r.body.certs[0].left, 100); assert.match(r.body.notice, /AI가 만들지 않음/);
  r = await call('GET', '/api/cc8/ra', null, siteU); assert.equal(r.status, 200); assert.deepEqual(r.body.sites.map((s) => s.site), [A], '사업장 계정은 자기 사업장만');

  // ── 8-J 교육계획 ──
  const mat = await mk('content', { title: '[시험8] 끼임 예방 카드뉴스', status: '제작 중' });
  const P = { year: Number(today.slice(0, 4)), eduType: '사고사례 교육', targets: ['사무직 외 근로자'], topic: '[시험8] 끼임 사고사례', date: addDays(today, -1) < `${today.slice(0, 4)}-01-01` ? today : addDays(today, -1), hours: 1, materials: [mat.id] };
  assert.equal((await call('POST', '/api/cc8/edu', P, viewer)).status, 403);
  assert.equal((await call('POST', '/api/cc8/edu', P, siteU)).status, 403);
  assert.equal((await call('POST', '/api/cc8/edu', { ...P, status: '실시 완료' }, user)).status, 400, '실시 완료는 직접 고를 수 없음');
  assert.equal((await call('POST', '/api/cc8/edu', { ...P, targets: [] }, user)).status, 400);
  assert.equal((await call('POST', '/api/cc8/edu', { ...P, materials: [L1.id] }, user)).status, 400, '교육자료만 연결');
  let p1 = await call('POST', '/api/cc8/edu', P, user); assert.equal(p1.status, 200, JSON.stringify(p1.body)); p1 = p1.body.plan;
  assert.equal(p1.state, '자료 준비 중');
  const nextYear = `${Number(today.slice(0, 4)) + 1}-06-01`;
  assert.equal((await call('POST', '/api/cc8/edu', { ...P, date: nextYear }, user)).status, 400, '연도 밖 날짜');
  const p2 = (await call('POST', '/api/cc8/edu', { ...P, topic: '[시험8] 일정 미정 계획', date: '', month: '', materials: [], site: A }, user)).body.plan;
  r = await call('GET', `/api/cc8/edu?year=${P.year}`, null, admin);
  assert.equal(r.body.plans.length, 2); assert.equal(r.body.summary.prepared.value, 0, '제작 중 자료는 준비 아님');
  assert.equal(r.body.summary.progress.den, 1); assert.equal(r.body.summary.progress.value, 0);
  // 자료 제작 완료 → '자료 준비 완료'(실시 아님)
  assert.equal((await call('PATCH', `/api/records/${mat.id}`, { data: { status: '제작 완료' } }, admin)).status, 200);
  r = await call('GET', `/api/cc8/edu?year=${P.year}`, null, admin);
  assert.equal(r.body.plans.find((x) => x.id === p1.id).state, '자료 준비 완료'); assert.equal(r.body.summary.progress.value, 0, '제작 완료 ≠ 실시');
  assert.equal(r.body.summary.prepared.text, '50% (1/2)');
  // 실시 기록(담당자 입력)
  assert.equal((await call('PUT', `/api/cc8/edu/${p1.id}/held`, { at: addDays(today, 1), count: 10, hours: 1 }, user)).status, 400, '미래 실시일');
  assert.equal((await call('PUT', `/api/cc8/edu/${p1.id}/held`, { at: today, count: 0, hours: 1 }, user)).status, 400);
  assert.equal((await call('PUT', `/api/cc8/edu/${p1.id}/held`, { at: today, count: 12, hours: 1, evidence: '[시험8] 서명부 보관' }, siteU)).status, 403);
  assert.equal((await call('PUT', `/api/cc8/edu/${p1.id}/held`, { at: today, count: 12, hours: 1, evidence: '[시험8] 서명부 보관' }, user)).status, 200);
  r = await call('GET', `/api/cc8/edu?year=${P.year}`, null, admin);
  const rp1 = r.body.plans.find((x) => x.id === p1.id); assert.equal(rp1.state, '실시 완료'); assert.equal(r.body.summary.progress.text, '100% (1/1)'); assert.equal(r.body.summary.attendees, 12);
  assert.ok(rp1.revisions.some((x) => x.reason === '실시 기록'));
  assert.equal((await call('PUT', `/api/cc8/edu/${p1.id}/held`, { clear: true }, user)).status, 400, '지우기 이유 필요');
  // 수정 이력·삭제(표시만)
  assert.equal((await call('PUT', `/api/cc8/edu/${p2.id}`, { hours: 2, reason: '[시험8] 시간 변경' }, user)).status, 200);
  assert.equal((await call('PUT', `/api/cc8/edu/${p2.id}`, { status: '실시 완료' }, user)).status, 400);
  r = await call('GET', `/api/cc8/edu?year=${P.year}`, null, siteB); assert.ok(r.body.plans.some((x) => x.id === p1.id) && !r.body.plans.some((x) => x.id === p2.id), '전사 계획은 보이고 다른 사업장 계획은 안 보임');
  r = await call('GET', `/api/cc8/edu?year=${P.year}`, null, siteU); assert.ok(r.body.plans.some((x) => x.id === p2.id)); assert.equal(r.body.canEdit, false);
  assert.equal((await call('DELETE', `/api/cc8/edu/${p2.id}`, { reason: '[시험8] 중복' }, user)).status, 200);
  assert.equal((await call('DELETE', `/api/cc8/edu/${p2.id}`, {}, user)).status, 404);
  r = await call('GET', `/api/cc8/edu/candidates?year=${P.year}`, null, user); assert.equal(r.status, 200);
  assert.ok(r.body.candidates.some((c) => /끼임/.test(c.topic) && c.evidence.length), '사고 근거 주제'); assert.match(r.body.note, /AI 아님/);

  // ── 일반 사용자 차단·백업 ──
  r = await call('GET', '/api/cc8/alerts', null, null); assert.equal(r.status, 401);
  r = await call('POST', '/api/admin/backup', {}, admin); assert.equal(r.status, 200, JSON.stringify(r.body));
  const bk = await (await fetch(`http://${ST}/v0/b/demo-safety.appspot.com/o/${encodeURIComponent(r.body.path)}?alt=media`, { headers: { Authorization: `Firebase ${admin}` } })).json();
  assert.equal(bk.extra.inspect.cc8_edu.length, 2, '삭제 표시 계획도 보존'); assert.ok(bk.extra.inspect.cc8_alerts.length >= 3);
});
