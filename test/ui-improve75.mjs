// 7.5단계 개선 전후 비교 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// Gemini는 로컬 모의 서버(모의시험 응답). 사진은 시험용으로 생성한 이미지(실제 현장 사진 아님).
// 1차: 점검 화면 위험요인 → '개선 전후 검토' → 개선 후 사진 선택·가림·등록 → 비교 전 확인 → 좌우·상하·슬라이더·확대 → 동의 → AI 비교(모의)
//      → 담당자 검토 저장 → 승인 → 개선결과보고서 PDF·PPTX → 목록 → 7종 해상도 → 사업장 계정(승인 버튼 없음·같은 사업장 검토 보임).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-improve75.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3372;

const gemCalls = []; let gemMode = 'analyze';
const gem = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', (c) => { b += c; });
  rq.on('end', () => {
    rs.setHeader('Content-Type', 'application/json');
    if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
    gemCalls.push(JSON.parse(b || '{}'));
    const out = gemMode === 'analyze' ? { sceneFacts: ['[모의] 난간 중앙 틈'], hazards: [{ name: '[모의] 난간 중앙 틈', category: '안전난간 상태', fact: '난간 가운데가 끊겨 있음', priority: 'high', improvement: '난간 연결', box_2d: [280, 380, 360, 620] }] }
      : { sameTarget: 'unclear', sameTargetNote: '[모의] 촬영 각도 다름', status: 'partial', beforeFacts: ['[모의] 난간 틈'], afterFacts: ['[모의] 난간 연결'], changes: ['난간 연결'], improved: ['[모의] 난간 연속성'], remaining: ['[모의] 발끝막이판 미확인'],
        newHazards: [], improvedAreas: [{ label: '난간', box_2d: [280, 380, 360, 620] }], fieldChecks: ['[모의] 난간 고정 확인'], recommendations: ['발끝막이판 확인'], basis: '[모의] 사진 비교', cannotJudge: ['난간 강도'] };
    rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
  });
});
await new Promise((r) => gem.listen(0, '127.0.0.1', r));

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'imp75', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch { /* 없음 */ } return { status: r.status, body: j }; };
const uploadPhoto = async (id, buf, tok) => { const fd = new FormData(); fd.append('work', new Blob([buf], { type: 'image/jpeg' }), 'w.jpg'); fd.append('thumb', new Blob([buf], { type: 'image/jpeg' }), 't.jpg'); fd.append('name', '난간 개선 전'); const r = await fetch(`${BASE}/api/inspect/${id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: fd }); return r.json(); };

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
function makeJpeg(w, h, fixed = false) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r = 150, g = 150, b = 155;
    if (y > h * 0.3 && y < h * 0.34 && (fixed || x < w * 0.4 || x > w * 0.6)) { r = 240; g = 200; b = 20; }
    if (x > w * 0.55 && x < w * 0.8 && y > h * 0.5 && y < h * 0.85) { r = 200; g = 40; b = 40; }
    if ((x * 3 + y + (fixed ? 1 : 0)) % 9 === 0) { r -= 40; g -= 40; b -= 40; }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return Buffer.from(jpeg.encode({ data, width: w, height: h }, 85).data);
}
let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 아스콘 사업장' } })).body.record;
  await api('POST', '/api/users', { email: 'imp-site@example.com', name: '[시험75] 사업장', password: 'impsite123', role: 'site', siteIds: [site.id] });
  await api('PUT', '/api/inspect/settings', { aiEnabled: true });
  // 준비(API): 사업장 공유 점검 + 사진 + 분석(모의) — 7단계 화면은 ui-inspect7에서 점검
  const ins = (await api('POST', '/api/inspect', { title: '[시험75] 아스콘 플랜트 점검', site: site.id, scope: 'site', area: '플랜트 2층', equipment: '건조기' })).body.inspection;
  const ph = (await uploadPhoto(ins.id, makeJpeg(1280, 960), TOKEN)).photo;
  await api('POST', `/api/inspect/photos/${ph.id}/privacy-ok`, {});
  await api('POST', `/api/inspect/photos/${ph.id}/analyze`, { consent: true });
  gemMode = 'compare';
  const afterFile = `${process.env.TMPDIR || '/tmp'}/imp75-after.jpg`; writeFileSync(afterFile, makeJpeg(1280, 960, true));

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('[시험75] 현장 확인 후 승인') : d.accept()));
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234');

  await step('메뉴 → 점검 화면 위험요인에서 개선 전후 검토 시작', async () => {
    await go('/inspect'); await page.waitForTimeout(500);
    ok('메뉴 항목 표시(AI 현장점검 그룹)', (await page.locator('a[href="/inspect/improve"]').count()) >= 1);
    await go(`/inspect/${ins.id}?photo=${ph.id}`); await tid('ins-hz').first().waitFor({ timeout: 20000 });
    await tid('ins-hz-improve').first().click();
    await page.waitForURL(/\/inspect\/improve\/\w+$/, { timeout: 20000 }); await tid('imp-detail').waitFor();
    ok('상태 신규', /신규/.test(await tid('imp-head').innerText()));
    ok('최초 지적사항 표시(사실·권장대책·AI 초안 구분)', /난간 가운데가 끊겨 있음/.test(await tid('imp-origin').innerText()) && /AI 초안/.test(await tid('imp-origin').innerText()));
    ok('개선 후 사진 없음 차단 안내', (await tid('imp-check-noAfter').count()) === 1);
    await shot('imp-new');
  });

  await step('개선 후 사진 선택·가림·등록', async () => {
    await tid('imp-file').setInputFiles(afterFile); await tid('imp-upload').locator('.ins-prep-img').first().waitFor({ timeout: 15000 });
    await tid('imp-taken').fill('2026-12-24');
    await tid('imp-upload-go').click(); await tid('imp-after-item').first().waitFor({ timeout: 30000 });
    ok('개선 후 사진 1장', (await tid('imp-after-item').count()) === 1);
    ok('상태 개선결과 등록', /개선결과 등록/.test(await tid('imp-head').innerText()));
    ok('차단 항목 없음', (await tid('imp-check-noAfter').count()) === 0 && (await tid('imp-check-samePhoto').count()) === 0);
    await tid('imp-privacy').first().click(); await page.waitForTimeout(800);
    ok('개인정보 확인 기록', (await tid('imp-privacy').count()) === 0);
  });

  await step('비교 보기: 좌우·상하·슬라이더·확대·표시 끄기', async () => {
    await tid('imp-mode-side').click(); await page.waitForTimeout(500);
    ok('좌우 두 사진', (await tid('imp-before-img').count()) === 1 && (await tid('imp-after-img').count()) === 1);
    const b1 = await tid('imp-before-side').boundingBox(); const a1 = await tid('imp-after-side').boundingBox();
    ok('좌우 배치', a1.x > b1.x + 100, `${b1.x}/${a1.x}`);
    await shot('imp-side');
    await tid('imp-mode-vertical').click(); await page.waitForTimeout(400);
    const b2 = await tid('imp-before-side').boundingBox(); const a2 = await tid('imp-after-side').boundingBox();
    ok('상하 배치', a2.y > b2.y + 100, `${b2.y}/${a2.y}`);
    await tid('imp-mode-side').click(); await tid('imp-zoom-in').click(); await tid('imp-zoom-in').click(); await page.waitForTimeout(500);
    const sc = await page.locator('.imp-scroll').first().evaluate((e) => e.scrollWidth > e.clientWidth);
    ok('확대 시 스크롤 가능', sc);
    await page.locator('.imp-scroll').first().evaluate((e) => { e.scrollLeft = e.scrollWidth; e.dispatchEvent(new Event('scroll')); }); await page.waitForTimeout(300);
    const syncd = await page.locator('.imp-scroll').nth(1).evaluate((e) => e.scrollLeft > 0);
    ok('같은 영역 동시 이동', syncd);
    await tid('imp-mode-slider').click(); await tid('imp-slider').waitFor();
    await tid('imp-slider').fill('30'); await page.waitForTimeout(300);
    ok('슬라이더 보기', (await page.locator('.imp-slider-top').count()) === 1);
    await shot('imp-slider');
    await tid('imp-marks').uncheck(); await page.waitForTimeout(300); await tid('imp-marks').check();
    await tid('imp-mode-side').click();
  });

  await step('AI 비교(동의 후) — 초안 표시, 상태 그대로', async () => {
    ok('동의 전 실행 불가', await tid('imp-compare-run').isDisabled());
    await tid('imp-consent').check(); const n0 = gemCalls.length; await tid('imp-compare-run').click();
    await page.locator('[data-testid="imp-compare"] .imp-result').waitFor({ timeout: 30000 });
    const t = await tid('imp-compare').innerText();
    ok('AI 호출 1회·이미지 2장', gemCalls.length === n0 + 1 && gemCalls.at(-1).contents[0].parts.filter((p) => p.inlineData).length === 2);
    ok('모의시험 응답 표시', /모의시험 응답/.test(t));
    ok('일부 개선 초안', /일부 개선/.test(t));
    ok('같은 대상 불명확 경고', (await tid('imp-same-warn').count()) === 1);
    ok('사진으로 판단 불가 항목', /난간 강도/.test(t));
    ok('상태는 그대로(개선결과 등록)', /개선결과 등록/.test(await tid('imp-head').innerText()));
    await shot('imp-compare');
  });

  await step('개선 전 사진 후보·적정성 검토·위험성 점수(2차)', async () => {
    await tid('imp-before-pick').click(); await tid('imp-pick-list').waitFor({ timeout: 10000 });
    ok('개선 전 사진 후보 표시', (await tid('imp-pick-item').count()) >= 1);
    ok('같은 대상 확인 안내', /담당자가 확인/.test(await tid('imp-pick-list').innerText()));
    await tid('imp-pick-list').getByRole('button', { name: '취소' }).click();
    ok('다음 상태 목록(전환표)', (await tid('imp-state').locator('option').allInnerTexts()).includes('검토 요청'));
    await tid('imp-adq-cause').selectOption('예'); await tid('imp-adq-result').selectOption('적정');
    await tid('imp-adq-save').click(); await page.waitForTimeout(1000);
    ok('적정성 검토 저장·답 분포', /예 1/.test(await tid('imp-adequacy').innerText()));
    ok('배점 없음 안내', /배점 없음/.test(await tid('imp-adequacy').innerText()));
    for (const [k, v] of [['freqMax', '5'], ['sevMax', '5'], ['freq', '4'], ['sev', '3'], ['freqAfter', '2'], ['sevAfter', '2']]) await tid(`imp-risk-${k}`).fill(v);
    await tid('imp-risk-afterbasis').fill('[시험75] 현장 확인: 난간 연결');
    await tid('imp-risk-save').click(); await page.waitForTimeout(1000);
    const rt = await tid('imp-risk-effect').innerText();
    ok('위험성 점수 12→4·감소율 66.7%', /12/.test(rt) && /4/.test(rt) && /66\.7%/.test(rt), rt);
    ok('사고 발생확률 아님 안내', /사고 발생확률의 감소를 뜻하지 않습니다/.test(await tid('imp-risk').innerText()));
    await shot('imp-adequacy-risk');
  });

  await step('담당자 검토 → 승인', async () => {
    await tid('imp-actual').fill('[시험75] 난간 중앙 연결·고정'); await tid('imp-same').check();
    await tid('imp-judge').selectOption('improved'); await tid('imp-field').selectOption('현장 확인 — 적정');
    await tid('imp-fieldnote').fill('[시험75] 높이·고정 확인'); await tid('imp-opinion').fill('개선 확인');
    await tid('imp-save').click(); await page.waitForTimeout(1000);
    ok('저장 안내', /저장했습니다/.test(await tid('imp-msg').innerText()));
    await tid('imp-approve').click(); await page.waitForTimeout(1200);
    ok('승인 완료', /승인 완료/.test(await tid('imp-head').innerText()));
    ok('승인 기록', /승인/.test(await tid('imp-approvals').innerText()));
    ok('승인 후 사진 추가 숨김', (await tid('imp-upload').count()) === 0);
    ok('승인 취소 버튼', (await tid('imp-revoke').count()) === 1);
    ok('개정 요청 버튼', (await tid('imp-revreq').count()) === 1);
    ok('다음 상태는 재점검 예정만', JSON.stringify(await tid('imp-state').locator('option').allInnerTexts()) === JSON.stringify(['상태 선택', '재점검 예정']));
    await shot('imp-approved');
  });

  await step('개선결과보고서 PDF·PPTX', async () => {
    const pdf = await download(() => tid('imp-pdf').click()); if (OUT) writeFileSync(`${OUT}/improve-report.pdf`, pdf.buf);
    ok('PDF', pdf.buf.subarray(0, 4).toString() === '%PDF', pdf.name);
    const pp = await download(() => tid('imp-pptx').click()); if (OUT) writeFileSync(`${OUT}/improve-report.pptx`, pp.buf);
    ok('PPTX', pp.buf.subarray(0, 2).toString() === 'PK', pp.name);
  });

  await step('목록·상태 필터', async () => {
    await go('/inspect/improve'); await tid('imp-table').waitFor();
    ok('목록 1건', (await tid('imp-row').count()) === 1);
    ok('승인 완료 표시', /승인 완료/.test(await tid('imp-row').first().innerText()));
    await shot('imp-list');
  });

  await step('7종 해상도 가로 넘침', async () => {
    await tid('imp-row').first().locator('a').first().click(); await tid('imp-detail').waitFor();
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) bad.push(`${w}px +${over}`);
      await shot(`imp-detail-${w}`);
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });

  await step('사업장 계정: 같은 사업장 검토 보임·승인 버튼 없음', async () => {
    const p = await login('imp-site@example.com', 'impsite123'); const prev = page; page = p;
    await go('/inspect'); await page.waitForTimeout(500);
    ok('메뉴 보임', (await page.locator('a[href="/inspect/improve"]').count()) >= 1);
    await go('/inspect/improve'); await tid('imp-table').waitFor({ timeout: 15000 });
    ok('목록 1건', (await tid('imp-row').count()) === 1);
    await tid('imp-row').first().locator('a').first().click(); await tid('imp-detail').waitFor();
    ok('승인·승인 취소 버튼 없음', (await tid('imp-approve').count()) === 0 && (await tid('imp-revoke').count()) === 0);
    ok('판단 입력 없음', (await tid('imp-judge').count()) === 0);
    ok('적정성 답·점수 입력 없음(본사 담당자 입력)', (await tid('imp-adq-cause').count()) === 0 && (await tid('imp-risk-save').count()) === 0);
    ok('점수 결과는 보임', /66\.7%/.test(await tid('imp-risk').innerText()));
    ok('사업장 계정 개정 요청 가능', (await tid('imp-revreq').count()) === 1);
    await shot('imp-site');
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
