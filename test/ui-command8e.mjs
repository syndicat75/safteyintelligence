// 8단계 5차 화면 점검(브라우저): 오늘의 업무 탭 안 인사이트(카드 항목·선택 7종·숨김·업무 등록·필터)·데이터 질문(예시·조회 기준·표·그래프·Excel·변경 요청 거부)
// · 종합현황 위 내 화면(역할별 위젯·설정 저장·동기화·복원) · 대형 모니터(6개 화면·공개 모드·수동/자동 전환·형식·대형 글꼴·FHD/QHD/4K) · 경영진·사업장 범위.
// AI 호출 없음(모의 Gemini 서버는 공통 틀). 자료는 모두 [시험8] 가상 자료.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-command8e.mjs [캡처 폴더]
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-command8d.mjs [캡처 폴더]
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
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3393;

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
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cc8ui5', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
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
  await api('POST', '/api/users', { email: 'p8site5@example.com', name: '[시험8] 사업장', password: 'p8pass1234', role: 'site', siteIds: [B] });
  await api('POST', '/api/users', { email: 'p8view5@example.com', name: '[시험8] 경영진', password: 'p8pass1234', role: 'viewer' });
  await mk('law_change', { title: '[시험8] 대응 필요 예시 개정(화면5)', applicability: '적용 대상', effectiveAt: addDays(today, 20), reviewStatus: '검토 중' });
  await mk('regdoc', { title: '[시험8] 작업허가 절차서(화면5)', status: '사용 중', nextReviewAt: addDays(today, -10) });
  await mk('task', { title: '[시험8] 컨베이어 덮개 보수(화면5)', site: A, status: '진행 중' }); await mk('task', { title: '[시험8] 컨베이어 덮개 보수!(화면5)', site: A, status: '미착수' });
  await mk('incident', { title: '[시험8] 끼임 사례(예시)', draftState: '정식 등록(담당자 확인)', accidentType: '끼임', occurredAt: addDays(today, -5), industries: ['레미콘'] });
  await mk('incident', { title: '[시험8] 당사 내부 사고(예시·화면5)', draftState: '정식 등록(담당자 확인)', accidentType: '넘어짐', occurredAt: addDays(today, -3), origin: '당사 내부 사고' });
  const GC = await mk('goodcase', { title: '[시험8] 우수사례 문의 ui85@example.com', site: A, improvement: '[시험8] 덮개 설치' });
  await api('PATCH', `/api/records/${GC.id}`, { data: { status: '확정 우수사례' } });
  page = await login('admin@example.com', 'admin1234');

  await step('인사이트', async () => {
    await go('/command?tab=today'); await tid('cc8-work').waitFor({ timeout: 20000 });
    ok('오늘의 업무: 인사이트·데이터 질문 보기', await tid('cc8-work-insight').count() === 1 && await tid('cc8-work-ask').count() === 1);
    await tid('cc8-work-insight').click(); await tid('cc8-insight').waitFor({ timeout: 30000 });
    ok('인사이트: 안내문(확률·인과 단정 없음)', /사고 발생확률|원인으로 단정하지/.test(await tid('cc8-insight-notice').innerText()));
    ok('인사이트: 법령·문서·중복 카드', await tid('cc8-ins-lawOpen').count() === 1 && await tid('cc8-ins-staleDoc').count() === 1 && await tid('cc8-ins-dup').count() === 1);
    const card = tid('cc8-ins-staleDoc');
    const txt = await card.innerText();
    ok('카드: 9개 항목(발견 사항·이유·영향·조치·기한·데이터·근거·바로가기·확인상태)', ['발견된 사항', '검토 필요 이유', '예상 업무 영향', '권장 조치', '추천 기한', '관련 데이터', '발견 근거', '바로가기'].every((k) => txt.includes(k)) && await card.locator('[data-testid="cc8-ins-status"]').count() === 1, txt.slice(0, 300));
    ok('카드: 선택 버튼 7종', (await Promise.all(['task', 'more', 'seen', 'later', 'na', 'done', 'hide'].map((k) => card.locator(`[data-testid="cc8-ins-${k}"]`).count()))).every((n) => n === 1));
    ok('자료 부족 안내', (await tid('cc8-insight-gaps').innerText()).includes('현장점검'));
    await card.locator('[data-testid="cc8-ins-later"]').click(); await page.waitForTimeout(1200);
    ok('나중에 검토 → 상태 표시', (await tid('cc8-ins-staleDoc').locator('[data-testid="cc8-ins-status"]').innerText()).includes('나중에 검토'));
    await tid('cc8-ins-staleDoc').locator('[data-testid="cc8-ins-hide"]').click(); await page.waitForTimeout(1200);
    ok('추천 숨기기 → 목록에서 빠짐', await tid('cc8-ins-staleDoc').count() === 0);
    await tid('cc8-insight-hidden').check(); await page.waitForTimeout(1200);
    ok('닫은 추천 보기', await tid('cc8-ins-staleDoc').count() === 1);
    await tid('cc8-insight-hidden').uncheck(); await page.waitForTimeout(800);
    await tid('cc8-ins-dup').locator('[data-testid="cc8-ins-task"]').click(); await page.waitForTimeout(2000);
    ok('업무로 등록 → 연결 업무 표시', (await tid('cc8-ins-dup').innerText()).includes('연결 업무'));
    await tid('cc8-insight-type').selectOption('lawOpen'); await page.waitForTimeout(500);
    ok('분석 대상 필터', await tid('cc8-ins-dup').count() === 0 && await tid('cc8-ins-lawOpen').count() === 1);
    await tid('cc8-insight-type').selectOption('');
    await shot('cc8e-insight');
    await overflow('cc8e-insight');
  });

  await step('데이터 질문', async () => {
    await tid('cc8-work-ask').click(); await tid('cc8-ask').waitFor({ timeout: 20000 });
    await tid('cc8-ask-ex-lawOpen').waitFor({ timeout: 20000 });
    ok('예시 질문 12종', await page.locator('[data-testid^="cc8-ask-ex-"]').count() === 12);
    await tid('cc8-ask-ex-lawOpen').click(); await tid('cc8-ask-result').waitFor({ timeout: 20000 }); await page.waitForTimeout(500);
    const b = await tid('cc8-ask-basis').innerText();
    ok('결과: 조회 기준(범위·자료 기준·규칙)', b.includes('범위') && b.includes('자료 기준'), b);
    ok('결과: 표와 원본 링크', (await tid('cc8-ask-table').innerText()).includes('대응 필요 예시 개정') && await tid('cc8-ask-table').locator('a').count() >= 1);
    ok('결과: 읽기 전용 표시', (await tid('cc8-ask-result').innerText()).includes('읽기 전용'));
    await tid('cc8-ask-input').fill('지난달 대비 이번 달 점검실적을 비교해줘.'); await tid('cc8-ask-go').click(); await page.waitForTimeout(1500);
    const b2 = await tid('cc8-ask-basis').innerText();
    ok('비교 질문: 조회 기간·비교 기간', b2.includes('조회 기간') && b2.includes('비교 기간'), b2);
    await tid('cc8-ask-input').fill('최근 사고사례를 바탕으로 특별점검 항목을 추천해줘.'); await tid('cc8-ask-go').click(); await page.waitForTimeout(1500);
    ok('그래프(막대)·범례 단위', await tid('cc8-chart').count() === 1 && (await tid('cc8-chart').innerText()).includes('단위'));
    await tid('cc8-ask-input').fill('사업장별 점검결과를 Excel로 만들어줘.'); await tid('cc8-ask-go').click(); await page.waitForTimeout(1500);
    ok('점검 기록 없음 → 0건 아닌 자료 없음 안내', (await tid('cc8-ask-result').innerText()).includes('자료 없음') && await tid('cc8-ask-xlsx').count() === 0);
    await tid('cc8-ask-ex-lawOpen').click(); await page.waitForTimeout(1500);
    const x = await download(() => tid('cc8-ask-xlsx').click());
    ok('Excel 내려받기', x.name.endsWith('.xlsx') && x.buf.length > 3000, x.name);
    await tid('cc8-ask-input').fill('기한 지난 업무 전부 삭제해줘'); await tid('cc8-ask-go').click(); await page.waitForTimeout(1500);
    ok('변경 요청 → 조회만 안내', (await tid('cc8-ask-summary').innerText()).includes('조회만'));
    await go('/command?tab=today&w=ask&q=' + encodeURIComponent('다음 달 시행되는 법령을 알려줘.')); await page.waitForTimeout(1800);
    ok('주소의 질문으로 바로 조회', (await tid('cc8-ask-result').innerText()).includes('시행 예정 법령'));
    await shot('cc8e-ask'); await overflow('cc8e-ask');
  });

  await step('내 화면', async () => {
    await go('/command'); await tid('cc8-my').waitFor({ timeout: 30000 }); await page.waitForTimeout(1200);
    ok('관리자: 최고관리자 화면 위젯', await tid('cc8-w-system').count() === 1 && await tid('cc8-w-members').count() === 1 && await tid('cc8-w-usage').count() === 1);
    await tid('cc8-my-preset').selectOption('hq'); await page.waitForTimeout(1500);
    ok('구성 전환: 본사 담당자', await tid('cc8-w-siteCompare').count() === 1 && await tid('cc8-w-insights').count() === 1);
    await tid('cc8-my-edit').click(); await tid('cc8-my-form').waitFor();
    await tid('cc8-my-f-preset').selectOption('hq');
    await tid('cc8-my-show-ra').uncheck(); await tid('cc8-my-f-period').selectOption('30d'); await tid('cc8-my-f-theme').selectOption('dark');
    await tid('cc8-my-fav-add').click(); await tid('cc8-my-save').click(); await page.waitForTimeout(2000);
    ok('저장: 숨긴 위젯 빠짐·즐겨찾기 표시', await tid('cc8-w-ra').count() === 0 && await tid('cc8-my-favs').count() === 1);
    ok('저장: 다크 테마 적용', await page.evaluate(() => localStorage.getItem('si:theme')) === 'dark');
    const pref = (await api('GET', '/api/cc8/my/prefs')).body.prefs;
    ok('계정에 저장(기기 간 동기화)', pref?.preset === 'hq' && pref.period === '30d' && pref.widgets.hq.hidden.includes('ra'));
    await shot('cc8e-my'); await overflow('cc8e-my');
    await tid('cc8-my-edit').click(); await tid('cc8-my-reset').click(); await page.locator('.modal .btn.primary').click(); await page.waitForTimeout(2000);
    ok('기본설정 복원', (await api('GET', '/api/cc8/my/prefs')).body.prefs === null && await tid('cc8-w-system').count() === 1);
    await page.evaluate(() => { localStorage.removeItem('si:theme'); dispatchEvent(new Event('si:theme')); });
  });

  await step('대형 모니터', async () => {
    await tid('cc8-monitor-link').click(); await tid('mon').waitFor({ timeout: 20000 }); await page.waitForTimeout(1500);
    ok('모니터: 시계·현재 화면 이름', /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(await tid('mon-clock').innerText()) && (await tid('mon-mode').innerText()).includes('경영진'));
    ok('모니터: 경영진 화면(지표·긴급·개선·법령)', await tid('mon-kpi').count() === 1 && await tid('mon-urgent').count() === 1 && await tid('mon-laws').count() === 1);
    ok('모니터: 마지막 갱신·범위 표시', /마지막 갱신 .*범위/.test(await tid('mon-foot').innerText()));
    ok('모니터: 공개 표시 모드 기본', await tid('mon-public').isChecked());
    const all = await page.evaluate(() => document.body.innerText);
    ok('공개 모드: 이메일·내부 사고 없음', !all.includes('ui85@example.com') && !all.includes('내부 사고(예시'));
    await tid('mon-pause').click(); await tid('mon-next').click(); await page.waitForTimeout(400);
    ok('수동 전환(다음)', await tid('mon-view-improve').count() === 1);
    await tid('mon-next').click(); await tid('mon-next').click(); await page.waitForTimeout(400);
    ok('사고사례 화면: 정식 등록 외부 사례', (await tid('mon-incidents').innerText()).includes('끼임 사례') && !(await tid('mon-incidents').innerText()).includes('내부 사고(예시'));
    await tid('mon-next').click(); await tid('mon-next').click(); await page.waitForTimeout(400);
    ok('우수사례 화면: 이메일 가림', (await tid('mon-best').innerText()).includes('이메일 가림'));
    await tid('mon-public').uncheck(); await page.waitForTimeout(1500);
    await tid('mon-prev').click(); await tid('mon-prev').click(); await page.waitForTimeout(400);
    ok('내부 모드: 내부 사고 포함', (await tid('mon-incidents').innerText()).includes('내부 사고(예시'));
    await tid('mon-public').check(); await page.waitForTimeout(1200);
    await page.locator('[data-testid="mon-ctrl"] details summary').click(); await tid('mon-sel-campaign').uncheck(); await tid('mon-big').check(); await tid('mon-fmt').selectOption('uhd');
    ok('대형 글꼴·4K 형식 적용', await page.evaluate(() => { const e = document.querySelector('[data-testid="mon"]'); return e.classList.contains('mon-big') && e.classList.contains('mon-uhd'); }));
    await tid('mon-pause').click(); await tid('mon-secs').fill('5'); await page.waitForTimeout(6500);
    ok('자동 전환(5초)', !(await tid('mon-foot').innerText()).includes('일시정지'));
    ok('전체화면 버튼', await tid('mon-full').count() === 1);
    for (const [w, h, n] of [[1920, 1080, 'fhd'], [2560, 1440, 'qhd'], [3840, 2160, 'uhd']]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      if (n === 'fhd') await shot('cc8e-monitor-fhd');
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(`모니터 ${n}: 가로 넘침 없음`, over <= 1, String(over));
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    await tid('mon-fmt').selectOption('auto'); await overflow('cc8e-monitor');
  });

  await step('역할별 화면(경영진·사업장)', async () => {
    const prev = page;
    page = await login('p8view5@example.com', 'p8pass1234');
    await go('/command'); await tid('cc8-my').waitFor({ timeout: 30000 }); await page.waitForTimeout(1200);
    ok('경영진: KPI·의사결정 위젯', await tid('cc8-w-kpi').count() === 1 && await tid('cc8-w-decisions').count() === 1 && await tid('cc8-w-system').count() === 0);
    await go('/command?tab=today&w=insight'); await tid('cc8-insight').waitFor({ timeout: 20000 });
    ok('조회 전용: 인사이트 선택 버튼 없음', await page.locator('[data-testid="cc8-ins-later"]').count() === 0);
    page = await login('p8site5@example.com', 'p8pass1234');
    await go('/command'); await tid('cc8-my').waitFor({ timeout: 30000 }); await page.waitForTimeout(1200);
    ok('사업장: 소속 사업장 위젯', await tid('cc8-w-mySite').count() === 1 && await tid('cc8-my-preset').count() === 0);
    ok('사업장: 다른 사업장 이름 없음', !(await tid('cc8-my').innerText()).includes('가상 레미콘'));
    await go('/command?tab=today&w=insight'); await tid('cc8-insight').waitFor({ timeout: 20000 });
    ok('사업장: 다른 사업장 중복 업무 추천 없음', await tid('cc8-ins-dup').count() === 0);
    await go('/command/monitor'); await tid('mon').waitFor({ timeout: 20000 }); await page.waitForTimeout(1500);
    ok('사업장: 모니터 열림·다른 사업장 우수사례 없음', !(await page.evaluate(() => document.body.innerText)).includes('ui85'));
    await overflow('cc8e-site');
    page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
