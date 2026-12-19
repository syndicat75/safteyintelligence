// 재해사례 업종 재분류 (관리자 전용, 미리보기 → 선택 적용)
// 과거 키워드 규칙이 '콘크리트·골재·발파·아스팔트' 같은 일반 단어만으로 건설공사 사고를
// 레미콘·석산·아스콘으로 분류한 자료를 찾아, 새 규칙(industriesFromText)으로 다시 판정한다.
// - 미리보기는 아무것도 바꾸지 않는다.
// - 적용은 미리보기에서 고른 id만, 서버에서 다시 판정해 바뀌는 경우에만 반영하고 변경 이력을 남긴다.
// - 담당자가 확인(정식 등록)했거나 직접 수정한 이력이 있는 자료는 건드리지 않는다.
import { allRecords, getRecord, updateRecord, historyOf, commit } from './store.js';
import { industriesFromText, CONSTRUCTION_CONTEXT } from './collect/keywords.js';

const MAIN = ['레미콘', '석산', '아스콘'];
const MANUAL_ACTIONS = new Set(['update', 'updated', 'bulk-update', 'confirm-draft', 'ai-reviewed', 'import-update']);
const CONFIRMED = '정식 등록(담당자 확인)';

const textOf = (d) => [d.title, d.overview, d.damage, d.industryText, d.process, d.work].filter(Boolean).join('\n');

export function proposeIndustries(rec) {
  const d = rec.data || {};
  const cur = d.industries || [];
  const curMain = cur.filter((i) => MAIN.includes(i));
  if (!curMain.length) return null;
  const text = textOf(d);
  const found = industriesFromText(text, { title: d.title || '' });
  const keep = curMain.filter((i) => found.includes(i));
  if (keep.length === curMain.length) return null;
  const rest = cur.filter((i) => !MAIN.includes(i));
  const next = [...keep, ...rest];
  const to = next.length ? next : ['공통'];
  const m = String(text).match(CONSTRUCTION_CONTEXT);
  const removed = curMain.filter((i) => !keep.includes(i));
  const reason = m ? `건설공사 맥락('${m[0]}') — 제목에 업종 단어 없이 본문 언급·일반 단어로만 분류됨` : '업종을 특정하는 단어가 없음';
  const priTo = d.priority === '긴급' && !keep.length ? '중요' : d.priority;
  return { from: cur, to, removed, reason, priorityFrom: d.priority || '', priorityTo: priTo || '' };
}

async function manualEdited(id) {
  const h = await historyOf(id).catch(() => null);
  if (!h) return '이력 확인 실패';
  const m = h.find((x) => MANUAL_ACTIONS.has(x.action) && x.user_id);
  return m ? `담당자 수정 이력(${m.action})` : '';
}

export async function reclassifyPreview() {
  const candidates = []; const skipped = [];
  for (const rec of allRecords({ type: 'incident' })) {
    if (rec.demo) continue;
    const p = proposeIndustries(rec);
    if (!p) continue;
    const row = { id: rec.id, code: rec.code, title: rec.data.title, ...p };
    const why = rec.data.draftState === CONFIRMED ? '담당자 확인(정식 등록) 자료' : await manualEdited(rec.id);
    if (why) skipped.push({ ...row, skipReason: why }); else candidates.push(row);
  }
  return { candidates, skipped, total: allRecords({ type: 'incident' }).length };
}

export async function reclassifyApply(ids, userId) {
  const want = new Set((ids || []).map(Number));
  let applied = 0; const skipped = [];
  for (const id of want) {
    const rec = getRecord(id);
    if (!rec || rec.type !== 'incident' || rec.deletedAt) { skipped.push({ id, skipReason: '대상 없음' }); continue; }
    const p = proposeIndustries(rec);
    if (!p) { skipped.push({ id, skipReason: '변경할 내용 없음' }); continue; }
    const why = rec.data.draftState === CONFIRMED ? '담당자 확인(정식 등록) 자료' : await manualEdited(id);
    if (why) { skipped.push({ id, skipReason: why }); continue; }
    const patch = { industries: p.to };
    if (p.priorityTo !== p.priorityFrom) patch.priority = p.priorityTo;
    updateRecord(id, patch, { userId, action: 'reclassify-industry' });
    applied++;
  }
  if (applied) await commit();
  return { applied, skipped };
}
