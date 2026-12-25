// 5.5-J 홍보물 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 만들기 화면(8종·방향·디자인 유형·제작 목적·강조색·업종) → 포스터(안전여백 선·구호·강조 수칙·회사 로고) → 웹툰(12컷·외형·표정/행동·그림 설명 복사·
// 썸네일·후속편) → 사내 게시물·전자책 → 교육 PPT에서 스토리보드(장면·자막) → 내려받기 → 조회 전용 → 해상도 7종 가로 넘침.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-creative55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { Resvg } = require('@resvg/resvg-js');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3355;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'cr55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ } return { status: r.status, body: j }; };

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
const toasts = async () => page.evaluate(() => (window.__toasts || []).filter((x) => Date.now() - x.at < 8000).map((x) => x.s)).catch(() => []);
const toast = async (re, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if ((await toasts()).some((x) => re.test(x))) return true; await page.waitForTimeout(150); }
  return false;
};
const tid = (id) => page.locator(`[data-testid="${id}"]`);
const sel = (label) => page.locator(`label:has(> .label:text-is("${label}")) select`).first();
const input = (label) => page.locator(`label:has(> .label:text-is("${label}")) input, label:has(> .label:text-is("${label}")) textarea`).first();
const svgHtml = async () => page.locator('.cr-edit > div').first().innerHTML();
const download = async (click) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), click()]); return { name: dl.suggestedFilename(), buf: readFileSync(await dl.path()) }; };
const png = (f) => [f.buf.readUInt32BE(16), f.buf.readUInt32BE(20)];
const btn = (name) => page.getByRole('button', { name, exact: true });
const save = async () => { await btn('저장').click(); return toast(/^저장했습니다/, 20000); };
const create = async () => { await page.getByRole('button', { name: '근거 자료로 만들기(AI 사용 안 함)' }).click(); await page.waitForURL(/\/creatives\/\d+/, { timeout: 30000 }); await page.locator('.cr-edit').waitFor({ timeout: 20000 }); await page.waitForTimeout(600); return Number(page.url().match(/\/creatives\/(\d+)/)[1]); };
const newPage = async (kind, title) => { await go('/creative/new'); await btn(kind).waitFor({ timeout: 15000 }); await btn(kind).click(); await input('제목 *').fill(title); await page.getByPlaceholder('제목·관리번호 검색').fill('[평가J]'); await page.waitForTimeout(300); const cb = page.locator('table.tbl tbody tr:has-text("끼임(가상)") input[type=checkbox]').first(); if (await cb.count()) await cb.check(); };

let browser; const ids = {};
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const inc = (await api('POST', '/api/records', { type: 'incident', force: true, data: { title: '[평가J] 컨베이어 청소 중 끼임(가상)', industries: ['레미콘'], accidentType: '끼임', overview: '운전 중인 컨베이어 테일 풀리 주변을 청소하던 중 장갑이 벨트에 말려 들어감', directCause: '운전 중 청소\n방호덮개 개방 상태', prevention: '청소·정비 전 운전 정지\n잠금장치 및 표지 부착\n방호덮개 닫힘 확인' } })).body.record;
  const ppt = (await api('POST', '/api/ppts', { title: '[평가J] 끼임 예방 교육', target: '근로자 정기교육', sourceIds: [inc.id], blocks: ['cover', 'agenda', 'incident', 'cause', 'rules', 'closing'], durationMin: 20 })).body.record;
  ok('시험 자료 준비(에뮬레이터·가상 자료)', !!(inc?.id && ppt?.id));
  await api('POST', '/api/users', { email: 'cr-viewer@example.com', name: '[평가J] 조회자', password: 'crview123', role: 'viewer' });
  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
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

  await step('만들기 화면: 8종·포스터 방향·유형·목적·강조색·업종', async () => {
    await go('/creative/new'); await btn('교육영상 스토리보드').waitFor({ timeout: 15000 });
    for (const k of ['포스터', '카드뉴스', '웹툰', 'TBM 자료', '홈페이지 게시글', '사내 게시물', '전자책', '교육영상 스토리보드']) ok(`종류 버튼: ${k}`, await btn(k).isVisible());
    await btn('포스터').click();
    ok('방향·디자인 유형·제작 목적·강조색·업종', (await tid('cr-orient').isVisible()) && (await tid('cr-style').isVisible()) && (await tid('cr-purpose').isVisible()) && (await sel('강조색').isVisible()) && (await page.locator('label.check:has-text("레미콘")').count()) > 0);
    ok('안전여백 안내', (await page.locator('text=/안전여백/').count()) > 0);
  });

  await step('포스터: 가로·경고형 만들기 → 안전여백 선·구호·강조 수칙·로고 → 내려받기', async () => {
    await newPage('포스터', '[평가J] 멈추고 잠그자');
    await tid('cr-orient').selectOption('가로'); await tid('cr-style').selectOption('경고형'); await tid('cr-purpose').selectOption('경고·주의'); await sel('강조색').selectOption('#C8102E');
    ids.poster = await create();
    ok('미리보기 가로(A3 4961×3508)', /width:100%/.test(await svgHtml()) && /viewBox="0 0 4961 3508"/.test(await svgHtml()), (await svgHtml()).slice(0, 200));
    await tid('cr-guides').check(); await page.waitForTimeout(200);
    ok('안전여백 선 표시', /stroke-dasharray/.test(await svgHtml()));
    await input('구호(슬로건, 40자)').fill('멈추고, 잠그고, 확인하고');
    await sel('꼭 지킬 수칙(강조, 1개)').selectOption({ index: 1 }); await page.waitForTimeout(200);
    const h = await svgHtml(); ok('구호·강조 수칙 미리보기', h.includes('멈추고, 잠그고, 확인하고') && h.includes('꼭 지킬 것'));
    await tid('cr-uselogo').check(); await page.waitForTimeout(200);
    ok('로고 미선택 안내', (await page.locator('text=/로고 없음/').count()) > 0);
    await tid('cr-uselogo').uncheck();
    ok('저장', await save());
    const f = await download(() => btn('PNG').click());
    ok('PNG 가로 A3 4961×3508', /\.png$/.test(f.name) && png(f).join() === '4961,3508', `${f.name} ${png(f)}`);
    const pd = await download(() => btn('PDF').click()); ok('PDF', pd.buf.slice(0, 4).toString() === '%PDF');
    await shot('cr-poster');
  });

  await step('웹툰: 시리즈·12컷·외형·표정/행동·그림 설명·썸네일·후속편', async () => {
    await newPage('웹툰', '[평가J] 멈추지 않은 3초');
    await input('시리즈 이름(선택)').fill('[평가J] 안전이'); await tid('cr-cutcount').selectOption('12');
    ids.web = await create();
    ok('시리즈 표시', (await page.locator('text=/제1화/').count()) > 0);
    await btn('4. 캐릭터 설정').click().catch(async () => page.locator('button:has-text("4.")').first().click());
    await page.getByPlaceholder(/외형/).first().fill('파란 작업복, 노란 안전모');
    await page.locator('button:has-text("5.")').first().click();
    ok('컷 수 12 / 12', (await page.locator('text=/컷 수 12 \\/ 12/').count()) > 0);
    await page.locator('button:has-text("6.")').first().click();
    await page.getByPlaceholder('표정(예: 놀람)').first().fill('서두름'); await page.getByPlaceholder(/행동\(예/).first().fill('삽을 넣음');
    ok('저장', await save());
    await page.locator('button:has-text("8.")').first().click();
    await btn('1컷 그림 설명 복사').click(); await page.waitForTimeout(300);
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    ok('컷 그림 설명(외형·행동 포함)', clip.includes('파란 작업복, 노란 안전모') && clip.includes('삽을 넣음'), clip.slice(0, 120));
    ok('외부 그림 생성 안 함 안내', (await page.locator('text=/그림을 만들지 않습니다/').count()) > 0);
    await tid('cr-thumb').click(); await page.waitForTimeout(300);
    ok('썸네일 미리보기 1280×720', /viewBox="0 0 1280 720"/.test(await svgHtml()));
    const t = await download(() => btn('썸네일(PNG)').click()); ok('썸네일 내려받기', /_썸네일\.png$/.test(t.name) && png(t).join() === '1280,720', `${t.name} ${png(t)}`);
    await shot('cr-webtoon');
    await page.locator('button:has-text("10.")').first().click();
    await tid('cr-sequel').click();
    await btn('확인').click();
    ok('후속편 생성', await toast(/후속편 초안을 만들었습니다/, 30000));
    await page.waitForTimeout(1500);
    ok('제2화·이전 편 링크', (await page.locator('text=/제2화/').count()) > 0 && (await page.locator(`a[href="/creatives/${ids.web}"]`).count()) > 0);
  });

  await step('사내 게시물·전자책: 만들기·미리보기·PDF', async () => {
    await newPage('사내 게시물', '[평가J] 12월 안전 알림'); ids.notice = await create();
    await input('게시 기간').fill('12.1 ~ 12.31'); await input('문의(부서명)').fill('안전보건팀');
    ok('게시 기간 미리보기', (await svgHtml()).includes('게시 기간: 12.1 ~ 12.31')); ok('저장', await save());
    let f = await download(() => btn('PDF').click()); ok('게시물 PDF', f.buf.slice(0, 4).toString() === '%PDF');
    await shot('cr-notice');
    await newPage('전자책', '[평가J] 끼임 예방 전자책'); ids.ebook = await create();
    ok('표지·차례 쪽 버튼', (await page.locator('.cr-edit > div').first().locator('button').count()) >= 4);
    await page.locator('.cr-edit > div').first().locator('button:text-is("2")').click(); await page.waitForTimeout(200);
    ok('2쪽 차례', (await svgHtml()).includes('>차례<'));
    await btn('+ 장 추가').click();
    ok('장 추가 후 저장', await save());
    f = await download(() => btn('PDF').click()); ok('전자책 PDF', f.buf.slice(0, 4).toString() === '%PDF');
    await shot('cr-ebook');
  });

  await step('교육 PPT → 스토리보드: 장면·시간·자막 SRT·대본 TXT', async () => {
    await go('/creative/new'); await btn('교육영상 스토리보드').click();
    await input('제목 *').fill('[평가J] 끼임 예방 영상');
    await tid('cr-ppt').selectOption(String(ppt.id));
    ids.sb = await create();
    ok('장면 수·총 시간 표시', (await page.locator('text=/장면 \\d+개 · 총/').count()) > 0);
    ok('원본 PPT 링크', (await page.locator(`a[href="/ppts/${ppt.id}"]`).count()) > 0);
    const s = await download(() => btn('자막 초안(SRT)').click()); ok('SRT', /_자막초안\.srt$/.test(s.name) && /^\ufeff?1\r\n00:00:00,000 --> /.test(s.buf.toString('utf8')), s.name);
    const t = await download(() => btn('텍스트').click()); ok('대본 TXT', t.buf.toString('utf8').includes('■ 장면 1'));
    const p = await download(() => btn('PDF').click()); ok('스토리보드 PDF', p.buf.slice(0, 4).toString() === '%PDF');
    await shot('cr-storyboard');
  });

  await step('해상도 7종: 만들기·편집 화면 가로 넘침 없음', async () => {
    const bad = [];
    for (const path of ['/creative/new', `/creatives/${ids.poster}`, `/creatives/${ids.web}`, `/creatives/${ids.sb}`, `/creatives/${ids.ebook}`]) {
      await go(path); await page.waitForTimeout(1000);
      for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 1) bad.push(`${path} ${w}px +${over}`);
        if (w === 390) await shot(`cr-390-${path.replace(/\W+/g, '_')}`);
      }
      await page.setViewportSize({ width: 1366, height: 860 });
    }
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });

  await step('조회 전용 계정: 만들기 불가 안내', async () => {
    const p = await login('cr-viewer@example.com', 'crview123'); const prev = page; page = p;
    await go('/creative/new'); await page.waitForTimeout(800);
    ok('편집 권한 안내', (await page.locator('text=/편집 권한/').count()) > 0 && !(await btn('포스터').count()));
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
