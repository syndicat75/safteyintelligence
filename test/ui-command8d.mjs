// 8단계 4차 화면 점검(브라우저): 오늘의 업무 탭 안 연간 업무계획(등록·회차 실적·업무 연결·초안)·업무지시 관제(사업장별 상태·기한 변경·Excel·결과 보고·초안) · 경영진 보고 바로 만들기(새 종류·4:3·인쇄용 HTML)·사업장 계정 범위.
// (기존 3차 머리말) 8단계 3차 화면 점검(브라우저): 조기경보(등급 필터·근거·처리상태·업무 등록·직접 등록·기준값) · 외부 동향 안 법령·정책 관제/산업재해 분석 · 위험성평가 통합 · 연간 교육계획(등록·자료 연결·실시 기록) · 사업장 계정 범위 · 9종 해상도.
// AI 호출 없음(모의 Gemini 서버는 공통 틀). 자료는 모두 [시험8] 가상 자료.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-command8d.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3391;

const gem = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', (c) => { b += c; });
  rq.on('end', () => {
    rs.setHeader('Content-Type', 'application/json');
    if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
    const out = b.includes('사진 순서: 개선 전') ? { status: 'remain', sameTarget: 'same', beforeFacts: ['[모의] 난간 중앙 틈'], afterFacts: ['[모의] 틈 일부 남음'], changes: [], improved: [], remaining: ['[모의] 난간 틈 일부'], newHazards: [], improvedAreas: [], fieldChecks: ['[모의] 고정 상태'], recommendations: [], basis: '[모의]', cannotJudge: [] }
      : { sceneFacts: ['[모의] 난간 중앙 틈'], hazards: [{ name: '[모의] 난간 중앙 틈', category: '안전난간 상태', fact: '난간 가운데가 끊겨 있음', priority: 'high', improvement: '난간 연결', box_2d: [290, 400, 350, 600], confidence: 0.7 }], goods: [], cannotJudge: [] };
    rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
  });
});
await new Promise((r) => gem.listen(0, '127.0.0.1', r));

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cc8ui4', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  for (const [w, h] of [[3840, 2160], [2560, 1440], [1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) bad.push(`${w}px +${over} ${await page.evaluate(() => { const W = window.innerWidth; let best = null; const clipped = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o !== 'visible') return true; } return false; }; for (const el of document.querySelectorAll('main *')) { const r = el.getBoundingClientRect(); if (r.right > W + 1 && !clipped(el) && (!best || r.width < best.w)) best = { w: Math.round(r.width), d: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}[${(el.innerText || '').slice(0, 20)}]` }; } return best ? best.d : ''; })}`);
    if ([1366, 390].includes(w)) await shot(`${label}-${w}`);
  }
  await page.setViewportSize({ width: 1366, height: 860 });
  ok(`${label}: 9종 해상도 가로 넘침 없음`, !bad.length, bad.join(' | '));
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
  const mk = async (type, data) => (await api('POST', '/api/records', { type, force: true, data })).body.record;
  const A = (await mk('site', { name: '[시험8] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험8] 가상 석산 사업장', industry: '석산' })).id;
  await api('POST', '/api/users', { email: 'p8site4@example.com', name: '[시험8] 사업장', password: 'p8pass1234', role: 'site', siteIds: [A] });
  const Y = Number(today.slice(0, 4));
  await api('POST', '/api/users', { email: 'p8user4@example.com', name: '[시험8] 담당', password: 'p8pass1234', role: 'user' });
  const O = await mk('task', { title: '[시험8] 동절기 점검표 제출(화면4)', orderKind: '자료제출 요청', background: '[시험8] 동절기 대비', needDocs: '점검표', dueAt: addDays(today, -1), status: '미착수' });
  const asg = (await api('POST', `/api/tasks/${O.id}/assign`, { mode: 'manual', siteIds: [A, B] })).body.created;
  const siteTok = await signIn('p8site4@example.com', 'p8pass1234');
  const sync = (await api('GET', '/api/records/sync')).body.records;
  const kA = asg.find((id) => Number(sync.find((r) => r.id === id)?.data.site) === A);
  await api('POST', `/api/tasks/${kA}/flow`, { to: '접수' }, siteTok);
  await api('POST', `/api/tasks/${kA}/flow`, { to: '조치결과 제출', result: '[시험8] 점검표 1차' }, siteTok);
  const SP = (await api('POST', '/api/cc8/plan', { year: Y, title: '[시험8] A 사업장 특별점검(화면4)', category: '사업장 안전점검', cycle: '1회', special: true, site: A, startDate: `${Y}-01-05`, dueDate: `${Y}-01-09` })).body.item;
  await api('POST', '/api/cc8/plan', { year: Y, title: '[시험8] 석산 사업장 계획(화면4)', category: '사업장 안전점검', cycle: '1회', site: B, startDate: `${Y}-01-05`, dueDate: `${Y}-01-09` });
  page = await login('admin@example.com', 'admin1234');

  await step('오늘의 업무 탭: 하위 보기 3종·기존 화면 유지', async () => {
    await page.goto(`${BASE}/command?tab=today`); await tid('cc8-work').waitFor({ timeout: 30000 });
    ok('탭 9개 유지', await page.locator('.cc8-tab').count() === 9);
    ok('하위 보기 3종', await tid('cc8-work-today').count() === 1 && await tid('cc8-work-plan').count() === 1 && await tid('cc8-work-orders').count() === 1);
    ok('기본은 오늘의 업무', (await tid('cc8-work-today').getAttribute('aria-selected')) === 'true');
  });

  await step('연간 업무계획: 등록·월별 회차·실적·업무 연결', async () => {
    await tid('cc8-work-plan').click(); await tid('cc8-plan').waitFor({ timeout: 20000 });
    ok('주소 유지(w=plan)', page.url().includes('w=plan'));
    await tid('cc8-plan-add').click(); await tid('cc8-plan-form').waitFor();
    await tid('cc8-plan-f-title').fill('[시험8] 월간 안전교육(화면4)');
    await tid('cc8-plan-f-category').selectOption('안전보건교육'); await tid('cc8-plan-f-cycle').selectOption('매월');
    await tid('cc8-plan-f-start').fill(`${Y}-01-03`); await tid('cc8-plan-f-due').fill(`${Y}-01-08`);
    await tid('cc8-plan-save').click(); await page.waitForTimeout(1500);
    ok('저장 후 양식 닫힘', await tid('cc8-plan-form').count() === 0);
    await tid('cc8-plan-view-year').click(); await tid('cc8-plan-grid').waitFor({ timeout: 20000 });
    ok('연간표에 업무구분 표시', (await tid('cc8-plan-grid').innerText()).includes('안전보건교육'));
    await shot('cc8d-plan-year'); await overflow('cc8d-plan-year');
    await tid('cc8-plan-view-month').click(); await page.locator('input[aria-label="기준일"]').fill(`${Y}-01-15`); await tid('cc8-plan-rows').waitFor({ timeout: 20000 });
    const row = page.locator('[data-testid="cc8-plan-row"]', { hasText: '월간 안전교육' }).first();
    ok('1월 회차 표시', await row.count() === 1);
    await row.locator('[data-testid="cc8-plan-task"]').click(); await page.waitForTimeout(1500);
    ok('업무 만들기 → 연결 업무 코드', /TSK|T-|\d/.test(await page.locator('[data-testid="cc8-plan-row"]', { hasText: '월간 안전교육' }).first().locator('td').nth(6).innerText()));
    await page.locator('[data-testid="cc8-plan-row"]', { hasText: '월간 안전교육' }).first().locator('[data-testid="cc8-plan-occ"]').click(); await tid('cc8-plan-occform').waitFor();
    await tid('cc8-plan-occ-save').click(); await page.waitForTimeout(800);
    ok('완료일 없이 완료 기록 거부(양식 유지)', await tid('cc8-plan-occform').count() === 1);
    // 완료일은 오늘 이후 불가 — 1월 1~6일 실행 때의 날짜 의존 결함 수정(2027-01-01)
    await tid('cc8-plan-occ-done').fill(`${Y}-01-07` <= today ? `${Y}-01-07` : today); await tid('cc8-plan-occ-save').click(); await page.waitForTimeout(1500);
    ok('회차 완료 표시', (await page.locator('[data-testid="cc8-plan-row"]', { hasText: '월간 안전교육' }).first().innerText()).includes('완료'));
    ok('요약에 진행률', (await tid('cc8-plan-summary').innerText()).includes('진행률'));
    await shot('cc8d-plan-month'); await overflow('cc8d-plan-month');
  });

  await step('연간 업무계획: 계획 대비 실적·다음 연도 초안', async () => {
    await tid('cc8-plan-compare').locator('summary').click(); await tid('cc8-plan-next-preview').waitFor({ timeout: 20000 });
    ok('계획 대비 실적 표시', (await tid('cc8-plan-compare').innerText()).includes('계획 대비'));
    await tid('cc8-plan-next-preview').click(); await tid('cc8-plan-next-list').waitFor({ timeout: 20000 });
    ok('초안 미리보기 목록(특별업무 제외)', (await tid('cc8-plan-next-list').innerText()).includes('월간 안전교육') && !(await tid('cc8-plan-next-list').innerText()).includes('특별점검'));
    await tid('cc8-plan-next-run').click(); await page.waitForTimeout(1500);
    await page.locator('[data-testid="cc8-plan-year"]').selectOption(String(Y + 1)); await page.waitForTimeout(1500);
    await tid('cc8-plan-items').locator('summary').click();
    ok('다음 연도 초안 생성(초안 표시)', (await tid('cc8-plan-items').innerText()).includes('초안'));
    await shot('cc8d-plan-next');
  });

  await step('업무지시 관제: 목록·상세·일괄 확인·기한 변경·Excel·보고서·초안', async () => {
    await go('/command?tab=today&w=orders'); await tid('cc8-orders').waitFor({ timeout: 20000 });
    const r = page.locator('[data-testid="cc8-order-row"]', { hasText: '동절기 점검표' });
    ok('업무지시 목록', await r.count() === 1);
    await overflow('cc8d-orders');
    await r.locator('a').first().click(); await tid('cc8-order').waitFor({ timeout: 20000 });
    const sum = await tid('cc8-order-summary').innerText();
    ok('요약: 제출·미확인·기한 초과', sum.includes('제출') && sum.includes('미확인') && sum.includes('기한 초과'));
    ok('사업장 2곳', await page.locator('[data-testid="cc8-order-site"]').count() === 2);
    ok('기한 초과 표시', (await tid('cc8-order').innerText()).includes('기한 초과'));
    await tid('cc8-order-f-unsubmitted').click(); await page.waitForTimeout(1000);
    ok('미제출 필터 1곳(석산)', await page.locator('[data-testid="cc8-order-site"]').count() === 1 && (await page.locator('[data-testid="cc8-order-site"]').innerText()).includes('석산'));
    await tid('cc8-order-f-all').click(); await page.waitForTimeout(1000);
    await tid('cc8-order-reviewall').click(); await page.waitForTimeout(1500);
    ok('일괄 확인 → 검토 중', (await tid('cc8-order').innerText()).includes('검토 중'));
    const xl = await download(() => tid('cc8-order-xlsx').click());
    ok('Excel 내려받기', xl.name.endsWith('.xlsx') && xl.buf.slice(0, 2).toString() === 'PK');
    const [pop] = await Promise.all([page.waitForEvent('popup', { timeout: 20000 }), tid('cc8-order-report').click()]);
    await pop.waitForLoadState(); ok('처리결과 종합보고서 열림', (await pop.content()).includes('처리결과 종합보고서')); await pop.close();
    await tid('cc8-order-draft-remind').click(); await tid('cc8-order-draft-text').waitFor();
    ok('미제출 독촉 초안(발송 안 함 안내)', (await tid('cc8-order-drafts').innerText()).includes('발송하지 않습니다'));
    await tid('cc8-order-due').locator('input[type="date"]').fill(addDays(today, 7));
    await tid('cc8-order-due').locator('input').nth(1).fill('[시험8] 일정 조정');
    await tid('cc8-order-due').locator('button').click(); await page.waitForTimeout(1500);
    ok('기한 변경 후 기한 초과 해소', !(await tid('cc8-order-summary').innerText()).includes('기한 초과 1') && !(await tid('cc8-order-summary').innerText()).includes('기한 초과 2'));
    await shot('cc8d-order'); await overflow('cc8d-order');
  });

  await step('경영진 보고: 종류별 바로 만들기·4:3·인쇄용 HTML', async () => {
    await go('/command?tab=report'); await tid('cc8-report-kinds').waitFor({ timeout: 20000 });
    ok('새 보고 종류 버튼', (await tid('cc8-report-kinds').innerText()).includes('사업장별 성과분석'));
    await tid('cc8-report-kinds').getByText('사업장별 성과분석').click(); await page.waitForTimeout(1500);
    ok('보고서 만들기 화면에 종류 반영', page.url().includes('/execreport/new') && (await page.locator('main.content').innerText()).includes('사업장별 성과분석'));
    await shot('cc8d-report-new');
    const rec = (await api('POST', '/api/execreports', { kind: '사업장별 성과분석', from: addDays(today, -30), to: today })).body.record;
    await go(`/execreports/${rec.id}`); await page.getByRole('button', { name: '미리보기·출력', exact: true }).click({ timeout: 20000 }); await page.getByRole('button', { name: 'PPT 3장 요약', exact: true }).click(); await tid("exec-ratio").waitFor({ timeout: 20000 });
    ok('비율 선택 16:9·4:3', (await tid('exec-ratio').innerText()).includes('4:3'));
    await tid('exec-ratio').selectOption('4:3');
    const pp = await download(() => tid('exec-out-pptx').click());
    ok('4:3 PPTX 파일 이름', pp.name.includes('4x3') && pp.name.endsWith('.pptx'));
    ok('인쇄용 HTML 버튼', await tid('exec-out-html').count() === 1);
    await shot('cc8d-exec'); await overflow('cc8d-exec');
  });

  await step('사업장 계정 범위', async () => {
    const p2 = await login('p8site4@example.com', 'p8pass1234'); const prev = page; page = p2;
    await go('/command?tab=today'); await tid('cc8-work').waitFor({ timeout: 20000 });
    ok('사업장 계정: 업무지시 관제 없음', await tid('cc8-work-orders').count() === 0);
    await tid('cc8-work-plan').click(); await tid('cc8-plan').waitFor({ timeout: 20000 });
    await tid('cc8-plan-view-year').click(); await page.waitForTimeout(1200);
    await tid('cc8-plan-items').locator('summary').click();
    const t = await tid('cc8-plan-items').innerText();
    ok('사업장 계정: 자기 사업장 계획만', t.includes('A 사업장 특별점검') && !t.includes('석산 사업장 계획') && !t.includes('월간 안전교육'), t.slice(0, 200));
    ok('사업장 계정: 등록 버튼 없음', await tid('cc8-plan-add').count() === 0);
    await go('/command?tab=today&w=orders'); await page.waitForTimeout(1200);
    ok('사업장 계정: 주소로 열어도 관제 없음', await tid('cc8-orders').count() === 0 && await tid('cc8-order').count() === 0);
    await overflow('cc8d-site');
    page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
