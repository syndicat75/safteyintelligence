// 5.5-H 위험성평가 품질검토 12종(지시서 순서) + 규칙 기반 감소대책 후보.
// - 기본 검토(raSheet.reviewSheet: 누락·형식적 문구·구체성·계산 오류·전후 논리·참여 기록)에 검토 번호를 붙이고,
//   작업단계·위험요인 누락 가능성·관련 없는 위험요인·중복 항목·조치 중복·판단근거·결과 공유·법령/지침·증빙 확인을 더한다.
// - 결과는 담당자 '검토 의견'(확인 질문)이며 평가표를 자동으로 고치지 않는다. 법령 조문·공식 기준·수치를 만들지 않고,
//   근로자 참여·현장 확인·서명·조치 결과를 대신 작성하지 않는다. AI를 부르지 않는다.
// - 이 파일은 schema.js가 불러오지 않는다(raSheet.js ↔ schema.js ↔ match.js 순환 참조 방지).
import { reviewSheet, calcRow, isGenericMeasure, measureItems } from './raSheet.js';
import { similarCandidates } from './similar.js';

export const RA_CHECKS = [
  [1, '누락된 작업단계'], [2, '누락 가능성이 있는 위험요인'], [3, '작업과 관련 없는 위험요인'], [4, '중복 평가항목'],
  [5, '현재 조치와 추가 대책의 중복'], [6, '평가점수 계산 오류'], [7, '감소대책의 구체성'], [8, '조치 전후 위험성 판단근거'],
  [9, '근로자 참여기록'], [10, '평가결과 공유방법'], [11, '관련 법령 및 기술지침'], [12, '증빙자료 확인사항'],
];

const N = (s) => String(s ?? '').toLowerCase().replace(/[\s·.,:;()[\]{}'"\-_/~!?]+/g, '');
const T = (...xs) => xs.map((x) => String(x ?? '')).join(' ');
const workText = (r) => T(r.process, r.work, r.step, r.place, r.equip, r.agent);
const hazText = (r) => T(r.hazard, r.accType, r.cause);
const list = (ns) => (ns.length > 8 ? `${ns.slice(0, 8).join(', ')} 외 ${ns.length - 8}개` : ns.join(', '));

// 2번: 작업·설비에 이 규칙(shared/similar.js)이 걸리는데 위험요인·재해형태·사고 과정에 해당 표현이 없으면 '누락 가능'
const RULE_HAZ = {
  conveyor: [/끼임|협착|말림|감김/, '끼임·말림'], crusher: [/끼임|협착|떨어짐|추락|맞음|비래/, '끼임·떨어짐·맞음'],
  mixer: [/끼임|협착|말림|감김/, '끼임·말림'], vehicle: [/부딪힘|충돌|깔림|치임|협착|끼임|전도|넘어짐/, '부딪힘·깔림'],
  fall: [/떨어짐|추락/, '떨어짐(추락)'], confined: [/질식|산소|유해\s*가스|중독/, '질식·유해가스'],
  blast: [/붕괴|무너짐|낙석|맞음|비래|낙하/, '붕괴·낙석·맞음'], heat: [/화상|화재|폭발|고온/, '화상·화재·폭발'], electric: [/감전/, '감전'],
};
const KIND_HAZ = {
  '폭염 및 한랭작업': [/온열|열사병|열탈진|열경련|탈진|한랭|저체온|동상|동창/, '온열질환·한랭질환'],
  '화학물질 취급작업': [/중독|흡입|피부|화학|누출|노출|폭발|화재|화상/, '화학물질 노출(흡입·피부 접촉)·누출'],
};
// 1번: 평가 유형별로 흔히 빠지는 작업단계(보이지 않으면 '해당하면 추가' 의견). 법정 기준이 아니라 확인 질문이다.
const KIND_STEPS = {
  유지보수작업: [[/정지|차단|잠금|loto|표지|꼬리표/i, '운전 정지·위험에너지 차단(잠금·표지) 단계'], [/복구|재가동|시운전|정리/, '작업 후 복구·재가동(시운전) 단계']],
  '설비 변경작업': [[/변경\s*(전|후|내용|사항|관리)/, '변경 전후 비교(무엇이 바뀌는지) 단계'], [/시운전|시험\s*운전|재가동/, '시운전 단계']],
  비정형작업: [[/허가|작업\s*계획|사전\s*협의/, '작업 허가·작업 계획 확인 단계'], [/감시|신호|유도|2인/, '감시인·신호수 배치 확인']],
  외주공사: [[/협의|허가|사전\s*교육|안전보건\s*정보/, '착수 전 협의·작업 허가·안전보건정보 제공 단계'], [/혼재|동시\s*작업|구획|출입\s*통제/, '혼재작업·출입 통제 확인']],
  '도급 및 협력업체 작업': [[/협의|허가|안전보건\s*정보|사전\s*교육/, '도급인·수급인 사전 협의·안전보건정보 제공 단계'], [/합동\s*점검|순회\s*점검|협의체/, '합동·순회 점검 단계']],
  '사고 발생 후 재검토': [[/사고|재해|경위/, '사고 경위·원인 확인 단계'], [/재발|개선\s*대책|재검토/, '재발 방지 대책 검토 단계']],
  '폭염 및 한랭작업': [[/휴식|그늘|음료|식수|물\s*(비치|섭취|공급|제공)|보온|난방|쉼터|휴게/, '휴식·물(음료)·그늘 또는 보온 조치'], [/온도|체감|기온|기상|날씨/, '온도·기상 조건 확인']],
  '화학물질 취급작업': [[/msds|물질안전보건자료|경고\s*표지/i, '물질안전보건자료(MSDS)·경고표지 확인 단계'], [/누출|비상|세안|샤워|흡착/, '누출·비상 대응 단계'], [/환기|국소\s*배기/, '환기(국소배기) 확인']],
};
// 3번: 위험요인에 나온 설비가 그 행(또는 평가표 전체)의 작업·설비 정보에 없으면 '관련 여부 확인'
const EQUIP = ['고소작업대', '믹서트럭', '컨베이어', '크러셔', '파쇄기', '혼합기', '지게차', '크레인', '호이스트', '굴착기', '굴삭기', '분전반', '용접기', '그라인더', '압축기', '사일로', '보일러', '사다리', '믹서', '덤프', '로더', '호퍼', '버너', '비계', '탱크', '맨홀', '발파'];
const equipIn = (text) => { let h = String(text || ''); const out = []; for (const w of EQUIP) if (h.includes(w)) { out.push(w); h = h.split(w).join(' '); } return out; };
const CONTRACT = /협력|수급|외주|도급|하청|용역/;

// sheet: 평가표 필드({ method 또는 raMethod, raKind, participants, shareMethod, refs, evidence, freqMax, sevMax, bands, title? })
// ctx: { refs: 연결된 법령·지침 수, incidents: 연결된 사고사례 수, files: 첨부파일 수 } — 모르면 생략(기재 내용만 봄)
export function reviewRa(sheet = {}, rows = [], ctx = {}) {
  const s = { ...sheet, method: sheet.method || sheet.raMethod };
  const base = reviewSheet(s, rows);
  const issues = [...base.issues];
  const add = (kind, row, msg, check) => issues.push({ kind, row, msg, check });
  const kind = String(s.raKind || '');
  const allWork = T(s.title, ...rows.map(workText));
  const allHaz = rows.map(hazText).join(' ');
  const sheetText = T(allWork, allHaz, ...rows.map((r) => T(r.current, r.measures, r.verify)));

  // 1 작업단계
  if (rows.length && !rows.some((r) => String(r.step || '').trim())) add('작업단계', null, '세부작업 단계가 비어 있습니다. 작업 순서(준비→작업→정리 등)대로 나누어 평가하면 빠진 단계를 찾기 쉽습니다.', 1);
  if (rows.length) for (const [re, label] of KIND_STEPS[kind] || []) if (!re.test(sheetText)) add('작업단계', null, `[${kind}] '${label}'이(가) 평가표에 보이지 않습니다 — 해당하면 단계를 추가하세요.`, 1);
  // 2 위험요인 누락 가능
  if (rows.length) {
    for (const rule of similarCandidates(allWork)) {
      const h = RULE_HAZ[rule.key]; if (!h) continue;
      if (!h[0].test(allHaz)) add('위험요인 누락 가능', null, `${rule.label} 관련 작업이 있는데 '${h[1]}' 위험요인이 평가에 없습니다 — 해당 여부를 확인하세요.`, 2);
    }
    const kh = KIND_HAZ[kind];
    if (kh && !kh[0].test(allHaz)) add('위험요인 누락 가능', null, `[${kind}] '${kh[1]}' 위험요인이 평가에 없습니다 — 해당 여부를 확인하세요.`, 2);
    if (kind === '사고 발생 후 재검토' && ctx.incidents === 0) add('위험요인 누락 가능', null, '사고 발생 후 재검토인데 연결된 사고사례가 없습니다. 사고 내용을 연결하면 재해 유형과 원인을 대조할 수 있습니다.', 2);
  }
  // 3 관련 없는 위험요인
  rows.forEach((r, i) => {
    const own = N(workText(r));
    for (const w of equipIn(hazText(r))) if (!own.includes(N(w)) && !N(allWork).includes(N(w))) add('관련 없는 위험요인', i + 1, `위험요인의 '${w}'이(가) 작업·설비 정보에 없습니다 — 이 작업과 관련 있는 위험요인인지 확인하세요.`, 3);
  });
  // 4 중복 평가항목
  const seen = new Map();
  rows.forEach((r, i) => {
    if (!String(r.hazard || '').trim()) return;
    const key = `${N(T(r.process, r.work, r.step))}|${N(r.hazard)}`;
    if (seen.has(key)) add('중복 항목', i + 1, `${seen.get(key)}행과 같은 작업·위험요인이 다시 평가되었습니다(하나로 합치거나 구분 내용을 적으세요).`, 4);
    else seen.set(key, i + 1);
  });
  // 5 현재 조치와 추가 대책의 중복
  rows.forEach((r, i) => {
    const cur = N(r.current); const its = measureItems(r.measures).map(N).filter((x) => x.length >= 2);
    if (cur && its.length && its.every((m) => cur.includes(m))) add('조치 중복', i + 1, '추가 감소대책이 현재 안전조치와 같습니다. 이미 하고 있는 조치는 추가 대책이 아닙니다.', 5);
  });
  // 7 대책 구체성(평가표 전체): 같은 문구 반복·일반 문구 비율
  const measRows = rows.map((r) => String(r.measures || '').trim()).filter(Boolean);
  const rep = new Map(); for (const m of measRows) rep.set(N(m), (rep.get(N(m)) || 0) + 1);
  for (const [k, c] of rep) if (c >= 3) add('대책 구체성', null, `같은 감소대책 문구가 ${c}개 행에 반복됩니다('${measRows.find((m) => N(m) === k).slice(0, 30)}'). 행마다 작업에 맞게 구체화하세요.`, 7);
  const generic = measRows.filter(isGenericMeasure).length;
  if (measRows.length >= 3 && generic * 2 >= measRows.length) add('대책 구체성', null, `감소대책 ${measRows.length}건 중 ${generic}건이 일반 문구(안전교육·보호구 착용·안전수칙·작업 전 점검·관리감독)입니다.`, 7);
  // 8 판단근거(개선 전 위험성을 정한 이유)
  const noBasis = [];
  rows.forEach((r, i) => { const c = calcRow(r, s); const before = c.risk != null || r.grade3 || r.check; if (before && !String(r.basis || '').trim()) noBasis.push(i + 1); });
  if (noBasis.length) add('판단근거', null, `위험성 판단근거가 없는 행: ${list(noBasis)} — 빈도·강도(또는 판단)를 그렇게 정한 이유(작업 빈도·노출 시간·기존 조치 상태 등)를 적으세요.`, 8);
  // 9 근로자 참여(기본 검토의 참여 기록 + 의견 확인사항·협력업체 참여)
  if (rows.length && !rows.some((r) => String(r.workerAsk || '').trim())) add('참여 기록', null, '근로자 의견 확인사항(작업자에게 확인할 내용)이 없습니다. 확인한 결과는 실제 들은 내용만 기록하세요.', 9);
  const part = String(s.participants || '').trim();
  if (part && ['외주공사', '도급 및 협력업체 작업'].includes(kind) && !CONTRACT.test(part)) add('참여 기록', null, `[${kind}] 협력업체(수급인) 근로자 참여 기록이 보이지 않습니다.`, 9);
  // 10 결과 공유
  if (!String(s.shareMethod || '').trim()) add('결과 공유', null, '평가결과 공유 방법·일시 기록이 없습니다(예: TBM·게시·교육 — 실제 공유한 것만 담당자가 기록).', 10);
  // 11 관련 법령·기술지침
  if (!String(s.refs || '').trim() && !(Number(ctx.refs) > 0)) add('법령·지침', null, '관련 법령·기술지침 확인 기록이 없습니다. 확인한 법령·지침을 적거나 관련 자료를 연결하세요(시스템이 조문을 만들지 않음).', 11);
  // 12 증빙자료 확인
  const noVerify = []; rows.forEach((r, i) => { if (String(r.measures || '').trim() && !String(r.verify || '').trim()) noVerify.push(i + 1); });
  if (noVerify.length) add('증빙', null, `조치 후 확인사항(무엇으로 완료를 확인할지)이 없는 감소대책 행: ${list(noVerify)}`, 12);
  const done = []; rows.forEach((r, i) => { if (r.doneAt) done.push(i + 1); });
  if (done.length && !String(s.evidence || '').trim() && !(Number(ctx.files) > 0)) add('증빙', null, `조치 완료일이 입력된 행(${list(done)})의 증빙자료 확인 기록이 없습니다(사진·점검표 등 — 실제 확인한 것만 기록).`, 12);

  const rowChecks = new Set([2, 3, 4, 5, 7, 8, 12]);
  const checks = RA_CHECKS.map(([no, name]) => {
    const count = issues.filter((x) => x.check === no).length;
    return { no, name, count, state: count ? '의견 있음' : !rows.length && rowChecks.has(no) ? '확인할 행 없음' : '이상 없음' };
  });
  const by = {}; for (const x of issues) by[x.kind] = (by[x.kind] || 0) + 1;
  return { issues, by, total: issues.length, checks, aiPending: rows.filter((r) => r.aiDraft).length };
}

// 규칙 기반 감소대책 후보: 행의 작업·설비·위험요인 표현으로 shared/similar.js 규칙과 평가 유형별 후보를 고른다.
// 이미 현재 조치·추가 대책에 있는 내용은 빼고, 담당자가 골라 넣는다(자동 반영 없음).
const KIND_MEASURES = {
  '폭염 및 한랭작업': ['작업 시간대 조정·휴식 시간 확보(사내 기준)', '그늘·휴게 장소와 물(음료) 비치', '온열·한랭질환 증상 확인과 응급조치 방법 안내', '방한 보호구·보온 휴게 장소(한랭 작업)', '결빙 구간 미끄럼 방지 조치(한랭 작업)'],
  '화학물질 취급작업': ['물질안전보건자료(MSDS) 비치와 취급 근로자 교육', '국소배기장치 설치·작동 확인', '취급 물질에 맞는 호흡용 보호구·화학용 장갑 지정', '누출 시 흡착제·세안 설비 비치'],
  '외주공사': ['착수 전 작업 허가와 위험 정보 제공', '혼재작업 구역 구획·출입 통제'],
  '도급 및 협력업체 작업': ['도급인·수급인 사전 협의(작업 내용·위험·대책)', '합동 안전점검 실시와 결과 공유'],
};
export function measureCandidates(row = {}, kind = '') {
  const text = T(workText(row), hazText(row));
  const out = [];
  for (const r of similarCandidates(text)) out.push(...r.tech.map((x) => `${x} 설치`), ...r.admin);
  out.push(...(KIND_MEASURES[kind] || []));
  const have = N(T(row.current, row.measures));
  return [...new Set(out)].filter((x) => !have.includes(N(x))).slice(0, 8);
}
