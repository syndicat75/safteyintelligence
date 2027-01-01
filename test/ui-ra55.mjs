// 5.5-H 위험성평가 작업표 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 평가 작업 유형·품질검토 12종 표·상세 항목 표시 전환·AI 초안 행 확인·규칙 기반 대책 후보·공유/법령/증빙 기록·
// 사내 기본 기준 불러오기/저장(관리자)·AI 행 초안 창(AI 미연동 안내, 분석된 것처럼 보이지 않음)·Excel(수식)/PPTX(4:3) 내려받기·
// 해상도 7종 가로 잘림·권한(조회 전용·자기 사업장 담당자는 읽기·내려받기만, 다른 사업장 담당자는 자료 없음).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-ra55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3352;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'ra55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, body: j }; };
const recs = async () => (await api('GET', '/api/bootstrap')).body.records || [];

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
const toast = async (re, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const seen = await page.evaluate(() => (window.__toasts || []).filter((x) => Date.now() - x.at < 8000).map((x) => x.s)).catch(() => []);
    if (seen.some((x) => re.test(x))) return true;
    await page.waitForTimeout(150);
  }
  return false;
};
const tid = (id) => page.locator(`[data-testid="${id}"]`);
const sheet = () => tid('ra-sheet');
const btn = (name) => sheet().getByRole('button', { name, exact: true });
const checkText = async (no) => (await tid(`ra-check-${no}`).innerText()).replace(/\s+/g, ' ');

let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const sA = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[평가H] 레미콘 A(가상)', industry: '레미콘' } })).body.record;
  const sB = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[평가H] 레미콘 B(가상)', industry: '레미콘' } })).body.record;
  const ra = (await api('POST', '/api/records', { type: 'ra', data: { title: '[평가H] 믹서 청소 위험성평가(가상)', site: sA.id, raKind: '유지보수작업', raMethod: '빈도·강도법', freqMax: 5, sevMax: 4, bands: '1-4:허용 가능, 5-9:개선 필요, 10-20:즉시 개선', participants: '[가상] 배합반 작업자 2명',
    sheetRows: [
      { process: '[평가H] 배합', work: '믹서 내부 청소', step: '점검구 개방', equip: '믹서', hazard: '회전 블레이드 끼임', cause: '전원 미차단', freq: 3, sev: 4, current: '구두 연락', measures: '안전교육 실시', owner: '[가상] 반장', dueAt: '2027-01-31' },
      { process: '[평가H] 배합', work: '믹서 내부 청소', step: '고착물 제거', hazard: '떨어지는 고착물에 맞음', freq: 2, sev: 3, measures: '상부부터 순서대로 제거', owner: '[가상] 반장', dueAt: '2027-01-31', aiDraft: true },
    ] } })).body.record;
  await api('PUT', '/api/settings', { raDefaults: { method: '빈도·강도법', freqMax: 4, sevMax: 4, bands: '1-3:낮음, 4-8:보통, 9-16:높음' } });
  ok('시험 자료 준비(에뮬레이터·가상 자료)', !!(sA?.id && sB?.id && ra?.id && ra.data.sheetRows.length === 2));
  await api('POST', '/api/users', { email: 'ra-viewer@example.com', name: '[평가H] 조회자', password: 'raview123', role: 'viewer' });
  await api('POST', '/api/users', { email: 'ra-site@example.com', name: '[평가H] 현장 A', password: 'rasite123', role: 'site', siteIds: [sA.id] });
  await api('POST', '/api/users', { email: 'ra-siteb@example.com', name: '[평가H] 현장 B', password: 'rasite123', role: 'site', siteIds: [sB.id] });

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } }); // 로캘이 없으면 브라우저가 한글 파일 이름을 'download'로 바꿈(시험 환경 한정)
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    await ctx.addInitScript(() => {
      window.__toasts = []; const seen = new WeakSet();
      new MutationObserver(() => { for (const t of document.querySelectorAll('.toast')) { if (!seen.has(t)) { seen.add(t); window.__toasts.push({ s: t.textContent, at: Date.now() }); } } }).observe(document, { childList: true, subtree: true });
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234');

  await step('작업표: 작업 유형·품질검토 12종·상세 항목·AI 초안 표시', async () => {
    await go(`/ra/${ra.id}`); await sheet().waitFor({ timeout: 15000 });
    ok('평가 작업 유형 표시(유지보수작업)', (await sheet().locator('label:has-text("평가 작업 유형") select').inputValue()) === '유지보수작업');
    ok('작업 유형 선택지 10종', (await sheet().locator('label:has-text("평가 작업 유형") select option').count()) === 11);
    ok('품질검토 12종 표', (await page.locator('[data-testid^="ra-check-"]').count()) === 12);
    ok('7번 대책 구체성 의견(안전교육 실시)', /건/.test(await checkText(7)), await checkText(7));
    ok('10번 공유 방법 의견(기록 없음)', /건/.test(await checkText(10)));
    ok('상세 항목 자동 표시(작업명·세부 단계 열)', await sheet().locator('th', { hasText: '세부 단계' }).isVisible());
    await sheet().getByLabel(/상세 항목 표시/).uncheck(); await page.waitForTimeout(200);
    ok('상세 항목 숨김', !(await sheet().locator('th', { hasText: '세부 단계' }).count()));
    await sheet().getByLabel(/상세 항목 표시/).check(); await page.waitForTimeout(200);
    ok('AI 초안 확인 전 안내(1개)', (await tid('ra-ai-pending').innerText()).includes('1개'));
    await shot('ra-sheet');
  });

  await step('AI 초안 확인·대책 후보·공유 기록 → 저장', async () => {
    await sheet().locator('tbody tr').nth(1).getByRole('button', { name: '확인', exact: true }).click(); await page.waitForTimeout(200);
    ok('확인 후 AI 초안 안내 사라짐', !(await tid('ra-ai-pending').count()));
    await btn(/감소대책 후보 보기/).click(); await page.waitForTimeout(300);
    ok('규칙 기반 대책 후보(1행: 일반 문구 대책)', await tid('ra-cands').isVisible() && (await tid('ra-cands').innerText()).includes('1행'));
    const cand = tid('ra-cands').getByRole('button').first(); const candText = (await cand.innerText()).trim();
    await cand.click(); await page.waitForTimeout(200);
    const meas = await sheet().locator('tbody tr').first().getByLabel('measures', { exact: true }).inputValue();
    ok('후보를 누르면 그 행 감소대책에 들어감(일반 문구는 바꿈)', meas === candText, `${meas} / ${candText}`);
    await sheet().locator('label:has-text("평가결과 공유 방법") textarea').fill('[가상] 12/26 TBM에서 배합반 공유');
    await page.waitForTimeout(200);
    ok('10번 공유 방법 이상 없음으로 바뀜', /이상 없음/.test(await checkText(10)), await checkText(10));
    await btn('평가표 저장').click();
    ok('저장 안내', await toast(/평가표를 저장했습니다/));
    const r = (await recs()).find((x) => x.id === ra.id);
    ok('서버: AI 초안 표시 해제·대책·공유 방법 저장', !r.data.sheetRows[1].aiDraft && r.data.sheetRows[0].measures === candText && r.data.shareMethod.includes('12/26 TBM'), JSON.stringify(r.data.sheetRows.map((x) => [x.aiDraft, x.measures])));
  });

  await step('사내 기본 기준: 불러오기(저장 전 미반영)·관리자 저장', async () => {
    await btn('사내 기본 기준 불러오기').click();
    ok('불러오기 안내', await toast(/사내 기본 기준을 불러왔습니다/));
    ok('척도·등급 기준이 기본값으로 바뀜(빈도 최대 4)', (await sheet().locator('label:has-text("빈도 최대") input').inputValue()) === '4');
    ok('저장 전에는 서버 그대로(빈도 최대 5)', (await recs()).find((x) => x.id === ra.id).data.freqMax === 5);
    await sheet().locator('label:has-text("사내 등급 기준") input').fill('1-4:허용 가능, 5-8:개선 필요, 9-16:즉시 개선');
    await btn('이 기준을 사내 기본으로 저장').click();
    ok('사내 기본 저장 안내', await toast(/사내 기본 기준으로 저장했습니다/));
    const defs = (await api('GET', '/api/bootstrap')).body.settings.raDefaults;
    ok('서버: 사내 기본 기준 저장(정리된 값)', defs?.freqMax === 4 && defs?.bands === '1-4:허용 가능, 5-8:개선 필요, 9-16:즉시 개선', JSON.stringify(defs));
    await btn('평가표 저장').click(); await toast(/평가표를 저장했습니다/);
  });

  await step('AI 행 초안 창: 미연동이면 안내만(분석된 것처럼 보이지 않음)', async () => {
    await btn('AI로 행 초안 만들기').click();
    const modal = page.locator('.modal').last(); await modal.waitFor();
    ok('보내는 범위 안내(입력한 작업 정보만)', (await modal.innerText()).includes('이 창에 입력한 작업 정보만'));
    const run = modal.getByRole('button', { name: '초안 만들기', exact: true });
    ok('작업명·단계 없으면 실행 불가', await run.isDisabled());
    await modal.locator('label:has-text("작업명") input').fill('믹서 내부 청소');
    await run.click();
    await modal.getByRole('alert').waitFor({ timeout: 10000 });
    const al = await modal.getByRole('alert').innerText();
    ok('AI 미연동 안내·규칙 기반 대안 안내', /AI 미연동/.test(al) && /감소대책 후보/.test(al), al);
    ok('결과 표 없음(추가 버튼 없음)', !(await tid('ra-ai-result').count()) && !(await modal.getByRole('button', { name: /평가표에 추가/ }).count()));
    await shot('ra-ai-modal');
    await modal.getByRole('button', { name: '닫기', exact: true }).last().click();
  });

  await step('내려받기: Excel(수식)·PPTX 4:3', async () => {
    let [dl] = await Promise.all([page.waitForEvent('download'), btn('Excel 내려받기(수식 포함)').click()]);
    ok('Excel 파일 이름', /_위험성평가표\.xlsx$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(readFileSync(await dl.path()));
    const ws = wb.getWorksheet('위험성평가표'); const head = ws.getRow(5).values.slice(1);
    const risk = ws.getRow(6).getCell(head.indexOf('위험성') + 1).value;
    ok('Excel: 위험성 수식(빈도×강도)·결과 12', /ISNUMBER/.test(risk?.formula || '') && risk.result === 12, JSON.stringify(risk));
    ok('Excel: 공유 방법 기록', wb.getWorksheet('평가 기록').getSheetValues().flat().join('|').includes('12/26 TBM'));
    await sheet().getByLabel('PPTX 비율').selectOption('4:3');
    [dl] = await Promise.all([page.waitForEvent('download'), btn('PPTX 내려받기').click()]);
    const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
    ok('PPTX 4:3(10×7.5인치)·Noto Sans KR', /sldSz cx="9144000" cy="6858000"/.test(await zip.file('ppt/presentation.xml').async('string')) && (await zip.file('ppt/slides/slide2.xml').async('string')).includes('Noto Sans KR'));
  });

  await step('해상도 7종: 위험성평가 상세 화면 가로 잘림 없음', async () => {
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) bad.push(`${w}px +${over}`);
      if (w === 390) await shot('ra-390');
    }
    ok('7종 해상도 페이지 가로 넘침 없음(표는 칸 안에서 가로 이동)', !bad.length, bad.join(' | '));
    await page.setViewportSize({ width: 1366, height: 860 });
  });

  await step('권한: 조회 전용·자기 사업장 담당자는 읽기·내려받기만, 다른 사업장은 자료 없음', async () => {
    for (const [email, pw, label] of [['ra-viewer@example.com', 'raview123', '조회 전용'], ['ra-site@example.com', 'rasite123', '사업장 A']]) {
      const p = await login(email, pw); const prev = page; page = p;
      await go(`/ra/${ra.id}`); await sheet().waitFor({ timeout: 15000 });
      ok(`${label}: 편집 버튼 없음(행 추가·AI·저장·기준 저장)`, !(await btn('+ 행 추가').count()) && !(await btn('AI로 행 초안 만들기').count()) && !(await btn('평가표 저장').count()) && !(await btn('이 기준을 사내 기본으로 저장').count()));
      ok(`${label}: 입력칸 잠금`, await sheet().locator('tbody input').first().isDisabled());
      const [dl] = await Promise.all([page.waitForEvent('download'), btn('Excel 내려받기(수식 포함)').click()]);
      ok(`${label}: Excel 내려받기 가능`, /\.xlsx$/.test(dl.suggestedFilename()));
      await p.context().close(); page = prev;
    }
    const p = await login('ra-siteb@example.com', 'rasite123'); const prev = page; page = p;
    await go(`/ra/${ra.id}`); await page.waitForTimeout(800);
    ok('다른 사업장 담당자: 평가표 안 보임', !(await sheet().count()));
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
