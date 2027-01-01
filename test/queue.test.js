import test from 'node:test';
import assert from 'node:assert/strict';
import { inboxAiCounts } from '../server/collect/routes.js';
import { hasPendingContent } from '../server/collect/analyze.js';

test('수집함 완료 0건 진단은 제외 자료를 빼고 대기·실패·미대상을 구분한다', () => {
  const item = (aiStatus, status = '검토 대기') => ({ data: { status, aiStatus } });
  assert.deepEqual(inboxAiCounts([
    item('대기'), item('대기', '제외'), item('완료', '제외'), item('미대상'), item('실패'),
  ]), { waiting: 1, completed: 0, failed: 1, ineligible: 1 });
  assert.equal(inboxAiCounts([item('완료')]).completed, 1);
});

test('같은 본문은 동시 요청하지 않고 해시가 없거나 다르면 별도 처리한다', () => {
  const item = (contentHash) => ({ data: { contentHash } });
  const batch = [item('A'), item()];
  assert.equal(hasPendingContent(batch, item('A')), true);
  assert.equal(hasPendingContent(batch, item('B')), false);
  assert.equal(hasPendingContent(batch, item()), false);
});
