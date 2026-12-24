// 5.5-L 문서 검토·교정 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 목록·등록 → 첨부(DOCX) → 검토 → 고르기·수정안 편집 → 수정본 생성·내려받기(원본 유지)·검토표 → 민감 → 7종 해상도 → 조회 전용.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-docreview55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3357;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'dr55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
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
  await api('POST', '/api/users', { email: 'dr-viewer@example.com', name: '[평가L] 조회자', password: 'drview123', role: 'viewer' });
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = require('docx');
  const P = (t, o = {}) => new Paragraph({ children: [new TextRun({ text: t, ...o })] });
  const docx = await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph({ text: '[예시] 안전보건 실시계획서', heading: HeadingLevel.HEADING_1 }),
    P('목적: 컨베이어 끼임 사고 예방', { bold: true }), P('대상: 생산 1팀, 일정: 2026. 12. 24.(월)'),
    P('위험성 평가는 몇일 안에 실시 할수 있다.'), P('점검 인원 12 × 3 = 35 명'),
  ] }] }));
  const path = `${OUT || '/tmp/claude-0/s/470261109046/scratchpad/l'}/[예시]_실시계획서.docx`;
  writeFileSync(path, docx);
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
  const panel = () => tid('docreview');

  await step('목록 → 신규 등록', async () => {
    await go('/docreviews'); await page.locator('h1:has-text("AI 문서 검토·교정")').waitFor({ timeout: 15000 });
    await btn('+ 신규 등록').click();
    const field = (label) => page.locator(`.form-grid > div:has(> label.label:has-text("${label}"))`).first();
    await field('검토명').locator('input').fill('[평가L] 실시계획서 검토'); await field('문서 종류').locator('select').selectOption('실시계획서');
    await page.getByRole('button', { name: /^(저장|등록)$/ }).last().click();
    await page.waitForTimeout(1500);
    const r = (await api('GET', '/api/bootstrap')).body.records.find((x) => x.type === 'docreview'); ids.rec = r?.id;
    ok('검토 건 저장', !!r);
    await go(`/docreviews/${ids.rec}`); await panel().waitFor({ timeout: 15000 });
    ok('첨부 없으면 안내', (await panel().locator('text=검토할 첨부파일이 없습니다').count()) === 1);
  });

  await step('첨부 → 검토', async () => {
    await page.locator('button:has-text("첨부자료")').first().click();
    await page.locator('input[type="file"]').first().setInputFiles(path);
    await tid('dr-run').waitFor({ timeout: 30000 });
    ok('AI 미연동 안내·AI 선택 불가', (await tid('dr-ai').isDisabled()) && (await panel().locator('text=/AI 사용 불가/').count()) === 1);
    await tid('dr-run').click(); await tid('dr-summary').waitFor({ timeout: 30000 });
    ok('규칙 검사 표시', (await tid('dr-summary').innerText()).includes('규칙 검사만(AI 미사용)'));
    ok('발견 항목', (await tid('dr-item').count()) >= 4, `${await tid('dr-item').count()}`);
    await tid('dr-coverage').locator('summary').click();
    ok('검사 범위 14', (await tid('dr-coverage').locator('tbody tr').count()) === 14);
    await shot('dr-result');
  });

  await step('분류 거르기 → 고르기·수정안 편집 → 수정본', async () => {
    await tid('dr-filter').selectOption('계산 오류');
    ok('계산 오류는 직접 수정', (await tid('dr-item').count()) === 1 && (await tid('dr-item').locator('input[type="checkbox"]').count()) === 0);
    await tid('dr-filter').selectOption('');
    ok('고르기 전 수정본 버튼 비활성', await tid('dr-apply').isDisabled());
    const row = tid('dr-item').filter({ hasText: "'몇일' 표기" }).first();
    await row.locator('input[type="checkbox"]').check();
    await row.locator('input.input').fill('며칠');
    await tid('dr-filter').selectOption('전문용어');
    await tid('dr-item').first().locator('input[type="checkbox"]').check();
    await tid('dr-filter').selectOption('');
    await tid('dr-apply').click();
    ok('수정본 안내', await toast(/수정본을 만들었습니다.*2건 반영/, 30000), (await toasts()).join('|'));
    await tid('dr-versions').waitFor({ timeout: 15000 });
    await page.locator('button:has-text("첨부자료")').first().click(); await page.waitForTimeout(500);
    ok('원본·수정본 모두 첨부', (await page.locator('text=[예시]_실시계획서.docx').count()) > 0 && (await page.locator('text=_수정본_v1.docx').count()) > 0);
    const rec = (await api('GET', '/api/bootstrap')).body;
    const files = rec.files.filter((f) => f.record_id === ids.rec);
    const text = async (f) => { await api('POST', `/api/files/${f.id}/extract`, {}); return (await api('GET', `/api/files/${f.id}/text`)).body.units.map((u) => u.text).join('\n'); };
    const orig = await text(files.find((f) => !f.original_name.includes('_수정본')));
    const rev = await text(files.find((f) => f.original_name.includes('_수정본')));
    ok('원본 그대로', orig.includes('몇일') && orig.includes('위험성 평가'));
    ok('고른 것만 반영', rev.includes('며칠') && rev.includes('위험성평가는') && rev.includes('할수'), rev);
    await shot('dr-applied');
  });

  await step('검토표 내려받기', async () => {
    const f = await download(() => tid('dr-report').click());
    ok('검토표 xlsx', f.name.endsWith('_검토표.xlsx') && f.buf.length > 3000, `${f.name} ${f.buf.length}`);
  });

  await step('민감 문서·메뉴', async () => {
    const r = await api('POST', '/api/records', { type: 'docreview', force: true, data: { title: '[평가L] 민감', security: '민감(AI 전송 안 함)' } });
    await page.reload(); await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(1200);
    await go(`/docreviews/${r.body.record.id}`); await panel().waitFor({ timeout: 15000 });
    ok('민감 안내', (await panel().locator("text=/'민감' 문서는 AI로 보내지 않습니다/").count()) === 1);
    ok('메뉴에 문서 검토', (await page.locator('a[href="/docreviews"]').count()) > 0);
  });

  await step('해상도 7종 가로 넘침 없음', async () => {
    const bad = [];
    for (const to of ['/docreviews', `/docreviews/${ids.rec}`]) {
      await go(to); await page.waitForTimeout(1200);
      for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 1) bad.push(`${to} ${w}px +${over}`);
        if (w === 390) await shot(`dr-390-${to.replace(/\W+/g, '_')}`);
      }
      await page.setViewportSize({ width: 1366, height: 860 });
    }
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });

  await step('조회 전용 계정', async () => {
    const p = await login('dr-viewer@example.com', 'drview123'); const prev = page; page = p;
    await go(`/docreviews/${ids.rec}`); await tid('dr-summary').waitFor({ timeout: 15000 });
    ok('실행·수정 버튼 없음', !(await tid('dr-run').count()) && !(await tid('dr-apply').count()) && !(await tid('dr-item').locator('input[type="checkbox"]').count()));
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
