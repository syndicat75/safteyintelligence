// 8.5단계 화면 점검(브라우저): [3차] 다크 모드 가독성 · [2차] 메인 대시보드 서버 집계·연결 실패 시 브라우저 계산 · [1차] G1 법령 진행 단계 직접 지정·해제 · L1 업무지시 담당자별 처리현황·제출 첨부 묶음(사업장 선택·내려받기) ·
// P1 내 화면에 다른 구성 위젯 추가·빼기 · 해상도별 가로 넘침. AI 호출 없음. 자료는 모두 [시험85] 가상 자료.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-refine85.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { unzipSync } from 'fflate';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const jpeg = require('jpeg-js');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3400;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cc85ui1', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  const mk = async (type, data, tok = TOKEN) => { const r = await api('POST', '/api/records', { type, force: true, data }, tok); if (!r.body?.record) throw new Error(JSON.stringify(r.body)); return r.body.record; };
  const A = (await mk('site', { name: '[시험85] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험85] 가상 석산 사업장', industry: '석산' })).id;
  for (const [email, role, siteIds] of [['p85uiuser@example.com', 'user'], ['p85uisite@example.com', 'site', [A]], ['p85uisiteb@example.com', 'site', [B]]]) await api('POST', '/api/users', { email, name: `[시험85] ${role}`, password: 'p85pass1234', role, siteIds });
  const USER = await signIn('p85uiuser@example.com', 'p85pass1234'); const SA = await signIn('p85uisite@example.com', 'p85pass1234'); const SB = await signIn('p85uisiteb@example.com', 'p85pass1234');
  const uid = (await api('GET', '/api/users')).body.users.find((u) => u.email === 'p85uiuser@example.com').id;
  const attach = async (recordId, name, text, tok) => {
    const p = (await api('POST', '/api/files/prepare', { recordId, files: [{ name, size: Buffer.byteLength(text) }] }, tok)).body.files[0];
    await fetch(`http://${ST}/v0/b/${PROJECT}.appspot.com/o?name=${encodeURIComponent(p.path)}`, { method: 'POST', headers: { 'Content-Type': 'text/plain', Authorization: `Firebase ${tok}` }, body: text });
    await api('POST', '/api/files/commit', { recordId, files: [{ id: p.id, path: p.path, name }] }, tok); return p.id;
  };
  const L = await mk('law_change', { title: '[시험85] 가상 시행규칙 개정안', lawStatus: '입법예고', draftState: '정식 등록(담당자 확인)' });
  const O = await mk('task', { title: '[시험85] 동절기 점검표 제출', orderKind: '자료제출 요청', dueAt: addDays(today, 5) }, USER);
  const kids = (await api('POST', `/api/tasks/${O.id}/assign`, { mode: 'manual', siteIds: [A, B] }, USER)).body.created;
  const recs = (await api('GET', '/api/records/sync')).body.records; const kA = kids.find((id) => Number(recs.find((x) => x.id === id).data.site) === A); const kB = kids.find((id) => id !== kA);
  await api('PATCH', `/api/records/${kA}`, { data: { assignee: uid } });
  const fA = await attach(kA, '점검표_A.txt', '[시험85] A 점검표', SA);
  await api('POST', `/api/tasks/${kA}/flow`, { to: '접수' }, SA); await api('POST', `/api/tasks/${kA}/flow`, { to: '조치결과 제출', result: '[시험85] 제출', fileIds: [fA] }, SA);
  await attach(kB, '점검표_B.txt', '[시험85] B 점검표', SB);

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  let ctx;
  const login = async (email, pw, vp = { width: 1366, height: 860 }) => {
    ctx = await browser.newContext({ viewport: vp, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('p85uiuser@example.com', 'p85pass1234');

  await step('2차 메인 대시보드 서버 집계·실패 시 브라우저 계산', async () => {
    const kpis = async () => page.evaluate(() => [...document.querySelectorAll('.kpis .kpi')].map((e) => `${e.querySelector('.k')?.innerText}=${e.querySelector('.v')?.innerText}`));
    await go('/'); await tid('dash-source').waitFor({ timeout: 30000 }); await page.waitForFunction(() => /서버 집계/.test(document.querySelector('[data-testid="dash-source"]')?.innerText || ''), null, { timeout: 15000 });
    const k1 = await kpis();
    ok('지표 출처 표시(서버 집계)', /서버 집계 · .*기준/.test(await tid('dash-source').innerText()), await tid('dash-source').innerText());
    ok('핵심 지표 카드 표시', k1.length >= 6, k1.join(','));
    const b1 = await page.locator('main.content').innerText();
    ok('오늘 처리 업무·사업장 이행현황 표시', b1.includes('오늘 처리해야 할 업무') && b1.includes('[시험85] 가상 레미콘 사업장'));
    await shot('p85-dash-server');
    await page.route('**/api/cc8/dash*', (r) => r.fulfill({ status: 500, body: '{"error":"x"}', contentType: 'application/json' }));
    errs.length = 0; const n5 = api5.length;
    await page.reload(); await page.waitForSelector('main.content'); await page.waitForFunction(() => /브라우저 계산/.test(document.querySelector('[data-testid="dash-source"]')?.innerText || ''), null, { timeout: 30000 });
    api5.length = n5; // 일부러 만든 500 응답은 오류로 세지 않음
    ok('연결 실패 → 브라우저 계산 안내', /연결 실패/.test(await tid('dash-source').innerText()));
    const k2 = await kpis();
    ok('서버 집계와 브라우저 계산의 지표 같음', JSON.stringify(k1) === JSON.stringify(k2), `${k1.join(',')} | ${k2.join(',')}`);
    await page.unroute('**/api/cc8/dash*');
    await page.selectOption('select[aria-label="기간 선택"]', '30d'); await page.waitForFunction(() => /서버 집계/.test(document.querySelector('[data-testid="dash-source"]')?.innerText || ''), null, { timeout: 15000 });
    ok('기간 바꾸면 다시 서버 집계', /서버 집계/.test(await tid('dash-source').innerText()));
    await overflow('p85-dash');
  });

  await step('G1 법령 진행 단계 직접 지정', async () => {
    await go('/command?tab=trends&view=law'); await tid('cc8-law').waitFor({ timeout: 30000 });
    await tid('cc8-lawview-reviewWait').click(); await tid(`cc8-lawopen-${L.id}`).click(); await tid('cc8-lawstage').waitFor({ timeout: 15000 });
    ok('자동 분류 표시', (await tid('cc8-lawstage').innerText()).includes('입법예고') && (await tid('cc8-lawstage').innerText()).includes('자동 분류'));
    await tid('cc8-lawstage-select').selectOption('심의 및 검토');
    await tid('cc8-lawstage-save').click(); await tid('cc8-lawstage-msg').waitFor({ timeout: 10000 });
    ok('근거 없이 저장하면 안내', /근거/.test(await tid('cc8-lawstage-msg').innerText()), await tid('cc8-lawstage-msg').innerText());
    await tid('cc8-lawstage-note').fill('[시험85] 규제심사 진행 공고'); await tid('cc8-lawstage-save').click(); await page.waitForTimeout(1500);
    ok('목록에 담당자 지정 표시', await tid(`cc8-lawstage-manual-${L.id}`).count() === 1);
    ok('상세에 지정자·근거 표시', /담당자 지정.*근거: \[시험85\] 규제심사/.test(await tid('cc8-lawstage').innerText()), await tid('cc8-lawstage').innerText());
    ok('단계 집계 반영', (await tid('cc8-law').innerText()).includes('심의 및 검토 1'));
    await shot('p85-law-stage');
    await overflow('p85-law');
    await tid('cc8-lawstage-clear').click(); await page.waitForTimeout(1500);
    ok('지정 지우기 → 자동 분류', await tid(`cc8-lawstage-manual-${L.id}`).count() === 0 && (await tid('cc8-lawstage').innerText()).includes('자동 분류'));
  });

  await step('L1 업무지시 담당자별·첨부 묶음', async () => {
    await go('/command?tab=today&w=orders'); await tid('cc8-orders').waitFor({ timeout: 30000 }); await tid('cc8-orders-assignee').waitFor({ timeout: 15000 });
    const t = await tid('cc8-orders-assignee').innerText();
    ok('목록에 담당자별 처리현황', t.includes('[시험85] user') && t.includes('담당자 미지정'), t.slice(0, 200));
    await go(`/command?tab=today&w=orders&order=${O.id}`); await tid('cc8-order').waitFor({ timeout: 30000 });
    ok('사업장 행에 담당자 열', (await tid('cc8-order').innerText()).includes('[시험85] user') && (await tid('cc8-order').innerText()).includes('미지정'));
    ok('지시 안 담당자별 표', await tid('cc8-order-assignee').count() === 1);
    await tid('cc8-order-files').click(); await tid('cc8-order-filebox').waitFor({ timeout: 15000 });
    const fb = await tid('cc8-order-filebox').innerText();
    ok('첨부 목록(2개·제출 판)', /2개/.test(fb) && fb.includes('제출 1판'), fb.slice(0, 200));
    let dl = await download(() => tid('cc8-order-files-zip').click());
    let names = Object.keys(unzipSync(new Uint8Array(dl.buf)));
    ok('전체 묶음 내려받기', /제출자료\.zip$/.test(dl.name) && names.includes('처리현황.xlsx') && names.filter((n) => n.endsWith('.txt')).length === 2, `${dl.name} ${names.join(',')}`);
    await tid('cc8-order-files-site').selectOption('[시험85] 가상 석산 사업장'); await page.waitForTimeout(300);
    ok('사업장 선택 시 개수 변경', /1개 묶어 받기/.test(await tid('cc8-order-files-zip').innerText()));
    dl = await download(() => tid('cc8-order-files-zip').click()); names = Object.keys(unzipSync(new Uint8Array(dl.buf)));
    ok('선택 사업장만 묶음', dl.name.includes('석산') && names.filter((n) => n.endsWith('.txt')).length === 1 && names.some((n) => n.includes('석산')), names.join(','));
    ok('크기 초과 안내 없음(작은 파일)', await tid('cc8-order-files-over').count() === 0);
    await shot('p85-order-files');
    await overflow('p85-order');
  });

  await step('P1 다른 구성 위젯 추가·빼기', async () => {
    await go('/command'); await tid('cc8-my').waitFor({ timeout: 30000 });
    ok('처음에는 KPI 위젯 없음(본사 구성)', await tid('cc8-w-kpi').count() === 0);
    await tid('cc8-my-edit').click(); await tid('cc8-my-form').waitFor();
    const opts = await tid('cc8-my-add-extra').locator('option').allInnerTexts();
    ok('추가 후보에 경영진 위젯·관리자 전용 없음', opts.includes('KPI') && !opts.includes('시스템 상태'), opts.join(','));
    await tid('cc8-my-add-extra').selectOption('kpi'); await page.waitForTimeout(300);
    ok('설정 목록에 (다른 구성) 표시', (await tid('cc8-my-wd-kpi').innerText()).includes('다른 구성'));
    await tid('cc8-my-save').click(); await tid('cc8-w-kpi').waitFor({ timeout: 20000 });
    ok('저장 후 KPI 위젯 표시', await tid('cc8-w-kpi').count() === 1);
    await page.reload(); await page.waitForSelector('main.content'); await tid('cc8-w-kpi').waitFor({ timeout: 30000 });
    ok('새로고침 후에도 유지(계정 저장)', await tid('cc8-w-kpi').count() === 1);
    await shot('p85-my-extra');
    await tid('cc8-my-edit').click(); await tid('cc8-my-drop-kpi').click(); await tid('cc8-my-save').click(); await page.waitForTimeout(2500);
    ok('빼기 후 사라짐', await tid('cc8-w-kpi').count() === 0);
  });

  await step('3차 다크 모드 가독성(대시보드 출처·법령 지정 배지·첨부 목록·담당자별 표)', async () => {
    // 글자색과 실제 배경색(투명이면 부모로 올라감)의 명암비 — 4.5 이상이면 읽기 쉬움(WCAG AA)
    const ratio = (sel) => page.evaluate((q) => {
      const el = document.querySelector(q); if (!el) return null;
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
      const bgOf = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0.5) return c; } return [255, 255, 255]; };
      const L = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const a = L(rgb(getComputedStyle(el).color)), b = L(bgOf(el)); return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10;
    }, sel);
    await page.evaluate(() => { localStorage.setItem('si:theme', 'dark'); dispatchEvent(new Event('si:theme')); });
    await go('/'); await page.waitForFunction(() => /서버 집계/.test(document.querySelector('[data-testid="dash-source"]')?.innerText || ''), null, { timeout: 30000 });
    ok('다크 테마 적용', await page.evaluate(() => document.documentElement.dataset.theme) === 'dark');
    let c = await ratio('[data-testid="dash-source"]'); ok('다크: 대시보드 출처 표시 읽힘', c >= 4.5, String(c));
    c = await ratio('.kpis .kpi .v'); ok('다크: 지표 숫자 읽힘', c >= 4.5, String(c));
    await shot('p85-dark-dash'); await overflow('p85-dark-dash');
    await go('/command?tab=trends&view=law'); await tid('cc8-law').waitFor({ timeout: 30000 });
    await tid('cc8-lawview-reviewWait').click(); await tid(`cc8-lawopen-${L.id}`).click(); await tid('cc8-lawstage').waitFor({ timeout: 15000 });
    await tid('cc8-lawstage-select').selectOption('심의 및 검토'); await tid('cc8-lawstage-note').fill('[시험85] 다크 모드 확인'); await tid('cc8-lawstage-save').click();
    await tid(`cc8-lawstage-manual-${L.id}`).waitFor({ timeout: 15000 });
    c = await ratio(`[data-testid="cc8-lawstage-manual-${L.id}"]`); ok('다크: 법령 목록 지정 배지 읽힘', c >= 4.5, String(c));
    c = await ratio('[data-testid="cc8-lawstage"]'); ok('다크: 단계 지정 상자 읽힘', c >= 4.5, String(c));
    // 좁은 화면: 단계 지정 버튼이 가로 스크롤 없이 화면 안에 보임
    for (const [w, h] of [[390, 844], [360, 800], [768, 1024]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const bx = await tid('cc8-lawstage-save').boundingBox();
      ok(`${w}px: 단계 지정 버튼이 화면 안`, !!bx && bx.x >= 0 && bx.x + bx.width <= w, JSON.stringify(bx));
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await shot('p85-dark-law'); await overflow('p85-dark-law');
    await tid('cc8-lawstage-clear').click(); await page.waitForTimeout(1500);
    await go(`/command?tab=today&w=orders&order=${O.id}`); await tid('cc8-order').waitFor({ timeout: 30000 });
    c = await ratio('[data-testid="cc8-order-assignee"]'); ok('다크: 담당자별 표 읽힘', c >= 4.5, String(c));
    await tid('cc8-order-files').click(); await tid('cc8-order-filebox').waitFor({ timeout: 15000 });
    c = await ratio('[data-testid="cc8-order-filebox"]'); ok('다크: 첨부 목록 읽힘', c >= 4.5, String(c));
    await shot('p85-dark-order'); await overflow('p85-dark-order');
    await page.evaluate(() => { localStorage.setItem('si:theme', 'light'); dispatchEvent(new Event('si:theme')); });
  });

  await step('사업장 계정: 섞기 후보 없음·대시보드 범위', async () => {
    page = await login('p85uisite@example.com', 'p85pass1234');
    await go('/'); await page.waitForFunction(() => /서버 집계/.test(document.querySelector('[data-testid="dash-source"]')?.innerText || ''), null, { timeout: 30000 });
    const bt = await page.locator('main.content').innerText();
    ok('사업장 계정 대시보드: 자기 사업장만', bt.includes('[시험85] 가상 레미콘 사업장') && !bt.includes('[시험85] 가상 석산 사업장'));
    await go('/command'); await tid('cc8-my').waitFor({ timeout: 30000 }); await tid('cc8-my-edit').click(); await tid('cc8-my-form').waitFor();
    ok('다른 구성 위젯 추가 없음', await tid('cc8-my-add-extra').count() === 0);
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
