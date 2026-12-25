// 5.5-B 권한별 메뉴 점검: 사업장 담당자(site)·조회 전용(viewer) 계정으로 로그인해 사이드 메뉴의 모든 항목을 연다.
// 메뉴에 보이는데 열면 권한 거부(API 403)·'본사 담당자 전용' 안내·화면 오류가 나는 항목 = 권한에 맞지 않는 메뉴 노출.
// 함께 확인: 관리자 전용 주소를 직접 열었을 때 안내, 모바일(390×844) 가로 잘림.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-roles55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { MENU } from '../shared/schema.js';
import { menuVisible } from '../shared/menuAccess.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3348;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'roles55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;

const results = []; const fails = []; const report = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
// 거부 안내('보기 전용' 안내는 화면을 쓸 수 있으므로 거부로 보지 않음)
const DENY = /본사 담당자 전용|권한으로는 사용할 수 없는|조회 권한 없음|관리자만 (변경할|사용할|볼) 수 있|권한이 없습니다|볼 수 없습니다|권한이 필요|권한\([^)]*\)이 필요|관리자 전용 화면/;
const NOTFOUND = /자료를 찾을 수 없습니다|페이지를 찾을 수 없/;
const isDetail = (h) => /^\/[a-z-]+(\/[a-z-]+)?\/\d+/.test(h);
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: true }) });
  const TOKEN = await signIn('admin@example.com', 'admin1234');
  const api = async (m, u, b) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const boot = (await api('GET', '/api/bootstrap')).body;
  const site = (boot.records || []).find((r) => r.type === 'site');
  ok('시연 자료의 사업장 확인', !!site);
  for (const [email, role, extra] of [['roles55-site@example.com', 'site', { siteIds: [site.id] }], ['roles55-viewer@example.com', 'viewer', {}], ['roles55-user@example.com', 'user', {}]]) {
    const r = await api('POST', '/api/users', { email, name: `[역할55] ${role}`, password: 'roles5512', role, ...extra });
    ok(`${role} 계정 생성`, r.status === 200, JSON.stringify(r.body).slice(0, 120));
  }
  const browser = await chromium.launch();
  for (const role of ['site', 'viewer', 'user']) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page = await ctx.newPage();
    const errs = []; const denied = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && [401, 403].includes(r.status())) denied.push(`${r.status()} ${new URL(r.url()).pathname}`); if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) errs.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await page.goto(BASE); await page.fill('#account-id', `roles55-${role}@example.com`); await page.fill('#account-password', 'roles5512');
    await page.getByRole('button', { name: '로그인', exact: true }).last().click();
    await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(1500);
    const go = async (to) => { await page.evaluate((u) => { history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); }, to); await page.waitForTimeout(900); };
    // 화면 메뉴에 실제로 보이는 항목(사이드 메뉴의 모든 구역을 펼쳐서 수집)
    const shown = await page.evaluate(() => [...document.querySelectorAll('aside.sidebar .nav a.nav-item')].map((a) => a.getAttribute('href')));
    // 사이드 메뉴 전체 + 모바일 하단 메뉴(통합 검색·나의 업무)
    const items = [...MENU.flatMap((sec) => (sec.children || [{ label: sec.label, path: sec.path }]).map((c) => ({ ...c, sec: sec.label }))),
      { sec: '하단 메뉴', label: '검색', path: '/search' }, { sec: '하단 메뉴', label: '나의 업무', path: '/tasks?open=1' }]
      .filter((c) => !c.adminOnly && menuVisible(c.path, role));
    const bad = [];
    const links = new Map(); // 화면 안 링크 → 처음 발견한 화면
    const problemAt = async (to) => {
      errs.length = 0; denied.length = 0;
      await go(to);
      const text = await page.evaluate(() => (document.querySelector('main.content') || document.body).innerText);
      const deny = DENY.exec(text)?.[0];
      const hrefs = await page.evaluate(() => [...document.querySelectorAll('main.content a[href^="/"]')].map((a) => a.getAttribute('href')));
      for (const h of hrefs) if (!links.has(h)) links.set(h, to);
      const nf = NOTFOUND.exec(text)?.[0];
      return [denied[0], deny && `안내: ${deny}`, nf && `없음: ${nf}`, errs[0]].filter(Boolean).join(' | ');
    };
    for (const it of items) {
      const problem = await problemAt(it.path);
      if (problem) bad.push(`${it.sec} › ${it.label} (${it.path}) — ${problem}`);
    }
    report.push(`[${role}] 메뉴 ${items.length}개 중 권한 맞지 않음 ${bad.length}개`, ...bad.map((b) => `  · ${b}`));
    ok(`${role}: 보이는 메뉴는 모두 사용 가능(권한 거부·전용 안내·오류 없음)`, !bad.length, `${bad.length}개`);
    // 화면 안 링크(대시보드 위젯·바로가기·상세 링크)도 같은 기준: 누르면 거부되는 곳으로 보내지 않는지
    const visited = new Set(items.map((i) => i.path));
    const targets = [...links.keys()].filter((h) => !visited.has(h)).slice(0, 160);
    const badLinks = [];
    for (const h of targets) {
      // 목록 화면 링크는 메뉴와 같은 권한 규칙(숨긴 메뉴 = 이 계정이 쓸 수 없는 화면)으로도 판정
      const hidden = !isDetail(h) && !menuVisible(h, role) ? '메뉴 규칙상 이 계정이 쓸 수 없는 화면' : '';
      const problem = [hidden, await problemAt(h)].filter(Boolean).join(' | ');
      if (problem) badLinks.push(`${h} (${links.get(h)} 화면의 링크) — ${problem}`);
    }
    report.push(`[${role}] 화면 안 링크 ${targets.length}개 중 권한 맞지 않음 ${badLinks.length}개`, ...badLinks.map((b) => `  · ${b}`));
    ok(`${role}: 화면 안 링크도 권한에 맞음`, !badLinks.length, `${badLinks.length}개`);
    ok(`${role}: 사이드 메뉴가 권한 규칙과 일치`, shown.every((h) => menuVisible(h, role)), shown.filter((h) => !menuVisible(h, role)).slice(0, 5).join(', '));
    // 관리자 전용 주소 직접 열기 → 안내(빈 화면·오류 아님)
    errs.length = 0;
    await go('/settings?tab=users');
    const t2 = await page.evaluate(() => (document.querySelector('main.content') || document.body).innerText);
    ok(`${role}: 관리자 전용 화면 직접 접근 시 안내`, /관리자 전용/.test(t2) && !errs.length && !/사용자 추가|비밀번호 재설정/.test(t2), t2.slice(0, 80));
    // 모바일 가로 잘림
    await page.setViewportSize({ width: 390, height: 844 });
    const over = [];
    for (const p of ['/', '/tasks', '/calendar', '/notifications', '/info']) {
      if (!menuVisible(p, role)) continue;
      await go(p);
      const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      if (w.sw > w.iw + 2) over.push(`${p} ${w.sw}>${w.iw}`);
      if (OUT) await page.screenshot({ path: `${OUT}/${role}-${p.replace(/\W+/g, '_') || 'home'}-390.png` });
    }
    ok(`${role}: 모바일 390px 가로 잘림 없음`, !over.length, over.join(', '));
    await ctx.close();
  }
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(report.join('\n'));
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
