// 9단계 화면 점검(브라우저): 오늘 할 일 영역별 50건씩·더 보기, 반복 위험요인 후보 사진 24장·나머지 건수·전체 연결, 메인 대시보드 표시·긴 작업,
// 변경 없는 주기 동기화 뒤 화면 유지, 재접속 시 공개 수집자료 보관본(바뀐 것만·로그아웃 시 지움), 해상도별 가로 넘침. AI 호출 없음. 자료는 모두 [시험9] 가상 자료(에뮬레이터 demo-safety 전용, 실행 시 자료를 지운다).
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-fast9.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3405, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, GCLOUD_PROJECT: PROJECT });
const kst = (ms = Date.now()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(ms));
const today = kst();

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_STORAGE_EMULATOR_HOST: ST, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
const api = async (m, u, b, tok) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
let page; const errs = []; const api5 = [];
const shot = async (name) => { if (OUT && page) await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }).catch(() => {}); };
const step = async (name, fn) => {
  const before = errs.length; const b5 = api5.length;
  try { await fn(); } catch (e) { ok(`${name} (실행)`, false, e.message.split('\n')[0]); await shot(`fail-${name.replace(/[^가-힣a-z0-9]+/gi, '_')}`); }
  const ne = errs.slice(before); const n5 = api5.slice(b5);
  if (ne.length || n5.length) ok(`${name} — 화면 오류·서버 5xx 없음`, false, [...ne, ...n5].slice(0, 3).join(' | '));
};
let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  const admin = await signIn('admin@example.com', 'admin1234');
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[시험9] 가상 레미콘 사업장', industry: '레미콘' } }, admin)).body.record.id;
  const uid = (await api('GET', '/api/users', null, admin)).body.users.find((u) => u.email === 'admin@example.com').id;
  // 기한 초과 업무 120건(오늘 할 일 '기한 초과' 영역)
  const NT = 120;
  for (let i = 0; i < NT; i++) { const r = await api('POST', '/api/records', { type: 'task', force: true, data: { title: `[시험9] 기한 지난 업무 ${String(i).padStart(3, '0')}`, site, status: '진행 중', dueAt: kst(Date.now() - (i + 2) * 86400000) } }, admin); if (r.status !== 200) throw new Error(`업무 만들기 ${r.status} ${JSON.stringify(r.body)}`); }
  // 같은 위치·유형 지적 30건(반복 위험요인 후보) — 기록만 에뮬레이터에 직접
  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  const db = getFirestore(); const w = db.batch(); const NI = 30;
  for (let i = 0; i < NI; i++) {
    const id = String(i).padStart(2, '0');
    w.set(db.collection('inspections').doc(`p9uins${id}`), { title: `[시험9] 가상 점검 ${i}`, date: kst(Date.now() - (i + 1) * 86400000), site, scope: 'site', industry: '레미콘', area: '플랜트', equipment: '컨베이어', owner: uid, createdBy: uid, createdAt: new Date().toISOString() });
    w.set(db.collection('inspect_photos').doc(`p9uph${id}`), { inspectionId: `p9uins${id}`, name: `사진${i}`, createdAt: new Date().toISOString(), hazards: [{ hid: 'h1', name: '[시험9] 컨베이어 덮개 없음', category: '끼임 위험요인', priority: 'high' }] });
  }
  await w.commit();
  // 공개 수집자료(수집함) 30건 — 재접속 보관본 확인용
  const inb = [];
  for (let i = 0; i < 30; i++) inb.push((await api('POST', '/api/records', { type: 'inbox', force: true, data: { title: `[시험9] 가상 수집 자료 ${String(i).padStart(2, '0')}`, url: `https://example.org/p9u/${i}`, status: '검토 대기' } }, admin)).body.record.id);
  await api('PATCH', `/api/records/${inb[0]}`, { data: { memo: '[시험9] 담당자 메모' } }, admin);

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  let ctx;
  const login = async (vp = { width: 1366, height: 860 }) => {
    ctx = await browser.newContext({ viewport: vp });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('dialog', (d) => d.accept());
    await p.addInitScript(() => { window.__lt = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt += e.duration; }).observe({ type: 'longtask', buffered: true }); } catch { /* 미지원 */ } });
    await p.goto(BASE); await p.fill('#account-id', 'admin@example.com'); await p.fill('#account-password', 'admin1234');
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  const go = async (to) => { await page.evaluate((x) => { history.pushState(null, '', x); window.dispatchEvent(new Event('si:navigate')); }, to); await page.waitForTimeout(800); };
  const noOverflow = async (label) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(`${label} 가로 넘침 없음`, o <= 1, `${o}px`); };
  page = await login();

  await step('메인 대시보드 표시', async () => {
    await page.locator('.kpis .kpi').first().waitFor({ timeout: 30000 });
    ok('핵심 지표 카드 표시', await page.locator('.kpis .kpi').count() > 0);
    ok('월별 그래프(12개월) 표시', (await page.locator('text=/^\\d{1,2}월$/').count()) >= 12, String(await page.locator('text=/^\\d{1,2}월$/').count()));
    await shot('dash');
  });

  await step('변경 없는 주기 동기화 뒤 화면 유지', async () => {
    const mark = await page.evaluate(() => { const el = document.querySelector('.kpis .kpi'); el.dataset.p9 = 'same'; return !!el; });
    await page.evaluate(() => { window.__lt = 0; });
    // 첫 로그인 직후 서버가 기본 정보원 등 초기 자료를 한 번 기록한다 — 그 변경을 먼저 받아 둔 뒤 확인한다
    const once = async () => { const w = page.waitForResponse((x) => x.url().includes('/api/records/sync'), { timeout: 15000 }); await page.waitForTimeout(5200); await page.evaluate(() => { window.dispatchEvent(new Event('focus')); }); return w; };
    await once(); await page.waitForTimeout(500);
    await page.evaluate(() => { const el = document.querySelector('.kpis .kpi'); el.dataset.p9 = 'same'; });
    const r = await once(); const j = await r.json();
    await page.waitForTimeout(500);
    ok('동기화 응답에 바뀐 자료 없음', j.records.length === 0 && j.full === false, `${j.records.length}/${j.full}`);
    ok('같은 지표 카드가 그대로(다시 그리지 않음)', mark && await page.evaluate(() => document.querySelector('.kpis .kpi')?.dataset.p9 === 'same'));
  });

  await step('오늘 할 일 50건씩·더 보기', async () => {
    await go('/today');
    const sec = page.locator('[data-testid="today-overdue"]'); await sec.waitFor();
    ok('기한 초과 건수 배지는 전체(120)', /120/.test(await sec.locator('.today-head').innerText()), await sec.locator('.today-head').innerText());
    if ((await sec.locator('.today-head').getAttribute('aria-expanded')) !== 'true') await sec.locator('.today-head').click();
    ok('처음 50건만 표시', await sec.locator('ul > li').count() === 50, String(await sec.locator('ul > li').count()));
    const more = page.locator('[data-testid="today-more-overdue"]');
    ok('더 보기 버튼(50 / 120건)', /50\s*\/\s*120/.test(await more.innerText()), await more.innerText());
    await more.click(); await page.waitForTimeout(300);
    ok('더 보기 → 100건', await sec.locator('ul > li').count() === 100);
    await more.click(); await page.waitForTimeout(300);
    ok('모두 보면 120건·버튼 사라짐', await sec.locator('ul > li').count() === 120 && await more.count() === 0);
    ok('기한이 가장 오래된 업무가 맨 앞(정렬 유지)', /기한 지난 업무 119/.test(await sec.locator('ul > li').first().innerText()));
    await shot('today');
  });

  await step('반복 위험요인 후보 사진 24장·나머지 건수·전체 연결', async () => {
    await go('/inspect/recur');
    const cand = page.locator('[data-testid="recur-cand"]').first(); await cand.waitFor({ timeout: 30000 });
    ok('후보 건수는 전체(30건)', /30건/.test(await cand.innerText()));
    ok('사진은 24장만', await cand.locator('img, [data-testid="auth-img"], .auth-img').count() <= 24 && await cand.locator('.small[style*="150"]').count() === 24, String(await cand.locator('.small[style*="150"]').count()));
    ok('나머지 건수 안내(외 6건)', /외 6건/.test(await cand.locator('[data-testid="recur-cand-more"]').innerText()));
    await shot('recur');
    await cand.locator('[data-testid="recur-link"]').click();
    await page.waitForURL(/\/inspect\/recur\/[^/]+$/, { timeout: 15000 });
    const id = page.url().split('/').pop();
    const g = await api('GET', `/api/ims/recur/${id}`, null, admin);
    ok('연결한 묶음에 30건 모두', g.body.item?.members?.length === 30, String(g.body.item?.members?.length));
  });

  // 브라우저 보관본 읽기(표지 'inbox' + 나눠 저장한 'inbox:0'…) — client/src/bootCache.js와 같은 구조
  const idb = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('si-boot-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const s = r.result.transaction('kv').objectStore('kv'); const g = s.get('inbox'); g.onsuccess = () => { const m = g.result; if (!m) { ok(null); r.result.close(); return; } const a = s.getAll(); a.onsuccess = () => { const k = s.getAllKeys(); k.onsuccess = () => { const recs = []; k.result.forEach((key, i) => { if (/^inbox:\d+$/.test(key) && a.result[i].savedAt === m.savedAt) recs.push(...a.result[i].records); }); ok({ ...m, records: recs }); r.result.close(); }; }; }; g.onerror = () => ok(null); }; r.onerror = () => ok(null); }));
  await step('재접속: 공개 수집자료 보관본 + 바뀐 것만', async () => {
    let v = null; for (let i = 0; i < 20 && !v; i++) { v = await idb(); if (!v) await page.waitForTimeout(500); }
    ok('브라우저에 수집함 보관본(30건)', v?.records?.length === 30 && v.records.every((r) => r.type === 'inbox'), String(v?.records?.length));
    ok('보관본에 검토 메모 없음', v && !v.records.some((r) => r.data.memo || r.data.trackNote));
    ok('보관본에 업무·사업장 자료 없음', v && !v.records.some((r) => r.type !== 'inbox'));
    await api('PATCH', `/api/records/${inb[7]}`, { data: { status: '검토 완료' } }, admin);
    await api('DELETE', `/api/records/${inb[9]}`, null, admin);
    const wb = page.waitForResponse((x) => x.url().includes('/api/bootstrap'), { timeout: 30000 });
    await page.reload(); const br = await wb; const j = await br.json();
    ok('다시 열 때 보관본 번호를 보냄', /cacheType=inbox/.test(br.url()) && !!j.cached, br.url().split('?')[1]);
    const ib = j.records.filter((r) => r.type === 'inbox').map((r) => r.id).sort((a, b) => a - b);
    ok('수집함은 바뀐 것·삭제·메모 있는 것만 받음', JSON.stringify(ib) === JSON.stringify([inb[0], inb[7], inb[9]]), JSON.stringify(ib));
    ok('업무 자료는 전체 받음(120건+)', j.records.filter((r) => r.type === 'task').length >= 120);
    await page.waitForSelector('main.content', { timeout: 30000 });
    await go('/inbox'); await page.waitForTimeout(800);
    const txt = await page.locator('main.content').innerText();
    ok('보관본 자료가 목록에 보임', /가상 수집 자료 15/.test(txt) && /가상 수집 자료 29/.test(txt));
    ok('삭제한 자료는 목록에 없음', !/가상 수집 자료 09/.test(txt));
    await shot('inbox-cached');
    await page.getByRole('button', { name: '사용자 메뉴' }).click(); await page.getByRole('button', { name: '로그아웃' }).click();
    await page.waitForSelector('#account-id', { timeout: 15000 });
    ok('로그아웃하면 보관본 지움', (await idb()) === null);
    await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
    const wb2 = page.waitForResponse((x) => x.url().includes('/api/bootstrap'), { timeout: 30000 });
    await page.getByRole('button', { name: '로그인', exact: true }).last().click();
    const b2 = await wb2; ok('다시 로그인하면 전체 받음', !/cacheType/.test(b2.url()) && (await b2.json()).cached === null);
    await page.waitForSelector('main.content', { timeout: 30000 }); await page.waitForTimeout(800);
  });

  for (const [w, h] of [[1920, 1080], [1366, 768], [768, 1024], [390, 844], [360, 800]]) {
    await step(`해상도 ${w}px`, async () => {
      await page.setViewportSize({ width: w, height: h });
      for (const to of ['/', '/today', '/inspect/recur']) { await go(to); await page.waitForTimeout(400); await noOverflow(`${w}px ${to}`); }
    });
  }
} catch (e) {
  ok('실행', false, e.stack);
} finally {
  await browser?.close(); proc.kill();
}
console.log(results.join('\n'));
console.log(`\n${results.length - fails.length}/${results.length} 통과`);
process.exit(fails.length ? 1 : 0);
