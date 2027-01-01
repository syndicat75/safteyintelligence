// 5.5-B 메뉴·버튼 전수 점검. 모든 등록 경로 + 자료 종류별 상세 화면 1건씩에서:
//  1) 반응 없는 버튼: 화면에 보이고 사용 가능한데 클릭 처리기(React onClick 등)·제출 대상 폼이 없는 버튼
//  2) 깨진 내부 링크: 화면 안 링크가 '페이지를 찾을 수 없음'·'자료를 찾을 수 없음'으로 가는 경우
//  3) 안전한 버튼 클릭 후 화면 오류(pageerror)·API 5xx·무한 로딩
// 로그아웃·삭제·전송 등 되돌리기 어려운 버튼과 외부 수집·인쇄는 누르지 않는다(확인창은 자동 '취소').
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-buttons55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ENTITIES } from '../shared/schema.js';
const require = createRequire(import.meta.url);
const pw = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3346;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, CRON_SECRET: 'x', GEMINI_API_KEY: '', OPENAI_API_KEY: '', PORT: String(PORT) };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

const app = readFileSync(ROOT + 'client/src/App.jsx', 'utf8');
const block = app.slice(app.indexOf('const LIST_ROUTES'), app.indexOf('};', app.indexOf('const LIST_ROUTES')));
const listRoutes = [...new Set([...block.matchAll(/'(\/[^']*)'\s*:/g)].map((m) => m[1]))];
// 누르지 않는 버튼: 세션 종료·삭제·외부 전송·대량 처리·외부 수집·인쇄·파일 선택(창이 열림)
const SKIP = /로그아웃|삭제|탈퇴|휴지통 비우|영구|초기화|복원|되돌리기|배포|전송|보내기|발송|가져오기|수집 실행|지금 수집|전체 수집|모두 수집|백필|재처리|일괄|인쇄|업로드|파일 선택|첨부|재설정|정지|잠금|해제|폐기|내려받기|다운로드|PDF|PPTX|Excel|엑셀|\.ics|ZIP/;
const results = []; const fails = []; const notes = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
const t0 = Date.now();
const summary = () => { console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`); for (const n of notes) console.log(n); for (const f of fails) console.log(f); };
// 시간 초과로 중단되어도 그때까지의 결과를 남긴다
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { notes.push(`중단됨(${sig}) — 일부 결과`); summary(); proc.kill(); process.exit(2); });
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: true }) });
  const tk = (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', password: 'admin1234', returnSecureToken: true }) })).json()).idToken;
  const boot = await (await fetch(`${BASE}/api/bootstrap`, { headers: { Authorization: `Bearer ${tk}` } })).json();
  // 자료 종류별 상세 1건(시연 자료) — 상세 화면의 버튼도 점검
  const seen = new Set(); const detailRoutes = [];
  for (const r of boot.records || []) {
    const e = ENTITIES[r.type]; if (!e || seen.has(r.type) || r.deletedAt) continue;
    seen.add(r.type); detailRoutes.push(`/${e.path}/${r.id}`);
  }
  const routes = [...listRoutes, ...detailRoutes];
  const browser = await pw.chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: false });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss().catch(() => {})); // 확인창은 '취소' — 실제 변경이 일어나지 않게
  const errs = []; const api5 = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(BASE); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
  await page.getByRole('button', { name: '로그인', exact: true }).last().click();
  await page.waitForSelector('.dash-grid', { timeout: 30000 });
  const go = (to) => page.evaluate((u) => { history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); }, to);
  const here = () => page.evaluate(() => location.pathname + location.search);
  const links = new Map(); let clicked = 0; let deadTotal = 0;
  console.error(`경로 ${listRoutes.length}개 + 상세 ${detailRoutes.length}개`);
  let ri = 0;
  for (const route of routes) {
    errs.length = 0; api5.length = 0; ri++;
    await go(route); await page.waitForTimeout(800);
    // 1) 반응 없는 버튼·링크 수집(화면에 보이는 것만)
    const scan = await page.evaluate(() => {
      const props = (el) => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps$')); return k ? el[k] : null; };
      const handled = (el) => {
        if (el.tagName === 'SUMMARY' || el.tagName === 'LABEL') return true;
        for (let n = el, d = 0; n && n !== document.body && d < 7; n = n.parentElement, d++) {
          const p = props(n); if (p && (p.onClick || p.onMouseDown || p.onPointerDown || p.onMouseUp || p.onTouchEnd)) return true;
        }
        const f = el.form || el.closest('form'); const typ = (el.getAttribute('type') || 'submit').toLowerCase();
        if (f && typ === 'submit') { const fp = props(f); if (fp && fp.onSubmit) return true; }
        return false;
      };
      const main = document.querySelector('main.content') || document.body;
      const vis = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const label = (el) => (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const btns = [...main.querySelectorAll('button, [role="button"], a.btn:not([href])')].filter((el) => vis(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
      const dead = btns.filter((el) => !handled(el)).map(label);
      const hrefs = [...main.querySelectorAll('a[href]')].filter(vis).map((a) => a.getAttribute('href')).filter((h) => h.startsWith('/') && !h.startsWith('/api/'));
      const emptyHash = [...main.querySelectorAll('a[href="#"], a[href=""]')].filter((el) => vis(el) && !handled(el)).map(label);
      return { count: btns.length, dead, hrefs, emptyHash, labels: btns.map(label) };
    });
    for (const h of scan.hrefs) if (!links.has(h)) links.set(h, route);
    deadTotal += scan.dead.length + scan.emptyHash.length;
    ok(`버튼 처리기 ${route}`, !scan.dead.length && !scan.emptyHash.length, [...scan.dead, ...scan.emptyHash].slice(0, 5).join(', '));
    // 3) 안전한 버튼 차례로 누르기(경로당 최대 30개). 누를 때마다 같은 화면으로 돌아온다.
    const labels = [...new Set(scan.labels)].filter((l) => l && !SKIP.test(l)).slice(0, 30);
    const clickErr = [];
    for (const l of labels) {
      errs.length = 0; api5.length = 0;
      const loc = page.locator('main.content').getByRole('button', { name: l, exact: true }).first();
      if (!(await loc.count())) continue;
      try { await loc.click({ timeout: 1500 }); clicked++; } catch { continue; }
      await page.waitForTimeout(350);
      if (errs.length || api5.length) clickErr.push(`${l}: ${errs[0] || api5[0]}`);
      await page.keyboard.press('Escape').catch(() => {});
      const p2 = await here(); if (p2 !== route) { await go(route); await page.waitForTimeout(500); }
    }
    ok(`버튼 클릭 ${route}`, !clickErr.length, clickErr.slice(0, 3).join(' | '));
    console.error(`[${ri}/${routes.length}] ${route} 버튼 ${scan.count} · 누름 ${labels.length} · ${Math.round((Date.now() - t0) / 1000)}초`);
    // 무한 로딩: 화면을 다시 연 뒤 4초가 지나도 로딩 표시만 남아 있는지
    await go(route); await page.waitForTimeout(2500);
    const stuck = await page.evaluate(() => { const m = document.querySelector('main.content'); if (!m) return false; const sp = m.querySelectorAll('.spinner').length; return sp > 0 && m.innerText.trim().length < 30; });
    ok(`로딩 ${route}`, !stuck, stuck ? '2.5초 뒤에도 로딩 표시만 있음' : '');
    if (OUT && (scan.dead.length || clickErr.length || stuck)) await page.screenshot({ path: `${OUT}/btn-${route.replace(/[^a-z0-9]+/gi, '_')}.png` });
  }
  // 2) 화면에서 모은 내부 링크가 모두 열리는지
  for (const [h, from] of links) {
    errs.length = 0; api5.length = 0;
    await go(h); await page.waitForTimeout(500);
    const bad = await page.evaluate(() => /페이지를 찾을 수 없|자료를 찾을 수 없/.test((document.querySelector('main.content') || document.body).innerText));
    ok(`링크 ${h}`, !bad && !errs.length && !api5.length, [bad && `없는 경로(출발 ${from})`, errs[0], api5[0]].filter(Boolean).join(' | '));
  }
  notes.push(`경로 ${routes.length}개, 누른 버튼 ${clicked}개, 내부 링크 ${links.size}개, 반응 없는 버튼 ${deadTotal}개, ${Math.round((Date.now() - t0) / 1000)}초`);
  await browser.close();
} catch (e) { ok('실행', false, e.message); }
finally { proc.kill(); }
summary();
process.exit(fails.length ? 1 : 0);
