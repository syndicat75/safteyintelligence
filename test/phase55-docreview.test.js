// 5.5-L 문서 검토·교정 순수 함수 시험(에뮬레이터 불필요): 검사 규칙, AI 초안 걸러내기, 모양을 유지한 수정본
import test from 'node:test';
import assert from 'node:assert/strict';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import PptxGenJS from 'pptxgenjs';
import { unzipSync, strFromU8 } from 'fflate';
import { reviewUnits, coverage, FORMAT_NOTE } from '../shared/docReview.js';
import { reviseFile, layoutOf, acceptAiItems, reviewXlsx } from '../server/docReview.js';
import { extractText } from '../server/extract.js';

const cats = (items, c) => items.filter((i) => i.category === c);

test('5.5-L 규칙 검사: 표기·용어·반복·날짜·계산·빈도×강도·중복·필수항목·법령 안내', () => {
  const units = [
    { loc: '1쪽', text: '위험성 평가는 몇일 안에 실시 할수 있다. 점검 점검 후 2026-02-30 까지 보고' },
    { loc: '2쪽', text: '교육일 2026. 12. 24.(월) · 기간 2026-12-31 ~ 2026-12-01\n인원 12 × 3 = 35 명, 합계 10 + 5 = 15' },
    { loc: '표!1', text: '작업 | 빈도 | 강도 | 위험성' },
    { loc: '표!2', text: '컨베이어 | 3 | 4 | 10' },
    { loc: '3쪽', text: '산업안전보건법에 따라 컨베이어 정비 전에는 반드시 전원을 차단하고 잠금장치를 건다.' },
    { loc: '4쪽', text: '산업안전보건법에 따라 컨베이어 정비 전에는 반드시 전원을 차단하고 잠금장치를 건다.' },
  ];
  const items = reviewUnits(units, { docType: '위험성평가서', docDate: '2026-01-01', lawChanges: [{ code: 'LCH-1', title: '[예시] 개정', lawName: '산업안전보건법', date: '2026-06-01' }] });
  assert.ok(cats(items, '맞춤법·띄어쓰기').some((i) => i.fix.find === '몇일' && i.fix.replace === '며칠'));
  assert.ok(cats(items, '맞춤법·띄어쓰기').some((i) => i.fix.find === '할수' && i.fix.replace === '할 수'));
  assert.ok(cats(items, '전문용어').some((i) => i.fix.replace === '위험성평가'));
  assert.ok(cats(items, '문맥과 표현').some((i) => i.fix?.find === '점검 점검'));
  const d = cats(items, '날짜 오류');
  assert.ok(d.some((i) => i.issue.includes('2026-02-30') && i.severity === '높음' && !i.fix), '없는 날짜는 자동 수정 안 함');
  assert.ok(d.some((i) => i.suggestion === '(목)' && i.fix.replace.endsWith('(목)')), JSON.stringify(d));
  assert.ok(d.some((i) => i.issue === '기간의 끝이 시작보다 빠름'));
  const c = cats(items, '계산 오류');
  assert.ok(c.some((i) => i.suggestion === '= 36') && c.some((i) => i.suggestion === '위험성 12'));
  assert.equal(c.length, 2, '맞는 식(10+5=15)은 알리지 않음');
  assert.equal(cats(items, '중복내용').length, 1);
  assert.ok(cats(items, '필수항목 누락 가능성').some((i) => i.issue.includes('감소대책') && /누락 확정이 아님/.test(i.reason)));
  assert.ok(cats(items, '법령·지침 최신성').some((i) => i.basis.startsWith('LCH-1')));
  assert.deepEqual(items.map((i) => i.id), items.map((_, k) => k + 1));
  assert.equal(items[0].severity, '높음');
  assert.equal(coverage({ ext: 'pdf', docType: '기타', aiUsed: false, hasLayout: false, lawCount: 0 }).length, 14);
  assert.ok(FORMAT_NOTE.pdf.includes('직접 고칠 수 없습니다'));
});

test('5.5-L AI 초안: 원문에 없는 글은 버리고, 숫자·법령 이름이 새로 생기면 자동 수정하지 않음', () => {
  const units = [{ loc: '1쪽', text: '작업 전 전원을 차단 한다. 점검은 주 1회 실시한다.' }];
  const r = acceptAiItems([
    { original: '차단 한다', replacement: '차단한다', issue: '띄어쓰기', severity: '낮음', category: '맞춤법·띄어쓰기' },
    { original: '주 1회', replacement: '주 3회', issue: '모순', severity: '높음' },
    { original: '작업 전 전원을', replacement: '산업안전보건법에 따라 작업 전 전원을', issue: '근거' },
    { original: '원문에 없는 글', replacement: 'x', issue: '환각' },
  ], units);
  assert.equal(r.dropped, 1); assert.equal(r.items.length, 3);
  assert.deepEqual(r.items[0].fix, { find: '차단 한다', replace: '차단한다' });
  assert.ok(!r.items[1].fix && !r.items[2].fix);
  assert.ok(r.items.every((i) => i.source === 'AI 초안' && i.loc === '1쪽'));
});

const edits = [{ id: 1, find: '몇일', replace: '며칠' }, { id: 2, find: '위험성 평가', replace: '위험성평가' }, { id: 3, find: '없는 글', replace: 'x' }];

test('5.5-L 수정본: DOCX — 나뉜 글자 조각도 바꾸고 글꼴·크기 유지, 원본 버퍼는 그대로', async () => {
  const doc = new Document({ sections: [{ children: [
    new Paragraph({ children: [new TextRun({ text: '위험성 ', bold: true, font: '맑은 고딕', size: 28 }), new TextRun({ text: '평가는 몇일 <안> & 실시', size: 20 })] }),
    new Paragraph({ children: [new TextRun('바꾸지 않는 문단')] }),
  ] }] });
  const buf = await Packer.toBuffer(doc); const before = Buffer.from(buf);
  const r = reviseFile(buf, 'docx', edits);
  assert.deepEqual([...r.counts.keys()].sort(), [1, 2]);
  assert.ok(buf.equals(before));
  const xml = strFromU8(unzipSync(new Uint8Array(r.buf))['word/document.xml']);
  assert.match(xml, /<w:b\/>/); assert.match(xml, /w:val="28"/); assert.match(xml, /&lt;안&gt; &amp; 실시/);
  const t = await extractText(r.buf, 'a.docx');
  assert.equal(t.units[0].text, '위험성평가는 며칠 <안> & 실시');
  assert.equal(t.units[1].text, '바꾸지 않는 문단');
});

test('5.5-L 수정본: XLSX·PPTX·TXT, 배치 점검(작은 글자·밖으로 나간 개체·목차)', async () => {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('평가');
  ws.getCell('A1').value = '몇일 소요'; ws.getCell('A1').font = { bold: true, size: 14 }; ws.getCell('B1').value = 12; ws.getCell('C1').value = { formula: 'B1*2', result: 24 };
  const x = reviseFile(Buffer.from(await wb.xlsx.writeBuffer()), 'xlsx', edits);
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(x.buf); const s = wb2.getWorksheet('평가');
  assert.equal(s.getCell('A1').value, '며칠 소요'); assert.equal(s.getCell('A1').font.size, 14); assert.equal(s.getCell('C1').formula, 'B1*2');

  const p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE';
  const a = p.addSlide(); a.addText('목차', { x: 1, y: 0.5, w: 8, h: 1, fontSize: 32 }); a.addText([{ text: '위험요인', options: { breakLine: true } }, { text: '비상 대응' }], { x: 1, y: 2, w: 8, h: 3, fontSize: 24 });
  const b = p.addSlide(); b.addText('위험요인', { x: 1, y: 0.5, w: 8, h: 1, fontSize: 32 }); b.addText('몇일 이내에 조치 내용을 작은 글씨로 적음', { x: 12, y: 2, w: 5, h: 1, fontSize: 8 });
  const buf = await p.write({ outputType: 'nodebuffer' });
  const l = layoutOf(buf, 'pptx');
  assert.ok(l.smallText.some((q) => q.loc === '슬라이드 2' && q.size === 8));
  assert.ok(l.outside.some((q) => q.loc === '슬라이드 2'));
  assert.deepEqual(l.toc.missing, ['비상 대응']);
  const items = reviewUnits((await extractText(buf, 'a.pptx')).units, { docType: '안전보건교육 PPT', layout: l });
  for (const c of ['글자 크기와 가독성', '이미지 및 도표 배치', '목차 불일치']) assert.ok(cats(items, c).length, c);
  const fixed = reviseFile(buf, 'pptx', edits);
  assert.ok((await extractText(fixed.buf, 'a.pptx')).units.some((u) => u.text.includes('며칠 이내')));
  assert.match(strFromU8(unzipSync(new Uint8Array(fixed.buf))['ppt/slides/slide2.xml']), /sz="800"/);

  const t = reviseFile(Buffer.from('몇일 몇일', 'utf8'), 'txt', edits);
  assert.equal(t.buf.toString(), '며칠 며칠'); assert.equal(t.counts.get(1), 2);
  assert.throws(() => reviseFile(Buffer.from([0xbf, 0xed, 0xc7, 0xe8]), 'txt', edits), /UTF-8/);
});

test('5.5-L 검토표: 수식으로 시작하는 칸은 글자로, 검사 범위 시트 포함', async () => {
  const buf = await reviewXlsx('[예시] 검토', { fileName: 'a.txt', at: '2026-12-24T00:00:00Z', applied: [1], coverage: coverage({ ext: 'txt', docType: '기타' }), items: [{ id: 1, severity: '낮음', category: '중복내용', loc: '', original: '=HYPERLINK("http://x")', issue: 'i', suggestion: 's', reason: 'r', basis: '', source: '규칙' }] });
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  assert.equal(wb.getWorksheet('검토표').getCell('E2').value, '\'=HYPERLINK("http://x")');
  assert.equal(wb.getWorksheet('검토표').getCell('K2').value, '수정본 반영');
  assert.ok(wb.getWorksheet('검사 범위').rowCount > 14);
});

test('5.5-L 점검 중 발견: 업무비서도 저장값 "민감(AI 전송 안 함)" 문서를 AI로 보내지 않음', async () => {
  const { sendable } = await import('../server/assistant.js');
  const view = { sources: [] };
  assert.equal(sendable({ type: 'regdoc', data: { security: '민감(AI 전송 안 함)' } }, view, { sendInternal: true }), false);
  assert.equal(sendable({ type: 'regdoc', data: { security: '사내 한정' } }, view, { sendInternal: true }), true);
});
