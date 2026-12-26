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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3383;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'imp75f', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  await api('PUT', '/api/inspect/settings', { aiEnabled: true });
  // 준비(API): 점검 1건 → 위험요인 → 개선 검토(개선 후 사진·AI 비교) · 위험지도(구역 2·핀 2) · 점검표 → 모바일 점검본
  const ins = (await api('POST', '/api/inspect', { title: '[시험77] 출하장 점검', date: addDays(today, -5), site: site.id, scope: 'site', industry: '레미콘', area: '출하장', equipment: '난간', process: '출하' })).body.inspection;
  const ph = (await uploadPhoto(ins.id, makeJpeg(960, 720, 1))).photo;
  await api('POST', `/api/inspect/photos/${ph.id}/privacy-ok`, {}); await api('POST', `/api/inspect/photos/${ph.id}/analyze`, { consent: true });
  const hid = (await api('GET', `/api/inspect/${ins.id}`)).body.photos[0].hazards[0].hid;
  const imp = (await api('POST', '/api/improve', { photoId: ph.id, hid, dueAt: addDays(today, 5) })).body.item.id;
  { const fd = new FormData(); fd.append('work', new Blob([makeJpeg(1000, 750, 4)], { type: 'image/jpeg' }), 'a.jpg'); fd.append('name', '개선 후'); fd.append('stage', '개선 후');
    const af = await (await fetch(`${BASE}/api/improve/${imp}/after`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: fd })).json();
    await api('POST', `/api/improve/${imp}/after/${af.photo.id}/privacy-ok`, {}); }
  const cmp = await api('POST', `/api/improve/${imp}/compare`, { consent: true }); if (cmp.status !== 200) throw new Error(`비교 준비 실패 ${JSON.stringify(cmp.body)}`);
  const map = (await api('POST', '/api/ims/maps', { name: '[시험77] 출하장 배치', site: site.id, kind: '구역만 등록(도면 없음)', zones: [{ name: '출하장', x: 0, y: 0, w: 600, h: 1000 }, { name: '세차장', x: 600, y: 0, w: 400, h: 1000 }] })).body.item;
  const PINS = [[250, 300], [800, 700]];
  if ((await api('POST', `/api/ims/maps/${map.id}/pins`, { x: PINS[0][0], y: PINS[0][1], photoId: ph.id, hid })).status !== 200) throw new Error('핀 준비 실패');
  if ((await api('POST', `/api/ims/maps/${map.id}/pins`, { x: PINS[1][0], y: PINS[1][1], note: '[시험77] 위치 메모' })).status !== 200) throw new Error('메모 핀 준비 실패');
  const cl = (await api('POST', '/api/ims/cl/generate', { ctype: '정기 안전점검', site: site.id })).body.item;
  const run = (await api('POST', `/api/ims/cl/${cl.id}/copy`, { kind: 'run' })).body.item; if (!run?.id) throw new Error('점검본 준비 실패');
  const phFile = `${process.env.TMPDIR || '/tmp'}/ui75f-photo.jpg`; writeFileSync(phFile, makeJpeg(800, 600, 7));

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

  await step('위험지도: 핀 상태 필터(38)', async () => {
    await go(`/inspect/maps/${map.id}`); await tid('map-canvas').waitFor({ timeout: 20000 }); await page.waitForTimeout(600);
    ok('핀 2개', (await tid('map-pin').count()) === 2);
    const legend = tid('map-legend').locator('button');
    ok('범례: 전체 + 상태 6종', (await legend.count()) === 7);
    await legend.nth(2).click(); await page.waitForTimeout(300); // 우선 개선 검토(high) — 개선결과 등록 단계라 해당 없음
    ok('필터 high → 0개(개선 진행 중으로 표시됨)', (await tid('map-pin').count()) === 0);
    await legend.nth(4).click(); await page.waitForTimeout(300); // 개선 진행 중
    ok('필터 progress → 1개', (await tid('map-pin').count()) === 1 && /개선 진행 중/.test(await tid('map-pin').first().getAttribute('aria-label')) && (await tid('map-pin').first().innerText()).trim() === '↻');
    await legend.nth(6).click(); await page.waitForTimeout(300); // 정보 부족 또는 미점검
    ok('필터 none → 메모 핀 1개', (await tid('map-pin').count()) === 1 && /정보 부족/.test(await tid('map-pin').first().getAttribute('aria-label')));
    await legend.nth(5).click(); await page.waitForTimeout(300); ok('필터 done → 0개', (await tid('map-pin').count()) === 0);
    await legend.nth(0).click(); await page.waitForTimeout(300); ok('전체 → 2개', (await tid('map-pin').count()) === 2);
    ok('핀마다 아이콘·상태 글(색상만 아님)', (await tid('map-pin').evaluateAll((els) => els.every((e) => e.innerText.trim() && /\S/.test(e.getAttribute('aria-label') || '')))));
    const zt = await tid('map-canvas').innerText();
    ok('메모만 있는 구역은 미점검(위험요인 0)·메모 수 표시', /세차장[\s\S]*미점검[\s\S]*위치 메모 1건/.test(zt) && /출하장[\s\S]*위험요인 1건/.test(zt), zt.slice(0, 200));
  });

  await step('위험지도: 7종 해상도에서 핀 위치 유지(37)', async () => {
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const pos = await page.evaluate(() => { const m = document.querySelector('[data-testid="map-canvas"]').getBoundingClientRect(); return [...document.querySelectorAll('[data-testid="map-pin"]')].map((p) => { const r = p.getBoundingClientRect(); return [((r.left + r.width / 2 - m.left) / m.width) * 1000, ((r.top + r.height / 2 - m.top) / m.height) * 1000]; }); });
      const got = pos.map(([x, y]) => [Math.round(x), Math.round(y)]).sort((a, b) => a[0] - b[0]);
      PINS.forEach(([x, y], i) => { if (!got[i] || Math.abs(got[i][0] - x) > 8 || Math.abs(got[i][1] - y) > 8) bad.push(`${w}px 핀${i + 1} ${JSON.stringify(got[i])}≠[${x},${y}]`); });
      if ([1366, 390].includes(w)) await shot(`map-pins-${w}`);
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    ok('핀 위치(도면 기준 0~1000 좌표) 해상도와 무관하게 같음(±0.8%)', !bad.length, bad.join(' | '));
    await overflow('map-detail');
  });

  await step('모바일 점검: 네트워크 끊김 → 임시저장 유지 → 재연결 후 저장(49)', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await go(`/inspect/run/${run.id}`); await tid('run-item').waitFor({ timeout: 20000 });
    await tid('run-res-적정').click(); await page.waitForTimeout(300);
    await page.context().setOffline(true);
    await tid('run-save').click(); await page.waitForTimeout(1500);
    ok('끊김 안내(임시저장 유지)', /네트워크가 끊겨 서버에 저장하지 못했습니다/.test(await page.locator('main').innerText()));
    const draft = await page.evaluate((id) => Object.keys(localStorage).filter((k) => k.startsWith('ims-run:') && k.endsWith(`:${id}`)).map((k) => JSON.parse(localStorage.getItem(k)))[0], run.id);
    ok('이 기기 임시저장에 입력 남음', draft?.items?.[0]?.result === '적정', JSON.stringify(draft?.items?.[0] || null).slice(0, 120));
    await tid('run-next').click(); await tid('run-photo').setInputFiles(phFile); await page.waitForTimeout(2500);
    ok('끊김 중 사진 실패 표시·재시도 버튼', (await tid('run-failed').count()) === 1 && /네트워크 끊김/.test(await tid('run-failed').innerText()) && (await tid('run-retry').count()) >= 1);
    await shot('run-offline-390');
    await page.context().setOffline(false); await page.waitForTimeout(500);
    await tid('run-retry').first().click(); await page.waitForTimeout(2500);
    ok('재연결 후 사진 재시도 성공', (await tid('run-failed').count()) === 0 && (await tid('run-item').locator('img').count()) >= 1);
    await tid('run-save').click(); await page.waitForTimeout(1500);
    ok('재연결 후 서버 저장', /서버에 저장했습니다/.test(await page.locator('main').innerText()));
    const srv = (await api('GET', `/api/ims/cl/${run.id}`)).body.item;
    ok('서버에 적정 1건 반영(사용자가 고른 항목만)', srv.items[0].result === '적정' && srv.items.slice(1).every((x) => x.result === '미점검'));
    await overflow('run-online');
  });

  await step('개선 전후 보기 390px: 상하·슬라이더', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await go(`/inspect/improve/${imp}`); await tid('imp-viewer').waitFor({ timeout: 20000 });
    await tid('imp-mode-vertical').click(); await page.waitForTimeout(1200);
    const imgs = await tid('imp-viewer').locator('img').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 50).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.width)]; }));
    ok('상하 보기: 두 사진이 위아래로', imgs.length >= 2 && imgs[1][0] >= imgs[0][1] - 2 && imgs.every((x) => x[2] <= 390), JSON.stringify(imgs));
    await shot('imp-vertical-390');
    await tid('imp-mode-slider').click(); await tid('imp-slider-box').waitFor();
    const rg = tid('imp-slider-box').locator('input[type=range]'); await rg.fill('20'); await page.waitForTimeout(300);
    ok('슬라이더 경계 이동', (await rg.inputValue()) === '20' && /inset\(0(px)? 0(px)? 0(px)? 20%\)/.test(await tid('imp-slider-box').locator('.imp-slider-top').getAttribute('style')));
    await shot('imp-slider-390');
    await overflow('imp-detail');
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
