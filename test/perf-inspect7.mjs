// 7-H 대량 사진 모의시험: 1·5·10·30·50·100장 등록 → 2장씩 일괄 분석(모의 Gemini) → 보고서 PDF → 자료실 조회.
// 실제 AI 호출 없음(로컬 모의 서버). 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지.
// 사용: FIREBASE_*_EMULATOR_HOST 지정 후 node test/perf-inspect7.mjs [결과 폴더] [장수 목록 예: 1,5,10]
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';

const req = createRequire(import.meta.url);
const jpeg = req('jpeg-js');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!AUTH || !FS || !process.env.FIREBASE_STORAGE_EMULATOR_HOST) { console.error('에뮬레이터 환경변수가 필요합니다.'); process.exit(2); }
const OUT = process.argv[2] || ''; const SIZES = (process.argv[3] || '1,5,10,30,50,100').split(',').map(Number).filter((n) => n > 0 && n <= 100);
const PORT = 3369, BASE = `http://127.0.0.1:${PORT}`;
const results = []; const fails = [];
const ok = (name, cond, info = '') => { results.push(name); if (!cond) fails.push(`FAIL ${name} ${info}`); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ` — ${info}` : ''}`); };

// 시험용 생성 이미지(장마다 다른 무늬 → 중복 판정 피함). 실제 현장 사진 아님.
function makeJpeg(w, h, seed) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; const band = Math.floor((x + seed * 37) / 40) % 2; const v = band ? 170 : 120;
    data[o] = (v + seed * 13) % 256; data[o + 1] = v; data[o + 2] = (v + ((x * y + seed) % 50)) % 256; data[o + 3] = 255;
  }
  return jpeg.encode({ data, width: w, height: h }, 80).data;
}

let calls = 0;
const gem = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', (c) => { b += c; });
  rq.on('end', () => {
    rs.setHeader('Content-Type', 'application/json');
    if (rq.method === 'GET') return rs.end(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }));
    calls++;
    const out = { sceneFacts: ['[모의] 시험 이미지'], hazards: [{ name: '[모의] 통로 확인', category: '통로 확보 상태', priority: 'check', box_2d: [100, 100, 400, 500] }] };
    setTimeout(() => rs.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }] })), 150); // 응답 지연 흉내
  });
});
await new Promise((r) => gem.listen(0, '127.0.0.1', r));
await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
const env = { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1',
  VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: 'test-gem-key', GEMINI_BASE_URL: `http://127.0.0.1:${gem.address().port}`, GEMINI_MODEL: '', OPENAI_API_KEY: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: new URL('..', import.meta.url).pathname, env, stdio: ['ignore', 'ignore', 'inherit'] });
const report = [];
try {
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const call = async (method, url, body, tok) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const signIn = async (email, password) => (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).idToken;
  await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false });
  const admin = await signIn('admin@example.com', 'admin1234');
  // 6차 사용자별 하루 한도(기본 10장)는 대량 처리 측정에서는 끈다(한도 동작은 phase7-inspect 19절에서 확인)
  await call('PUT', '/api/inspect/settings', { aiEnabled: true, maxPhotos: 100, userDaily: 0 }, admin);
  await call('PUT', '/api/settings', { limits3: { inspectDaily: 1000 } }, admin);
  const thumb = makeJpeg(160, 120, 999);
  let seedBase = 0;
  for (const n of SIZES) {
    const ins = (await call('POST', '/api/inspect', { title: `[시험7-대량] ${n}장`, type: '정기점검', industry: '레미콘' }, admin)).body.inspection;
    const t0 = Date.now(); let upOk = 0;
    for (let i = 0; i < n; i++) {
      const fd = new FormData(); fd.append('work', new Blob([makeJpeg(1280, 960, seedBase + i + 1)], { type: 'image/jpeg' }), 'w.jpg'); fd.append('thumb', new Blob([thumb], { type: 'image/jpeg' }), 't.jpg');
      fd.append('name', `대량 ${i + 1}`); fd.append('masks', '[{"x":0,"y":0,"w":40,"h":40,"kind":"solid"}]');
      const r = await fetch(`${BASE}/api/inspect/${ins.id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${admin}` }, body: fd });
      if (r.status === 200) upOk++;
    }
    seedBase += n;
    const tUp = Date.now() - t0;
    const photos = (await call('GET', `/api/inspect/${ins.id}`, null, admin)).body.photos;
    // 화면의 일괄 분석과 같은 방식: 2장씩 동시에
    const before = calls; const t1 = Date.now(); let idx = 0; let aOk = 0; const errs = [];
    const worker = async () => { while (idx < photos.length) { const p = photos[idx++]; const r = await call('POST', `/api/inspect/photos/${p.id}/analyze`, { consent: true }, admin); if (r.status === 200) aOk++; else errs.push(`${r.status} ${r.body.error}`); } };
    await Promise.all([worker(), worker()]);
    const tAn = Date.now() - t1;
    // 보고서: 20장씩 나눠 만든다. 각 부 크기가 4MB 이하인지 확인(서버 함수 응답 크기 제한 대비)
    const t2 = Date.now(); const pdf = await fetch(`${BASE}/api/inspect/${ins.id}/report?format=pdf`, { headers: { Authorization: `Bearer ${admin}` } }); const pdfBuf = Buffer.from(await pdf.arrayBuffer()); const tPdf = Date.now() - t2;
    const nParts = Number(pdf.headers.get('x-report-parts')); let maxKB = Math.round(pdfBuf.length / 1024);
    for (let pt = 2; pt <= nParts; pt++) { const r = await fetch(`${BASE}/api/inspect/${ins.id}/report?format=pdf&part=${pt}`, { headers: { Authorization: `Bearer ${admin}` } }); const b2 = Buffer.from(await r.arrayBuffer()); maxKB = Math.max(maxKB, Math.round(b2.length / 1024)); }
    const pptx = await fetch(`${BASE}/api/inspect/${ins.id}/report?format=pptx`, { headers: { Authorization: `Bearer ${admin}` } }); const pptxKB = Math.round(Buffer.from(await pptx.arrayBuffer()).length / 1024);
    ok(`${n}장: 보고서 ${nParts}부(20장씩)·각 부 4MB 이하`, nParts === Math.ceil(n / 20) && maxKB <= 4096 && pptxKB <= 4096, `최대 PDF ${maxKB}KB · PPTX ${pptxKB}KB`);
    const t3 = Date.now(); const lib = (await call('GET', '/api/inspect/library', null, admin)).body; const tLib = Date.now() - t3;
    ok(`${n}장: 등록 ${upOk}/${n}`, upOk === n);
    ok(`${n}장: 분석 ${aOk}/${n}(AI 호출 ${calls - before}회)`, aOk === n && calls - before === n, errs.slice(0, 3).join(' | '));
    ok(`${n}장: 보고서 PDF`, pdf.status === 200 && pdfBuf.subarray(0, 4).toString() === '%PDF', `${pdf.status}`);
    ok(`${n}장: 자료실 조회`, lib.total >= n);
    report.push({ n, uploadMs: tUp, analyzeMs: tAn, perPhotoAnalyzeMs: Math.round(tAn / n), pdfMs: tPdf, pdfKB: Math.round(pdfBuf.length / 1024), maxPartKB: maxKB, pptxKB, parts: nParts, libraryMs: tLib, libraryTotal: lib.total });
    if (OUT) { mkdirSync(OUT, { recursive: true }); if (n === Math.max(...SIZES)) writeFileSync(`${OUT}/report-${n}.pdf`, pdfBuf); }
  }
  // 한도: 남은 한도보다 많으면 한도에서 멈춤(결과를 만들지 않음)
  await call('PUT', '/api/settings', { limits3: { inspectDaily: 0 } }, admin);
  const ins = (await call('POST', '/api/inspect', { title: '[시험7-대량] 한도' }, admin)).body.inspection;
  const fd = new FormData(); fd.append('work', new Blob([makeJpeg(640, 480, 5000)], { type: 'image/jpeg' }), 'w.jpg'); fd.append('masks', '[{"x":0,"y":0,"w":40,"h":40,"kind":"solid"}]');
  const up = await (await fetch(`${BASE}/api/inspect/${ins.id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${admin}` }, body: fd })).json();
  const before = calls; const lim = await call('POST', `/api/inspect/photos/${up.photo.id}/analyze`, { consent: true }, admin);
  ok('한도 0: 분석 거부·AI 호출 없음', lim.status >= 400 && calls === before, `${lim.status} ${lim.body.error}`);
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); gem.close(); }
console.log('\n장수 | 등록(ms) | 일괄 분석(ms) | 장당 분석(ms) | PDF 1부(ms) | PDF 1부(KB) | 부 수 | 최대 부(KB) | PPTX 1부(KB) | 자료실 조회(ms)');
for (const r of report) console.log(`${r.n} | ${r.uploadMs} | ${r.analyzeMs} | ${r.perPhotoAnalyzeMs} | ${r.pdfMs} | ${r.pdfKB} | ${r.parts} | ${r.maxPartKB} | ${r.pptxKB} | ${r.libraryMs}`);
if (OUT) writeFileSync(`${OUT}/perf.json`, JSON.stringify(report, null, 2));
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
