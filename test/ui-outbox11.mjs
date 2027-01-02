// 11단계 1차 화면 점검(브라우저): 통신이 끊긴 현장에서 등록한 사진을 이 기기 대기열에 보관했다가 연결되면 자동으로 보내기.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지. AI 호출 없음. 사진은 시험용으로 만든 가상 이미지.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-outbox11.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const jpeg = require('jpeg-js');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3417;

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'p11', OPENAI_API_KEY: '', GEMINI_API_KEY: '', GEMINI_MODEL: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };

const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
let page; const errs = []; const api5 = []; let dialogs = []; let sim504 = false; // 시험이 일부러 만든 504는 서버 오류로 세지 않음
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
const mk = (w, hh, seed) => { const data = Buffer.alloc(w * hh * 4); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const v = 120 + ((x * 3 + y * 2 + seed * 41) % 90); data[o] = v; data[o + 1] = (v + seed * 23) % 255; data[o + 2] = 90 + seed * 9; data[o + 3] = 255; } return jpeg.encode({ data, width: w, height: hh }, 88).data; };
const file = (i) => ({ name: `현장${i}.jpg`, mimeType: 'image/jpeg', buffer: mk(800, 600, i) });
// 이 기기 대기열(IndexedDB) 직접 읽기 — 건수·상태·계정·사진 크기만
const idbRows = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('si-outbox', 1); r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'key' }).createIndex('uid', 'uid'); r.onsuccess = () => { const g = r.result.transaction('items').objectStore('items').getAll(); g.onsuccess = () => { res(g.result.map((x) => ({ uid: x.uid, kind: x.kind, target: x.target, state: x.state, name: x.fields?.name, masks: x.fields?.masks, work: x.work?.size || 0, type: x.work?.type, err: x.lastError }))); r.result.close(); }; }; r.onerror = () => res([]); }));

let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  await api('POST', '/api/users', { email: 'u11@example.com', name: '[시험11] 담당', password: 'user1234', role: 'user', siteIds: [] });
  const UTOK = await signIn('u11@example.com', 'user1234');
  const ins = (await api('POST', '/api/inspect', { title: '[시험11] 석산 파쇄장 순회', type: '일상점검', industry: '석산', area: '파쇄장', scope: 'staff' })).body.inspection;
  const server = async (id = ins.id) => (await api('GET', `/api/inspect/${id}`)).body;
  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const login = async (email, pw, c = ctx) => {
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500 && !(sim504 && r.status() === 504)) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234'); let tid = tidOn(page);
  const adminUid = await page.evaluate(() => null);

  await step('연결됨·대기열 없음: 상단 표시 없음', async () => {
    ok('보낼 사진 표시 없음', (await tid('outbox-btn').count()) === 0);
  });

  await step('통신 끊김에서 등록 → 이 기기 대기열(가림 반영)', async () => {
    await go(page, `/inspect/${ins.id}`); await tid('ins-stage').or(tid('ins-camera')).first().waitFor({ timeout: 20000 });
    await tid('ins-file').setInputFiles([file(1), file(2), file(3)]); await page.waitForFunction(() => document.querySelectorAll('[data-testid="ins-prep"]').length === 3, null, { timeout: 20000 });
    await tid('ins-mask-mode').first().click();
    const bx = await tid('ins-prep').first().locator('.ins-prep-img').boundingBox();
    await page.mouse.move(bx.x + bx.width * 0.05, bx.y + bx.height * 0.05); await page.mouse.down(); await page.mouse.move(bx.x + bx.width * 0.3, bx.y + bx.height * 0.3, { steps: 5 }); await page.mouse.up();
    await ctx.setOffline(true); await page.waitForTimeout(300);
    await tid('ins-upload').click();
    ok('대기열 안내 문구', await waitFor(async () => /대기열에 넣었습니다/.test(await tid('ins-note').innerText().catch(() => ''))), await tid('ins-note').innerText().catch(() => ''));
    ok('준비 목록에서 빠짐', (await tid('ins-prep').count()) === 0);
    ok('상단 보낼 사진 3', (await tid('outbox-count').innerText()) === '3');
    ok('이 점검 대기 안내', /3장/.test(await tid('ins-queued').innerText()));
    const rows = await idbRows(page);
    ok('대기열 3건 모두 대기·점검·JPEG', rows.length === 3 && rows.every((r) => r.state === 'wait' && r.kind === 'inspect' && r.target === ins.id && r.type === 'image/jpeg' && r.work > 5000), JSON.stringify(rows));
    ok('가림 영역이 대기열 항목에 포함', rows.some((r) => JSON.parse(r.masks || '[]').length === 1));
    ok('서버에는 아직 0장', (await server()).photos.length === 0);
    await tid('outbox-btn').click(); await tid('outbox-pop').waitFor();
    ok('창: 연결 끊김 안내', /연결 끊김/.test(await tid('outbox-net').innerText()));
    ok('창: 항목 3·지금 보내기 단추', (await tid('outbox-item').count()) === 3 && (await tid('outbox-send').count()) === 1);
    await shot('offline-queued');
    await tid('outbox-btn').click();
  });

  await step('새로 고침해도 남음(연결 후 보내기 실패 흉내)', async () => {
    // 연결은 되었지만 사진 전송만 끊기는 상황: 사진 올리기 요청을 막고 새로 고침
    await page.route('**/api/inspect/*/photos', (r) => r.abort('internetdisconnected'));
    await ctx.setOffline(false); await page.reload(); await page.waitForSelector('main.content', { timeout: 30000 }); tid = tidOn(page);
    ok('새로 고침 후 보낼 사진 3', await waitFor(async () => (await tid('outbox-count').innerText().catch(() => '')) === '3'));
    await page.waitForTimeout(1500);
    const rows = await idbRows(page);
    ok('전송 실패는 다시 시도 대기로 남음(확인 필요 아님)', rows.length === 3 && rows.every((r) => r.state === 'wait'), JSON.stringify(rows.map((r) => r.state)));
    ok('서버 여전히 0장', (await server()).photos.length === 0);
  });

  await step('연결 복구 → 자동 보내기 → 점검 화면 반영', async () => {
    await page.unroute('**/api/inspect/*/photos');
    await go(page, `/inspect/${ins.id}`);
    await page.evaluate(() => dispatchEvent(new Event('online')));
    ok('대기열 비워짐', await waitFor(async () => (await idbRows(page)).length === 0, 30000));
    ok('상단 표시 사라짐', await waitFor(async () => (await tid('outbox-btn').count()) === 0));
    const d = await server();
    ok('서버 3장·이름 순서', d.photos.length === 3 && d.photos.map((p) => p.name).join(',') === '현장1,현장2,현장3', d.photos.map((p) => p.name).join(','));
    ok('가림 기록 유지(1장)', d.photos.filter((p) => p.masked).length === 1);
    ok('화면 사진 목록 3장(새로 읽음)', await waitFor(async () => (await tid('ins-thumb').count()) === 3));
  });

  await step('응답만 끊김 → 다시 보내도 중복 등록 없음', async () => {
    // 서버에는 저장되지만 응답이 오지 않는 상황
    // 서버에는 저장되지만 게이트웨이 시간 초과(504)로 응답을 받지 못하는 상황(첫 요청은 서버까지 보내고, 이후 요청은 서버에 닿지 않음)
    let first = true; sim504 = true;
    await page.route('**/api/inspect/*/photos', async (r) => { if (first) { first = false; await r.fetch().catch(() => null); } return r.fulfill({ status: 504, contentType: 'text/plain', body: 'gateway timeout' }); });
    await tid('ins-file').setInputFiles([file(4)]); await tid('ins-prep').waitFor();
    await tid('ins-upload').click();
    ok('응답 시간 초과 → 대기열 1(다시 시도 대기)', await waitFor(async () => { const r = await idbRows(page); return r.length === 1 && r[0].state === 'wait'; }));
    ok('서버에는 이미 4장', (await server()).photos.length === 4);
    await page.unroute('**/api/inspect/*/photos'); sim504 = false;
    await tid('outbox-btn').click(); await tid('outbox-send').click();
    ok('다시 보내면 이미 등록됨으로 정리', await waitFor(async () => (await idbRows(page)).length === 0));
    ok('결과 안내: 이미 등록됨 1', await waitFor(async () => /이미 등록됨 1/.test(await tid('outbox-last').innerText().catch(() => ''))), await tid('outbox-last').innerText().catch(() => ''));
    ok('서버 4장 그대로(중복 없음)', (await server()).photos.length === 4);
    await page.keyboard.press('Escape');
  });

  let ins2;
  await step('보낼 곳이 삭제됨 → 확인 필요·지우기', async () => {
    ins2 = (await api('POST', '/api/inspect', { title: '[시험11] 삭제될 점검', type: '일상점검', scope: 'staff' })).body.inspection;
    await go(page, `/inspect/${ins2.id}`); await tid('ins-file').waitFor({ state: 'attached' });
    await ctx.setOffline(true);
    await tid('ins-file').setInputFiles([file(5), file(6)]); await page.waitForFunction(() => document.querySelectorAll('[data-testid="ins-prep"]').length === 2);
    await tid('ins-upload').click(); ok('대기열 2', await waitFor(async () => (await idbRows(page)).length === 2));
    await api('DELETE', `/api/inspect/${ins2.id}`);
    await ctx.setOffline(false); await page.evaluate(() => dispatchEvent(new Event('online')));
    ok('둘 다 확인 필요', await waitFor(async () => { const r = await idbRows(page); return r.length === 2 && r.every((x) => x.state === 'error'); }), JSON.stringify(await idbRows(page)));
    ok('상단 확인 표시', await waitFor(async () => /확인 2/.test(await tid('outbox-btn').innerText())));
    await tid('outbox-btn').click();
    ok('오류 문구 표시', (await tid('outbox-err').count()) === 2, await tid('outbox-err').first().innerText().catch(() => ''));
    await shot('outbox-error');
    dialogs = [];
    await tid('outbox-del').first().click(); await page.waitForTimeout(500);
    ok('지우기 확인 창', dialogs.some((m) => /되살릴 수 없습니다/.test(m)));
    ok('1건 남음', (await idbRows(page)).length === 1);
    await api('POST', `/api/inspect/${ins2.id}/restore`).catch(() => null);
  });

  await step('다른 계정 로그인: 보이지도 보내지도 않음', async () => {
    const left = await idbRows(page);
    dialogs = [];
    await page.getByRole('button', { name: '사용자 메뉴' }).click();
    await page.getByRole('button', { name: '로그아웃' }).first().click();
    await page.waitForTimeout(800);
    ok('로그아웃 전 안내(남은 사진 1장)', dialogs.some((m) => /보내지 않은 사진 1장/.test(m)), dialogs.join(' | '));
    await page.waitForSelector('#account-id', { timeout: 20000 });
    await page.fill('#account-id', 'u11@example.com'); await page.fill('#account-password', 'user1234');
    await page.getByRole('button', { name: '로그인', exact: true }).last().click(); await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(2500);
    ok('다른 계정: 상단 표시 없음', (await tid('outbox-btn').count()) === 0);
    const rows = await idbRows(page);
    ok('이전 계정 항목은 그대로(상태 포함)', rows.length === left.length && rows.every((r) => r.state === left[0].state && r.uid === left[0].uid));
  });

  await step('개선 후 사진도 대기열로 보냄', async () => {
    // 담당 계정 자기 점검 → 위험요인 → 개선 항목
    const own = (await api('POST', '/api/inspect', { title: '[시험11] 개선용 점검', type: '일상점검', scope: 'staff' }, UTOK)).body.inspection;
    const fd = new FormData(); fd.append('work', new Blob([mk(900, 700, 9)], { type: 'image/jpeg' }), 'w.jpg'); fd.append('name', '개선전');
    const ph = (await (await fetch(`${BASE}/api/inspect/${own.id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${UTOK}` }, body: fd })).json()).photo;
    await api('POST', `/api/inspect/photos/${ph.id}/privacy-ok`, null, UTOK);
    const hz = (await api('PUT', `/api/inspect/photos/${ph.id}/hazards`, { hazards: [{ name: '컨베이어 방호덮개 없음', priority: 'high', shape: 'rect', box: { x: 100, y: 100, w: 300, h: 300 }, source: 'user' }] }, UTOK)).body;
    const hid = (hz.photo || hz).hazards[0].hid;
    const imp = (await api('POST', '/api/improve', { photoId: ph.id, hid }, UTOK)).body.item;
    await go(page, `/inspect/improve/${imp.id}`); await tid('imp-upload').waitFor({ timeout: 20000 });
    await ctx.setOffline(true);
    await tid('imp-file').setInputFiles([file(7)]); await tid('ins-prep').waitFor();
    await tid('imp-upload-go').click();
    ok('개선 사진 대기 안내', await waitFor(async () => /대기열에 넣었습니다/.test(await page.locator('main.content').innerText().catch(() => ''))));
    ok('상단 1(이 계정 것만)', (await tid('outbox-count').innerText()) === '1');
    await ctx.setOffline(false); await page.evaluate(() => dispatchEvent(new Event('online')));
    ok('보낸 뒤 이 계정 대기열 없음', await waitFor(async () => (await tid('outbox-btn').count()) === 0, 30000));
    const after = (await api('GET', `/api/improve/${imp.id}`, null, UTOK)).body;
    const live = ((after.item || after).after || []).filter((a) => !a.deletedAt);
    ok('서버 개선 후 사진 1장', live.length === 1, JSON.stringify(live.map((a) => a.name)));
    ok('관리자 항목은 남아 있음', (await idbRows(page)).filter((r) => r.state === 'error').length === 1);
  });

  await step('두 탭이 동시에 보내도 한 번씩만', async () => {
    const ins3 = (await api('POST', '/api/inspect', { title: '[시험11] 두 탭', type: '일상점검', scope: 'staff' }, UTOK)).body.inspection;
    await go(page, `/inspect/${ins3.id}`); await tid('ins-file').waitFor({ state: 'attached' });
    await ctx.setOffline(true);
    await tid('ins-file').setInputFiles([file(11), file(12), file(13), file(14)]); await page.waitForFunction(() => document.querySelectorAll('[data-testid="ins-prep"]').length === 4);
    await tid('ins-upload').click(); ok('대기열 4', await waitFor(async () => (await idbRows(page)).filter((r) => r.state === 'wait').length === 4));
    const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errs.push(e.message));
    await ctx.setOffline(false);
    await p2.goto(BASE); await p2.waitForSelector('main.content', { timeout: 30000 });
    await page.waitForTimeout(1500);
    ok('두 번째 탭을 열어도 첫 탭 로그인 유지', (await page.locator('main.content').count()) === 1 && (await page.locator('#account-id').count()) === 0);
    ok('두 번째 탭도 로그인 상태', (await p2.locator('main.content').count()) === 1);
    await Promise.all([page.evaluate(() => dispatchEvent(new Event('online'))), p2.evaluate(() => dispatchEvent(new Event('online')))]);
    ok('모두 보냄', await waitFor(async () => (await idbRows(page)).filter((r) => r.state === 'wait').length === 0, 30000));
    await page.waitForTimeout(1500);
    const d = await server(ins3.id);
    ok('서버 정확히 4장', d.photos.length === 4, String(d.photos.length));
    await p2.close();
  });

  await step('휴대폰 폭: 창이 화면 안에', async () => {
    await ctx.setOffline(true); await page.waitForTimeout(3000);
    await tid('ins-file').setInputFiles([file(21)]); await tid('ins-prep').waitFor(); await tid('ins-upload').click();
    await waitFor(async () => (await tid('outbox-btn').count()) === 1);
    for (const [w, h] of [[360, 740], [390, 844], [768, 1024]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const vis = await tid('outbox-btn').isVisible();
      if (vis) { await tid('outbox-btn').click(); await tid('outbox-pop').waitFor(); }
      const r = vis ? await tid('outbox-pop').boundingBox() : null;
      ok(`${w}px 보낼 사진 단추 보임`, vis);
      ok(`${w}px 창이 화면 안`, r && r.x >= 0 && r.x + r.width <= w + 1, JSON.stringify(r));
      ok(`${w}px 가로 넘침 없음`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      if (w === 360) await shot('w360-outbox');
      if (vis) await page.keyboard.press('Escape');
    }
    await page.setViewportSize({ width: 1366, height: 860 }); await ctx.setOffline(false);
    await page.evaluate(() => dispatchEvent(new Event('online'))); await waitFor(async () => (await tid('outbox-btn').count()) === 0, 30000);
  });
} catch (e) { ok('실행', false, e.stack || e.message); }
finally { await browser?.close().catch(() => {}); proc.kill(); }
console.log(results.join('\n'));
console.log(`\n${results.length - fails.length}/${results.length} 통과`);
process.exit(fails.length ? 1 : 0);
