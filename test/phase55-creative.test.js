// 5.5-J 홍보물 순수 함수 시험(에뮬레이터 불필요): 포스터 안전여백·유형·방향, 웹툰 시리즈·썸네일·컷별 그림 설명, 사내 게시물·전자책·스토리보드
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../shared/creative.js';

const href = () => 'data:image/png;base64,AAAA';
const bul = ['청소·정비 전 반드시 운전을 멈춘다', '잠금장치(LOTO)와 작업 중 표지를 붙인다', '방호덮개는 항상 닫아 둔다', '비상정지 줄을 매일 점검한다'];
const poster = (x) => C.sanitizeSpec('포스터', { headline: '컨베이어 끼임 사고를 막습니다', sub: '운전 중 청소 금지', slogan: '멈추고, 잠그고, 확인하고', emphasis: bul[0], bullets: bul, picto: 'warning', orgName: '[예시] 안전보건팀', dateText: '2026-12', sourceNote: '[예시] 사례', qr: { url: 'https://example.com' }, ...x });

test('5.5-J 포스터: 5가지 유형 × 인쇄 5크기 × 세로·가로 × 그림 유무 — 안전여백 안, 넘침 없음', () => {
  const qrSvg = '<svg viewBox="0 0 25 25"><path d="M0 0h7v7H0z"/></svg>';
  let n = 0;
  for (const style of Object.keys(C.POSTER_STYLES)) for (const size of ['A4', 'A3', 'A2', 'B4', 'B3']) for (const orient of C.ORIENTS) for (const image of [null, { fileId: 1, source: '당사 촬영', license: '사내' }]) {
    const s = poster({ style, size, orient, image, useLogo: true, logo: { fileId: 2 } });
    const r = C.posterSvg(s, { imgHref: href, qrSvg });
    const [W, H] = C.posterPx(s);
    assert.deepEqual([W, H], orient === '가로' ? [C.SIZES[size].px[1], C.SIZES[size].px[0]] : C.SIZES[size].px);
    assert.match(r.svg, new RegExp(`^<svg[^>]* width="${W}" height="${H}"`));
    assert.deepEqual(r.issues, [], `${style} ${size} ${orient} ${!!image}: ${JSON.stringify(r.issues)}`);
    assert.deepEqual(C.outOfSafe(r.svg, W, H, C.posterSafe(s)), []);
    n++;
  }
  assert.equal(n, 100);
});

test('5.5-J 포스터: 안전여백 침범·구호 넘침·색 대비를 꾸미지 않고 알림, 안내선은 미리보기 선택 시에만', () => {
  const svg = '<svg><text x="20" y="40" font-size="30">가장자리 글자</text><text x="500" y="500" font-size="30">안쪽</text></svg>';
  assert.deepEqual(C.outOfSafe(svg, 1000, 1000, 118), ["'가장자리 글자'"]);
  const s = poster({ size: 'A3', slogan: '가'.repeat(40) });
  assert.ok(C.posterSvg(s).issues.some((x) => x.kind === '구호 넘침'));
  assert.ok(!C.posterSvg(poster({ size: 'A3' })).svg.includes('stroke-dasharray'));
  assert.ok(C.posterSvg(poster({ size: 'A3' }), { guides: true }).svg.includes('stroke-dasharray'));
  assert.ok(C.checkSpec('포스터', poster({ accent: '#F4F6FA' })).some((x) => x.kind === '색 대비 낮음'));
  assert.ok(!C.checkSpec('포스터', poster({ accent: '#C8102E' })).some((x) => x.kind === '색 대비 낮음'));
  assert.equal(C.inkOn('#FFD400'), '#111111'); assert.equal(C.inkOn('#1B2B4B'), '#FFFFFF');
  assert.equal(C.sanitizeSpec('포스터', { accent: 'red; fill:url(x)' }).accent, '');
  // 화면용 크기는 방향을 바꾸지 않음
  assert.deepEqual(C.posterPx(poster({ size: '모니터 가로', orient: '세로' })), [1920, 1080]);
  assert.equal(C.posterSafe(poster({ size: 'SNS 정사각' })), 0); assert.equal(C.posterSafe(poster({ size: 'A3' })), 118);
});

test('5.5-J 웹툰: 줄거리·원인·대책·수칙 정리 칸, 인물 표정/행동, 시리즈 표시, 썸네일 1280×720, 컷별 그림 설명', () => {
  const w = C.sanitizeSpec('웹툰', { storyType: '사고사례 만화', series: '안전이 시리즈', episode: 2, message: '멈추고 잠그자', setting: '레미콘 공장 컨베이어', synopsis: '운전 중 청소하다 끼일 뻔한 이야기', cause: ['운전 중 청소'], prevention: ['운전 정지 후 청소', 'LOTO'], rules: ['청소 전 정지'],
    characters: [{ name: '작업자 A', role: '작업자', look: '파란 작업복, 노란 안전모' }],
    cuts: Array.from({ length: 12 }, (_, i) => ({ scene: `장면 ${i + 1}`, cast: [{ who: '작업자 A', expr: '서두름', action: '삽을 넣음' }], lines: [{ who: '작업자 A', text: '금방 끝나요' }], fit: i % 2 ? 'meet' : 'x' })) });
  assert.equal(w.cuts.length, 12); assert.equal(w.cuts[0].fit, 'slice'); assert.equal(w.cuts[1].fit, 'meet');
  const r = C.webtoonSvg(w, { title: '컨베이어' });
  assert.deepEqual(r.issues, []);
  for (const t of ['사고사례 만화', '안전이 시리즈 제2화', '사고 원인', '예방대책', '핵심 안전수칙', '운전 정지 후 청소']) assert.ok(r.svg.includes(t), t);
  const th = C.webtoonThumbSvg(w, { title: '컨베이어 끼임 — 멈추지 않은 3초' });
  assert.match(th.svg, /^<svg[^>]* width="1280" height="720"/); assert.deepEqual(th.issues, []);
  const p = C.cutPrompts(w, '컨베이어');
  assert.equal(p.length, 12); assert.ok(p[0].includes('삽을 넣음') && p[0].includes('파란 작업복, 노란 안전모') && p[0].includes('레미콘 공장 컨베이어'));
  assert.ok(p.every((x) => x.includes('실존 인물') && x.includes('말풍선·글자는 넣지 않기')));
  assert.ok(C.checkSpec('웹툰', C.sanitizeSpec('웹툰', { characters: [{ name: '작업자 A' }], cuts: [{ scene: 'x', cast: [{ who: '모르는 이', expr: '놀람' }] }] })).some((x) => x.kind === '등장인물 확인'));
  assert.equal(C.sanitizeSpec('웹툰', { episode: 500 }).episode, 99);
});

test('5.5-J 사내 게시물·전자책: 쪽 넘김(잘림 없음)·여백 안·쪽 번호, 2쪽 초과 알림', () => {
  const para = '운전 중 청소를 하다 손이 말려 들어가는 사고가 계속 발생합니다. 청소·정비 전에는 반드시 운전을 멈추고 잠금장치를 겁니다.';
  const short = C.noticeSvgs(C.sanitizeSpec('사내 게시물', { summary: '청소 전 운전 정지', sections: [{ heading: '내용', paragraphs: [para, para] }] }), { title: '[예시] 12월 알림' });
  assert.equal(short.pages.length, 1); assert.deepEqual(short.issues, []); assert.deepEqual([short.w, short.h], [2480, 3508]);
  const long = C.noticeSvgs(C.sanitizeSpec('사내 게시물', { sections: Array.from({ length: 6 }, () => ({ heading: '내용', paragraphs: Array(6).fill(para) })) }), { title: 'x' });
  assert.ok(long.pages.length > 2); assert.ok(long.issues.some((x) => x.kind === '2쪽 초과'));
  for (const pg of long.pages) assert.deepEqual(C.outOfSafe(pg, long.w, long.h, C.mmPx(10)), []);
  const all = long.pages.join(''); assert.equal((all.match(/운전 중 청소를 하다/g) || []).length, 36); // 문단이 하나도 빠지지 않음
  const e = C.ebookSvgs(C.sanitizeSpec('전자책', { size: 'A5', subtitle: '레미콘 현장 편', chapters: [{ title: '사고 사례', paragraphs: Array(12).fill(para) }, { title: '예방 수칙', paragraphs: ['청소 전 정지'] }] }), { title: '[예시] 끼임 예방' });
  assert.deepEqual([e.w, e.h], [1748, 2480]); assert.deepEqual(e.issues, []);
  assert.ok(e.pages.length >= 5); assert.ok(e.pages[1].includes('>차례<')); assert.ok(e.pages.at(-1).includes('출처 및 안내'));
  for (const pg of e.pages) assert.deepEqual(C.outOfSafe(pg, e.w, e.h, C.mmPx(10)), []);
  // 차례의 쪽 번호가 실제 장 시작 쪽과 같음
  const start = e.pages.findIndex((pg) => pg.includes('>제2장<')) + 1;
  assert.ok(e.pages[1].includes(`>${start}</text>`), `제2장 ${start}쪽`);
});

test('5.5-J 교육영상 스토리보드: 쪽당 3장면 A4 가로, 시간 누적, 대본·자막 초안(CRLF)', () => {
  const sb = C.sanitizeSpec('교육영상 스토리보드', { ratio: '9:16', scenes: [{ visual: '공장 전경', narration: '오늘은 컨베이어 끼임 사고를 알아봅니다.', caption: '컨베이어 끼임 예방', seconds: 6 }, { visual: '청소 장면', narration: '운전 중 청소는 절대 하지 않습니다. 반드시 멈추고 잠급니다.', seconds: 10 }, { visual: 'a', seconds: 4 }, { visual: 'b', narration: '마무리', seconds: 0 }] });
  assert.equal(sb.ratio, '9:16'); assert.equal(sb.scenes[3].seconds, 5); // 0초는 기본 5초
  assert.deepEqual(C.sbTimes(sb).map((t) => [t.start, t.end]), [[0, 6], [6, 16], [16, 20], [20, 25]]);
  const r = C.storyboardSvgs(sb, { title: '끼임 예방' });
  assert.equal(r.pages.length, 2); assert.deepEqual([r.w, r.h], [3508, 2480]); assert.deepEqual(r.issues, []);
  for (const pg of r.pages) assert.deepEqual(C.outOfSafe(pg, r.w, r.h, C.mmPx(10)), []);
  const srt = C.storyboardSrt(sb);
  assert.ok(srt.startsWith('1\r\n00:00:00,000 --> 00:00:05,900\r\n컨베이어 끼임 예방\r\n')); // 자막이 있으면 자막, 없으면 내레이션
  assert.ok(srt.includes('00:00:20,000 --> 00:00:24,900\r\n마무리'));
  assert.equal((srt.match(/ --> /g) || []).length, 4);
  const txt = C.storyboardText(sb, '끼임 예방'); assert.ok(txt.includes('■ 장면 2 (00:06~00:16, 10초)')); assert.ok(txt.includes('총 00:25'));
  assert.ok(C.storyboardSvgs(C.sanitizeSpec('교육영상 스토리보드', { scenes: Array.from({ length: 40 }, () => ({ visual: 'x', seconds: 30 })) })).issues.some((x) => x.kind === '영상 길이'));
});

test('5.5-J 종류·사고사례 만화 연결, 기존 종류 하위 호환', () => {
  assert.deepEqual(C.CREATIVE_KINDS.slice(0, 5), ['포스터', '카드뉴스', '웹툰', 'TBM 자료', '홈페이지 게시글']);
  assert.equal(C.CREATIVE_KINDS.length, 8);
  assert.equal(C.KIND_OF_CONTENT_TYPE['사고사례 만화'], '웹툰'); assert.equal(C.KIND_OF_CONTENT_TYPE['전자책'], '전자책');
  // 예전 저장본(새 필드 없음)도 그대로 열림
  const old = C.sanitizeSpec('포스터', { headline: 'x', bullets: ['a'], size: 'A3', design: '네이비 기본' });
  assert.equal(old.orient, '세로'); assert.equal(old.style, '기본형'); assert.equal(old.useLogo, false);
  assert.deepEqual(C.posterSvg(old).issues, []);
  const oldW = C.sanitizeSpec('웹툰', { message: 'x', cuts: [{ scene: 'a', lines: [] }] });
  assert.deepEqual(oldW.cuts[0].cast, []); assert.equal(oldW.series, '');
  assert.ok(C.webtoonSvg(oldW).svg.startsWith('<svg'));
});
