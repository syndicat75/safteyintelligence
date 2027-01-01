// 7단계 4차 공용 정의 — 7-J 근거 연결, 7-K 위험성평가 초안, 7-L 결과물, 7-M 개선조치(서버·화면 공용, AI 호출 없음)
import { HAZARD_ITEMS, PRIORITY, PRIORITY_KEYS } from './inspect.js';

// ───────── 7-J 근거 연결(등록 자료에서만) ─────────
// 위험 항목별 검색어. 등록된 법령·사고사례·기술자료의 제목·개요에서 찾는다(조문·사례를 만들지 않음).
export const HAZARD_KEYWORDS = {
  '추락 위험요인': ['추락', '떨어짐', '고소작업', '안전대'], '개구부 관련 위험요인': ['개구부', '추락', '떨어짐', '덮개'],
  '안전난간 상태': ['안전난간', '난간', '추락', '떨어짐'], '작업발판 상태': ['작업발판', '발판', '비계', '추락'],
  '사다리 사용상태': ['사다리', '이동식 사다리', '떨어짐'], '끼임 위험요인': ['끼임', '협착', '컨베이어', '롤러'],
  '회전체 노출 의심': ['회전체', '회전', '끼임', '덮개', '방호'], '방호장치 상태': ['방호장치', '방호덮개', '방호', '끼임'],
  '낙하물 위험요인': ['낙하', '맞음', '낙하물'], '차량과 근로자 동선 혼재': ['차량', '부딪힘', '동선', '유도자', '지게차'],
  '차량계 건설기계 관련 위험': ['차량계 건설기계', '굴착기', '로더', '덤프', '건설기계'], '충돌 및 협착 위험': ['충돌', '부딪힘', '협착', '끼임'],
  '적재물 전도 가능성': ['적재', '전도', '깔림', '뒤집힘', '무너짐'], '통로 확보 상태': ['통로', '넘어짐', '보행'],
  '정리정돈 상태': ['정리정돈', '넘어짐', '걸려'], '보호구 착용상태': ['보호구', '안전모', '안전대', '보안경', '방진마스크'],
  '안전표지 상태': ['안전표지', '표지', '경고표지'], '전기설비 외관': ['전기', '감전', '분전반', '접지'],
  '배선 및 전선 외관': ['전선', '배선', '감전', '누전'], '화재 위험요인': ['화재', '폭발', '인화', '용접', '불티'],
  '소화설비 주변상태': ['소화기', '소화설비', '화재'], '위험물 보관상태': ['위험물', '인화성', '저장', '폭발'],
  '화학물질 표시상태': ['화학물질', 'MSDS', '물질안전보건자료', '경고표지'], '밀폐공간 관련 확인사항': ['밀폐공간', '질식', '산소', '사일로'],
  '분진 관련 확인사항': ['분진', '집진', '호흡기', '방진마스크'], '고온설비 관련 위험': ['고온', '화상', '이상온도', '아스팔트'],
  '구조물 외관 이상': ['구조물', '붕괴', '무너짐'], '굴착 및 사면 관련 위험': ['굴착', '사면', '붕괴', '낙석', '토사'],
  '중량물 취급 관련 위험': ['중량물', '인양', '크레인', '줄걸이', '근골격계'], '기타 사용자 지정 항목': [],
};
// 근거 종류: 법령 원문·기술적 권고·사고사례·사내 자료를 서로 구분해 표시한다.
export const EVIDENCE_KINDS = {
  law: { label: '법령·고시(등록 원문)', basis: '법령' }, law_change: { label: '법령 변경사항', basis: '법령' },
  info: { label: '기술자료·지침(권고)', basis: '기술적 권고' }, incident: { label: '산업재해 사례', basis: '사고사례' },
  content: { label: '교육·콘텐츠', basis: '사내 자료' }, ppt: { label: '교육 PPT', basis: '사내 자료' },
  checklist: { label: '점검 체크리스트', basis: '사내 자료' }, ra: { label: '위험성평가 자료·지침', basis: '사내 자료' },
};
export const EVIDENCE_TYPES = Object.keys(EVIDENCE_KINDS);
const textOf = (r) => { const d = r.data || {}; return [d.title, d.name, d.summary, d.overview, d.content, d.articles, d.accidentType, d.agent, d.equipmentText, d.process, d.work, d.message, d.purpose].filter((x) => typeof x === 'string').join(' ').slice(0, 4000); };
const titleOf = (r) => r.data?.title || r.data?.name || r.code || '';

// 위험요인 하나에 대한 검색어(항목 검색어 + 재해 유형 + 이름의 두 글자 이상 단어 일부)
export function hazardTerms(h) {
  const base = HAZARD_KEYWORDS[h?.category] || [];
  const acc = h?.accidentType ? [String(h.accidentType).split(/[·,\s]/)[0]] : [];
  const name = String(h?.name || '').replace(/\[[^\]]*\]/g, ' ').replace(/[^\w가-힣\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 2 && !/^(가능성|필요|확인|상태|위험|요인|관련|부족|미흡|의심)$/.test(w)).slice(0, 3);
  return [...new Set([...base, ...acc, ...name].filter(Boolean))];
}
// recs: 권한 범위 안의 후보 자료. 반환: 근거 종류별 상위 항목과 '관련성이 있는 이유'(일치한 검색어)
export function matchEvidence(h, recs, { per = 3, industry = '' } = {}) {
  const terms = hazardTerms(h); if (!terms.length) return [];
  const out = [];
  for (const r of recs) {
    if (!r?.data || r.deletedAt || r.demo || !EVIDENCE_KINDS[r.type]) continue;
    if (r.data.draftState === '자동 반영(검토 전 초안)') continue; // 검토 전 자동 수집 초안은 근거로 쓰지 않음
    const title = titleOf(r); const body = textOf(r);
    const inTitle = terms.filter((t) => title.includes(t)); const inBody = terms.filter((t) => !inTitle.includes(t) && body.includes(t));
    const score = inTitle.length * 3 + inBody.length + (industry && (r.data.industries || []).includes(industry) ? 1 : 0);
    if (!inTitle.length && inBody.length < 2) continue; // 본문 단어 하나만 겹치면 관련성이 약해 제외
    out.push({ rec: r, score, matched: [...inTitle, ...inBody] });
  }
  out.sort((a, b) => b.score - a.score || String(b.rec.updatedAt || '').localeCompare(String(a.rec.updatedAt || '')));
  const byType = {}; const res = [];
  for (const x of out) { byType[x.rec.type] = (byType[x.rec.type] || 0) + 1; if (byType[x.rec.type] <= per) res.push(x); }
  return res;
}
// 근거 한 건을 화면·보고서용으로(등록된 필드만, 없는 값은 비움)
export function evidenceOut(r, matched = []) {
  const d = r.data || {}; const k = EVIDENCE_KINDS[r.type];
  const base = { id: r.id, type: r.type, code: r.code, kind: k.label, basis: k.basis, title: titleOf(r), url: d.url || d.publishUrl || '', reason: matched.length ? `검색어 일치: ${matched.slice(0, 4).join(', ')}` : '담당자 연결' };
  if (r.type === 'law') return { ...base, lawKind: d.kind || '', effectiveAt: d.effectiveAt || '', status: d.lawStatus || '', articles: '' };
  if (r.type === 'law_change') return { ...base, articles: d.articles || '', effectiveAt: d.effectiveAt || '', status: d.lawStatus || '', excerpt: String(d.after || d.summary || '').slice(0, 300) };
  if (r.type === 'incident') {
    const confirmed = d.causeStatus && /확정|공식/.test(d.causeStatus);
    return { ...base, occurredAt: d.occurredAt || d.occurredMonth || '', industries: d.industries || [], accidentType: d.accidentType || '', equipment: d.equipmentText || (Array.isArray(d.equipment) ? d.equipment.join(', ') : ''),
      overview: String(d.overview || '').slice(0, 400), cause: confirmed ? String(d.directCause || '').slice(0, 300) : '', causeStatus: d.causeStatus || '', prevention: String(d.prevention || '').slice(0, 300), source: d.sourceOrg || '' };
  }
  if (r.type === 'info') return { ...base, effectiveAt: d.effectiveAt || '', postedAt: d.postedAt || '', legalNature: d.legalNature || '', excerpt: String(d.summary || d.content || '').slice(0, 300), source: d.sourceOrg || '' };
  return { ...base, excerpt: String(d.content || d.purpose || d.message || '').slice(0, 200) };
}
export const EVIDENCE_NOTICE = [
  '사진만으로 법령 위반을 확정하지 않습니다. 연결된 자료는 등록된 자료에서 검색어로 찾은 참고 후보입니다.',
  '조문번호는 등록된 변경사항에 기록된 경우에만 표시합니다. 근거자료가 없으면 조문·사고사례를 만들지 않습니다.',
  '설비 규격·적용 조건은 현장에서 확인해야 합니다(실제 적용 여부 확인사항).',
];

// ───────── 7-K 위험성평가 초안 ─────────
export const RA_DRAFT_KINDS = ['정기 위험성평가', '수시 위험성평가', '비정형작업', '유지보수작업', '외주공사', '사고 발생 후 재검토', '개선조치 후 재검토 준비'];
// 기존 위험성평가 작업 유형(raKinds)에 없는 값은 가까운 값으로 저장하고 원래 이름은 제목에 남긴다.
export const RA_KIND_MAP = { '개선조치 후 재검토 준비': '수시 위험성평가' };
export const RA_SECTION_OF = (kind) => (kind === '정기 위험성평가' ? '정기위험성평가' : '수시위험성평가');
export const RA_DRAFT_NOTICE = '사진 기반 초안입니다. 작업 빈도·노출 조건이 확인되지 않아 빈도·강도(위험성)는 비워 두었습니다. 근로자 참여·서명·개선 완료는 담당자가 실제로 한 것만 기록합니다.';
// 위험요인 하나 → 평가표 행(점수는 비움, 확인할 것은 질문으로)
export function raRowOf(h, { photoNo, ins = {}, evidence = [] } = {}) {
  const laws = evidence.filter((e) => e.basis === '법령').map((e) => e.title + (e.articles ? ` ${e.articles}` : '')).slice(0, 3);
  const accs = evidence.filter((e) => e.type === 'incident').map((e) => `${e.code} ${e.title}`).slice(0, 2);
  const checks = [...(h.fieldChecks || []), '현재 안전조치(사진에 보이지 않는 조치 포함)', '실제 작업 빈도·노출 시간'];
  return {
    process: ins.process || ins.area || '', work: ins.work || '', place: [ins.area, h.location].filter(Boolean).join(' / '), equip: ins.equipment || '',
    hazard: h.name, cause: h.scenario || h.fact || '', accType: h.accidentType || '',
    current: '', // 사진에서 보이는 안전조치와 담당자가 확인할 조치를 구분하기 위해 비워 두고 확인사항에 적는다
    freq: null, sev: null, risk: null, grade3: '', check: '',
    basis: `사진 ${photoNo}번 위험부위 ${h.no}${h.fact ? ` — 사진상 사실: ${h.fact}` : ''} (AI 초안, 점수 미산정)`.slice(0, 300),
    measures: h.improvement || '', owner: '', dueAt: '',
    verify: `확인 필요: ${[...new Set(checks)].join(' · ')}${laws.length ? ` / 관련 법령 후보: ${laws.join('; ')}` : ''}${accs.length ? ` / 관련 사고사례: ${accs.join('; ')}` : ''}`.slice(0, 500),
    workerAsk: '작업자에게: 이 위험을 겪거나 본 적이 있는지, 작업 빈도와 평소 안전조치는 무엇인지',
    aiDraft: h.source !== 'user',
  };
}

// ───────── 7-L 결과물 ─────────
export const OUTPUT_KINDS = {
  report: { no: 1, label: '현장 안전점검 결과보고서', formats: ['pdf', 'pptx', 'html'] },
  sheet: { no: 2, label: '사진대지', formats: ['pdf', 'pptx', 'html'] },
  request: { no: 3, label: '위험요인별 개선요청서', formats: ['pdf', 'html'] },
  findings: { no: 4, label: '지적사항 목록', formats: ['xlsx', 'html'] },
  ledger: { no: 5, label: '개선조치 관리대장', formats: ['xlsx', 'html'] },
  special: { no: 6, label: '특별점검 결과보고서', formats: ['pdf', 'pptx', 'html'] },
  site: { no: 7, label: '사업장별 점검결과 요약', formats: ['xlsx', 'html'], period: true },
  exec: { no: 8, label: '경영진 1페이지 요약보고', formats: ['pdf', 'html'] },
  stats: { no: 9, label: '위험유형별 통계보고서', formats: ['xlsx', 'html'], period: true },
  meeting: { no: 10, label: '현장점검 회의자료', formats: ['pptx', 'html'] },
};
export const FORMAT_LABEL = { pdf: 'PDF', pptx: 'PPTX(편집 가능)', xlsx: 'Excel', html: '인쇄용 HTML' };
// 사진대지 레이아웃: 용지(포인트 단위, PDF) · PPT 비율(인치)
export const SHEET_PAPERS = {
  a4p: { label: 'A4 세로', pt: [595.28, 841.89] }, a4l: { label: 'A4 가로', pt: [841.89, 595.28] }, a3: { label: 'A3 가로', pt: [1190.55, 841.89] },
  ppt43: { label: 'PPT 4:3', in: [10, 7.5] }, ppt169: { label: 'PPT 16:9', in: [10, 5.625] },
};
export const SHEET_PER = [1, 2, 4, 6];
// 한 쪽 안 칸 배치(열·행). 세로 용지는 행을 늘리고 가로 용지는 열을 늘린다.
export function gridOf(per, landscape) {
  if (per === 1) return [1, 1];
  if (per === 2) return landscape ? [2, 1] : [1, 2];
  if (per === 4) return [2, 2];
  return landscape ? [3, 2] : [2, 3];
}
export const OUTPUT_NOTICE = 'AI 초안 포함 — 담당자 검토 전 내용은 확정 결과가 아닙니다. 위험 수준은 점검 우선순위이며 위험성평가 점수가 아닙니다.';
export const reviewMark = (ph) => (ph.state === '사용자 검토 완료' ? '담당자 검토 완료' : ph.analysis?.source === 'ai' ? (ph.analysis.mock ? 'AI 초안(모의시험)' : 'AI 초안(검토 전)') : '사용자 작성(검토 전)');

// 기간 통계(사업장별·위험유형별). photos: [{ inspectionId, hazards, state }], inspections: [{ id, site, siteName, date, type }]
export function periodStats(inspections, photos) {
  const insById = new Map(inspections.map((i) => [i.id, i]));
  const bySite = new Map(); const byCat = new Map();
  for (const i of inspections) { const k = i.siteName || '사업장 미지정'; const s = bySite.get(k) || { site: k, inspections: 0, photos: 0, hazards: 0, urgent: 0, high: 0, reviewed: 0 }; s.inspections += 1; bySite.set(k, s); }
  for (const p of photos) {
    const i = insById.get(p.inspectionId); if (!i) continue; const s = bySite.get(i.siteName || '사업장 미지정');
    s.photos += 1; if (p.state === '사용자 검토 완료') s.reviewed += 1;
    for (const h of p.hazards || []) {
      s.hazards += 1; if (h.priority === 'urgent') s.urgent += 1; if (h.priority === 'high') s.high += 1;
      const c = byCat.get(h.category) || { category: h.category, total: 0, ...Object.fromEntries(PRIORITY_KEYS.map((x) => [x, 0])), sites: new Set() };
      c.total += 1; c[h.priority] = (c[h.priority] || 0) + 1; c.sites.add(i.siteName || '사업장 미지정'); byCat.set(h.category, c);
    }
  }
  const cats = [...byCat.values()].map((c) => ({ ...c, sites: [...c.sites] })).sort((a, b) => b.total - a.total || HAZARD_ITEMS.indexOf(a.category) - HAZARD_ITEMS.indexOf(b.category));
  return { sites: [...bySite.values()].sort((a, b) => b.hazards - a.hazards), categories: cats };
}

// ───────── 7-M 개선조치 ─────────
export const ACTION_STATES = ['신규', '현장 확인 필요', '검토 중', '개선 요청', '조치 예정', '조치 진행', '완료 확인 요청', '보완 필요', '완료', '해당 없음', '기한 초과'];
export const ACTION_CLOSED = ['완료', '해당 없음'];
// '기한 초과'는 저장하지 않고 날짜로 계산(저장된 상태는 그대로 둔다)
export const ACTION_STORED = ACTION_STATES.filter((s) => s !== '기한 초과');
// 개선조치 상태 → 기존 업무 진행상태(taskStatus)
export const ACTION_TO_TASK = { 신규: '미착수', '현장 확인 필요': '검토 예정', '검토 중': '검토 중', '개선 요청': '미착수', '조치 예정': '미착수', '조치 진행': '진행 중', '완료 확인 요청': '검토 요청', '보완 필요': '보완 필요', 완료: '완료', '해당 없음': '해당 없음' };
// 사업장 담당자가 바꿀 수 있는 상태(완료·보완 필요·해당 없음 판정은 본사 담당자)
export const ACTION_SITE_STATES = ['조치 예정', '조치 진행', '완료 확인 요청'];
export const ACTION_STAFF_ONLY = ['완료', '보완 필요', '해당 없음'];
export const STALE_DAYS = 14;
export function actionView(d, today, updatedAt = '') {
  const stored = ACTION_STORED.includes(d.actionState) ? d.actionState : '신규';
  const overdue = !!d.dueAt && d.dueAt < today && !ACTION_CLOSED.includes(stored);
  const ageDays = updatedAt ? Math.floor((Date.parse(today) - Date.parse(String(updatedAt).slice(0, 10))) / 86400000) : 0;
  return { stored, state: overdue ? '기한 초과' : stored, overdue, stale: !ACTION_CLOSED.includes(stored) && ageDays >= STALE_DAYS, ageDays };
}
export const PRIORITY_TO_TASK = { urgent: '긴급', high: '중요', check: '일반', unknown: '일반', good: '참고' };
export const priorityLabel = (k) => PRIORITY[k]?.label || '판단 불가';
