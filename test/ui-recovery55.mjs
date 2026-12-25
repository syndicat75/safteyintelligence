// 5.5-R 장애 상황 화면 점검. 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 장애·실패 작업 카드 → 인터넷 끊김 중 저장(안내·입력 유지) → 다시 저장 1건 → 저장 전 브라우저 종료 후 임시 저장 복원 → 첨부 업로드 실패 안내.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3362;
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

let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const rec = (await api('POST', '/api/records', { type: 'task', force: true, data: { title: '[시험R] 첨부 대상 업무', status: '미착수', workKind: '기타' } })).body.record;
  // 실패 기록(가상): 수집 3회 연속 실패
  const src = (await api('POST', '/api/records', { type: 'source', force: true, data: { name: '[시험R] 가상 수집처', url: 'https://www.moel.go.kr/x', method: '직접 입력', active: true } })).body.record;
  for (let i = 1; i <= 3; i++) await fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents/collect_logs`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { source_id: { integerValue: String(src?.id || 0) }, at: { stringValue: `2026-12-0${i}T00:00:00.000Z` }, ok: { booleanValue: false }, message: { stringValue: '[시험] 응답 형식 변경' } } }) });
  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  await ctx.addInitScript(() => {
    window.__toasts = []; const seen = new WeakSet();
    new MutationObserver(() => { for (const t of document.querySelectorAll('.toast')) { if (!seen.has(t)) { seen.add(t); window.__toasts.push({ s: t.textContent, at: Date.now() }); } } }).observe(document, { childList: true, subtree: true });
  });
  const open = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); }); return p; };
  page = await open(); await page.goto(BASE); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
  await page.getByRole('button', { name: '로그인', exact: true }).last().click(); await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(1200);
  const count = async (title) => (await api('GET', '/api/bootstrap')).body.records.filter((r) => r.data.title === title).length;
  const openNew = async () => { await go('/tasks'); await page.locator('main.content button:has-text("+ 신규 등록")').first().click(); await page.locator('.modal').waitFor(); };
  const title = () => page.locator('.modal .modal-b input').first();

  await step('장애·실패 작업 카드: 반복 오류 경고·원인·시각', async () => {
    await go('/system'); await tid('incidents').waitFor({ timeout: 20000 }); await tid('incident-repeat').waitFor({ timeout: 20000 });
    const t = await tid('incidents').textContent();
    ok('가상 수집처·원인·연속 3회', /가상 수집처/.test(t) && /응답 형식 변경/.test(t) && /연속 3회/.test(t), t.slice(0, 200));
    await shot('recovery-incidents');
  });
  await step('인터넷이 끊긴 채 저장: 안내·입력 유지 → 다시 저장 1건', async () => {
    await openNew(); await title().fill('[시험R] 끊김 저장');
    await ctx.setOffline(true); await page.locator('.modal button:has-text("저장")').last().click();
    await page.locator('.modal .notice.danger').waitFor({ timeout: 20000 });
    ok('연결 안내 문구', /연결할 수 없습니다|네트워크/.test(await page.locator('.modal .notice.danger').textContent()));
    ok('입력 유지', (await title().inputValue()) === '[시험R] 끊김 저장');
    await ctx.setOffline(false); await page.locator('.modal button:has-text("저장")').last().click();
    await page.locator('.modal').waitFor({ state: 'detached', timeout: 20000 });
    ok('저장 1건만', (await count('[시험R] 끊김 저장')) === 1);
  });
  await step('저장 전에 화면을 닫아도 임시 저장 → 복원', async () => {
    await openNew(); await title().fill('[시험R] 닫힘 복원');
    await page.reload(); await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(1500);
    await openNew(); await page.locator('.modal button:has-text("복원")').click();
    ok('마지막 입력 복원', (await title().inputValue()) === '[시험R] 닫힘 복원');
    ok('저장하지 않았으므로 자료 없음', (await count('[시험R] 닫힘 복원')) === 0);
    await page.locator('.modal button:has-text("저장")').last().click(); await page.locator('.modal').waitFor({ state: 'detached', timeout: 20000 });
  });
  await step('첨부 업로드 실패: 안내 후 첨부 없음', async () => {
    await go(`/tasks/${rec.id}`); await page.waitForTimeout(1000);
    await page.route(`**://127.0.0.1:9199/**`, (r) => r.abort());
    await page.locator('.tabs button:has-text("첨부자료"), button:has-text("첨부자료")').first().click(); await page.waitForTimeout(500);
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    ok('실패 안내', await toast(/업로드|실패|연결|네트워크/, 90000), JSON.stringify(await toasts()));
    await page.unroute(`**://127.0.0.1:9199/**`);
    const files = (await api('GET', '/api/bootstrap')).body.files.filter((f) => Number(f.record_id) === rec.id);
    ok('첨부가 등록되지 않음', files.length === 0, JSON.stringify(files));
    // 인터넷이 끊긴 상태: 기다리지 않고 바로 안내
    await page.evaluate(() => { window.__toasts = []; });
    await ctx.setOffline(true);
    const t0 = Date.now();
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'test2.txt', mimeType: 'text/plain', buffer: Buffer.from('y') });
    ok('끊김 상태 업로드: 10초 안에 연결 안내', await toast(/인터넷 연결|연결을 확인|서버에 연결/, 10000), `${Date.now() - t0}ms ${JSON.stringify(await toasts())}`);
    await ctx.setOffline(false);
    // 연결 복구 후 다시 올리면 등록된다
    await page.evaluate(() => { window.__toasts = []; });
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'test3.txt', mimeType: 'text/plain', buffer: Buffer.from('z') });
    ok('연결 복구 후 다시 올리기 성공', await toast(/1개 파일이 업로드/, 30000), JSON.stringify(await toasts()));
    await shot('recovery-upload');
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
