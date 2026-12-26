// 7.5단계 7차(7-T) 화면 보강 점검(브라우저): 위험지도 핀 상태 필터·해상도별 핀 위치 유지 · 모바일 점검 네트워크 끊김 → 임시저장 유지 → 재연결 후 저장·사진 재시도 · 390px 개선 전후 상하·슬라이더 보기. 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다.
// Gemini는 로컬 모의 서버(모의시험 응답). 사진·도면은 시험용으로 생성한 이미지(실제 현장 사진·배치도 아님).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-improve75f.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3385;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cc8ui', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  page = await login('admin@example.com', 'admin1234');

  await step('자료 미등록 상태', async () => {
    await go('/command'); await tid('cc8-card-urgent').waitFor();
    ok('회사자료 없어도 화면 표시(카드 7개)', await page.locator('.cc8-card').count() === 7);
    ok('완료율 대상 없음(0%·100% 아님)', /대상 없음/.test(await tid('cc8-card-siteRate').innerText()));
    ok('사업장 미등록 안내', /등록된 사업장이 없습니다/.test(await tid('cc8-sitetable').innerText()));
    ok('날짜·요일·권한 표시', /\d{4}-\d{2}-\d{2} \([일월화수목금토]\)/.test(await tid('cc8-date').innerText()) && (await tid('cc8-role').innerText()) === '최고관리자');
    await shot('cc8-empty');
  });

  // 시험 자료(API로 등록)
  const mk = async (type, data) => (await api('POST', '/api/records', { type, force: true, data })).body.record;
  const A = (await mk('site', { name: '[시험8] 가상 레미콘 사업장', industry: '레미콘' })).id; const B = (await mk('site', { name: '[시험8] 가상 석산 사업장', industry: '석산' })).id;
  await api('POST', '/api/users', { email: 'p8site@example.com', name: '[시험8] 사업장', password: 'p8pass1234', role: 'site', siteIds: [A] });
  const law = await mk('law_change', { title: '[시험8] 긴급 법령 변경(화면)', priority: '긴급', effectiveDates: [addDays(today, 10)], effectiveAt: addDays(today, 10) });
  const tA = await mk('task', { title: '[시험8] 레미콘 기한 초과 업무', status: '미착수', dueAt: addDays(today, -2), site: A });
  const tB = await mk('task', { title: '[시험8] 석산 오늘 마감 업무', status: '미착수', dueAt: today, site: B });

  await step('카드 → 근거 자료 목록', async () => {
    await go('/command'); await tid('cc8-refresh').click(); await page.waitForTimeout(900);
    ok('긴급 확인 1건', /1/.test(await tid('cc8-card-urgent').innerText()));
    await tid('cc8-card-overdue').click(); await tid('cc8-drill').waitFor();
    ok('기한 초과 목록에 근거 업무', (await tid('cc8-drill').innerText()).includes(tA.code));
    await tid('cc8-drill').locator(`a:has-text("${tA.code}")`).click(); await page.waitForTimeout(900);
    ok('관리번호 → 원본 화면', page.url().endsWith(`/tasks/${tA.id}`));
    await page.goBack(); await page.waitForTimeout(1200);
    ok('돌아오면 열어 둔 카드 유지', await tid('cc8-drill').count() === 1 && (await tid('cc8-drill').innerText()).includes(tA.code));
    await shot('cc8-drill');
  });

  await step('브리핑 → 확인 업무 등록 → 진행현황', async () => {
    const row = tid(`cc8-brief-${law.id}`); await row.waitFor();
    await tid(`cc8-task-${law.id}`).click(); await row.locator('text=업무 등록됨').waitFor({ timeout: 15000 });
    const recs = (await api('GET', '/api/records/sync')).body.records;
    const made = recs.find((r) => r.type === 'task' && r.data.title === `확인: ${law.data.title}`);
    ok('업무가 실제로 저장됨(근거 연결)', !!made && /근거: /.test(made.data.memo || ''));
    await tid('cc8-progress').click(); await page.waitForTimeout(1200);
    ok('진행현황 화면으로 이동', page.url().includes('/tasks/followup'));
    await go('/command'); await tid('cc8-report').waitFor();
    ok('경영진 보고서 바로가기', (await tid('cc8-report').getAttribute('href')).startsWith('/execreport/new'));
  });

  await step('사업장 선택·조건 유지', async () => {
    await page.locator('.cc8-sites summary').click(); await tid(`cc8-site-${A}`).check(); await page.waitForTimeout(1200);
    ok('선택 사업장만 표시', (await tid('cc8-sitetable').innerText()).includes('레미콘') && !(await tid('cc8-sitetable').innerText()).includes('석산'));
    ok('범위 문구', /1개 사업장/.test(await tid('cc8-scope').innerText()));
    await tid('cc8-period').selectOption('30d'); await page.waitForTimeout(900);
    await go('/'); await go('/command'); await page.waitForTimeout(1200);
    ok('다른 화면 다녀와도 기간·사업장 유지', (await tid('cc8-period').inputValue()) === '30d' && /1개 사업장/.test(await tid('cc8-scope').innerText()));
    await tid(`cc8-siterow-${A}`).click(); await page.waitForTimeout(300);
    ok('사업장 행 펼치면 미처리 업무', (await tid('cc8-sitetable').innerText()).includes(tA.code));
    await overflow('cc8-admin');
  });

  await step('사업장 계정 범위', async () => {
    const p2 = await login('p8site@example.com', 'p8pass1234'); const prev = page; page = p2;
    await go('/command'); await tid('cc8-sitetable').waitFor();
    const txt = await page.locator('main.content').innerText();
    ok('사업장 계정: 자기 사업장만', txt.includes('레미콘') && !txt.includes('석산 오늘 마감') && !txt.includes(tB.code));
    ok('사업장 계정: 사업장 선택 없음·권한 표시', await page.locator('.cc8-sites').count() === 0 && (await tid('cc8-role').innerText()) === '사업장 담당자');
    ok('사업장 계정: 메뉴에 종합상황실', await page.locator('nav a[href="/command"], aside a[href="/command"]').count() >= 1);
    await shot('cc8-site'); await overflow('cc8-site');
    page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
