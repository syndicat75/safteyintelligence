// 5.5-G 업무 후속관리 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 업무 후속관리 화면(상태 11종·자동 분류·장기 미처리 경고·우선순위·이월 미리보기→실행→되돌리기·효과 확인·템플릿),
// 업무 상세 '후속관리' 카드(상태·분류·관련 문서 후보 연결·효과 확인일 지정), 업무 등록 중복 안내, 사고사례 후속 업무 일괄 등록의 중복 건너뛰기,
// 권한별 노출(조회 전용·사업장 담당자는 이월·템플릿 버튼 없음).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-followup55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3351;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'fu55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ } return { status: r.status, body: j }; };
const recs = async () => (await api('GET', '/api/bootstrap')).body.records || [];
const kAdd = (n) => new Date(Date.now() + 9 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
const kToday = () => kAdd(0);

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
const main = () => page.locator('main.content');
const toast = async (re, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const seen = await page.evaluate(() => (window.__toasts || []).filter((x) => Date.now() - x.at < 8000).map((x) => x.s)).catch(() => []);
    if (seen.some((x) => re.test(x))) return true;
    await page.waitForTimeout(150);
  }
  return false;
};
const confirmOk = async (label) => { await page.locator('.modal').last().locator('.modal-f').getByRole('button', { name: label, exact: true }).click(); };
const tid = (id) => page.locator(`[data-testid="${id}"]`);

let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  // 시험 자료(가상)
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[후속G] 레미콘 공장(가상)', industry: '레미콘' } })).body.record;
  const mk = async (data) => (await api('POST', '/api/records', { type: 'task', force: true, data })).body.record;
  const over = await mk({ title: '[후속G] 기한 지난 점검', status: '진행 중', dueAt: kAdd(-3), priority: '긴급', assignee: null, site: site.id });
  const soon = await mk({ title: '[후속G] 기한 임박 교육', status: '진행 중', dueAt: kAdd(2), site: site.id });
  const old1 = await mk({ title: '[후속G] 지난달 미완료 정비', status: '보완 필요', dueAt: kAdd(-40), site: site.id });
  const done = await mk({ title: '[후속G] 크러셔 협착 방지 덮개 설치', status: '완료', doneAt: kAdd(-2) });
  const rdoc = (await api('POST', '/api/records', { type: 'regdoc', force: true, data: { title: '[후속G] 크러셔 협착 방지 덮개 설치 기준서' } })).body.record;
  const inc = (await api('POST', '/api/records', { type: 'incident', force: true, data: { title: '[후속G] 컨베이어 끼임 사고(가상)', industries: ['레미콘'], accidentType: '끼임', occurredAt: kToday() } })).body.record;
  const preRa = await mk({ title: `[위험성평가 검토] ${inc.data.title}`, status: '미착수' }); // 같은 업무가 이미 처리 중(연결 안 됨)
  const formDup = await mk({ title: '[후속G] 양식 중복 확인 업무', status: '미착수' });
  const first = `${kToday().slice(0, 7)}-01`; const carryN = 1 + (kAdd(-3) < first ? 1 : 0); // 월초 1~3일 실행이면 '기한 지난 점검'도 지난달 기한
  ok('시험 자료 준비(에뮬레이터·가상 자료)', !!(over?.id && soon?.id && old1?.id && done?.id && rdoc?.id && inc?.id && preRa?.id && formDup?.id));
  await api('POST', '/api/users', { email: 'fu-viewer@example.com', name: '[후속G] 조회자', password: 'fuview123', role: 'viewer' });
  await api('POST', '/api/users', { email: 'fu-site@example.com', name: '[후속G] 현장', password: 'fusite123', role: 'site', siteIds: [site.id] });

  browser = await chromium.launch();
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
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

  await step('후속관리 화면: 상태 11종·자동 분류·경고·우선순위', async () => {
    await go('/tasks/followup');
    ok('메뉴·화면 열림', await main().getByRole('heading', { name: '업무 후속관리' }).isVisible());
    ok('상태 11종 버튼', (await page.locator('[data-testid^="fu-state-"]').count()) === 11);
    const overBtn = await tid('fu-state-기한 초과').innerText();
    ok('기한 초과 수(2: 기한 지난 점검·지난달 미완료)', /기한 초과\s*2/.test(overBtn), overBtn);
    ok('분류 9종 버튼', (await page.locator('[data-testid^="fu-cls-"]').count()) === 9);
    ok('기한 임박 안내', await tid('fu-soon-notice').isVisible());
    await tid('fu-cls-dueSoon').click(); await page.waitForTimeout(500);
    ok('기한 임박 분류 목록', (await main().innerText()).includes('[후속G] 기한 임박 교육'));
    ok('주소에 분류 기록(새로고침 유지)', page.url().includes('cls=dueSoon'));
    await tid('fu-state-보완 필요').click(); await page.waitForTimeout(500);
    ok('상태별 목록(보완 필요 → 기한 초과로 표시되는 업무는 기한 초과에)', (await page.locator('[data-testid="fu-row"]').count()) === 0);
    await tid('fu-state-기한 초과').click(); await page.waitForTimeout(500);
    ok('상태별 목록(기한 초과 2건)', (await page.locator('[data-testid="fu-row"]').count()) === 2);
    const pri = await tid('fu-priority').innerText();
    ok('우선순위 추천: 첫 줄이 기한 지난 긴급 업무와 근거', pri.indexOf('[후속G] 기한 지난 점검') > -1 && pri.indexOf('[후속G] 기한 지난 점검') < pri.indexOf('[후속G] 기한 임박 교육') && /중요도 긴급/.test(pri), pri.slice(0, 200));
    await shot('followup-board');
  });

  await step('월간 이월: 미리보기 → 실행 → 되돌리기(상태 유지)', async () => {
    await go('/tasks/followup');
    await tid('fu-carry-preview').click(); await page.waitForTimeout(800);
    const rows = page.locator('[data-testid="fu-carry-row"]');
    ok(`이월 후보 ${carryN}건(지난달 미완료)`, (await rows.count()) === carryN && (await tid('fu-carry').innerText()).includes('[후속G] 지난달 미완료 정비'));
    await tid('fu-carry-monthend').check();
    await tid('fu-carry-run').click(); await confirmOk('이월');
    ok('이월 완료 안내', await toast(new RegExp(`${carryN}건을 이월했습니다`)));
    let r = (await recs()).find((x) => x.id === old1.id);
    ok('서버: 이번 달 말일로 기한 변경·상태 유지·이월 기록', r.data.dueAt > kToday().slice(0, 7) && r.data.status === '보완 필요' && r.data.carriedTo === kToday().slice(0, 7), JSON.stringify({ d: r.data.dueAt, s: r.data.status, c: r.data.carriedTo }));
    ok('이월 후 후보 없음', await main().getByText(/이월할 미완료 업무가 없습니다/).isVisible());
    await tid('fu-carry-undo').click(); await confirmOk('되돌리기');
    ok('되돌리기 안내', await toast(new RegExp(`${carryN}건을 되돌렸습니다`)));
    r = (await recs()).find((x) => x.id === old1.id);
    ok('서버: 원래 기한 복구·이월 표시 제거', r.data.dueAt === kAdd(-40) && !r.data.carriedTo, JSON.stringify({ d: r.data.dueAt, c: r.data.carriedTo }));
  });

  await step('효과 확인·반복업무 템플릿', async () => {
    await go('/tasks/followup');
    ok('확인일 미지정 완료 업무 표시', (await tid('fu-effect').innerText()).includes('[후속G] 크러셔 협착 방지 덮개 설치'));
    await tid('fu-effect-set').first().click();
    ok('효과 확인일 지정 안내', await toast(/효과 확인일을 지정했습니다/));
    const r = (await recs()).find((x) => x.id === done.id);
    ok('서버: 후속 확인일 = 완료일+30일, 상태는 완료 그대로', !!r.data.followupAt && r.data.status === '완료');
    ok('템플릿 8종', (await page.locator('[data-testid^="fu-tpl-"]').filter({ has: page.locator('td') }).count()) === 8);
    await tid('fu-tpl-monthlyLaw').locator('[data-testid="fu-tpl-task"]').click();
    ok('템플릿 업무 등록 안내', await toast(/월간 법령 변경 검토' 업무를 등록했습니다/));
    await tid('fu-tpl-monthlyLaw').locator('[data-testid="fu-tpl-task"]').click();
    await page.waitForTimeout(800);
    ok('같은 업무 처리 중이면 확인 창', (await page.locator('.modal').last().innerText()).includes('같은 업무가 이미 처리 중입니다'));
    await page.locator('.modal').last().locator('.modal-f').getByRole('button', { name: '취소' }).click();
    ok('취소하면 등록 안 함', (await recs()).filter((x) => x.type === 'task' && x.data.title === '월간 법령 변경 검토').length === 1);
    await tid('fu-tpl-dueAlert').locator('[data-testid="fu-tpl-rule"]').click();
    ok('자동화 규칙 생성 안내(꺼진 상태)', await toast(/꺼진 상태로 만들었습니다/));
    const rules = (await api('GET', '/api/admin/automations')).body.rules;
    ok('서버: 규칙은 꺼진 상태', rules.length === 1 && rules[0].enabled === false);
  });

  await step('업무 상세 후속관리 카드: 상태·분류·관련 문서 연결', async () => {
    await go(`/tasks/${over.id}`);
    const card = tid('task-follow');
    await card.waitFor({ timeout: 10000 });
    ok('상태 배지(기한 초과)', (await card.locator('[data-follow-state]').first().getAttribute('data-follow-state')) === '기한 초과');
    ok('분류(기한 초과) 표시', await tid('task-follow-class-overdue').isVisible());
    ok('우선순위 근거 표시', /중요도 긴급/.test(await tid('task-follow-priority').innerText()));
    await go(`/tasks/${done.id}`);
    await tid('task-follow-related').waitFor({ timeout: 10000 }); await page.waitForTimeout(600);
    ok('관련 문서 후보(제목 비슷한 기준서)', (await tid('task-follow-related').innerText()).includes('[후속G] 크러셔 협착 방지 덮개 설치 기준서'));
    await tid('task-follow-link').first().click();
    ok('연결 안내', await toast(/연결했습니다/));
    const links = (await api('GET', '/api/bootstrap')).body.links;
    ok('서버: 업무-기준서 연결', links.some(([a, b]) => (a === done.id && b === rdoc.id) || (a === rdoc.id && b === done.id)));
    let shown = '';
    for (let i = 0; i < 20 && !(shown.includes('이미 연결 1건') && shown.includes('연결된 자료')); i++) { await page.waitForTimeout(250); shown = await tid('task-follow').innerText(); }
    ok('연결 후 후속정보 다시 표시(이미 연결 1건·완료 후 정보 사유 \'연결된 자료\')', shown.includes('이미 연결 1건') && shown.includes('연결된 자료'), shown.slice(0, 300));
    ok('효과 확인 표시', (await tid('task-follow-effect').innerText()).includes('후속 확인일'));
    await shot('task-follow-card');
  });

  await step('중복 등록 안내(업무 등록 화면)·사고사례 후속 업무 중복 건너뛰기', async () => {
    await go('/tasks');
    await main().getByRole('button', { name: '+ 신규 등록' }).click();
    await page.locator('.modal').last().locator('.form-grid > div').filter({ has: page.locator('label.label', { hasText: /^업무명\*?$/ }) }).locator('input').first().fill('[후속G]  양식 중복-확인 업무');
    await page.locator('.modal').last().getByRole('button', { name: '저장', exact: true }).click();
    await page.waitForTimeout(1000);
    const txt = await page.locator('.modal').last().innerText();
    ok('같은 업무 처리 중 안내(공백·기호 달라도)', txt.includes('[후속G] 양식 중복 확인 업무') && txt.includes('같은 업무'), txt.slice(0, 300));
    ok('그래도 등록 선택 버튼', await page.locator('.modal').last().getByRole('button', { name: '중복이 아님 — 그대로 등록' }).isVisible());
    ok('저장 안 됨(사용자 선택 전)', (await recs()).filter((x) => x.type === 'task' && /양식\s*중복/.test(x.data.title)).length === 1);
    await page.locator('.modal').last().locator('.modal-f').getByRole('button', { name: '취소', exact: true }).click();
    await page.waitForTimeout(400);
    // 입력한 내용이 있으면 '저장하지 않은 내용' 확인 창이 뜬다 → 닫기
    if ((await page.locator('.modal').last().innerText()).includes('저장하지 않은 내용')) await confirmOk('닫기');
    await page.waitForTimeout(400);
    ok('등록 창 닫힘', !(await page.locator('.modal').count()));
    await go(`/incidents/${inc.id}`);
    await tid('incident-flow').waitFor({ timeout: 10000 });
    for (const k of ['task', 'ra']) await tid(`flow-${k}`).locator('input[type="checkbox"]').check();
    await tid('flow-make').click(); await confirmOk('등록');
    ok('1건 등록·1건 건너뜀 안내', await toast(/업무 1건을 등록했습니다\. 같은 업무가 처리 중인 1건은 건너뛰었습니다/));
    const all = await recs();
    ok('서버: 개선조치 업무 등록', all.some((x) => x.type === 'task' && x.data.title === `[개선조치] ${inc.data.title}`));
    ok('서버: 같은 위험성평가 검토 업무는 1건 그대로', all.filter((x) => x.type === 'task' && x.data.title === `[위험성평가 검토] ${inc.data.title}`).length === 1);
  });

  // 지시서 해상도 7종: 새 화면이 가로로 잘리지 않는지(표는 표 영역 안에서만 가로 이동)
  await step('해상도 7종: 후속관리 화면·업무 상세 카드 가로 잘림 없음', async () => {
    const sizes = [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]];
    const bad = [];
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      for (const to of ['/tasks/followup', `/tasks/${done.id}`]) {
        await go(to); await page.waitForTimeout(500);
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
        if (m.sw > m.iw + 1) bad.push(`${w}x${h} ${to} ${m.sw}>${m.iw}`);
      }
      if (w === 360) await shot('followup-360');
    }
    ok('7종 해상도 가로 잘림 없음(화면 2개)', !bad.length, bad.join(' | '));
    await page.setViewportSize({ width: 1366, height: 860 });
  });

  await step('권한: 조회 전용·사업장 담당자', async () => {
    for (const [email, pw, label] of [['fu-viewer@example.com', 'fuview123', '조회 전용'], ['fu-site@example.com', 'fusite123', '사업장']]) {
      const p = await login(email, pw); const prev = page; page = p;
      await go('/tasks/followup');
      ok(`${label}: 화면 열림`, await main().getByRole('heading', { name: '업무 후속관리' }).isVisible());
      ok(`${label}: 이월·템플릿 없음`, !(await tid('fu-carry').count()) && !(await tid('fu-templates').count()));
      if (label === '사업장') ok('사업장: 자기 사업장 업무만 집계(본사 완료 업무 0건)', /완료\s*0/.test(await tid('fu-state-완료').innerText()), await tid('fu-state-완료').innerText());
      await go(`/tasks/${soon.id}`); await tid('task-follow').waitFor({ timeout: 10000 });
      ok(`${label}: 업무 상세 후속관리 카드(연결 버튼 없음)`, !(await tid('task-follow-link').count()));
      await p.context().close(); page = prev;
    }
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
