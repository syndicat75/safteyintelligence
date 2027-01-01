// 7단계 7차(7-T) 결과물 렌더 점검. ui-inspect7가 저장한 파일(PPTX·PDF·Excel·JPG·HTML)을 직접 열어 그림으로 바꾼다.
// 사용: node test/ui-inspect7.mjs <폴더> 실행 후 node test/render-inspect7.mjs <폴더>  (LibreOffice·pdftoppm·pdftotext 필요)
// 확인: 파일이 열림(변환 성공), 쪽 수 1 이상, 한글 글자 추출, 첫 쪽 그림 생성. 그림은 <폴더>/render/에 남겨 사람이 직접 본다.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const jpeg = require('jpeg-js');
const DIR = process.argv[2];
if (!DIR || !existsSync(DIR)) { console.error('폴더를 지정하세요'); process.exit(2); }
const R = `${DIR}/render`; mkdirSync(R, { recursive: true });
const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${x ? ` — ${x}` : ''}`; results.push(l); if (!c) fails.push(l); console.log(l); };
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 });
const files = readdirSync(DIR).filter((f) => /^(out-|ins-report|ins-annotated)/.test(f) && statSync(`${DIR}/${f}`).isFile());
ok('점검할 결과물 파일 있음', files.length >= 10, `${files.length}개`);
for (const f of files) {
  const p = `${DIR}/${f}`; const base = f.replace(/\.[^.]+$/, ''); const ext = f.split('.').pop();
  try {
    if (ext === 'jpg') {
      const img = jpeg.decode(readFileSync(p), { useTArray: true });
      ok(`${f} 그림 열림`, img.width > 300 && img.height > 200, `${img.width}×${img.height}`); continue;
    }
    if (ext === 'html') {
      const t = readFileSync(p, 'utf8');
      ok(`${f} HTML(스크립트 없음·한글)`, !/<script/i.test(t) && /[가-힣]/.test(t), `${t.length}자`); continue;
    }
    let pdf = p;
    if (['pptx', 'xlsx', 'docx'].includes(ext)) {
      run('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', R, p]);
      pdf = `${R}/${base}.pdf`;
      if (!existsSync(pdf)) { ok(`${f} 변환`, false, 'PDF 없음'); continue; }
    }
    const info = run('pdfinfo', [pdf]); const pages = Number((info.match(/Pages:\s+(\d+)/) || [])[1] || 0);
    const text = run('pdftotext', ['-layout', pdf, '-']);
    const ko = (text.match(/[가-힣]/g) || []).length;
    run('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '2', pdf, `${R}/${base}`]);
    const pngs = readdirSync(R).filter((x) => x.startsWith(`${base}-`) && x.endsWith('.png'));
    ok(`${f} 열림·${pages}쪽·한글 ${ko}자·그림 ${pngs.length}장`, pages >= 1 && ko >= 10 && pngs.length >= 1);
    // 모의 표시와 AI 초안 구분 문구(점검 결과물)
    if (/ins-report|out-(request|findings|sheet)/.test(f)) ok(`${f} 'AI 초안' 또는 검토 구분 문구`, /AI|초안|검토/.test(text));
  } catch (e) { ok(`${f} 처리`, false, String(e.message).split('\n')[0].slice(0, 160)); }
}
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length}`);
process.exit(fails.length ? 1 : 0);
