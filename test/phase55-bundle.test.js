// 5.5-M 업무 자료함 순수 함수 시험: 구분, 초안·확정, 파일 버전, ZIP 묶음 나누기
import test from 'node:test';
import assert from 'node:assert/strict';
import { sectionOf, stageOf, fileBase, withVersions, zipBatches } from '../shared/bundle.js';

test('5.5-M 자료 구분과 초안·확정(기록된 상태 글만 사용)', () => {
  assert.deepEqual(['incident', 'law_change', 'ppt', 'execreport', 'task', 'site'].map(sectionOf), ['incident', 'law', 'edu', 'report', 'task', 'etc']);
  assert.equal(stageOf('ppt', '초안(검토 전)'), '초안');
  assert.equal(stageOf('execreport', '확정'), '확정본');
  assert.equal(stageOf('ppt', '검토 중'), '');
  assert.equal(stageOf('task', '완료'), '', '업무 완료는 문서 확정이 아님');
  assert.equal(stageOf('incident', '확정'), '');
});

test('5.5-M 파일 버전: 같은 자료의 같은 이름만 묶음', () => {
  assert.equal(fileBase('계획서_수정본_v2.docx'), '계획서'); assert.equal(fileBase('계획서 (2).docx'), '계획서'); assert.equal(fileBase('점검표_v3.xlsx'), '점검표');
  const f = (id, record_id, original_name, uploaded_at) => ({ id, record_id, original_name, uploaded_at, size: 1 });
  const r = withVersions([f(2, 1, '계획서_수정본_v1.docx', '2026-02-01'), f(1, 1, '계획서.docx', '2026-01-01'), f(3, 2, '계획서.docx', '2026-03-01')]);
  assert.deepEqual(r.map((x) => [x.id, x.version, x.versions, x.latest]), [[2, 2, 2, true], [1, 1, 2, false], [3, 1, 1, true]]);
});

test('5.5-M ZIP 묶음: 상한 안으로 나누고 큰 파일은 따로', () => {
  const r = zipBatches([{ id: 1, size: 6 }, { id: 2, size: 5 }, { id: 3, size: 20 }, { id: 4, size: 4 }], 10);
  assert.deepEqual(r.batches.map((b) => b.map((f) => f.id)), [[1], [2, 4]]);
  assert.deepEqual(r.big.map((f) => f.id), [3]);
  assert.deepEqual(zipBatches([], 10), { batches: [], big: [] });
});
