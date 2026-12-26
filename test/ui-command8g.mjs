// 8단계 7차(8-T) 화면 점검(브라우저): 회사자료 미등록 상태 · 역할별 첫 화면(최고관리자·본사·사업장·경영진=조회 전용) · 키보드 이동·초점 표시 ·
// 다크 모드 · 네트워크 끊김 → 오류·다시 시도 · 대형 모니터 갱신 실패 안내(마지막 자료 유지)·자동 전환·전체화면 · 사업장 상세 이동·복귀 · 9종 해상도 가로 넘침.
// AI 호출 없음. 자료는 모두 [시험8T] 가상 자료.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-command8g.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3398;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cc8ui7', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  const mk = async (type, data) => { const r = await api('POST', '/api/records', { type, force: true, data }); if (!r.body?.record) throw new Error(JSON.stringify(r.body)); return r.body.record; };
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
  const body = () => page.evaluate(() => document.body.innerText);

  // 02 회사자료 미등록 상태(사업장·업무·점검 없음) — 관리자 첫 로그인
  page = await login('admin@example.com', 'admin1234');
  await step('회사자료 미등록 상태', async () => {
    await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 }); await page.waitForTimeout(800);
    const t = await body();
    ok('사업장 미등록 안내(오류 아님)', t.includes('등록된 사업장이 없습니다') && t.includes('공개 안전보건 정보'), t.slice(0, 300));
    ok('오류 안내 없음', await page.locator('.cc8-error').count() === 0);
    ok('현장점검 미등록을 0건 실적으로 쓰지 않음', !/개선완료율\s*0%/.test(t));
    await shot('cc8g-empty');
    await overflow('cc8g-empty');
  });

  // 자료 준비
  const A = (await mk('site', { name: '[시험8T] 화면 레미콘 사업장', industry: '레미콘', phone: '010-2222-3333' })).id;
  const B = (await mk('site', { name: '[시험8T] 화면 석산 사업장', industry: '석산' })).id;
  for (const [email, role, siteIds] of [['p8tuiuser@example.com', 'user'], ['p8tuisite@example.com', 'site', [A]], ['p8tuiview@example.com', 'viewer']]) await api('POST', '/api/users', { email, name: `[시험8T] ${role}`, password: 'p8pass1234', role, siteIds });
  await mk('task', { title: '[시험8T] A 기한 지난 보수', site: A, dueAt: addDays(today, -2), status: '진행 중' });
  await mk('task', { title: '[시험8T] B 기한 지난 보수', site: B, dueAt: addDays(today, -1), status: '진행 중' });
  await mk('law_change', { title: '[시험8T] 시행 임박 법령 변경', priority: '긴급', effectiveAt: addDays(today, 9), lawStatus: '공포(시행 예정)' });
  await mk('incident', { title: '[시험8T] 레미콘 끼임 사례', industries: ['레미콘'], occurredAt: addDays(today, -4), accidentType: '끼임' });

  // 01·04~07 역할별 첫 화면
  await step('역할별 첫 화면', async () => {
    for (const [email, pw, label, want] of [['admin@example.com', 'admin1234', '최고관리자', '최고관리자'], ['p8tuiuser@example.com', 'p8pass1234', '본사', '본사 담당자'], ['p8tuisite@example.com', 'p8pass1234', '사업장', '사업장 담당자'], ['p8tuiview@example.com', 'p8pass1234', '경영진(조회 전용)', '경영진']]) {
      page = await login(email, pw);
      await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 }); await page.waitForTimeout(800);
      await tid('cc8-my').waitFor({ timeout: 20000 });
      const my = await tid('cc8-my').innerText();
      ok(`${label}: 첫 화면 '${want}' 구성`, my.includes(`내 화면 — ${want}`), my.slice(0, 120));
      if (label === '사업장') {
        const t = await body(); ok('사업장: 다른 사업장 이름 없음', !t.includes('화면 석산'));
        ok('사업장: 기한 초과 카드는 자기 사업장 1건', /\b1\b/.test(await tid('cc8-card-overdue').innerText()), await tid('cc8-card-overdue').innerText());
      }
      if (label === '경영진(조회 전용)') ok('경영진: 업무 등록 버튼 없음', await page.getByRole('button', { name: /업무 등록/ }).count() === 0);
      await shot(`cc8g-home-${label.replace(/[^가-힣a-z]/gi, '')}`);
    }
  });

  page = await login('p8tuiuser@example.com', 'p8pass1234');
  await step('키보드 이동·초점 표시', async () => {
    await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 });
    await tid('cc8-tab-alerts').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
    ok('탭: 키보드(Enter)로 조기경보 이동', new URL(page.url()).searchParams.get('tab') === 'alerts');
    await tid('cc8-tab-overview').focus(); await page.keyboard.press('Tab');
    const fo = await page.evaluate(() => { const e = document.activeElement; const s = getComputedStyle(e); return { tag: e.tagName, outline: s.outlineStyle, w: s.outlineWidth }; });
    ok('Tab 이동 시 초점 테두리 표시', fo.outline !== 'none' && fo.w !== '0px', JSON.stringify(fo));
    ok('탭 목록 역할(tablist)·선택 표시(aria-selected)', await page.locator('nav.cc8-tabs[role="tablist"] [aria-selected="true"]').count() === 1);
    await page.keyboard.press('Enter'); await page.waitForTimeout(800);
  });
  await step('사업장 상세 이동·복귀', async () => {
    await go('/command'); await tid('cc8-sitetable').waitFor({ timeout: 30000 });
    await tid(`cc8-siterow-${A}`).click(); await page.waitForTimeout(400);
    ok('사업장 행 펼침: 미처리 업무 목록', (await tid('cc8-sitetable').innerText()).includes('A 기한 지난 보수'));
    await go(`/command?tab=sites&site=${A}`); await tid('cc8-sitedetail').waitFor({ timeout: 30000 });
    ok('사업장 상세: 이 사업장 자료만', (await tid('cc8-sitedetail').innerText()).includes('화면 레미콘') && !(await tid('cc8-sitedetail').innerText()).includes('화면 석산'));
    await tid('cc8-site-back').click(); await page.waitForTimeout(1200);
    ok('← 사업장 현황으로 복귀', new URL(page.url()).searchParams.get('tab') === 'sites' && !new URL(page.url()).searchParams.get('site'));
    await page.goBack(); await page.waitForTimeout(1200);
    ok('브라우저 뒤로 가기 → 이전 상세', new URL(page.url()).searchParams.get('site') === String(A));
  });
  await step('다크 모드', async () => {
    await page.evaluate(() => { localStorage.setItem('si:theme', 'dark'); dispatchEvent(new Event('si:theme')); });
    await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 }); await page.waitForTimeout(600);
    ok('다크 테마 적용', await page.evaluate(() => document.documentElement.dataset.theme) === 'dark');
    const c = await page.evaluate(() => { const b = getComputedStyle(document.querySelector('.cc8-card') || document.body); return [b.backgroundColor, b.color]; });
    const lum = (s) => { const m = s.match(/\d+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
    ok('다크: 카드 배경 어둡고 글자 밝음', lum(c[0]) < 0.35 && lum(c[1]) > 0.6, JSON.stringify(c));
    await shot('cc8g-dark'); await overflow('cc8g-dark');
    await page.evaluate(() => { localStorage.setItem('si:theme', 'light'); dispatchEvent(new Event('si:theme')); });
  });
  await step('네트워크 끊김 → 오류·다시 시도', async () => {
    await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 });
    await ctx.setOffline(true); await tid('cc8-refresh').click(); await page.waitForTimeout(2500);
    const e = page.locator('.cc8-error[role="alert"]');
    ok('오류 안내(role=alert)·다시 시도 버튼', await e.count() === 1 && (await e.innerText()).includes('다시 시도'), await e.count() ? await e.innerText() : 'none');
    await shot('cc8g-offline');
    await ctx.setOffline(false); await e.getByRole('button', { name: '다시 시도' }).click(); await page.waitForTimeout(2500);
    ok('연결 복구 후 다시 시도 → 정상 표시', await page.locator('.cc8-error').count() === 0 && await tid('cc8-card-overdue').count() === 1);
  });
  await step('대형 모니터: 갱신 실패 안내·자동 전환·전체화면', async () => {
    await go('/command/monitor'); await tid('mon').waitFor({ timeout: 20000 }); await page.waitForTimeout(1800);
    const pub = await tid('mon').innerText();
    ok('공개 모드: 전화번호·이메일 없음', !pub.includes('010-2222-3333') && !/@example\.com/.test(pub));
    ok('전체화면 버튼', await tid('mon-full').count() === 1);
    await ctx.setOffline(true); await tid('mon-public').uncheck(); await page.waitForTimeout(2500);
    const er = await tid('mon-error').innerText().catch(() => '');
    ok('갱신 실패 안내 + 마지막 자료 유지', /불러오지 못했습니다/.test(er) && /마지막으로 받은 자료/.test(er) && await tid('mon-foot').count() === 1, er);
    await shot('cc8g-monitor-error');
    await ctx.setOffline(false); await tid('mon-public').check(); await page.waitForTimeout(2500);
    ok('복구 후 안내 사라짐', await tid('mon-error').count() === 0);
    const m0 = await tid('mon-mode').innerText(); await tid('mon-secs').fill('5'); await page.waitForTimeout(6500);
    ok('자동 화면 전환(5초)', (await tid('mon-mode').innerText()) !== m0, `${m0} → ${await tid('mon-mode').innerText()}`);
    await overflow('cc8g-monitor');
  });
  await step('모바일 카드형(390)', async () => {
    page = await login('p8tuisite@example.com', 'p8pass1234', { width: 390, height: 844 });
    await go('/command'); await tid('cc8-card-overdue').waitFor({ timeout: 30000 }); await page.waitForTimeout(800);
    const w = await page.evaluate(() => [...document.querySelectorAll('.cc8-card')].slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().right)));
    ok('카드가 화면 안에 들어옴', w.length > 0 && w.every((x) => x <= 390), JSON.stringify(w));
    await shot('cc8g-mobile');
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
