// 5.5-I 교육 PPT·교안·자막(SRT) 화면 점검(브라우저). 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 확인: 만들기 마법사(난이도 자동·업종 관련 자료 추천·표준 구성 17종·글꼴) → 슬라이드 17장(흐름도·비교·정답 및 해설) →
// 핵심 메시지 띠·그림 자리/그림 올리기·순서 바꾸기 후 목차 경고 → 목차 다시 만들기 → 문장 다듬기(AI 미연동 안내) →
// 대본·내레이션·자막 미리보기·내려받기(Word·TXT·SRT·PPTX·인쇄용 PDF) → 기존 SRT 검사·규칙 정리·순번/타임코드 유지·EUC-KR 파일 →
// 조회 전용 계정(편집 화면 대신 안내, 오류 알림 없음) → 해상도 7종 가로 넘침.
// 사용: npm run build 후 에뮬레이터 실행 상태에서 node test/ui-edu55.mjs [캡처 폴더]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const JSZip = require('jszip');
const iconv = require('iconv-lite');
const { Resvg } = require('@resvg/resvg-js');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3353;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, PORT: String(PORT), CRON_SECRET: 'edu55', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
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
const panel = () => tid('ppt-edukit-bar').locator('xpath=..');
const thumbs = () => page.locator('.ppt-edit > div').first().locator(':scope > div');
const big = () => page.locator('.ppt-edit > div').nth(1).locator('[data-testid="ppt-preview"]').first();
const right = () => page.locator('.ppt-edit > div').nth(1);
const pick = async (label) => {
  const n = await thumbs().count();
  for (let i = 0; i < n; i++) {
    const t = (await thumbs().nth(i).locator('.small').first().innerText()).replace(/^\d+\.\s*/, '');
    if (t.startsWith(label)) { await thumbs().nth(i).click(); await page.waitForTimeout(250); return i; }
  }
  throw new Error(`슬라이드 없음: ${label}`);
};
const thumbLabels = async () => { const n = await thumbs().count(); const out = []; for (let i = 0; i < n; i++) out.push((await thumbs().nth(i).locator('.small').first().innerText()).replace(/^\d+\.\s*/, '').trim()); return out; };
const download = async (click) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click()]); return { name: dl.suggestedFilename(), buf: readFileSync(await dl.path()) }; };
const saveSlides = async () => { await panel().getByRole('button', { name: '저장', exact: true }).click(); return toast(/^저장했습니다/); };

let browser; let pptId = null;
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  TOKEN = await signIn('admin@example.com', 'admin1234');
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[평가I] 레미콘 사업장(가상)', industry: '레미콘' } })).body.record;
  const inc = (await api('POST', '/api/records', { type: 'incident', force: true, data: { title: '[평가I] 컨베이어 청소 중 끼임(가상)', industries: ['레미콘'], accidentType: '끼임', overview: '운전 중인 컨베이어 테일 풀리 주변을 청소하던 중 장갑이 벨트에 말려 들어감', directCause: '운전 중 청소\n방호덮개 개방 상태', prevention: '청소·정비 전 운전 정지\n잠금장치 및 표지 부착' } })).body.record;
  const ra = (await api('POST', '/api/records', { type: 'ra', data: { title: '[평가I] 컨베이어 정비 위험성평가(가상)', site: site.id, raMethod: '빈도·강도법', freqMax: 5, sevMax: 4, sheetRows: [
    { process: '[평가I] 정비', work: '벨트 교체', step: '운전 정지·잠금', hazard: '오조작 재가동', measures: '전원 차단 후 잠금장치', freq: 2, sev: 4 },
    { process: '[평가I] 정비', work: '벨트 교체', step: '벨트 분해', hazard: '중량물 취급', measures: '2인 1조 작업', freq: 2, sev: 3 },
    { process: '[평가I] 정비', work: '벨트 교체', step: '시운전 전 확인', hazard: '방호덮개 미설치', measures: '덮개 설치 확인 후 시운전', freq: 1, sev: 4 },
  ] } })).body.record;
  ok('시험 자료 준비(에뮬레이터·가상 자료)', !!(site?.id && inc?.id && ra?.id));
  await api('POST', '/api/users', { email: 'edu-viewer@example.com', name: '[평가I] 조회자', password: 'eduview123', role: 'viewer' });

  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } }); // 로캘이 없으면 브라우저가 한글 파일 이름을 'download'로 바꿈(시험 환경 한정)
  const login = async (email, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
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

  await step('만들기 마법사: 난이도 자동·업종 추천·표준 17종·글꼴', async () => {
    await go('/ppt/new'); await tid('ppt-level').waitFor({ timeout: 15000 });
    await page.locator('label:has-text("교육 제목") input').fill('[평가I] 컨베이어 끼임 예방(가상)');
    await page.locator('label:has-text("교육 대상 구분") select').selectOption('채용 시 교육');
    ok('난이도 자동(채용 시 교육 → 기초)', (await tid('ppt-level').inputValue()) === '기초');
    await page.locator('label:has-text("교육 대상 구분") select').selectOption({ index: 0 });
    const lv0 = await tid('ppt-level').inputValue();
    await page.locator('label:has-text("교육 대상 구분") select').selectOption('채용 시 교육');
    ok('대상을 바꾸면 난이도도 따라 바뀜', ['기초', '일반', '심화'].includes(lv0) && (await tid('ppt-level').inputValue()) === '기초', lv0);
    await page.locator('label.check:has-text("레미콘") input').first().check();
    await page.getByRole('button', { name: '다음', exact: true }).click(); await page.waitForTimeout(300);
    ok('업종 관련 자료 추천(1건 이상)', /업종\(레미콘\) 관련으로 등록된 자료 [1-9]/.test(await tid('ppt-ind').innerText()), await tid('ppt-ind').innerText());
    await tid('ppt-ind').locator('label:has-text("업종 관련만 보기") input').check(); await page.waitForTimeout(200);
    const onlyInd = await page.locator('table.tbl tbody tr').count();
    await tid('ppt-ind').locator('label:has-text("업종 관련만 보기") input').uncheck(); await page.waitForTimeout(200);
    ok('업종 관련만 보기(목록이 줄어듦)', onlyInd >= 1 && onlyInd <= (await page.locator('table.tbl tbody tr').count()), String(onlyInd));
    await page.getByPlaceholder('제목·관리번호 검색').fill('[평가I]'); await page.waitForTimeout(300);
    const rows = page.locator('table.tbl tbody tr');
    for (let i = 0; i < await rows.count(); i++) { const t = await rows.nth(i).innerText(); if (/컨베이어 청소 중 끼임|컨베이어 정비 위험성평가/.test(t)) await rows.nth(i).locator('input[type=checkbox]').check(); }
    ok('근거 자료 2건 선택', (await page.locator('text=/선택 2건/').count()) > 0);
    await page.getByRole('button', { name: '다음', exact: true }).click(); await page.waitForTimeout(300);
    await tid('ppt-std17').click(); await page.waitForTimeout(200);
    ok('표준 구성 17종 모두 선택', (await page.locator('text=/선택 17개/').count()) > 0);
    await tid('ppt-font').fill('맑은 고딕');
    await shot('edu-wizard-blocks');
    await page.getByRole('button', { name: '다음', exact: true }).click(); await page.waitForTimeout(300);
    const sum = await page.locator('.card.card-b p').first().innerText();
    ok('확인 단계 요약(난이도·근거·구성·글꼴)', /난이도 기초/.test(sum) && /근거 자료 2건/.test(sum) && /구성 요소 17개/.test(sum) && /글꼴 맑은 고딕/.test(sum), sum);
    ok('AI 미연동이면 AI 초안 버튼 잠금·안내', await page.getByRole('button', { name: 'AI 문장 초안 포함' }).isDisabled() && (await page.locator('text=/AI 사용 불가/').count()) > 0);
    await page.getByRole('button', { name: '근거 자료로 만들기(AI 사용 안 함)' }).click();
    ok('슬라이드 17장 생성 안내', await toast(/슬라이드 17장을 만들었습니다/, 20000));
    await page.waitForURL(/\/ppts\/\d+/, { timeout: 15000 }); pptId = Number(page.url().match(/\/ppts\/(\d+)/)[1]);
    await tid('ppt-edukit-bar').waitFor({ timeout: 15000 });
    const labels = await thumbLabels();
    ok('편집 화면 슬라이드 17장(표준 순서)', labels.length === 17 && labels[0].startsWith('표지') && labels[1].startsWith('교육 목표') && labels[2].startsWith('교육 목차') && labels[16].startsWith('근거 및 출처'), labels.join(','));
    ok('글꼴·난이도 표시(맑은 고딕·기초)', (await panel().getByLabel('글꼴').inputValue()) === '맑은 고딕' && (await tid('ppt-panel-level').inputValue()) === '기초');
  });

  await step('흐름도·비교·정답 및 해설 미리보기', async () => {
    await pick('올바른 작업절차');
    ok('작업절차 = 흐름도(위험성평가 단계 3개)', (await big().locator('[data-testid="ppt-flow-step"]').count()) === 3 && (await big().innerText()).includes('벨트 분해'));
    ok('흐름도 편집 칸 안내(한 줄에 한 단계)', (await right().locator('text=/작업 단계\\(한 줄에 한 단계/').count()) > 0);
    await pick('잘못된 행동과 올바른 행동 비교');
    const cmp = await big().innerText();
    ok('비교 슬라이드 머리글 2개', cmp.includes('잘못된 행동') && cmp.includes('올바른 행동'), cmp.slice(0, 80));
    await pick('정답 및 해설');
    ok('정답 및 해설(확인 퀴즈 정답)', /정답 O/.test(await big().innerText()));
    await shot('edu-compare');
  });

  await step('핵심 메시지 띠·그림 자리·그림 올리기 → 저장', async () => {
    await pick('핵심 안전수칙');
    ok('핵심 메시지 비우면 띠 없음', !(await big().locator('[data-testid="ppt-key"]').count()));
    await tid('ppt-key-input').fill('청소 전 반드시 운전 정지·잠금'); await page.waitForTimeout(200);
    ok('핵심 메시지 띠 미리보기', (await big().locator('[data-testid="ppt-key"]').innerText()).includes('청소 전 반드시 운전 정지·잠금'));
    await pick('주요 위험요인');
    await right().locator('label:has-text("배치") select').selectOption('imageText'); await page.waitForTimeout(200);
    ok('그림 없으면 넣을 자리 표시', await big().locator('[data-testid="ppt-img-slot"]').isVisible());
    const png = new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="200"><rect width="800" height="200" fill="#1F5FD1"/></svg>').render().asPng();
    await tid('ppt-img-upload').setInputFiles({ name: '현장사진_가상.png', mimeType: 'image/png', buffer: png });
    ok('그림 올리기 안내', await toast(/그림을 넣었습니다/, 20000));
    ok('그림 넣으면 자리 표시 사라짐', !(await big().locator('[data-testid="ppt-img-slot"]').count()));
    await right().locator('label:has-text("출처") input').fill('[가상] 자체 촬영');
    ok('저장', await saveSlides());
    const sl = (await api('GET', `/api/ppts/${pptId}/slides`)).body.slides;
    const hz = sl.find((x) => x.block === 'hazard'); const rl = sl.find((x) => x.block === 'rules');
    ok('서버: 핵심 메시지·그림(출처) 저장', rl.key === '청소 전 반드시 운전 정지·잠금' && hz.layout === 'imageText' && hz.image?.fileId > 0 && hz.image.source === '[가상] 자체 촬영', JSON.stringify([rl.key, hz.layout, hz.image]));
    await shot('edu-image');
  });

  await step('순서 바꾸기 → 목차 경고 → 목차 다시 만들기', async () => {
    const i = await pick('현장 실습');
    await right().getByRole('button', { name: '▲ 위로' }).click(); await page.waitForTimeout(200);
    ok('순서 바뀜(한 칸 위)', (await thumbLabels())[i - 1].startsWith('현장 실습'));
    ok('저장', await saveSlides());
    await pick('교육 목차');
    const warn = await right().locator('text=/⚠ 목차/').count();
    ok('목차 경고 표시(본문 순서와 다름)', warn > 0);
    await right().getByRole('button', { name: '근거 자료로 다시 만들기' }).click();
    ok('다시 만들기 안내', await toast(/다시 만들었습니다/));
    await page.waitForTimeout(300);
    ok('목차 경고 사라짐', !(await right().locator('text=/⚠ 목차/').count()));
    const ag = (await api('GET', `/api/ppts/${pptId}/slides`)).body.slides.find((x) => x.block === 'agenda');
    const items = [...ag.bullets, ...ag.bullets2].map((x) => x.replace(/^\d+\.\s*/, ''));
    const titles = (await api('GET', `/api/ppts/${pptId}/slides`)).body.slides.filter((x) => !['cover', 'agenda'].includes(x.block)).map((x) => x.title);
    ok('서버: 목차 = 현재 본문 제목·순서', JSON.stringify(items) === JSON.stringify(titles), JSON.stringify(items));
  });

  await step('문장 하나 다듬기: AI 미연동이면 안내만', async () => {
    await pick('핵심 안전수칙');
    ok('문장 다듬기 칸 표시', await tid('ppt-sentence').isVisible());
    ok('AI 미연동: 다듬기 버튼 잠금·직접 수정 안내', await tid('ppt-polish').isDisabled() && /AI 미연동|AI 사용 불가/.test(await tid('ppt-polish-off').innerText()));
    ok('제안 결과 없음(분석된 것처럼 보이지 않음)', !(await tid('ppt-polish-cand').count()));
  });

  await step('대본·내레이션·자막 미리보기', async () => {
    await tid('ppt-kit').click(); await tid('ppt-kit-view').waitFor({ timeout: 15000 });
    const v = await tid('ppt-kit-view').innerText();
    ok('강사용 대본 17장', /17\. /.test(v) && v.includes('1. '), v.slice(0, 80));
    await tid('ppt-kit-view').getByRole('button', { name: '내레이션 원고' }).click(); await page.waitForTimeout(200);
    ok('내레이션 원고 표시', /\[슬라이드 \d+\]/.test(await tid('ppt-kit-view').innerText()));
    await tid('ppt-kit-view').getByRole('button', { name: /자막 초안\(\d+개\)/ }).click(); await page.waitForTimeout(200);
    ok('자막 초안(SRT) 표시', /00:00:00,000 --> /.test(await tid('ppt-kit-view').innerText()));
    await shot('edu-kit');
    await tid('ppt-kit').click(); await page.waitForTimeout(200);
    ok('미리보기 닫기', !(await tid('ppt-kit-view').count()));
  });

  await step('내려받기: 대본(Word)·내레이션(TXT)·자막(SRT)·PPTX·인쇄용 PDF', async () => {
    let f = await download(() => tid('ppt-script').click());
    ok('강사용 대본 Word', /_강사용_발표대본\.docx$/.test(f.name) && f.buf.slice(0, 2).toString() === 'PK', f.name);
    const doc = await (await JSZip.loadAsync(f.buf)).file('word/document.xml').async('string');
    ok('대본에 핵심 메시지 포함', doc.includes('청소 전 반드시 운전 정지·잠금'));
    f = await download(() => tid('ppt-narration').click());
    ok('내레이션 TXT(UTF-8 BOM)', /_내레이션_원고\.txt$/.test(f.name) && f.buf.slice(0, 3).toString('hex') === 'efbbbf', f.name);
    f = await download(() => tid('ppt-srt').click());
    ok('자막 초안 SRT(1번·00:00:00,000부터)', /_자막_초안\.srt$/.test(f.name) && /^(\ufeff)?1\r?\n00:00:00,000 --> /.test(f.buf.toString('utf8')), f.name);
    f = await download(() => panel().getByRole('button', { name: 'PPTX', exact: true }).click());
    const zip = await JSZip.loadAsync(f.buf);
    const slideFiles = Object.keys(zip.files).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k));
    const allXml = (await Promise.all(slideFiles.map((k) => zip.file(k).async('string')))).join('\n');
    ok('PPTX 17장·맑은 고딕·한국어 문단·핵심 띠·그림', /\.pptx$/.test(f.name) && slideFiles.length === 17 && allXml.includes('typeface="맑은 고딕"') && allXml.includes('lang="ko-KR"') && allXml.includes('청소 전 반드시 운전 정지·잠금') && allXml.includes('<p:pic>'), `${f.name} ${slideFiles.length}`);
    f = await download(() => panel().getByRole('button', { name: 'PDF(인쇄용)', exact: true }).click());
    ok('인쇄용 PDF', /_인쇄용\.pdf$/.test(f.name) && f.buf.slice(0, 4).toString() === '%PDF', f.name);
  });

  await step('자막(SRT) 검사·규칙 정리: 순번·타임코드 유지, EUC-KR 파일', async () => {
    await go('/ppt/srt'); await tid('srt-input').waitFor({ timeout: 15000 });
    ok('AI 미연동: AI 교정 버튼 잠금·안내', await tid('srt-ai').isDisabled() && /AI 미연동|사용 불가/.test(await tid('srt-ai-off').innerText()));
    const srt = '1\r\n00:00:01.000 --> 00:00:03,500\r\n안전모를  착용 하세요 .\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\n작업 전 3분 동안\r\n주변을 확인합니다\r\n\r\n3\r\n00:00:06,500 --> 00:00:08,000\r\n몇일 뒤 점검 되요\r\n\r\n5\r\n00:00:08,500 --> 00:00:11,000\r\n정비가 끝나면 덮개를 닫고\r\n시운전 전에 주변을 확인\r\n';
    await tid('srt-file').setInputFiles({ name: '교육영상_가상.srt', mimeType: 'text/plain', buffer: iconv.encode(srt, 'euc-kr') });
    await page.waitForTimeout(300);
    ok('EUC-KR 파일 인식(글자 깨짐 없음)', /EUC-KR/.test(await tid('srt-input').innerText()) && (await page.getByLabel('SRT 내용').inputValue()).includes('안전모를'));
    await tid('srt-check').click(); await tid('srt-check-result').waitFor({ timeout: 10000 });
    const cr = await tid('srt-check-result').innerText();
    ok('검사: 자막 4개·순번 경고·표기 확인 후보(며칠·돼요)', /자막 4개/.test(cr) && /순번/.test(cr) && cr.includes("'며칠'") && cr.includes("'돼요'"), cr.slice(0, 160));
    await tid('srt-rule').click(); await tid('srt-result').waitFor({ timeout: 10000 });
    ok('규칙 정리: 1번 자막만 바뀜', (await page.locator('[data-testid^="srt-change-"]').count()) === 1 && await tid('srt-change-1').isVisible());
    let f = await download(() => tid('srt-download').click());
    let txt = f.buf.toString('utf8');
    ok('교정본 이름·UTF-8', f.name === '교육영상_가상_교정.srt', f.name);
    ok('순번(5 유지)·타임코드(점 표기 유지)·줄바꿈(CRLF) 그대로', txt.includes('1\r\n00:00:01.000 --> 00:00:03,500\r\n안전모를 착용 하세요.') && txt.includes('\r\n5\r\n00:00:08,500 --> 00:00:11,000\r\n'), JSON.stringify(txt.slice(0, 120)));
    ok('고치지 않은 자막(숫자·줄 나눔) 그대로', txt.includes('작업 전 3분 동안\r\n주변을 확인합니다'));
    await tid('srt-change-1').locator('input[type=checkbox]').uncheck(); await page.waitForTimeout(150);
    f = await download(() => tid('srt-download').click());
    ok('적용 해제하면 원문 그대로', f.buf.toString('utf8').includes('안전모를  착용 하세요 .'));
    await page.locator('label.check:has-text("순번을 1부터 다시 매기기") input').check();
    await tid('srt-rule').click(); await page.waitForTimeout(800);
    f = await download(() => tid('srt-download').click()); txt = f.buf.toString('utf8');
    ok('순번 다시 매기기(1~4)·타임코드 유지', /\r\n4\r\n00:00:08,500 --> 00:00:11,000\r\n/.test(txt) && !/\r\n5\r\n/.test(txt) && txt.includes('00:00:01.000 --> 00:00:03,500'), JSON.stringify(txt.slice(-120)));
    await shot('edu-srt');
  });

  await step('해상도 7종: PPT 편집·자막 화면 가로 넘침 없음', async () => {
    const bad = [];
    for (const path of [`/ppts/${pptId}`, '/ppt/srt']) {
      await go(path); await page.waitForTimeout(800);
      for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [430, 932], [390, 844], [360, 800]]) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 1) bad.push(`${path} ${w}px +${over}`);
        if (w === 390) await shot(`edu-390-${path.includes('srt') ? 'srt' : 'ppt'}`);
      }
      await page.setViewportSize({ width: 1366, height: 860 });
    }
    ok('7종 해상도 가로 넘침 없음', !bad.length, bad.join(' | '));
  });

  await step('조회 전용 계정: 편집 화면 대신 안내(오류 알림 없음)', async () => {
    const p = await login('edu-viewer@example.com', 'eduview123'); const prev = page; page = p;
    await go(`/ppts/${pptId}`); await page.waitForTimeout(1200);
    ok('PPT 상세: 편집 권한 안내', await tid('ppt-viewonly').isVisible());
    ok('불러오는 중 멈춤·오류 알림 없음', !(await page.locator('text=/슬라이드를 불러오는 중/').count()) && !(await toasts()).some((x) => /권한|403|실패/.test(x)), JSON.stringify(await toasts()));
    ok('메뉴에 자막(SRT) 없음', !(await page.locator('nav a[href="/ppt/srt"]').count()));
    await go('/ppt/srt'); await page.waitForTimeout(600);
    ok('자막 화면 직접 접근: 편집 권한 안내만', (await page.locator('text=/편집 권한/').count()) > 0 && !(await tid('srt-input').count()));
    await p.context().close(); page = prev;
  });
  await browser.close();
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
