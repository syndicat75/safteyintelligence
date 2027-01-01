// 7.5단계 3차 화면 점검(브라우저): 반복 위험요인·설비 관리·QR·위험지도·맞춤 점검표·모바일 점검. 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// Gemini는 로컬 모의 서버(모의시험 응답). 사진·도면은 시험용으로 생성한 이미지(실제 현장 사진·배치도 아님).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-improve75b.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3375;

const gem = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', (c) => { b += c; });
  rq.on('end', () => {
    rs.setHeader('Content-Type', 'application/json');
    if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
    const out = { sceneFacts: ['[모의] 난간 중앙 틈'], hazards: [{ name: '[모의] 난간 중앙 틈', category: '안전난간 상태', fact: '난간 가운데가 끊겨 있음', priority: 'high', improvement: '난간 연결', box_2d: [280, 380, 360, 620] }] };
    rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
  });
});
await new Promise((r) => gem.listen(0, '127.0.0.1', r));

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'imp75b', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
    if (over > 1) bad.push(`${w}px +${over}`);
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
let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 레미콘 사업장', industry: '레미콘' } })).body.record;
  await api('POST', '/api/users', { email: 'ims-site@example.com', name: '[시험75] 사업장', password: 'imssite123', role: 'site', siteIds: [site.id] });
  const siteTok = await signIn('ims-site@example.com', 'imssite123');
  await api('PUT', '/api/inspect/settings', { aiEnabled: true });
  // 준비(API): 같은 사업장·위치에서 두 번 발견된 위험요인(반복 후보)
  for (const [title, date, seed] of [['[시험75] 1월 점검', '2026-01-05', 1], ['[시험75] 3월 점검', '2026-03-05', 2]]) {
    const ins = (await api('POST', '/api/inspect', { title, date, site: site.id, scope: 'site', industry: '레미콘', area: '플랜트 2층', equipment: '건조기' })).body.inspection;
    const ph = (await uploadPhoto(ins.id, makeJpeg(960, 720, seed))).photo;
    await api('POST', `/api/inspect/photos/${ph.id}/privacy-ok`, {}); await api('POST', `/api/inspect/photos/${ph.id}/analyze`, { consent: true });
  }
  const planFile = `${process.env.TMPDIR || '/tmp'}/ims75-plan.jpg`; writeFileSync(planFile, makeJpeg(1000, 600, 5));
  const phFile = `${process.env.TMPDIR || '/tmp'}/ims75-photo.jpg`; writeFileSync(phFile, makeJpeg(640, 480, 6));

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('[시험75] 플랜트 구역') : d.accept()));
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234');

  await step('메뉴: 새 화면 4종', async () => {
    await go('/inspect');
    for (const p of ['/inspect/recur', '/inspect/maps', '/inspect/equip', '/inspect/checklists']) ok(`메뉴 ${p}`, (await page.locator(`a[href="${p}"]`).count()) >= 1);
  });

  let recurUrl = '';
  await step('반복 위험요인: 후보 확인 → 담당자 연결 → 분류·업무 등록', async () => {
    await go('/inspect/recur'); await tid('recur-totals').waitFor({ timeout: 20000 }); await tid('recur-period-12m').click(); await page.waitForTimeout(1200);
    ok('후보 1건(프로그램 제안)', (await tid('recur-cand').count()) === 1);
    ok('후보 안내 문구', /담당자가 확인/.test(await page.locator('main').innerText()));
    await shot('recur-list');
    await tid('recur-link').click(); await tid('recur-members').waitFor({ timeout: 15000 }); recurUrl = new URL(page.url()).pathname;
    const txt = await tid('recur-members').innerText();
    ok('분류: 최초 발견 + 기존 미완료(재발 아님)', /최초 발견/.test(txt) && /기존 미완료 사항/.test(txt) && !/재발 의심/.test(txt));
    ok('재발 의심 0건', /개선 확인 후 재발 의심 0건/.test(await tid('recur-summary').innerText()));
    await tid('recur-cause').fill('[시험75] 난간 고정 방식 취약'); await tid('recur-save').click(); await page.waitForTimeout(800);
    ok('원인 저장', /저장했습니다/.test(await page.locator('main').innerText()));
    await tid('recur-task').first().click(); await page.waitForTimeout(1000);
    ok('후속 업무 등록', /업무 .+를 등록했습니다/.test(await page.locator('main').innerText()));
    await shot('recur-detail');
    await overflow('recur-detail');
  });

  let eqUrl = '';
  await step('설비: 등록 → 점검 연결(담당자 확인) → 이력·QR·관리카드', async () => {
    await go('/inspect/equip'); await tid('eq-new').click();
    await tid('eq-form-site').selectOption(String(site.id)); await tid('eq-f-name').fill('건조기'); await tid('eq-f-cycleDays').fill('30'); await tid('eq-create').click();
    await tid('eq-info').waitFor({ timeout: 15000 }); eqUrl = new URL(page.url()).pathname;
    ok('설비번호 자동', /EQ-\d{4}-001/.test(await page.locator('main h1, main h2').first().innerText()));
    ok('점검 없음 → 다음 점검일 계산 안 함', /점검 기록이 없어/.test(await tid('eq-info').innerText()));
    await tid('eq-qr-img').waitFor({ timeout: 15000 }); ok('QR 그림 표시', (await tid('eq-qr-img').count()) === 1);
    await tid('eq-suggest').click(); await tid('eq-sug').waitFor();
    ok('연결 후보 2건(자동 연결 아님)', (await tid('eq-sug-item').count()) === 2 && /자동 연결하지 않음/.test(await tid('eq-sug').innerText()));
    for (const c of await tid('eq-sug-item').all()) await c.check();
    await tid('eq-link').click(); await page.waitForTimeout(1200);
    const tl = await tid('eq-timeline').innerText();
    ok('이력: 점검·위험요인·반복 발생', /점검/.test(tl) && /위험요인/.test(tl) && /반복 발생이력/.test(tl));
    ok('미완료 개선사항 2건', (await tid('eq-open').locator('li').count()) === 2);
    ok('다음 점검일 계산', /2026-04-04/.test(await tid('eq-info').innerText()));
    const pdf = await download(() => tid('eq-card').click()); ok('관리카드 PDF', pdf.buf.subarray(0, 4).toString() === '%PDF');
    const zip = await download(() => tid('eq-bundle').click()); ok('관련자료 ZIP', zip.buf.subarray(0, 2).toString() === 'PK');
    await shot('eq-detail');
    await overflow('eq-detail');
  });

  let mapUrl = '';
  await step('위험지도: 도면 없이 구역 → 미점검 표시 → 핀 → 도면 등록', async () => {
    await go('/inspect/maps'); await tid('map-new').click();
    await tid('map-f-name').fill('[시험75] 플랜트 배치'); await tid('map-f-site').selectOption(String(site.id)); await tid('map-create').click();
    await tid('map-canvas').waitFor({ timeout: 15000 }); mapUrl = new URL(page.url()).pathname;
    ok('도면 없음은 오류 아님', /도면 없음 — 구역만 표시합니다\(오류 아님\)/.test(await tid('map-canvas').innerText()));
    ok('비공개 기본', /나만 보기/.test(await page.locator('main').innerText()));
    await tid('map-mode-zone').click();
    await page.evaluate(() => document.querySelector('[data-testid="map-canvas"]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
    let bx = await tid('map-canvas').boundingBox();
    await page.mouse.move(bx.x + bx.width * 0.05, bx.y + bx.height * 0.3); await page.mouse.down();
    await page.mouse.move(bx.x + bx.width * 0.45, bx.y + bx.height * 0.7, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(1200);
    ok('구역 생성', (await tid('map-zone').count()) === 1);
    ok('점검 자료 없는 구역은 미점검(안전 아님)', /미점검/.test(await tid('map-zones').innerText()));
    await tid('map-mode-zone').click(); await tid('map-mode-pin').click();
    await page.evaluate(() => document.querySelector('[data-testid="map-canvas"]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); bx = await tid('map-canvas').boundingBox();
    await page.mouse.click(bx.x + bx.width * 0.2, bx.y + bx.height * 0.5); await tid('map-pick').waitFor();
    await tid('map-pick-item').first().waitFor({ timeout: 10000 }); await tid('map-pick-item').first().click(); await page.waitForTimeout(1200);
    ok('핀 1개', (await tid('map-pin').count()) === 1);
    const lbl = await tid('map-pin').first().getAttribute('aria-label'); ok('핀: 색상+글자(우선 개선 검토)', /우선 개선 검토/.test(lbl || ''));
    ok('구역 현황 갱신', /위험요인 1건\(미완료 1\)/.test(await tid('map-zones').innerText()));
    ok('범례: 아이콘·글자', /긴급 확인 권장/.test(await tid('map-legend').innerText()) && /정보 부족 또는 미점검/.test(await tid('map-legend').innerText()));
    await tid('map-pin').first().click({ force: true }); await tid('map-pin-info').waitFor(); ok('핀 상세: 최초 발견일·개선 상태', /최초 발견/.test(await tid('map-pin-info').innerText()));
    await tid('map-mode-pin').click();
    await tid('map-plan-file').setInputFiles(planFile); await page.waitForTimeout(2500);
    ok('도면 등록', (await tid('map-canvas').locator('img').count()) === 1);
    await shot('map-detail');
    await overflow('map-detail');
  });

  let runUrl = '';
  await step('맞춤 점검표: 생성 → 근거 구분 → 저장 → 점검 시작', async () => {
    await go('/inspect/checklists'); await tid('cl-new').click(); await tid('cl-g-site').selectOption(String(site.id));
    await tid('cl-g-user').fill('[시험75] 직접 넣은 항목'); await tid('cl-generate').click(); await tid('cl-items').waitFor({ timeout: 15000 });
    const n = await tid('cl-item-content').count(); ok('항목 생성(템플릿·과거 지적·직접 입력)', n > 3, String(n));
    ok('출처 표시', /업종 점검 템플릿\(레미콘\)/.test(await tid('cl-items').innerText()) && /과거 지적사항/.test(await tid('cl-items').innerText()));
    ok('AI 추천 동의 체크 필요', (await tid('cl-ai-go').isDisabled()));
    await tid('cl-item-basis').first().selectOption('law'); await page.waitForTimeout(200);
    await tid('cl-save').click(); await page.waitForTimeout(800);
    ok('법령 근거 미입력 저장 거부', /근거/.test(await page.locator('.notice.warn').first().innerText().catch(() => '')));
    await tid('cl-items').locator('input[placeholder="근거(확인한 법령명·조문)"]').first().fill('[시험75] 담당자 확인 근거');
    await tid('cl-save').click(); await page.waitForTimeout(800); ok('저장', /저장했습니다/.test(await page.locator('main').innerText()));
    const xl = await download(() => tid('cl-xlsx').click()); ok('Excel', xl.buf.subarray(0, 2).toString() === 'PK');
    await shot('cl-detail');
    await overflow('cl-detail');
    await tid('cl-start').click(); await tid('run-item').waitFor({ timeout: 15000 }); runUrl = new URL(page.url()).pathname;
  });

  await step('모바일 점검(390px): 한 항목씩 → 결과·사진 → 임시저장 복원 → 저장 → 충돌 → 제출(미점검 유지)', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    ok('진행률 0', /^0\//.test((await tid('run-progress').innerText()).trim()));
    await tid('run-res-적정').click(); await tid('run-next').click();
    await tid('run-res-부적정').click(); await tid('run-finding').fill('[시험75] 덮개 없음'); await tid('run-req').check();
    await tid('run-photo').setInputFiles(phFile); await page.waitForTimeout(2000);
    ok('사진 등록', (await tid('run-item').locator('img').count()) >= 1);
    await page.reload(); await page.waitForSelector('main.content'); await tid('run-item').waitFor({ timeout: 15000 });
    ok('이 기기 임시저장 복원', (await tid('run-restored').count()) === 1 && /^2\//.test((await tid('run-progress').innerText()).trim()));
    await tid('run-save').click(); await page.waitForTimeout(1000); ok('서버 저장', /서버에 저장했습니다/.test(await page.locator('main').innerText()));
    // 다른 기기(사업장 계정)가 먼저 저장 → 이 화면에서 저장하면 충돌 안내(덮어쓰지 않음)
    const id = runUrl.split('/').pop(); const cur = (await api('GET', `/api/ims/cl/${id}`, null, siteTok)).body.item;
    const other = await api('PUT', `/api/ims/cl/${id}`, { version: cur.version, items: cur.items.map((x, i) => (i === 2 ? { ...x, result: '미흡' } : x)) }, siteTok);
    ok('다른 기기 저장', other.status === 200, JSON.stringify(other.body).slice(0, 200));
    await tid('run-next').click(); await tid('run-res-해당 없음').click(); await tid('run-save').click(); await page.waitForTimeout(1000);
    ok('충돌 안내', (await tid('run-conflict').count()) === 1 && /조용히 덮어쓰지 않습니다/.test(await tid('run-conflict').innerText()));
    await shot('run-conflict-390');
    await tid('run-use-server').click(); await page.waitForTimeout(400); ok('서버 내용 사용', (await tid('run-conflict').count()) === 0);
    await overflow('run');
    await tid('run-submit').click(); await page.waitForTimeout(1500);
    const txt = await page.locator('main').innerText();
    ok('제출: 미점검 유지·개선요청 업무 1건', /제출했습니다/.test(txt) && /미점검 \d+개/.test(txt) && /개선요청 업무 1건/.test(txt), txt.slice(0, 300));
    const after = (await api('GET', `/api/ims/cl/${id}`, null, siteTok)).body.item;
    ok('고르지 않은 항목은 미점검 그대로', after.items.slice(3).every((x) => x.result === '미점검') && after.status === '제출');
    ok('제출 후 저장 버튼 없음', (await tid('run-save').count()) === 0);
    await shot('run-submitted-390');
    await page.setViewportSize({ width: 1366, height: 860 });
  });

  await step('사업장 계정: 메뉴·비공개 지도 안 보임·설비 보기 전용·QR 진입(로그인 후 권한 확인)', async () => {
    const p = await login('ims-site@example.com', 'imssite123'); const prev = page; page = p;
    await go('/inspect');
    ok('메뉴 4종 보임', (await page.locator('a[href="/inspect/equip"]').count()) >= 1 && (await page.locator('a[href="/inspect/maps"]').count()) >= 1);
    await go('/inspect/maps'); await page.waitForTimeout(800); ok('비공개 지도 안 보임', (await tid('map-list').count()) === 0);
    await go(mapUrl); await page.waitForTimeout(800); ok('비공개 지도 직접 주소도 거부', /찾을 수 없습니다/.test(await page.locator('main').innerText()));
    await go(eqUrl); await tid('eq-info').waitFor({ timeout: 15000 }); ok('설비 수정 버튼 없음', (await tid('eq-edit').count()) === 0 && (await tid('eq-qr-reset').count()) === 0);
    const eqId = eqUrl.split('/').pop();
    const tok = (await (await fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents/imp_equip/${eqId}`, { headers: { Authorization: 'Bearer owner' } })).json()).fields.qrToken.stringValue;
    await page.goto(`${BASE}/q/${tok}`); await page.waitForSelector('main.content', { timeout: 30000 }); await tid('eq-info').waitFor({ timeout: 15000 });
    ok('QR 주소 → 로그인 후 설비 화면', new URL(page.url()).pathname === eqUrl);
    await go(recurUrl); await tid('recur-members').waitFor({ timeout: 15000 }); ok('반복 묶음 보기', true);
    await shot('site-equip');
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
