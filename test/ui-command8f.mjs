// 8단계 6차 화면 점검(브라우저): 종합현황 아래 '집계 점검'(펼칠 때만 불러옴·화면별 값·일치/불일치·자료 누락 목록·대상 바로가기·자료 기준 시각·다시 점검·
// 기간/사업장 변경 시 다시 점검·카드 값과 일치) · 역할별 표시(관리자·본사만, 열람자·사업장은 없음) · 9종 해상도 가로 넘침.
// AI 호출 없음. 자료는 모두 [시험86] 가상 자료.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-command8f.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3396;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cc8ui6', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  const mk = async (type, data) => { const r = await api('POST', '/api/records', { type, force: true, data }); if (!r.body?.record) throw new Error(JSON.stringify(r.body)); return r.body.record; };
  const A = (await mk('site', { name: '[시험86] 화면 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험86] 화면 석산 사업장', industry: '석산' })).id;
  for (const [email, role, siteIds] of [['p86uiuser@example.com', 'user'], ['p86uisite@example.com', 'site', [A]], ['p86uiview@example.com', 'viewer']]) await api('POST', '/api/users', { email, name: `[시험86] ${role}`, password: 'p8pass1234', role, siteIds });
  await mk('task', { title: '[시험86] A 기한 지난 보수', site: A, dueAt: addDays(today, -2), status: '진행 중' });
  await mk('task', { title: '[시험86] B 기한 지난 보수', site: B, dueAt: addDays(today, -1), status: '진행 중' });
  await mk('task', { title: '[시험86] 기한 없는 화면 업무', status: '미착수' });
  await mk('task', { title: '[시험86] 같은 화면 업무', site: A, dueAt: addDays(today, 4), status: '미착수' });
  await mk('task', { title: '[시험86] 같은 화면 업무!', site: A, dueAt: addDays(today, 4), status: '미착수' });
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
  page = await login('p86uiuser@example.com', 'p8pass1234');
  let diagCalls = 0; page.on('request', (r) => { if (r.url().includes('/api/cc8/diag')) diagCalls++; });

  await step('집계 점검 펼치기', async () => {
    await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 }); await page.waitForTimeout(800);
    ok('집계 점검 영역 있음(접힌 상태)', await tid('cc8-diag').count() === 1 && !(await tid('cc8-diag').evaluate((e) => e.open)));
    ok('펼치기 전에는 불러오지 않음', diagCalls === 0, String(diagCalls));
    await tid('cc8-diag').locator('summary').click(); await tid('cc8-diag-table').waitFor({ timeout: 30000 });
    ok('펼치면 한 번 불러옴', diagCalls === 1, String(diagCalls));
    const sum = await tid('cc8-diag-sum').innerText();
    ok('요약: 비교 항목·일치·불일치 0', /비교 6항목/.test(sum) && /불일치 0/.test(sum), sum);
    ok('안내: 자동으로 고치지 않음', (await tid('cc8-diag-notice').innerText()).includes('자동으로 고치지 않습니다'));
    const od = await tid('cc8-diag-overdue').innerText();
    ok('기한 초과: 화면별 값 표시·일치', /메인 대시보드: 2/.test(od) && /종합상황실 카드: 2/.test(od) && /사업장별 현황/.test(od) && /일치/.test(od), od);
    const card = await tid('cc8-card-overdue').innerText();
    ok('종합현황 카드 값과 같음', /\b2\b/.test(card), card);
    ok('현장점검 자료 없음 → 비교 불가(0건 아님)', /비교 불가/.test(await tid('cc8-diag-inspections').innerText()) && /자료 없음/.test(await tid('cc8-diag-inspections').innerText()));
    ok('자료 기준 시각 표시', /자료 기준 시각: .*\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(await tid('cc8-diag-times').innerText()));
    await shot('cc8f-diag');
  });
  await step('자료 누락 목록·바로가기', async () => {
    const g = tid('cc8-gap-taskNoDue');
    ok('기한 없는 업무 1건', /1건/.test(await g.innerText()));
    ok('중복 업무 2건', /2건/.test(await tid('cc8-gap-dupTask').innerText()));
    ok('해당 없는 항목은 0건', /0건/.test(await tid('cc8-gap-futureDate').innerText()));
    await g.locator('summary').click(); await page.waitForTimeout(300);
    const link = g.locator('a').first(); ok('대상 관리번호 링크', (await link.getAttribute('href') || '').startsWith('/tasks/'));
    await link.click(); await page.waitForTimeout(1500);
    ok('업무 상세로 이동', /\/tasks\/\d+$/.test(new URL(page.url()).pathname) && (await page.evaluate(() => document.body.innerText)).includes('기한 없는 화면 업무'));
    await page.goBack(); await page.waitForTimeout(1500);
  });
  await step('다시 점검·조건 변경', async () => {
    await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 });
    if (!(await tid('cc8-diag').evaluate((e) => e.open))) await tid('cc8-diag').locator('summary').click();
    await tid('cc8-diag-table').waitFor({ timeout: 30000 });
    const n0 = diagCalls; await tid('cc8-diag-reload').click(); await page.waitForTimeout(1200);
    ok('다시 점검 → 새로 불러옴', diagCalls === n0 + 1, `${n0}→${diagCalls}`);
    await page.locator('.cc8-sites summary').click(); await page.locator(`[data-testid="cc8-site-${A}"]`).check(); await page.waitForTimeout(2000);
    await tid('cc8-diag-table').waitFor({ timeout: 30000 });
    const od = await tid('cc8-diag-overdue').innerText();
    ok('사업장 선택 → 다시 점검(A만, 메인 대시보드는 비교 제외)', /종합상황실 카드: 1/.test(od) && /메인 대시보드: 자료 없음/.test(od) && /일치/.test(od), od);
    ok('선택 범위 표시', /선택한 사업장 1곳/.test(await tid('cc8-diag-sum').innerText()));
    await page.locator(`[data-testid="cc8-site-${A}"]`).uncheck(); await page.waitForTimeout(1500);
    await tid('cc8-period').selectOption('30d'); await page.waitForTimeout(2000); await tid('cc8-diag-table').waitFor({ timeout: 30000 });
    ok('기간 변경 → 조회 기간 반영', (await tid('cc8-diag-sum').innerText()).includes(addDays(today, -29)));
    await overflow('cc8f-diag');
  });
  await step('역할별 표시', async () => {
    for (const [email, label] of [['p86uiview@example.com', '열람자'], ['p86uisite@example.com', '사업장']]) {
      page = await login(email, 'p8pass1234');
      await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 }); await page.waitForTimeout(800);
      ok(`${label}: 집계 점검 없음`, await tid('cc8-diag').count() === 0);
    }
    ok('사업장: 다른 사업장 이름 없음', !(await page.evaluate(() => document.body.innerText)).includes('화면 석산'));
    page = await login('admin@example.com', 'admin1234');
    await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 });
    ok('관리자: 집계 점검 있음', await tid('cc8-diag').count() === 1);
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
