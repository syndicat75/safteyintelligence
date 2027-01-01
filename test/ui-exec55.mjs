// 5.5-K 경영진 보고 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 보고 종류 16·외부 동향 → 이전 보고 비교·신규 강조·원본 바로가기 → 미리보기·PDF/Excel/PPTX → 확정·개정 사유·개정 이력 → 7종 해상도 → 조회 전용.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-exec55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3356;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'ex55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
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
  const older = await api('POST', '/api/execreports', { kind: '중대재해 특별보고', from: day(-40), to: day(-31), title: '[평가K] 이전 특별보고' });
  const inc = (await api('POST', '/api/records', { type: 'incident', force: true, data: { title: '[평가K] 컨베이어 끼임 사망 사고(가상)', occurredAt: day(-1), industries: ['레미콘'], accidentType: '끼임', damage: '사망 1명' } })).body.record;
  await api('POST', '/api/records', { type: 'task', force: true, data: { title: '[평가K] 방호덮개 보수', dueAt: day(-2), status: '진행 중', workKind: '기타' } });
  ok('시험 자료 준비(에뮬레이터·가상 자료)', older.status === 200 && !!inc?.id);
  await api('POST', '/api/users', { email: 'ex-viewer@example.com', name: '[평가K] 조회자', password: 'exview123', role: 'viewer' });
  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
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

  await step('만들기 화면: 보고 종류 16종·외부 동향 선택·특별보고 만들기', async () => {
    await go('/execreport/new'); await btn('중대재해 특별보고').waitFor({ timeout: 15000 });
    ok('보고서 종류 21(8-M 5종 추가)', (await page.locator('.label:has-text("보고서 종류(21)")').count()) === 1);
    for (const k of ['일일 업무보고', '업무 추진현황 보고', '경영진 1페이지 요약']) ok(`종류 ${k}`, !!(await btn(k).count()));
    ok('외부 동향 선택', !!(await tid('exec-external').count()));
    await btn('중대재해 특별보고').click();
    await input('보고 기간 시작').fill(day(-7)); await input('보고 기간 끝').fill(day(0));
    await page.locator('.card button:text-is("보고서 만들기")').click(); await waitReport(); ids.cur = reportId();
    await shot('ex-special');
  });

  await step('이전 보고 비교·신규 강조·원본 바로가기', async () => {
    ok('비교 대상 안내', (await page.locator('text=/비교 대상: EXR-/').count()) > 0);
    ok('신규 행 강조', (await page.locator('tr[data-new="1"]').count()) > 0);
    const link = tid('exec-source-link').first(); ok('원본 링크', (await link.count()) > 0);
    await page.locator('[data-testid="exec-source-link"]:text-is("' + inc.code + '")').first().click();
    await page.waitForURL(new RegExp(`/incidents/${inc.id}`), { timeout: 15000 }); ok('사고 원본 화면으로 이동', true);
    await go(`/execreports/${ids.cur}`); await waitReport();
  });

  await step('미리보기·출력: 상세 강조 표·A4 PDF·Excel·PPTX', async () => {
    await btn('미리보기·출력').click();
    await btn('상세 보고서').click(); await page.waitForTimeout(600);
    ok('상세 미리보기 근거자료', (await page.locator('.report-doc h3:has-text("근거자료 및 출처")').count()) === 1);
    ok('상세 미리보기 강조', (await page.locator('.report-doc tr[data-new="1"]').count()) > 0);
    await shot('ex-detail');
    for (const [label, ext] of [['PDF', 'pdf'], ['Excel', 'xlsx'], ['PPTX', 'pptx']]) { const f = await download(() => btn(label).click()); ok(`${label} 내려받기`, f.name.endsWith(`.${ext}`) && f.buf.length > 2000, `${f.name} ${f.buf.length}`); }
    await btn('A4 1쪽 핵심 요약').click(); await page.waitForTimeout(400);
    ok('A4 요약에 경영진 확인 필요', (await page.locator('.report-doc h3:has-text("경영진 확인 필요")').count()) === 1);
    const a4 = await download(() => btn('PDF').click()); ok('A4 PDF', a4.buf.slice(0, 4).toString() === '%PDF');
    await btn('내용 편집·집계').click();
  });

  await step('확정 → 개정 사유 → 새 판 → 개정 이력', async () => {
    await btn('확정').click(); await confirmOk(); await confirmOk();
    ok('확정 표시', await toast(/확정했습니다/, 20000));
    await tid('exec-reason').waitFor({ timeout: 15000 }); await tid('exec-reason').fill('의견 보완');
    await btn('새 판 만들기').click();
    await page.waitForURL((u) => /\/execreports\/\d+/.test(u.pathname) && !u.pathname.endsWith(`/${ids.cur}`), { timeout: 30000 });
    await tid('exec-history').waitFor({ timeout: 20000 }); await tid('exec-history').locator('summary').click();
    ok('개정 이력 2판·사유', (await tid('exec-history').innerText()).includes('의견 보완') && (await tid('exec-history').locator('tbody tr').count()) === 2);
    ids.v2 = reportId(); await shot('ex-history');
  });

  await step('외부 동향 중심 보고', async () => {
    await go('/execreport/new'); await tid('exec-external').waitFor({ timeout: 15000 }); await tid('exec-external').check();
    await page.locator('.card button:text-is("보고서 만들기")').click(); await waitReport(); ids.ext = reportId();
    ok('사내 업무 항목 없음', (await page.locator('b:has-text("기한 초과·지연 업무")').count()) === 0 && (await page.locator('b:has-text("재해사례 동향")').count()) > 0);
  });

  await step('해상도 7종 가로 넘침 없음', async () => {
    const bad = [];
    for (const path of ['/execreport/new', `/execreports/${ids.cur}`, `/execreports/${ids.v2}`, '/execreports', '/execreport/items']) {
      await go(path); await page.waitForTimeout(1200);
      for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 1) bad.push(`${path} ${w}px +${over}`);
        if (w === 390) await shot(`ex-390-${path.replace(/\W+/g, '_')}`);
      }
      await page.setViewportSize({ width: 1366, height: 860 });
    }
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });

  await step('조회 전용 계정', async () => {
    const p = await login('ex-viewer@example.com', 'exview123'); const prev = page; page = p;
    await go('/execreport/new'); await page.waitForTimeout(800);
    ok('편집 권한 안내', (await page.locator('text=/편집 권한/').count()) > 0 && !(await page.locator('.card button:text-is("보고서 만들기")').count()));
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
