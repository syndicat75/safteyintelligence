// 9단계 첫 화면 속도 측정 — 로컬 에뮬레이터 demo-safety 전용(실행 시 에뮬레이터 자료를 지운다. 운영 금지).
// 사용: 빌드 후(dist) 에뮬레이터 실행 상태에서 node test/perf9.mjs [결과.md]
//   PERF9_SCALES="회원x사업장x수집자료x사진x업무,..."(기본 두 규모). 가상 자료 제목은 [PERF8](8단계 성능 시험과 같은 생성 규칙).
// 로그인 → 메인 대시보드 핵심 지표 카드가 보일 때까지를 나눠 잰다: 시작 정보 요청(서버 처리·내려받기·크기), 받은 뒤 화면 표시까지(해석·계산·그리기).
// 같은 브라우저로 다시 열기(재방문)도 잰다. 시간은 이 컨테이너 기준이라 운영과 다르다.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const ROOT = new URL('..', import.meta.url).pathname;
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3403, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, GCLOUD_PROJECT: PROJECT });
const { initializeApp, getApps } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
if (!getApps().length) initializeApp({ projectId: PROJECT });
const db = getFirestore();
const { chromium } = createRequire(import.meta.url)('playwright');
const IDP = `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts`;
const OUT = process.argv[2] || '';
const SCALES = (process.env.PERF9_SCALES || '100x10x10000x1000x5000,1000x50x50000x5000x25000').split(',')
  .map((x) => { const [members, sites, items, photos, tasks] = x.split('x').map(Number); return { members, sites, items, photos, tasks }; });
const REPEAT = 5;
const kst = (ms = Date.now()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(ms));
const today = kst();
const dayOff = (n) => kst(Date.now() + n * 86400000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const WORDS = ['레미콘 믹서트럭 끼임', '석산 발파 비산', '아스콘 플랜트 화재', '컨베이어 협착', '고소작업 추락', '지게차 충돌', '밀폐공간 질식', '폭염 온열질환'];
const INDS = ['레미콘', '석산', '아스콘'];
const STAT = ['미착수', '진행 중', '완료', '진행 중', '완료'];

async function wipe() {
  await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}
const rec = (id, type, code, data, t) => ({ id, type, code, demo: false, createdAt: t, updatedAt: t, createdBy: null, updatedBy: null, deletedAt: null, deletedBy: null, rev: 0, data });
// rev 0: 시험 자료를 '이미 받은 자료'로 둔다(rev 1이면 증분 동기화가 매번 전체를 보내 운영과 달라진다)
async function seed(sc) {
  const t0 = performance.now();
  const w = db.bulkWriter(); let id = 400000;
  const siteIds = [];
  for (let i = 0; i < sc.sites; i++) { const sid = ++id; siteIds.push(sid); w.set(db.collection('records').doc(String(sid)), rec(sid, 'site', `SITE-P8-${i}`, { name: `[PERF8] 가상 사업장 ${String(i + 1).padStart(3, '0')}`, industry: INDS[i % 3], address: `가상시 ${i % 7}구` }, new Date().toISOString())); }
  for (let i = 0; i < sc.items; i++) {
    const t = new Date(Date.now() - i * 30000).toISOString(); const d = dayOff(-(i % 400)); const n = ++id;
    // 수집자료: 대부분 수집함(inbox), 2%는 정식 정보·법령 변경(종합상황실 브리핑·법령 집계 대상)
    const type = i % 50 === 0 ? (i % 100 === 0 ? 'law_change' : 'info') : 'inbox';
    const data = type === 'inbox' ? { title: `[PERF8] ${WORDS[i % 8]} 안내 ${i}`, summary: `${WORDS[i % 8]} 관련 시험 자료`, url: `https://www.moel.go.kr/news/perf8-${i}`, sourceId: 1, collectedAt: d, publishedAt: d, status: '미분류' }
      : type === 'info' ? { title: `[PERF8] ${WORDS[i % 8]} 정보 ${i}`, priority: i % 300 === 0 ? '긴급' : i % 7 === 0 ? '중요' : '일반', reviewStatus: i % 3 ? '검토 완료' : '검토 전', category: '보도자료' }
        : { title: `[PERF8] 가상 고시 개정 ${i}`, effectiveAt: dayOff((i % 90) - 30), reviewStatus: i % 4 ? '검토 완료' : '검토 중', priority: i % 5 ? '일반' : '중요' };
    w.set(db.collection('records').doc(String(n)), rec(n, type, `P8-${type}-${i}`, data, t));
  }
  for (let i = 0; i < sc.tasks; i++) {
    const n = ++id; const t = new Date(Date.now() - i * 60000).toISOString(); const site = i % 5 === 4 ? null : siteIds[i % siteIds.length];
    w.set(db.collection('records').doc(String(n)), rec(n, 'task', `TSK-P8-${i}`, { title: `[PERF8] 가상 업무 ${i}`, site, dueAt: dayOff((i % 120) - 60), status: STAT[i % 5], priority: i % 9 === 0 ? '높음' : '보통' }, t));
  }
  const nIns = Math.max(1, Math.round(sc.photos / 5));
  for (let i = 0; i < nIns; i++) {
    const insId = `p8ins${i}`; const site = siteIds[i % siteIds.length];
    w.set(db.collection('inspections').doc(insId), { title: `[PERF8] 가상 현장점검 ${i}`, date: dayOff(-(i % 180)), site, scope: 'site', industry: INDS[i % 3], area: '플랜트', equipment: '컨베이어', owner: 'perf8', createdAt: new Date().toISOString() });
    for (let k = 0; k < 5; k++) w.set(db.collection('inspect_photos').doc(`p8ph${i}_${k}`), { inspectionId: insId, name: `사진${k}`, createdAt: new Date().toISOString(), hazards: [{ hid: `h${k}`, name: `[PERF8] ${WORDS[(i + k) % 8]}`, category: '끼임 위험요인', priority: k % 2 ? 'high' : 'medium' }] });
  }
  for (let i = 0; i < sc.members; i++) {
    const t = new Date(Date.now() - i * 3600000).toISOString();
    w.set(db.collection('members').doc(`perf8-uid-${i}`), { id: `perf8_${i}`, level: i % 10 === 0 ? 'plus' : 'basic', state: 'active', createdAt: t, lastLogin: t, ai: { total: 0 } });
  }
  await w.close();
  return { seedSec: Math.round((performance.now() - t0) / 100) / 10, siteIds };
}
async function startServer(extra = {}) {
  const env = { ...process.env, FIREBASE_STORAGE_EMULATOR_HOST: ST, PORT: String(PORT), VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, GEMINI_API_KEY: '', OPENAI_API_KEY: '', ...extra };
  const proc = spawn(process.execPath, ['--max-old-space-size=4096', 'server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 600; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(100); } }
  return proc;
}
async function call(method, url, body, token) {
  const t0 = performance.now();
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { ms: performance.now() - t0, status: r.status, bytes: Buffer.byteLength(text), text, body: (() => { try { return JSON.parse(text); } catch { return {}; } })() };
}
const idp = async (path, body) => (await fetch(`${IDP}:${path}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
async function measure(name, feature, fn) {
  const ms = []; let last;
  for (let i = 0; i < REPEAT; i++) { last = await fn(i); ms.push(last.ms); }
  return { name, feature, first: Math.round(ms[0]), median: Math.round(med(ms.slice(1))), bytes: last.bytes, status: last.status, images: /\/photos\/|thumb|\.jpe?g/i.test(last.text || '') };
}
// 로그인 → 핵심 지표 카드. 첫 방문(새 브라우저 저장소)과 재방문(같은 저장소에서 새로고침)
async function screen(browser, { revisit = false } = {}) {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  const sizes = {}; page.on('response', async (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) { const b = await r.body().catch(() => Buffer.alloc(0)); sizes[u.pathname] = (sizes[u.pathname] || 0) + b.length; } });
  await page.addInitScript(() => {
    window.__lt = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt += e.duration; }).observe({ type: 'longtask', buffered: true }); } catch { /* 미지원 */ }
    new MutationObserver(() => { if (!window.__kpi && document.querySelector('.kpis .kpi')) window.__kpi = performance.now(); if (!window.__shell && document.querySelector('.sidebar, nav')) window.__shell = performance.now(); }).observe(document, { subtree: true, childList: true });
  });
  await page.goto(`${BASE}/`); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
  await page.evaluate(() => { window.__click = performance.now(); });
  const t0 = performance.now(); await page.getByRole('button', { name: '로그인', exact: true }).last().click();
  await page.locator('.kpis .kpi').first().waitFor({ timeout: 300000 }); const login = performance.now() - t0;
  const res = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\/api\/(bootstrap|records\/sync|boot)/.test(e.name)).map((e) => ({ n: new URL(e.name).pathname + new URL(e.name).search.slice(0, 12), wait: e.responseStart - e.requestStart, dl: e.responseEnd - e.responseStart, end: e.responseEnd, enc: e.encodedBodySize, dec: e.decodedBodySize })));
  const tl = await page.evaluate(() => { const r = performance.getEntriesByType('resource'); const f = (re) => r.filter((e) => re.test(e.name)).map((e) => [Math.round(e.startTime - window.__click), Math.round(e.responseEnd - window.__click)]); return { auth: f(/identitytoolkit|securetoken/), boot: f(/\/api\/bootstrap/), dash: f(/\/api\/cc8\/dash/), other: r.filter((e) => /\/api\//.test(e.name) && !/bootstrap|cc8\/dash/.test(e.name)).map((e) => [new URL(e.name).pathname, Math.round(e.startTime - window.__click), Math.round(e.responseEnd - window.__click)]), shell: Math.round((window.__shell || 0) - window.__click), kpi: Math.round(window.__kpi - window.__click), longTask: Math.round(window.__lt) }; });
  const out = { login: Math.round(login), res, sizes, tl };
  if (revisit) {
    // 9단계 2차: 브라우저 보관본(공개 수집자료)이 저장될 때까지 기다린 뒤 다시 연다
    const idbHas = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('si-boot-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('inbox'); g.onsuccess = () => { ok(g.result?.n || 0); r.result.close(); }; g.onerror = () => ok(0); }; r.onerror = () => ok(0); }));
    for (let i = 0; i < 60 && !(await idbHas()); i++) await page.waitForTimeout(500);
    out.cachedN = await idbHas();
    const reloadOnce = async () => {
      const t1 = performance.now(); await page.reload(); await page.locator('.kpis .kpi').first().waitFor({ timeout: 300000 }); const ms = Math.round(performance.now() - t1);
      const e = await page.evaluate(() => { const x = performance.getEntriesByType('resource').filter((y) => /\/api\/bootstrap/.test(y.name)).pop(); return x ? { enc: x.encodedBodySize, cached: /cacheType=/.test(x.name) } : null; });
      return { ms, ...e };
    };
    out.reloadC = await reloadOnce(); out.reload = out.reloadC.ms;
    // 느린 휴대폰 통신 모의(내려받기 약 1.6Mbps·지연 150ms): 보관본 있음 / 없음
    const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
    out.slowC = await reloadOnce();
    await page.evaluate(() => new Promise((ok) => { const r = indexedDB.deleteDatabase('si-boot-cache'); r.onsuccess = r.onerror = r.onblocked = () => ok(); }));
    out.slowF = await reloadOnce();
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  }
  const mem = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null); out.heapMB = mem;
  await ctx.close(); return out;
}
async function serverParts(at) {
  // 서버 쪽: 시작 정보 응답(압축)과 증분 동기화(변경 없음) 시간·크기
  const b = []; for (let i = 0; i < 3; i++) { const t = performance.now(); const r = await fetch(`${BASE}/api/bootstrap`, { headers: { Authorization: `Bearer ${at}`, 'Accept-Encoding': 'gzip' } }); const buf = Buffer.from(await r.arrayBuffer()); b.push({ ms: performance.now() - t, bytes: buf.length }); }
  const j = await (await fetch(`${BASE}/api/bootstrap`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const byType = {}; for (const r of j.records) { const k = r.type; byType[k] = byType[k] || { n: 0, bytes: 0 }; byType[k].n++; byType[k].bytes += JSON.stringify(r).length; }
  const t = performance.now(); const s = await fetch(`${BASE}/api/records/sync?since=${j.stamp.rev}&epoch=${encodeURIComponent(j.stamp.epoch)}`, { headers: { Authorization: `Bearer ${at}` } }); const sb = (await s.text()).length;
  return { bootMs: Math.round(med(b.map((x) => x.ms))), bootRaw: JSON.stringify(j).length, records: j.records.length, links: j.links.length, files: j.files.length, byType, syncMs: Math.round(performance.now() - t), syncBytes: sb };
}

const results = [];
for (const sc of SCALES) {
  await wipe(); const { seedSec } = await seed(sc);
  console.error(`[perf9] 규모 ${JSON.stringify(sc)} 자료 생성 ${seedSec}s`);
  const proc = await startServer();
  try {
    await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false });
    const at = (await idp('signInWithPassword', { email: 'admin@example.com', password: 'admin1234', returnSecureToken: true })).idToken;
    await call('GET', '/api/bootstrap', null, at); // 서버 자료 적재
    const sv = await serverParts(at);
    const browser = await chromium.launch(); const runs = [];
    try { for (let i = 0; i < 3; i++) runs.push(await screen(browser, { revisit: i === 2 }).catch((e) => ({ error: String(e.message).slice(0, 120) }))); } finally { await browser.close(); }
    results.push({ sc, seedSec, sv, runs });
    console.error(JSON.stringify({ sc, sv, runs }, null, 1));
  } finally { proc.kill(); await sleep(800); }
}
const kb = (n) => `${(n / 1024).toFixed(0)}KB`;
let md = `# 9단계 첫 화면 측정(${today}, 에뮬레이터 모의 — 운영 실측 아님)\n\n`;
for (const r of results) {
  const ok = r.runs.filter((x) => !x.error); const bt = (x) => x.res.find((e) => e.n.startsWith('/api/bootstrap'));
  md += `## 규모 ${r.sc.members}명·${r.sc.sites}곳·수집 ${r.sc.items}·사진 ${r.sc.photos}·업무 ${r.sc.tasks}\n`;
  md += `- 시작 정보: 자료 ${r.sv.records}건·연결 ${r.sv.links}·파일 ${r.sv.files}, 서버 응답 ${r.sv.bootMs}ms, 원본 ${kb(r.sv.bootRaw)}, 브라우저 전송(압축) ${ok[0] && bt(ok[0]) ? kb(bt(ok[0]).enc) : '-'}. 증분 동기화(변경 없음) ${r.sv.syncMs}ms·${kb(r.sv.syncBytes)}\n`;
  for (const x of ok) md += `  - 시간선(로그인 누른 뒤 ms): 인증 ${JSON.stringify(x.tl.auth)} · 시작 정보 ${JSON.stringify(x.tl.boot)} · 대시보드 집계 ${JSON.stringify(x.tl.dash)} · 지표 카드 ${x.tl.kpi} · 긴 작업 합 ${x.tl.longTask}ms\n`;
  md += `- 유형별: ${Object.entries(r.sv.byType).sort((a, b) => b[1].bytes - a[1].bytes).map(([k, v]) => `${k} ${v.n}건 ${kb(v.bytes)}`).join(' · ')}\n`;
  md += `- 로그인→지표 카드(3회): ${ok.map((x) => x.login).join(' / ')}ms${r.runs.some((x) => x.error) ? ` (실패 ${r.runs.filter((x) => x.error).map((x) => x.error).join(';')})` : ''}\n`;
  for (const x of ok.filter((y) => y.reloadC)) md += `- 다시 열기(보관본 ${x.cachedN}건): 보통 통신 ${x.reloadC.ms}ms·전송 ${kb(x.reloadC.enc)}${x.reloadC.cached ? '' : '(보관본 안 씀)'} / 느린 통신(1.6Mbps) 보관본 있음 ${x.slowC.ms}ms·전송 ${kb(x.slowC.enc)}, 보관본 없음 ${x.slowF.ms}ms·전송 ${kb(x.slowF.enc)}\n`;
  for (const x of ok) { const b = bt(x); if (b) md += `  - 시작 정보 서버 대기 ${Math.round(b.wait)}ms·내려받기 ${Math.round(b.dl)}ms, 메모리 ${x.heapMB ?? '-'}MB${x.reload ? `, 다시 열기(새로고침→지표 카드) ${x.reload}ms` : ''}\n`; }
  md += '\n';
}
if (OUT) writeFileSync(OUT, md); console.log(md);
