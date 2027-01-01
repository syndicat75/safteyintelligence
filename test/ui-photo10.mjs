// 10단계 2차 화면 점검(브라우저): 점검 사진 손그림 위험부위·사진 순서 바꾸기(끌어 놓기·▲▼)·여러 사진 공통 설명.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지. AI 호출 없음. 사진은 시험용으로 만든 가상 이미지(실제 현장 사진 아님).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-photo10.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const jpeg = require('jpeg-js');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3414;

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'p10', OPENAI_API_KEY: '', GEMINI_API_KEY: '', GEMINI_MODEL: '' };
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
  await api('POST', '/api/users', { email: 'v10@example.com', name: '[시험10] 열람', password: 'view1234', role: 'viewer', siteIds: [] });
  const mk = (w, hh, seed) => { const data = Buffer.alloc(w * hh * 4); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const v = 120 + ((x + y * 2 + seed * 37) % 60); data[o] = v; data[o + 1] = v + (seed * 20) % 60; data[o + 2] = 140; data[o + 3] = 255; } return jpeg.encode({ data, width: w, height: hh }, 85).data; };
  const ins = (await api('POST', '/api/inspect', { title: '[시험10] 사진 편의 점검', type: '일상점검', industry: '레미콘', area: '배처플랜트', scope: 'staff' })).body.inspection;
  const pids = [];
  for (let i = 0; i < 4; i++) {
    const fd = new FormData(); fd.append('work', new Blob([mk(1200, 900, i + 1)], { type: 'image/jpeg' }), 'w.jpg'); fd.append('thumb', new Blob([mk(160, 120, i + 1)], { type: 'image/jpeg' }), 't.jpg'); fd.append('name', `사진${i + 1}`); if (!i) fd.append('note', '기존 설명');
    const r = await (await fetch(`${BASE}/api/inspect/${ins.id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: fd })).json();
    pids.push(r.photo.id); await api('POST', `/api/inspect/photos/${r.photo.id}/privacy-ok`);
  }
  await api('PUT', `/api/inspect/photos/${pids[0]}/hazards`, { hazards: [{ name: '기존 사각형', priority: 'high', shape: 'rect', box: { x: 600, y: 600, w: 200, h: 200 }, source: 'user' }] });
  const server = async () => (await api('GET', `/api/inspect/${ins.id}`)).body;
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
  const stageBox = async () => { await page.evaluate(() => document.querySelector('[data-testid="ins-stage"]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(250); return tid('ins-stage').boundingBox(); };
  const thumbOrder = () => page.locator('.ins-thumb-wrap').evaluateAll((els) => els.map((e) => e.dataset.pid));
  // 정규화 좌표(0~1000) 점을 따라 누른 채 그리기
  const drawPath = async (pts) => {
    const b = await stageBox(); const at = ([x, y]) => [b.x + (x / 1000) * b.width, b.y + (y / 1000) * b.height];
    await page.mouse.move(...at(pts[0])); await page.mouse.down();
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; for (let k = 1; k <= 6; k++) await page.mouse.move(...at([x0 + ((x1 - x0) * k) / 6, y0 + ((y1 - y0) * k) / 6])); }
    await page.mouse.up(); await page.waitForTimeout(300);
  };
  const tri = [[100, 100], [500, 100], [100, 500], [100, 110]];

  await step('손그림 위험부위 추가·저장', async () => {
    await go(`/inspect/${ins.id}`); await tid('ins-stage').waitFor({ timeout: 20000 });
    ok('손그림 도구 단추', (await tid('ins-add-free').count()) === 1);
    await tid('ins-add-free').click(); await tid('ins-free-help').waitFor();
    ok('손그림 도움말', /둘레를 따라/.test(await tid('ins-free-help').innerText()));
    const b = await stageBox(); await page.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.1); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.103, { steps: 5 });
    ok('그리는 동안 점선 미리 보기', (await tid('ins-free-draft').count()) === 1); await page.mouse.up(); await page.waitForTimeout(300);
    ok('너무 작은(납작한) 선은 영역이 되지 않음', (await tid('ins-poly').count()) === 0);
    ok('작은 선 안내 문구', /너무 작거나 납작/.test(await tid('ins-msg').innerText()));
    ok('작은 선 뒤 도구는 켜진 채', (await tid('ins-add-free').getAttribute('aria-pressed')) === 'true');
    await drawPath(tri);
    ok('손그림 영역 1개 표시', (await tid('ins-poly').count()) === 1);
    ok('위험요인 목록에 추가(2건)', (await tid('ins-hz').count()) === 2);
    ok('그린 뒤 도구가 꺼짐', (await tid('ins-add-free').getAttribute('aria-pressed')) === 'false');
    await shot('free-draw');
    await tid('ins-save').click(); await page.waitForTimeout(1500);
    const h = (await server()).photos.find((p) => p.id === pids[0]).hazards[1];
    ok('서버에 손그림(poly)으로 저장', h?.shape === 'poly' && h.pts.length >= 3 && h.pts.length <= 80, JSON.stringify(h?.shape));
    ok('바깥 사각형이 그린 범위(≈100~500)', near(h.box.x, 100, 20) && near(h.box.y, 100, 20) && near(h.box.w, 400, 30) && near(h.box.h, 400, 30), JSON.stringify(h.box));
    ok('저장 뒤에도 영역 표시', (await tid('ins-poly').count()) === 1);
  });
  await step('되돌리기·다시 실행', async () => {
    await page.getByRole('button', { name: '실행 취소' }).isDisabled().then((d) => ok('저장 뒤 취소 기록 비움', d));
    await tid('ins-add-free').click(); await drawPath([[600, 100], [900, 100], [750, 400], [600, 110]]);
    ok('두 번째 영역', (await tid('ins-poly').count()) === 2);
    await page.getByRole('button', { name: '실행 취소' }).click(); await page.waitForTimeout(200);
    ok('실행 취소로 사라짐', (await tid('ins-poly').count()) === 1);
    await page.getByRole('button', { name: '다시 실행' }).click(); await page.waitForTimeout(200);
    ok('다시 실행으로 돌아옴', (await tid('ins-poly').count()) === 2);
    await page.getByRole('button', { name: '실행 취소' }).click(); await page.waitForTimeout(200);
  });
  await step('기존 위험요인을 손그림으로 다시 지정·모양 바꾸기', async () => {
    await tid('ins-hz').first().locator('[data-testid="ins-hz-free"]').click();
    await drawPath([[550, 550], [900, 600], [850, 900], [560, 880], [552, 560]]);
    ok('기존 사각형이 손그림 영역으로', (await tid('ins-poly').count()) === 2);
    const sel = tid('ins-hz').first().locator('[data-testid="ins-hz-shape"]');
    ok('모양 선택에 손그림 항목', (await sel.locator('option[value="poly"]').count()) === 1 && (await sel.inputValue()) === 'poly');
    await sel.selectOption('circle'); await page.waitForTimeout(200);
    ok('원으로 바꾸면 손그림 영역 숨김', (await tid('ins-poly').count()) === 1 && (await page.locator('.ins-box.circle').count()) === 1);
    await sel.selectOption('poly'); await page.waitForTimeout(200);
    ok('다시 손그림으로', (await tid('ins-poly').count()) === 2);
    await tid('ins-save').click(); await page.waitForTimeout(1500);
    const h = (await server()).photos.find((p) => p.id === pids[0]).hazards[0];
    ok('서버: 기존 항목 이름 유지·손그림 저장', h.name === '기존 사각형' && h.shape === 'poly' && near(h.box.x, 550, 25), JSON.stringify(h.box));
    // 일반 사각형으로 위치를 다시 지정하면 손그림 점이 지워짐
    await tid('ins-hz').first().getByRole('button', { name: '위치 다시 지정' }).click();
    const b = await stageBox(); await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.6); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.8, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
    ok('사각형 재지정 → 손그림 1개만 남음', (await tid('ins-poly').count()) === 1);
    ok('모양 선택에 손그림 항목 없음', (await tid('ins-hz').first().locator('[data-testid="ins-hz-shape"] option[value="poly"]').count()) === 0);
    await tid('ins-save').click(); await page.waitForTimeout(1500);
    const h2 = (await server()).photos.find((p) => p.id === pids[0]).hazards[0];
    ok('서버: 사각형·점 없음', h2.shape === 'rect' && !h2.pts, JSON.stringify(h2));
  });
  await step('표시본 내려받기(손그림 포함)', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), tid('ins-dl-jpg').click()]);
    const f = await dl.path(); const img = jpeg.decode(require('node:fs').readFileSync(f), { useTArray: true });
    const at = (x, y) => { const o = (Math.round(y * 0.9) * img.width + Math.round(x * 1.2)) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
    // 위쪽 변(y≈100) 근처를 위아래로 훑어 '추가 확인 필요' 색(#eaaa08) 테두리를 찾는다
    const hit = Array.from({ length: 40 }, (_, k) => at(300, 80 + k)).find((c) => c[0] > 200 && c[1] > 140 && c[2] < 80);
    ok('표시본에 손그림 테두리(확인 필요 색)', !!hit, JSON.stringify(Array.from({ length: 8 }, (_, k) => at(300, 88 + k * 3))));
    const out = at(450, 450); ok('삼각형 밖은 칠하지 않음(회색 바탕)', Math.abs(out[2] - 140) < 20 && out[0] < 200, String(out));
  });
  await step('사진 순서: ▲▼ 단추', async () => {
    ok('처음 순서', JSON.stringify(await thumbOrder()) === JSON.stringify(pids));
    ok('첫 사진 ▲ 비활성', await tid('ins-move-up').first().isDisabled());
    await tid('ins-move-down').first().click(); await page.waitForTimeout(1800);
    const want = [pids[1], pids[0], pids[2], pids[3]];
    ok('화면 순서 바뀜', JSON.stringify(await thumbOrder()) === JSON.stringify(want), JSON.stringify(await thumbOrder()));
    ok('서버 순서 바뀜', JSON.stringify((await server()).photos.map((p) => p.id)) === JSON.stringify(want));
    ok('저장 안내', /순서를 저장/.test(await tid('ins-thumbs-msg').innerText()));
    ok('번호 다시 매김', /^1\. 사진2/.test(await tid('ins-thumb').first().innerText()));
  });
  await step('사진 순서: 끌어 놓기', async () => {
    const wraps = page.locator('.ins-thumb-wrap');
    await wraps.nth(3).dragTo(wraps.nth(0)); await page.waitForTimeout(2000);
    const want = [pids[3], pids[1], pids[0], pids[2]];
    ok('끌어 놓아 맨 앞으로', JSON.stringify((await server()).photos.map((p) => p.id)) === JSON.stringify(want), JSON.stringify((await server()).photos.map((p) => p.id)));
    ok('화면도 같은 순서', JSON.stringify(await thumbOrder()) === JSON.stringify(want));
    await shot('order');
  });
  await step('여러 사진 공통 설명', async () => {
    await tid('ins-pick').click(); await tid('ins-pick-box').waitFor();
    ok('고르는 동안 순서 단추 숨김', (await tid('ins-move-up').count()) === 0);
    ok('0장이면 적용 불가', await tid('ins-pick-apply').isDisabled());
    const chks = tid('ins-pick-chk'); await chks.nth(0).check(); await tid('ins-thumb').nth(1).click();
    ok('체크·사진 눌러 2장 고름', /2장/.test(await tid('ins-pick-box').innerText()));
    await tid('ins-pick-text').fill('2호기 배처플랜트 상부'); await tid('ins-pick-apply').click(); await page.waitForTimeout(1800);
    const d = await server(); const note = (id) => d.photos.find((p) => p.id === id).note;
    ok('서버: 고른 2장에 설명', note(pids[3]) === '2호기 배처플랜트 상부' && note(pids[1]) === '2호기 배처플랜트 상부');
    ok('고르지 않은 사진 그대로', note(pids[0]) === '기존 설명' && note(pids[2]) === '');
    ok('결과 안내', /2장 중 2장/.test(await tid('ins-thumbs-msg').innerText()));
    ok('목록에 설명 표시', (await tid('ins-thumb-note').count()) === 3);
    await tid('ins-pick').click(); await tid('ins-pick-all').click(); await tid('ins-pick-append').check();
    ok('덧붙이기는 빈 설명 불가', await tid('ins-pick-apply').isDisabled());
    await tid('ins-pick-text').fill('우천 후'); await tid('ins-pick-apply').click(); await page.waitForTimeout(1800);
    const d2 = await server(); const n2 = (id) => d2.photos.find((p) => p.id === id).note;
    ok('전체 덧붙이기', n2(pids[0]) === '기존 설명 / 우천 후' && n2(pids[2]) === '우천 후' && n2(pids[3]) === '2호기 배처플랜트 상부 / 우천 후', [0, 1, 2, 3].map((i) => n2(pids[i])).join('|'));
    await tid('ins-thumb').nth(2).click(); await page.waitForTimeout(600);
    ok('선택 사진 설명 보기에 반영', /기존 설명 \/ 우천 후/.test(await page.locator('.ins-right').innerText()));
    await shot('note');
  });
  await step('모바일(390px)·터치 손그림', async () => {
    const admin = page; const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
    await page.getByRole('button', { name: '로그인', exact: true }).last().click(); await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(1000);
    await go(`/inspect/${ins.id}`); await tid('ins-stage').waitFor({ timeout: 20000 });
    ok('가로로 넘치지 않음', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    ok('순서 단추 표시', await tid('ins-move-down').first().isVisible());
    const bb = await tid('ins-move-down').first().boundingBox(); ok('터치 단추 높이 32px 이상', bb.height >= 31, String(bb.height));
    const before = (await tid('ins-hz').count());
    await tid('ins-add-free').click(); const b = await stageBox(); const cdp = await ctx.newCDPSession(page);
    const P = ([x, y]) => ({ x: b.x + (x / 1000) * b.width, y: b.y + (y / 1000) * b.height });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [P([200, 600])] });
    for (const q of [[400, 600], [600, 650], [500, 850], [250, 800], [205, 610]]) { for (let k = 1; k <= 4; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [P(q)] }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(500);
    ok('터치로 손그림 영역 추가', (await tid('ins-hz').count()) === before + 1, `${before} → ${await tid('ins-hz').count()}`);
    ok('그리는 동안 화면이 스크롤되지 않게(touch-action)', /none|pinch/.test(await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="ins-stage"]')).touchAction)));
    await shot('mobile');
    await ctx.close(); page = admin;
  });
  await step('해상도 7종: 가로 넘침·도구 단추·손그림 위치', async () => {
    for (const [w, h] of [[320, 640], [375, 812], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500);
      await page.evaluate(() => document.querySelector('[data-testid="ins-stage"]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
      ok(`${w}px 가로 넘침 없음`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      ok(`${w}px 손그림·여러 사진 단추 보임`, (await tid('ins-add-free').isVisible()) && (await tid('ins-pick').isVisible()));
      // 손그림 영역이 사진 틀 안에 있는지(화면 크기가 바뀌어도 같은 비율 위치)
      const rel = await page.evaluate(() => { const st = document.querySelector('[data-testid="ins-stage"]').getBoundingClientRect(); const pg = document.querySelector('[data-testid="ins-poly"]')?.getBoundingClientRect(); return pg ? [(pg.left - st.left) / st.width, (pg.top - st.top) / st.height] : null; });
      ok(`${w}px 손그림 위치 비율 유지`, rel && Math.abs(rel[0] - 0.1) < 0.03 && Math.abs(rel[1] - 0.1) < 0.03, JSON.stringify(rel));
      if (w === 320 || w === 1920) await shot(`w${w}`);
    }
    await page.setViewportSize({ width: 1366, height: 860 }); await page.waitForTimeout(300);
  });
  await step('열람자: 손그림 보기만·순서·설명 단추 없음', async () => {
    const admin = page; page = await login('v10@example.com', 'view1234');
    await go(`/inspect/${ins.id}`); await tid('ins-stage').waitFor({ timeout: 20000 });
    ok('순서·설명·손그림 단추 없음', (await tid('ins-move-up').count()) === 0 && (await tid('ins-pick').count()) === 0 && (await tid('ins-add-free').count()) === 0);
    ok('끌어 놓기 꺼짐', (await page.locator('.ins-thumb-wrap[draggable="true"]').count()) === 0);
    await tid('ins-thumb').nth(2).click(); await page.waitForTimeout(800);
    ok('손그림 영역은 보임', (await tid('ins-poly').count()) >= 1);
    await page.context().close(); page = admin;
  });
} catch (e) { ok('실행', false, e.stack); }
finally {
  await browser?.close(); proc.kill();
  if (OUT) writeFileSync(`${OUT}/result.txt`, results.join('\n'));
  console.log(`${results.length - fails.length}/${results.length} 통과`);
  process.exit(fails.length ? 1 : 0);
}
