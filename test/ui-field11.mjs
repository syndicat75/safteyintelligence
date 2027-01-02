// 11단계 2차 화면 점검(브라우저): 점검 사진·모바일 점검표 항목 음성 메모(녹음→들어 보기→저장→듣기→지우기), 앱 안 설비 QR 스캔
// (카메라 영상·QR 사진 두 방식, 이 앱이 아닌 QR은 열지 않음), 열람자 화면, 휴대폰 폭.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지. AI 호출 없음.
// 마이크·카메라는 Chromium 가짜 장치(삐 소리·QR 그림을 반복하는 영상)를 쓴다. 실제 목소리·현장 영상 없음. ffmpeg 필요.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-field11.mjs [캡처 폴더]
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const jpeg = require('jpeg-js');
const QR = require('qrcode');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const TMP = mkdtempSync(join(tmpdir(), 'ui-field11-'));
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3419;

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'p11', OPENAI_API_KEY: '', GEMINI_API_KEY: '', GEMINI_MODEL: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const fsDoc = async (path) => (await (await fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })).json()).fields;

const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
let page; const errs = []; const api5 = []; const dialogs = []; const reqs = [];
const shot = async (name, p = page) => { if (OUT && p) await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }).catch(() => {}); };
const step = async (name, fn) => {
  const before = errs.length; const b5 = api5.length; const t = Date.now();
  try { await fn(); } catch (e) { ok(`${name} (실행)`, false, e.message.split('\n')[0]); await shot(`fail-${name.replace(/[^가-힣a-z0-9]+/gi, '_')}`); }
  const ne = errs.slice(before); const n5 = api5.slice(b5);
  if (ne.length || n5.length) ok(`${name} — 화면 오류·서버 5xx 없음`, false, [...ne, ...n5].slice(0, 3).join(' | '));
  console.error(`· ${name} ${Date.now() - t}ms`);
};
const tidOn = (p) => (id) => p.locator(`[data-testid="${id}"]`);
const go = async (p, to) => { await p.evaluate((u) => { history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); }, to); await p.waitForTimeout(900); };
const waitFor = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
const mk = (w, hh, seed) => { const data = Buffer.alloc(w * hh * 4); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const v = 120 + ((x * 3 + y * 2 + seed * 41) % 90); data[o] = v; data[o + 1] = (v * 2 + seed) % 255; data[o + 2] = 140; data[o + 3] = 255; } return jpeg.encode({ data, width: w, height: hh }, 85).data; };

let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const site1 = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 레미콘 사업장', industry: '레미콘' } })).body.record.id;
  await api('POST', '/api/users', { email: 'v11@example.com', name: '[시험11] 열람', password: 'view1234', role: 'viewer', siteIds: [] });
  const ins = (await api('POST', '/api/inspect', { title: '[시험11] 믹서 순회', type: '일상점검', industry: '레미콘', area: '믹서동', scope: 'staff' })).body.inspection;
  { const fd = new FormData(); fd.append('work', new Blob([mk(800, 600, 1)], { type: 'image/jpeg' }), 'a.jpg'); fd.append('name', '믹서 하부'); await fetch(`${BASE}/api/inspect/${ins.id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: fd }); }
  const eq = (await api('POST', '/api/ims/equip', { name: '[시험11] 2호 믹서', site: site1 })).body.item;
  const eq2 = (await api('POST', '/api/ims/equip', { name: '[시험11] 벨트컨베이어', site: site1 })).body.item;
  const tok = (await fsDoc(`imp_equip/${eq.id}`)).qrToken.stringValue;
  const tpl = (await api('POST', '/api/ims/cl/generate', { ctype: '정기 안전점검', site: site1, userItems: ['[시험11] 믹서 덮개 상태'] })).body.item;
  const run = (await api('POST', `/api/ims/cl/${tpl.id}/copy`, { kind: 'run' })).body.item;

  // QR 그림: 이 앱 설비 QR(카메라 영상용 y4m 포함)·다른 주소 QR·일반 글자 QR
  const appUrl = `${BASE}/q/${tok}`;
  await QR.toFile(join(TMP, 'app.png'), appUrl, { width: 480, margin: 4 });
  await QR.toFile(join(TMP, 'other.png'), `https://example.com/q/${tok}`, { width: 480, margin: 4 });
  await QR.toFile(join(TMP, 'text.png'), '안전 제일 — 일반 글자 QR', { width: 480, margin: 4 });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', join(TMP, 'app.png'), '-vf', 'pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p', '-t', '2', '-r', '10', join(TMP, 'app.y4m')]);

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' },
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${join(TMP, 'app.y4m')}`] });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  await ctx.grantPermissions(['microphone', 'camera'], { origin: BASE });
  const login = async (email, pw, c = ctx) => {
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('request', (r) => reqs.push(r.url()));
    p.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234'); const tid = tidOn(page);
  const noCam = (p = page) => p.evaluate(() => { window.__gum0 ||= navigator.mediaDevices.getUserMedia; const g = window.__gum0.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = (c) => (c?.video ? Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })) : g(c)); });
  const server = async () => (await api('GET', `/api/inspect/${ins.id}`)).body.photos[0];
  let timerText = '';
  const record = async (scope, ms = 1800) => {
    await scope.locator('[data-testid="voice-start"]').click();
    await scope.locator('[data-testid="voice-timer"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(ms);
    timerText = await scope.locator('[data-testid="voice-timer"]').innerText().catch(() => '');
    await scope.locator('[data-testid="voice-stop"]').click();
    await scope.locator('[data-testid="voice-preview"]').waitFor({ timeout: 10000 });
  };

  await step('점검 사진: 음성 메모 녹음·들어 보기·저장', async () => {
    await go(page, `/inspect/${ins.id}`); await tid('ins-voice').waitFor({ timeout: 20000 });
    ok('음성 메모 없으면 접힘', !(await tid('ins-voice').evaluate((d) => d.open)));
    await tid('ins-voice').locator('summary').click();
    const box = tid('ins-voices');
    ok('녹음 안내(글자 변환·외부 전송 없음)', /글자로 바꾸지 않으며 외부로 보내지 않/.test(await box.innerText()));
    await record(box);
    ok('들어 보기 소리 있음', await page.evaluate(() => { const a = document.querySelector('[data-testid="voice-preview"]'); return !!a?.src?.startsWith('blob:'); }));
    ok('녹음 중 시간 표시(최대 2:00)', /녹음 중 0:0[1-9] \/ 2:00/.test(timerText), timerText);
    await box.locator('[data-testid="voice-save"]').click();
    ok('저장 안내', await waitFor(async () => /저장했습니다/.test(await tid('ins-voices-note').innerText().catch(() => ''))));
    ok('목록 1개', await waitFor(async () => (await box.locator('[data-testid="voice-item"]').count()) === 1));
    const v = (await server()).voices; ok('서버 1개·녹음 형식', v.length === 1 && /^audio\//.test(v[0].type), JSON.stringify(v));
    ok('녹음 길이 기록(1초 이상)', v[0]?.sec >= 1, String(v[0]?.sec));
    await shot('voice-photo');
  });

  await step('점검 사진: 버리기·듣기·지우기', async () => {
    const box = tid('ins-voices');
    await record(box, 900); await box.locator('[data-testid="voice-discard"]').click();
    ok('버리기 → 저장 안 함', (await server()).voices.length === 1 && (await box.locator('[data-testid="voice-start"]').count()) === 1);
    const before = reqs.length;
    await box.locator('[data-testid="voice-play"]').first().click();
    ok('듣기 → 재생기', await waitFor(async () => (await box.locator('[data-testid="voice-audio"]').count()) === 1));
    ok('듣기는 누를 때만 받음', reqs.slice(before).some((u) => /\/voice\/[\w]+$/.test(u)));
    ok('재생 시간 읽힘', await waitFor(() => page.evaluate(() => { const a = document.querySelector('[data-testid="voice-audio"]'); return a && a.readyState >= 1; })));
    const n = dialogs.length;
    await box.locator('[data-testid="voice-del"]').first().click();
    ok('지우기 확인 창', /되살릴 수 없습니다/.test(dialogs[n] || ''), dialogs[n]);
    ok('지움', await waitFor(async () => (await server()).voices.length === 0));
    ok('목록 비움', await waitFor(async () => (await box.locator('[data-testid="voice-item"]').count()) === 0));
  });

  await step('마이크 거절 안내', async () => {
    const c2 = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const p2 = await login('admin@example.com', 'admin1234', c2);
    await p2.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })); });
    await go(p2, `/inspect/${ins.id}`); await p2.locator('[data-testid="ins-voice"]').waitFor({ timeout: 20000 }); await p2.locator('[data-testid="ins-voice"] summary').click();
    await p2.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })); });
    await p2.locator('[data-testid="voice-start"]').click();
    ok('허용 안내 문구', await waitFor(async () => /마이크 사용이 허용되지 않았습니다/.test(await p2.locator('[data-testid="voice-msg"]').innerText().catch(() => ''))));
    await p2.evaluate(() => { window.MediaRecorder = undefined; });
    await p2.locator('[data-testid="voice-start"]').click();
    ok('미지원 브라우저 안내', await waitFor(async () => /지원하지 않습니다/.test(await p2.locator('[data-testid="voice-msg"]').innerText().catch(() => ''))));
    await c2.close();
  });

  await step('설비 관리: QR 사진으로 읽기 → 설비 화면', async () => {
    await go(page, '/inspect/equip'); await tid('eq-qr-scan').waitFor({ timeout: 20000 });
    ok('QR 해석기는 처음에 받지 않음', !reqs.some((u) => /jsQR-.*\.js/.test(u)));
    await noCam(); await tid('eq-qr-scan').click(); await tid('qr-dialog').waitFor();
    ok('카메라 거절 → 사진으로 읽기 안내', await waitFor(async () => /카메라 사용이 허용되지 않았습니다/.test(await tid('qr-msg').innerText().catch(() => ''))));
    await tid('qr-file').setInputFiles(join(TMP, 'app.png'));
    ok('QR 해석기는 읽을 때 받음', await waitFor(async () => reqs.some((u) => /jsQR-.*\.js/.test(u)), 10000) || await page.evaluate(() => typeof window.BarcodeDetector === 'function'));
    ok('설비 화면으로 이동', await waitFor(async () => page.url().endsWith(`/inspect/equip/${eq.id}`)), page.url());
    ok('창 닫힘', (await tid('qr-dialog').count()) === 0);
  });

  await step('이 앱이 아닌 QR은 열지 않음', async () => {
    await go(page, '/inspect/equip'); await noCam(); await tid('eq-qr-scan').click(); await tid('qr-dialog').waitFor();
    const url0 = page.url();
    await tid('qr-file').setInputFiles(join(TMP, 'other.png'));
    ok('다른 주소 QR 거절 안내', await waitFor(async () => /이 앱의 설비 QR이 아닙니다/.test(await tid('qr-msg').innerText().catch(() => ''))));
    ok('내용만 보여 줌(링크 아님)', /example\.com/.test(await tid('qr-text').innerText()) && (await tid('qr-text').locator('a').count()) === 0);
    await tid('qr-file').setInputFiles(join(TMP, 'text.png'));
    ok('일반 글자 QR 거절', await waitFor(async () => /일반 글자 QR/.test(await tid('qr-text').innerText().catch(() => ''))));
    await tid('qr-file').setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: mk(400, 300, 5) });
    ok('QR 없는 사진 안내', await waitFor(async () => /QR을 찾지 못했습니다/.test(await tid('qr-msg').innerText().catch(() => ''))));
    ok('화면 이동 없음', page.url() === url0);
    await shot('qr-other');
    await tid('qr-close').click(); ok('닫기', (await tid('qr-dialog').count()) === 0);
  });

  await step('점검표 현장 점검: 카메라로 설비 QR 읽기(화면 이동 없이)', async () => {
    await go(page, `/inspect/run/${run.id}`); await tid('run-qr').waitFor({ timeout: 20000 });
    await page.locator('[data-testid="run-finding"], [data-testid="run-item"] input.input').first().fill('현장 메모 입력 중');
    await page.evaluate(() => { const g = (window.__gum0 || navigator.mediaDevices.getUserMedia).bind(navigator.mediaDevices); window.__cam = 0; navigator.mediaDevices.getUserMedia = (c) => { if (c?.video) window.__cam++; return g(c); }; });
    await tid('run-qr').click(); await tid('qr-dialog').waitFor();
    ok('카메라 영상 요청(후면)', await waitFor(() => page.evaluate(() => window.__cam === 1), 10000));
    ok('카메라로 설비 인식', await waitFor(async () => (await tid('run-scanned').count()) === 1, 20000));
    ok('설비 이름 표시', /2호 믹서/.test(await tid('run-scanned').innerText()));
    ok('점검 화면 유지(입력 보존)', page.url().endsWith(`/inspect/run/${run.id}`) && (await page.locator('[data-testid="run-item"] input.input').first().inputValue()) === '현장 메모 입력 중');
    ok('카메라 꺼짐', await page.evaluate(() => !document.querySelector('[data-testid="qr-video"]')));
    ok('설비 이력 링크', (await tid('run-scanned').locator(`a[href="/inspect/equip/${eq.id}"]`).count()) === 1);
    await shot('run-qr');
  });

  await step('점검표 항목: 음성 메모 저장(입력 버전과 무관)', async () => {
    const item = tid('run-item').first(); const box = item.locator('[data-testid="run-voices"]');
    const v0 = (await api('GET', `/api/ims/cl/${run.id}`)).body.item.version;
    await record(box); await box.locator('[data-testid="voice-save"]').click();
    ok('항목 목록 1개', await waitFor(async () => (await box.locator('[data-testid="voice-item"]').count()) === 1));
    const g = (await api('GET', `/api/ims/cl/${run.id}`)).body.item; const iid = g.items[0].id;
    ok('서버 항목 음성 1개', (g.voices[iid] || []).length === 1);
    ok('점검 입력 버전 그대로', g.version === v0);
    ok('입력 중 내용 보존', (await page.locator('[data-testid="run-item"] input.input').first().inputValue()) === '현장 메모 입력 중');
    await box.locator('[data-testid="voice-play"]').click();
    ok('항목 음성 듣기', await waitFor(async () => (await box.locator('[data-testid="voice-audio"]').count()) === 1));
  });

  await step('열람자: 듣기만(녹음·지우기·QR 확인 없음)', async () => {
    const c3 = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const p3 = await login('v11@example.com', 'view1234', c3); const t3 = tidOn(p3);
    const v = await fetch(`${BASE}/api/inspect/photos/${(await server()).id}/voice`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: (() => { const fd = new FormData(); fd.append('audio', new Blob([Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(400, 7)])]), 'm.webm'); return fd; })() });
    ok('관리자 녹음 준비', v.status === 200);
    await go(p3, `/inspect/${ins.id}`); await t3('ins-voices').waitFor({ timeout: 20000 });
    ok('열람자 목록 보임', (await t3('voice-item').count()) === 1);
    ok('열람자 녹음 단추 없음', (await t3('voice-start').count()) === 0);
    ok('열람자 지우기 없음', (await t3('voice-del').count()) === 0);
    await c3.close();
  });

  await step('휴대폰 폭: 녹음기·QR 창이 화면 안', async () => {
    const c4 = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    const p4 = await login('admin@example.com', 'admin1234', c4); const t4 = tidOn(p4);
    for (const [w, h] of [[360, 740], [390, 844]]) {
      await p4.setViewportSize({ width: w, height: h });
      await go(p4, `/inspect/run/${run.id}`); await t4('run-qr').waitFor({ timeout: 20000 });
      ok(`${w}px 가로 넘침 없음(점검표)`, await p4.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await t4('run-qr').click(); await t4('qr-dialog').waitFor();
      const r = await t4('qr-dialog').boundingBox(); ok(`${w}px QR 창 화면 안`, r && r.x >= 0 && r.x + r.width <= w + 1, JSON.stringify(r));
      await p4.waitForTimeout(600); if (w === 360) await shot('w360-qr', p4);
      if (await t4('qr-close').count()) await t4('qr-close').click();
      await go(p4, `/inspect/${ins.id}`); await t4('ins-voice').waitFor({ timeout: 20000 });
      ok(`${w}px 가로 넘침 없음(사진)`, await p4.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      if (w === 360) await shot('w360-voice', p4);
    }
    await c4.close();
  });

  await step('설비 QR 조회 권한: 다른 설비 QR은 해당 설비', async () => {
    const t2 = (await fsDoc(`imp_equip/${eq2.id}`)).qrToken.stringValue;
    await QR.toFile(join(TMP, 'eq2.png'), `${BASE}/q/${t2}`, { width: 400, margin: 4 });
    await go(page, `/inspect/run/${run.id}`); await tid('run-qr').waitFor({ timeout: 20000 });
    await noCam(); await tid('run-qr').click(); await tid('qr-dialog').waitFor();
    await tid('qr-file').setInputFiles(join(TMP, 'eq2.png'));
    ok('두 번째 설비 인식', await waitFor(async () => /벨트컨베이어/.test(await tid('run-scanned').innerText().catch(() => ''))));
  });

  ok('외부 주소 요청 없음', !reqs.some((u) => !u.startsWith(BASE) && !u.startsWith('blob:') && !u.startsWith('data:') && !/127\.0\.0\.1:(9099|8080|9199)/.test(u)), reqs.filter((u) => !u.startsWith(BASE) && !u.startsWith('blob:') && !u.startsWith('data:')).slice(0, 3).join(' '));
} catch (e) { ok('실행', false, e.stack || e.message); }
finally { await browser?.close().catch(() => {}); proc.kill(); }
console.log(results.join('\n'));
console.log(`\n${results.length - fails.length}/${results.length} 통과`);
process.exit(fails.length ? 1 : 0);
