// 5.5-B 기능별 실제 동작 점검(브라우저). 지시서의 7단계 기준으로 기능을 하나씩 확인한다:
//  1) 버튼 클릭 2) 의도된 동작 3) 서버 요청 정상 4) 서버에 정확히 저장 5) 새로고침 후 유지 6) 관련 화면 반영 7) 오류 안내
// 회원가입·로그인·비밀번호 변경·스크랩·메모·일정(회원)은 test/ui-member.mjs, 화면 설정·메뉴 검색은 test/ui-company.mjs가 맡는다.
// 이 파일은 그 밖의 사내 기능(신규등록·저장·수정·복제·삭제·휴지통 복구·검색·정렬·필터·페이지 이동·즐겨찾기·메모·
// 파일 업로드/다운로드·업무 상태 변경·일정 등록·승인/반려·보고서·PPT·PDF·Excel·인쇄·설정·알림·AI 분석/재분석·AI 업무등록·
// 공개자료 관리·회원관리)과 회원 로그아웃·계정 복구·회원 탈퇴를 확인한다.
// AI는 로컬 모의 응답 서버만 쓴다(외부 호출 없음). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-flows55.mjs [캡처 폴더]
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3347, GEM = 3461;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });

// ── 모의 AI 응답 서버(법령 개정 분석 형식) ──
const gemCalls = [];
const LAW_AI = {
  keyChanges: '[흐름55] 승하차 발판 미끄럼 방지 의무 신설(모의 분석)', purpose: '추락 예방',
  articleCompare: [{ article: '제1조(가상)', before: '(신설)', after: '발판 미끄럼 방지', change: '신설' }],
  obligations: [{ text: '승하차 발판 미끄럼 방지 조치', basis: '제1조(가상)' }],
  recommendations: ['발판 상태 점검'], transition: '', industryImpact: { 레미콘: '믹서트럭 발판 점검', 석산: '확인 필요', 아스콘: '확인 필요' },
  raImpact: '승하차 작업 위험성평가 보완', certImpact: '', ruleChange: '', formChange: '', eduNeed: '운전원 교육',
  actions: ['발판 점검'], followups: [{ title: '[흐름55] 믹서트럭 발판 미끄럼 방지 점검', type: '법령 적용 검토', priority: '중요' }],
  contentTopics: [{ topic: '[흐름55] 승하차 3점 지지 TBM', type: 'TBM' }], raNeed: '필요', effectiveAt: '2099-01-01', lawStatus: '시행 예정',
};
const gem = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; });
  req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url.includes('/models?')) return res.end(JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }));
    const sys = (() => { try { return JSON.parse(b).systemInstruction?.parts?.[0]?.text || ''; } catch { return ''; } })();
    const law = sys.includes('법령 개정 분석');
    gemCalls.push(law ? 'law' : 'other');
    const out = law ? LAW_AI : { summary: '모의 요약', importance: '일반', safetyRelevance: '보통', categories: [], industries: [] };
    res.end(JSON.stringify({ modelVersion: 'gemini-2.5-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }] }));
  });
}).listen(GEM, '127.0.0.1');

const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'flows55', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${GEM}/gem` };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ } return { status: r.status, body: j }; };
const recs = async () => (await api('GET', '/api/bootstrap')).body.records || [];
const kToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const kAdd = (n) => new Date(Date.now() + 9 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
let page; let errs = []; let api5 = [];
const shot = async (name) => { if (OUT && page) await page.screenshot({ path: `${OUT}/${name}.png` }).catch(() => {}); };
// 기능 하나 = 한 단계. 예외가 나도 다음 기능을 계속 확인한다.
// ONLY=정규식 으로 일부 기능만 실행(앞 단계 결과가 필요한 기능은 함께 지정). LAPS=1 이면 단계 안 구간 시간을 출력
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
let lapT = 0; const lap = (what) => { if (process.env.LAPS) console.error(`    ${what} ${Date.now() - lapT}ms`); lapT = Date.now(); };
const step = async (name, fn) => {
  if (ONLY && !ONLY.test(name)) return;
  lapT = Date.now();
  const before = errs.length; const b5 = api5.length; const t = Date.now();
  try { await fn(); } catch (e) { ok(`${name} (실행)`, false, e.message.split('\n')[0]); await shot(`fail-${name.replace(/[^가-힣a-z0-9]+/gi, '_')}`); }
  const ne = errs.slice(before); const n5 = api5.slice(b5);
  if (ne.length || n5.length) ok(`${name} — 화면 오류·서버 5xx 없음`, false, [...ne, ...n5].slice(0, 3).join(' | '));
  console.error(`· ${name} ${Date.now() - t}ms`);
};
const go = async (to) => { await page.evaluate((u) => { history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); }, to); await page.waitForTimeout(700); };
const main = () => page.locator('main.content');
const modal = () => page.locator('.modal').last();
const field = (label) => modal().locator('.form-grid > div').filter({ has: page.locator('label.label', { hasText: new RegExp(`^${label}\\*?$`) }) }).locator('input, textarea, select').first();
// 안내 메시지: 화면에 보이는 것 또는 최근 6초 안에 떴다 사라진 것(짧게 표시되는 안내 놓침 방지)
const toast = async (re, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const seen = await page.evaluate(() => (window.__toasts || []).filter((x) => Date.now() - x.at < 6000).map((x) => x.s)).catch(() => []);
    if (seen.some((x) => re.test(x))) return true;
    await page.waitForTimeout(150);
  }
  if (process.env.LAPS) console.error('    (안내 목록)', JSON.stringify(await page.evaluate(() => (window.__toasts || []).slice(-5).map((x) => x.s)).catch(() => [])));
  return false;
};
const reload = async () => { await page.reload(); await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(1200); };
// 확인 창 버튼: 창 머리의 닫기(X, 이름 '닫기')와 겹치지 않게 아래쪽 버튼 영역에서 찾는다
const confirmOk = async (label) => { await page.locator('.modal').last().locator('.modal-f').getByRole('button', { name: label, exact: true }).click(); };
const download = async (click) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click()]); return readFileSync(await d.path()); };
const inMain = async (text) => (await main().innerText()).includes(text);

try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  // 시험 자료(가상): 페이지 이동·정렬·필터용 업무 25건, 공개 정보 1건, 사고사례 1건, 법령·변경사항 1건
  for (let i = 1; i <= 25; i++) await api('POST', '/api/records', { type: 'task', force: true, data: { title: `[흐름55] 페이지 업무 ${String(i).padStart(2, '0')}${i === 7 ? ' 특수검색어' : ''}`, status: i === 3 ? '완료' : '미착수', dueAt: kAdd(30 + i) } });
  const info = (await api('POST', '/api/records', { type: 'info', force: true, data: { title: '[흐름55] 즐겨찾기 시험 공개 정보', priority: '일반' } })).body.record;
  const inc = (await api('POST', '/api/records', { type: 'incident', force: true, data: { title: '[흐름55] 믹서트럭 승하차 중 떨어짐(가상)', industries: ['레미콘'], accidentType: '떨어짐', occurredAt: kToday(), overview: '[가상] 발판에서 미끄러짐', causeStatus: '조사 중' } })).body.record;
  const law = (await api('POST', '/api/records', { type: 'law', data: { name: '[흐름55] 차량 승하차 기준(가상 법령)', kind: '시행규칙' } })).body.record;
  const lc = (await api('POST', '/api/records', { type: 'law_change', force: true, data: { title: '[흐름55] 승하차 발판 미끄럼 방지 신설(가상)', lawId: law.id, before: '(신설)', after: '차량 승하차 발판은 미끄럼 방지 조치를 하여야 한다.(가상)', effectiveAt: kAdd(40) } })).body.record;
  ok('시험 자료 준비(에뮬레이터·가상 자료)', !!(info?.id && inc?.id && lc?.id));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__prints = 0; window.print = () => { window.__prints++; };
    // 안내 메시지 기록(떴다 사라지는 안내도 확인할 수 있게)
    window.__toasts = []; const seen = new WeakSet();
    new MutationObserver(() => { for (const t of document.querySelectorAll('.toast')) { if (!seen.has(t)) { seen.add(t); window.__toasts.push({ s: t.textContent, at: Date.now() }); } } }).observe(document, { childList: true, subtree: true });
  });
  page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.goto(BASE); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
  await page.getByRole('button', { name: '로그인', exact: true }).last().click();
  await page.waitForSelector('.dash-grid', { timeout: 30000 });
  ok('로그인(사내 관리자)', true);

  // ── 1. 신규등록·저장·목록 반영·새로고침 유지 ──
  let taskId = 0; const T1 = '[흐름55] 브라우저 신규 업무';
  await step('신규등록·저장', async () => {
    await go('/tasks');
    await main().getByRole('button', { name: '+ 신규 등록' }).click();
    await field('업무명').fill(T1);
    await modal().getByRole('button', { name: '저장', exact: true }).click();
    await page.waitForURL(/\/tasks\/\d+$/, { timeout: 15000 });
    taskId = Number(page.url().match(/\/tasks\/(\d+)$/)[1]);
    ok('신규등록: 저장 후 상세 화면으로 이동', taskId > 0);
    ok('신규등록: 서버에 저장', (await recs()).some((r) => r.id === taskId && r.data.title === T1));
    await reload(); ok('신규등록: 새로고침 후 유지', await inMain(T1));
    // 목록은 기한순이라 기한 없는 새 업무는 뒤쪽 쪽에 있다 — 목록 검색으로 확인
    await go('/tasks?q=' + encodeURIComponent(T1)); ok('신규등록: 목록에 반영', await inMain(T1));
  });

  // ── 2. 수정·변경 이력 ──
  const T2 = '[흐름55] 브라우저 수정한 업무';
  await step('수정·변경 이력', async () => {
    await go(`/tasks/${taskId}`);
    await main().getByRole('button', { name: '수정', exact: true }).click();
    await field('업무명').fill(T2);
    await modal().getByRole('button', { name: '저장', exact: true }).click();
    await toast(/저장|수정/); await page.waitForTimeout(800);
    ok('수정: 서버 반영', (await recs()).find((r) => r.id === taskId)?.data.title === T2);
    await reload(); ok('수정: 새로고침 후 유지', await inMain(T2));
    const h = await api('GET', `/api/records/${taskId}/history`);
    ok('수정: 변경 이력 기록', JSON.stringify(h.body).includes(T2), JSON.stringify(h.body).slice(0, 160));
  });

  // ── 3. 업무 상태 변경 ──
  await step('업무 상태 변경', async () => {
    await go(`/tasks/${taskId}`);
    const sel = main().locator('label.row.small', { has: page.locator('b', { hasText: /^진행상태$/ }) }).locator('select');
    await sel.selectOption('진행 중'); await page.waitForTimeout(1200);
    ok('상태 변경: 서버 반영', (await recs()).find((r) => r.id === taskId)?.data.status === '진행 중');
    await reload(); ok('상태 변경: 새로고침 후 유지', (await main().locator('label.row.small', { has: page.locator('b', { hasText: /^진행상태$/ }) }).locator('select').inputValue()) === '진행 중');
    await go('/tasks?status=' + encodeURIComponent('진행 중')); ok('상태 변경: 목록 필터에 반영', await inMain(T2));
  });

  // ── 4. 메모 ──
  await step('메모 추가', async () => {
    await go(`/tasks/${taskId}`);
    await main().getByRole('button', { name: '메모 추가' }).click();
    await modal().locator('textarea').fill('[흐름55] 현장 확인 메모');
    await modal().getByRole('button', { name: '추가', exact: true }).click();
    ok('메모: 저장 안내', await toast(/메모가 추가/));
    ok('메모: 서버 반영(작성자·일시 자동 기록)', /\[.*관리자\] \[흐름55\] 현장 확인 메모/.test((await recs()).find((r) => r.id === taskId)?.data.memo || ''));
    await reload(); ok('메모: 새로고침 후 유지', await inMain('[흐름55] 현장 확인 메모'));
  });

  // ── 5. 파일 업로드·다운로드 ──
  await step('파일 업로드·다운로드', async () => {
    await go(`/tasks/${taskId}?tab=files`);
    const body = Buffer.from('[흐름55] 조치 결과 증빙(가상)\n', 'utf8');
    await main().locator('input[type="file"]').first().setInputFiles({ name: '흐름55_증빙.txt', mimeType: 'text/plain', buffer: body });
    ok('업로드: 완료 안내', await toast(/1개 파일이 업로드/, 15000));
    await reload(); ok('업로드: 새로고침 후 목록 유지', await inMain('흐름55_증빙.txt'));
    const files = (await api('GET', '/api/bootstrap')).body.files || [];
    ok('업로드: 서버 파일 등록', files.some((f) => f.record_id === taskId && f.original_name === '흐름55_증빙.txt'), JSON.stringify(files).slice(0, 160));
    // 다운로드: 저장소 주소가 다른 출처라 새 창으로 열릴 수 있다 — 새 창 또는 내려받기 중 먼저 오는 것으로 내용 확인
    const btn = main().getByRole('button', { name: '다운로드', exact: true }).first();
    const got = await Promise.race([
      page.waitForEvent('download', { timeout: 15000 }).then(async (d) => readFileSync(await d.path()).toString('utf8')),
      page.waitForEvent('popup', { timeout: 15000 }).then(async (p) => { const u = p.url(); await p.close(); return (await (await fetch(u)).text()); }),
      btn.click().then(() => new Promise(() => {})),
    ]);
    ok('다운로드: 올린 파일과 같은 내용', got.includes('[흐름55] 조치 결과 증빙'), got.slice(0, 80));
    const nFiles = async () => ((await api('GET', '/api/bootstrap')).body.files || []).filter((f) => f.record_id === taskId).length;
    const n0 = await nFiles();
    // 오류 안내: 허용되지 않는 형식은 제외 사유 안내, 저장 안 됨
    await main().locator('input[type="file"]').first().setInputFiles({ name: '흐름55_실행파일.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
    ok('오류 안내: 실행 파일 형식 차단 안내', await toast(/제외: 흐름55_실행파일\.exe\(실행 파일 형식\(업로드 불가\)\)/, 15000));
    // 중복 방지: 같은 내용 파일 → 확인 창 → '중복 건너뛰기'
    await main().locator('input[type="file"]').first().setInputFiles({ name: '흐름55_증빙_사본.txt', mimeType: 'text/plain', buffer: body });
    await page.locator('.modal').last().getByRole('button', { name: '중복 건너뛰기' }).click({ timeout: 15000 });
    ok('중복 방지: 같은 내용 파일 건너뜀 안내', await toast(/중복 건너뜀/, 15000));
    ok('중복 방지·형식 차단: 파일 수 그대로', (await nFiles()) === n0, `${n0} → ${await nFiles()}`);
  });

  // ── 6. 복제 ──
  let dupId = 0;
  await step('복제', async () => {
    await go(`/tasks/${taskId}`);
    await main().getByRole('button', { name: '복제', exact: true }).click();
    await page.waitForURL((u) => /\/tasks\/\d+$/.test(u.pathname) && !u.pathname.endsWith(`/${taskId}`), { timeout: 15000 });
    dupId = Number(page.url().match(/\/tasks\/(\d+)$/)[1]);
    const all = await recs();
    ok('복제: 새 자료 생성(원본 유지)', dupId !== taskId && all.some((r) => r.id === dupId) && all.some((r) => r.id === taskId));
    await go('/tasks?q=' + encodeURIComponent('브라우저 수정한 업무')); ok('복제: 목록에 2건', (await main().locator('tbody tr').count()) >= 2);
  });

  // ── 7. 삭제·휴지통 복구 ──
  await step('삭제·휴지통 복구', async () => {
    await go(`/tasks/${dupId}`);
    await main().getByRole('button', { name: '삭제', exact: true }).click();
    await confirmOk('삭제');
    ok('삭제: 안내', await toast(/삭제되었습니다/));
    ok('삭제: 서버에서 목록 제외', !(await recs()).some((r) => r.id === dupId));
    await go('/settings?tab=trash'); await page.waitForTimeout(800);
    const row = main().locator('tr', { hasText: T2 }).first();
    ok('삭제: 휴지통에 표시', await row.isVisible());
    await row.getByRole('button', { name: '복구' }).click(); await page.waitForTimeout(1200);
    ok('휴지통 복구: 서버 복구', (await recs()).some((r) => r.id === dupId));
    await reload(); await go(`/tasks/${dupId}`); ok('휴지통 복구: 상세 다시 열림', await inMain(T2));
  });

  // ── 8. 검색·정렬·필터·페이지 이동 ──
  await step('검색', async () => {
    await go('/tasks');
    await main().getByPlaceholder(/내 검색/).fill('특수검색어'); await page.waitForTimeout(600);
    const n = await main().locator('tbody tr').count();
    ok('검색: 해당 1건만 표시', n === 1 && await inMain('페이지 업무 07'), `${n}건`);
    await reload(); ok('검색: 새로고침 후 검색어 유지', (await main().getByPlaceholder(/내 검색/).inputValue()) === '특수검색어');
  });
  await step('정렬', async () => {
    await go('/tasks?q=' + encodeURIComponent('[흐름55] 페이지'));
    const th = main().locator('th.sortable').first();
    await th.click(); await page.waitForTimeout(400);
    const a = await main().locator('tbody tr').first().innerText();
    await th.click(); await page.waitForTimeout(400);
    const z = await main().locator('tbody tr').first().innerText();
    ok('정렬: 제목 오름차순·내림차순 전환', a.includes('업무 01') && z.includes('업무 25'), `${a.slice(0, 40)} / ${z.slice(0, 40)}`);
  });
  await step('필터', async () => {
    await go('/tasks?q=' + encodeURIComponent('[흐름55] 페이지'));
    // 넓은 화면은 필터 영역이 처음부터 열려 있다
    if (!(await main().locator('select[aria-label="진행상태"]').isVisible())) await main().getByRole('button', { name: /^필터/ }).first().click();
    await main().locator('select[aria-label="진행상태"]').selectOption('완료'); await page.waitForTimeout(500);
    const n = await main().locator('tbody tr').count();
    ok('필터: 완료 1건만', n === 1 && await inMain('페이지 업무 03'), `${n}건`);
    await reload(); ok('필터: 새로고침 후 조건 유지(주소에 저장)', (await main().locator('tbody tr').count()) === 1);
    await main().getByRole('button', { name: '필터 초기화' }).click(); await page.waitForTimeout(500);
    ok('필터 초기화: 전체 표시', (await main().locator('tbody tr').count()) > 1);
  });
  await step('페이지 이동', async () => {
    await go('/tasks?q=' + encodeURIComponent('[흐름55] 페이지'));
    ok('페이지: 첫 쪽 20건', (await main().locator('tbody tr').count()) === 20);
    await main().locator('.pager').getByRole('button', { name: '2', exact: true }).click(); await page.waitForTimeout(400);
    ok('페이지: 둘째 쪽 5건', (await main().locator('tbody tr').count()) === 5 && /2페이지 중 2/.test(await main().locator('.pager').innerText()));
  });

  // ── 9. Excel·CSV ──
  await step('Excel·CSV 내보내기', async () => {
    await go('/tasks?q=' + encodeURIComponent('[흐름55] 페이지'));
    const x = await download(() => main().getByRole('button', { name: '엑셀', exact: true }).click());
    ok('Excel: xlsx 파일(압축 형식)', x.slice(0, 2).toString() === 'PK' && x.length > 2000, `${x.length}B`);
    const c = await download(() => main().getByRole('button', { name: 'CSV', exact: true }).click());
    const csv = c.toString('utf8');
    ok('CSV: 검색 결과 25건만', (csv.match(/\[흐름55\] 페이지 업무/g) || []).length === 25, `${(csv.match(/\[흐름55\] 페이지 업무/g) || []).length}건`);
  });

  // ── 10. 즐겨찾기 ──
  await step('즐겨찾기', async () => {
    await go(`/info/${info.id}`);
    await main().getByRole('button', { name: '즐겨찾기' }).first().click(); await page.waitForTimeout(1000);
    ok('즐겨찾기: 서버 반영', (await recs()).find((r) => r.id === info.id)?.data.favorite === true);
    await reload(); ok('즐겨찾기: 새로고침 후 유지', (await main().getByRole('button', { name: '즐겨찾기' }).first().getAttribute('title')) === '즐겨찾기 해제');
    await go('/info?fav=1'); ok('즐겨찾기: 목록 "즐겨찾기만"에 표시', await inMain('[흐름55] 즐겨찾기 시험 공개 정보'));
  });

  // ── 10-2. 오류 안내: 필수값 누락·중복 등록 ──
  await step('오류 안내(필수값·중복 등록)', async () => {
    const nEv = (await recs()).filter((r) => r.type === 'event').length;
    await go('/events');
    await main().getByRole('button', { name: '+ 신규 등록' }).click();
    await modal().getByRole('button', { name: '저장', exact: true }).click(); await page.waitForTimeout(800);
    const msg = await modal().locator('.notice.danger').first().innerText().catch(() => '');
    ok('필수값 누락: 입력창 안에 안내', msg.length > 0, msg.slice(0, 60));
    ok('필수값 누락: 저장 안 됨(창 유지)', (await modal().isVisible()) && (await recs()).filter((r) => r.type === 'event').length === nEv);
    await modal().getByRole('button', { name: '취소', exact: true }).click(); await page.waitForTimeout(300);
    if (await page.locator('.modal').count()) await confirmOk('닫기').catch(() => {});
    // 중복 등록: 같은 제목의 공개 정보 → 중복 안내 → '입력 계속'이면 등록 안 됨
    await go('/info');
    await main().getByRole('button', { name: '+ 신규 등록' }).click();
    await field('제목').fill('[흐름55] 즐겨찾기 시험 공개 정보');
    await modal().getByRole('button', { name: '저장', exact: true }).click(); await page.waitForTimeout(800);
    ok('중복 등록: 중복 가능 자료 안내', await modal().getByText('중복 가능성이 있는 자료가 이미 등록되어 있습니다.').isVisible());
    await modal().getByRole('button', { name: '입력 계속' }).click();
    ok('중복 등록: 확인 전 저장 안 됨', (await recs()).filter((r) => r.data.title === '[흐름55] 즐겨찾기 시험 공개 정보').length === 1);
    await modal().getByRole('button', { name: '취소', exact: true }).click(); await page.waitForTimeout(300);
    if (await page.locator('.modal').count()) await confirmOk('닫기').catch(() => {});
    ok('입력창 닫힘', !(await page.locator('.modal').count()));
  });

  // ── 11. 일정 등록 ──
  await step('일정 등록', async () => {
    await go('/events');
    await main().getByRole('button', { name: '+ 신규 등록' }).click();
    await field('일정명').fill('[흐름55] 정기 안전점검 일정');
    await field('일자').fill(kAdd(3));
    await modal().getByRole('button', { name: '저장', exact: true }).click();
    await page.waitForURL(/\/events\/\d+$/, { timeout: 15000 });
    ok('일정: 서버 저장', (await recs()).some((r) => r.type === 'event' && r.data.title === '[흐름55] 정기 안전점검 일정' && r.data.date === kAdd(3)));
    await go(`/calendar?view=list&date=${kAdd(3)}`); await page.waitForTimeout(800);
    ok('일정: 캘린더에 표시', await inMain('[흐름55] 정기 안전점검 일정'));
    await reload(); ok('일정: 새로고침 후 캘린더 유지', await inMain('[흐름55] 정기 안전점검 일정'));
  });

  // ── 12. 승인·반려(사업장 조치결과 → 본사 보완 요청 → 재제출 → 최종 완료) ──
  await step('승인·반려', async () => {
    const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[흐름55] 레미콘 공장(가상)', industry: '레미콘' } })).body.record;
    const su = await api('POST', '/api/users', { email: 'flows55-site@example.com', name: '[흐름55] 현장', password: 'flows5512', role: 'site', siteIds: [site.id] });
    ok('승인·반려: 사업장 계정 준비', su.status === 200, JSON.stringify(su.body).slice(0, 120)); lap('계정 생성');
    const stok = await signIn('flows55-site@example.com', 'flows5512'); lap('사업장 로그인');
    const parent = (await api('POST', '/api/records', { type: 'task', force: true, data: { title: '[흐름55] 발판 개선 공통 업무', dueAt: kAdd(14) } })).body.record;
    await api('POST', `/api/tasks/${parent.id}/assign`, { mode: 'manual', siteIds: [site.id] });
    const kid = (await recs()).find((r) => Number(r.data.parentTask) === parent.id); lap('배정');
    await api('POST', `/api/tasks/${kid.id}/flow`, { to: '접수' }, stok);
    await api('POST', `/api/tasks/${kid.id}/flow`, { to: '조치결과 제출', result: '[흐름55] 발판 교체(1차)' }, stok); lap('사업장 접수·제출');
    // 다른 사용자(사업장)가 방금 바꾼 업무를 열면 30초 주기 동기화를 기다리지 않고 최신 상태가 보여야 한다
    await go(`/tasks/${kid.id}`); const t1 = Date.now();
    let fresh = true; try { await main().getByRole('button', { name: '보완 요청', exact: true }).waitFor({ timeout: 8000 }); } catch { fresh = false; }
    ok('다른 사용자 변경: 상세를 열면 바로 최신 상태(주기 동기화 대기 없음)', fresh, `${Date.now() - t1}ms`); lap('상세 이동·최신 상태');
    await main().getByRole('button', { name: '보완 요청', exact: true }).click(); lap('보완 요청 버튼 클릭');
    // 오류 안내: 보완 요청 사유 없이 기록 → 안내, 상태 변경 없음
    await main().getByRole('button', { name: "'보완 요청' 기록" }).click();
    ok('오류 안내: 보완 요청 사유 누락 안내', await toast(/보완 요청 내용을 입력/));
    ok('오류 안내: 사유 누락 시 상태 그대로', (await recs()).find((r) => r.id === kid.id)?.data.flow === '조치결과 제출');
    await main().locator('textarea[placeholder*="보완 요청 내용"]').fill('[흐름55] 사진 증빙 보완');
    await main().getByRole('button', { name: "'보완 요청' 기록" }).click();
    ok('반려(보완 요청): 안내', await toast(/'보완 요청'\(으\)로 변경/)); lap('보완 요청 기록·안내');
    ok('반려: 서버 상태', (await recs()).find((r) => r.id === kid.id)?.data.flow === '보완 요청');
    await reload(); ok('반려: 새로고침 후 유지·사유 표시', await inMain('[흐름55] 사진 증빙 보완')); lap('새로고침 확인');
    await api('POST', `/api/tasks/${kid.id}/flow`, { to: '조치결과 제출', result: '[흐름55] 발판 교체·사진 첨부(2차)' }, stok);
    await reload(); lap('재제출·새로고침');
    await main().getByRole('button', { name: '최종 완료', exact: true }).click(); lap('최종 완료 버튼 표시·클릭');
    await main().getByRole('button', { name: "'최종 완료' 기록" }).click();
    ok('승인(최종 완료): 안내', await toast(/'최종 완료'\(으\)로 변경/)); lap('최종 완료 기록·안내');
    ok('승인: 서버 상태', (await recs()).find((r) => r.id === kid.id)?.data.flow === '최종 완료');
    const pg = (await api('GET', `/api/tasks/${parent.id}/progress`)).body.stats;
    ok('승인: 공통 업무 이행률 반영', pg?.rate === 100, JSON.stringify(pg).slice(0, 120));
    const sn = (await api('GET', '/api/notifications', null, stok)).body.notifications || [];
    ok('반려·승인: 사업장 계정 알림', sn.some((n) => n.title === '보완 요청') && sn.some((n) => n.title === '최종 완료'), sn.map((n) => n.title).join(','));
  });

  // ── 13. 보고서 생성·Excel·인쇄 ──
  await step('보고서 생성·인쇄', async () => {
    await go('/reports'); await page.waitForTimeout(800);
    await main().getByRole('button', { name: /월 보고서 초안 생성/ }).first().click(); await page.waitForTimeout(2500);
    const list = (await api('GET', '/api/reports')).body.reports || [];
    ok('보고서: 서버 저장', list.length >= 1, JSON.stringify(list).slice(0, 120));
    const x = await download(() => main().getByRole('button', { name: '엑셀 내보내기' }).click());
    ok('보고서: Excel 파일', x.slice(0, 2).toString() === 'PK', `${x.length}B`);
    await main().getByRole('button', { name: '인쇄 / PDF 저장' }).click(); await page.waitForTimeout(800);
    ok('인쇄: 인쇄 대화상자 호출(인쇄용 화면)', (await page.evaluate(() => window.__prints)) >= 1);
    await reload(); await go('/reports'); ok('보고서: 새로고침 후 목록 유지', (await main().innerText()).includes(list[0].title || '보고서'));
  });

  // ── 14. 교육 PPT 생성·PPTX·PDF ──
  await step('PPT 생성·PDF', async () => {
    await go(`/ppt/new?title=${encodeURIComponent('[흐름55] 승하차 추락 예방 교육')}&sources=${inc.id}`); await page.waitForTimeout(1200);
    for (let i = 0; i < 3; i++) { await main().getByRole('button', { name: '다음', exact: true }).click(); await page.waitForTimeout(300); }
    await main().getByRole('button', { name: '근거 자료로 만들기(AI 사용 안 함)' }).click();
    await page.waitForURL(/\/ppts\/\d+$/, { timeout: 20000 });
    const pid = Number(page.url().match(/\/ppts\/(\d+)$/)[1]);
    const sl = (await api('GET', `/api/ppts/${pid}/slides`)).body.slides || [];
    ok('PPT: 서버에 슬라이드 저장', sl.length >= 3, `${sl.length}장`);
    const px = await download(() => main().getByRole('button', { name: 'PPTX', exact: true }).click());
    ok('PPT: PPTX 파일', px.slice(0, 2).toString() === 'PK' && px.length > 5000, `${px.length}B`);
    const pdf = await download(() => main().getByRole('button', { name: 'PDF', exact: true }).click());
    ok('PDF: PDF 파일', pdf.slice(0, 4).toString() === '%PDF', `${pdf.length}B`);
    await reload(); ok('PPT: 새로고침 후 유지', await inMain('[흐름55] 승하차 추락 예방 교육'));
    await go('/ppts'); ok('PPT: 목록 반영', await inMain('[흐름55] 승하차 추락 예방 교육'));
  });

  // ── 15. 설정 변경 ──
  await step('설정 변경', async () => {
    await go('/settings'); await page.waitForTimeout(800);
    const box = main().locator('div', { has: page.locator('label.label', { hasText: '조직(회사)명' }) }).last();
    await box.locator('input').fill('[흐름55] 시험 회사(가상)');
    await box.getByRole('button', { name: '저장', exact: true }).click(); await page.waitForTimeout(1200);
    ok('설정: 서버 저장', (await api('GET', '/api/bootstrap')).body.settings?.orgName === '[흐름55] 시험 회사(가상)');
    await reload(); await go('/settings'); await page.waitForTimeout(600);
    ok('설정: 새로고침 후 유지', (await main().locator('div', { has: page.locator('label.label', { hasText: '조직(회사)명' }) }).last().locator('input').inputValue()) === '[흐름55] 시험 회사(가상)');
  });

  // ── 16. 알림 확인 ──
  await step('알림 확인', async () => {
    await api('POST', '/api/records', { type: 'info', force: true, data: { title: '[흐름55] 알림 시험 중요 정보', priority: '중요' } });
    await api('POST', '/api/notifications/refresh');
    await reload();
    const bell = page.locator('button.icon-btn[aria-label^="알림"]');
    const before = await bell.getAttribute('aria-label');
    ok('알림: 읽지 않은 알림 표시', /알림 [1-9]\d*건/.test(before || ''), before);
    await bell.click(); await page.waitForTimeout(500);
    ok('알림: 목록에 새 알림', await page.getByText('[흐름55] 알림 시험 중요 정보').first().isVisible());
    await page.getByRole('button', { name: '모두 읽음' }).click(); await page.waitForTimeout(1200);
    ok('알림: 모두 읽음 서버 반영', (await api('GET', '/api/notifications')).body.unread === 0);
    await reload(); ok('알림: 새로고침 후 0건 유지', /알림 0건/.test(await page.locator('button.icon-btn[aria-label^="알림"]').getAttribute('aria-label') || ''));
  });

  // ── 17. AI 분석·AI 업무등록·AI 재분석(모의 AI) ──
  await step('AI 분석·AI 업무등록·재분석', async () => {
    const n0 = gemCalls.length;
    await go(`/changes/${lc.id}`); await page.waitForTimeout(800);
    await main().getByRole('button', { name: 'AI 분석 실행' }).click();
    await main().getByRole('button', { name: 'AI 분석 다시 실행' }).waitFor({ timeout: 20000 });
    ok('AI 분석: 모의 AI 1회 호출', gemCalls.length - n0 === 1, `${gemCalls.length - n0}회`);
    const after = (await recs()).find((r) => r.id === lc.id);
    ok('AI 분석: 서버 저장(AI 초안 구분)', after?.data.aiStatus === '완료' && (after.data.aiSuggestions || []).some((x) => x.kind === 'task'));
    await reload(); ok('AI 분석: 새로고침 후 결과 유지', await inMain('AI 추천 과제'));
    const row = main().locator('tr', { hasText: '[흐름55] 믹서트럭 발판 미끄럼 방지 점검' }).first();
    await row.getByRole('button', { name: '확정', exact: true }).click();
    ok('AI 업무등록: 확정 안내', await toast(/확정 등록/));
    const t = (await recs()).find((r) => r.type === 'task' && r.data.title === '[흐름55] 믹서트럭 발판 미끄럼 방지 점검');
    ok('AI 업무등록: 업무 생성(담당자 확정)', !!t);
    await go('/tasks?q=' + encodeURIComponent('발판 미끄럼 방지 점검')); ok('AI 업무등록: 업무 목록 반영', (await main().locator('tbody tr').count()) === 1);
    await go(`/changes/${lc.id}`); await page.waitForTimeout(600);
    await main().getByRole('button', { name: 'AI 분석 다시 실행' }).click(); await page.waitForTimeout(2500);
    ok('AI 재분석: 1회 추가 호출(중복 호출 없음)', gemCalls.length - n0 === 2, `${gemCalls.length - n0}회`);
    const again = (await recs()).find((r) => r.id === lc.id);
    ok('AI 재분석: 이미 확정한 업무 결정 유지(중복 등록 없음)', (again.data.aiSuggestions || []).filter((x) => x.title === '[흐름55] 믹서트럭 발판 미끄럼 방지 점검').length === 1 && (again.data.aiSuggestions || []).some((x) => x.acceptedId === t?.id));
    ok('AI 재분석: 업무 중복 생성 없음', (await recs()).filter((r) => r.type === 'task' && r.data.title === '[흐름55] 믹서트럭 발판 미끄럼 방지 점검').length === 1);
  });

  // ── 18. 공개자료(공유 가능 자료) 관리 ──
  await step('공개자료 관리', async () => {
    await go('/pubadmin'); await page.waitForTimeout(1000);
    await main().getByRole('button', { name: '+ 새 공개자료' }).click();
    await modal().locator('.mb-12', { has: page.locator('label.label', { hasText: '자료명 *' }) }).locator('input').fill('[흐름55] 승하차 안전 안내(가상)');
    await modal().getByRole('button', { name: '임시저장' }).click(); await page.waitForTimeout(1500);
    const items = (await api('GET', '/api/pubadmin/items')).body;
    ok('공개자료: 서버 저장(임시저장 상태)', JSON.stringify(items).includes('[흐름55] 승하차 안전 안내(가상)'), JSON.stringify(items).slice(0, 120));
    await reload(); await go('/pubadmin'); await page.waitForTimeout(1000);
    ok('공개자료: 새로고침 후 목록 유지', await inMain('[흐름55] 승하차 안전 안내(가상)'));
  });
  await shot('company-last');

  // ── 회원 기능: 가입 → 로그아웃 → 로그인 → 관리자 이용정지·해제 → 계정 복구 → 회원 탈퇴 ──
  const mctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const mp = await mctx.newPage();
  const merrs = []; mp.on('pageerror', (e) => merrs.push(e.message));
  mp.on('dialog', (d) => d.accept().catch(() => {}));
  const MID = 'flows55_member';
  const login = async (pw) => { await mp.fill('#account-id', MID); await mp.fill('#account-password', pw); await mp.locator('form.auth-card button.btn.primary').last().click(); };
  await step('회원 가입·로그아웃·로그인', async () => {
    await api('PUT', '/api/admin/member-settings', { signupPerIpHour: 0 });
    await mp.goto(BASE); await mp.getByRole('button', { name: '회원가입' }).click();
    await mp.fill('#account-id', MID); await mp.fill('#account-password', 'Flow2026a'); await mp.fill('#account-confirm', 'Flow2026a');
    await mp.getByText('위 이용 안내와 개인정보 처리 안내를 확인했습니다.').click();
    await mp.getByRole('button', { name: '가입하고 바로 시작하기' }).click();
    await mp.waitForSelector('.m-app', { timeout: 15000 }); ok('회원가입: 회원 화면', true);
    await mp.locator('.m-logout').click(); await mp.waitForSelector('#account-id', { timeout: 15000 });
    ok('로그아웃: 로그인 화면으로', await mp.locator('#account-id').isVisible());
    await mp.reload(); await mp.waitForTimeout(1500); ok('로그아웃: 새로고침 후에도 로그아웃 유지', !(await mp.locator('.m-app').count()));
    // 오류 안내: 비밀번호가 틀리면 안내하고 들어가지 않음
    await login('Wrong2026x'); await mp.waitForTimeout(1500);
    const err = await mp.locator('form.auth-card .notice, form.auth-card [role="alert"], form.auth-card .error').first().innerText().catch(() => '');
    ok('오류 안내: 잘못된 비밀번호 안내', err.length > 0 && !(await mp.locator('.m-app').count()), err.slice(0, 60));
    await login('Flow2026a'); await mp.waitForSelector('.m-app', { timeout: 15000 }); ok('로그인: 회원 화면', true);
  });
  await step('회원관리(이용정지·해제)', async () => {
    const list = (await api('GET', '/api/admin/members')).body;
    const m = (list.members || list.rows || []).find((x) => x.id === MID);
    ok('회원관리: 목록에 신규 회원', !!m, JSON.stringify(list).slice(0, 120));
    await go('/members-admin'); await page.waitForTimeout(1200);
    await main().getByText(MID).first().click(); await page.waitForTimeout(900);
    page.once('dialog', (d) => d.accept('[흐름55] 시험 정지').catch(() => {}));
    await page.getByRole('button', { name: '이용정지', exact: true }).click(); await page.waitForTimeout(1500);
    const st = ((await api('GET', '/api/admin/members')).body.members || []).find((x) => x.id === MID);
    ok('회원관리: 이용정지 서버 반영', st?.state === 'suspended', st?.state);
    await mp.reload(); await mp.waitForTimeout(2500);
    ok('회원관리: 정지 회원 화면 차단', !(await mp.locator('.m-app').count()) || /정지/.test(await mp.locator('body').innerText()));
    await page.getByRole('button', { name: '이용정지 해제' }).click(); await page.waitForTimeout(1500);
    const st2 = ((await api('GET', '/api/admin/members')).body.members || []).find((x) => x.id === MID);
    ok('회원관리: 정지 해제 서버 반영', st2?.state === 'active', st2?.state);
    await mp.goto(BASE); await mp.waitForTimeout(1500);
    if (!(await mp.locator('.m-app').count())) { await login('Flow2026a'); }
    await mp.waitForSelector('.m-app', { timeout: 15000 }); ok('회원관리: 해제 후 다시 이용', true);
  });
  await step('계정 복구(복구코드)', async () => {
    await mp.goto(`${BASE}/#/mypage?tab=recovery`); await mp.waitForTimeout(900);
    await mp.getByRole('button', { name: '복구코드 발급' }).click(); await mp.waitForTimeout(900);
    const code = (await mp.locator('.m-codes li').first().innerText()).trim();
    ok('계정 복구: 복구코드 발급', /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(code), code.replace(/[A-Z0-9]/g, 'x'));
    await mp.locator('.m-logout').click(); await mp.waitForSelector('#account-id', { timeout: 15000 });
    await mp.getByRole('button', { name: '비밀번호를 잊으셨나요?' }).click();
    await mp.fill('#rc-id', MID); await mp.fill('#rc-code', code); await mp.fill('#rc-pw', 'Flow2027b');
    await mp.getByRole('button', { name: '비밀번호 재설정' }).click(); await mp.waitForTimeout(1200);
    ok('계정 복구: 재설정 완료 안내', await mp.getByRole('button', { name: '로그인하기' }).isVisible());
    await mp.getByRole('button', { name: '로그인하기' }).click();
    await login('Flow2027b'); await mp.waitForSelector('.m-app', { timeout: 15000 }); ok('계정 복구: 새 비밀번호 로그인', true);
    const again = await api('POST', '/api/auth/recover', { id: MID, code, password: 'Flow2028c' }, '');
    ok('계정 복구: 같은 복구코드 재사용 거부(오류 안내)', again.status >= 400 && !!again.body?.error, `${again.status}`);
  });
  await step('회원 탈퇴', async () => {
    await mp.goto(`${BASE}/#/mypage?tab=withdraw`); await mp.waitForTimeout(900);
    await mp.fill('#wd-p', 'Flow2027b'); await mp.fill('#wd-c', '탈퇴');
    await mp.getByRole('button', { name: '회원 탈퇴' }).click();
    await mp.waitForSelector('#account-id', { timeout: 15000 }); ok('회원 탈퇴: 로그아웃되어 로그인 화면', true);
    await login('Flow2027b'); await mp.waitForTimeout(2000);
    ok('회원 탈퇴: 같은 계정 재로그인 불가', !(await mp.locator('.m-app').count()));
    const rows = ((await api('GET', '/api/admin/members')).body.members || []);
    ok('회원 탈퇴: 회원 목록에서 제외(또는 탈퇴 표시)', !rows.some((x) => x.id === MID && x.state === 'active'));
  });
  ok('회원 화면 브라우저 오류 없음', !merrs.length, merrs.slice(0, 3).join(' | '));
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
