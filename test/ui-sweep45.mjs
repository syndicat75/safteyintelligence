// 4.5-A·S·5-T 전수 화면 점검: 모든 등록 경로 × 해상도 7종(5-T에서 1440×900 추가)에서 화면 오류·빈 화면·가로 넘침·API 5xx·잘못된 경로를 찾는다.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-sweep45.mjs <캡처 폴더> [chromium|firefox|webkit]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pw = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '.';
const ENGINE = process.argv[3] || 'chromium';
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3341;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, CRON_SECRET: 'x', GEMINI_API_KEY: '', OPENAI_API_KEY: '', PORT: String(PORT) };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

// App.jsx 의 LIST_ROUTES 에서 경로를 읽는다(새 화면이 생기면 자동 포함)
const app = readFileSync(ROOT + 'client/src/App.jsx', 'utf8');
const block = app.slice(app.indexOf('const LIST_ROUTES'), app.indexOf('};', app.indexOf('const LIST_ROUTES')));
const routes = [...new Set([...block.matchAll(/'(\/[^']*)'\s*:/g)].map((m) => m[1]))];
const SIZES = [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]];
const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: true }) });
  const browser = await pw[ENGINE].launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const p = await ctx.newPage();
  await p.goto(BASE); await p.fill('#account-id', 'admin@example.com'); await p.fill('#account-password', 'admin1234');
  await p.getByRole('button', { name: '로그인', exact: true }).last().click();
  await p.waitForSelector('.dash-grid', { timeout: 30000 });
  const state = await ctx.storageState();
  await ctx.close();
  console.error(`경로 ${routes.length}개 × 해상도 ${SIZES.length}종 · ${ENGINE}`);
  for (const [w, h] of SIZES) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, storageState: state, isMobile: w < 500 && ENGINE !== 'firefox', hasTouch: w < 500 });
    const page = await c.newPage();
    const errs = []; const api5 = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await page.goto(BASE + '/'); await page.waitForTimeout(2500);
    let shot = 0;
    for (const route of routes) {
      errs.length = 0; api5.length = 0;
      await page.evaluate((to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); }, route);
      await page.waitForTimeout(700);
      const info = await page.evaluate(() => {
        const main = document.querySelector('main.content') || document.body;
        const over = [...main.querySelectorAll('*')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 2 && getComputedStyle(el).position !== 'fixed' && !el.closest('.table-wrap,[style*="overflow"],pre,.ai-bars'); }).slice(0, 3).map((el) => el.tagName + '.' + String(el.className).slice(0, 30) + (el.tagName === 'TABLE' ? `[${(el.closest('.card')?.querySelector('h2,h3')?.innerText || '').slice(0, 30)}|${(el.querySelector('th')?.innerText || '').slice(0, 20)}]` : ''));
        return { text: main.innerText.trim().length, notFound: /페이지를 찾을 수 없/.test(main.innerText), scroll: document.documentElement.scrollWidth > innerWidth + 1, over };
      });
      const name = `${w}×${h} ${route}`;
      ok(name, !errs.length && !api5.length && !info.notFound && info.text > 20 && !info.scroll,
        [errs[0], api5[0], info.notFound && '없는 경로', info.text <= 20 && '빈 화면', info.scroll && `가로 넘침 ${info.over.join(',')}`].filter(Boolean).join(' | '));
      if (info.scroll || errs.length) await page.screenshot({ path: `${OUT}/sweep-${w}-${String(++shot).padStart(2, '0')}.png` });
    }
    await c.close();
  }
  await browser.close();
} catch (e) { ok('실행', false, e.message); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
