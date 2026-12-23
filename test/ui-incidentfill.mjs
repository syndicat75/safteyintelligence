// 사고사례 정보 보완 화면 점검: 관리자 미리보기(변경 없음) → 확인 후 실행 → 동향 반영 → 되돌리기.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-incidentfill.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const pw = createRequire(import.meta.url)('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3344;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, CRON_SECRET: 'x', GEMINI_API_KEY: '', OPENAI_API_KEY: '', PORT: String(PORT) };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const results = []; const ok = (n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"} ${n}${!c && x ? ` — ${x}` : ""}`);
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  const token = (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', password: 'admin1234', returnSecureToken: true }) })).json()).idToken;
  const api = async (m, u, b) => (await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: b ? JSON.stringify(b) : undefined })).json();
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const day = (n) => `${today.slice(0, 8)}${String(n).padStart(2, '0')}`; // 같은 달 안의 날짜(목록 보기는 한 달 단위)
  const AUTO = '자동 반영(검토 전 초안)';
  await api('POST', '/api/records', { type: 'incident', data: { title: '[시험] 벨트 말림', overview: '2021년 3월 공장에서 벨트컨베이어에 팔이 말림', accidentType: '미확인', draftState: AUTO } });
  await api('POST', '/api/records', { type: 'incident', data: { title: '[시험] 호퍼 사고', overview: '2011. 02. 07(월) 호퍼에 추락하여 스크류에 협착', accidentType: '미확인', draftState: AUTO } });
  const browser = await pw.chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE); await p.fill('#account-id', 'admin@example.com'); await p.fill('#account-password', 'admin1234');
  await p.getByRole('button', { name: '로그인', exact: true }).last().click();
  await p.waitForSelector('.dash-grid', { timeout: 30000 });
  await p.evaluate((to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); }, '/incidents/trends');
  await p.waitForTimeout(1200);
  ok('관리자 보완 영역 표시', await p.locator('[data-testid="fill-panel"]').count() === 1);
  let t = await p.locator('main').innerText();
  ok('보완 전 발생일 없는 사례는 집계 제외', /발생일·공개일이 없는 사례 2건/.test(t));
  await p.click('[data-testid="fill-preview"]'); await p.waitForSelector('[data-testid="fill-items"]');
  t = await p.locator('[data-testid="fill-panel"]').innerText();
  ok('미리보기 요약', /보완 대상 2건/.test(t) && /발생일 1/.test(t) && /발생 연·월 1/.test(t), t.slice(0, 300));
  ok('미리보기 근거 표시', /원문 날짜/.test(t) && /후보만 기록/.test(t));
  if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/fill-preview.png` });
  await p.click('[data-testid="fill-run"]'); await p.waitForTimeout(2500);
  t = await p.locator('main').innerText();
  ok('실행 후 발생 시점 없는 사례 없음(2011·2021년 사례는 최근 1년 범위 밖)', !/발생일·공개일이 없는 사례/.test(t), t.slice(0, 500));
  await p.click('[data-testid="fill-preview"]'); await p.waitForSelector('[data-testid="fill-undo"]');
  ok('다시 미리보기하면 대상 0건·되돌리기 가능', /보완 대상 0건/.test(await p.locator('[data-testid="fill-panel"]').innerText()));
  await p.click('[data-testid="fill-undo"]'); await p.waitForTimeout(2500);
  t = await p.locator('main').innerText();
  ok('되돌리기 후 원래대로', /발생일·공개일이 없는 사례 2건/.test(t), t.slice(0, 400));
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await ctx.storageState() });
  const mp = await m.newPage(); await mp.goto(BASE + '/incidents/trends'); await mp.waitForTimeout(2500);
  ok('모바일 가로 넘침 없음', await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ok('브라우저 오류 없음', !errs.length, errs[0]);
  await browser.close();
} catch (e) { ok('실행', false, e.message); }
finally { proc.kill(); }
console.log(results.join('\n'));
process.exit(results.some((l) => l.startsWith('FAIL')) ? 1 : 0);
