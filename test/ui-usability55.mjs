// 5.5-N 사용성 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 처음 안내·사용방법 → 빠른 업무·AI 질문 → 최근 본 자료 → 목록 조건·스크롤 복귀 → 저장 안 함 경고 → 키보드 → 7종 해상도 실제 캡처.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-usability55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3359;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'ux55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ } return { status: r.status, body: j }; };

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
const toasts = async () => page.evaluate(() => (window.__toasts || []).filter((x) => Date.now() - x.at < 8000).map((x) => x.s)).catch(() => []);
const toast = async (re, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if ((await toasts()).some((x) => re.test(x))) return true; await page.waitForTimeout(150); }
  return false;
};
const tid = (id) => page.locator(`[data-testid="${id}"]`);
const sel = (label) => page.locator(`label:has(> .label:text-is("${label}")) select`).first();
const input = (label) => page.locator(`label:has(> .label:text-is("${label}")) input, label:has(> .label:text-is("${label}")) textarea`).first();
const download = async (click) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), click()]); return { name: dl.suggestedFilename(), buf: readFileSync(await dl.path()) }; };
const btn = (name) => page.getByRole('button', { name, exact: true });
let browser; const ids = {};
const day = (n) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(Date.now() + n * 86400000));
const confirmOk = async () => { await btn('확인').click(); await page.waitForTimeout(500); };
const reportId = () => Number(page.url().match(/\/execreports\/(\d+)/)[1]);
const waitReport = async () => { await page.waitForURL(/\/execreports\/\d+/, { timeout: 30000 }); await page.locator('h4:has-text("보고 항목")').waitFor({ timeout: 20000 }); };
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const mk = async (type, data) => (await api('POST', '/api/records', { type, force: true, data })).body.record;
  for (let i = 1; i <= 30; i++) await mk('task', { title: `[평가N] 현장 점검 업무 ${String(i).padStart(2, '0')}`, status: '미착수', workKind: '기타' });
  const cert = await mk('criteria', { name: '[평가N] 심사기준(가상)', version: '2026' });
  ok('시험 자료 준비(에뮬레이터·가상 자료)', !!cert?.id);
  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    await ctx.addInitScript(() => {
      window.__toasts = []; const seen = new WeakSet();
      new MutationObserver(() => { for (const t of document.querySelectorAll('.toast')) { if (!seen.has(t)) { seen.add(t); window.__toasts.push({ s: t.textContent, at: Date.now() }); } } }).observe(document, { childList: true, subtree: true });
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234');

  await step('처음 안내와 화면별 사용방법', async () => {
    await go('/');
    await tid('first-guide').waitFor({ timeout: 10000 });
    await shot('ux-home-first');
    await tid('first-guide').getByRole('button', { name: '닫기' }).click();
    await page.reload(); await tid('dash-quick').waitFor({ timeout: 30000 });
    ok('닫은 안내는 다시 안 뜸', !(await tid('first-guide').count()));
    await go('/tasks'); await tid('help-btn').click();
    ok('업무 화면 사용방법', /자료함/.test(await tid('help-lines').innerText()));
    await page.keyboard.press('Escape'); ok('Esc 로 닫힘', !(await tid('help-lines').count()));
  });

  await step('빠른 업무 생성·AI 질문', async () => {
    await go('/'); await tid('dash-quick').getByRole('button', { name: '+ 업무 만들기' }).click();
    ok('업무 등록 창', (await page.locator('.modal h2:has-text("신규 등록")').count()) === 1);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await page.locator('input[aria-label="AI 질문"]').fill('추락 예방 업무'); await page.keyboard.press('Enter');
    await page.waitForURL(/\/assistant\?q=/, { timeout: 10000 }); ok('AI 업무비서로 질문 전달', true);
  });

  await step('목록 조건·스크롤 복귀, 최근 본 자료', async () => {
    await go('/tasks?q=%EC%A0%90%EA%B2%80'); await page.waitForTimeout(600);
    await page.evaluate(() => window.scrollTo(0, 500)); await page.waitForTimeout(200);
    const y = await page.evaluate(() => window.scrollY);
    const title = page.locator('.t-title[role="link"]').nth(14);
    await title.click(); await page.waitForURL(/\/tasks\/\d+/);
    await page.goBack(); await page.waitForTimeout(900);
    const y2 = await page.evaluate(() => window.scrollY);
    ok('뒤로 가기: 검색조건 유지', /q=/.test(page.url()));
    ok('뒤로 가기: 보던 위치 복원', y > 0 && Math.abs(y2 - y) < 80, `${y} → ${y2}`);
    await page.locator('.t-title[role="link"]').first().click(); await page.waitForURL(/\/tasks\/\d+/);
    await page.locator('.crumb a').first().click(); await page.waitForTimeout(500);
    ok('상세의 목록 링크도 검색조건 유지', /\/tasks\?q=/.test(page.url()), page.url());
    await go('/'); await tid('recent-docs').waitFor({ timeout: 10000 });
    ok('최근 본 자료 2건', (await tid('recent-docs').getByRole('button').count()) === 2);
  });

  await step('저장하지 않은 변경 경고', async () => {
    await go(`/criteria/${cert.id}`);
    await page.getByRole('button', { name: '+ 항목 추가' }).click();
    const asked = []; const on = (d) => { asked.push(d.message()); d.dismiss().catch(() => {}); }; page.on('dialog', on);
    await page.locator('.crumb a').first().click(); await page.waitForTimeout(500);
    ok('이동 전에 물음, 취소하면 머무름', asked.length >= 1 && page.url().includes(`/criteria/${cert.id}`), `${asked.length} ${page.url()}`);
    const n = asked.length; await page.goBack(); await page.waitForTimeout(600);
    ok('뒤로 가기도 물음', asked.length > n && page.url().includes(`/criteria/${cert.id}`), page.url());
    page.off('dialog', on);
    const yes = (d) => d.accept().catch(() => {}); page.on('dialog', yes);
    await page.locator('.crumb a').first().click(); await page.waitForTimeout(500);
    ok('확인하면 이동', !page.url().includes(`/criteria/${cert.id}`), page.url());
    page.off('dialog', yes);
  });

  await step('키보드: 메뉴 즐겨찾기', async () => {
    await go('/');
    const star = page.locator('.sidebar .nav-star').first(); await star.focus(); await page.keyboard.press('Enter');
    await tid('nav-fav').waitFor({ timeout: 5000 }); ok('Enter 로 즐겨찾기 추가', true);
  });

  await step('해상도 7종 실제 캡처·가로 넘침 없음', async () => {
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const [p, n] of [['/', 'home'], ['/tasks', 'tasks']]) {
        await go(p);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 1) bad.push(`${n} ${w}px +${over}`);
        if (OUT) await page.screenshot({ path: `${OUT}/ux-${n}-${w}.png` });
      }
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
