// 8단계 3차 화면 점검(브라우저): 조기경보(등급 필터·근거·처리상태·업무 등록·직접 등록·기준값) · 외부 동향 안 법령·정책 관제/산업재해 분석 · 위험성평가 통합 · 연간 교육계획(등록·자료 연결·실시 기록) · 사업장 계정 범위 · 9종 해상도.
// AI 호출 없음(모의 Gemini 서버는 공통 틀). 자료는 모두 [시험8] 가상 자료.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-command8c.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3389;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cc8ui3', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  for (const [w, h] of [[3840, 2160], [2560, 1440], [1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) bad.push(`${w}px +${over} ${await page.evaluate(() => { const W = window.innerWidth; let best = null; const clipped = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o !== 'visible') return true; } return false; }; for (const el of document.querySelectorAll('main *')) { const r = el.getBoundingClientRect(); if (r.right > W + 1 && !clipped(el) && (!best || r.width < best.w)) best = { w: Math.round(r.width), d: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}[${(el.innerText || '').slice(0, 20)}]` }; } return best ? best.d : ''; })}`);
    if ([1366, 390].includes(w)) await shot(`${label}-${w}`);
  }
  await page.setViewportSize({ width: 1366, height: 860 });
  ok(`${label}: 9종 해상도 가로 넘침 없음`, !bad.length, bad.join(' | '));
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
  const mk = async (type, data) => (await api('POST', '/api/records', { type, force: true, data })).body.record;
  const A = (await mk('site', { name: '[시험8] 가상 레미콘 사업장', industry: '레미콘' })).id;
  const B = (await mk('site', { name: '[시험8] 가상 석산 사업장', industry: '석산' })).id;
  await api('POST', '/api/users', { email: 'p8site3@example.com', name: '[시험8] 사업장', password: 'p8pass1234', role: 'site', siteIds: [A] });
  const L1 = await mk('law_change', { title: '[시험8] 임박 법령 변경(화면3)', priority: '긴급', effectiveAt: addDays(today, 5), lawStatus: '공포(시행 예정)', reviewStatus: '검토 예정', responseNeeded: true, applicability: '적용 대상', before: '[시험8] 개정 전 문구', after: '[시험8] 개정 후 문구' });
  const L2 = await mk('law_change', { title: '[시험8] 입법예고 법령(화면3)', effectiveAt: addDays(today, 60), lawStatus: '입법예고' });
  const I1 = await mk('incident', { title: '[시험8] 레미콘 끼임 사망 사례(화면3)', industries: ['레미콘'], occurredAt: addDays(today, -3), accidentType: '끼임', damage: '사망 1명', prevention: '[시험8] 공식 예방대책 예시' });
  await mk('incident', { title: '[시험8] 같은 사고 후속 보도(화면3)', industries: ['레미콘'], occurredAt: addDays(today, -3), accidentType: '끼임', parentIncident: I1.id });
  await mk('incident', { title: '[시험8] 당사 내부 사고(화면3)', industries: ['석산'], occurredAt: addDays(today, -2), accidentType: '떨어짐', origin: '당사 내부 사고' });
  await mk('ra', { title: '[시험8] A 정기 위험성평가(화면3)', site: A, raKind: '정기 위험성평가', evalDate: addDays(today, -10), raMethod: '3단계 판단법', sheetRows: [{ process: '[시험8] 믹서 청소', hazard: '[시험8] 끼임', measures: '[시험8] 잠금장치', grade3: '상' }] });
  const mat = await mk('content', { title: '[시험8] 끼임 예방 카드뉴스(화면3)', status: '제작 완료' });
  await api('PUT', '/api/cc8/alert-rules', { rules: { followDays: 0, disabled: [] } });
  page = await login('admin@example.com', 'admin1234');

  await step('조기경보 탭: 등급·근거·필수 표시', async () => {
    await page.goto(`${BASE}/command?tab=alerts`); await tid('cc8-alerts').waitFor({ timeout: 30000 }); await tid(`cc8-alert-law_${L1.id}`).waitFor({ timeout: 30000 });
    ok('탭 9개·조기경보 선택', await page.locator('.cc8-tab').count() === 9 && (await tid('cc8-tab-alerts').getAttribute('aria-selected')) === 'true');
    const t = await tid('cc8-alerts').innerText();
    ok('확률 계산 안 함 안내', t.includes('사고 발생확률을 계산하지 않'));
    ok('긴급 확인 등급 표시', (await tid(`cc8-alert-law_${L1.id}`).innerText()).includes('긴급 확인'));
    ok('점검자료 없는 사업장 = 자료 부족', (await tid(`cc8-alert-stale_${A}`).innerText()).includes('자료 부족'));
    await tid(`cc8-alert-law_${L1.id}`).locator('summary').click(); await page.waitForTimeout(300);
    const d = await tid(`cc8-alert-law_${L1.id}`).innerText();
    ok('근거·관련 법령·권장 확인·권장 업무 표시', ['판단 기준', L1.code, '권장 확인사항', '권장 대응업무'].every((x) => d.includes(x)));
    await tid('cc8-alert-level-자료 부족').click(); await page.waitForTimeout(900);
    ok('등급 필터', await page.locator('[data-testid^="cc8-alert-"].cc8-alert').count() >= 1 && !(await tid('cc8-alerts').innerText()).includes(`${L1.code}`));
    await tid('cc8-alert-level-all').click(); await page.waitForTimeout(900);
    await shot('cc8c-alerts'); await overflow('cc8c-alerts');
  });

  await step('조기경보: 처리상태·업무 등록·해제', async () => {
    await tid(`cc8-alert-owner-stale_${A}`).fill('[시험8] 공장장'); await tid(`cc8-alert-status-stale_${A}`).selectOption('확인 중'); await page.waitForTimeout(1200);
    ok('처리상태·담당 저장', (await tid(`cc8-alert-status-stale_${A}`).inputValue()) === '확인 중' && (await tid(`cc8-alert-owner-stale_${A}`).inputValue()) === '[시험8] 공장장');
    await tid(`cc8-alert-task-law_${L1.id}`).click(); await tid(`cc8-alert-law_${L1.id}`).locator('text=연결 업무').waitFor({ timeout: 15000 });
    ok('업무 등록 → 연결 업무 표시·업무등록 상태', (await tid(`cc8-alert-status-law_${L1.id}`).inputValue()) === '업무등록');
    await tid(`cc8-alert-status-stale_${B}`).selectOption('해제'); await page.waitForTimeout(1200);
    ok('해제 → 목록에서 숨김', await tid(`cc8-alert-stale_${B}`).count() === 0);
    await tid('cc8-alert-resolved').check(); await page.waitForTimeout(1000);
    ok('해제 경보 보기', await tid(`cc8-alert-stale_${B}`).count() === 1);
    await tid('cc8-alert-resolved').uncheck(); await page.waitForTimeout(600);
  });

  await step('조기경보: 긴급사항 직접 등록·기준값', async () => {
    await tid('cc8-alert-manual').click(); await tid('cc8-manual-form').waitFor();
    await tid('cc8-manual-title').fill('[시험8] 컨베이어 덮개 탈락'); await tid('cc8-manual-site').selectOption(String(A)); await tid('cc8-manual-save').click(); await page.waitForTimeout(1500);
    const first = page.locator('.cc8-alert').first();
    ok('직접 등록 → 맨 위 긴급 확인', (await first.innerText()).includes('[시험8] 컨베이어 덮개 탈락') && (await first.innerText()).includes('긴급 확인'));
    await tid('cc8-alert-rules').click(); await tid('cc8-rules').waitFor();
    await tid('cc8-ruletype-season').uncheck(); await tid('cc8-rules-save').click(); await page.waitForTimeout(1500);
    ok('기준값 저장(계절 경보 끔)', !(await page.locator('.cc8-alert').allInnerTexts()).join(' ').includes('계절성 위험요인') && !(await tid('cc8-ruletype-season').isChecked()));
    await shot('cc8c-alerts-rules');
  });

  await step('외부 동향: 법령·정책 관제', async () => {
    await go('/command?tab=trends'); await tid('cc8-trends').waitFor({ timeout: 20000 });
    ok('기본은 동향 요약', (await tid('cc8-tv-summary').getAttribute('aria-selected')) === 'true');
    await tid('cc8-tv-law').click(); await tid('cc8-law').waitFor(); await page.waitForTimeout(600);
    ok('주소 view=law', page.url().endsWith('/command?tab=trends&view=law'));
    ok('30일 시행 예정에 임박 법령', (await tid('cc8-lawtable').innerText()).includes(L1.code));
    ok('기한 3종 구분 표시', (await tid(`cc8-lawrow-${L1.id}`).innerText()).includes('법정') && (await tid(`cc8-lawrow-${L1.id}`).innerText()).includes('AI 권장: 별도'));
    await tid(`cc8-lawopen-${L1.id}`).click(); await tid('cc8-lawdetail').waitFor({ timeout: 15000 });
    const d = await tid('cc8-lawdetail').innerText();
    ok('전후 비교·적용조건·연결 자료', d.includes('[시험8] 개정 전 문구') && d.includes('적용조건') && d.includes('업무·일정'));
    await tid('cc8-lawview-upcoming90').click(); await page.waitForTimeout(500);
    ok('31~90일 목록', (await tid('cc8-lawtable').innerText()).includes(L2.code));
    await shot('cc8c-law'); await overflow('cc8c-law');
  });

  await step('외부 동향: 산업재해 분석', async () => {
    await tid('cc8-tv-incident').click(); await tid('cc8-incidents').waitFor(); await tid('cc8-inc-total').waitFor({ timeout: 15000 });
    const t = await tid('cc8-inc-total').innerText();
    ok('기사 2건 → 사례 1건·내부 사고 별도', t.includes('기사·자료 2건') && /당사 내부 사고\s*1/.test(t));
    ok('공식 통계 아님 안내', (await tid('cc8-incidents').innerText()).includes('공식 산업재해 통계(발생건수)가 아니며'));
    ok('월별 추이 표', (await tid('cc8-inc-monthly').innerText()).includes('끼임'));
    await tid(`cc8-inc-task-${I1.id}-check`).click(); await page.waitForURL(/\/tasks\/\d+/, { timeout: 15000 });
    ok('사례 → 확인업무 등록', /\/tasks\/\d+/.test(page.url()));
    await go('/command?tab=trends&view=incident'); await tid('cc8-inc-industry').waitFor();
    await tid('cc8-inc-industry').selectOption('석산'); await page.waitForTimeout(900);
    ok('업종 필터(석산 외부 사례 0)', /외부 수집 사례\s*0/.test(await tid('cc8-inc-total').innerText()));
    await shot('cc8c-incident'); await overflow('cc8c-incident');
  });

  await step('위험성평가 통합', async () => {
    await go('/command?tab=raedu'); await tid('cc8-ra').waitFor({ timeout: 20000 });
    ok('사업장별 표', (await tid(`cc8-ra-site-${A}`).innerText()).includes('0/1'));
    ok('기록 없는 사업장 확인 필요', (await tid('cc8-ra').innerText()).includes('평가가 필요 없다는 뜻이 아닙니다'));
    ok('재평가 추천·설비 변경 제한 표시', (await tid('cc8-ra-rec').innerText()).includes('신규 사고') && (await tid('cc8-ra-rec').innerText()).includes('설비 변경'));
    ok('AI 미생성 안내', (await tid('cc8-ra').innerText()).includes('AI가 만들지 않음'));
    await shot('cc8c-ra'); await overflow('cc8c-ra');
  });

  await step('연간 교육계획: 등록·자료·실시 기록', async () => {
    await tid('cc8-rv-edu').click(); await tid('cc8-edu').waitFor({ timeout: 20000 });
    ok('주소 view=edu', page.url().endsWith('/command?tab=raedu&view=edu'));
    ok('진행률·준비율 분모 0 표시', (await tid('cc8-edu-progress').innerText()).includes('분모 0') && (await tid('cc8-edu-prepared').innerText()).includes('분모 0'));
    await tid('cc8-edu-cand').click(); await tid('cc8-cands').waitFor({ timeout: 15000 });
    ok('규칙 추천 주제', (await tid('cc8-cands').innerText()).includes('끼임'));
    await tid('cc8-cand-add-0').click(); await tid('cc8-edu-form').waitFor();
    await tid('cc8-edu-date').fill(today); await tid('cc8-edu-hours').fill('1');
    await tid('cc8-edu-material').selectOption(String(mat.id)); await tid('cc8-edu-save').click(); await page.waitForTimeout(1500);
    const row = page.locator('[data-testid^="cc8-edu-row-"]').first(); const pid = (await row.getAttribute('data-testid')).replace('cc8-edu-row-', '');
    ok('자료 제작 완료 → 자료 준비 완료(실시 아님)', (await tid(`cc8-edu-state-${pid}`).innerText()) === '자료 준비 완료');
    ok('준비율 100%·진행률 0%', (await tid('cc8-edu-prepared').innerText()).includes('100% (1/1)') && (await tid('cc8-edu-progress').innerText()).includes('0% (0/1)'));
    await tid(`cc8-edu-held-${pid}`).click(); await tid('cc8-held-form').waitFor();
    await tid('cc8-held-at').fill(today); await tid('cc8-held-count').fill('12'); await tid('cc8-held-evidence').fill('[시험8] 서명부 보관'); await tid('cc8-held-save').click(); await page.waitForTimeout(1500);
    ok('실시 기록 → 실시 완료·진행률 100%', (await tid(`cc8-edu-state-${pid}`).innerText()) === '실시 완료' && (await tid('cc8-edu-progress').innerText()).includes('100% (1/1)'));
    await tid(`cc8-edu-edit-${pid}`).click(); await tid('cc8-edu-form').waitFor();
    ok('상태 선택지에 실시 완료 없음', !(await tid('cc8-edu-status').innerText()).includes('실시 완료'));
    await tid('cc8-edu-hours').fill('2'); await tid('cc8-edu-reason').fill('[시험8] 시간 변경'); await tid('cc8-edu-save').click(); await page.waitForTimeout(1500);
    ok('변경 이력', (await tid(`cc8-edu-row-${pid}`).innerText()).includes('이력'));
    await shot('cc8c-edu'); await overflow('cc8c-edu');
  });

  await step('사업장 계정 범위', async () => {
    const p2 = await login('p8site3@example.com', 'p8pass1234'); const prev = page; page = p2;
    await go('/command?tab=alerts'); await tid('cc8-alerts').waitFor(); await tid(`cc8-alert-stale_${A}`).waitFor({ timeout: 20000 });
    ok('사업장 계정: 다른 사업장 경보 없음', await tid(`cc8-alert-stale_${B}`).count() === 0 && !(await tid('cc8-alerts').innerText()).includes('석산'));
    ok('사업장 계정: 직접 등록 가능', await tid('cc8-alert-manual').count() === 1);
    await go('/command?tab=raedu&view=edu'); await tid('cc8-edu').waitFor({ timeout: 20000 });
    ok('사업장 계정: 교육계획 등록 버튼 없음', await tid('cc8-edu-new').count() === 0);
    await go('/command?tab=raedu'); await tid('cc8-ra').waitFor({ timeout: 20000 });
    ok('사업장 계정: 자기 사업장 위험성평가만', await page.locator('[data-testid^="cc8-ra-site-"]').count() === 1);
    await overflow('cc8c-site');
    page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
