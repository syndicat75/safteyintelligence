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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3387;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cc8ui2', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  const mk = async (type, data) => (await api('POST', '/api/records', { type, force: true, data })).body.record;
  const A = (await mk('site', { name: '[시험8] 가상 레미콘 사업장', industry: '레미콘', address: '경기도 가상시 1' })).id;
  const B = (await mk('site', { name: '[시험8] 가상 석산 사업장', industry: '석산', address: '강원도 가상군 2' })).id;
  await api('POST', '/api/users', { email: 'p8site2@example.com', name: '[시험8] 사업장', password: 'p8pass1234', role: 'site', siteIds: [A] });
  const law = await mk('law_change', { title: '[시험8] 긴급 법령 변경(화면2)', priority: '긴급', effectiveDates: [addDays(today, 15)], effectiveAt: addDays(today, 15) });
  const info = await mk('info', { title: '[시험8] 긴급 정보(화면2)', priority: '긴급' });
  const info3 = await mk('info', { title: '[시험8] 긴급 정보 셋째(화면2)', priority: '긴급' });
  const info4 = await mk('info', { title: '[시험8] 긴급 정보 넷째(화면2)', priority: '긴급' });
  await mk('incident', { title: '[시험8] 가상 레미콘 사례', industries: ['레미콘'], occurredAt: addDays(today, -2), accidentType: '끼임' });
  await mk('task', { title: '[시험8] A 완료 업무(화면2)', status: '완료', site: A, dueAt: addDays(today, -1), doneAt: addDays(today, -2) });
  await mk('task', { title: '[시험8] A 기한 초과(화면2)', status: '미착수', site: A, dueAt: addDays(today, -1) });
  await mk('task', { title: '[시험8] B 진행 업무(화면2)', status: '진행 중', site: B, dueAt: addDays(today, 5) });
  page = await login('admin@example.com', 'admin1234');
  const tabs = ['overview', 'alerts', 'today', 'trends', 'sites', 'inspect', 'raedu', 'perf', 'report']; // 3차에 조기경보·위험성평가·교육 탭 추가(9개)

  await step('탭 9종·주소 유지', async () => {
    await go('/command'); await tid('cc8-card-urgent').waitFor();
    ok('탭 9개', await page.locator('.cc8-tab').count() === 9);
    for (const k of tabs.slice(1)) {
      await tid(`cc8-tab-${k}`).click(); await page.waitForTimeout(900);
      ok(`탭 ${k}: 주소 ?tab=${k}`, page.url().endsWith(`/command?tab=${k}`));
      ok(`탭 ${k}: 선택 표시`, (await tid(`cc8-tab-${k}`).getAttribute('aria-selected')) === 'true');
    }
    await page.goBack(); await page.waitForTimeout(900);
    ok('뒤로 가기 → 이전 탭', page.url().endsWith('?tab=perf'));
    await page.goto(`${BASE}/command?tab=trends`); await tid('cc8-trends').waitFor({ timeout: 30000 });
    ok('즐겨찾기 주소로 바로 열기', (await tid('cc8-tab-trends').getAttribute('aria-selected')) === 'true');
  });

  await step('외부 동향', async () => {
    const t = await tid('cc8-industry').innerText();
    ok('업종 3종·공식 통계 아님 안내', ['레미콘', '석산', '아스콘'].every((x) => t.includes(x)) && t.includes('공식 산업재해 통계'));
    ok('시행 예정 법령', (await tid('cc8-trends').innerText()).includes(law.code));
    await shot('cc8b-trends'); await overflow('cc8b-trends');
  });

  await step('오늘의 업무: 분량·상태·업무 등록', async () => {
    await go('/command?tab=today'); await tid('cc8-daily').waitFor(); await page.waitForTimeout(900);
    await tid('cc8-len').selectOption('1'); await page.waitForTimeout(900);
    ok('1분 요약 3건 이하', await page.locator('[data-testid^="cc8-daily-"]').count() <= 3 && await page.locator('[data-testid^="cc8-daily-"]').count() >= 1);
    await tid('cc8-len').selectOption('full'); await page.waitForTimeout(900);
    ok('상세: 선정 이유 표시', (await tid(`cc8-daily-${law.id}`).innerText()).includes('선정 이유'));
    await tid(`cc8-st-${info.id}-확인완료`).click(); await page.waitForTimeout(1000);
    ok('확인완료 → 목록에서 숨김', await tid(`cc8-daily-${info.id}`).count() === 0);
    await tid('cc8-showdone').check(); await page.waitForTimeout(1000);
    ok('처리 항목 보기 → 상태 표시', (await tid(`cc8-state-${info.id}`).innerText()) === '확인완료');
    await tid(`cc8-st-${info3.id}-보류`).click(); await page.waitForTimeout(900);
    ok('보류 상태 표시', (await tid(`cc8-state-${info3.id}`).innerText()) === '보류');
    await tid(`cc8-dtask-${info4.id}`).click(); await tid(`cc8-daily-${info4.id}`).locator('text=등록한 업무 보기').waitFor({ timeout: 15000 });
    ok('업무 등록 → 업무등록 상태', (await tid(`cc8-state-${info4.id}`).innerText()) === '업무등록');
    await page.reload(); await tid('cc8-daily').waitFor(); await page.waitForTimeout(1200);
    ok('새로 고침 후에도 분량·상태 유지', (await tid('cc8-len').inputValue()) === 'full' && (await tid(`cc8-state-${info3.id}`).innerText()) === '보류');
    await shot('cc8b-today'); await overflow('cc8b-today');
  });

  await step('사업장 현황: 카드·비교표·묶음·상세', async () => {
    await go('/command?tab=sites'); await tid('cc8-sitesview').waitFor(); await page.waitForTimeout(600);
    ok('사업장 카드 2개', await page.locator('.cc8-sitecard').count() === 2);
    ok('점검 자료 없음 표시(0으로 쓰지 않음)', (await tid(`cc8-sitecard-${A}`).innerText()).includes('점검 자료 없음'));
    await tid('cc8-view-table').click(); await tid('cc8-compare').waitFor();
    ok('비교표', (await tid('cc8-compare').innerText()).includes('배정 업무 완료율'));
    await shot('cc8b-compare'); await overflow('cc8b-compare');
    await tid('cc8-view-group').click(); await tid('cc8-groups').waitFor();
    ok('업종별 묶음', (await tid('cc8-groups').innerText()).includes('레미콘'));
    await tid('cc8-view-cards').click(); await tid(`cc8-sitecard-${A}`).click(); await tid('cc8-sitedetail').waitFor();
    ok('상세 주소', page.url().endsWith(`/command?tab=sites&site=${A}`));
    const dt = await tid('cc8-sitedetail').innerText();
    ok('상세: 업무·관련 자료·점검 안내', dt.includes('기한 초과 1') && dt.includes('위험성평가') && dt.includes('등록된 현장점검이 없습니다'));
    await shot('cc8b-sitedetail'); await overflow('cc8b-sitedetail');
    await tid('cc8-site-back').click(); await tid('cc8-sitesview').waitFor();
    ok('상세 → 목록', page.url().endsWith('/command?tab=sites'));
  });

  await step('현장점검·경영진 보고', async () => {
    await go('/command?tab=inspect'); await tid('cc8-inspectview').waitFor();
    ok('현장점검 자료 없음 안내', (await tid('cc8-inspectview').innerText()).includes('위험요인이 없다는 뜻이 아닙니다'));
    await go('/command?tab=report'); await tid('cc8-reportview').waitFor();
    ok('경영진 보고서 만들기', (await tid('cc8-report2').getAttribute('href')).startsWith('/execreport/new'));
  });

  await step('성과 및 통계: 목표 등록·수정 이력', async () => {
    await go('/command?tab=perf'); await tid('cc8-perfview').waitFor(); await page.waitForTimeout(800);
    ok('목표 없음 안내', (await tid('cc8-perfview').innerText()).includes('등록된 목표가 없습니다'));
    // 목표 연도는 목표 지표(업무 완료율)가 세는 시험 자료 날짜(완료기한 = 1일 전)가 속한 해 — 1월 초 실행 때의 날짜 의존 결함 수정(2027-01-01),
    // 처음 고칠 때 2일 전으로 잡아 1월 2일에 다시 실패한 것을 1일 전으로 바로잡음(2027-01-02)
    const goalY = addDays(kstToday(), -1).slice(0, 4);
    if (goalY !== kstToday().slice(0, 4)) { await tid('cc8-goal-year').selectOption(goalY); await page.waitForTimeout(1200); }
    await tid('cc8-goal-new').click(); await tid('cc8-goal-form').waitFor();
    ok('계산식·분자·분모 안내', (await tid('cc8-goal-form').innerText()).includes('분모'));
    await tid('cc8-goal-target').fill('80'); await tid('cc8-goal-weight').fill('100'); await tid('cc8-goal-save').click(); await tid('cc8-goals').waitFor({ timeout: 15000 });
    const row = page.locator('[data-testid^="cc8-goal-actual-"]').first();
    ok('실적 자동 계산(50%)', (await row.innerText()).includes('50% (1/2)'));
    ok('평가 미달', (await page.locator('[data-testid^="cc8-goal-eval-"]').first().innerText()).includes('미달'));
    await page.locator('[data-testid^="cc8-goal-edit-"]').first().click(); await tid('cc8-goal-form').waitFor();
    await tid('cc8-goal-target').fill('40'); await tid('cc8-goal-reason').fill('[시험8] 조정'); await tid('cc8-goal-save').click(); await page.waitForTimeout(1500);
    ok('수정 후 달성·이력 1', (await page.locator('[data-testid^="cc8-goal-eval-"]').first().innerText()).includes('달성') && await page.locator('button:has-text("이력 1")').count() === 1);
    ok('가중 달성 비율', (await tid('cc8-goal-overall').innerText()).includes('100% (달성 가중치 100/100)'));
    await shot('cc8b-perf'); await overflow('cc8b-perf');
  });

  await step('사업장 계정 탭 범위', async () => {
    const p2 = await login('p8site2@example.com', 'p8pass1234'); const prev = page; page = p2;
    await go('/command?tab=sites'); await tid('cc8-sitesview').waitFor(); await page.waitForTimeout(600);
    ok('사업장 계정: 자기 사업장 카드만', await page.locator('.cc8-sitecard').count() === 1 && !(await tid('cc8-sitesview').innerText()).includes('석산'));
    await go(`/command?tab=sites&site=${B}`); await page.waitForTimeout(1200);
    ok('다른 사업장 상세는 열리지 않음', await page.locator('[data-testid="cc8-sitedetail"]').count() === 0 && (await page.locator('main.content').innerText()).includes('찾을 수 없습니다'));
    await go('/command?tab=perf'); await tid('cc8-perfview').waitFor(); await page.waitForTimeout(800);
    ok('사업장 계정: 목표 등록 버튼 없음', await tid('cc8-goal-new').count() === 0);
    await go('/command?tab=today'); await tid('cc8-daily').waitFor(); await page.waitForTimeout(900);
    ok('사업장 계정: 브리핑 상태는 개인별(관리자 확인완료와 무관)', await tid(`cc8-daily-${info.id}`).count() === 1);
    await overflow('cc8b-site-today');
    page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
