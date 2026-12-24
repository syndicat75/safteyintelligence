// 5.5-K 경영진 보고 순수 규칙
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCompare, dedupeEntries, rowKey, defaultPeriod, REPORT_KINDS, reportBlocks, kpiKeys, EXTERNAL_KPIS } from '../shared/execreport.js';

test('행 식별은 관리번호 우선, 중복 제거는 기호·공백 무시', () => {
  assert.equal(rowKey(['정보', 'INF-2026-0001', '제목']), 'INF-2026-0001');
  assert.equal(rowKey(['업무 기한', '점검', '2026-12-01', '진행']), '업무 기한|점검|2026-12-01');
  const d = dedupeEntries([{ row: ['2026-12-01', 'A-1', '끼임 사고!'] }, { row: ['2026-12-01', 'A-2', '끼임사고'] }, { row: ['2026-12-02', 'A-3', '끼임 사고'] }], (r) => `${r[0]}|${r[2]}`);
  assert.equal(d.entries.length, 2); assert.equal(d.merged, 1);
});

test('일일 보고의 기본 기간은 어제, 모든 종류가 기간을 가진다', () => {
  assert.deepEqual(defaultPeriod('일일 업무보고', '2027-01-01'), { from: '2026-12-31', to: '2026-12-31' });
  for (const k of Object.keys(REPORT_KINDS)) { const p = defaultPeriod(k, '2026-12-25'); assert.ok(p.from <= p.to && p.to < '2026-12-25', k); }
});

test('이전 보고 비교: 신규 강조·해소 표시·지표 변화, 이전 보고가 없으면 안내', () => {
  const mk = (rows, v) => ({ title: 't', range: { from: '2026-12-01', to: '2026-12-31' }, stats: { x: { label: '지표', unit: '건', value: v } }, items: [{ key: 'changes', label: '변경', list: { cols: ['a'], rows: [] } }, { key: 'overdue', label: '지연', list: { cols: ['관리번호'], rows } }] });
  const cur = applyCompare(mk([['TSK-1'], ['TSK-3']], 5), mk([['TSK-1'], ['TSK-2']], 3));
  assert.deepEqual(cur.items[1].list.marks, [1]); assert.equal(cur.compare.added, 1); assert.equal(cur.compare.gone, 1);
  const rows = cur.items[0].list.rows.map((r) => r[0]); assert.deepEqual(rows, ['지표', '신규', '해소·제외']);
  const none = applyCompare(mk([['TSK-1']], 1), null); assert.equal(none.compare, null); assert.match(none.items[0].list.empty, /이전 보고서가 없습니다/); assert.equal(none.items[1].list.marks, undefined);
});

test('외부 동향 중심은 사내 지표를 빼고, 의사결정 요청은 제목을 둔다', () => {
  assert.deepEqual(kpiKeys({ scope: 'external' }), EXTERNAL_KPIS);
  const b = reportBlocks({ title: 't', kind: '월간 업무보고', status: '작성 중', range: { from: '2026-12-01', to: '2026-12-31' }, stats: {}, items: [], requests: '예산 승인' }, 'detail');
  assert.ok(b.some((x) => x.t === 'h2' && x.text === '의사결정 요청사항'));
});
