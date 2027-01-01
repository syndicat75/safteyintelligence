// 7.5단계 4차(J·L·P): 사업장별 성과분석(분모·계산식·점검 없음 평가 제외·종합점수는 관리자 가중치만), 사고예방 우선순위(규칙 근거·불확실성·관리자 규칙 수정),
// 현장점검 비서(규칙 해석·서버 집계·볼 수 있는 자료만·이어서 묻기·AI 요약 숫자 검증). Gemini는 로컬 모의 서버만 사용한다(에뮬레이터 demo-safety 전용, 실행 시 자료를 지운다. 운영 금지).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const PORT = 3376, BASE = `http://127.0.0.1:${PORT}`;
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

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

test('7.5 4차: 성과분석·사고예방 우선순위·현장점검 비서·권한 범위', { skip, timeout: 300000 }, async (t) => {
  const calls = [];
  const gem = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; });
    rq.on('end', () => {
      rs.setHeader('Content-Type', 'application/json');
      if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
      calls.push(b);
      const out = b.includes('<집계') ? { sentences: ['[모의] 미완료 위험요인은 2건입니다.', '[모의] 완료율은 99%입니다.', '[모의] 담당자 확인이 필요합니다.'] }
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
  const raw = async (url, tok) => { const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${tok}` } }); return { status: r.status, buf: Buffer.from(await r.arrayBuffer()) }; };
  const postFile = async (url, field, buf, tok, extra = {}) => {
    const fd = new FormData(); fd.append(field, new Blob([buf], { type: 'image/jpeg' }), 'f.jpg'); for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(BASE + url, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const today = kstToday();

  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false })).status, 200);
  const admin = await signIn('admin@example.com', 'admin1234');
  const mkSite = async (name, industry) => (await call('POST', '/api/records', { type: 'site', force: true, data: { name, industry } }, admin)).body.record.id;
  const site1 = await mkSite('[DEMO] 가상 레미콘 사업장', '레미콘'); const site2 = await mkSite('[DEMO] 가상 석산 사업장', '석산'); const site3 = await mkSite('[DEMO] 점검 없는 사업장', '레미콘');
  for (const [email, role, siteIds] of [['p754user@example.com', 'user'], ['p754view@example.com', 'viewer'], ['p754site@example.com', 'site', [site1]]]) {
    assert.equal((await call('POST', '/api/users', { email, name: `[시험75] ${role}`, password: 'p75pass123', role, siteIds }, admin)).status, 200);
  }
  const [user, viewer, siteU] = await Promise.all(['p754user', 'p754view', 'p754site'].map((n) => signIn(`${n}@example.com`, 'p75pass123')));
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: true, userDaily: 30 }, admin)).status, 200);

  const mk = async (tok, data, seed) => {
    const ins = (await call('POST', '/api/inspect', { scope: 'site', industry: '레미콘', area: '플랜트 2층', equipment: '건조기', ...data }, tok)).body.inspection; assert.ok(ins?.id);
    const up = await postFile(`/api/inspect/${ins.id}/photos`, 'work', makeJpeg(800, 600, seed), tok, { name: `사진${seed}` }); assert.equal(up.status, 200, JSON.stringify(up.body));
    await call('POST', `/api/inspect/photos/${up.body.photo.id}/privacy-ok`, {}, tok);
    assert.equal((await call('POST', `/api/inspect/photos/${up.body.photo.id}/analyze`, { consent: true }, tok)).status, 200);
    const ph = (await call('GET', `/api/inspect/${ins.id}`, null, tok)).body.photos[0];
    return { ins, ph, hid: ph.hazards.find((h) => h.priority === 'high').hid, key: `${ph.id}:${ph.hazards.find((h) => h.priority === 'high').hid}` };
  };
  const i1 = await mk(user, { title: '[시험75] 앞 점검', date: addDays(today, -40), site: site1 }, 1);
  const i2 = await mk(user, { title: '[시험75] 최근 점검', date: addDays(today, -10), site: site1 }, 2);
  const iS2 = await mk(admin, { title: '[시험75] 석산 점검', date: addDays(today, -5), site: site2, industry: '석산', area: '파쇄장', equipment: '크러셔' }, 3);
  const iP = await mk(admin, { title: '[시험75] 관리자 개인 점검', date: addDays(today, -6), site: site1, scope: 'private' }, 4);
  // i1: 개선 확인(승인), i2: 기한 지난 개선요청
  const imp1 = (await call('POST', '/api/improve', { photoId: i1.ph.id, hid: i1.hid, dueAt: addDays(today, 5) }, user)).body.item; assert.ok(imp1?.id);
  await call('PATCH', `/api/improve/${imp1.id}`, { judgement: 'improved', fieldResult: '현장 확인 — 적정', actualWork: '[시험75] 난간 용접' }, user);
  for (const st of ['계획 수립', '개선 진행 중', '개선결과 등록', '검토 요청']) assert.equal((await call('POST', `/api/improve/${imp1.id}/state`, { state: st }, user)).status, 200, st);
  assert.equal((await call('POST', `/api/improve/${imp1.id}/approve`, { noPhoto: true, opinion: '[시험75] 현장 확인' }, user)).status, 200);
  const imp2 = (await call('POST', '/api/improve', { photoId: i2.ph.id, hid: i2.hid, dueAt: addDays(today, -3) }, user)).body.item; assert.ok(imp2?.id);
  assert.equal((await call('POST', '/api/ims/recur', { members: [i1.key, i2.key], title: '[시험75] 건조기 난간' }, user)).status, 200);
  // 재해사례(정식 등록·최근)·법령 변경(시행 예정)·아차사고
  assert.equal((await call('POST', '/api/records', { type: 'incident', force: true, data: { title: '[시험75] 난간 추락 사례(예시)', draftState: '정식 등록(담당자 확인)', accidentType: '떨어짐', occurredAt: addDays(today, -15), industries: ['레미콘'] } }, admin)).status, 200);
  assert.equal((await call('POST', '/api/records', { type: 'law_change', force: true, data: { title: '[시험75] 예시 고시 개정', effectiveAt: addDays(today, 10) } }, admin)).status, 200);
  assert.equal((await call('POST', '/api/records', { type: 'nearmiss', force: true, data: { title: '[시험75] 아차사고', site: site1, occurredAt: addDays(today, -3), situation: '예시' } }, admin)).status, 200);

  // J) 성과분석
  assert.equal((await call('GET', '/api/imp4/perf', null)).status, 401);
  assert.equal((await call('GET', '/api/imp4/perf?period=custom&from=2026-05-01&to=2026-04-01', null, user)).status, 400);
  let r = await call('GET', '/api/imp4/perf?period=3m&unit=site', null, user);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const G = Object.fromEntries(r.body.groups.map((g) => [g.label, g]));
  const s1 = G['[DEMO] 가상 레미콘 사업장']; const s3 = G['[DEMO] 점검 없는 사업장'];
  assert.ok(s3, '점검 없는 사업장도 목록에 표시'); assert.equal(s3.status, '점검 없음'); assert.equal(s3.doneRate.value, null); assert.equal(s3.doneRate.text, '자료 없음(분모 0)'); assert.equal(s3.inspections, 0);
  assert.deepEqual([s1.inspections, s1.hazards, s1.requested, s1.done, s1.open, s1.overdue, s1.repeat, s1.nearmiss], [2, 2, 2, 1, 1, 1, 1, 1], JSON.stringify(s1));
  assert.equal(s1.doneRate.text, '50% (1/2)'); assert.equal(s1.status, '자료 부족', '개선요청 3건 미만'); assert.equal(s1.items, 2, '분석 사진 2장(개인 점검 제외)');
  assert.equal(r.body.total.hazards, 3, '볼 수 없는 개인 점검 제외'); assert.equal(r.body.weightsSet, false); assert.equal(s1.score.value, null); assert.match(r.body.notice, /재해 발생확률|공식평가/);
  assert.ok(r.body.change.find((c) => c.k === 'hazards')); assert.equal(r.body.charts.daysDist.reduce((a, b) => a + b.n, 0), 1);
  assert.ok(r.body.charts.monthly.length >= 1); assert.ok(r.body.charts.byCategory.some((x) => x.label === '안전난간 상태'));
  r = await call('GET', '/api/imp4/perf?period=3m&unit=category', null, user); assert.equal(r.body.groups[0].inspections, null, '위험유형별은 점검 건수 해당 없음'); assert.equal(r.body.noInspectionUnit, true);
  for (const u of ['site', 'industry', 'process', 'equip', 'type', 'month', 'quarter', 'half', 'year']) assert.equal((await call('GET', `/api/imp4/perf?period=12m&unit=${u}`, null, user)).status, 200, u);
  for (const p of ['thisMonth', 'lastMonth', '6m', '12m']) assert.equal((await call('GET', `/api/imp4/perf?period=${p}`, null, user)).status, 200, p);
  // 사업장 계정: 자기 사업장만
  r = await call('GET', '/api/imp4/perf?period=3m', null, siteU);
  assert.deepEqual(r.body.groups.map((g) => g.label), ['[DEMO] 가상 레미콘 사업장']); assert.equal(r.body.total.hazards, 2);
  assert.ok(!JSON.stringify(r.body).includes('석산 사업장'));
  assert.equal((await call('GET', `/api/imp4/perf?site=${site2}`, null, siteU)).status, 404);
  const x = await raw('/api/imp4/perf/export?period=3m', user); assert.equal(x.status, 200); assert.equal(x.buf.subarray(0, 2).toString(), 'PK');
  // 종합점수: 관리자만, 가중치를 정했을 때만
  assert.equal((await call('PUT', '/api/imp4/weights', { weights: { doneRate: 1 } }, user)).status, 403);
  assert.equal((await call('PUT', '/api/imp4/weights', { weights: { doneRate: -1 } }, admin)).status, 400);
  assert.equal((await call('PUT', '/api/imp4/weights', { weights: { doneRate: 1 } }, admin)).status, 200);
  r = await call('GET', '/api/imp4/perf?period=3m', null, user);
  const g2 = Object.fromEntries(r.body.groups.map((g) => [g.label, g]));
  assert.equal(g2['[DEMO] 가상 레미콘 사업장'].score.value, 50); assert.equal(g2['[DEMO] 점검 없는 사업장'].score.value, null); assert.match(g2['[DEMO] 점검 없는 사업장'].score.reason, /점검 없음/);

  // L) 우선순위
  r = await call('GET', '/api/imp4/priority', null, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  const V = r.body.views; const t1 = V.today.find((x) => x.site === site1); const t3 = V.today.find((x) => x.site === site3);
  assert.equal(V.today[0].site, site1, JSON.stringify(V.today.map((x) => [x.target, x.score])));
  assert.ok(t1.reasons.some((x) => /기한 초과/.test(x.label))); assert.ok(t1.reasons.some((x) => /유사 재해사례/.test(x.label))); assert.ok(t1.evidence.length >= 1); assert.ok(t1.incidents.length >= 1);
  assert.equal(t1.band, '긴급'); assert.ok(t1.formula);
  assert.ok(t3, '점검 없는 사업장도 추천 대상(안전으로 보지 않음)'); assert.match(t3.uncertain, /점검 기록이 없습니다/); assert.ok(t3.reasons.some((x) => /점검 기록 없음/.test(x.label)));
  assert.ok(V.incident.some((x) => x.related >= 1)); assert.ok(V.special.some((x) => x.kind === 'law')); assert.ok(V.repeat.length >= 1); assert.ok(V.edu.some((x) => x.target === '안전난간 상태'));
  assert.match(r.body.notice, /사고 발생확률을 예측하지 않습니다/);
  r = await call('GET', '/api/imp4/priority', null, siteU); assert.deepEqual(r.body.views.today.map((x) => x.site), [site1]);
  assert.ok(!JSON.stringify(r.body).includes('석산 사업장'));
  // 규칙 수정: 관리자만, 사유 필수, 검증, 이력, 기본값 되돌림
  const rules = (await call('GET', '/api/imp4/meta', null, admin)).body.rules;
  assert.equal((await call('PUT', '/api/imp4/rules', { rules, note: '시험' }, user)).status, 403);
  assert.equal((await call('PUT', '/api/imp4/rules', { rules }, admin)).status, 400, '사유 필수');
  assert.equal((await call('PUT', '/api/imp4/rules', { rules: { ...rules, overdue: { ...rules.overdue, points: 500 } }, note: '시험' }, admin)).status, 400);
  assert.equal((await call('PUT', '/api/imp4/rules', { rules: { ...rules, overdue: { ...rules.overdue, points: 0 } }, note: '[시험75] 기한 초과 점수 제외' }, admin)).status, 200);
  const after = (await call('GET', '/api/imp4/priority', null, user)).body.views.today.find((x) => x.site === site1);
  assert.equal(after.score, t1.score - 25, '규칙 점수 변경이 바로 반영');
  const meta = (await call('GET', '/api/imp4/meta', null, admin)).body; assert.equal(meta.rulesHistory.length, 1); assert.equal(meta.rules.overdue.points, 0);
  assert.equal((await call('DELETE', '/api/imp4/rules', null, admin)).status, 200);
  assert.equal((await call('GET', '/api/imp4/meta', null, user)).body.rules.overdue.points, 25);

  // P) 현장점검 비서
  assert.equal((await call('POST', '/api/imp4/ask', { question: '' }, user)).status, 400);
  r = await call('POST', '/api/imp4/ask', { question: '최근 3개월 개선하지 못한 위험요인을 알려줘' }, user);
  assert.equal(r.status, 200, JSON.stringify(r.body)); const conv = r.body.convId;
  assert.equal(r.body.interpretation.intent, '미완료 위험요인'); assert.match(r.body.interpretation.how, /규칙/);
  assert.equal(r.body.stats.find((s) => s.label.startsWith('미완료')).value, 2, '레미콘 i2 + 석산(개인 점검 제외)'); assert.equal(r.body.items.length, 2);
  assert.match(r.body.core[0], /2건/); assert.ok(r.body.photos.length === 2); assert.match(r.body.scope.excluded, /접근 권한/);
  assert.ok(!r.body.items.some((o) => o.key === iP.key));
  r = await call('POST', '/api/imp4/ask', { question: '그 중 기한 초과만', convId: conv }, user);
  assert.equal(r.status, 200); assert.equal(r.body.interpretation.intent, '기한 초과 항목'); assert.equal(r.body.total, 1); assert.ok(r.body.interpretation.inherited.some((x) => /기간/.test(x)));
  assert.deepEqual(r.body.extra.bySite, [{ site: '[DEMO] 가상 레미콘 사업장', n: 1 }]);
  r = await call('POST', '/api/imp4/ask', { question: '[DEMO] 가상 석산 사업장 지적사항 알려줘' }, user); assert.equal(r.body.interpretation.site, '[DEMO] 가상 석산 사업장'); assert.equal(r.body.total, 1);
  r = await call('POST', '/api/imp4/ask', { question: '[DEMO] 가상 석산 사업장 지적사항 알려줘' }, siteU);
  assert.equal(r.body.interpretation.site, '', '볼 수 없는 사업장 이름은 조건으로 쓰지 않음'); assert.equal(r.body.total, 0, '자기 사업장(레미콘)에는 석산 자료 없음 — 다른 사업장 자료를 넣지 않음'); assert.ok(r.body.needsCheck.some((x) => /기록이 없/.test(x)));
  assert.ok(!JSON.stringify(r.body).includes('가상 석산 사업장'), '다른 사업장 이름·자료 없음');
  assert.deepEqual(r.body.scope.sites, ['[DEMO] 가상 레미콘 사업장']);
  for (const q of ['안전난간 개선 전후 사진을 비교해줘', '다음 달 중점 점검항목을 추천해줘', '레미콘 업종 특별점검표를 만들어줘', '개선 전후 사진으로 근로자 교육자료를 만들어줘', '우수 개선사례 10건을 정리해줘', '이번 달 경영진 업무보고를 작성해줘', '최근 6개월간 추락위험 관련 지적사항을 보여줘', '컨베이어 관련 반복 지적사항을 정리해줘']) {
    const a = await call('POST', '/api/imp4/ask', { question: q }, user); assert.equal(a.status, 200, `${q} ${JSON.stringify(a.body)}`); assert.ok(a.body.core.length, q);
  }
  r = await call('POST', '/api/imp4/ask', { question: '안전난간 개선 전후 사진을 비교해줘' }, user); assert.equal(r.body.extra.improves.length, 2);
  r = await call('POST', '/api/imp4/ask', { question: '최근 6개월간 추락위험 관련 지적사항을 보여줘' }, user); assert.equal(r.body.interpretation.topic, '추락'); assert.equal(r.body.total, 3);
  r = await call('POST', '/api/imp4/ask', { question: '레미콘 업종 특별점검표를 만들어줘' }, user); assert.ok(r.body.followups.some((f) => f.link.startsWith('/inspect/checklists')));
  // 대화 기록·다른 사람 대화
  r = await call('GET', '/api/imp4/chats', null, user); assert.ok(r.body.chats.length >= 1);
  r = await call('GET', `/api/imp4/chats/${conv}`, null, user); assert.equal(r.body.chat.turns.length, 2);
  assert.equal((await call('GET', `/api/imp4/chats/${conv}`, null, siteU)).status, 404);
  r = await call('GET', '/api/assistant/history', null, user); assert.ok(r.body.history.some((h) => h.domain === 'inspect' && h.convId === conv));
  // AI 요약: 동의 필요, 사업장명 미전송, 집계에 없는 숫자 문장 제외, 다시 요청 시 재사용
  assert.equal((await call('POST', '/api/imp4/ask/ai', { convId: conv, turnIndex: 0 }, user)).status, 400);
  const before = calls.length;
  r = await call('POST', '/api/imp4/ask/ai', { convId: conv, turnIndex: 0, consent: true }, user); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(calls.length, before + 1); assert.ok(!calls[calls.length - 1].includes('가상 레미콘'), '사업장명 미전송'); assert.ok(!calls[calls.length - 1].includes('jpeg'));
  assert.deepEqual(r.body.ai.sentences, ['[모의] 미완료 위험요인은 2건입니다.', '[모의] 담당자 확인이 필요합니다.']); assert.equal(r.body.ai.dropped, 1); assert.match(r.body.ai.source, /모의시험/);
  r = await call('POST', '/api/imp4/ask/ai', { convId: conv, turnIndex: 0, consent: true }, user); assert.equal(r.body.reused, true); assert.equal(calls.length, before + 1, '다시 호출하지 않음');
  // 조회 전용: 질문은 가능, AI 요약은 불가
  r = await call('POST', '/api/imp4/ask', { question: '최근 3개월 지적사항' }, viewer); assert.equal(r.status, 200);
  assert.equal((await call('POST', '/api/imp4/ask/ai', { convId: r.body.convId, turnIndex: 0, consent: true }, viewer)).status, 403);
  // AI 꺼짐
  assert.equal((await call('PUT', '/api/inspect/settings', { aiEnabled: false }, admin)).status, 200);
  r = await call('POST', '/api/imp4/ask', { question: '최근 3개월 지적사항' }, user); assert.equal(r.status, 200, 'AI 꺼져도 집계 답변은 가능');
  assert.equal((await call('POST', '/api/imp4/ask/ai', { convId: r.body.convId, turnIndex: 0, consent: true }, user)).status, 403);
  // 사업장 계정: 사용 가능한 경로·관리자 기능 거부
  assert.equal((await call('GET', '/api/imp4/meta', null, siteU)).status, 200);
  assert.equal((await call('PUT', '/api/imp4/rules', { rules, note: 'x' }, siteU)).status, 403);
  assert.equal((await call('PUT', '/api/imp4/weights', { weights: { doneRate: 1 } }, siteU)).status, 403);
  assert.equal((await call('DELETE', `/api/imp4/chats/${conv}`, null, user)).status, 200);
  assert.equal((await call('GET', `/api/imp4/chats/${conv}`, null, user)).status, 404);
});
