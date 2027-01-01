// 8단계 6차(8-R) 집계 점검: 같은 조건의 수치를 화면마다 쓰는 계산 경로로 다시 구해 비교하고,
// 집계에서 빠지거나 잘못 셀 수 있는 자료(기한·사업장 누락, 미래 날짜, 중복 등)를 찾는다.
// 서버가 경로별 값을 넘기면 여기서 일치 여부만 판단한다(값을 고치거나 추정하지 않는다).
import { kstToday } from './schema.js';
import { normTitle } from './insight8.js';

export const DIAG_NOTICE = '집계 점검은 같은 조건(기간·사업장·볼 수 있는 자료)에서 화면마다 쓰는 계산 경로로 수치를 다시 구해 비교합니다. 불일치는 원인 확인이 필요하다는 뜻이며, 자동으로 고치지 않습니다. 자료가 없는 값은 비교에서 빼고 \'자료 없음\'으로 표시합니다.';

// rows: [{ key, label, basis, values: [{ screen, value, note }] }] → ok: true(일치) / false(불일치) / null(비교할 값 부족)
export function compareRows(rows = []) {
  return rows.map((r) => {
    const vals = r.values.filter((v) => v.value !== null && v.value !== undefined);
    const uniq = [...new Set(vals.map((v) => String(v.value)))];
    const ok = vals.length < 2 ? null : uniq.length === 1;
    return { ...r, ok, status: ok === null ? '비교 불가(자료 없음)' : ok ? '일치' : '불일치', compared: vals.length };
  });
}
export const diagSummary = (rows) => ({ total: rows.length, ok: rows.filter((r) => r.ok === true).length, bad: rows.filter((r) => r.ok === false).length, na: rows.filter((r) => r.ok === null).length });

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const SITE_NEED = ['ra', 'checklist', 'cert', 'nearmiss', 'goodcase', 'obligation'];
const T = (r) => r?.data?.title || r?.data?.name || r?.code || '';
const closed = (t) => ['완료', '취소', '해당 없음', '보류'].includes(t.data.status) || ['최종 완료', '해당 없음 승인', '취소'].includes(t.data.flow);
const ex = (r, why) => ({ id: r.id, code: r.code || '', type: r.type, title: T(r).slice(0, 80), why });

// 자료 누락·이상 감지. list(type)는 공통 기준(basisList)을 적용한 목록(권한·삭제·예시 범위 반영)
export function dataGaps(list, { today = kstToday(), siteIds = null, max = 20 } = {}) {
  const sites = new Set((siteIds || list('site').map((s) => s.id)).map(Number));
  const out = [];
  const add = (key, label, why, items) => out.push({ key, label, why, count: items.length, items: items.slice(0, max) });
  const tasks = list('task');
  const open = tasks.filter((t) => !closed(t));
  add('taskNoDue', '완료기한이 없는 미종료 업무', '기한 초과·오늘 마감 집계에서 빠집니다.', open.filter((t) => !t.data.dueAt).map((t) => ex(t, '완료기한 미입력')));
  add('taskBadDue', '완료기한 형식이 잘못된 업무', '날짜로 읽을 수 없어 기한 집계에서 빠집니다.', tasks.filter((t) => t.data.dueAt && !YMD.test(t.data.dueAt)).map((t) => ex(t, `기한 값: ${String(t.data.dueAt).slice(0, 20)}`)));
  add('siteMissing', '사업장이 지정되지 않은 사업장 자료', '사업장을 골라 조회하면 집계에서 빠집니다.', SITE_NEED.flatMap((ty) => list(ty)).filter((r) => !r.data?.site && !r.data?.isTemplate).map((r) => ex(r, '사업장 미지정')));
  add('siteUnknown', '없는(삭제된) 사업장을 가리키는 자료', '사업장별 집계에서 빠집니다.', ['task', ...SITE_NEED].flatMap((ty) => list(ty)).filter((r) => r.data?.site && !sites.has(Number(r.data.site))).map((r) => ex(r, `사업장 번호 ${r.data.site}`)));
  const future = [];
  for (const r of list('nearmiss')) if (YMD.test(r.data.occurredAt || '') && r.data.occurredAt > today) future.push(ex(r, `발생일 ${r.data.occurredAt}`));
  for (const r of list('ra')) if (YMD.test(r.data.evalDate || '') && r.data.evalDate > today) future.push(ex(r, `평가일 ${r.data.evalDate}`));
  for (const r of list('incident')) if (YMD.test(r.data.occurredAt || '') && r.data.occurredAt > today) future.push(ex(r, `발생일 ${r.data.occurredAt}`));
  add('futureDate', '발생일·평가일이 오늘 이후인 자료', '기간 실적에 미리 들어가거나 빠질 수 있습니다.', future);
  add('lawNoDate', '시행일이 없는 법령 변경', '시행 예정 집계에서 빠집니다.', list('law_change').filter((r) => !r.data.effectiveAt && !(r.data.effectiveDates || []).length).map((r) => ex(r, '시행일 미입력')));
  add('incidentNoDate', '발생일(월)이 없는 재해사례', '기간별 동향 집계에서 빠집니다.', list('incident').filter((r) => !r.data.occurredAt && !r.data.occurredMonth).map((r) => ex(r, '발생일·발생월 미입력')));
  const dup = new Map();
  for (const t of open) { const n = normTitle(t.data.title); if (n.length < 4) continue; const k = `${n}|${t.data.site || ''}|${t.data.dueAt || ''}`; dup.set(k, [...(dup.get(k) || []), t]); }
  add('dupTask', '제목·사업장·기한이 같은 미종료 업무', '같은 일이 두 번 집계될 수 있습니다.', [...dup.values()].filter((g) => g.length > 1).flatMap((g) => g.map((t) => ex(t, `같은 업무 ${g.length}건`))));
  return out;
}
