// 5.5-M 업무 자료함 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 업무 '자료함' 탭 → 구분·검색 → 선택 ZIP·전체 내려받기(큰 파일 분리) → 진행이력 → 7종 해상도 → 사업장 계정(자기 자료만).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-bundle55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3358;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'bd55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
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
  const site = await mk('site', { name: '[평가M] A사업장' });
  const root = await mk('task', { title: '[평가M] 믹서트럭 승하차 추락 예방', status: '진행 중', workKind: '기타' });
  const child = await mk('task', { title: '[평가M] 발판 점검', parentTask: root.id, site: site.id, status: '미착수', workKind: '기타' });
  const reg = await mk('regdoc', { title: '[평가M] 사내 승하차 규정', security: '사내 한정' });
  const inc = await mk('incident', { title: '[평가M] 승하차 추락 사례(가상)' });
  for (const id of [reg.id, inc.id]) await api('POST', '/api/links', { a: root.id, b: id });
  // 저장소에 직접 올리고 등록(에뮬레이터)
  const up = async (rec, name, buf) => {
    const p = (await api('POST', '/api/files/prepare', { recordId: rec.id, files: [{ name, size: buf.length }] })).body.files[0];
    await fetch(`http://${ST}/v0/b/${PROJECT}.appspot.com/o?name=${encodeURIComponent(p.path)}`, { method: 'POST', headers: { Authorization: `Firebase ${TOKEN}`, 'Content-Type': 'text/plain' }, body: buf });
    await api('POST', '/api/files/commit', { recordId: rec.id, files: [{ id: p.id, path: p.path, name }] });
  };
  await up(reg, '규정.txt', Buffer.from('사내 규정'));
  await up(child, '점검.txt', Buffer.from('점검 1')); await up(child, '점검_v2.txt', Buffer.from('점검 2'));
  await up(root, '큰자료.txt', Buffer.alloc(4_500_000, 97));
  ok('시험 자료 준비(에뮬레이터·가상 자료)', (await api('GET', `/api/tasks/${root.id}/bundle`)).body.files.length === 4);
  await api('POST', '/api/users', { email: 'bd-site@example.com', name: '[평가M] 현장', password: 'bdsite123', role: 'site', siteIds: [site.id] });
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
  const openBundle = async (id) => { await go(`/tasks/${id}`); await page.locator('button:has-text("자료함")').first().click(); await tid('bundle').waitFor({ timeout: 20000 }); };
  const { unzipSync } = require('fflate');

  await step('자료함: 구분·파일 버전·초안 표시', async () => {
    await openBundle(root.id);
    ok('자료 5건(업무 2·규정·사례)', (await tid('bundle-item').count()) === 4, `${await tid('bundle-item').count()}`);
    ok('구분 제목', (await tid('bundle').locator('h4:has-text("사고사례·재해정보")').count()) === 1 && (await tid('bundle').locator('h4:has-text("업무보고·문서")').count()) === 1);
    ok('파일 버전 표시', (await tid('bundle').locator('text=/v2\\/2 최신/').count()) === 1);
    await shot('bd-list');
  });

  await step('검색·구분 거르기', async () => {
    await tid('bundle-q').fill('점검_v2'); ok('파일명 검색', (await tid('bundle-item').count()) === 1);
    await tid('bundle-q').fill(''); await tid('bundle-section').selectOption('incident'); ok('구분 거르기', (await tid('bundle-item').count()) === 1);
    await tid('bundle-section').selectOption('');
  });

  await step('선택 ZIP·전체 내려받기', async () => {
    await tid('bundle').locator('label:has-text("규정.txt") input').check();
    const z = await download(() => tid('bundle-zip').click());
    const names = Object.keys(unzipSync(new Uint8Array(z.buf)));
    ok('선택 ZIP: 파일 1 + 자료목록', names.length === 2 && names.some((n) => n.endsWith('/규정.txt')) && names.includes('자료목록.xlsx'), names.join(','));
    await page.waitForTimeout(800);
    const got = []; const on = (d) => got.push(d); page.on('download', on);
    await tid('bundle-all').click();
    ok('전체 내려받기 안내(큰 파일 분리)', await toast(/ZIP 1개를 내려받았습니다.*큰 파일 1개/, 30000), (await toasts()).join('|'));
    await page.waitForTimeout(1500); page.off('download', on);
    ok('ZIP 내려받음', got.some((d) => d.suggestedFilename().endsWith('.zip')), got.map((d) => d.suggestedFilename()).join(','));
  });

  await step('진행이력·직접 연결 버튼', async () => {
    await tid('bundle-history').locator('summary').click();
    ok('이력 표시', (await tid('bundle-history').locator('tbody tr').count()) >= 5);
    await btn('+ 자료 직접 연결').click(); ok('연결 창', (await page.locator('.modal input[placeholder="제목·내용으로 검색"]').count()) === 1);
    await btn('완료').click();
  });

  await step('해상도 7종 가로 넘침 없음', async () => {
    await openBundle(root.id);
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) bad.push(`${w}px +${over}`);
      if (w === 390) await shot('bd-390');
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });

  await step('사업장 계정: 자기 업무 자료만', async () => {
    const p = await login('bd-site@example.com', 'bdsite123'); const prev = page; page = p;
    await openBundle(child.id);
    ok('자기 업무 1건', (await tid('bundle-item').count()) === 1);
    const text = await tid('bundle').innerText();
    ok('사내 규정·상위 업무 안 보임', !text.includes('승하차 규정') && !text.includes('믹서트럭'));
    ok('직접 연결 버튼 없음', !(await btn('+ 자료 직접 연결').count()));
    await shot('bd-site');
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
