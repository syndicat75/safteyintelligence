// 8단계 6차(8-R) 규모별 성능 모의시험 — 로컬 에뮬레이터 demo-safety 전용(실행 시 에뮬레이터 자료를 지운다. 운영 금지).
// 사용: 에뮬레이터 실행 상태에서 node test/perf8.mjs [결과.md]  (화면 측정은 빌드 후 dist 필요)
//   PERF8_SCALES="회원x사업장x수집자료x사진x업무,..." 로 규모 지정. 기본은 지시서의 세 규모(100·1,000·10,000명 / 10·50·100곳 / 최대 수집 10만·사진 1만·업무 5만).
// 각 규모에서 서버를 두 번 띄운다: (가) 계산 캐시 끔(CC8_NOCACHE=1, 6차 이전과 같은 계산 경로) (나) 계산 캐시 켬(6차).
// 가상 자료는 에뮬레이터에만 만든다(제목 [PERF8]). AI 호출 없음(AI 키 없음). 시간은 이 컨테이너의 에뮬레이터 기준이라 운영(Vercel·Firestore)과 다르다.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const ROOT = new URL('..', import.meta.url).pathname;
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3395, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, GCLOUD_PROJECT: PROJECT });
const { initializeApp, getApps } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
if (!getApps().length) initializeApp({ projectId: PROJECT });
const db = getFirestore();
const { chromium } = createRequire(import.meta.url)('playwright');
const IDP = `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts`;
const OUT = process.argv[2] || '';
const SCALES = (process.env.PERF8_SCALES || '100x10x10000x1000x5000,1000x50x50000x5000x25000,10000x100x100000x10000x50000').split(',')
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
const rec = (id, type, code, data, t) => ({ id, type, code, demo: false, createdAt: t, updatedAt: t, createdBy: null, updatedBy: null, deletedAt: null, deletedBy: null, rev: 1, data });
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
async function firstScreen() {
  const browser = await chromium.launch(); const ms = []; let bytes = 0; let images = 0;
  try {
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext(); const page = await ctx.newPage(); let got = 0; let img = 0;
      page.on('response', async (r) => { if (r.request().resourceType() === 'image') img++; if (r.url().startsWith(`${BASE}/api/cc8`)) got += (await r.body().catch(() => Buffer.alloc(0))).length; });
      await page.goto(`${BASE}/command`); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
      const t0 = performance.now(); await page.getByRole('button', { name: '로그인', exact: true }).last().click();
      await page.locator('[data-testid="cc8-progress"]').first().waitFor({ timeout: 300000 }); ms.push(performance.now() - t0); bytes = got; images = img; await ctx.close();
    }
  } finally { await browser.close(); }
  return { name: '종합상황실 첫 화면(로그인→카드 표시, 브라우저)', feature: '', first: Math.round(ms[0]), median: Math.round(med(ms.slice(1))), bytes, status: 200, imageCount: images };
}

// 8.5단계 2차: 메인 대시보드(로그인 → 핵심 지표 카드 표시, 브라우저). 서버 집계 전(main)과 후를 같은 방법으로 잰다
async function mainScreen() {
  const browser = await chromium.launch(); const ms = []; let src = '';
  try {
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext(); const page = await ctx.newPage();
      await page.goto(`${BASE}/`); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
      const t0 = performance.now(); await page.getByRole('button', { name: '로그인', exact: true }).last().click();
      await page.locator('.kpis .kpi').first().waitFor({ timeout: 300000 }); ms.push(performance.now() - t0);
      src = await page.locator('[data-testid="dash-source"]').first().innerText().catch(() => '(표시 없음 — 브라우저 계산)'); await ctx.close();
    }
  } finally { await browser.close(); }
  return { name: `메인 대시보드 첫 화면(로그인→지표 카드, 브라우저) — ${src.replace(/ · .*$/, '')}`, feature: '', first: Math.round(ms[0]), median: Math.round(med(ms.slice(1))), bytes: 0, status: 200 };
}

async function runOne(sc, siteIds, nocache) {
  const proc = await startServer(nocache ? { CC8_NOCACHE: '1' } : {});
  try {
    const st = await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false });
    const at = (await idp('signInWithPassword', { email: 'admin@example.com', password: 'admin1234', returnSecureToken: true })).idToken;
    if (!(await idp('signInWithPassword', { email: 'p8site@example.com', password: 'p8perf1234', returnSecureToken: true })).idToken) {
      await call('POST', '/api/users', { email: 'p8site@example.com', name: '[PERF8] 사업장', password: 'p8perf1234', role: 'site', siteIds: [siteIds[0]] }, at);
    }
    const siteTok = (await idp('signInWithPassword', { email: 'p8site@example.com', password: 'p8perf1234', returnSecureToken: true })).idToken;
    const rows = [];
    // 서버 첫 로딩: 시작 직후 첫 종합현황(자료 적재 포함)
    const cold = await call('GET', '/api/cc8/overview?period=30d', null, at);
    rows.push({ name: '서버 첫 로딩(시작 직후 첫 종합현황, 자료 적재 포함)', feature: '', first: Math.round(cold.ms), median: null, bytes: cold.bytes, status: cold.status });
    await call('GET', '/api/admin/usage', null, at); // 계측 초기화(이전 값 저장)
    const base0 = await usageNow(at);
    rows.push(await measure('종합현황', 'GET /cc8/overview', () => call('GET', '/api/cc8/overview?period=30d', null, at)));
    rows.push(await measure('사업장 현황(비교표)', 'GET /cc8/sites', () => call('GET', '/api/cc8/sites', null, at)));
    rows.push(await measure('사업장 상세(상세화면 진입)', 'GET /cc8/site/:id', (i) => call('GET', `/api/cc8/site/${siteIds[i % siteIds.length]}`, null, at)));
    rows.push(await measure('메인 대시보드 상단(서버 집계, 8.5)', 'GET /cc8/dash', () => call('GET', '/api/cc8/dash?period=7d', null, at)));
    rows.push(await measure('현장점검·개선 집계', 'GET /cc8/inspect', () => call('GET', '/api/cc8/inspect?period=30d', null, at)));
    rows.push(await measure('인사이트', 'GET /cc8/insights', () => call('GET', '/api/cc8/insights', null, at)));
    rows.push(await measure('데이터 질문(지연 사업장)', 'POST /cc8/ask', () => call('POST', '/api/cc8/ask', { q: '이번 달 개선조치가 지연되고 있는 사업장을 보여줘.' }, at)));
    rows.push(await measure('내 화면', 'GET /cc8/my', () => call('GET', '/api/cc8/my', null, at)));
    rows.push(await measure('대형 모니터', 'GET /cc8/monitor', () => call('GET', '/api/cc8/monitor', null, at)));
    rows.push(await measure('집계 점검', 'GET /cc8/diag', () => call('GET', '/api/cc8/diag', null, at)));
    rows.push(await measure('사업장 계정 종합현황(권한 범위)', 'GET /cc8/overview', () => call('GET', '/api/cc8/overview?period=30d', null, siteTok)));
    const used = await usageNow(at);
    for (const r of rows) if (r.feature) { const a = used[r.feature] || { r: 0 }; const b = base0[r.feature] || { r: 0 }; r.reads = a.r - b.r; }
    // 같은 기능 이름(종합현황)을 두 행이 쓰므로 읽기 수는 합계를 나눠 적는다
    const ovRows = rows.filter((r) => r.feature === 'GET /cc8/overview'); for (const r of ovRows) r.reads = Math.round((ovRows[0].reads || 0) / ovRows.length);
    const diag = (await call('GET', '/api/cc8/diag', null, at)).body;
    // 사진 읽기 두 방식 일치: 사업장 비교표(본사 — 사진 컬렉션 한 번에 읽기) vs 사업장 상세(사업장 하나 — 점검 묶음 조회)
    const pick = (x) => (x ? JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]])) : 'null'); // 사업장 한 행의 모든 값
    const board = new Map(((await call('GET', '/api/cc8/sites?inspect=1', null, at)).body.sites || []).map((r) => [r.id, r.inspect]));
    let photoPathBad = 0; const checked = siteIds.slice(0, 10);
    for (const id of checked) { const det = (await call('GET', `/api/cc8/site/${id}`, null, at)).body.inspect; if (pick(board.get(id)) !== pick(det?.total)) photoPathBad++; }
    const ai = (await call('GET', '/api/admin/usage', null, at)).body?.ai;
    const screen = await firstScreen().catch((e) => ({ name: '종합상황실 첫 화면(브라우저)', first: null, median: null, bytes: 0, status: 0, note: String(e.message).slice(0, 80) }));
    rows.push(screen);
    rows.push(await mainScreen().catch((e) => ({ name: '메인 대시보드 첫 화면(브라우저)', first: null, median: null, bytes: 0, status: 0, note: String(e.message).slice(0, 80) })));
    return { rows, cache: diag.cache, photoPath: `${checked.length - photoPathBad}/${checked.length}`, mismatch: (diag.rows || []).filter((x) => x.ok === false).length, aiToday: ai?.today?.calls ?? ai?.todayCalls ?? null };
  } finally { proc.kill(); await sleep(800); }
}
async function usageNow(at) {
  const u = (await call('GET', '/api/admin/usage', null, at)).body;
  const day = (u.days || []).find((d) => d.date === today);
  const m = {}; for (const f of day?.features || []) m[f.feature.replace('_', ' ')] = f; // 계측 이름: 'GET_/cc8/overview'(경로는 /api 뒤)
  return m;
}

const results = [];
for (const sc of SCALES) {
  await wipe(); const { seedSec, siteIds } = await seed(sc);
  console.error(`[perf8] 규모 ${JSON.stringify(sc)} 자료 생성 ${seedSec}s`);
  const before = await runOne(sc, siteIds, true);
  const after = await runOne(sc, siteIds, false);
  results.push({ sc, seedSec, before, after });
}
await wipe();
const L = [];
L.push(`측정일 ${today} · 로컬 에뮬레이터 모의시험(운영 실측 아님) · 각 항목 ${REPEAT}회 호출: 첫 호출 / 나머지 ${REPEAT - 1}회 중앙값(ms) · 크기는 마지막 응답 · 읽기는 앱 내부 계측(문서 읽기, ${REPEAT}회 합계)`);
L.push('(가) 계산 캐시 끔 = 6차 이전과 같은 계산 경로, (나) 계산 캐시 켬 = 6차. AI 호출 없음(키 없음).');
for (const { sc, seedSec, before, after } of results) {
  L.push('', `### 회원 ${sc.members.toLocaleString()}명 · 사업장 ${sc.sites}곳 · 수집자료 ${sc.items.toLocaleString()}건 · 현장사진 ${sc.photos.toLocaleString()}장 · 업무 ${sc.tasks.toLocaleString()}건 (자료 생성 ${seedSec}초)`, '');
  L.push('| 항목 | (가) 첫/중앙 ms | (가) 읽기 | (나) 첫/중앙 ms | (나) 읽기 | 응답 크기 |', '|---|---|---|---|---|---|');
  for (let i = 0; i < after.rows.length; i++) {
    const a = before.rows[i]; const b = after.rows[i];
    const f = (r) => (r.first == null ? `실패${r.note ? `(${r.note})` : ''}` : `${r.first}${r.median != null ? ` / ${r.median}` : ''}${r.status >= 400 ? ` (HTTP ${r.status})` : ''}`);
    L.push(`| ${b.name} | ${f(a)} | ${a.reads ?? '-'} | ${f(b)} | ${b.reads ?? '-'} | ${(b.bytes / 1024).toFixed(1)}KB${b.imageCount != null ? ` · 이미지 요청 ${b.imageCount}건` : b.images ? ' · 이미지 주소 포함' : ''} |`);
  }
  const c = after.cache?.calc || {}; const o = after.cache || {};
  L.push('', `- 계산 캐시 재사용률(나): ${c.hits + c.misses ? Math.round((c.hits / (c.hits + c.misses)) * 100) : 0}% (재사용 ${c.hits} / 새 계산 ${c.misses}) · 종합현황 캐시 재사용 ${o.hits}/${o.hits + o.misses}`);
  L.push(`- 집계 점검 불일치: (가) ${before.mismatch}건 · (나) ${after.mismatch}건 · AI 호출(오늘): ${after.aiToday ?? '계측 없음'}`);
  L.push(`- 사진 읽기 두 방식(사업장 비교표 = 한 번에 읽기, 사업장 상세 = 점검별 조회) 사업장별 값 일치: (가) ${before.photoPath} · (나) ${after.photoPath}`);
}
const text = L.join('\n');
if (OUT) writeFileSync(OUT, text);
console.log(text);
process.exit(0);
