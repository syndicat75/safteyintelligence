// 5-T 캘린더 법규 이행 기한 표시 점검: 진행 중 항목은 법정기한(없으면 목표일)으로 표시, 이행 확인 완료 항목은 표시 안 함.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-calendar5.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const pw = createRequire(import.meta.url)('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3343;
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
  const site = (await api('POST', '/api/records', { type: 'site', data: { name: '[시험] 사업장', industry: '레미콘' } })).record;
  await api('POST', '/api/records', { type: 'obligation', data: { title: '[시험] 법정기한 항목', lawName: '산업안전보건법', site: site.id, status: '이행 예정', legalDue: day(27), dueAt: day(20) } });
  await api('POST', '/api/records', { type: 'obligation', data: { title: '[시험] 목표일 항목', lawName: '산업안전보건법', site: site.id, status: '진행 중', dueAt: day(26) } });
  await api('POST', '/api/records', { type: 'obligation', data: { title: '[시험] 해당 없음 항목', lawName: '산업안전보건법', site: site.id, status: '해당 없음', dueAt: day(26) } });
  const browser = await pw.chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE); await p.fill('#account-id', 'admin@example.com'); await p.fill('#account-password', 'admin1234');
  await p.getByRole('button', { name: '로그인', exact: true }).last().click();
  await p.waitForSelector('.dash-grid', { timeout: 30000 });
  await p.evaluate((to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); }, `/calendar?view=list&date=${day(1)}`);
  await p.waitForTimeout(1500);
  const text = await p.locator('main').innerText();
  ok('법정기한 있는 항목은 [법정기한] 표시', text.includes('[법정기한] [시험] 법정기한 항목'), text.slice(0, 300));
  ok('법정기한이 있으면 목표일로 중복 표시하지 않음', (text.match(/\[시험\] 법정기한 항목/g) || []).length === 1);
  ok('법정기한 없는 항목은 목표일로 표시', text.includes('[시험] 목표일 항목'));
  ok('해당 없음(종결) 항목은 표시 안 함', !text.includes('[시험] 해당 없음 항목'));
  ok('종류 이름 표시', text.includes('법규 이행 기한'));
  ok('브라우저 오류 없음', !errs.length, errs[0]);
  await browser.close();
} catch (e) { ok('실행', false, e.message); }
finally { proc.kill(); }
console.log(results.join('\n'));
process.exit(results.some((l) => l.startsWith('FAIL')) ? 1 : 0);
