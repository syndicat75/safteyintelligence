// 10단계 결과물 렌더 점검: phase10-t 시험이 저장한 PDF·PPTX(P10T_SAMPLES 폴더)를 열어
// ① 모든 파일이 열리고 쪽이 있는지 ② 사진 순서가 새 순서인지(글자 추출) ③ 손그림(긴급·빨강) 영역이 실제 그림에 그려졌는지(화소) ④ 깨진 글자(undefined·NaN·[object) 없음.
// LibreOffice(soffice)·pdftotext·pdftoppm 필요. 사용: node test/render10.mjs <폴더>
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DIR = process.argv[2];
if (!DIR || !existsSync(DIR)) { console.error('사용: node test/render10.mjs <P10T_SAMPLES 폴더>'); process.exit(2); }
const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
const conv = `${DIR}/conv`; mkdirSync(conv, { recursive: true });
for (const f of readdirSync(DIR).filter((x) => x.endsWith('.pptx'))) {
  try { execFileSync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', conv, `${DIR}/${f}`], { stdio: 'ignore', timeout: 180000 }); } catch (e) { ok(`${f} PDF 변환`, false, e.message); }
}
const pdfs = [...readdirSync(DIR).filter((x) => x.endsWith('.pdf')).map((x) => `${DIR}/${x}`), ...readdirSync(conv).filter((x) => x.endsWith('.pdf')).map((x) => `${conv}/${x}`)];
ok('결과물 파일 7종(PDF 5·PPTX 변환 2)', pdfs.length >= 7, String(pdfs.length));
const text = (f, a = []) => execFileSync('pdftotext', ['-layout', ...a, f, '-'], { encoding: 'utf8' });
const pages = (f) => Number((execFileSync('pdfinfo', [f], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/) || [])[1] || 0);
const ORDER = ['순회3', '순회1', '순회2', '순회4', '순회5'];
for (const f of pdfs) {
  const name = f.split('/').pop(); let t = '';
  try { t = text(f); } catch (e) { ok(`${name} 열림`, false, e.message); continue; }
  ok(`${name} 쪽 있음`, pages(f) >= 1);
  ok(`${name} 깨진 글자 없음`, !/undefined|NaN|\[object/.test(t));
  if (/sheet|report/.test(name)) {
    const flat = t.replace(/\s+/g, '');
    const pos = ORDER.map((n) => flat.indexOf(n));
    const seen = pos.filter((p) => p >= 0);
    ok(`${name} 사진 순서(지적 사진 먼저)`, seen.length >= 1 && seen.every((p, i) => !i || p > seen[i - 1]), `${pos}`);
  }
}
// 손그림(긴급 #d92d20) 화소: 사진대지 1장씩 — 1쪽(손그림 있는 사진) vs 2쪽(표시 없는 사진)
const sheet1 = `${DIR}/s1-sheet-portrait-1.pdf`;
if (existsSync(sheet1)) {
  const png = require('pngjs').PNG;
  const redOf = (page) => {
    execFileSync('pdftoppm', ['-png', '-r', '60', '-f', String(page), '-l', String(page), sheet1, `${conv}/sheet1-p${page}`]);
    const file = readdirSync(conv).find((x) => x.startsWith(`sheet1-p${page}`) && x.endsWith('.png'));
    const img = png.sync.read(readFileSync(`${conv}/${file}`)); let n = 0;
    for (let i = 0; i < img.data.length; i += 4) { const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2]; if (r > 170 && g < 110 && b < 100) n++; }
    return n;
  };
  const p1 = redOf(1), p2 = redOf(2);
  ok('사진대지 1쪽(손그림 사진)에 빨강 영역', p1 > 300, `${p1}`);
  ok('사진대지 2쪽(표시 없는 사진)보다 빨강이 많음', p1 > p2 * 5 + 100, `${p1} vs ${p2}`);
} else ok('사진대지 1장씩 파일', false, sheet1);
console.log(`${results.length - fails.length}/${results.length} 통과`);
process.exit(fails.length ? 1 : 0);
