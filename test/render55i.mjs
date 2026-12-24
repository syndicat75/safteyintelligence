// 5.5-I 교육 PPT 실제 파일 렌더링 점검. 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지(AI 키 없이 규칙 초안).
// 표준 17종 + 추가 구성 요소로 PPT를 만들고 16:9·4:3 PPTX와 PDF(기본·인쇄용)를 저장한 뒤 아래를 자동으로 확인한다.
//  1) 슬라이드 밖으로 나간 도형·글상자·그림  2) 글상자끼리 겹침(흐름도 번호 원처럼 의도한 포함은 제외)  3) 그림 비율(원본과 같은지)
//  4) 빈 슬라이드  5) 페이지 순서(PPTX 제목 순서 = 서버 PDF 쪽 순서 = LibreOffice 변환 PDF 쪽 순서)  6) 목차와 본문 제목 일치
//  7) 글자 잘림(서버 PDF 각 쪽에 그 슬라이드 문장이 모두 들어 있는지)  8) 표 넘침(표 아래 끝이 슬라이드 안)  9) 글꼴(서버 PDF는 Noto Sans KR 내장)
// 그 다음 LibreOffice(soffice)로 PPTX를 PDF·PNG로 바꿔 사람이 눈으로 확인할 수 있게 저장한다(PowerPoint 실물 확인은 미검증으로 기록).
// 사용: 에뮬레이터 실행 상태에서 node test/render55i.mjs <저장 폴더>
import { spawn, execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile); // 오래 걸리는 변환은 비동기로(동기로 막으면 서버와의 연결이 끊긴 줄 모르고 다시 써서 요청이 실패함)
import { writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const { Resvg } = require('@resvg/resvg-js');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || './render55i'; mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3354, BUCKET = `${PROJECT}.appspot.com`;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: BUCKET, PORT: String(PORT), CRON_SECRET: 'r55i', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
proc.on('exit', (code, sig) => console.error(`서버 종료 code=${code} signal=${sig}`));
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
let token = '';
const api = async (m, u, b) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const bin = async (u) => { const r = await fetch(BASE + u, { headers: { Authorization: `Bearer ${token}` } }); if (r.status !== 200) throw new Error(`${u} ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const results = []; const fails = [];
const ok = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} ${n}${!c && x ? ` — ${x}` : ''}`; results.push(l); if (!c) { fails.push(l); console.error(l); } };
const EMU = 914400; // 1인치
const norm = (s) => String(s).replace(/\s+/g, '').replace(/[•·○×▶]/g, '');
const pngSize = (b) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });

// PPTX 한 장의 도형·글상자·그림 위치(인치)와 글자
function shapesOf(xml) {
  const out = [];
  for (const m of xml.matchAll(/<p:(sp|pic|graphicFrame|cxnSp)>([\s\S]*?)<\/p:\1>/g)) {
    const [, kind, body] = m;
    const off = body.match(/<a:off x="(-?\d+)" y="(-?\d+)"\/>/); const ext = body.match(/<a:ext cx="(\d+)" cy="(\d+)"\/>/);
    if (!off || !ext) continue;
    const text = [...body.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((x) => x[1]).join('');
    const geom = (body.match(/prst="(\w+)"/) || [])[1] || '';
    let tableH = null;
    if (kind === 'graphicFrame') tableH = [...body.matchAll(/<a:tr h="(\d+)"/g)].reduce((a, x) => a + Number(x[1]), 0) / EMU;
    const embed = (body.match(/r:embed="(rId\d+)"/) || [])[1];
    out.push({ kind, geom, text, embed, x: Number(off[1]) / EMU, y: Number(off[2]) / EMU, w: Number(ext[1]) / EMU, h: Number(ext[2]) / EMU, tableH });
  }
  return out;
}
const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const inside = (a, b) => a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;

async function checkPptx(label, buf, slides, imgSizes) {
  writeFileSync(`${OUT}/${label}.pptx`, buf);
  const zip = await JSZip.loadAsync(buf);
  const pres = await zip.file('ppt/presentation.xml').async('string');
  const [, cx, cy] = pres.match(/sldSz cx="(\d+)" cy="(\d+)"/); const W = cx / EMU, H = cy / EMU;
  const files = Object.keys(zip.files).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  ok(`${label}: 장 수 ${slides.length}`, files.length === slides.length, String(files.length));
  const out = []; const over = []; const overlap = []; const ratio = []; const empty = []; const order = []; const table = [];
  for (let i = 0; i < files.length; i++) {
    const xml = await zip.file(files[i]).async('string');
    const rels = await zip.file(files[i].replace('slides/', 'slides/_rels/') + '.rels')?.async('string') || '';
    const sh = shapesOf(xml); const s = slides[i];
    for (const x of sh) if (x.x < -0.01 || x.y < -0.01 || x.x + x.w > W + 0.01 || x.y + x.h > H + 0.01) out.push(`${i + 1}장 ${x.kind}${x.text ? `「${x.text.slice(0, 12)}」` : ''}`);
    for (const x of sh.filter((z) => z.tableH)) if (x.y + x.tableH > H - 0.3) table.push(`${i + 1}장 표 아래 끝 ${(x.y + x.tableH).toFixed(2)} / ${H}`);
    const texts = sh.filter((z) => z.kind === 'sp' && z.text.trim() && !/^\d+$/.test(z.text.trim()));
    for (let a = 0; a < texts.length; a++) for (let b = a + 1; b < texts.length; b++) {
      const A = texts[a], B = texts[b];
      if (inter(A, B) > 0.02 && !inside(A, B) && !inside(B, A)) overlap.push(`${i + 1}장 「${A.text.slice(0, 10)}」×「${B.text.slice(0, 10)}」`);
    }
    for (const p of sh.filter((z) => z.kind === 'pic')) {
      const target = (rels.match(new RegExp(`Id="${p.embed}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${p.embed}"`)) || [])[1];
      const media = target && zip.file(`ppt/${target.replace('../', '')}`);
      if (!media) continue;
      const mb = Buffer.from(await media.async('uint8array')); if (mb.slice(1, 4).toString() !== 'PNG') continue;
      const src = pngSize(mb); const r1 = src.w / src.h, r2 = p.w / p.h;
      if (Math.abs(r1 / r2 - 1) > 0.02) ratio.push(`${i + 1}장 원본 ${r1.toFixed(2)} → ${r2.toFixed(2)}`);
      else imgSizes.push(`${i + 1}장 ${src.w}×${src.h} → ${p.w.toFixed(2)}×${p.h.toFixed(2)}in`);
    }
    const real = sh.filter((z) => z.text.trim() && !(z.text.trim() === String(i + 1)));
    if (!real.length && !sh.some((z) => z.kind === 'pic')) empty.push(`${i + 1}장`);
    if (s.title && !xml.includes(s.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 20))) order.push(`${i + 1}장 제목 「${s.title}」 없음`);
  }
  ok(`${label}: 슬라이드 밖으로 나간 요소 없음`, !out.length, out.slice(0, 5).join(' | '));
  ok(`${label}: 글상자 겹침 없음(포함 관계 제외)`, !overlap.length, overlap.slice(0, 5).join(' | '));
  ok(`${label}: 그림 비율 유지(늘이지 않음)`, !ratio.length, ratio.join(' | '));
  ok(`${label}: 빈 슬라이드 없음`, !empty.length, empty.join(','));
  ok(`${label}: 슬라이드 순서 = 편집 순서(제목)`, !order.length, order.slice(0, 3).join(' | '));
  ok(`${label}: 표가 슬라이드 안에 들어감`, !table.length, table.join(' | '));
  return { W, H };
}

function pdfPages(file) {
  const n = Number(execFileSync('pdfinfo', [file]).toString().match(/Pages:\s+(\d+)/)[1]);
  const pages = []; for (let p = 1; p <= n; p++) pages.push(execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-raw', file, '-']).toString()); // -raw: 그린 순서(옆 칸 글이 줄마다 섞이지 않음)
  return pages;
}
function checkPdf(label, file, slides) {
  const pages = pdfPages(file);
  ok(`${label}: 쪽 수 ${slides.length}`, pages.length === slides.length, String(pages.length));
  const miss = []; const ord = [];
  slides.forEach((s, i) => {
    const pg = norm(pages[i] || '');
    if (s.title && !pg.includes(norm(s.title).slice(0, 14))) ord.push(`${i + 1}쪽 「${s.title}」`);
    const body = s.layout === 'image' ? [] : [...(s.bullets || []), ...(s.bullets2 || [])]; // 그림 배치는 본문을 그리지 않음(서버 검사 '본문 숨김'으로 알림)
    for (const t of [...body, ...(s.key ? [s.key] : [])]) if (t && !pg.includes(norm(t).slice(0, 60))) miss.push(`${i + 1}쪽 「${String(t).slice(0, 18)}」`);
  });
  ok(`${label}: 쪽 순서 = 슬라이드 순서`, !ord.length, ord.slice(0, 3).join(' | '));
  ok(`${label}: 잘린 문장 없음(모든 문장이 그 쪽에 있음)`, !miss.length, miss.slice(0, 5).join(' | '));
  const fonts = execFileSync('pdffonts', [file]).toString();
  return fonts;
}

try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  token = (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', password: 'admin1234', returnSecureToken: true }) })).json()).idToken;
  const site = (await api('POST', '/api/records', { type: 'site', force: true, data: { name: '[예시] 레미콘 사업장', industry: '레미콘' } })).body.record;
  const inc = (await api('POST', '/api/records', { type: 'incident', force: true, data: { title: '[예시] 컨베이어 테일 풀리 청소 중 끼임', industries: ['레미콘'], accidentType: '끼임', overview: '[예시] 운전 중인 컨베이어 테일 풀리 주변의 낙광을 삽으로 치우던 중 장갑이 벨트와 풀리 사이에 말려 들어가 손가락이 끼임', directCause: '운전 중 청소\n방호덮개를 연 채 작업\n비상정지 스위치까지 거리가 멀어 즉시 정지하지 못함', prevention: '청소·정비 전 운전 정지\n잠금장치(LOTO)와 작업 중 표지 부착\n테일 풀리 방호덮개 상시 설치\n비상정지 줄(풀 코드) 설치 여부 점검' } })).body.record;
  const ra = (await api('POST', '/api/records', { type: 'ra', data: { title: '[예시] 컨베이어 벨트 교체 위험성평가', site: site.id, raMethod: '빈도·강도법', freqMax: 5, sevMax: 4, sheetRows: [
    { process: '[예시] 정비', work: '벨트 교체', step: '운전 정지 후 잠금장치 걸기', hazard: '오조작으로 재가동', measures: '전원 차단 후 잠금장치', freq: 2, sev: 4 },
    { process: '[예시] 정비', work: '벨트 교체', step: '장력 풀고 벨트 분해', hazard: '중량물 취급', measures: '2인 1조 작업', freq: 2, sev: 3 },
    { process: '[예시] 정비', work: '벨트 교체', step: '새 벨트 걸고 장력 조정', hazard: '손 끼임', measures: '전용 공구 사용', freq: 2, sev: 3 },
    { process: '[예시] 정비', work: '벨트 교체', step: '방호덮개 설치 확인', hazard: '방호덮개 미설치', measures: '체크리스트로 확인', freq: 1, sev: 4 },
    { process: '[예시] 정비', work: '벨트 교체', step: '주변 인원 확인 후 시운전', hazard: '협착', measures: '경보 후 시운전', freq: 1, sev: 4 },
  ] } })).body.record;
  const r0 = await api('POST', '/api/ppts', { title: '[예시] 컨베이어 끼임 예방 교육', target: '근로자 정기교육', industries: ['레미콘'], sourceIds: [inc.id, ra.id], blocks: [...(await api('GET', '/api/ppt/config')).body.standard, 'law', 'ppe', 'emergency', 'closing'], fontFace: 'Noto Sans KR', durationMin: 60, orgName: '[예시] 안전보건팀' });
  if (r0.status !== 200) throw new Error(JSON.stringify(r0.body));
  const ppt = r0.body.record; let slides = r0.body.slides;
  // 그림: 가로로 긴 것(4:1)·세로로 긴 것(1:3)을 올려 비율 유지 확인
  const up = async (name, svg) => {
    const png = new Resvg(svg).render().asPng();
    const pf = (await api('POST', '/api/files/prepare', { recordId: ppt.id, files: [{ name, size: png.length }] })).body.files[0];
    const s = await fetch(`http://${ST}/v0/b/${BUCKET}/o?name=${encodeURIComponent(pf.path)}`, { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Firebase ${token}` }, body: png });
    if (s.status !== 200) throw new Error(`업로드 ${s.status}`);
    await api('POST', '/api/files/commit', { recordId: ppt.id, files: [{ id: pf.id, path: pf.path, name }] });
    return pf.id;
  };
  const wide = await up('예시_가로그림.png', '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="300"><rect width="1200" height="300" fill="#1F5FD1"/><circle cx="150" cy="150" r="120" fill="#fff"/><text x="600" y="190" font-size="120" fill="#fff" text-anchor="middle">4:1</text></svg>');
  const tall = await up('예시_세로그림.png', '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"><rect width="300" height="900" fill="#0F7B3F"/><circle cx="150" cy="150" r="120" fill="#fff"/><text x="150" y="520" font-size="110" fill="#fff" text-anchor="middle">1:3</text></svg>');
  slides = slides.map((s) => {
    if (s.block === 'hazard') return { ...s, layout: 'imageText', image: { fileId: wide, caption: '[예시] 테일 풀리 주변', source: '자체 제작(예시)' } };
    if (s.block === 'ppe') return { ...s, layout: 'imageText', image: { fileId: tall, caption: '[예시] 보호구', source: '자체 제작(예시)' } };
    if (s.block === 'rules') return { ...s, key: '청소·정비 전에는 반드시 운전을 멈추고 잠금장치를 겁니다' };
    if (s.block === 'prevent') return { ...s, key: '방호덮개는 항상 닫힌 상태로' };
    if (s.block === 'emergency') return { ...s, layout: 'image' }; // 그림 없이 그림 배치 → 넣을 자리 표시
    return s;
  });
  const imgSizes = [];
  for (const ratio of ['16:9', '4:3']) {
    const r = await api('PUT', `/api/ppts/${ppt.id}/slides`, { slides, ratio, design: '네이비 강조', level: '일반', fontFace: 'Noto Sans KR' });
    if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    slides = r.body.slides;
    const reg = await api('POST', `/api/ppts/${ppt.id}/slides/${slides.find((s) => s.block === 'agenda').id}/regenerate`, { mode: 'rule' }); slides = reg.body.slides;
    const issues = reg.body.issues || [];
    const tag = ratio.replace(':', 'x');
    writeFileSync(`${OUT}/issues-${tag}.json`, JSON.stringify(issues, null, 1));
    ok(`${ratio}: 서버 넘침 검사 결과 기록(넘침 ${issues.filter((x) => /넘침/.test(x.kind)).length}건)`, true);
    ok(`${ratio}: 목차 경고 없음(목차 다시 만들기 후)`, !issues.some((x) => /^목차/.test(x.kind)), JSON.stringify(issues.filter((x) => /^목차/.test(x.kind))));
    const ag = slides.find((s) => s.block === 'agenda'); const items = [...ag.bullets, ...ag.bullets2].map((x) => x.replace(/^\d+\.\s*/, ''));
    const want = slides.filter((s) => !['cover', 'agenda', 'closing'].includes(s.block)).map((s) => s.title); // 표지·목차·마무리는 목차에 넣지 않음
    ok(`${ratio}: 목차 = 본문 제목·순서`, JSON.stringify(items) === JSON.stringify(want), JSON.stringify(items.filter((x, k) => x !== want[k]).slice(0, 3)));
    ok(`${ratio}: 그림 배치 본문 숨김 알림`, issues.some((x) => x.kind === '본문 숨김'), JSON.stringify(issues.map((x) => x.kind)));
    await checkPptx(`edu-${tag}`, await bin(`/api/ppts/${ppt.id}/pptx`), slides, imgSizes);
    for (const [q, name] of [['', 'pdf'], ['?print=1', 'print']]) {
      const f = `${OUT}/edu-${tag}-${name}.pdf`; writeFileSync(f, await bin(`/api/ppts/${ppt.id}/pdf${q}`));
      const fonts = checkPdf(`${ratio} 서버 PDF(${name})`, f, slides);
      ok(`${ratio} 서버 PDF(${name}): Noto Sans KR 내장`, /NotoSansKR/i.test(fonts) && !/Type 3/.test(fonts), fonts.split('\n').slice(2, 4).join(' / '));
      execFileSync('pdftoppm', ['-r', '45', '-png', f, `${OUT}/png-${tag}-${name}`]);
    }
    // LibreOffice로 PPTX → PDF → PNG(사람 눈 확인용). 쪽 순서·잘림은 같은 방법으로 확인
    try {
      await run('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', OUT, `${OUT}/edu-${tag}.pptx`], { timeout: 180000 });
      checkPdf(`${ratio} LibreOffice 변환`, `${OUT}/edu-${tag}.pdf`, slides);
      execFileSync('pdftoppm', ['-r', '45', '-png', `${OUT}/edu-${tag}.pdf`, `${OUT}/lo-${tag}`]);
    } catch (e) { ok(`${ratio} LibreOffice 변환`, false, e.message.split('\n')[0]); }
  }
  ok('그림 크기 기록', imgSizes.length >= 4, imgSizes.join(' | '));
  writeFileSync(`${OUT}/slides.json`, JSON.stringify(slides.map((s, i) => ({ no: i + 1, block: s.block, layout: s.layout, title: s.title, n: s.bullets.length + (s.bullets2 || []).length, key: s.key || '' })), null, 1));
} catch (e) { ok('실행', false, e.stack); }
finally { proc.kill(); }
console.log(results.join('\n'));
console.log(`\n합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length} · PNG ${readdirSync(OUT).filter((f) => f.endsWith('.png')).length}장(${OUT})`);
process.exit(fails.length ? 1 : 0);
