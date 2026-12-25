// 7단계 1차 AI 현장점검 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// Gemini는 로컬 모의 서버(모의시험 응답). 사진은 시험용으로 생성한 이미지(실제 현장 사진 아님).
// 확인: 메뉴 → 새 점검 → 사진 선택·가림 그리기 → 등록 → 개인정보 확인 → 전송 미리보기·동의 → AI 분석(모의) → 위험부위 표시·목록 연동
//       → 삭제·실행취소·위험부위 추가(드래그) → 저장·검토 완료 → 보고서 PDF/PPTX → 7종 해상도 → 사업장 계정(남의 비공개 점검 안 보임).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-inspect7.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3368;

// 모의 Gemini
const gemCalls = [];
const gem = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', (c) => { b += c; });
  rq.on('end', () => {
    rs.setHeader('Content-Type', 'application/json');
    if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
    gemCalls.push(JSON.parse(b || '{}'));
    const out = { sceneFacts: ['[모의] 바닥과 노란 난간이 보임'], hazards: [
      { name: '[모의] 난간 연속성 확인 필요', category: '안전난간 상태', fact: '노란 난간', accidentType: '추락', priority: 'high', improvement: '난간 연속성 확인', box_2d: [280, 20, 360, 980] },
      { name: '[모의] 적재물 전도 가능성', category: '적재물 전도 가능성', fact: '빨간 물체 적재', priority: 'urgent', box_2d: [500, 550, 850, 800] },
      { name: '[모의] 위치 불명', category: '정리정돈 상태', priority: 'check', box_2d: null }], fieldChecks: ['작업 빈도'], cannotJudge: ['전원 차단 상태'] };
    rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
  });
});
await new Promise((r) => gem.listen(0, '127.0.0.1', r));

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'ins7', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch { /* 없음 */ } return { status: r.status, body: j }; };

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
function makeJpeg(w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r = 150, g = 150, b = 155;
    if (y > h * 0.3 && y < h * 0.34) { r = 240; g = 200; b = 20; }
    if (x > w * 0.55 && x < w * 0.8 && y > h * 0.5 && y < h * 0.85) { r = 200; g = 40; b = 40; }
    if ((x * 3 + y) % 9 === 0) { r -= 40; g -= 40; b -= 40; }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return Buffer.from(jpeg.encode({ data, width: w, height: h }, 85).data);
}
let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 아스콘 사업장' } })).body.record;
  await api('POST', '/api/users', { email: 'ins-site@example.com', name: '[시험7] 사업장', password: 'inssite123', role: 'site', siteIds: [site.id] });
  const photo = `${process.env.TMPDIR || '/tmp'}/ins7-sample.jpg`; writeFileSync(photo, makeJpeg(1280, 960));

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

  await step('메뉴·대시보드·AI 상태 안내', async () => {
    ok('메뉴 그룹 표시', (await page.locator('.nav a.nav-item:has-text("AI 현장점검")').count()) >= 1);
    await go('/inspect'); await tid('ins-ai-state').waitFor();
    ok('AI 기본 꺼짐 안내', /사용 불가 — 관리자 설정/.test(await tid('ins-ai-state').innerText()));
    await tid('ins-ai-toggle').click(); await page.waitForTimeout(800);
    ok('관리자 허용 후 사용 가능 + 시험 환경 표시', /사용 가능/.test(await tid('ins-ai-state').innerText()) && /시험 환경\(모의 AI 응답\)/.test(await tid('ins-ai-state').innerText()));
    await shot('ins-dash');
  });

  await step('새 점검 → 사진 선택·가림 → 등록', async () => {
    await tid('ins-new').click(); await tid('ins-title').fill('[시험7] 아스콘 출하장 점검');
    await tid('ins-create').click(); await page.waitForURL(/\/inspect\/\w+$/, { timeout: 20000 });
    await tid('ins-file').setInputFiles(photo); await tid('ins-prep').waitFor();
    await tid('ins-mask-mode').click();
    const bx = await tid('ins-prep').locator('.ins-prep-img').boundingBox();
    await page.mouse.move(bx.x + bx.width * 0.05, bx.y + bx.height * 0.05); await page.mouse.down(); await page.mouse.move(bx.x + bx.width * 0.2, bx.y + bx.height * 0.2, { steps: 5 }); await page.mouse.up();
    ok('가림 영역 1개', (await tid('ins-prep').locator('.ins-mask:not(.draft)').count()) === 1);
    await shot('ins-prep');
    await tid('ins-upload').click(); await tid('ins-thumb').first().waitFor({ timeout: 30000 });
    ok('사진 1장 등록', (await tid('ins-thumb').count()) === 1);
    ok('가림 반영 표시', /가림 1곳 반영/.test(await page.locator('.ins-center').innerText()));
    ok('가림 사진은 개인정보 확인 단계 생략', (await tid('ins-privacy').count()) === 0);
  });

  await step('전송 미리보기·동의 → AI 분석(모의)', async () => {
    await tid('ins-analyze').click();
    ok('동의 전 전송 불가', await tid('ins-consent-send').isDisabled());
    ok('전송될 사진 미리보기', (await page.locator('.modal img[alt="전송될 사진"]').count()) === 1);
    await shot('ins-consent');
    await tid('ins-consent').check(); await tid('ins-consent-send').click();
    await tid('ins-hz').first().waitFor({ timeout: 30000 });
    ok('AI 호출 1회(이미지 첨부)', gemCalls.length === 1 && !!gemCalls[0].contents[0].parts[0].inlineData);
    // 가림 반영 확인: AI로 보낸 이미지의 왼쪽 위(가림 영역)가 검게 처리됨
    const sent = jpeg.decode(Buffer.from(gemCalls[0].contents[0].parts[0].inlineData.data, 'base64'), { useTArray: true });
    const px = (fx, fy) => { const o = (Math.floor(sent.height * fy) * sent.width + Math.floor(sent.width * fx)) * 4; return sent.data[o] + sent.data[o + 1] + sent.data[o + 2]; };
    ok('AI 전송본에 가림 반영(픽셀)', px(0.12, 0.12) < 60 && px(0.4, 0.6) > 300, `${px(0.12, 0.12)} / ${px(0.4, 0.6)}`);
    ok('위험요인 3건·표시 2개(위치 미확정 1)', (await tid('ins-hz').count()) === 3 && (await tid('ins-box').count()) === 2 && (await page.locator('.ins-hz .badge:has-text("위치 미확정")').count()) === 1);
    ok('모의시험 응답 표시', (await page.locator('.ins-right .badge:has-text("모의시험 응답")').count()) === 1);
    await tid('ins-box').nth(1).click();
    ok('표시 클릭 → 목록 강조', await tid('ins-hz').nth(1).evaluate((e) => e.classList.contains('on')));
    await shot('ins-result');
  });

  await step('삭제·실행취소·위험부위 추가·저장·검토 완료', async () => {
    await tid('ins-hz-del').nth(2).click(); ok('삭제', (await tid('ins-hz').count()) === 2);
    await page.getByRole('button', { name: '실행 취소' }).click(); ok('실행 취소', (await tid('ins-hz').count()) === 3);
    await page.getByRole('button', { name: '다시 실행' }).click(); ok('다시 실행', (await tid('ins-hz').count()) === 2);
    await tid('ins-add-box').click();
    const st = await tid('ins-stage').boundingBox();
    await page.mouse.move(st.x + st.width * 0.1, st.y + st.height * 0.6); await page.mouse.down(); await page.mouse.move(st.x + st.width * 0.3, st.y + st.height * 0.9, { steps: 6 }); await page.mouse.up();
    ok('위험부위 추가', (await tid('ins-hz').count()) === 3 && (await tid('ins-box').count()) === 3);
    await tid('ins-save').click(); await page.locator('[data-testid="ins-msg"]:has-text("저장했습니다")').waitFor({ timeout: 15000 });
    await tid('ins-complete').click(); await page.locator('[data-testid="ins-msg"]:has-text("검토 완료")').waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    ok('검토 완료 상태', /사용자 검토 완료/.test(await page.locator('.ins-right').innerText()));
    ok('저장 후 미저장 안내 없음', !/저장하지 않은 수정/.test(await page.locator('.ins-bottom').innerText()));
    const id = page.url().split('/').pop(); const d = (await api('GET', `/api/inspect/${id}`)).body;
    ok('서버 저장: 3건(사용자 추가 1)·AI 원본 3건 보존', d.photos[0].hazards.length === 3 && d.photos[0].hazards.filter((h) => h.source === 'user').length === 1 && d.photos[0].aiOriginal.hazards.length === 3);
  });

  await step('보고서 PDF·PPTX 내려받기', async () => {
    const pdf = await download(() => tid('ins-report-pdf').click());
    ok('PDF', pdf.buf.subarray(0, 4).toString() === '%PDF' && pdf.name.endsWith('.pdf'), pdf.name);
    const pptx = await download(() => tid('ins-report-pptx').click());
    ok('PPTX', pptx.buf.subarray(0, 2).toString() === 'PK' && pptx.name.endsWith('.pptx'), pptx.name);
    if (OUT) { writeFileSync(`${OUT}/ins-report.pdf`, pdf.buf); writeFileSync(`${OUT}/ins-report.pptx`, pptx.buf); }
  });

  await step('해상도 7종 가로 넘침 없음', async () => {
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) bad.push(`${w}px +${over}`);
      if ([1920, 390].includes(w)) await shot(`ins-work-${w}`);
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });

  await step('사업장 계정: 남의 비공개 점검 안 보임·자기 점검 등록', async () => {
    const p = await login('ins-site@example.com', 'inssite123'); const prev = page; page = p;
    if (process.env.INS_DEBUG) p.on('response', (r) => { if (r.url().includes('/api/inspect')) console.error('DBG', r.status(), r.url()); });
    ok('메뉴 보임', (await page.locator('.nav a.nav-item:has-text("AI 현장점검")').count()) >= 1);
    await go('/inspect'); await page.waitForTimeout(800);
    ok('목록 비어 있음', /등록된 점검이 없습니다/.test(await page.locator('main').innerText()));
    await go('/inspect/new'); await tid('ins-create').click(); await page.waitForURL(/\/inspect\/\w+$/, { timeout: 20000 });
    await tid('ins-gallery').waitFor({ timeout: 15000 }).catch(() => {});
    ok('사업장 계정 점검 생성', (await tid('ins-gallery').count()) === 1);
    await shot('ins-site');
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
