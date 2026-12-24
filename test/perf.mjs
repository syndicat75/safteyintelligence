// 4.3-B 성능 모의시험(로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지)
// 사용: 에뮬레이터 실행 상태에서 node test/perf.mjs  → 결과 표(마크다운)를 표준출력으로 낸다.
// 가상 회원·자료는 에뮬레이터에만 만든다(제목에 [PERF] 표시). 응답 시간은 이 컨테이너의 에뮬레이터 기준이라 운영(Vercel·Firestore)과 다르다.
import { spawn } from 'node:child_process';
const ROOT = new URL('..', import.meta.url).pathname;
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3331;
Object.assign(process.env, { FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, GCLOUD_PROJECT: PROJECT });
const { initializeApp, getApps } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
if (!getApps().length) initializeApp({ projectId: PROJECT });
const db = getFirestore();
const IDP = `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts`;
const MEMBER_DOMAIN = 'id.safety-intelligence.invalid';
// PERF_SCALES="100x10000,10000x100000" 로 규모 지정(회원x자료). 5.5-P: 첫 화면 시간(브라우저)도 잰다(빌드 필요)
const SCALES = process.env.PERF_SCALES ? process.env.PERF_SCALES.split(',').map((x) => { const [members, items] = x.split('x').map(Number); return { members, items }; })
  : [{ members: 10, items: 1000 }, { members: 100, items: 5000 }, { members: 1000, items: 10000 }];
const { createRequire } = await import('node:module');
const { chromium } = createRequire(import.meta.url)('playwright');
async function firstScreen() {
  const browser = await chromium.launch(); const ms = []; let bytes = 0;
  try {
    for (let i = 0; i < 3; i++) {
      const page = await browser.newPage(); let got = 0;
      page.on('response', async (r) => { if (r.url().startsWith(BASE)) got += (await r.body().catch(() => Buffer.alloc(0))).length; });
      await page.goto(BASE); await page.fill('#account-id', 'admin@example.com'); await page.fill('#account-password', 'admin1234');
      const t0 = performance.now(); await page.getByRole('button', { name: '로그인', exact: true }).last().click();
      await page.locator('.page-head h1').first().waitFor({ timeout: 120000 }); ms.push(performance.now() - t0); bytes = got; await page.close();
    }
  } finally { await browser.close(); }
  return { name: '관리자 첫 화면(로그인→대시보드, 브라우저)', first: Math.round(ms[0]), median: Math.round(med(ms.slice(1))), bytes, status: 200 };
}
const REPEAT = 7;
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const dayBefore = (n) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(Date.now() - n * 86400000));
const WORDS = ['레미콘 믹서트럭 끼임', '석산 발파 비산', '아스콘 플랜트 화재', '컨베이어 협착', '고소작업 추락', '지게차 충돌', '밀폐공간 질식', '폭염 온열질환'];
const CATS = ['보도자료', '재해사례', '법령 개정', '감독 및 정책', '안전기술'];
const INDS = ['레미콘', '석산', '아스콘', '공통'];

async function wipe() {
  await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}
async function seed({ members, items }) {
  const w = db.bulkWriter();
  for (let i = 0; i < items; i++) {
    const id = 500000 + i; const t = new Date(Date.now() - i * 60000).toISOString(); const d = dayBefore(i % 400);
    w.set(db.collection('records').doc(String(id)), {
      id, type: 'inbox', code: `INB-PERF-${i}`, demo: false, createdAt: t, updatedAt: t, createdBy: null, updatedBy: null, deletedAt: null, deletedBy: null, rev: 1,
      data: { title: `[PERF] ${WORDS[i % WORDS.length]} 안내 ${i}`, summary: `${WORDS[i % WORDS.length]} 관련 시험 자료`, url: `https://www.moel.go.kr/news/perf-${i}`, sourceId: 1, firstSeenAt: t, collectedAt: d, publishedAt: d, category: CATS[i % CATS.length], industries: [INDS[i % INDS.length]], priority: i % 9 === 0 ? '중요' : '일반', status: '검토 대기', aiStatus: '대기', tags: [] },
    });
  }
  for (let i = 0; i < members; i++) {
    const t = new Date(Date.now() - i * 3600000).toISOString();
    w.set(db.collection('members').doc(`perf-uid-${i}`), { id: `perf_${i}`, level: i % 10 === 0 ? 'plus' : 'basic', state: i % 50 === 0 ? 'suspended' : 'active', createdAt: t, lastLogin: t, ai: { total: i % 7 } });
  }
  await w.close();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function startServer() {
  const env = { ...process.env, FIREBASE_STORAGE_EMULATOR_HOST: ST, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, CRON_SECRET: 'x', GEMINI_API_KEY: '', OPENAI_API_KEY: '', PORT: String(PORT) };
  const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 300; i++) { try { await fetch(`http://127.0.0.1:${PORT}/api/config`); break; } catch { await sleep(100); } }
  return proc;
}
const BASE = `http://127.0.0.1:${PORT}`;
async function call(method, url, body, token) {
  const t0 = performance.now();
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { ms: performance.now() - t0, status: r.status, bytes: Buffer.byteLength(text), body: (() => { try { return JSON.parse(text); } catch { return {}; } })() };
}
async function idp(path, body) { const t0 = performance.now(); const r = await (await fetch(`${IDP}:${path}?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json(); return { ms: performance.now() - t0, r }; }
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
async function measure(name, fn) {
  const ms = []; let last;
  for (let i = 0; i < REPEAT; i++) { last = await fn(i); ms.push(last.ms); }
  return { name, first: Math.round(ms[0]), median: Math.round(med(ms.slice(1))), bytes: last.bytes ?? 0, status: last.status ?? 200, note: last.note || '' };
}

const out = [];
for (const sc of SCALES) {
  await wipe(); await seed(sc);
  const proc = await startServer();
  try {
    await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false });
    const at = (await idp('signInWithPassword', { email: 'admin@example.com', password: 'admin1234', returnSecureToken: true })).r.idToken;
    const rows = [];
    // 회원가입(인증 계정 생성 + 첫 상태 확인), 로그인(토큰 발급 + 상태 확인)
    rows.push(await measure('회원가입(계정 생성+첫 상태 확인)', async (i) => {
      const s = await idp('signUp', { email: `perfnew${sc.members}_${i}@${MEMBER_DOMAIN}`, password: 'Perf2026x!', returnSecureToken: true });
      const st = await call('GET', '/api/auth/state', null, s.r.idToken); return { ms: s.ms + st.ms, status: st.status, bytes: st.bytes };
    }));
    const sm = (await idp('signUp', { email: `perfuser${sc.members}@${MEMBER_DOMAIN}`, password: 'Perf2026x!', returnSecureToken: true })).r.idToken;
    await call('GET', '/api/auth/state', null, sm);
    rows.push(await measure('로그인(토큰 발급+상태 확인)', async () => {
      const s = await idp('signInWithPassword', { email: `perfuser${sc.members}@${MEMBER_DOMAIN}`, password: 'Perf2026x!', returnSecureToken: true });
      const st = await call('GET', '/api/auth/state', null, s.r.idToken); return { ms: s.ms + st.ms, status: st.status, bytes: st.bytes };
    }));
    await call('PUT', '/api/me/prefs', { prefs: { industries: ['레미콘', '석산'], keywords: ['끼임'], personalize: true } }, sm);
    rows.push(await measure('회원 홈 첫 화면(/api/me + 브리핑)', async () => { const a = await call('GET', '/api/me', null, sm); const b = await call('GET', '/api/me/briefing', null, sm); return { ms: a.ms + b.ms, status: Math.max(a.status, b.status), bytes: a.bytes + b.bytes }; }));
    rows.push(await measure('정보 피드(맞춤, 30건)', () => call('GET', '/api/me/feed', null, sm)));
    rows.push(await measure('정보 피드(비회원 공개)', () => call('GET', '/api/pub/feed', null, '')));
    rows.push(await measure('검색(공개 피드 q=끼임)', () => call('GET', `/api/pub/feed?q=${encodeURIComponent('끼임')}`, null, sm)));
    rows.push(await measure('필터(분류 탭 재해사례)', () => call('GET', `/api/me/feed?tab=${encodeURIComponent('산업재해')}&personalize=0`, null, sm)));
    rows.push(await measure('AI 비서 검색(AI 미사용)', () => call('POST', '/api/me/assistant/search', { question: '믹서트럭 끼임 예방' }, sm)));
    const feed = (await call('GET', '/api/me/feed?personalize=0&size=30', null, sm)).body.items || [];
    rows.push(await measure('스크랩 저장', (i) => call('POST', '/api/me/items', { kind: 'scrap', pid: feed[i % feed.length]?.pid }, sm)));
    rows.push(await measure('스크랩 목록', () => call('GET', '/api/me/items?kind=scrap', null, sm)));
    rows.push(await measure('개인 일정 저장', (i) => call('POST', '/api/me/items', { kind: 'event', title: `[PERF] 점검 ${i}`, date: today }, sm)));
    rows.push(await measure('개인 일정 목록', () => call('GET', '/api/me/items?kind=event', null, sm)));
    rows.push(await measure('알림 목록', () => call('GET', '/api/me/notifications', null, sm)));
    rows.push(await measure('관리자 회원 목록(최신 상태)', () => call('GET', '/api/admin/members?fresh=1', null, at)));
    rows.push(await measure('관리자 회원 요약(대시보드)', () => call('GET', '/api/admin/members/summary', null, at)));
    rows.push(await measure('관리자 첫 화면 자료(/api/bootstrap)', () => call('GET', '/api/bootstrap', null, at)));
    rows.push(await measure('AI 사용량 조회(관리자)', () => call('GET', '/api/admin/usage', null, at)));
    rows.push(await firstScreen());
    out.push({ sc, rows });
  } finally { proc.kill(); await sleep(500); }
}
await wipe();
console.log(`측정일 ${today} · 각 항목 ${REPEAT}회 호출, '첫 호출'과 나머지 ${REPEAT - 1}회의 중앙값(ms) · 로컬 에뮬레이터(운영과 다름) · 응답 크기는 마지막 호출 기준\n`);
console.log(`| 항목 | ${SCALES.map((s) => `회원 ${s.members}·자료 ${s.items.toLocaleString()} (첫/중앙, 크기)`).join(' | ')} |`);
console.log(`|---|${SCALES.map(() => '---').join('|')}|`);
for (let i = 0; i < out[0].rows.length; i++) {
  console.log(`| ${out[0].rows[i].name} | ${out.map((o) => { const r = o.rows[i]; return `${r.first} / ${r.median}ms, ${(r.bytes / 1024).toFixed(1)}KB${r.status >= 400 ? ` (HTTP ${r.status})` : ''}`; }).join(' | ')} |`);
}
process.exit(0);
