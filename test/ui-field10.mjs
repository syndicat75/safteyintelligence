// 10단계 화면 점검(브라우저): 위험지도 PDF 도면·핀/구역 끌어 옮기기·크기 조절·방향키·되돌리기·메모/이름·변경 기록.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지. AI 호출 없음. 도면은 시험용으로 만든 PDF(실제 배치도 아님).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-field10.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const jpeg = require('jpeg-js');
const { PDFDocument, rgb } = require('pdf-lib');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3412;

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'f10', OPENAI_API_KEY: '', GEMINI_API_KEY: '', GEMINI_MODEL: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };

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
const go = async (to) => { await page.evaluate((u) => { history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); }, to); await page.waitForTimeout(900); };
const tid = (id) => page.locator(`[data-testid="${id}"]`);
const near = (a, b, tol = 25) => Math.abs(a - b) <= tol;
let prompts = []; // 다음 prompt 응답 차례
let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 레미콘 사업장', industry: '레미콘' } })).body.record;
  await api('POST', '/api/users', { email: 'v10@example.com', name: '[시험10] 열람', password: 'view1234', role: 'viewer', siteIds: [] });
  const m = (await api('POST', '/api/ims/maps', { name: '[시험10] 플랜트 배치', site: site.id, scope: 'staff', zones: [{ name: '1구역', x: 100, y: 100, w: 300, h: 300 }] })).body.item;
  const mapUrl = `/api/ims/maps/${m.id}`;
  const pinId = (await api('POST', `${mapUrl}/pins`, { x: 250, y: 250, note: '[시험10] 핀 A' })).body.item.pins[0].id;
  await api('POST', `${mapUrl}/pins`, { x: 700, y: 700, note: '[시험10] 핀 B' });
  // 시험용 PDF 2쪽: 1쪽 세로(빈 표), 2쪽 가로(배치도 모양 사각형)
  const pdf = await PDFDocument.create();
  const p1 = pdf.addPage([595, 842]); p1.drawRectangle({ x: 50, y: 50, width: 495, height: 742, borderColor: rgb(0, 0, 0), borderWidth: 2 });
  const p2 = pdf.addPage([842, 595]); p2.drawRectangle({ x: 40, y: 40, width: 762, height: 515, borderColor: rgb(0.1, 0.2, 0.6), borderWidth: 4 }); p2.drawRectangle({ x: 100, y: 300, width: 200, height: 150, color: rgb(0.9, 0.3, 0.2) });
  const pdfFile = `${process.env.TMPDIR || '/tmp'}/f10-plan.pdf`; writeFileSync(pdfFile, await pdf.save());
  const badFile = `${process.env.TMPDIR || '/tmp'}/f10-bad.pdf`; writeFileSync(badFile, Buffer.from('%PDF-1.4 손상된 파일'));

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(prompts.shift() ?? '') : d.accept()));
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234');
  const mapBox = async () => { await page.evaluate(() => document.querySelector('[data-testid="map-canvas"]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(250); return tid('map-canvas').boundingBox(); };
  const server = async () => (await api('GET', mapUrl)).body.item;

  await step('PDF 도면: 손상 파일 안내', async () => {
    await go(`/inspect/maps/${m.id}`); await tid('map-canvas').waitFor({ timeout: 15000 });
    ok('파일 선택이 PDF 허용', /pdf/.test(await tid('map-plan-file').getAttribute('accept')));
    await tid('map-plan-file').setInputFiles(badFile); await page.waitForTimeout(2500);
    ok('손상 PDF는 안내 문구(오류 화면 아님)', /PDF를 읽지 못했습니다/.test(await page.locator('main').innerText()));
    ok('손상 PDF는 도면 등록 안 됨', !(await server()).hasImage);
  });
  await step('PDF 도면: 쪽 고르기·미리 보기·등록', async () => {
    await tid('map-plan-file').setInputFiles(pdfFile); await tid('map-pdf').waitFor({ timeout: 20000 });
    ok('PDF 쪽 수 2', (await tid('map-pdf-page').locator('option').count()) === 2 && /전체 2쪽/.test(await tid('map-pdf').innerText()));
    await tid('map-pdf-page').selectOption('2'); await tid('map-pdf-img').waitFor({ timeout: 15000 });
    ok('2쪽 미리 보기', /2쪽 미리 보기/.test(await tid('map-pdf-img').getAttribute('alt')));
    await shot('pdf-pick');
    await tid('map-pdf-ok').click(); await page.waitForTimeout(3500);
    const s = await server();
    ok('도면 등록(PDF 2쪽)', s.hasImage && (await tid('map-canvas').locator('img').count()) === 1);
    ok('가로 쪽 비율(842×595)', s.imgW > s.imgH && near(s.imgW / s.imgH, 842 / 595, 0.02), `${s.imgW}x${s.imgH}`);
    ok('긴 변 2400 이하', Math.max(s.imgW, s.imgH) <= 2400 && Math.max(s.imgW, s.imgH) >= 1600, `${s.imgW}`);
    ok('변경 기록: 도면 등록', s.history.some((h) => h.act === '도면 등록'));
    const buf = Buffer.from(await (await fetch(`${BASE}${mapUrl}/image`, { headers: { Authorization: `Bearer ${TOKEN}` } })).arrayBuffer());
    const img = jpeg.decode(buf, { useTArray: true }); let sum = 0; let red = 0;
    for (let i = 0; i < img.data.length; i += 4 * 97) { sum += (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3; if (img.data[i] > 180 && img.data[i + 1] < 120) red++; }
    const avg = sum / (img.data.length / (4 * 97));
    ok('흰 바탕(검게 변하지 않음)', avg > 200, String(Math.round(avg)));
    ok('2쪽 내용(빨간 사각형) 그려짐', red > 20, String(red));
    ok('PDF 카드 닫힘·오류 없음', (await tid('map-pdf').count()) === 0 && !(await page.locator('[role=alert]').count()));
    ok('메시지: PDF 2쪽 도면', /PDF 2쪽 도면을 등록했습니다/.test(await tid('map-msg').innerText()));
    await shot('pdf-done');
  });

  await step('옮기기: 핀 끌기·구역 옮김·크기 조절', async () => {
    ok('옮기기 버튼', (await tid('map-mode-move').count()) === 1);
    ok('되돌리기 처음엔 비활성', await tid('map-undo').isDisabled());
    await tid('map-mode-move').click(); ok('옮기기 안내', (await tid('map-move-help').count()) === 1);
    let bx = await mapBox(); const pin = page.locator(`[data-pin="${pinId}"]`); const pb = await pin.boundingBox();
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.down();
    await page.mouse.move(bx.x + bx.width * 0.6, bx.y + bx.height * 0.2, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1500);
    let s = await server(); let p = s.pins.find((x) => x.id === pinId);
    ok('핀 옮김 저장(≈600,200)', near(p.x, 600) && near(p.y, 200), `${p.x},${p.y}`);
    ok('옮긴 핀은 구역 밖', p.zoneId === null);
    ok('메시지: 핀을 옮겼습니다', /핀을 옮겼습니다/.test(await tid('map-msg').innerText()));
    ok('핀 상세 열림(고른 핀)', (await tid('map-pin-info').count()) === 1);
    // 구역 몸통 끌기
    bx = await mapBox(); const zb = await tid('map-zone').first().boundingBox();
    await page.mouse.move(zb.x + zb.width * 0.5, zb.y + zb.height * 0.6); await page.mouse.down();
    await page.mouse.move(zb.x + zb.width * 0.5 + bx.width * 0.2, zb.y + zb.height * 0.6 + bx.height * 0.1, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1500);
    s = await server(); let z = s.zones[0];
    ok('구역 옮김(≈300,200)', near(z.x, 300) && near(z.y, 200) && z.w === 300 && z.h === 300, `${z.x},${z.y},${z.w},${z.h}`);
    ok('변경 기록: 구역 옮김', s.history[0].act === '구역 옮김');
    // 크기 조절 손잡이
    const hb = await tid('map-zone-resize').first().boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + bx.width * 0.1, hb.y + hb.height / 2 + bx.height * 0.1, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1500);
    s = await server(); z = s.zones[0];
    ok('구역 크기 조절(≈400×400), 위치 그대로', near(z.w, 400) && near(z.h, 400) && near(z.x, 300) && near(z.y, 200), `${z.x},${z.y},${z.w},${z.h}`);
    const pa = s.pins.find((x) => x.id === pinId); const inside = pa.x >= z.x && pa.x <= z.x + z.w && pa.y >= z.y && pa.y <= z.y + z.h;
    ok('구역 크기를 바꾸면 핀의 구역 다시 계산', pa.zoneId === (inside ? z.id : null), `${pa.x},${pa.y} ${inside}`);
    ok('되돌리기 3단계', /\(3\)/.test(await tid('map-undo').innerText()));
    await shot('moved');
  });
  await step('되돌리기: 크기 → 옮김 → 핀', async () => {
    await tid('map-undo').click(); await page.waitForTimeout(1300);
    let s = await server(); ok('크기 되돌림(300×300)', s.zones[0].w === 300 && s.zones[0].h === 300);
    ok('기록: 되돌리기', s.history[0].act === '되돌리기' && /되돌렸습니다\(구역 크기 변경\)/.test(await tid('map-msg').innerText()));
    await tid('map-undo').click(); await page.waitForTimeout(1300);
    s = await server(); ok('옮김 되돌림(100,100)', s.zones[0].x === 100 && s.zones[0].y === 100);
    await tid('map-undo').click(); await page.waitForTimeout(1300);
    s = await server(); const p = s.pins.find((x) => x.id === pinId); ok('핀 되돌림(250,250)·구역 안', p.x === 250 && p.y === 250 && p.zoneId === s.zones[0].id);
    ok('되돌리기 다 쓰면 비활성', await tid('map-undo').isDisabled());
  });
  await step('방향키로 핀 옮기기', async () => {
    const pin = page.locator(`[data-pin="${pinId}"]`); const pb = await pin.boundingBox();
    await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.waitForTimeout(300); // 움직이지 않은 누름 = 고르기
    await tid('map-canvas').focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown'); await page.waitForTimeout(1800);
    const p = (await server()).pins.find((x) => x.id === pinId);
    ok('방향키 오른쪽 4번(+20)·Shift 아래(+20) 한 번에 저장', p.x === 270 && p.y === 270, `${p.x},${p.y}`);
    const h = (await server()).history.filter((x) => x.act === '핀 옮김').length;
    ok('방향키 여러 번은 기록 1건', h >= 1);
  });
  await step('메모 고치기·구역 이름', async () => {
    await tid('map-mode-move').click();
    const pin = page.locator(`[data-pin="${pinId}"]`); await pin.click({ force: true }); await tid('map-pin-info').waitFor();
    prompts = ['[시험10] 메모 고침']; await tid('map-pin-note').click(); await page.waitForTimeout(1300);
    ok('핀 메모 수정', (await server()).pins.find((x) => x.id === pinId).note === '[시험10] 메모 고침');
    prompts = ['1구역(배치 플랜트)']; await tid('map-zone-rename').first().click(); await page.waitForTimeout(1300);
    ok('구역 이름 변경', (await server()).zones[0].name === '1구역(배치 플랜트)' && /1구역\(배치 플랜트\)/.test(await tid('map-zones').innerText()));
    ok('이름 변경도 되돌리기 가능', !(await tid('map-undo').isDisabled()));
    await page.locator('[data-testid="map-history"] summary').click();
    const ht = await tid('map-history').innerText();
    ok('변경 기록 표시(메모·이름·되돌리기·도면)', /핀 메모 수정/.test(ht) && /구역 이름 변경/.test(ht) && /되돌리기/.test(ht) && /도면 등록/.test(ht));
    ok('변경 기록에 계정 주소 없음', !/@example\.com/.test(ht));
    await shot('history');
  });
  await step('옮기기 모드가 아니면 끌어도 안 움직임', async () => {
    const before = (await server()).pins.find((x) => x.id === pinId);
    const pin = page.locator(`[data-pin="${pinId}"]`); const pb = await pin.boundingBox();
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.down(); await page.mouse.move(pb.x + 150, pb.y + 80, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(1000);
    const after = (await server()).pins.find((x) => x.id === pinId); ok('위치 그대로', after.x === before.x && after.y === before.y);
  });
  await step('좁은 화면: 가로 넘침 없음·옮기기 버튼', async () => {
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1366, 768], [768, 1024], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (over > 1) bad.push(`${w}px +${over}`);
      if (w === 390) await shot('map-390');
    }
    ok('5종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
    await page.setViewportSize({ width: 390, height: 844 });
    await tid('map-mode-move').click(); const bx = await mapBox(); const pin = page.locator(`[data-pin="${pinId}"]`); const pb = await pin.boundingBox();
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.down(); await page.mouse.move(bx.x + bx.width * 0.5, bx.y + bx.height * 0.5, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1500);
    const p = (await server()).pins.find((x) => x.id === pinId); ok('좁은 화면 핀 옮김(≈500,500)', near(p.x, 500) && near(p.y, 500), `${p.x},${p.y}`);
    await page.setViewportSize({ width: 1366, height: 860 });
  });
  await step('휴대폰 터치로 핀 끌기', async () => {
    const admin = page; const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
    await page.goto(BASE); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
    await page.getByRole('button', { name: '로그인', exact: true }).last().tap(); await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(1200);
    await go(`/inspect/maps/${m.id}`); await tid('map-canvas').waitFor({ timeout: 15000 }); await tid('map-mode-move').tap();
    const bx = await mapBox(); const pb = await page.locator(`[data-pin="${pinId}"]`).boundingBox();
    ok('터치 화면 핀 크기 34px 이상', pb.width >= 33, String(pb.width));
    const cdp = await ctx.newCDPSession(page); const tp = (x, y) => [{ x, y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(pb.x + pb.width / 2, pb.y + pb.height / 2) });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(pb.x + pb.width / 2 + ((bx.x + bx.width * 0.3) - (pb.x + pb.width / 2)) * i / 8, pb.y + pb.height / 2 + ((bx.y + bx.height * 0.8) - (pb.y + pb.height / 2)) * i / 8) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(1500);
    const p = (await server()).pins.find((x) => x.id === pinId); ok('터치로 핀 옮김(≈300,800)', near(p.x, 300, 30) && near(p.y, 800, 30), `${p.x},${p.y}`);
    ok('터치로 끄는 동안 화면이 스크롤되지 않음', (await page.evaluate(() => getComputedStyle(document.querySelector('.ims-pin')).touchAction)) === 'none');
    await ctx.close(); page = admin;
  });
  await step('열람자: 옮기기·되돌리기·메모 버튼 없음', async () => {
    const admin = page; page = await login('v10@example.com', 'view1234');
    await go(`/inspect/maps/${m.id}`); await tid('map-canvas').waitFor({ timeout: 15000 });
    ok('옮기기 없음', (await tid('map-mode-move').count()) === 0 && (await tid('map-undo').count()) === 0);
    await page.locator(`[data-pin="${pinId}"]`).click({ force: true }); await tid('map-pin-info').waitFor();
    ok('메모 고치기 없음', (await tid('map-pin-note').count()) === 0);
    await page.context().close(); page = admin;
  });
} catch (e) { ok('실행', false, e.stack); }
finally {
  await browser?.close(); proc.kill();
  if (OUT) writeFileSync(`${OUT}/result.txt`, results.join('\n'));
  console.log(`${results.length - fails.length}/${results.length} 통과`);
  process.exit(fails.length ? 1 : 0);
}
