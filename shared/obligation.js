// 5-F 법규 이행관리 규칙(서버·화면 공통). 법령 근거 없는 의무는 만들지 않고, 사업장 정보가 없으면 적용 여부를 확정하지 않으며,
// '이행 확인 완료'는 관리자 확인(증빙 필요)으로만 기록한다.
export const OBL_DONE = '이행 확인 완료';
export const OBL_DECIDED = ['적용 대상', '해당 없음', '이행 예정', '진행 중', '이행 확인 요청', OBL_DONE];
export const OBL_CLOSED = ['해당 없음', OBL_DONE];
const d10 = (v) => String(v || '').slice(0, 10);

// prev: 기존 data(신규면 null), next: 저장될 data. 문제가 있으면 오류 문구
export function oblGuard(prev, next) {
  if (!String(next.lawName || '').trim()) return '근거 법령이 없는 의무는 등록할 수 없습니다.';
  if (next.status === OBL_DONE && prev?.status !== OBL_DONE) return "'이행 확인 완료'는 관리자 확인 기능으로만 기록합니다(증빙 필요).";
  if (OBL_DECIDED.includes(next.status) && !next.site) return '대상 사업장이 없으면 적용 여부를 확정할 수 없습니다. 사업장을 지정하거나 상태를 \'자료 확인 필요\'로 두세요.';
  if (prev?.status === OBL_DONE) {
    const keys = Object.keys(next).filter((k) => JSON.stringify(next[k] ?? null) !== JSON.stringify(prev[k] ?? null));
    if (keys.some((k) => !['reviewNote', 'status'].includes(k))) return "확인 완료된 항목입니다. 내용을 바꾸려면 먼저 상태를 '재검토 필요'로 바꾸세요.";
    if (keys.includes('status') && next.status !== '재검토 필요') return "확인 완료 항목은 '재검토 필요'로만 되돌릴 수 있습니다.";
  }
  return '';
}

// 법령 변경 자료에서 이행 항목 초안(AI 호출 없음, 등록된 값만 복사). 대상 사업장이 없으면 사업장 미지정 1건(자료 확인 필요)
export function draftsFromLawChange(lc, lawName = '') {
  const d = lc?.data || {};
  const name = lawName || d.lawName || '';
  if (!name) return [];
  const base = {
    title: `[확인 필요] ${d.title || name} 관련 이행 사항`, lawName: name, article: d.article || '', basisText: String(d.summary || d.changeSummary || '').slice(0, 1000),
    sourceUrl: d.url || '', lawChange: lc.id, effectiveAt: d10(d.effectiveAt) || '', origin: '법령 변경에서 초안',
  };
  const sites = Array.isArray(d.targetSites) ? d.targetSites : [];
  if (!sites.length) return [{ ...base, status: '자료 확인 필요' }];
  return sites.map((s) => ({ ...base, site: s, status: '적용 여부 검토 필요' }));
}

export function oblSummary(list, today) {
  const by = {}; let overdue = 0; let noBasis = 0; const bySite = {};
  for (const r of list) {
    const d = r.data; by[d.status] = (by[d.status] || 0) + 1;
    const due = d10(d.legalDue || d.dueAt);
    const late = due && due < today && !OBL_CLOSED.includes(d.status);
    if (late) overdue++;
    if (!d.article) noBasis++;
    const k = d.site || '미지정'; bySite[k] = bySite[k] || { total: 0, done: 0, late: 0 }; bySite[k].total++; if (d.status === OBL_DONE) bySite[k].done++; if (late) bySite[k].late++;
  }
  return { total: list.length, by, overdue, noArticle: noBasis, bySite };
}
