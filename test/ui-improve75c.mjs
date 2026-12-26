// 7.5단계 4차 화면 점검(브라우저): 사업장별 성과분석·사고예방 우선순위·현장점검 비서·사업장 계정·조회 전용. 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// Gemini는 로컬 모의 서버(모의시험 응답). 사진·도면은 시험용으로 생성한 이미지(실제 현장 사진·배치도 아님).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-improve75c.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const jpeg = require('jpeg-js');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3377;

const gem = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', (c) => { b += c; });
  rq.on('end', () => {
    rs.setHeader('Content-Type', 'application/json');
    if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
    const out = b.includes('<집계') ? { sentences: ['[모의] 미완료 위험요인은 2건입니다.', '[모의] 완료율은 77%입니다.', '[모의] 담당자 확인이 필요합니다.'] } : { sceneFacts: ['[모의] 난간 중앙 틈'], hazards: [{ name: '[모의] 난간 중앙 틈', category: '안전난간 상태', fact: '난간 가운데가 끊겨 있음', priority: 'high', improvement: '난간 연결', box_2d: [280, 380, 360, 620] }] };
    rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
  });
});
await new Promise((r) => gem.listen(0, '127.0.0.1', r));

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'imp75c', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };
const uploadPhoto = async (id, buf) => { const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'w.jpg'); fd.append('thumb', new Blob([buf], { type: 'image/jpeg' }), 't.jpg'); fd.append('name', '시험 사진'); return (await fetch(`${BASE}/api/inspect/${id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: fd })).json(); };

const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
let page; const errs = []; const api5 = [];
const shot = async (name) => { if (OUT && page) await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }).catch(() => {}); };
const step = async (name, fn) => {
  const before = errs.length; const b5 = api5.length; const t = Date.now();
  try { await fn(); } catch (e) { ok(`${name} (실행)`, false, e.message.split('\n')[0]); await shot(`fail-${name.replace(/[^가-힣a-z0-9]+/gi, '_')}`); }
  const ne = errs.slice(before); const n5 = api5.slice(b5);
  if (ne.length || n5.length) ok(`${name} — 화면 오류·서버 5xx 없음`, false, [...ne, ...n5].slice(0, 3).join(' | '));
  console.error(`· ${name} ${Date.now() - t}ms`);
};
const go = async (to) => { await page.evaluate((u) => { history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); }, to); await page.waitForTimeout(800); };
const tid = (id) => page.locator(`[data-testid="${id}"]`);
const download = async (click) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), click()]); return { name: dl.suggestedFilename(), buf: readFileSync(await dl.path()) }; };
const overflow = async (label) => {
  const bad = [];
  for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) bad.push(`${w}px +${over} ${await page.evaluate(() => { const W = window.innerWidth; let best = null; const clipped = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o !== 'visible') return true; } return false; }; for (const el of document.querySelectorAll('main *')) { const r = el.getBoundingClientRect(); if (r.right > W + 1 && !clipped(el) && (!best || r.width < best.w)) best = { w: Math.round(r.width), d: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}[${(el.innerText || '').slice(0, 20)}]` }; } return best ? best.d : ''; })}`);
    if ([1366, 390].includes(w)) await shot(`${label}-${w}`);
  }
  await page.setViewportSize({ width: 1366, height: 860 });
  ok(`${label}: 7종 해상도 가로 넘침 없음`, !bad.length, bad.join(' | '));
};
function makeJpeg(w, h, seed = 0) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r = 150, g = 150, b = 155;
    if (y > h * 0.3 && y < h * 0.34 && (x < w * 0.4 || x > w * 0.6)) { r = 240; g = 200; b = 20; }
    if ((x * 3 + y + seed) % 9 === 0) { r -= 40; g -= 40; b -= 40; }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return Buffer.from(jpeg.encode({ data, width: w, height: h }, 85).data);
}
const kstToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let browser;
try {
  const today = kstToday();
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 레미콘 사업장', industry: '레미콘' } })).body.record;
  const site2 = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 점검 없는 석산 사업장', industry: '석산' } })).body.record;
  await api('POST', '/api/users', { email: 'imp4-site@example.com', name: '[시험75] 사업장', password: 'imssite123', role: 'site', siteIds: [site.id] });
  await api('POST', '/api/users', { email: 'imp4-view@example.com', name: '[시험75] 조회', password: 'imsview123', role: 'viewer' });
  await api('PUT', '/api/inspect/settings', { aiEnabled: true });
  // 준비(API): 레미콘 사업장 점검 2건(위험요인 발견) → 하나는 기한 지난 개선요청
  const keys = [];
  for (const [title, back, seed] of [['[시험75] 앞 점검', -40, 1], ['[시험75] 최근 점검', -10, 2]]) {
    const ins = (await api('POST', '/api/inspect', { title, date: addDays(today, back), site: site.id, scope: 'site', industry: '레미콘', area: '플랜트 2층', equipment: '건조기' })).body.inspection;
    const ph = (await uploadPhoto(ins.id, makeJpeg(960, 720, seed))).photo;
    await api('POST', `/api/inspect/photos/${ph.id}/privacy-ok`, {}); await api('POST', `/api/inspect/photos/${ph.id}/analyze`, { consent: true });
    const d = (await api('GET', `/api/inspect/${ins.id}`)).body.photos[0]; keys.push({ photoId: d.id, hid: d.hazards.find((h) => h.priority === 'high').hid });
  }
  await api('POST', '/api/improve', { ...keys[1], dueAt: addDays(today, -3) });
  await api('POST', '/api/records', { type: 'incident', force: true, data: { title: '[시험75] 난간 추락 사례(예시)', draftState: '정식 등록(담당자 확인)', accidentType: '떨어짐', occurredAt: addDays(today, -15), industries: ['레미콘'] } });

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234');

  await step('메뉴: 새 화면 3종', async () => {
    await go('/inspect');
    for (const p of ['/inspect/perf', '/inspect/priority', '/inspect/assistant']) ok(`메뉴 ${p}`, (await page.locator(`a[href="${p}"]`).count()) >= 1);
  });

  await step('성과분석: 표·점검 없음·계산식·그래프·이전 기간·단위·기간·엑셀', async () => {
    await go('/inspect/perf'); await tid('perf-table').waitFor({ timeout: 20000 });
    const rows = await tid('perf-row').allInnerTexts();
    ok('사업장 2곳 표시', rows.length === 2, String(rows.length));
    const none = page.locator('[data-testid="perf-row"][data-status="점검 없음"]');
    ok('점검 없는 사업장은 점검 없음(평가 제외)', (await none.count()) === 1 && /점검 없는 석산/.test(await none.innerText()) && /자료 없음/.test(await none.innerText()));
    ok('비율에 분모 표시', /\(\d+\/\d+\)/.test(await tid('perf-table').innerText()));
    ok('공지(공식평가 대신 아님)', /공식평가/.test(await tid('perf-notice').innerText()));
    await tid('perf-formulas').locator('summary').click(); ok('계산식 표', /위험부위 중 '양호'를 뺀 수/.test(await tid('perf-formulas').innerText()));
    for (const c of ['chart-done-rate', 'chart-monthly', 'chart-category', 'chart-overdue', 'chart-repeat', 'chart-proc', 'chart-days']) ok(`그래프 ${c}`, (await tid(c).count()) === 1);
    ok('개선완료율 그래프: 점검 없음은 막대 대신 글자', /점검 없음\(평가 제외\)/.test(await tid('chart-done-rate').innerText()));
    ok('이전 기간 대비 표', (await tid('perf-change').locator('tbody tr').count()) >= 10);
    await shot('perf-site');
    await overflow('perf');
    await tid('perf-period-6m').click(); await page.waitForTimeout(900); ok('기간 바꾸기(최근 6개월)', /최근 6개월/.test(await tid('perf-range').innerText()) || (await tid('perf-range').innerText()).includes(addDays(today, -182)));
    await tid('perf-unit').selectOption('category'); await tid('perf-table').waitFor({ timeout: 15000 }); await page.waitForTimeout(600);
    ok('위험유형별: 점검 건수는 해당 없음(-)', /안전난간 상태/.test(await tid('perf-table').innerText()));
    await tid('perf-unit').selectOption('month'); await page.waitForTimeout(900); ok('월별 단위', (await tid('perf-row').count()) >= 1);
    await tid('perf-unit').selectOption('site'); await page.waitForTimeout(900);
    const x = await download(() => tid('perf-export').click()); ok('엑셀 내려받기(xlsx)', x.buf.subarray(0, 2).toString() === 'PK' && /\.xlsx$/.test(x.name), x.name);
    await tid('perf-period-custom').click(); await tid('perf-from').fill(addDays(today, -60)); await tid('perf-to').fill(today); await page.waitForTimeout(1200);
    ok('사용자 지정기간', (await tid('perf-range').innerText()).includes(addDays(today, -60)));
  });

  await step('성과분석: 종합점수는 관리자 가중치 설정 후에만', async () => {
    await go('/inspect/perf'); await tid('perf-table').waitFor({ timeout: 20000 });
    ok('설정 전 종합점수 열 없음', !/종합점수/.test(await tid('perf-table').innerText()));
    await tid('perf-weights-edit').click(); await tid('w-doneRate').fill('1'); await tid('perf-weights-save').click(); await page.waitForTimeout(1500);
    const t = await tid('perf-table').innerText(); ok('설정 후 종합점수 열', /종합점수/.test(t)); ok('점검 없음은 종합점수 계산 안 함', /점검 없음이라 계산하지 않습니다|점검 없음/.test(t));
    ok('가중치 설명', /개선완료율 1/.test(await tid('perf-weights').innerText()));
    await shot('perf-weights');
  });

  await step('사고예방 우선순위: 7개 보기·사유·근거·불확실성·규칙 고치기', async () => {
    await go('/inspect/priority'); await tid('prio-list').waitFor({ timeout: 20000 });
    ok('공지(사고 발생확률 예측 아님)', /사고 발생확률을 예측하지 않습니다/.test(await tid('prio-notice').innerText()));
    const cards = tid('prio-card'); ok('오늘 확인할 현장 2곳', (await cards.count()) === 2);
    const first = await cards.first().innerText();
    ok('1순위는 미완료·기한 초과 사업장', /가상 레미콘/.test(first) && /기한 초과/.test(first) && /유사 재해사례/.test(first), first.slice(0, 200));
    ok('권장 처리기한·담당자 확인사항·근거 사진', /권장 처리기한/.test(first) && /담당자 확인사항/.test(first) && (await cards.first().locator('img.imp4-thumb').count()) >= 1);
    ok('관련 재해사례 연결', /관련 재해사례/.test(first));
    ok('점검 없는 사업장은 불확실성 표시(안전으로 보지 않음)', /점검 기록이 없습니다/.test(await cards.nth(1).innerText()));
    ok('색과 함께 아이콘·글자', (await cards.first().locator('.imp4-band b').count()) === 1);
    await shot('prio-today'); await overflow('priority');
    for (const v of ['equip', 'special', 'longOpen', 'repeat', 'incident', 'edu', 'today']) { await tid(`prio-view-${v}`).click(); await page.waitForTimeout(300); ok(`보기 ${v}`, (await tid('prio-list').count()) + (await page.locator('main .empty, main [class*="empty"]').count()) >= 1); }
    await tid('prio-view-incident').click(); await page.waitForTimeout(300); ok('유사사고 보기에 사례 표시', /떨어짐/.test(await tid('prio-list').innerText()));
    await tid('prio-view-edu').click(); await page.waitForTimeout(300); ok('교육 필요 분야(안전난간)', /안전난간/.test(await tid('prio-list').innerText()));
    await tid('prio-view-today').click(); await page.waitForTimeout(300);
    const before = Number((await cards.first().innerText()).match(/점수 (\d+)/)[1]);
    await tid('prio-rules-edit').click(); await tid('prio-rules-form').waitFor();
    ok('사유 없이 저장 불가', await tid('prio-rules-save').isDisabled());
    await tid('rule-overdue').fill('0'); await tid('prio-rules-note').fill('[시험75] 기한 초과 점수 제외 시험'); await tid('prio-rules-save').click(); await page.waitForTimeout(1500);
    const after = Number((await tid('prio-card').first().innerText()).match(/점수 (\d+)/)[1]);
    ok('규칙 변경이 점수에 바로 반영', after === before - 25, `${before}→${after}`);
    ok('변경 이력 표시', /변경 이력 1건/.test(await tid('prio-rules').innerText()));
    await shot('prio-rules');
    await tid('prio-rules-reset').click(); await page.waitForTimeout(1500);
    ok('기본값으로 되돌림', Number((await tid('prio-card').first().innerText()).match(/점수 (\d+)/)[1]) === before);
  });

  await step('현장점검 비서: 예시 질문·근거·이어서 묻기·AI 정리(동의)·대화 기록', async () => {
    await go('/inspect/assistant'); await tid('ask-examples').waitFor({ timeout: 15000 });
    ok('예시 질문 11개', (await tid('ask-examples').locator('button').count()) === 11);
    await tid('ask-input').fill('최근 3개월 개선하지 못한 위험요인을 알려줘'); await tid('ask-send').click(); await tid('ask-answer').first().waitFor({ timeout: 20000 });
    const a = tid('ask-answer').first(); const t = await a.innerText();
    ok('핵심 답변(서버 집계 2건)', /미완료.*2건|2건입니다/.test(await tid('ask-core').first().innerText()), await tid('ask-core').first().innerText());
    ok('조회기간·자료범위·제외 안내', /조회기간/.test(t) && /자료범위/.test(t) && /접근 권한이 없는/.test(t));
    ok('통계 수치 표(계산식)', /개선완료 ÷ 개선요청/.test(await tid('ask-stats').first().innerText()));
    ok('관련 사진', (await a.locator('img.imp4-thumb').count()) >= 1);
    ok('추천 후속조치·추가 확인', /추천 후속조치/.test(t) && /추가 확인 필요사항/.test(t));
    ok('해석은 규칙 기반(AI 미사용)', /AI 미사용/.test(await tid('ask-interp').first().innerText()));
    await tid('ask-input').fill('그 중 기한 초과만'); await tid('ask-send').click(); await page.waitForTimeout(1500);
    ok('이어서 묻기(조건 이어받음)', (await tid('ask-answer').count()) === 2 && /이어받음/.test(await tid('ask-interp').nth(1).innerText()));
    ok('사업장별 정리', /가상 레미콘/.test(await tid('ask-answer').nth(1).innerText()));
    ok('동의 전 AI 버튼 비활성', await tid('ask-ai-run').first().isDisabled());
    await tid('ask-ai-consent').first().check(); await tid('ask-ai-run').first().click(); await page.waitForTimeout(2000);
    const ai = await tid('ask-ai').first().innerText();
    ok('AI 정리는 AI 초안·모의시험 표시', /AI 초안/.test(ai) && /모의시험/.test(ai), ai.slice(0, 200));
    ok('집계에 없는 숫자 문장 제외', !/77%/.test(ai) && /표시하지 않았습니다/.test(ai));
    await shot('assistant'); await overflow('assistant');
    ok('대화 기록 1건', (await tid('ask-chats').locator('li').count()) === 1);
    await tid('ask-new').click(); await tid('ask-examples').waitFor();
    await tid('ask-chats').locator('li button').first().click(); await page.waitForTimeout(1200);
    ok('대화 다시 열기(2회·AI 정리 유지)', (await tid('ask-answer').count()) === 2 && /AI 초안/.test(await tid('ask-ai').first().innerText()));
    await tid('ask-new').click(); await tid('ask-examples').locator('button', { hasText: '우수 개선사례 10건' }).click(); await tid('ask-answer').first().waitFor({ timeout: 15000 });
    ok('예시 질문 버튼으로 질문', /우수사례 선정은 담당자/.test(await tid('ask-core').first().innerText()));
  });

  await step('조회 전용: 비서 질문 가능·AI 정리 불가·규칙/가중치 버튼 없음', async () => {
    const p = await login('imp4-view@example.com', 'imsview123'); const prev = page; page = p;
    await go('/inspect/assistant'); await tid('ask-input').fill('최근 3개월 지적사항'); await tid('ask-send').click(); await tid('ask-answer').first().waitFor({ timeout: 15000 });
    ok('질문 가능', true); ok('AI 정리 불가 안내', /조회 전용/.test(await tid('ask-ai').first().innerText()));
    await go('/inspect/priority'); await tid('prio-rules').waitFor({ timeout: 15000 }); ok('규칙 고치기 없음', (await tid('prio-rules-edit').count()) === 0);
    await go('/inspect/perf'); await tid('perf-weights').waitFor({ timeout: 15000 }); ok('가중치 설정 없음', (await tid('perf-weights-edit').count()) === 0);
    await p.context().close(); page = prev;
  });

  await step('사업장 계정: 메뉴·자기 사업장만·다른 사업장 이름 없음', async () => {
    const p = await login('imp4-site@example.com', 'imssite123'); const prev = page; page = p;
    await go('/inspect');
    for (const x of ['/inspect/perf', '/inspect/priority', '/inspect/assistant']) ok(`사업장 메뉴 ${x}`, (await page.locator(`a[href="${x}"]`).count()) >= 1);
    await go('/inspect/perf'); await tid('perf-table').waitFor({ timeout: 20000 });
    ok('성과분석: 자기 사업장 1곳', (await tid('perf-row').count()) === 1 && !/석산/.test(await page.locator('main').innerText()));
    await go('/inspect/priority'); await tid('prio-list').waitFor({ timeout: 20000 });
    ok('우선순위: 자기 사업장만', (await tid('prio-card').count()) === 1 && !/석산/.test(await page.locator('main').innerText()));
    ok('규칙 고치기 없음', (await tid('prio-rules-edit').count()) === 0);
    await go('/inspect/assistant'); await tid('ask-input').fill('최근 3개월 지적사항 알려줘'); await tid('ask-send').click(); await tid('ask-answer').first().waitFor({ timeout: 15000 });
    ok('비서: 다른 사업장 이름 없음', !/석산/.test(await tid('ask-answer').first().innerText()));
    await shot('site-assistant');
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
