// 7단계 1차 AI 현장점검 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// Gemini는 로컬 모의 서버(모의시험 응답). 사진은 시험용으로 생성한 이미지(실제 현장 사진 아님).
// 확인: 메뉴 → 새 점검 → 사진 선택·가림 그리기 → 등록 → 개인정보 확인 → 전송 미리보기·동의 → AI 분석(모의) → 위험부위 표시·목록 연동
//       → 삭제·실행취소·위험부위 추가(드래그) → 저장·검토 완료 → 보고서 PDF/PPTX → 7종 해상도 → 사업장 계정(남의 비공개 점검 안 보임).
// 7차: 지원 안 되는 파일·깨진 사진·임시저장(이 기기)·네트워크 끊김 후 자동 재전송·영상 구간·비슷한 장면 건너뛰기·결과물 파일 저장(렌더 점검용)·서버 로그 개인정보 점검
// 6차: 일괄 분석 실행 전 예상·관리자 사용량·비용 추정(단가 입력)·보존기간 정리 버튼·사업장 계정에 비용 화면 없음
// 5차: 교육·홍보자료 12종·공유 승인·위험요인 찾기·아차사고·양호사례·사례집
// 4차: 근거 연결 → 위험성평가 초안(Excel) → 개선조치 등록·완료사진·완료 확인·관리대장 → 결과물(사진대지 레이아웃·종합의견·8종) → 개선조치 현황·기간 통계.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-inspect7.mjs [캡처 폴더]
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const jpeg = require('jpeg-js');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3368;

// 모의 Gemini
const gemCalls = [];
const gem = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', (c) => { b += c; });
  rq.on('end', () => {
    rs.setHeader('Content-Type', 'application/json');
    if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
    gemCalls.push(JSON.parse(b || '{}'));
    const out = { sceneFacts: ['[모의] 바닥과 노란 난간이 보임'], hazards: [
      { name: '[모의] 난간 연속성 확인 필요', category: '안전난간 상태', fact: '노란 난간', accidentType: '추락', priority: 'high', improvement: '난간 연속성 확인', box_2d: [280, 20, 360, 980] },
      { name: '[모의] 적재물 전도 가능성', category: '적재물 전도 가능성', fact: '빨간 물체 적재', priority: 'urgent', box_2d: [500, 550, 850, 800] },
      { name: '[모의] 위치 불명', category: '정리정돈 상태', priority: 'check', box_2d: null }], fieldChecks: ['작업 빈도'], cannotJudge: ['전원 차단 상태'] };
    rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
  });
});
await new Promise((r) => gem.listen(0, '127.0.0.1', r));

await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'ins7', OPENAI_API_KEY: '', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
// 7-T 73: 서버 로그(표준 출력·오류)를 모아 끝에서 사진 내용·토큰·비밀번호·계정 주소가 없는지 확인
const srvLog = []; proc.stdout.on('data', (d) => srvLog.push(d.toString())); proc.stderr.on('data', (d) => { srvLog.push(d.toString()); process.stderr.write(d); });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
let TOKEN = '';
const api = async (m, u, b, tok = TOKEN) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch { /* 없음 */ } return { status: r.status, body: j }; };

const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
let page; let WORK = ''; const errs = []; const api5 = [];
const shot = async (name) => { if (OUT && page) await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }).catch(() => {}); };
const step = async (name, fn) => {
  const before = errs.length; const b5 = api5.length; const t = Date.now();
  try { await fn(); } catch (e) { ok(`${name} (실행)`, false, e.message.split('\n')[0]); await shot(`fail-${name.replace(/[^가-힣a-z0-9]+/gi, '_')}`); }
  const ne = errs.slice(before); const n5 = api5.slice(b5);
  if (ne.length || n5.length) ok(`${name} — 화면 오류·서버 5xx 없음`, false, [...ne, ...n5].slice(0, 3).join(' | '));
  console.error(`· ${name} ${Date.now() - t}ms`);
};
const go = async (to) => { await page.evaluate((u) => { history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); }, to); await page.waitForTimeout(800); };
const tid = (id) => page.locator(`[data-testid="${id}"]`);
const download = async (click) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), click()]); return { name: dl.suggestedFilename(), buf: readFileSync(await dl.path()) }; };
function makeJpeg(w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r = 150, g = 150, b = 155;
    if (y > h * 0.3 && y < h * 0.34) { r = 240; g = 200; b = 20; }
    if (x > w * 0.55 && x < w * 0.8 && y > h * 0.5 && y < h * 0.85) { r = 200; g = 40; b = 40; }
    if ((x * 3 + y) % 9 === 0) { r -= 40; g -= 40; b -= 40; }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return Buffer.from(jpeg.encode({ data, width: w, height: h }, 85).data);
}
let browser;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[DEMO] 가상 아스콘 사업장' } })).body.record;
  await api('POST', '/api/users', { email: 'ins-site@example.com', name: '[시험7] 사업장', password: 'inssite123', role: 'site', siteIds: [site.id] });
  const photo = `${process.env.TMPDIR || '/tmp'}/ins7-sample.jpg`; writeFileSync(photo, makeJpeg(1280, 960));

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) api5.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE); await p.fill('#account-id', email); await p.fill('#account-password', pw);
    await p.getByRole('button', { name: '로그인', exact: true }).last().click();
    await p.waitForSelector('main.content', { timeout: 30000 }); await p.waitForTimeout(1200);
    return p;
  };
  page = await login('admin@example.com', 'admin1234');

  await step('메뉴·대시보드·AI 상태 안내', async () => {
    ok('메뉴 그룹 표시', (await page.locator('.nav a.nav-item:has-text("AI 현장점검")').count()) >= 1);
    await go('/inspect'); await tid('ins-ai-state').waitFor();
    ok('AI 기본 꺼짐 안내', /사용 불가 — 관리자 설정/.test(await tid('ins-ai-state').innerText()));
    await tid('ins-ai-toggle').click(); await page.waitForTimeout(800);
    ok('관리자 허용 후 사용 가능 + 시험 환경 표시', /사용 가능/.test(await tid('ins-ai-state').innerText()) && /시험 환경\(모의 AI 응답\)/.test(await tid('ins-ai-state').innerText()));
    await shot('ins-dash');
  });

  await step('새 점검 → 사진 선택·가림 → 등록', async () => {
    await tid('ins-new').click(); await tid('ins-title').fill('[시험7] 아스콘 출하장 점검');
    await tid('ins-create').click(); await page.waitForURL(/\/inspect\/\w+$/, { timeout: 20000 });
    await tid('ins-file').setInputFiles(photo); await tid('ins-prep').waitFor();
    await tid('ins-mask-mode').click();
    const bx = await tid('ins-prep').locator('.ins-prep-img').boundingBox();
    await page.mouse.move(bx.x + bx.width * 0.05, bx.y + bx.height * 0.05); await page.mouse.down(); await page.mouse.move(bx.x + bx.width * 0.2, bx.y + bx.height * 0.2, { steps: 5 }); await page.mouse.up();
    ok('가림 영역 1개', (await tid('ins-prep').locator('.ins-mask:not(.draft)').count()) === 1);
    await shot('ins-prep');
    await tid('ins-upload').click(); await tid('ins-thumb').first().waitFor({ timeout: 30000 });
    ok('사진 1장 등록', (await tid('ins-thumb').count()) === 1);
    ok('가림 반영 표시', /가림 1곳 반영/.test(await page.locator('.ins-center').innerText()));
    ok('가림 사진은 개인정보 확인 단계 생략', (await tid('ins-privacy').count()) === 0);
  });

  await step('전송 미리보기·동의 → AI 분석(모의)', async () => {
    await tid('ins-analyze').click();
    ok('동의 전 전송 불가', await tid('ins-consent-send').isDisabled());
    ok('전송될 사진 미리보기', (await page.locator('.modal img[alt="전송될 사진"]').count()) === 1);
    await shot('ins-consent');
    await tid('ins-consent').check(); await tid('ins-consent-send').click();
    await tid('ins-hz').first().waitFor({ timeout: 30000 });
    ok('AI 호출 1회(이미지 첨부)', gemCalls.length === 1 && !!gemCalls[0].contents[0].parts[0].inlineData);
    // 가림 반영 확인: AI로 보낸 이미지의 왼쪽 위(가림 영역)가 검게 처리됨
    const sent = jpeg.decode(Buffer.from(gemCalls[0].contents[0].parts[0].inlineData.data, 'base64'), { useTArray: true });
    const px = (fx, fy) => { const o = (Math.floor(sent.height * fy) * sent.width + Math.floor(sent.width * fx)) * 4; return sent.data[o] + sent.data[o + 1] + sent.data[o + 2]; };
    ok('AI 전송본에 가림 반영(픽셀)', px(0.12, 0.12) < 60 && px(0.4, 0.6) > 300, `${px(0.12, 0.12)} / ${px(0.4, 0.6)}`);
    ok('위험요인 3건·표시 2개(위치 미확정 1)', (await tid('ins-hz').count()) === 3 && (await tid('ins-box').count()) === 2 && (await page.locator('.ins-hz .badge:has-text("위치 미확정")').count()) === 1);
    ok('모의시험 응답 표시', (await page.locator('.ins-right .badge:has-text("모의시험 응답")').count()) === 1);
    await tid('ins-box').nth(1).click();
    ok('표시 클릭 → 목록 강조', await tid('ins-hz').nth(1).evaluate((e) => e.classList.contains('on')));
    await shot('ins-result');
  });

  await step('삭제·실행취소·위험부위 추가·저장·검토 완료', async () => {
    await tid('ins-hz-del').nth(2).click(); ok('삭제', (await tid('ins-hz').count()) === 2);
    await page.getByRole('button', { name: '실행 취소' }).click(); ok('실행 취소', (await tid('ins-hz').count()) === 3);
    await page.getByRole('button', { name: '다시 실행' }).click(); ok('다시 실행', (await tid('ins-hz').count()) === 2);
    await tid('ins-add-box').click();
    const st = await tid('ins-stage').boundingBox();
    await page.mouse.move(st.x + st.width * 0.1, st.y + st.height * 0.6); await page.mouse.down(); await page.mouse.move(st.x + st.width * 0.3, st.y + st.height * 0.9, { steps: 6 }); await page.mouse.up();
    ok('위험부위 추가', (await tid('ins-hz').count()) === 3 && (await tid('ins-box').count()) === 3);
    await tid('ins-save').click(); await page.locator('[data-testid="ins-msg"]:has-text("저장했습니다")').waitFor({ timeout: 15000 });
    await tid('ins-complete').click(); await page.locator('[data-testid="ins-msg"]:has-text("검토 완료")').waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    ok('검토 완료 상태', /사용자 검토 완료/.test(await page.locator('.ins-right').innerText()));
    ok('저장 후 미저장 안내 없음', !/저장하지 않은 수정/.test(await page.locator('.ins-bottom').innerText()));
    const id = page.url().split('/').pop(); const d = (await api('GET', `/api/inspect/${id}`)).body;
    ok('서버 저장: 3건(사용자 추가 1)·AI 원본 3건 보존', d.photos[0].hazards.length === 3 && d.photos[0].hazards.filter((h) => h.source === 'user').length === 1 && d.photos[0].aiOriginal.hazards.length === 3);
  });

  await step('2차: 화살표·글자 표시·강조 모양·상세 수정·확대·회전·JPG', async () => {
    const drag = async (fx1, fy1, fx2, fy2) => { const st = await tid('ins-stage').boundingBox(); await page.mouse.move(st.x + st.width * fx1, st.y + st.height * fy1); await page.mouse.down(); await page.mouse.move(st.x + st.width * fx2, st.y + st.height * fy2, { steps: 6 }); await page.mouse.up(); };
    await tid('ins-tool-arrow').click(); await drag(0.6, 0.15, 0.45, 0.3); await tid('ins-tool-arrow').click();
    ok('화살표 표시', (await tid('ins-note-line').count()) === 1);
    await tid('ins-tool-text').click(); await tid('ins-note-text').fill('난간 높이 확인'); await drag(0.62, 0.12, 0.62, 0.12); await tid('ins-tool-text').click();
    ok('글자 표시', (await tid('ins-note-label').count()) === 1 && /난간 높이 확인/.test(await tid('ins-note-label').innerText()));
    await tid('ins-hz-shape').first().selectOption('highlight');
    ok('강조 모양', (await page.locator('.ins-box.hl').count()) === 1);
    await tid('ins-hz-more').first().click(); await tid('ins-hz-fieldchecks').fill('난간 높이 실측\n중간 난간대 확인');
    ok('상세 수정 열림', (await tid('ins-hz-detail').count()) === 1);
    await page.getByRole('button', { name: '실행 취소' }).click(); await page.getByRole('button', { name: '다시 실행' }).click();
    ok('표시도 실행취소·다시 실행', (await tid('ins-note-label').count()) === 1);
    await page.getByRole('button', { name: '확대' }).click(); ok('확대 150%', (await tid('ins-zoom').innerText()) === '150%');
    await page.getByRole('button', { name: '축소' }).click();
    await tid('ins-rotate').click(); ok('회전 중 그리기 잠금', await tid('ins-add-box').isDisabled());
    await shot('ins-rotate');
    await tid('ins-rotate').click(); await tid('ins-rotate').click(); await tid('ins-rotate').click();
    ok('회전 원위치 후 그리기 가능', !(await tid('ins-add-box').isDisabled()));
    await tid('ins-save').click(); await page.locator('[data-testid="ins-msg"]:has-text("저장했습니다")').waitFor({ timeout: 15000 });
    await shot('ins-notes');
    await tid('ins-complete').click(); await page.locator('[data-testid="ins-msg"]:has-text("검토 완료")').waitFor({ timeout: 15000 });
    const id = page.url().split('/').pop(); const ph = (await api('GET', `/api/inspect/${id}`)).body.photos[0];
    ok('서버 저장: 표시 2개·강조·현장확인 2개', ph.notes.length === 2 && ph.notes.some((n) => n.kind === 'arrow') && ph.notes.some((n) => n.text === '난간 높이 확인') && ph.hazards[0].shape === 'highlight' && ph.hazards[0].fieldChecks.length === 2, JSON.stringify(ph.notes));
    const jpg = await download(() => tid('ins-dl-jpg').click());
    ok('표시본 JPG', jpg.buf[0] === 0xff && jpg.buf[1] === 0xd8 && jpg.name.endsWith('.jpg'), jpg.name);
    if (OUT) writeFileSync(`${OUT}/ins-annotated.jpg`, jpg.buf);
  });

  await step('2차: 업종 템플릿 관리·AI 결과 검토 현황', async () => {
    const workPath = new URL(page.url()).pathname;
    await go('/inspect'); await tid('ins-templates').locator('summary').click();
    await tid('ins-tpl-edit').first().waitFor({ timeout: 15000 });
    ok('기본 템플릿 4종', (await tid('ins-templates').locator('tbody tr').count()) === 4);
    await tid('ins-tpl-edit').first().click(); await tid('ins-tpl-photo').fill('[시험] 믹서트럭 발판 외관\n[시험] 컨베이어 덮개');
    await tid('ins-tpl-save').click(); await page.waitForTimeout(800);
    ok('관리자 수정 반영', /\[시험\] 컨베이어 덮개/.test(await tid('ins-templates').innerText()) && /관리자 수정/.test(await tid('ins-templates').innerText()));
    await tid('ins-quality').locator('summary').click(); await page.locator('[data-testid="ins-quality"] .kpi').first().waitFor({ timeout: 15000 });
    const qt = await tid('ins-quality').innerText();
    ok('검토 현황 실제 건수(AI 제시 3·삭제 1·추가 1)', /AI 제시 위험요인\s*3/.test(qt) && /삭제\(오탐 등\)\s*1/.test(qt) && /사용자 추가\s*1/.test(qt) && /정확도가 아닙니다/.test(qt), qt.replace(/\s+/g, ' ').slice(0, 200));
    await shot('ins-dash2');
    await api('PUT', '/api/inspect/templates', { templates: {} });
    await go(workPath); await tid('ins-report-pdf').waitFor({ timeout: 20000 });
  });

  await step('3차: 영상에서 장면 추출 → 등록 → 일괄 분석 → 사진 자료실', async () => {
    // 시험 영상: ffmpeg 기본 시험 화면(testsrc)으로 6초 WEBM 생성 — 실제 현장 영상 아님
    const vfile = `${process.env.TMPDIR || '/tmp'}/ins7-test.webm`;
    try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=10:duration=6', '-c:v', 'libvpx', '-b:v', '300k', vfile]); }
    catch (e) { console.log(`SKIP 영상 추출(ffmpeg 없음: ${e.message.slice(0, 80)}) — 통과로 기록하지 않음`); return; }
    const workPath = new URL(page.url()).pathname;
    await tid('ins-video-file').setInputFiles(vfile);
    await tid('ins-video-every').selectOption('2'); await page.locator('.modal select').nth(1).selectOption('3');
    await tid('ins-video-run').click();
    await page.locator('[data-testid="ins-prep"]').nth(2).waitFor({ timeout: 30000 });
    const names = await page.locator('[data-testid="ins-prep"] input').evaluateAll((els) => els.map((e) => e.value));
    ok('장면 3개 추출(시각 포함 이름)', (await tid('ins-prep').count()) === 3 && names.some((n) => /00:02/.test(n)), names.join(' | '));
    await shot('ins-video-prep');
    await tid('ins-upload').click(); await page.waitForFunction(() => document.querySelectorAll('[data-testid="ins-thumb"]').length === 4, null, { timeout: 60000 });
    const d = (await api('GET', `/api/inspect/${workPath.split('/').pop()}`)).body;
    const vids = d.photos.filter((x) => x.source === 'video');
    ok('영상 장면 3장 등록(영상 이름·시각 기록)', vids.length === 3 && vids.every((x) => /ins7-test\.webm/.test(x.videoName) && Number.isFinite(x.timeSec)), JSON.stringify(vids.map((x) => [x.videoName, x.timeSec])));
    for (const v of vids) await api('POST', `/api/inspect/photos/${v.id}/privacy-ok`);
    await page.reload(); await tid('ins-batch').waitFor({ timeout: 20000 }); await page.waitForTimeout(500);
    ok('일괄 분석 대상 3장', /분석 대기 3장/.test(await tid('ins-batch').innerText()));
    const before = gemCalls.length;
    await tid('ins-batch').click(); ok('동의 전 실행 불가', await tid('ins-batch-run').isDisabled());
    await page.waitForFunction(() => /AI 호출 예상|계산하지 못했/.test(document.querySelector('[data-testid="ins6-est"]')?.innerText || ''), null, { timeout: 15000 });
    ok('실행 전 예상(3장 호출·오늘 분석 장수)', /AI 호출 예상 3장/.test(await tid('ins6-est').innerText()) && (await tid('ins6-est-fits').count()) === 1, await tid('ins6-est').innerText());
    await tid('ins-batch-consent').check(); await shot('ins-batch');
    await tid('ins-batch-run').click(); await tid('ins-batch-done').waitFor({ timeout: 60000 });
    ok('일괄 분석 3장 완료(AI 호출 3회)', gemCalls.length - before === 3 && /분석 3/.test(await tid('ins-batch-progress').innerText()), await tid('ins-batch-progress').innerText());
    await page.locator('.modal').getByRole('button', { name: '닫기', exact: true }).last().click();
    await go('/inspect/library'); await tid('lib-grid').waitFor({ timeout: 20000 });
    ok('자료실 사진 4장', /사진 4장/.test(await tid('lib-total').innerText()) && (await tid('lib-card').count()) === 4);
    await page.locator('select[aria-label="사진·영상 장면"]').selectOption('video'); await page.waitForTimeout(800);
    ok('영상 장면만 3장', (await tid('lib-card').count()) === 3);
    await shot('ins-library');
    await tid('lib-card').first().click(); await page.waitForURL(/\/inspect\/\w+\?photo=/, { timeout: 15000 });
    await page.locator('.ins-thumb.on').waitFor({ timeout: 15000 });
    ok('자료실 → 해당 사진 선택된 점검 화면', /🎞/.test(await page.locator('.ins-thumb.on').innerText()));
    await go(workPath); await tid('ins-report-pdf').waitFor({ timeout: 20000 });
  });

  await step('보고서 PDF·PPTX 내려받기', async () => {
    const pdf = await download(() => tid('ins-report-pdf').click());
    ok('PDF', pdf.buf.subarray(0, 4).toString() === '%PDF' && pdf.name.endsWith('.pdf'), pdf.name);
    const pptx = await download(() => tid('ins-report-pptx').click());
    ok('PPTX', pptx.buf.subarray(0, 2).toString() === 'PK' && pptx.name.endsWith('.pptx'), pptx.name);
    if (OUT) { writeFileSync(`${OUT}/ins-report.pdf`, pdf.buf); writeFileSync(`${OUT}/ins-report.pptx`, pptx.buf); }
  });

  // 4차(7-J·K·L·M): 근거 연결·위험성평가 초안·개선조치·결과물 10종
  await step('4차 결과 활용: 근거·위험성평가 초안·개선조치·결과물', async () => {
    const workPath = new URL(page.url()).pathname; const insId = workPath.split('/').pop();
    await api('POST', '/api/records', { type: 'law_change', force: true, data: { title: '[DEMO] 안전난간 설치 기준 변경(화면 시험)', articles: '제13조(시험)', effectiveAt: '2026-07-01' } });
    await page.reload(); await tid('ins4-evidence').waitFor({ timeout: 20000 });
    await tid('ins4-evidence').click(); await tid('ins4-ev-hz').first().waitFor({ timeout: 20000 });
    const evText = await page.locator('.modal').innerText();
    ok('근거 창: 안내·등록 자료 후보(조문은 등록된 것만)', /법령 위반을 확정하지 않/.test(evText) && /제13조\(시험\)/.test(evText), evText.slice(0, 200));
    await tid('ins4-ev-pin').first().click(); await page.waitForTimeout(1200);
    ok('근거로 연결 → 담당자가 연결한 근거', /연결 해제/.test(await page.locator('.modal').innerText()));
    await shot('ins4-evidence');
    await page.locator('.modal').getByRole('button', { name: '닫기', exact: true }).last().click();

    await tid('ins4-ra').click(); await tid('ins4-ra-kind').selectOption('유지보수작업'); await shot('ins4-ra');
    await tid('ins4-ra-run').click(); await tid('ins4-ra-done').waitFor({ timeout: 20000 });
    const ra = await download(() => page.locator('.modal').getByRole('button', { name: 'Excel', exact: true }).click());
    if (OUT) writeFileSync(`${OUT}/out-ra.xlsx`, ra.buf);
    ok('위험성평가 초안 생성·Excel 내려받기', ra.buf.subarray(0, 2).toString() === 'PK' && /위험성평가표\.xlsx$/.test(ra.name), ra.name);
    await page.locator('.modal').getByRole('button', { name: '닫기', exact: true }).last().click(); await page.waitForTimeout(800);
    ok('점검 화면에 초안 관리번호 표시', /위험성평가 초안/.test(await page.locator('.ins-use').innerText()));

    await tid('ins4-actions').click(); await tid('ins4-act-pick').first().waitFor({ timeout: 20000 });
    await tid('ins4-act-pick').nth(0).check(); await tid('ins4-act-pick').nth(1).check();
    await page.locator('.ins4-reg input[type="date"]').first().fill('2020-01-01');
    await tid('ins4-act-run').click(); await page.waitForFunction(() => document.querySelectorAll('[data-testid="ins4-act-row"]').length === 2, null, { timeout: 20000 });
    ok('개선조치 2건 등록·기한 초과 표시', /기한 초과/.test(await page.locator('.ins4-act').innerText()));
    const row = tid('ins4-act-row').nth(1);
    await row.locator('[data-testid="ins4-act-photo"]').setInputFiles({ name: 'done.jpg', mimeType: 'image/jpeg', buffer: makeJpeg(400, 300) });
    await page.waitForFunction(() => /완료사진 1장/.test(document.querySelectorAll('[data-testid="ins4-act-row"]')[1]?.innerText || ''), null, { timeout: 20000 });
    await tid('ins4-act-row').nth(1).locator('[data-testid="ins4-act-state"]').selectOption('완료');
    await tid('ins4-act-row').nth(1).locator('[data-testid="ins4-act-save"]').click();
    await page.waitForFunction(() => /확인 \d{4}-/.test(document.querySelectorAll('[data-testid="ins4-act-row"]')[1]?.innerText || ''), null, { timeout: 20000 });
    ok('완료사진 등록 후 완료 확인', /완료/.test(await tid('ins4-act-row').nth(1).innerText()));
    await shot('ins4-actions');
    const lx = await download(() => tid('ins4-act-export').click());
    if (OUT) writeFileSync(`${OUT}/out-actions.xlsx`, lx.buf);
    ok('개선조치 관리대장 Excel', lx.buf.subarray(0, 2).toString() === 'PK', lx.name);
    await page.locator('.modal').getByRole('button', { name: '닫기', exact: true }).last().click();

    await tid('ins4-outputs').click(); await tid('ins4-out-sheet').waitFor({ timeout: 10000 });
    ok('결과물 8종(점검별) 선택지', (await page.locator('.ins4-kind').count()) === 8);
    await tid('ins4-opinion').fill('[시험] 화면에서 쓴 종합의견'); await tid('ins4-form-save').click(); await page.waitForTimeout(800);
    await tid('ins4-out-sheet').check(); await tid('ins4-out-layout').selectOption('a4l'); await tid('ins4-out-per').selectOption('4');
    const sh = await download(() => tid('ins4-out-run').click());
    if (OUT) writeFileSync(`${OUT}/out-sheet-a4l-4.pdf`, sh.buf);
    ok('사진대지 PDF(A4 가로·4장)', sh.buf.subarray(0, 4).toString() === '%PDF' && /사진대지-A4 가로-4장\.pdf$/.test(sh.name), sh.name);
    await tid('ins4-out-fmt').selectOption('pptx'); await tid('ins4-out-layout').selectOption('ppt169');
    const shp = await download(() => tid('ins4-out-run').click()); if (OUT) writeFileSync(`${OUT}/out-sheet-169.pptx`, shp.buf); ok('사진대지 PPTX(16:9)', shp.buf.subarray(0, 2).toString() === 'PK', shp.name);
    await tid('ins4-out-report').check(); await tid('ins4-out-fmt').selectOption('html');
    const rh = await download(() => tid('ins4-out-run').click()); ok('결과보고서 HTML에 종합의견', /화면에서 쓴 종합의견/.test(rh.buf.toString()), rh.name);
    for (const k of ['request', 'findings', 'ledger', 'exec', 'meeting', 'special']) {
      await tid(`ins4-out-${k}`).check(); const f = await download(() => tid('ins4-out-run').click());
      if (OUT) writeFileSync(`${OUT}/out-${k}.${f.name.split('.').pop()}`, f.buf);
      ok(`결과물 ${k} 내려받기`, f.buf.length > 500, `${f.name} ${f.buf.length}`);
    }
    await shot('ins4-outputs');
    await page.locator('.modal').getByRole('button', { name: '닫기', exact: true }).last().click();

    await go('/inspect/actions'); await tid('ins4-all-counts').waitFor({ timeout: 20000 });
    ok('개선조치 현황 메뉴 화면(2건)', (await tid('ins4-act-row').count()) === 2);
    await go('/inspect/library'); await tid('ins4-period').click();
    const st = await download(() => tid('ins4-period-stats-xlsx').click()); ok('기간 결과물: 위험유형별 통계 Excel', st.buf.subarray(0, 2).toString() === 'PK', st.name);
    await go(workPath); await tid('ins-report-pdf').waitFor({ timeout: 20000 });
  });

  // 5차(7-N·7-O): 교육·홍보자료·공유 승인·위험요인 찾기·아차사고·양호사례
  await step('5차 교육·위험요인 찾기·아차사고·양호사례', async () => {
    const workPath = new URL(page.url()).pathname; WORK = workPath; const insId = workPath.split('/').pop();
    await tid('ins5-edu').waitFor({ timeout: 20000 }); await tid('ins5-edu').click(); await tid('ins5-kind-worker').waitFor({ timeout: 10000 });
    ok('교육·홍보자료 12종 선택지', (await page.locator('.modal .ins4-kind').count()) === 12);
    const w = await download(() => tid('ins5-edu-run').click()); if (OUT) writeFileSync(`${OUT}/out-edu-worker.pptx`, w.buf); ok('근로자 교육 PPTX', w.buf.subarray(0, 2).toString() === 'PK', w.name);
    await tid('ins5-kind-onepage').check(); await tid('ins5-edu-fmt').selectOption('pdf');
    const o = await download(() => tid('ins5-edu-run').click()); if (OUT) writeFileSync(`${OUT}/out-edu-onepage.pdf`, o.buf); ok('1페이지 교육자료 PDF', o.buf.subarray(0, 4).toString() === '%PDF', o.name);
    ok('외부 공개본은 승인 전 선택 불가', await tid('ins5-edu-aud').locator('option[value="external"]').evaluate((o) => o.disabled));
    await tid('ins5-share-request').click(); await tid('ins5-share-approve').waitFor({ timeout: 10000 }); await tid('ins5-share-approve').click();
    await page.waitForFunction(() => /승인/.test(document.querySelector('[data-testid="ins5-share"]')?.innerText || '') && !document.querySelector('[data-testid="ins5-share-approve"]'), null, { timeout: 10000 });
    await tid('ins5-edu-aud').selectOption('external');
    const ex = await download(() => tid('ins5-edu-run').click()); ok('승인 후 외부 공개본', /외부공개본/.test(ex.name), ex.name);
    await tid('ins5-kind-poster').check(); await tid('ins5-link-info').waitFor({ timeout: 5000 });
    await shot('ins5-edu');
    await tid('ins5-edu-link').click(); await page.waitForURL(/\/creative\/new\?/, { timeout: 10000 });
    ok('포스터는 기존 홍보물 제작 화면으로', /kind=%ED%8F%AC%EC%8A%A4%ED%84%B0/.test(page.url()), page.url());
    await go(`/inspect/${insId}/find`); await tid('ins5-board').waitFor({ timeout: 20000 }); await page.waitForTimeout(800);
    await tid('ins5-find-reveal').click(); await tid('ins5-find-msg').waitFor({ timeout: 10000 }).catch(() => {});
    const msg = (await tid('ins5-find-msg').count()) ? await tid('ins5-find-msg').innerText() : '';
    const reviewed = !msg;
    ok('검토 전 사진은 위험영역 비공개(또는 검토 완료 사진 공개)', reviewed ? (await tid('ins5-reveal-list').count()) === 1 : /검토를 마친 뒤/.test(msg), msg);
    const b = await tid('ins5-board').boundingBox(); await page.mouse.click(b.x + b.width * 0.1, b.y + b.height * 0.1); await page.mouse.click(b.x + b.width * 0.9, b.y + b.height * 0.9);
    await page.locator('.ins5-side input').first().fill('[시험] 바닥 미끄럼');
    await tid('ins5-find-submit').click(); await tid('ins5-find-result').waitFor({ timeout: 10000 });
    await tid('ins5-session').first().waitFor({ timeout: 10000 }); ok('참여 기록 저장(이름·점수 없음)', /추가 발견/.test(await tid('ins5-session').first().innerText()));
    await shot('ins5-find');
    await tid('ins5-promote').first().click(); await page.waitForTimeout(1500);
    ok('추가 발견을 위험요인으로 반영', /위험요인 반영/.test(await tid('ins5-session').first().innerText()));
    await go(workPath); await tid('ins5-case').waitFor({ timeout: 20000 }); await tid('ins5-case').click();
    await tid('ins5-case-title').fill('[시험] 화면 아차사고'); await tid('ins5-case-save').click(); await page.waitForTimeout(800);
    ok('상황 설명 없는 아차사고는 저장 안 됨', (await tid('ins5-case-done').count()) === 0);
    await tid('ins5-case-situation').fill('[시험] 지게차가 보행자 옆을 빠르게 지나감'); await tid('ins5-case-save').click(); await tid('ins5-case-done').waitFor({ timeout: 10000 });
    ok('아차사고 등록(검토 전)', /접수\(검토 전\)/.test(await tid('ins5-case-done').innerText()));
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await go('/inspect/cases'); await tid('ins5-cases-table').waitFor({ timeout: 20000 });
    await tid('ins5-case-confirm').first().selectOption('담당자 확인'); await page.waitForTimeout(1200);
    ok('담당자 확인 기록', /담당자 확인/.test(await tid('ins5-cases-table').innerText()));
    const bk = await download(() => tid('ins5-book-nearmiss-pdf').click()); if (OUT) writeFileSync(`${OUT}/out-nearmiss-book.pdf`, bk.buf); ok('아차사고 사례집 PDF', bk.buf.subarray(0, 4).toString() === '%PDF', bk.name);
    await shot('ins5-cases');
    await go(workPath); await tid('ins-report-pdf').waitFor({ timeout: 20000 });
  });

  await step('6차 사용량·비용 추정·보존기간', async () => {
    await go('/inspect'); await tid('ins6-cost').waitFor({ timeout: 20000 });
    await tid('ins6-cost').locator('summary').click(); await tid('ins6-scen').waitFor({ timeout: 20000 });
    let tx = await tid('ins6-scen').innerText();
    ok('규모별 추정 7행(사진 4·영상 3)', (await tid('ins6-scen').locator('tbody tr').count()) === 7, tx.slice(0, 200));
    ok('단가 미입력이면 금액 없음', /단가 미입력/.test(tx) && !/gemini/i.test(await tid('ins6-cost').innerText()));
    ok('이번 달 실제 기록 표', /실제\(기록\)/.test(await tid('ins6-actual').innerText()));
    await tid('ins6-price-currency').fill('원'); await tid('ins6-price-aiPerCall').fill('2'); await tid('ins6-userDaily').fill('50');
    await tid('ins6-save').click(); await tid('ins6-msg').waitFor({ timeout: 10000 });
    await page.waitForFunction(() => /200 원/.test(document.querySelector('[data-testid="ins6-scen"]')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
    tx = await tid('ins6-scen').innerText();
    ok('단가 입력 후 금액(사진 100장 × 2원)', /200 원/.test(tx) && /일부 단가 미입력/.test(tx), tx.slice(0, 300));
    ok('보존기간 0일 — 정리 버튼 비활성', await tid('ins6-ret-run').isDisabled());
    await shot('ins6-cost');
  });

  await step('7차 파일 오류·임시저장·네트워크 복구·영상 구간·비슷한 장면', async () => {
    const workPath = WORK; await go(workPath);
    await page.reload(); await tid('ins-gallery').waitFor({ timeout: 20000 });
    const nPhotos = async () => (await api('GET', `/api/inspect/${workPath.split('/').pop()}`)).body.photos.length;
    const before = await nPhotos();
    // 06 지원 안 되는 파일(문서), 08 깨진 사진(JPEG 머리만 있음)
    await tid('ins-file').setInputFiles([{ name: 'memo.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') }, { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]) }]);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="ins-prep"] .red').length >= 2, null, { timeout: 15000 });
    ok('지원 안 되는 파일·깨진 사진은 오류 표시(등록 대상 아님)', /0장 등록/.test(await tid('ins-upload').innerText()), await tid('ins-upload').innerText());
    for (let i = 0; i < 2; i++) await page.locator('[data-testid="ins-prep"]').first().getByRole('button', { name: '목록에서 빼기' }).click();
    // 11 임시저장 → 새로고침 → 불러오기
    await tid('ins-file').setInputFiles([{ name: 'draft-a.jpg', mimeType: 'image/jpeg', buffer: makeJpeg(800, 600) }, { name: 'draft-b.jpg', mimeType: 'image/jpeg', buffer: makeJpeg(640, 480) }]);
    await page.locator('[data-testid="ins-prep"]').nth(1).waitFor({ timeout: 15000 });
    await tid('ins-draft-save').click(); await page.waitForFunction(() => /임시저장했습니다/.test(document.querySelector('[data-testid="ins-note"]')?.innerText || ''), null, { timeout: 10000 });
    await page.reload(); await tid('ins-drafts').waitFor({ timeout: 20000 });
    ok('새로고침 후 임시저장 2장 안내', /2장/.test(await tid('ins-drafts').innerText()));
    await tid('ins-draft-load').click(); await page.locator('[data-testid="ins-prep"]').nth(1).waitFor({ timeout: 15000 });
    ok('임시저장 불러오기(서버 등록 전)', (await tid('ins-prep').count()) === 2 && (await nPhotos()) === before);
    // 12 네트워크 끊김 → 끊김 안내 → 다시 연결되면 자동 재전송
    // 11단계 1차부터 끊김 중 등록한 사진은 화면 목록 대신 이 기기 '보낼 사진' 대기열(브라우저 저장소)에 보관한다 — 화면을 떠나거나 새로고침해도 남도록.
    // 확인 기준(안내·사진 보존·자동 재전송·서버 2장 추가·임시저장 정리)은 그대로다.
    await page.context().setOffline(true);
    await tid('ins-upload').click();
    await page.waitForFunction(() => /네트워크 연결이 끊겼습니다/.test(document.querySelector('.ins-add')?.innerText || ''), null, { timeout: 20000 });
    ok('끊김 중 등록 실패 안내(사진은 이 기기 대기열에 보관)', (await tid('ins-prep').count()) === 0 && (await tid('outbox-count').innerText()) === '2' && /2장/.test(await tid('ins-queued').innerText()));
    ok('끊김 중에는 서버에 등록되지 않음', (await nPhotos()) === before);
    await page.context().setOffline(false);
    await page.waitForFunction(() => !document.querySelector('[data-testid="outbox-btn"]'), null, { timeout: 30000 });
    ok('다시 연결되면 자동 재전송·등록 완료', (await nPhotos()) === before + 2, `${before} → ${await nPhotos()}`);
    await page.reload(); await tid('ins-gallery').waitFor({ timeout: 20000 }); await page.waitForTimeout(800);
    ok('등록 후 임시저장 지워짐', (await tid('ins-drafts').count()) === 0);
    // 35·36 영상 구간·비슷한 장면 건너뛰기: 0~3초 회색, 3~6초 파란색 정지 화면(시험 영상)
    const vfile = `${process.env.TMPDIR || '/tmp'}/ins7-still.webm`;
    try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=gray:size=320x240:rate=10:duration=3', '-f', 'lavfi', '-i', 'color=c=blue:size=320x240:rate=10:duration=3', '-filter_complex', '[0:v][1:v]concat=n=2:v=1[v]', '-map', '[v]', '-c:v', 'libvpx', '-b:v', '200k', vfile]); }
    catch (e) { console.log(`SKIP 영상 구간(ffmpeg 없음: ${e.message.slice(0, 80)}) — 통과로 기록하지 않음`); return; }
    await tid('ins-video-file').setInputFiles(vfile);
    await tid('ins-video-every').selectOption('1'); await page.locator('.modal select').nth(1).selectOption('10'); await tid('ins-video-dedupe').check();
    await tid('ins-video-run').click(); await page.locator('[data-testid="ins-prep"]').first().waitFor({ timeout: 30000 }); await page.waitForTimeout(500);
    const n1 = await tid('ins-prep').count(); const note = await tid('ins-note').innerText().catch(() => '');
    ok('비슷한 장면 건너뛰기(정지 화면 2구간 → 2장)', n1 === 2 && /건너뛰고/.test(note), `${n1} ${note}`);
    for (let i = 0; i < n1; i++) await page.locator('[data-testid="ins-prep"]').first().getByRole('button', { name: '목록에서 빼기' }).click();
    await tid('ins-video-file').setInputFiles(vfile);
    await tid('ins-video-every').selectOption('1'); await page.locator('.modal select').nth(1).selectOption('10');
    await tid('ins-video-start').fill('3.5'); await tid('ins-video-end').fill('5.5');
    await tid('ins-video-run').click(); await page.locator('[data-testid="ins-prep"]').first().waitFor({ timeout: 30000 }); await page.waitForTimeout(500);
    const names = await page.locator('[data-testid="ins-prep"] input').evaluateAll((els) => els.map((e) => e.value));
    ok('영상 구간 선택(3.5~5.5초만)', names.length === 2 && names.every((n) => /00:0[3-5]/.test(n)), names.join(' | '));
    await shot('ins7-video-range');
    while (await tid('ins-prep').count()) await page.locator('[data-testid="ins-prep"]').first().getByRole('button', { name: '목록에서 빼기' }).click();
    await go(workPath);
  });

  await step('해상도 7종 가로 넘침 없음', async () => {
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) bad.push(`${w}px +${over}`);
      await shot(`ins-work-${w}`);
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });

  await step('사업장 계정: 남의 비공개 점검 안 보임·자기 점검 등록', async () => {
    const p = await login('ins-site@example.com', 'inssite123'); const prev = page; page = p;
    if (process.env.INS_DEBUG) p.on('response', (r) => { if (r.url().includes('/api/inspect')) console.error('DBG', r.status(), r.url()); });
    ok('메뉴 보임', (await page.locator('.nav a.nav-item:has-text("AI 현장점검")').count()) >= 1);
    await go('/inspect'); await page.waitForTimeout(800);
    ok('목록 비어 있음', /등록된 점검이 없습니다/.test(await page.locator('main').innerText()));
    ok('사업장 계정에 비용·사용량 화면 없음', (await tid('ins6-cost').count()) === 0);
    await go('/inspect/new'); await tid('ins-create').click(); await page.waitForURL(/\/inspect\/\w+$/, { timeout: 20000 });
    await tid('ins-gallery').waitFor({ timeout: 15000 }).catch(() => {});
    ok('사업장 계정 점검 생성', (await tid('ins-gallery').count()) === 1);
    await shot('ins-site');
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
{ // 7-T 73: 서버 로그 점검
  const log = srvLog.join('');
  const hits = [['사진 base64', /\/9j\/4|iVBORw0KGgo|data:image\//], ['인증 토큰', /Bearer\s+ey|eyJhbGciOi/], ['비밀번호', /admin1234|inssite123/], ['계정 주소', /[\w.-]+@example\.com/], ['Gemini 키', /test-gem-key/]]
    .filter(([, re]) => re.test(log)).map(([n]) => n);
  ok(`서버 로그에 사진 내용·토큰·비밀번호·계정 주소·키 없음(로그 ${log.length}자)`, !hits.length, hits.join(', '));
  if (OUT) writeFileSync(`${OUT}/server-log.txt`, log.replace(/[\w.-]+@example\.com/g, '<계정>'));
}
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
