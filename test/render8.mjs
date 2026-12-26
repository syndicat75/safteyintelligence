// 8단계 7차(8-T) 보고서 결과물 렌더 점검. phase8-t 시험이 P8T_SAMPLES 폴더에 저장한 결과물(월간 PPTX 16:9·4:3, 월간·1페이지·분기·연간 PDF, Excel, 인쇄용 HTML, 업무지시 Excel)을 직접 연다.
// 사용: P8T_SAMPLES=<폴더> node --test test/phase8-t.test.js 후 node test/render8.mjs <폴더>  (LibreOffice·pdftoppm·pdftotext 필요)
// 확인: 파일 열림(변환 성공)·쪽 수·한글 추출·깨진 글자(□·�) 없음·모든 글자가 쪽 안(잘림 없음)·첫 쪽 그림 생성. 1페이지 요약은 1쪽.
// 그림은 <폴더>/render/에 남겨 사람이 직접 본다(겹침·여백·사진 비율).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const jpeg = require('jpeg-js'); const { unzipSync } = require('fflate');
const DIR = process.argv[2];
if (!DIR || !existsSync(DIR)) { console.error('폴더를 지정하세요'); process.exit(2); }
const R = `${DIR}/render`; mkdirSync(R, { recursive: true });
const fails = []; let pass = 0;
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${x ? ` — ${x}` : ''}`; if (c) pass++; else fails.push(l); console.log(l); };
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 240000 });
const files = readdirSync(DIR).filter((f) => /^out-/.test(f) && statSync(`${DIR}/${f}`).isFile()).sort();
ok('점검할 결과물 파일 있음', files.length >= 9, `${files.length}개`);
// 글자 위치(bbox)로 쪽 밖으로 나간 글자 찾기
function outside(pdf) {
  const x = run('pdftotext', ['-bbox', pdf, '-']); const bad = []; let W = 0, H = 0, page = 0;
  for (const line of x.split('\n')) {
    const pm = /<page width="([\d.]+)" height="([\d.]+)"/.exec(line); if (pm) { W = Number(pm[1]); H = Number(pm[2]); page++; continue; }
    const wm = /<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([^<]*)</.exec(line);
    if (wm && (Number(wm[1]) < -0.5 || Number(wm[2]) < -0.5 || Number(wm[3]) > W + 0.5 || Number(wm[4]) > H + 0.5)) bad.push(`${page}쪽 '${wm[5]}'`);
  }
  return bad;
}
for (const f of files) {
  const p = `${DIR}/${f}`; const base = f.replace(/\./g, '_'); const ext = f.split('.').pop();
  try {
    if (f.endsWith('.jpg.zip')) {
      const z = unzipSync(new Uint8Array(readFileSync(p))); const imgs = Object.values(z).map((v) => jpeg.decode(Buffer.from(v), { useTArray: true }));
      ok(`${f} 비교 이미지 ${imgs.length}장`, imgs.length >= 1 && imgs.every((i) => i.width === 1600 && i.height > 900), imgs.map((i) => `${i.width}×${i.height}`).join(', ')); continue;
    }
    if (ext === 'zip') { const z = unzipSync(new Uint8Array(readFileSync(p))); ok(`${f} ZIP 열림`, Object.keys(z).length >= 3, Object.keys(z).join(', ')); continue; }
    if (ext === 'html') { const t = readFileSync(p, 'utf8'); ok(`${f} 인쇄용 HTML(스크립트 없음·한글·인쇄 스타일)`, !/<script/i.test(t) && (t.match(/[가-힣]/g) || []).length >= 100 && /@page|@media print/.test(t), `${t.length}자`); continue; } // 경영진 보고 HTML은 @media print를 쓴다
    if (ext === 'txt') { const t = readFileSync(p, 'utf8'); ok(`${f} 글(한글)`, (t.match(/[가-힣]/g) || []).length >= 50); continue; }
    let pdf = p;
    if (['pptx', 'xlsx'].includes(ext)) {
      run('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', R, p]);
      pdf = `${R}/${f.replace(/\.[^.]+$/, '')}.pdf`;
      if (!existsSync(pdf)) { ok(`${f} 변환`, false, 'PDF 없음'); continue; }
    }
    const info = run('pdfinfo', [pdf]); const pages = Number((info.match(/Pages:\s+(\d+)/) || [])[1] || 0);
    const text = run('pdftotext', ['-layout', pdf, '-']); const ko = (text.match(/[가-힣]/g) || []).length; const broken = (text.match(/[\uFFFD\u25A1]/g) || []).length;
    const bad = ext === 'xlsx' ? [] : outside(pdf); // Excel은 LibreOffice가 열 너비에 맞춰 쪽을 나누므로 위치 검사 제외
    run('pdftoppm', ['-png', '-r', '50', '-f', '1', '-l', '2', pdf, `${R}/${base}`]);
    const pngs = readdirSync(R).filter((x) => x.startsWith(`${base}-`) && x.endsWith('.png'));
    if (f === 'out-onepage.pdf') ok('경영진 1페이지 요약은 1쪽', pages === 1, `${pages}쪽`);
    ok(`${f} ${pages}쪽·한글 ${ko}자·깨짐 ${broken}·쪽 밖 글자 ${bad.length}·그림 ${pngs.length}`, pages >= 1 && ko >= 10 && broken === 0 && bad.length === 0 && pngs.length >= 1, bad.slice(0, 3).join(', '));
  } catch (e) { ok(`${f} 열기`, false, String(e.message).slice(0, 200)); }
}
console.log(`\n${pass} PASS / ${fails.length} FAIL`);
if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
