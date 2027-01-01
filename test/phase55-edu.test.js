// 5.5-I 교육 PPT·교안·자막: 표준 구성 17종·난이도·흐름도/비교 배치·목차 대조·그림 비율·SRT 읽기/검사/교정 합치기(순수 함수, 에뮬레이터 불필요)
import test from 'node:test';
import assert from 'node:assert/strict';
import { PPT_BLOCKS, PPT_STANDARD, BLOCK_LABEL, PPT_RATIOS, ICONS, FLOW_MAX, NEEDS_INPUT, boxesFor, flowBoxes, slideBoxes, cleanFont, sanitizeSlide } from '../shared/ppt.js';
import { EDU_LEVELS, levelOf, textLoad, isEmptySlide, agendaFromSlides, agendaIssues, answersFromQuiz, scriptOf, narrationOf } from '../shared/eduScript.js';
import { parseSrt, buildSrt, checkCues, splitLines, chunkText, draftSrt, tidyText, spellHints, applyCorrections, lawNames, SRT_DEFAULTS } from '../shared/srt.js';
import { buildRuleSlides, checkSlides, agendaSlide, flowFont, imageSize, fitBox, sourceLines, excerptOf, PDF_FONT_OPTS } from '../server/ppt.js';
import { eduKit } from '../server/eduTools.js';

// 시험용 근거 자료(가상 — 운영 자료 아님)
const now = '2026-12-24T00:00:00.000Z';
const inc = { id: 101, type: 'incident', code: 'INC-T-1', data: { title: '[가상] 컨베이어 청소 중 끼임', overview: '운전 중인 컨베이어 테일 풀리 주변을 청소하던 중\n장갑이 벨트에 말려 들어감', directCause: '운전 중 청소\n방호덮개 개방 상태', mgmtCause: '작업 전 잠금 절차 미흡', prevention: '청소·정비 전 운전 정지\n잠금장치 및 표지 부착', accidentType: '끼임', industries: ['레미콘'] }, created_at: now };
const hz = { id: 102, type: 'hazard', code: 'HZ-T-1', data: { name: '[가상] 회전체 끼임', category: '기계적 위험', measures: '방호덮개를 닫고 운전한다.', keywords: ['컨베이어'] }, created_at: now };
const ra = { id: 103, type: 'ra', code: 'RA-T-1', data: { title: '[가상] 컨베이어 정비 위험성평가', content: '정비 작업 위험성평가', sheetRows: [
  { process: '정비', work: '벨트 교체', step: '운전 정지·잠금', hazard: '오조작 재가동', measures: '전원 차단 후 잠금장치' },
  { process: '정비', work: '벨트 교체', step: '벨트 분해', hazard: '중량물', measures: '2인 1조 작업' },
  { process: '정비', work: '벨트 교체', step: '시운전 전 확인', hazard: '방호덮개 미설치', measures: '덮개 설치 확인 후 시운전' },
] }, created_at: now };
const RECS = [inc, hz, ra];
const META = { title: '[시험] 컨베이어 끼임 예방', target: '근로자 정기교육', industries: ['레미콘'], orgName: '[DEMO] 시험 사업장' };
const srcText = JSON.stringify(RECS);

test('5.5-I 표준 구성 17종(지시서 순서·이름)과 기존 요소 유지', () => {
  assert.equal(PPT_STANDARD.length, 17);
  const want = ['표지', '교육 목표', '교육 목차', '교육 필요성', '사례', '주요 위험요인', '사고 발생 과정', '예방대책', '올바른 작업절차', '잘못된 행동과 올바른 행동 비교', '근로자 참여형 질문', '현장 실습', '핵심 안전수칙', '평가문제', '정답 및 해설', '교육내용 요약', '근거 및 출처'];
  PPT_STANDARD.forEach((k, i) => assert.ok(BLOCK_LABEL[k].startsWith(want[i]), `${i + 1}. ${BLOCK_LABEL[k]} ≠ ${want[i]}`));
  // 기존 22요소 키는 그대로(저장된 PPT 하위 호환)
  for (const k of ['cover', 'purpose', 'agenda', 'overview', 'law', 'lawChange', 'incident', 'cause', 'hazard', 'rules', 'procedure', 'ppe', 'checkpoint', 'emergency', 'company', 'ra', 'checklist', 'quiz', 'summary', 'qna', 'refs', 'closing']) assert.ok(BLOCK_LABEL[k], k);
  assert.equal(new Set(PPT_BLOCKS.map((b) => b.key)).size, PPT_BLOCKS.length, '키 중복 없음');
  // 새 요소는 기본 선택이 아님(기존 대상별 기본 구성 변화 없음)
  for (const k of ['need', 'accProcess', 'prevent', 'compare', 'discuss', 'practice', 'answers']) assert.equal(PPT_BLOCKS.find((b) => b.key === k).def, false, k);
});

test('5.5-I 난이도: 교육 대상별 자동·항목 수·기본 글자 크기', () => {
  assert.equal(levelOf('채용 시 교육'), '기초'); assert.equal(levelOf('외국인 근로자 교육'), '기초');
  assert.equal(levelOf('관리감독자 정기교육'), '심화'); assert.equal(levelOf('근로자 정기교육'), '일반'); assert.equal(levelOf('없는 대상'), '일반');
  const many = { block: 'rules', layout: 'bullets', title: '수칙', bullets: Array.from({ length: 7 }, (_, i) => `수칙 문장 ${i}`), fontSize: 18 };
  assert.ok(textLoad(many, '기초').some((x) => x.kind === '글자 많음'), '기초는 5개 초과 경고');
  assert.ok(!textLoad(many, '일반').some((x) => x.kind === '글자 많음'));
  assert.ok(textLoad({ ...many, fontSize: 12 }, '일반').some((x) => x.kind === '글자 작음'));
  const basic = buildRuleSlides({ ...META, target: '채용 시 교육' }, RECS, ['cover', 'rules']);
  const normal = buildRuleSlides(META, RECS, ['cover', 'rules']);
  assert.equal(basic.find((s) => s.block === 'rules').fontSize, EDU_LEVELS['기초'].body);
  assert.equal(normal.find((s) => s.block === 'rules').fontSize, 18, '일반은 기존 기본 크기 그대로');
  assert.ok(basic.find((s) => s.block === 'rules').bullets.length <= EDU_LEVELS['기초'].maxBullets);
});

test('5.5-I 규칙 생성: 17종 모두 근거 문장만·목차=실제 제목·정답 및 해설·흐름도·비교', () => {
  const slides = buildRuleSlides(META, RECS, PPT_STANDARD);
  assert.equal(slides.length, 17);
  assert.deepEqual(slides.map((s) => s.block), PPT_STANDARD, '표준 순서');
  const by = (b) => slides.find((s) => s.block === b);
  // 목차: 실제 슬라이드 제목·순서로 채움 → 목차 불일치 없음
  assert.equal(agendaIssues(slides).length, 0, JSON.stringify(agendaIssues(slides)));
  const ag = [...by('agenda').bullets, ...by('agenda').bullets2];
  assert.equal(ag.length, 15, '표지·목차 제외 15장'); assert.equal(by('agenda').layout, 'twoCol', '7개 넘으면 2단');
  // 사고 발생 과정: 사례의 개요→원인→결과(흐름도), 결과는 사고 유형 그대로
  assert.equal(by('accProcess').layout, 'flow'); assert.ok(by('accProcess').bullets.at(-1).includes('끼임'));
  // 올바른 작업절차: 위험성평가 세부작업 단계 순서
  assert.equal(by('procedure').layout, 'flow'); assert.deepEqual(by('procedure').bullets, ['운전 정지·잠금', '벨트 분해', '시운전 전 확인']);
  // 비교: 왼쪽 사고 원인, 오른쪽 예방대책(근거 문장)
  assert.equal(by('compare').layout, 'compare'); assert.ok(by('compare').bullets.includes('운전 중 청소')); assert.ok(by('compare').bullets2.includes('청소·정비 전 운전 정지'));
  // 평가문제 → 정답 및 해설(정답 O, 문장이 나온 슬라이드)
  assert.ok(by('quiz').bullets.every((b) => /^Q\d\. .+ \(O \/ X\)$/.test(b)));
  assert.equal(by('answers').bullets.length, by('quiz').bullets.length);
  assert.ok(by('answers').bullets[0].includes('정답 O'));
  // 근로자 참여형 질문은 질문 문장, 현장 실습은 '직접 해 보기'
  assert.ok(by('discuss').bullets.every((b) => b.endsWith('?') || b.endsWith('까요?')));
  assert.ok(by('practice').bullets.some((b) => b.startsWith('직접 해 보기:')));
  // 근거에 없는 숫자·조문을 만들지 않음(입력에 있는 '2인 1조'의 2만 허용)
  // 표지의 작성일(오늘, 한국 날짜)은 근거 수치가 아니라 만든 날짜이므로 제외
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  const txt = JSON.stringify(slides.map((s) => [s.title, s.bullets, s.bullets2])).split(today).join('');
  assert.ok(!/제\s*\d+\s*조/.test(txt), '조문 번호 없음');
  const digits = new Set((txt.match(/\d+/g) || []).filter((d) => !srcText.includes(d)));
  for (const d of digits) assert.ok(/^\d$/.test(d) || txt.includes(`Q${d}.`) || txt.includes(`${d}. `), `근거에 없는 숫자 ${d}`); // 목차·문항 번호만
  // 근거 없는 요소는 작성 필요(지어내지 않음)
  const none = buildRuleSlides(META, [], ['accProcess', 'compare', 'answers']);
  assert.ok(none.every((s) => s.needsInput), JSON.stringify(none.map((s) => s.bullets)));
  // 보조 목록은 AI 발췌문에 중복으로 들어가지 않음
  const L = sourceLines(RECS); assert.ok(L.process.length && L.steps.length && L.prevent.length);
  const ex = excerptOf(RECS); assert.ok(!/\bprocess\b|\bsteps\b|\bwrong\b|\bincTitle\b/.test(JSON.stringify(ex)));
});

test('5.5-I 상자 배치: 흐름도·비교·핵심 메시지·아이콘이 슬라이드 안에서 겹치지 않음', () => {
  const inside = (b, R) => b.x >= 0 && b.y >= 0 && b.x + b.w <= R.w + 1e-6 && b.y + b.h <= R.h + 1e-6;
  const overlap = (a, b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
  for (const ratio of Object.keys(PPT_RATIOS)) {
    const R = PPT_RATIOS[ratio];
    for (const layout of ['bullets', 'twoCol', 'image', 'imageText', 'table', 'flow', 'compare']) {
      const bx = boxesFor(ratio, { block: 'hazard', layout, key: '핵심 문장' });
      const all = Object.entries(bx).filter(([k]) => !['caption'].includes(k));
      for (const [k, b] of all) assert.ok(inside(b, R), `${ratio} ${layout} ${k}`);
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const [ka, a] = all[i]; const [kb, b] = all[j];
        if ((ka === 'image' && kb === 'body') || (ka === 'body' && kb === 'image')) continue;
        assert.ok(!overlap(a, b), `${ratio} ${layout} ${ka}·${kb} 겹침`);
      }
      assert.ok(bx.icon && bx.key, '아이콘·핵심 띠 자리');
    }
    const plain = slideBoxes(ratio, 'bullets'); const withKey = boxesFor(ratio, { block: 'custom', layout: 'bullets', key: '핵심' });
    assert.ok(withKey.body.h < plain.body.h, '핵심 띠가 본문 높이를 줄임');
    assert.equal(boxesFor(ratio, { block: 'custom', layout: 'bullets' }).body.h, plain.body.h, '핵심·아이콘 없으면 기존과 같음');
    // 흐름도 1~8단계: 본문 안·서로 안 겹침
    const body = boxesFor(ratio, { block: 'procedure', layout: 'flow' }).body;
    for (let n = 1; n <= FLOW_MAX; n++) {
      const fb = flowBoxes(body, n); assert.equal(fb.length, n);
      for (const b of fb) assert.ok(b.x >= body.x - 1e-6 && b.y >= body.y - 1e-6 && b.x + b.w <= body.x + body.w + 1e-6 && b.y + b.h <= body.y + body.h + 1e-6, `${ratio} ${n}단계`);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(!overlap(fb[i], fb[j]), `${ratio} ${n}단계 ${i}/${j}`);
      assert.ok(fb.at(-1).last);
    }
  }
  assert.ok(ICONS.hazard && ICONS.quiz && ICONS.rules);
});

test('5.5-I 검사: 빈 슬라이드·흐름도 넘침/단계 많음·핵심 메시지 넘침·그림 자리·목차 불일치', () => {
  const slides = buildRuleSlides(META, RECS, ['cover', 'agenda', 'hazard', 'procedure', 'rules', 'closing']);
  slides.push(sanitizeSlide({ id: 'e1', layout: 'bullets', title: '', bullets: [] }));
  slides.push(sanitizeSlide({ id: 'f1', block: 'procedure', layout: 'flow', title: '단계 많음', bullets: Array.from({ length: 9 }, (_, i) => `단계 ${i + 1} ${'아주 긴 설명 '.repeat(i === 0 ? 30 : 1)}`) }));
  slides.push(sanitizeSlide({ id: 'k1', layout: 'bullets', title: '핵심', bullets: ['내용'], key: '핵심 메시지가 아주 길어서 한 줄 띠를 넘어가는지 확인하는 시험 문장입니다 핵심 메시지가 아주 길어서 넘침' }));
  slides.push(sanitizeSlide({ id: 'i1', layout: 'imageText', title: '그림 없음', bullets: ['설명'] }));
  const kinds = (id) => checkSlides(slides, '16:9').filter((x) => x.id === id).map((x) => x.kind);
  assert.ok(kinds('e1').includes('빈 슬라이드'));
  assert.ok(kinds('f1').includes('흐름도 단계 많음') && kinds('f1').includes('본문 넘침'), kinds('f1').join());
  assert.ok(!kinds('k1').includes('핵심 메시지 넘침'), '16:9에서는 59자가 한 줄에 들어감');
  assert.ok(checkSlides(slides, '4:3').filter((x) => x.id === 'k1').some((x) => x.kind === '핵심 메시지 넘침'), '4:3에서는 한 줄을 넘음');
  assert.ok(kinds('i1').includes('그림 자리'));
  const agId = slides.find((s) => s.block === 'agenda').id;
  assert.ok(kinds(agId).includes('목차 불일치'), '추가한 슬라이드가 목차에 없음');
  // 목차 다시 만들기(현재 순서) → 불일치 없음
  Object.assign(slides.find((s) => s.block === 'agenda'), agendaSlide(slides));
  assert.ok(!checkSlides(slides, '16:9').some((x) => x.kind === '목차 불일치' || x.kind === '목차 순서'));
  assert.ok(isEmptySlide({ title: ' ', bullets: [''] }) && !isEmptySlide({ title: '', bullets: [], image: { fileId: 1 } }));
  assert.ok(flowFont('짧은 단계', { w: 2.8, h: 2.6 }, 18) >= 12); assert.equal(flowFont('아주 긴 설명 '.repeat(40), { w: 2.8, h: 2.6 }, 18), 0);
  assert.deepEqual(agendaFromSlides([{ block: 'cover', title: 'x' }, { block: 'rules', title: '핵심 안전수칙', bullets: ['a'] }]), ['1. 핵심 안전수칙']);
});

test('5.5-I 그림: 원래 크기 읽기(PNG·JPEG)·비율 유지 맞춤(늘이지 않음)', () => {
  const png = Buffer.alloc(33); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0); png.writeUInt32BE(13, 8); png.write('IHDR', 12); png.writeUInt32BE(1600, 16); png.writeUInt32BE(400, 20);
  assert.deepEqual(imageSize(png), { w: 1600, h: 400 });
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x00, 0xc8, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(imageSize(jpg), { w: 200, h: 300 });
  const box = { x: 1, y: 1, w: 6, h: 4 };
  const f = fitBox({ w: 1600, h: 400 }, box);
  assert.ok(Math.abs(f.w / f.h - 4) < 1e-9, '가로세로 비율 유지'); assert.ok(f.w <= box.w + 1e-9 && f.h <= box.h + 1e-9); assert.ok(Math.abs(f.y - (1 + (4 - 1.5) / 2)) < 1e-9, '가운데');
  const t = fitBox({ w: 200, h: 300 }, box); assert.ok(Math.abs(t.w / t.h - 2 / 3) < 1e-9 && Math.abs(t.h - 4) < 1e-9);
  assert.deepEqual(fitBox(null, box), box, '크기를 모르면 상자 그대로');
  assert.equal(cleanFont('맑은 고딕'), '맑은 고딕'); assert.equal(cleanFont('<script>'), 'script'); assert.equal(cleanFont(''), 'Noto Sans KR');
  assert.equal(sanitizeSlide({ key: 'ㄱ'.repeat(100) }).key.length, 80);
});

test('5.5-I 교안: 강사용 대본·내레이션은 슬라이드 문장만(새 숫자·조문 없음)·자막 초안 시간 겹침 없음', () => {
  const slides = buildRuleSlides(META, RECS, PPT_STANDARD);
  const kit = eduKit({ data: { ...META, level: '일반' } }, slides);
  assert.equal(kit.script.length, slides.length);
  const all = slides.map((s) => JSON.stringify([s.title, s.bullets, s.bullets2, s.notes, s.key])).join(' ');
  for (const x of kit.script) {
    for (const n of String(x.text).match(/\d+/g) || []) assert.ok(all.includes(n) || /^\d$/.test(n), `대본에 새 숫자 ${n}`);
    assert.ok(!/제\s*\d+\s*조/.test(x.text));
  }
  assert.ok(scriptOf(slides.find((s) => s.block === 'procedure')).includes('1단계'));
  assert.ok(scriptOf({ block: 'rules', title: 't', bullets: [NEEDS_INPUT], needsInput: true }).includes('작성 필요'));
  assert.ok(narrationOf(slides.find((s) => s.block === 'cover')).includes('교육을 시작합니다'));
  // 자막 초안: 순번 1..n, 시간 증가·겹침 없음, 한 자막 두 줄 이내
  const { cues, errors } = parseSrt(kit.srt);
  assert.equal(errors.length, 0, JSON.stringify(errors)); assert.ok(cues.length > 5);
  cues.forEach((c, i) => { assert.equal(c.index, i + 1); assert.ok(c.end > c.start); if (i) assert.ok(c.start >= cues[i - 1].end); assert.ok(c.text.split('\n').length <= 2); });
  assert.ok(kit.srt.includes('\r\n'), 'Windows 줄바꿈(편집기 호환)');
  const q = answersFromQuiz({ bullets: ['Q1. 운전 정지 (O / X)'] }, [{ block: 'rules', title: '핵심 안전수칙', bullets: ['운전 정지'] }]);
  assert.deepEqual(q, ["Q1. 정답 O — '핵심 안전수칙' 슬라이드의 내용입니다."]);
});

test('5.5-I SRT: 읽기(BOM·CRLF)·형식 오류·검사·교정 합치기(순번·타임코드 유지, 숫자·법령 변경 거절)', () => {
  const src = '\ufeff1\r\n00:00:01,000 --> 00:00:03,500\r\n안전모를  착용 하세요 .\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\n산업안전보건법에 따라 2인 1조로 작업합니다\r\n\r\n4\r\n00:00:05,500 --> 00:00:09,000\r\n몇일 뒤 점검 되요\r\n\r\n';
  const p = parseSrt(src);
  assert.equal(p.bom, true); assert.equal(p.newline, '\r\n'); assert.equal(p.cues.length, 3);
  assert.ok(p.errors.some((e) => e.cue === 3 && /순번/.test(e.msg)), '순번 4는 그대로 두되 알림');
  assert.equal(p.cues[2].no, '4');
  assert.ok(checkCues(p.cues).some((x) => x.kind === '줄 길이' || x.kind === '읽기 속도'));
  assert.deepEqual(spellHints(p.cues).map((x) => x.to).sort(), ['돼요', '며칠']);
  assert.equal(tidyText('안전모를  착용 하세요 .'), '안전모를 착용 하세요.');
  const r = applyCorrections(p.cues, [
    { i: 1, text: '안전모를 착용하세요.' },
    { i: 2, text: '산업안전보건법에 따라 3인 1조로 작업합니다' }, // 숫자 변경 → 거절
    { i: 3, text: '며칠 뒤 점검돼요' },
    { i: 9, text: '없는 자막' },
  ]);
  assert.deepEqual(r.changes.map((x) => x.cue), [1, 3]); assert.deepEqual(r.rejected.map((x) => [x.cue, x.reason]), [[2, '숫자가 바뀜']]);
  assert.equal(applyCorrections(p.cues, [{ i: 2, text: '안전보건규칙에 따라 2인 1조로 작업합니다' }]).rejected[0]?.reason, '법령 이름이 바뀜');
  assert.equal(applyCorrections(p.cues, [{ i: 2, text: '산업안전보건법에 따라 2인 1조로 작업해요' }]).changes.length, 1, '법령 이름이 같으면 말투 교정은 받아들임');
  assert.deepEqual(lawNames('산업안전보건법에 따라 작업 방법과 요령을 지킵니다'), ['산업안전보건법'], '방법·요령은 법령 이름 아님');
  assert.equal(applyCorrections(p.cues, [{ i: 1, text: '' }]).changes.length, 0, '빈 결과는 원문 유지');
  const out = buildSrt(r.cues, { newline: p.newline, bom: p.bom });
  const back = parseSrt(out);
  assert.deepEqual(back.cues.map((c) => [c.no, c.time]), p.cues.map((c) => [c.no, c.time]), '순번·타임코드 원문 그대로');
  assert.ok(out.startsWith('\ufeff') && out.includes('\r\n'));
  assert.equal(back.cues[1].text, p.cues[1].text);
  // 형식이 아닌 블록·끝 시각 오류·겹침
  const bad = parseSrt('1\n00:00:02,000 --> 00:00:01,000\n가\n\n그냥 글\n\n3\n00:00:00,500 --> 00:00:04,000\n나\n');
  assert.ok(bad.errors.some((e) => /끝 시각/.test(e.msg)) && bad.errors.some((e) => /형식/.test(e.msg)));
  // 문장 나누기: 두 줄 이내·줄 길이 비슷
  const two = splitLines('작업 시작 전에 반드시 운전을 정지하고 잠금장치를 거세요', 18);
  assert.equal(two.length, 2); assert.ok(Math.abs([...two[0]].length - [...two[1]].length) <= 6);
  for (const c of chunkText('작업 시작 전에 반드시 운전을 정지하고 잠금장치를 거세요. 정비가 끝나면 덮개를 닫고 시운전 전에 주변 사람을 대피시킵니다.')) {
    assert.ok(c.split('\n').length <= SRT_DEFAULTS.maxLines); assert.ok(c.split('\n').every((l) => [...l].length <= SRT_DEFAULTS.lineChars + 6));
  }
  const d = draftSrt(['첫 문단입니다.', '둘째 문단입니다.']); assert.ok(d[1].start >= d[0].end + SRT_DEFAULTS.gapMs);
});

test('5.5-I PDF 숫자 표시(I-32): 글자 뒤 숫자가 대체 모양으로 바뀌지 않음(Q1·0.5m·CO2) — 글자 폭 계산과 같은 모양', async () => {
  const { createRequire } = await import('node:module'); const fs = await import('node:fs');
  const fontkit = createRequire(import.meta.url)('@pdf-lib/fontkit');
  assert.deepEqual(PDF_FONT_OPTS.features, { locl: false, liga: false, calt: false }); assert.equal(PDF_FONT_OPTS.subset, false);
  for (const file of ['NotoSansKR-400Regular.ttf', 'NotoSansKR-700Bold.ttf']) {
    const f = fontkit.create(fs.readFileSync(new URL(`../server/fonts/${file}`, import.meta.url)));
    const direct = (t) => [...t].map((c) => f.glyphForCodePoint(c.codePointAt(0)).id).join(',');
    const laid = (t, feat) => f.layout(t, feat).glyphs.map((g) => g.id).join(',');
    assert.notEqual(laid('Q1.', undefined), direct('Q1.'), `${file}: 기본 기능이면 대체 모양(이 시험이 의미 있는지 확인)`);
    for (const t of ['Q1. 청소·정비 전 운전 정지 (O / X)', 'Q12', '0.5m', 'TBM 2회', 'CO2 H2S PM2.5', 'No.1 Ver2 1st', 'office fi', '제36조', '2026-12-24']) assert.equal(laid(t, PDF_FONT_OPTS.features), direct(t), `${file}: ${t}`);
  }
});

test('5.5-I 본문 숨김 경고: 그림 배치(본문 상자 없음)에 본문이 있으면 알림, 그림+글·제목 배치는 알리지 않음', () => {
  const s = (id, layout, bullets) => ({ id, block: 'emergency', layout, title: '비상조치', bullets, bullets2: [], fontSize: 18, image: { fileId: 1, source: '자체', license: '사내' } });
  const kinds = (sl) => checkSlides([sl], '16:9').filter((x) => x.kind === '본문 숨김');
  assert.equal(kinds(s('a', 'image', ['119 신고', '대피'])).length, 1);
  assert.match(kinds(s('a', 'image', ['119 신고', '대피']))[0].detail, /본문 2줄/);
  assert.equal(kinds(s('b', 'image', [])).length, 0, '본문 없으면 알리지 않음');
  assert.equal(kinds(s('c', 'imageText', ['119 신고'])).length, 0);
  assert.equal(kinds({ ...s('d', 'title', ['부제']), block: 'cover' }).length, 0);
});
