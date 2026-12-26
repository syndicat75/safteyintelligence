// 7.5단계 5차 화면 점검(브라우저): 우수 개선사례(후보·AI 추천·등록·검토·승인·사내 공유·적용 검토)·결과물 제작·교육자료·사업장 계정·조회 전용. 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// Gemini는 로컬 모의 서버(모의시험 응답). 사진·도면은 시험용으로 생성한 이미지(실제 현장 사진·배치도 아님).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-improve75d.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3379;

const gem = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', (c) => { b += c; });
  rq.on('end', () => {
    rs.setHeader('Content-Type', 'application/json');
    if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
    const out = b.includes('<기준>') ? { picks: [{ no: 1, criteria: ['newgear'], reason: '[모의] 방호덮개 설치로 접촉 차단' }] } : { sceneFacts: ['[모의] 난간 중앙 틈'], hazards: [{ name: '[모의] 난간 중앙 틈', category: '안전난간 상태', fact: '난간 가운데가 끊겨 있음', priority: 'high', improvement: '난간 연결', box_2d: [280, 380, 360, 620] }] };
    rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
  });
});
await new Promise((r) => gem.listen(0, '127.0.0.1', r));

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'imp75d', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  const site2 = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 석산 사업장', industry: '석산' } })).body.record;
  await api('POST', '/api/users', { email: 'imp5-site@example.com', name: '[시험75] 사업장', password: 'imssite123', role: 'site', siteIds: [site.id] });
  await api('POST', '/api/users', { email: 'imp5-view@example.com', name: '[시험75] 조회', password: 'imsview123', role: 'viewer' });
  await api('PUT', '/api/inspect/settings', { aiEnabled: true });
  // 준비(API): 점검 2건 → 개선 2건(하나 승인 완료·개선 후 사진 개인정보 확인, 하나 미승인)
  const imps = [];
  for (const [title, back, seed] of [['[시험75] 특별점검', -20, 1], ['[시험75] 정기점검', -8, 2]]) {
    const ins = (await api('POST', '/api/inspect', { title, date: addDays(today, back), site: site.id, scope: 'site', industry: '레미콘', area: '플랜트 2층', equipment: '건조기', process: '배합' })).body.inspection;
    const ph = (await uploadPhoto(ins.id, makeJpeg(960, 720, seed))).photo;
    await api('POST', `/api/inspect/photos/${ph.id}/privacy-ok`, {}); await api('POST', `/api/inspect/photos/${ph.id}/analyze`, { consent: true });
    const d = (await api('GET', `/api/inspect/${ins.id}`)).body.photos[0];
    imps.push((await api('POST', '/api/improve', { photoId: d.id, hid: d.hazards.find((h) => h.priority === 'high').hid, dueAt: addDays(today, 5) })).body.item.id);
  }
  await api('PATCH', `/api/improve/${imps[0]}`, { judgement: 'improved', fieldResult: '현장 확인 — 적정', actualWork: '[시험75] 난간 연결부 용접 및 방호덮개 설치 — 근로자 제안 반영', improveKind: '근본 개선', remainingNote: '[시험75] 덮개 고정 볼트 확인' });
  const fd = new FormData(); fd.append('work', new Blob([makeJpeg(960, 720, 4)], { type: 'image/jpeg' }), 'a.jpg'); fd.append('thumb', new Blob([makeJpeg(160, 120, 4)], { type: 'image/jpeg' }), 't.jpg'); fd.append('stage', '개선 후');
  const af = await (await fetch(`${BASE}/api/improve/${imps[0]}/after`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: fd })).json();
  await api('POST', `/api/improve/${imps[0]}/after/${af.photo.id}/privacy-ok`, {});
  for (const st of ['계획 수립', '개선 진행 중', '개선결과 등록', '검토 요청']) await api('POST', `/api/improve/${imps[0]}/state`, { state: st });
  const ap = await api('POST', `/api/improve/${imps[0]}/approve`, { opinion: '[시험75] 현장 확인' }); if (ap.status !== 200) throw new Error(`개선 승인 준비 실패 ${JSON.stringify(ap.body)}`);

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
  let bestId = '';

  await step('메뉴: 새 화면 3종', async () => {
    await go('/inspect');
    for (const p of ['/inspect/best', '/inspect/outputs', '/inspect/edu']) ok(`메뉴 ${p}`, (await page.locator(`a[href="${p}"]`).count()) >= 1);
  });

  await step('우수사례 후보: 승인 완료만·추천 사유·AI 추천(동의)·등록', async () => {
    await go('/inspect/best'); await tid('best-page').waitFor({ timeout: 20000 });
    await page.getByText('등록된 우수사례가 없습니다').waitFor({ timeout: 15000 }).catch(() => {});
    ok('빈 목록 안내', /등록된 우수사례가 없습니다/.test(await page.locator('main').innerText()));
    await tid('best-tab-cand').click(); await tid('best-cand').waitFor({ timeout: 20000 });
    const rows = tid('best-cand').locator('tbody tr'); ok('후보는 승인 완료 1건만', (await rows.count()) === 1);
    const t = await rows.first().innerText();
    ok('프로그램 추천 사유(근본 개선·근로자 제안·새 설비)', /근본 개선/.test(t) && /근로자/.test(t) && /설치/.test(t), t.slice(0, 200));
    ok('동의 전 AI 버튼 비활성', await tid('best-ai-run').isDisabled());
    await rows.first().locator('input[type=checkbox]').check(); await tid('best-ai-consent').check(); await tid('best-ai-run').click(); await page.waitForTimeout(1500);
    ok('AI 추천은 AI 초안·모의시험 표시', /AI 초안/.test(await rows.first().innerText()) && /모의시험/.test(await tid('best-ai').innerText()));
    await shot('best-cand'); await overflow('best-cand');
    await tid(`best-register-${imps[0]}`).click(); await tid('best-detail').waitFor({ timeout: 20000 });
    bestId = page.url().split('/').pop(); ok('등록 후 상세로 이동', /^[0-9a-z]{6,40}$/.test(bestId), bestId);
  });

  await step('우수사례 상세: 구성 항목·근거 없는 수치 거부·검토 요청·승인·승인 후 수정 사유', async () => {
    ok('작성 중 상태', /작성 중/.test(await tid('best-detail').innerText()));
    ok('개선내용 자동 채움', /방호덮개/.test(await tid('best-f-work').inputValue()));
    ok('AI 추천 기준 반영(새 설비)', await tid('best-c-newgear').isChecked());
    await page.waitForFunction(() => document.querySelectorAll('img.imp5-big').length === 2, null, { timeout: 15000 }).catch(() => {});
    ok('개선 전후 사진 2장', (await page.locator('img.imp5-big').count()) === 2);
    await tid('best-f-effect').fill('[시험75] 난간 틈 없음 확인'); await tid('best-m-saving').fill('500000'); await tid('best-save').click(); await page.waitForTimeout(1000);
    ok('근거 없는 절감비용은 저장 거부', /근거/.test(await page.locator('[role=alert]').innerText()));
    await tid('best-mb-saving').fill('[시험75] 견적서(예시)'); await tid('best-save').click(); await page.waitForTimeout(1000);
    ok('근거와 함께 저장', /저장했습니다/.test(await page.locator('[role=status]').innerText()));
    ok('저장은 AI 학습 아님 표시', /AI 학습이 아닙니다/.test(await page.locator('[role=status]').innerText()));
    await tid('best-to-검토 요청').click(); await page.waitForTimeout(1000);
    ok('검토 요청 중 수정 불가', (await tid('best-save').count()) === 0);
    await tid('best-opinion').fill('[시험75] 우수'); await tid('best-approve').click(); await page.waitForTimeout(1200);
    ok('우수사례 승인', /우수사례 승인/.test(await tid('best-detail').innerText()));
    await tid('best-f-caution').fill('[시험75] 설비 형식 확인'); await tid('best-save').click(); await page.waitForTimeout(800);
    ok('승인 후 수정은 사유 필수', /사유/.test(await page.locator('[role=alert]').innerText()));
    await tid('best-reason').fill('[시험75] 주의사항 보완'); await tid('best-save').click(); await page.waitForTimeout(1000);
    ok('승인 후 수정 기록·최초 승인 표시', /승인 후 수정 기록/.test(await tid('best-detail').innerText()) && /최초 승인/.test(await tid('best-detail').innerText()));
    await shot('best-detail'); await overflow('best-detail');
  });

  await step('사내 공유(관리자 승인)·다른 사업장 적용(승인 → 업무)·1페이지 PDF', async () => {
    await tid('best-share-request').click(); await page.waitForTimeout(900);
    await tid('best-share-approve').click(); await page.waitForTimeout(900);
    ok('사내 공유 승인', /사내 공유 승인됨|사내 공유/.test(await tid('best-detail').innerText()) && /공유 끝내기/.test(await tid('best-detail').innerText()));
    await tid('best-apply-site').selectOption(String(site2.id)); await tid('best-apply').click(); await page.waitForTimeout(1000);
    const okBtn = page.locator('[data-testid^="best-apply-ok-"]'); ok('적용 요청 승인 대기', (await okBtn.count()) === 1);
    await okBtn.click(); await page.waitForTimeout(1200);
    ok('승인 후 업무 연결', (await tid('best-detail').locator('a[href^="/tasks/"]').count()) === 1);
    const x = await download(() => tid('best-out-best1').click()); ok('1페이지 우수사례 PDF', x.buf.subarray(0, 4).toString() === '%PDF', x.name);
  });

  await step('목록: 상태·공유 배지·사진', async () => {
    await go('/inspect/best'); await tid('best-list').waitFor({ timeout: 20000 });
    const t = await tid('best-list').innerText(); ok('승인·공유 표시', /우수사례 승인/.test(t) && /사내 공유/.test(t));
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=best-list] img.imp4-thumb').length === 2, null, { timeout: 15000 }).catch(() => {});
    ok('목록 사진 2장', (await tid('best-list').locator('img.imp4-thumb').count()) === 2);
  });

  await step('결과물 제작: 12종+우수사례·선택·미리보기·형식별 내려받기', async () => {
    await go('/inspect/outputs'); await tid('outputs-page').waitFor({ timeout: 20000 });
    ok('결과물 종류 18개', (await page.locator('[data-testid^="out-kind-"]').count()) === 18);
    ok('선택 전 만들기 비활성', await tid('out-make-pdf').isDisabled());
    await tid('out-pick').locator('input[type=checkbox]').first().waitFor({ timeout: 15000 });
    const picks = tid('out-pick').locator('input[type=checkbox]'); ok('개선 2건 표시(승인 전 표시)', (await picks.count()) === 2 && /승인 전/.test(await tid('out-pick').innerText()));
    await picks.nth(0).check(); await picks.nth(1).check();
    await tid('out-layout').selectOption('A4L'); await tid('out-per').selectOption('2');
    await tid('out-preview').click(); await tid('out-pv').waitFor({ timeout: 15000 }); ok('미리보기: 사진 사례 2건', /사진 사례/.test(await tid('out-pv').innerText()) && /2건/.test(await tid('out-pv').innerText()));
    for (const [fmt, sig] of [['pdf', '%PDF'], ['pptx', 'PK'], ['xlsx', 'PK'], ['html', '<!do'], ['jpg', 'PK'], ['zip', 'PK']]) {
      const x = await download(() => tid(`out-make-${fmt}`).click()); ok(`사진대지 ${fmt}`, x.buf.subarray(0, 4).toString().toLowerCase().startsWith(sig.toLowerCase()), `${x.name} ${x.buf.subarray(0, 8).toString()}`);
    }
    await shot('outputs-sheet'); await overflow('outputs');
    await tid('out-kind-open').check(); await tid('out-from').fill(addDays(today, -60)); await tid('out-to').fill(today);
    await tid('out-preview').click(); await tid('out-pv').waitFor({ timeout: 15000 }); ok('사업장별 미개선 현황 미리보기(표)', /표/.test(await tid('out-pv').innerText()));
    let x = await download(() => tid('out-make-xlsx').click()); ok('미개선 현황 Excel', x.buf.subarray(0, 2).toString() === 'PK');
    await tid('out-kind-quarterly').check(); x = await download(() => tid('out-make-pptx').click()); ok('분기 실적 PPTX', x.buf.subarray(0, 2).toString() === 'PK');
    await tid('out-kind-newsletter').check(); ok('뉴스레터는 가림 안내', /사업장명·이름을 가리고/.test(await page.locator('main').innerText()));
    x = await download(() => tid('out-make-html').click()); ok('뉴스레터 HTML(사업장명 없음)', !x.buf.toString().includes('가상 레미콘'));
    await tid('out-kind-bestbook').check(); x = await download(() => tid('out-make-pdf').click()); ok('우수사례집 PDF', x.buf.subarray(0, 4).toString() === '%PDF');
  });

  await step('교육자료: 사례 선택·종류·모드·가림·미리보기·내려받기', async () => {
    await go(`/inspect/edu?best=${bestId}`); await tid('edu-page').waitFor({ timeout: 20000 });
    ok('안내(표준 정답 아님)', /표준 정답이 아닙니다/.test(await page.locator('main').innerText()));
    await tid('edu-pick-best').locator('input').first().waitFor({ timeout: 15000 });
    ok('우수사례 선택됨(링크로 전달)', await tid('edu-pick-best').locator('input').first().isChecked());
    ok('승인 완료 개선 1건만', (await tid('edu-pick-imp').locator('input').count()) === 1);
    await tid('edu-mode-incident').check(); await tid('edu-preview').click(); await tid('edu-pv').waitFor({ timeout: 15000 });
    const t = await tid('edu-pv').innerText();
    ok('흐름: 위험요인 찾기→개선 후 공개→핵심수칙', /위험요인을 찾아보세요/.test(t) && /핵심 안전수칙/.test(t));
    ok('기본 가림(사업장명 없음)', !/가상 레미콘/.test(t));
    let x = await download(() => tid('edu-make-pptx').click()); ok('정기교육 PPTX', x.buf.subarray(0, 2).toString() === 'PK', x.name);
    await shot('edu'); await overflow('edu');
    for (const [k, fmt, sig] of [['tbm', 'pdf', '%PDF'], ['card', 'pptx', 'PK'], ['poster', 'pdf', '%PDF'], ['webtoon', 'txt', ''], ['quiz', 'xlsx', 'PK'], ['instructor', 'pdf', '%PDF']]) {
      await tid('edu-kind').selectOption(k); await page.waitForTimeout(200);
      if (!(await tid(`edu-make-${fmt}`).count())) { ok(`${k} ${fmt} 버튼`, false); continue; }
      x = await download(() => tid(`edu-make-${fmt}`).click()); ok(`${k} ${fmt}`, sig ? x.buf.subarray(0, sig.length).toString() === sig : /가상 인물/.test(x.buf.toString()), x.name);
    }
  });

  await step('조회 전용: 등록·AI 추천 없음·결과물은 만들 수 있음', async () => {
    const p = await login('imp5-view@example.com', 'imsview123'); const prev = page; page = p;
    await go('/inspect/best'); await tid('best-list').waitFor({ timeout: 20000 });
    await tid('best-tab-cand').click(); await page.waitForTimeout(1200);
    ok('AI 추천 상자 없음', (await tid('best-ai').count()) === 0);
    ok('등록 버튼 없음', (await page.locator('[data-testid^="best-register-"]').count()) === 0);
    await go(`/inspect/best/${bestId}`); await tid('best-detail').waitFor({ timeout: 15000 });
    ok('상세 조회 전용', (await tid('best-save').count()) === 0 && (await tid('best-approve').count()) === 0);
    await go('/inspect/outputs'); await tid('out-kind-ledger').check(); const x = await download(() => tid('out-make-xlsx').click()); ok('관리대장 Excel', x.buf.subarray(0, 2).toString() === 'PK');
    await p.context().close(); page = prev;
  });

  await step('사업장 계정: 메뉴·자기 사업장·승인 버튼 없음·교육자료 가림 고정', async () => {
    const p = await login('imp5-site@example.com', 'imssite123'); const prev = page; page = p;
    await go('/inspect');
    for (const x of ['/inspect/best', '/inspect/outputs', '/inspect/edu']) ok(`사업장 메뉴 ${x}`, (await page.locator(`a[href="${x}"]`).count()) >= 1);
    await go('/inspect/best'); await tid('best-list').waitFor({ timeout: 20000 }); ok('우수사례 1건', (await tid('best-list').locator('tbody tr').count()) === 1);
    await go(`/inspect/best/${bestId}`); await tid('best-detail').waitFor({ timeout: 15000 });
    ok('승인 후 수정·공유 승인 버튼 없음', (await tid('best-save').count()) === 0 && (await tid('best-share-approve').count()) === 0);
    await go('/inspect/edu'); await tid('edu-page').waitFor({ timeout: 15000 }); ok('가림 선택 없음(항상 가림)', (await tid('edu-mask').count()) === 0 && /가려서 만듭니다/.test(await page.locator('main').innerText()));
    await go('/inspect/outputs'); await tid('out-kind-ledger').check(); await tid('out-site').waitFor();
    ok('사업장 선택지는 자기 사업장만', (await tid('out-site').locator('option').count()) === 2 && !/석산/.test(await tid('out-site').innerText()));
    await shot('site-outputs');
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
