// 7.5단계 6차 화면 점검(브라우저): AI 비교 품질 관리(수정·평가자료·오류신고·실행 전 예상·비교상황 15종)·비교 사용량·운영비(관리자)·개선자료 보안 점검(관리자)·사업장 계정·조회 전용. 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다.
// Gemini는 로컬 모의 서버(모의시험 응답). 사진·도면은 시험용으로 생성한 이미지(실제 현장 사진·배치도 아님).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-improve75e.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3381;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'imp75e', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) bad.push(`${w}px +${over} ${await page.evaluate(() => { const W = window.innerWidth; let best = null; const clipped = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o !== 'visible') return true; } return false; }; for (const el of document.querySelectorAll('main *')) { const r = el.getBoundingClientRect(); if (r.right > W + 1 && !clipped(el) && (!best || r.width < best.w)) best = { w: Math.round(r.width), d: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}[${(el.innerText || '').slice(0, 20)}]` }; } return best ? best.d : ''; })}`);
    if ([1366, 390].includes(w)) await shot(`${label}-${w}`);
  }
  await page.setViewportSize({ width: 1366, height: 860 });
  ok(`${label}: 7종 해상도 가로 넘침 없음`, !bad.length, bad.join(' | '));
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
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 레미콘 사업장', industry: '레미콘' } })).body.record;
  await api('POST', '/api/users', { email: 'imp6-site@example.com', name: '[시험76] 사업장', password: 'imssite123', role: 'site', siteIds: [site.id] });
  await api('POST', '/api/users', { email: 'imp6-view@example.com', name: '[시험76] 조회', password: 'imsview123', role: 'viewer' });
  await api('PUT', '/api/inspect/settings', { aiEnabled: true });
  // 준비(API): 점검 2건 → 개선 2건, 둘 다 개선 후 사진(개인정보 확인), 첫째만 AI 비교
  const imps = [];
  for (const [title, back, seed] of [['[시험76] 특별점검', -20, 1], ['[시험76] 정기점검', -8, 2]]) {
    const ins = (await api('POST', '/api/inspect', { title, date: addDays(today, back), site: site.id, scope: 'site', industry: '레미콘', area: '플랜트 2층', equipment: '건조기', process: '배합' })).body.inspection;
    const ph = (await uploadPhoto(ins.id, makeJpeg(960, 720, seed))).photo;
    await api('POST', `/api/inspect/photos/${ph.id}/privacy-ok`, {}); await api('POST', `/api/inspect/photos/${ph.id}/analyze`, { consent: true });
    const det = (await api('GET', `/api/inspect/${ins.id}`)).body; const hid = det.photos[0].hazards[0].hid;
    const imp = (await api('POST', '/api/improve', { photoId: ph.id, hid, dueAt: addDays(today, 5) })).body.item.id; imps.push(imp);
    const fd = new FormData(); fd.append('work', new Blob([makeJpeg(1000, 750, seed + 3)], { type: 'image/jpeg' }), 'a.jpg'); fd.append('name', '개선 후'); fd.append('stage', '개선 후');
    const af = await (await fetch(`${BASE}/api/improve/${imp}/after`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: fd })).json();
    await api('POST', `/api/improve/${imp}/after/${af.photo.id}/privacy-ok`, {});
  }
  const cmp = await api('POST', `/api/improve/${imps[0]}/compare`, { consent: true }); if (cmp.status !== 200) throw new Error(`비교 준비 실패 ${JSON.stringify(cmp.body)}`);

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

  await step('메뉴: 새 화면 3종(관리자)', async () => {
    await go('/inspect');
    for (const x of ['/inspect/ai-quality', '/inspect/improve-cost', '/inspect/improve-security']) ok(`메뉴 ${x}`, (await page.locator(`a[href="${x}"]`).count()) >= 1);
  });

  await step('개선 상세 → AI 결과 수정·오류신고 연결', async () => {
    await go(`/inspect/improve/${imps[0]}`); await tid('imp-qa-link').waitFor({ timeout: 20000 });
    await tid('imp-qa-link').click(); await tid('q6-editor').waitFor({ timeout: 20000 });
    ok('주소에 개선 번호', page.url().includes(`id=${imps[0]}`));
    ok('AI 최초 판단 표시(모의)', /기존 위험요인 잔존 의심/.test(await tid('q6-ai-first').innerText()));
  });

  await step('품질 관리: 표본 부족 시 수치 없음 → 수정·평가자료 지정', async () => {
    await go('/inspect/ai-quality'); await tid('q6-kpis').waitFor({ timeout: 20000 });
    ok('정밀도 계산 안 함', (await tid('q6-precision').innerText()) === '계산 안 함'); ok('표본 부족 이유', /기준 20건/.test(await tid('q6-why').innerText()));
    ok('학습 아님 안내', /학습되지 않습니다|학습되거나/.test(await page.locator('main').innerText()));
    ok('모의 응답 표시', /모의 AI 응답/.test(await page.locator('main').innerText()));
    await shot('q6-list'); await overflow('q6-list');
    await tid(`q6-open-${imps[0]}`).click(); await tid('q6-editor').waitFor();
    await tid('q6-status').selectOption('remain'); await tid('q6-miss').fill('[시험76] 고정 볼트 풀림'); await tid('q6-verified').check();
    await tid('q6-save').click(); await page.waitForTimeout(900);
    ok('근거 없이 평가자료 저장 거절', /현장 확인 근거/.test(await tid('q6-editor').innerText()));
    await tid('q6-basis').fill('[시험76] 현장 직접 확인'); await tid('q6-save').click(); await page.waitForTimeout(1200);
    ok('저장 안내', /AI 최초 결과는 바뀌지 않습니다/.test(await tid('q6-editor').innerText()));
    ok('목록 반영(평가자료 지정)', /✓ 지정/.test(await tid('q6-list').innerText()));
    await shot('q6-editor'); await overflow('q6-editor');
    await tid('q6-rkind').selectOption('위치표시 오류'); await tid('q6-rtext').fill('[시험76] 표시 위치가 아래쪽'); await tid('q6-report').click(); await page.waitForTimeout(1000);
    ok('오류신고 접수', /표시 위치가 아래쪽/.test(await tid('q6-reports').innerText()));
    const rs = page.locator('[data-testid^="q6-rstate-"]').first(); await rs.selectOption('확인 중'); await page.waitForTimeout(900);
    ok('오류신고 처리 상태 변경', (await rs.inputValue()) === '확인 중');
    const x = await download(() => tid('q6-export').click()); ok('품질 개선 자료 Excel', x.buf.subarray(0, 2).toString() === 'PK', x.name);
  });

  await step('비교 실행 전 예상·비교상황 15종', async () => {
    await tid('q6-tab-estimate').click(); await tid('q6-est-list').waitFor({ timeout: 20000 });
    await tid('q6-est-list').locator('thead input[type=checkbox]').check(); await tid('q6-est-run').click(); await tid('q6-est-result').waitFor({ timeout: 20000 });
    const t = await tid('q6-est-result').innerText(); ok('재사용 1·새 호출 1', /1\s*저장 결과 재사용/.test(t) && /1\s*새 AI 호출 필요/.test(t), t.slice(0, 200));
    await shot('q6-estimate'); await overflow('q6-estimate');
    await tid('q6-tab-cases').click(); await tid('q6-cases').waitFor(); ok('비교상황 15행', (await tid('q6-cases').locator('tbody tr').count()) === 15);
    ok('차단 상황 표시', /비교 안 함\(차단\)/.test(await tid('q6-cases').innerText()));
    await overflow('q6-cases');
  });

  await step('비교 사용량·운영비(관리자): 실제 기록·모의 계산 구분·단가 없음', async () => {
    await go('/inspect/improve-cost'); await tid('c6-actual').waitFor({ timeout: 20000 });
    ok('실제 AI 호출 3(사진 2·비교 1)', (await tid('c6-calls').innerText()).trim() === '3', await tid('c6-calls').innerText());
    ok('기능별 표', /개선 전후 비교/.test(await tid('c6-features').innerText()) && /현장 사진 분석/.test(await tid('c6-features').innerText()));
    ok('단가 없음 → 금액 없음', await tid('c6-noprice').count() === 1);
    for (const k of ['photos', 'compares', 'sites']) ok(`모의 표 ${k} 3행`, (await tid(`c6-sim-${k}`).locator('tbody tr').count()) === 3);
    ok('모의 계산 표시', /모의 계산\(실제 측정 아님\)/.test(await page.locator('main').innerText()));
    await tid('c6-budget').fill('-3'); await tid('c6-save').click(); await page.waitForTimeout(800); ok('잘못된 예산 거절', /0보다 큰 숫자/.test(await page.locator('main').innerText()));
    await tid('c6-budget').fill('5000'); await tid('c6-evalmin').fill('20'); await tid('c6-save').click(); await page.waitForTimeout(1000); ok('예산 저장', /저장했습니다/.test(await page.locator('main').innerText()));
    await shot('c6-cost'); await overflow('c6-cost');
  });

  await step('개선자료 보안 점검(관리자): 아이콘·글 함께 표시', async () => {
    await go('/inspect/improve-security'); await tid('s6-items').waitFor({ timeout: 20000 });
    ok('15개 항목', (await tid('s6-items').locator('tbody tr').count()) === 15);
    const t = await tid('s6-items').innerText(); ok('상태 글자 표시', /✓\s*적정/.test(t)); ok('Storage 규칙 적정', /Firebase Storage 보안 규칙\s*✓\s*적정/.test(t), t.slice(0, 300));
    await shot('s6-security'); await overflow('s6-security');
  });

  await step('조회 전용: 수정·신고·예상 실행 불가, 관리자 화면 메뉴 없음', async () => {
    const p = await login('imp6-view@example.com', 'imsview123'); const prev = page; page = p;
    await go('/inspect'); ok('관리자 메뉴 없음', (await page.locator('a[href="/inspect/improve-cost"]').count()) === 0 && (await page.locator('a[href="/inspect/improve-security"]').count()) === 0);
    await go(`/inspect/ai-quality?id=${imps[0]}`); await tid('q6-editor').waitFor({ timeout: 20000 });
    ok('저장 버튼 없음', (await tid('q6-save').count()) === 0); ok('신고 버튼 없음', (await tid('q6-report').count()) === 0); ok('내려받기 없음', (await tid('q6-export').count()) === 0);
    await go('/inspect/improve-cost'); await page.waitForTimeout(1200); ok('비용 화면 서버 거절', /관리자만/.test(await page.locator('main').innerText()));
    await p.context().close(); page = prev;
  });

  await step('사업장 계정: 품질 관리 메뉴·신고 가능·수정 불가', async () => {
    const p = await login('imp6-site@example.com', 'imssite123'); const prev = page; page = p;
    await go('/inspect'); ok('사업장 메뉴 /inspect/ai-quality', (await page.locator('a[href="/inspect/ai-quality"]').count()) >= 1);
    ok('관리자 메뉴 없음', (await page.locator('a[href="/inspect/improve-cost"]').count()) === 0);
    await go(`/inspect/ai-quality?id=${imps[0]}`); await tid('q6-editor').waitFor({ timeout: 20000 });
    ok('수정 입력 잠금', await tid('q6-status').isDisabled()); ok('신고 버튼 있음', (await tid('q6-report').count()) === 1);
    await tid('q6-rkind').selectOption('누락(있는 위험을 못 찾음)'); await tid('q6-rtext').fill('[시험76] 사업장 신고'); await tid('q6-report').click(); await page.waitForTimeout(1000);
    ok('사업장 신고 접수', /사업장 신고/.test(await tid('q6-reports').innerText()));
    ok('처리 선택 없음', (await page.locator('[data-testid^="q6-rstate-"]').count()) === 0);
    await go('/inspect/improve-security'); await page.waitForTimeout(1200); ok('보안 화면 서버 거절', !(await tid('s6-items').count()));
    await shot('site-q6'); await overflow('site-q6');
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
