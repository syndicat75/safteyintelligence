// 4단계 회원 화면 브라우저 점검(로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지)
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-member.mjs <캡처 폴더>
import { spawn } from 'node:child_process';
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '.';
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3311, FEED = 3312;
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const items = [
  ['[예시] 레미콘 믹서트럭 정비 중 끼임 재해 예방 안내', '레미콘 믹서트럭 끼임'], ['[예시] 산업안전보건기준에 관한 규칙 일부개정 공포', '개정 공포'],
  ['[예시] 석산 발파 작업 안전점검 결과 발표', '석산 발파'], ['[예시] 아스콘 플랜트 화재 예방 교육자료 안내', '아스콘 화재 교육'], ['[예시] 2027년 산업재해 예방 감독계획 발표', '감독계획'],
];
const rss = `<?xml version="1.0" encoding="utf-8"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>t</title>${items.map(([t, d], i) => `<item><title><![CDATA[${t}]]></title><link>https://www.moel.go.kr/news/demo-${i}</link><description><![CDATA[${d}]]></description><dc:date>${today} 0${i + 1}:00:00</dc:date></item>`).join('')}</channel></rss>`;
const feed = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8' }); r.end(rss); }).listen(FEED);
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, CRON_SECRET: 'x', GEMINI_API_KEY: '', OPENAI_API_KEY: '', ALLOW_PRIVATE_FETCH_HOSTS: `127.0.0.1:${FEED}`, PORT: String(PORT) };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
const call = async (m, u, b, t) => (await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: b ? JSON.stringify(b) : undefined })).json();
const res = []; const ok = (name, cond, extra = '') => { res.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); };
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  const at = await signIn('admin@example.com', 'admin1234');
  const src = await call('POST', '/api/records', { type: 'source', data: { name: '[예시] 시험 피드', method: 'RSS/Atom 자동', feedUrl: `http://127.0.0.1:${FEED}/f.xml`, active: true, backfill: '1년', collectConfig: '{"org":"고용노동부","category":"보도자료"}' } }, at);
  const col = await call('POST', `/api/sources/${src.record.id}/collect`, {}, at);
  ok('시험 자료 수집(에뮬레이터)', col.ok && col.added === items.length, JSON.stringify(col).slice(0, 120));
  const browser = await chromium.launch();
  const shot = async (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
  // 1) 가입 화면 UX
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE); await page.getByRole('button', { name: '회원가입' }).click();
  await page.fill('#account-id', 'demo_member'); await page.waitForTimeout(900);
  ok('아이디 중복 확인 표시', await page.getByText('사용할 수 있는 아이디입니다.').isVisible());
  await page.fill('#account-password', 'abc'); ok('비밀번호 규칙 안내', await page.getByText(/8자|영문|숫자/).first().isVisible());
  await page.fill('#account-password', 'Safe2026x'); await page.fill('#account-confirm', 'Safe2026x');
  await page.getByText('비밀번호 보기').click(); ok('비밀번호 보기 전환', (await page.getAttribute('#account-password', 'type')) === 'text');
  await shot(page, '01-signup');
  await page.getByRole('button', { name: '가입하고 바로 시작하기' }).click();
  ok('약관 확인 없이 가입 불가', await page.getByText('이용 안내와 개인정보 처리 안내를 확인해 주세요.').isVisible());
  await page.getByText('위 이용 안내와 개인정보 처리 안내를 확인했습니다.').click();
  await page.getByRole('button', { name: '가입하고 바로 시작하기' }).click();
  await page.waitForSelector('.m-app', { timeout: 15000 });
  ok('가입 즉시 회원 화면(자동 로그인)', true);
  await page.waitForTimeout(800); await shot(page, '02-member-home');
  // 5.5-O 업종만 눌러 바로 저장
  const quick = page.locator('[data-testid="m-quick-industry"]');
  ok('가입 직후 업종 간단 선택', await quick.isVisible());
  await quick.getByRole('button', { name: '아스콘', exact: true }).click(); await quick.getByRole('button', { name: '저장' }).click(); await page.waitForTimeout(1200);
  ok('업종 저장 후 선택 상자 사라짐', !(await quick.count()));
  // 2) 관심사 설정
  await page.goto(`${BASE}/#/mypage?tab=interest`); await page.waitForTimeout(700);
  await page.getByRole('button', { name: '레미콘', exact: true }).click(); await page.getByRole('button', { name: '석산', exact: true }).click();
  await page.getByPlaceholder('예: 믹서트럭, 컨베이어, 끼임').fill('끼임'); await page.getByRole('button', { name: '추가' }).first().click();
  await page.getByRole('button', { name: '저장' }).click(); await page.waitForTimeout(700);
  await shot(page, '03-mypage-interest');
  await page.goto(`${BASE}/#/feed?tab=맞춤정보`); await page.waitForTimeout(1200);
  ok('맞춤 추천 이유 표시', await page.getByText(/추천 이유/).first().isVisible());
  await shot(page, '04-feed-personal');
  for (const v of ['카드', '표']) { await page.getByRole('button', { name: v, exact: true }).click(); await page.waitForTimeout(300); }
  await shot(page, '05-feed-table');
  await page.getByRole('button', { name: '뉴스', exact: true }).click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: '☆ 스크랩' }).first().click(); await page.waitForTimeout(600);
  // 3) 상세 → 메모
  await page.locator('.m-card h3 a').first().click(); await page.waitForTimeout(900);
  ok('상세 화면 원문 링크', await page.getByText(/원문 보기/).first().isVisible());
  await page.fill('#m-memo', '현장 정비 시 기동장치 잠금 확인'); await page.getByRole('button', { name: '메모 저장' }).click(); await page.waitForTimeout(600);
  await shot(page, '06-item-detail');
  // 5.5-O 읽음 표시·새 자료만·검색 조건
  await page.goto(`${BASE}/#/feed?tab=전체`); await page.waitForTimeout(1200);
  ok('읽은 자료에 읽음 표시', (await page.locator('[data-testid="m-read"]').count()) >= 1);
  const total = await page.locator('.m-card').count();
  await page.getByText('읽은 자료 숨기기').click(); await page.waitForTimeout(900);
  ok('읽은 자료 숨기기', (await page.locator('.m-card').count()) === total - 1, `${total} → ${await page.locator('.m-card').count()}`);
  await page.getByText('읽은 자료 숨기기').click(); await page.getByTestId('m-new-only').check(); await page.waitForTimeout(900);
  ok('새 자료만', (await page.locator('.m-card').count()) >= 1);
  await page.getByTestId('m-new-only').uncheck(); await page.goto(`${BASE}/#/feed?tab=맞춤정보`); await page.waitForTimeout(900);
  await page.getByRole('searchbox', { name: '검색어' }).fill('없는검색어zz'); await page.waitForTimeout(1200);
  ok('맞춤정보에서도 검색어 적용', !(await page.locator('.m-card').count()));
  await page.goto(`${BASE}/#/mypage?tab=account`); await page.waitForTimeout(900);
  ok('개인정보 안내', await page.getByTestId('m-privacy').isVisible());
  await shot(page, '06b-account');
  await page.goto(`${BASE}/#/mylib?tab=scrap`); await page.waitForTimeout(900);
  ok('스크랩 목록', (await page.locator('.m-scrap').count()) >= 1);
  await shot(page, '07-mylib-scrap');
  await page.goto(`${BASE}/#/mylib?tab=calendar`); await page.waitForTimeout(700);
  await page.getByRole('button', { name: '+ 일정' }).click(); await page.fill('#ev-t', '정기 안전점검'); await page.selectOption('#ev-r', 'monthly'); await page.getByRole('button', { name: '저장', exact: true }).click(); await page.waitForTimeout(800);
  ok('달력 일정 표시', await page.locator('.m-ev').first().isVisible());
  await shot(page, '08-calendar');
  await page.goto(`${BASE}/#/notifications`); await page.waitForTimeout(1200); await shot(page, '09-notifications');
  ok('알림 생성(관심사 기준)', (await page.locator('.m-li').count()) >= 1);
  await page.goto(`${BASE}/#/briefing`); await page.waitForTimeout(900); await shot(page, '10-briefing');
  await page.goto(`${BASE}/#/assistant`); await page.fill('input[aria-label="질문"]', '믹서트럭 끼임 예방'); await page.getByRole('button', { name: '찾기' }).click(); await page.waitForTimeout(900);
  ok('AI 비서 검색(AI 미사용)·AI 꺼짐 안내', await page.getByText(/관리자가 아직 켜지 않았습니다/).isVisible());
  await shot(page, '11-assistant');
  await page.goto(`${BASE}/#/mypage?tab=recovery`); await page.waitForTimeout(700);
  await page.getByRole('button', { name: '복구코드 발급' }).click(); await page.waitForTimeout(800);
  ok('복구코드 1회 표시', (await page.locator('.m-codes li').count()) === 8);
  await shot(page, '12-recovery');
  // 비밀번호 변경 → 로그아웃 → 새 비밀번호로 재로그인(시나리오 2·15)
  await page.goto(`${BASE}/#/mypage?tab=password`); await page.waitForTimeout(700);
  await page.fill('#pw-c', 'Safe2026x'); await page.fill('#pw-n', 'Safe2027y'); await page.fill('#pw-k', 'Safe2027y');
  await page.getByRole('button', { name: '비밀번호 변경' }).last().click();
  await page.getByText('비밀번호를 바꿨습니다.').first().waitFor({ timeout: 10000 }).catch(() => {});
  ok('비밀번호 변경 완료 안내', await page.getByText(/비밀번호를 바꿨습니다/).first().isVisible());
  await page.locator('.m-logout').click(); await page.waitForSelector('#account-id', { timeout: 15000 });
  await page.fill('#account-id', 'demo_member'); await page.fill('#account-password', 'Safe2026x');
  const before = errors.length;
  await page.locator('form.auth-card button.btn.primary').last().click(); await page.waitForTimeout(1500);
  errors.splice(before); // 의도한 잘못된 비밀번호 시도의 400 응답은 오류에서 제외
  ok('이전 비밀번호 로그인 거부', !(await page.locator('.m-app').count()));
  await page.fill('#account-password', 'Safe2027y'); await page.locator('form.auth-card button.btn.primary').last().click();
  await page.waitForSelector('.m-app', { timeout: 15000 });
  await page.goto(`${BASE}/#/mylib?tab=scrap`); await page.waitForTimeout(900);
  ok('새 비밀번호 재로그인 후 스크랩 유지', (await page.locator('.m-scrap').count()) >= 1);
  // 회사 API 차단 확인(브라우저 토큰)
  // 4) 모바일
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState() });
  const mp = await mctx.newPage(); await mp.goto(`${BASE}/#/home`); await mp.waitForSelector('.m-bottom', { timeout: 15000 }).catch(() => {}); await mp.waitForTimeout(1000);
  ok('모바일 하단 메뉴', await mp.locator('.m-bottom').isVisible());
  const sw = await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); ok('모바일 가로 스크롤 없음', sw);
  await mp.screenshot({ path: `${OUT}/13-mobile-home.png` });
  for (const w of [360, 768, 1024, 1366, 1920]) { await page.setViewportSize({ width: w, height: 800 }); await page.goto(`${BASE}/#/feed`); await page.waitForTimeout(500); const okw = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); const wide = okw ? '' : await page.evaluate(() => [...document.querySelectorAll('.m-app *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 6).map((e) => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().right)}`).join(' ')); ok(`${w}px 가로 스크롤 없음`, okw, wide); }
  // 5) 관리자 화면
  const actx = await browser.newContext({ viewport: { width: 1366, height: 860 } }); const ap = await actx.newPage();
  ap.on('pageerror', (e) => errors.push(`admin: ${e.message}`));
  await ap.goto(BASE); await ap.fill('#account-id', 'admin@example.com'); await ap.fill('#account-password', 'admin1234'); await ap.getByRole('button', { name: '로그인', exact: true }).last().click();
  await ap.waitForSelector('.sidebar, .app', { timeout: 20000 }); await ap.goto(`${BASE}/members-admin`); await ap.waitForTimeout(1500);
  ok('회원 관리센터 목록', await ap.getByText('demo_member').first().isVisible());
  await ap.screenshot({ path: `${OUT}/14-admin-members.png` });
  await ap.getByText('demo_member').first().click(); await ap.waitForTimeout(900); await ap.screenshot({ path: `${OUT}/15-admin-member-detail.png` });
  ok('회원 상세에 메모 내용 미노출', !(await ap.content()).includes('기동장치 잠금'));
  await ap.goto(`${BASE}/pubadmin`); await ap.waitForTimeout(1200); await ap.screenshot({ path: `${OUT}/16-admin-pubadmin.png` });
  await ap.goto(`${BASE}/member-preview`); await ap.waitForTimeout(1500); await ap.screenshot({ path: `${OUT}/17-admin-member-preview.png` });
  ok('관리자 회원 화면 미리보기', await ap.getByText(/관리자 미리보기/).isVisible());
  ok('브라우저 오류 없음', !errors.length, errors.slice(0, 5).join(' | '));
  await browser.close();
} catch (e) { res.push(`ERROR ${e.stack}`); } finally { proc.kill(); feed.close(); }
console.log(res.join('\n'));
