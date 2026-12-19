// 2-C — 재해사례 → 당사 유사사고 "검토 후보" 규칙 (서버·화면 공용)
// - 사고 원문(사고명·개요·공정·설비·재해유형 등)에 나온 표현만으로 후보를 고른다.
// - 결과는 "확인해 볼 항목"일 뿐이며, 당사가 미흡하다는 판단이 아니다.
import { norm } from './match.js';

// when: 원문에 이 표현 중 하나가 있으면 적용
export const SIMILAR_RULES = [
  {
    key: 'conveyor', label: '컨베이어', when: ['컨베이어', '콘베이어', '벨트', '풀리', '롤러'],
    site: ['컨베이어 운전 중 정비·청소 작업 여부', '풀리·롤러 등 말림점 방호덮개 설치 상태', '비상정지장치(풀코드 스위치 등) 작동 상태'],
    tech: ['방호덮개·울', '비상정지장치', '역회전·이탈 방지장치'],
    admin: ['운전 정지 및 위험에너지 차단(LOTO) 절차', '잠금장치 및 표지(꼬리표)', '정비·청소 작업절차서', '협력업체 정비작업 관리'],
    edu: ['컨베이어 끼임 위험 작업 전 안전교육(TBM)', '정비작업자 LOTO 교육'],
    ra: ['비정형작업(정비·청소·막힘 해소) 수시위험성평가'],
  },
  {
    key: 'crusher', label: '크러셔·파쇄기', when: ['크러셔', '파쇄기', '쇄석기', '스크린', '선별기'],
    site: ['막힘 해소 작업 방법', '투입구 추락·협착 방지 조치'],
    tech: ['투입구 덮개·안전난간', '비상정지장치'], admin: ['정지 후 작업 원칙(LOTO)', '막힘 해소 작업절차'],
    edu: ['파쇄설비 끼임·협착 예방 교육'], ra: ['파쇄·선별 공정 정비작업 위험성평가'],
  },
  {
    key: 'mixer', label: '혼합기·믹서', when: ['혼합기', '믹서', '믹싱', '드럼 내부'],
    site: ['혼합기 내부 청소 시 전원 차단·잠금 여부', '점검구 인터록'],
    tech: ['점검구 인터록', '전원 차단 장치'], admin: ['내부 청소 작업 허가·LOTO', '2인 1조 작업'],
    edu: ['혼합기 내부 작업 안전교육'], ra: ['혼합기 청소·정비 수시위험성평가'],
  },
  {
    key: 'vehicle', label: '차량·건설기계', when: ['덤프', '로더', '굴착기', '굴삭기', '지게차', '믹서트럭', '레미콘 트럭', '후진', '차량', '건설기계'],
    site: ['구내 차량 운행 동선과 보행 통로 분리', '후진 경보·후방 카메라', '유도자 배치'],
    tech: ['후방 감지장치·카메라', '안전 통로 구획'], admin: ['구내 운행 제한속도·작업계획서', '유도자 배치 기준'],
    edu: ['차량계 건설기계 작업 전 교육'], ra: ['차량 운행·상하차 작업 위험성평가'],
  },
  {
    key: 'fall', label: '추락', when: ['추락', '사일로 상부', '개구부', '작업발판', '지붕', '사다리', '고소'],
    site: ['사일로·호퍼 상부 작업발판·안전난간 상태', '개구부 덮개', '안전대 부착설비'],
    tech: ['안전난간', '개구부 덮개', '안전대 부착설비'], admin: ['고소작업 작업계획·허가'],
    edu: ['추락 예방 교육'], ra: ['고소작업 위험성평가'],
  },
  {
    key: 'confined', label: '밀폐공간·질식', when: ['밀폐', '질식', '사일로 내부', '탱크 내부', '맨홀', '산소결핍', '유해가스'],
    site: ['밀폐공간 목록과 출입 통제 상태', '산소·유해가스 측정기 보유·교정'],
    tech: ['환기설비', '가스 측정기'], admin: ['밀폐공간 작업 프로그램·작업 허가', '감시인 배치'],
    edu: ['밀폐공간 특별교육'], ra: ['밀폐공간 작업 위험성평가'],
  },
  {
    key: 'blast', label: '발파·붕괴', when: ['발파', '붕괴', '낙석', '사면', '토사'],
    site: ['채석장 사면 안정성 점검', '발파 작업 경계·대피 기준'],
    tech: ['낙석 방지시설'], admin: ['발파 작업계획서', '사면 점검 기록'],
    edu: ['발파·채석 작업자 교육'], ra: ['채석·발파 작업 위험성평가'],
  },
  {
    key: 'heat', label: '화상·화재·폭발', when: ['화상', '화재', '폭발', '버너', '보일러', '아스팔트', '열매체', '고온'],
    site: ['버너·보일러 연료 계통 점검', '고온 설비 방열·접촉 방지 조치', '소화설비 배치'],
    tech: ['화염 감지·차단장치', '방열 덮개'], admin: ['화기작업 허가', '비상조치계획'],
    edu: ['화재·폭발 대응 교육'], ra: ['가열·연소설비 위험성평가'],
  },
  {
    key: 'electric', label: '감전', when: ['감전', '전기', '분전반', '누전'],
    site: ['분전반 잠금·접지 상태', '누전차단기 작동'], tech: ['누전차단기', '접지'], admin: ['전기작업 정전 절차'],
    edu: ['전기 안전교육'], ra: ['전기설비 점검·정비 위험성평가'],
  },
  {
    key: 'contractor', label: '도급·협력업체', when: ['하청', '협력업체', '수급인', '도급', '외주', '용역'],
    site: ['협력업체 정비·청소 작업 시 사전 협의·작업 허가'], tech: [], admin: ['도급사업 안전보건관리 절차', '협력업체 작업 전 안전보건정보 제공'],
    edu: ['협력업체 작업자 안전교육 확인'], ra: ['도급작업 위험성평가(수급인 참여)'],
  },
];

export function similarCandidates(text) {
  const t = norm(text);
  return SIMILAR_RULES.filter((r) => r.when.some((w) => t.includes(norm(w))));
}

export function incidentText(rec) {
  const d = rec?.data || {};
  return [d.title, d.overview, d.process, d.work, d.equipmentText, d.agent, d.accidentType, d.sequence, d.industryText, ...(Array.isArray(d.equipment) ? d.equipment : [d.equipment])].filter(Boolean).join(' ');
}

// 체크리스트 초안 항목(점수·결과 없음 — 결과는 모두 "미확인")
export function checklistDraftItems(rec, text) {
  const cands = similarCandidates(text || incidentText(rec));
  const items = [];
  const seen = new Set();
  for (const c of cands) for (const [name, how] of [...c.site.map((x) => [x, '현장 확인(작업 관찰·면담)']), ...c.tech.map((x) => [`${x} 설치·작동 상태`, '현장 육안 확인·작동 시험']), ...c.admin.map((x) => [`${x} 운영 여부`, '문서 확인·담당자 면담'])]) {
    if (seen.has(name)) continue; seen.add(name);
    // 기준·주기는 사내 기준·관련 법령 확인 후 담당자가 정한다(임의 기준 생성 금지) — 결과는 모두 '미확인'
    items.push({ name, criteria: '', basis: `${rec.code} 기반 검토 후보(${c.label}) — 근거 법령·기준은 담당자 확인 필요`, refs: rec.code, result: '미확인', reviewFlag: true,
      evidence: '점검 사진·점검표(후보)', fix: '미흡 시 작업 전 개선 또는 작업 중지 검토, 후속조치 업무 등록(후보)',
      memo: `대상 설비·작업: ${c.label} · 확인 방법: ${how} · 권장 주기: 담당자 결정(예: 작업 전/정기 점검 시)` });
  }
  return items;
}
