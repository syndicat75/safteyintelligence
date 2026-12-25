// 4.1 사내 화면 브라우저 점검(로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지)
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-company.mjs <캡처 폴더>
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '.';
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3321;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, CRON_SECRET: 'x', GEMINI_API_KEY: '', OPENAI_API_KEY: '', PORT: String(PORT) };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const res = []; const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${x ? ` — ${x}` : ''}`; res.push(l); console.error(l); };
try {
  // 예시(DEMO) 자료 포함 최초 설정 — 에뮬레이터 전용
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: true }) });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(BASE); await p.fill('#account-id', 'admin@example.com'); await p.fill('#account-password', 'admin1234');
  await p.getByRole('button', { name: '로그인', exact: true }).last().click();
  await p.waitForSelector('.dash-grid', { timeout: 20000 }); await p.waitForTimeout(1200);
  ok('대시보드 인사·바로가기', await p.locator('.dash-hello').isVisible());
  ok('메뉴 10그룹(7단계 AI 현장점검 추가)', (await p.locator('.nav > div > a.nav-item .nav-no').count()) === 10, String(await p.locator('.nav > div > a.nav-item .nav-no').count()));
  ok('관리자 요약 위젯', await p.getByText('관리자 요약 — 일반회원').isVisible());
  await p.screenshot({ path: `${OUT}/c01-dashboard.png` });
  const hasScroll = async () => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok('1366px 가로 스크롤 없음', !(await hasScroll()));
  // 메뉴 검색
  await p.fill('input[aria-label="메뉴 검색"]', '모의심사'); await p.waitForTimeout(200);
  ok('메뉴 검색', await p.locator('[data-testid="nav-found"] a').first().isVisible());
  await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  ok('메뉴 검색 Enter 이동', p.url().endsWith('/mocks'));
  // 옛 주소 유지
  for (const u of ['/guardians', '/certs/hub', '/docs/hub', '/execreports', '/ppts', '/settings?tab=usage']) { await p.goto(BASE + u); await p.waitForTimeout(500); ok(`옛 주소 ${u}`, !(await p.getByText(/페이지를 찾을 수 없/).count())); }
  // 위젯 설정
  await p.goto(BASE + '/'); await p.waitForSelector('.dash-grid'); await p.getByRole('button', { name: '위젯 설정' }).click();
  await p.locator('[data-testid="widget-settings"] label', { hasText: '등록 정보·업무 현황 지표' }).locator('input').uncheck();
  await p.getByRole('button', { name: '최근 등록된 산업안전보건 정보 위로' }).click();
  ok('위젯 숨김', !(await p.locator('[data-widget="kpi"]').count()));
  await p.reload(); await p.waitForSelector('.dash-grid'); await p.waitForTimeout(500);
  ok('위젯 설정 저장 유지', !(await p.locator('[data-widget="kpi"]').count()));
  await p.getByRole('button', { name: '위젯 설정' }).click(); await p.screenshot({ path: `${OUT}/c02-widget-settings.png` });
  await p.getByRole('button', { name: '기본 구성 복원' }).click(); ok('기본 구성 복원', (await p.locator('[data-widget="kpi"]').count()) === 1);
  // 화면 설정
  await p.getByRole('button', { name: '화면 설정' }).click();
  await p.getByRole('radio', { name: '다크', exact: true }).click(); await p.getByRole('radio', { name: '크게', exact: true }).click(); await p.getByRole('radio', { name: '아이콘만', exact: true }).click();
  ok('다크 모드', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  ok('글자 크게', (await p.evaluate(() => document.documentElement.dataset.fs)) === 'lg');
  ok('메뉴 접기', await p.locator('.app.collapsed').count() === 1);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok('글자 크게 시 가로 스크롤 없음', !(await hasScroll()));
  await p.screenshot({ path: `${OUT}/c03-dark-large-collapsed.png` });
  await p.reload(); await p.waitForSelector('.dash-grid');
  ok('화면 설정 유지(새로고침)', (await p.evaluate(() => document.documentElement.dataset.fs)) === 'lg' && (await p.locator('.app.collapsed').count()) === 1);
  await p.getByRole('button', { name: '화면 설정' }).click(); await p.getByRole('radio', { name: '라이트', exact: true }).click(); await p.getByRole('radio', { name: '보통', exact: true }).click(); await p.getByRole('radio', { name: '펼침', exact: true }).click();
  for (const w of [1024, 1440, 1920]) { await p.setViewportSize({ width: w, height: 860 }); await p.goto(BASE + '/info'); await p.waitForTimeout(700); ok(`${w}px 정보목록 가로 스크롤 없음`, !(await hasScroll())); }
  await p.goto(BASE + '/members-admin'); await p.waitForTimeout(800); await p.screenshot({ path: `${OUT}/c04-members-admin-1920.png` });
  // 모바일
  const m = await browser.newContext({ ...devices['Pixel 5'], storageState: await ctx.storageState() }); const mp = await m.newPage();
  mp.on('pageerror', (e) => errors.push(`mobile: ${e.message}`));
  await mp.goto(BASE + '/'); await mp.waitForSelector('.dash-grid', { timeout: 20000 }); await mp.waitForTimeout(800);
  ok('모바일 하단 메뉴', await mp.locator('.bottom-nav').isVisible());
  ok('모바일 가로 스크롤 없음', !(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
  await mp.screenshot({ path: `${OUT}/c05-mobile-dashboard.png` });
  await mp.getByRole('button', { name: '전체 메뉴' }).click(); await mp.waitForTimeout(400);
  ok('모바일 전체 메뉴 열기', await mp.locator('.app.mobile-open').count() === 1);
  await mp.screenshot({ path: `${OUT}/c06-mobile-menu.png` });
  for (const w of [360, 390, 412]) { await mp.setViewportSize({ width: w, height: 800 }); for (const u of ['/', '/info', '/tasks']) { await mp.goto(BASE + u); await mp.waitForTimeout(600); const wide = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 ? [...document.querySelectorAll('.content *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 4).map((e) => `${e.tagName}.${e.className}`).join(' ') : ''); ok(`${w}px ${u} 가로 스크롤 없음`, !wide, wide); } }
  ok('브라우저 오류 없음', !errors.length, errors.slice(0, 4).join(' | '));
  await browser.close();
} catch (e) { res.push(`ERROR ${e.stack}`); } finally { proc.kill(); }
console.log(res.join('\n'));
