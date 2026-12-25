import {outcome,badge} from './schedule.js';
// 3.5-L 시스템 상태 진단 · 3.5-M 관리자 초기 설정 도우미 (서버·화면·시험 공통)
// 원칙: 저장된 값과 '설정 여부(true/false)'만 사용한다. 외부 API를 호출하지 않으며(유료 호출 없음),
// 환경변수는 값이 아니라 설정 여부만 받는다. '설정됨'과 '실제 연결 확인'을 구분한다.
export const DIAG_STATES = {
  progress: {label:'진행·예정',cls:'blue'},
  limit: {label:'제한',cls:'orange'},
  ok: { label: '정상', cls: 'green' },
  warn: { label: '주의', cls: 'orange' },
  error: { label: '오류', cls: 'red' },
  setup: { label: '설정 필요', cls: 'orange' },
  off: { label: '사용 안 함', cls: 'gray' },
  unknown: { label: '확인 불가', cls: 'gray' },
  norun: { label: '최근 실행 기록 없음', cls: 'gray' },
};
const H = 3600e3;
// 화면 표시용 한국 표준시(KST) 'YYYY-MM-DD HH:mm'
export const kst = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? `${new Date(t + 9 * H).toISOString().slice(0, 16).replace('T', ' ')} KST` : String(iso || ''); };
const ago = (iso, nowMs) => (iso ? (nowMs - Date.parse(iso)) / H : null);

// f: 서버가 모은 사실값(진단 전용 — 비밀값 없음)
export function diagnose(f, nowIso = new Date().toISOString()) {
  const nowMs = Date.parse(nowIso);
  const out = [];
  const add = (key, group, label, state, detail, fix = '', link = '') => out.push({ key, group, label, state, detail, fix, link });
  // 1) 데이터 저장소
  add('firebase', '기반', 'Firebase(Firestore·Auth·Storage)', f.firebase?.configured ? 'ok' : 'setup',
    f.firebase?.configured ? `연결 설정됨${f.firebase.emulator ? '(로컬 에뮬레이터)' : ''} · 이 화면 조회 자체가 Firestore 읽기 성공을 뜻함` : 'Firebase 서버 인증값이 없음',
    'Vercel 환경변수 FIREBASE_* 설정(관리자)', '');
  add('cron-secret', '기반', '정기 작업 인증(CRON_SECRET)', f.env?.CRON_SECRET ? 'unknown' : 'setup', f.env?.CRON_SECRET ? '설정됨(값은 표시하지 않음)' : '미설정 — 정기 작업 호출이 거부됨', 'Vercel 환경변수 CRON_SECRET 등록');
  // 2) 정기 작업
  const cronH = ago(f.collect?.lastCronAt, nowMs);
  add('cron', '정기 작업', '매일 정기 수집(06:10 KST, 지연 가능)', cronH == null ? 'norun' : cronH > 36 ? 'warn' : 'ok',
    cronH == null ? '정기 작업 실행 기록이 없습니다(배포 직후이거나 호출 실패).' : `마지막 정기 실행 ${kst(f.collect.lastCronAt)}${cronH > 36 ? ' — 36시간 넘게 실행 기록 없음' : ''}`,
    cronH == null || cronH > 36 ? 'Vercel 대시보드 → 프로젝트 → Settings → Cron Jobs 에서 실행 기록 확인' : '', '/sources');
  const job = f.analysisCron;
  const stale = job?.running && Date.parse(job.deadline) < nowMs;
  const missed = ago(job?.at, nowMs) > 24;
  add('analysis-cron', '정기 작업', '정기 분석(07:30·11:30·16:30 KST 목표)',
    !job ? 'norun' : stale ? 'warn' : missed && badge(outcome(job,nowMs))[0]==='ok' ? 'warn' : badge(outcome(job,nowMs))[0],
    !job ? '정기 분석 기록이 없습니다.' : kst(job.at) + ' · ' + (stale ? '종료 기록 없음' : job.running ? '실행 중' : job.reason || '완료'),
    '관리센터에서 시간대별 처리량과 중단 사유를 확인하세요.', '/ai-center');
  const severity={unknown:0,norun:0,ok:1,progress:2,off:3,setup:4,limit:5,warn:6,error:7};
  const summary=out.find(i=>i.key==='analysis-cron');
  if(f.schedule?.some(x=>x.slot!=='daily'&&x.startedAt)){
    summary.state='unknown';
    summary.detail='시간대별 실행 결과를 확인하세요.';
  }
  for(const x of f.schedule||[]){
    const target=out.find(i=>i.key===(x.slot==='daily'?'cron':'analysis-cron'));
    if(x.slot==='daily'||(x.startedAt||x.code==='MISSED_SCHEDULE')&&severity[x.state]>=severity[target.state]){
      target.state=x.state;
      target.detail=x.name+' '+x.time+' · '+x.label+' '+(x.stoppedBy||'');
      target.fix='시간대별 결과와 예약 실행 로그를 확인하세요.';
    }
  }
  // 3) 수집
  if (f.collectorEnabled === false) add('collect', '자동 수집', '자동 수집', 'off', '관리자가 자동 수집을 꺼 두었습니다.', '환경설정에서 다시 켤 수 있습니다.', '/sources');
  else {
    const h = f.sources || {};
    const bad = (h.auth || 0) + (h.structure || 0) + (h.fail || 0) + (h.network || 0);
    const st = !h.total ? 'setup' : bad ? (bad >= Math.max(2, h.total / 2) ? 'error' : 'warn') : (h.setup || h.quota) ? 'warn' : (h.ok || h.empty) ? 'ok' : 'norun';
    add('collect', '자동 수집', `수집처 ${h.total || 0}곳(사용 중)`, st,
      h.total ? `정상 ${(h.ok || 0) + (h.empty || 0)} · 인증 오류 ${h.auth || 0} · 구조 변경 ${h.structure || 0} · 네트워크 ${h.network || 0} · 실패 ${h.fail || 0} · 설정 누락 ${h.setup || 0} · 한도 ${h.quota || 0} · 대기 ${h.waiting || 0}` : '사용 중인 자동 수집처가 없습니다.',
      bad || h.setup ? '정보 수집처 관리 → 연결 상태 표에서 원인·해결 방법 확인' : '', '/sources');
  }
  // 4) 외부 API(설정 여부 vs 실제 호출 성공 구분)
  const api = (key, label, set, okAt, failMsg, fix) => {
    if (!set) return add(key, '외부 연동', label, 'setup', '환경변수 미설정', fix);
    if (failMsg) return add(key, '외부 연동', label, 'error', `설정됨 · 최근 호출 실패: ${String(failMsg).slice(0, 120)}`, '수집처 상세의 실패 사유·해결 방법 확인');
    if (!okAt) return add(key, '외부 연동', label, 'unknown', '설정됨 · 아직 성공한 호출 기록이 없어 실제 연결은 확인되지 않음', '해당 수집처의 [연결 시험] 실행');
    return add(key, '외부 연동', label, 'ok', `설정됨 · 최근 호출 성공 ${kst(okAt)}`);
  };
  api('law', '국가법령정보센터 Open API', f.env?.LAW_API_OC, f.apis?.law?.okAt, f.apis?.law?.fail, 'Vercel 환경변수 LAW_API_OC(국가법령정보센터 OC) 등록');
  api('datagokr', '공공데이터포털 Open API', f.env?.DATA_GO_KR_SERVICE_KEY, f.apis?.datagokr?.okAt, f.apis?.datagokr?.fail, 'Vercel 환경변수 DATA_GO_KR_SERVICE_KEY 등록, 공공데이터포털에서 API별 활용신청');
  api('naver', '네이버 뉴스 검색', f.env?.NAVER_CLIENT_ID && f.env?.NAVER_CLIENT_SECRET, f.apis?.naver?.okAt, f.apis?.naver?.fail, '(선택) NAVER_CLIENT_ID·NAVER_CLIENT_SECRET 등록');
  // 5) AI
  const ai = f.ai || {};
  if(ai.unavailable) add('ai','AI 분석','AI 사용량','unknown','조회 실패','잠시 후 새로 고침','/ai-center');
  else if (!ai.configured) add('ai', 'AI 분석', 'Gemini(무료 등급)', 'setup', 'GEMINI_API_KEY 미설정 — AI 분석 결과가 만들어지지 않음(가짜 결과 없음)', 'Vercel 환경변수 GEMINI_API_KEY 등록(무료 등급 키)', '/ai-center');
  else if (ai.blockedUntil && ai.blockedUntil > nowIso) add('ai', 'AI 분석', 'Gemini(무료 등급)', 'warn', `무료 한도 초과로 ${kst(ai.blockedUntil)}까지 쉬는 중(유료 전환 없음)`, '시간이 지나면 자동 재개', '/ai-center');
  else if (ai.paused) add('ai', 'AI 분석', 'Gemini(무료 등급)', 'off', '관리자가 자동 분석을 일시 중지함', 'AI 분석 관리센터에서 재개', '/ai-center');
  else if (!ai.lastAt) add('ai', 'AI 분석', 'Gemini(무료 등급)', 'unknown', '키 설정됨 · 성공한 호출 기록 없음(실제 연결 미확인)', '관리센터 선택 분석 1건으로 확인', '/ai-center');
  else add('ai', 'AI 분석', 'Gemini(무료 등급)', (ai.todayFail || 0) > 0 ? 'warn' : 'ok', `최근 호출 ${kst(ai.lastAt)} · 모델 ${ai.lastModel || '-'} · 오늘 ${ai.todayCalls || 0}회(실패 ${ai.todayFail || 0})`, '', '/ai-center');
  const q = f.aiQueue || {};
  add('aiq', 'AI 분석', 'AI 분석 대기열', !ai.configured ? 'setup' : q.lastRunAt ? (q.fail > 0 ? 'warn' : badge(outcome({...q,reason:q.lastStop},nowMs))[0]) : 'norun',
    `분석 대기 ${q.wait || 0}${q.hold ? ` · 보류 ${q.hold}` : ''} · 실패 ${q.fail || 0}${q.lastRunAt ? ` · 마지막 실행 ${kst(q.lastRunAt)}${q.lastStop ? ` (${q.lastStop})` : ''}` : ' · 실행 기록 없음'}`, q.fail ? '관리센터에서 실패 사유 확인 후 선택 분석' : '', '/ai-center');
  // 6) 보안·백업·외부 시스템
  add('rules', '보안·백업', '보안 규칙 배포', f.ops?.rulesAt ? (f.ops.rulesOk ? 'ok' : 'error') : 'unknown', f.ops?.rulesAt ? `마지막 배포 ${kst(f.ops.rulesAt)} · ${f.ops.rulesOk ? '성공' : '실패'}` : '이 앱에서 배포한 기록 없음 — 현재 운영 규칙과 저장소 규칙의 일치 여부는 확인 불가', '관리자: 환경설정 → 데이터 관리 → 보안 규칙 다시 배포(운영 적용은 별도 승인)');
  add('backup', '보안·백업', '데이터 백업', f.ops?.backupAt ? (ago(f.ops.backupAt, nowMs) > 24 * 31 ? 'warn' : 'ok') : 'norun', f.ops?.backupAt ? `마지막 백업 다운로드 ${kst(f.ops.backupAt)}` : '백업 다운로드 기록 없음', '환경설정 → 데이터 관리 → 백업 다운로드(월 1회 이상 권장)', '/settings?tab=data');
  add('guardians', '외부 연동', '세이프티 가디언스 연동', f.guardians ? 'unknown' : 'off', f.guardians ? '연동 켜짐(전송은 승인 후)' : '기본 꺼짐(승인 전 전송 없음)', '');
  add('cost', '비용', '비용 단가·예산', f.cost?.rated ? (f.cost.budget ? 'ok' : 'warn') : 'setup', f.cost?.rated ? (f.cost.budget ? '단가·월 예산 입력됨(앱 추정치, 실제 청구 아님)' : '단가 입력됨 · 월 예산 미입력') : '단가 미입력 — 비용을 추정하지 않음', '환경설정 → 사용량·비용에서 공식 요금표 확인 후 입력', '/settings?tab=usage');
  const counts = Object.fromEntries(Object.keys(DIAG_STATES).map((k) => [k, out.filter((x) => x.state === k).length]));
  return { items: out, counts, schedule:f.schedule };
}

// 관리자 초기 설정 도우미: 필수·권장·선택·외부 승인 필요. 진행률은 '필수'만으로 계산한다.
export const SETUP_LEVELS = { required: '필수', recommended: '권장', optional: '선택', external: '외부 승인·작업 필요' };
export function setupGuide(f) {
  const I = (key, level, title, done, why, where, how, verify, ifNot, cost = '무료') => ({ key, level, title, done: !!done, why, where, how, verify, ifNot, cost });
  const items = [
    I('firebase', 'required', 'Firebase 서버 연결', f.firebase?.configured, '모든 자료 저장·로그인에 필요', 'Vercel → 프로젝트 → Settings → Environment Variables', 'FIREBASE_PROJECT_ID·FIREBASE_CLIENT_EMAIL·FIREBASE_PRIVATE_KEY(서비스 계정)', '이 화면이 열리면 완료', '앱 전체 사용 불가', 'Firebase 무료 한도 내'),
    I('cron', 'required', '정기 작업 인증 CRON_SECRET', f.env?.CRON_SECRET, '매일 자동 수집·AI 분석 실행', 'Vercel → Environment Variables', '임의의 긴 문자열을 CRON_SECRET 으로 등록 후 재배포', '시스템 상태 진단의 \'정기 작업\'이 정상', '자동 수집·자동 분석이 돌지 않음'),
    I('org', 'required', '기관(회사)명 입력', f.orgName, '보고서·공문 초안 표시', '17. 환경설정 → 기본 설정', '기관명 입력 후 저장', '사이드바 하단에 기관명 표시', '보고서에 기관명이 비어 있음'),
    I('site', 'required', '사업장 1곳 이상 등록', (f.sites || 0) > 0, '업종·사업장 영향 분석과 업무 배정의 기준', '03. 기준정보 → 사업장', '사업장명·업종(레미콘·석산·아스콘) 입력', '사업장 목록에 표시', '사업장별 영향·배정 불가'),
    I('source', 'required', '자동 수집처 1곳 이상 사용', (f.sources?.total || 0) > 0, '정보 자동 수집', '16. 정보 수집처 관리', '기본 수집처 중 사용할 곳 \'사용\' 체크', '연결 상태 표에서 정상 수집', '새 정보가 들어오지 않음'),
    I('gemini', 'recommended', 'Gemini API 키(무료 등급)', f.ai?.configured, 'AI 요약·당사 영향·업무 추천 초안', 'Google AI Studio에서 키 발급 → Vercel 환경변수 GEMINI_API_KEY', '무료 등급 키만 등록(결제 수단 연결 안 함)', 'AI 분석 관리센터 \'API 상태\'가 최근 호출 성공', 'AI 분석 결과 없음(가짜 결과는 만들지 않음)', '무료 등급(한도 초과 시 대기, 유료 전환 없음)'),
    I('law', 'recommended', '국가법령정보센터 OC', f.env?.LAW_API_OC, '법령 개정 자동 수집·비교', 'open.law.go.kr 회원가입·OPEN API 신청 → Vercel 환경변수 LAW_API_OC', 'OC(가입 아이디) 등록', '국가법령정보센터 수집처 정상', '법령 변경 자동 수집 불가'),
    I('users', 'recommended', '담당자 계정 추가', (f.users || 0) > 1, '업무 배정·검토 분담', '17. 환경설정 → 사용자', '이메일·이름·권한 입력', '사용자 목록', '관리자 1명만 사용'),
    I('masters', 'recommended', '공정·설비 기준정보 입력', (f.masters || 0) > 0, '당사 영향 분석 정확도', '03. 기준정보 → 업종 및 공정·설비', '주요 공정·설비 등록', '목록에 표시', '영향 분석이 업종 단위로만 판단'),
    I('cost', 'recommended', '비용 단가·월 예산', f.cost?.rated && f.cost?.budget, '사용량 기반 비용 추정·예산 경고', '17. 환경설정 → 사용량·비용', '공식 요금표 확인 후 단가·월 예산 입력(확인 못 하면 비워 둠)', '비용 화면에 추정 금액 표시', '비용을 추정하지 않음(0원으로 표시하지 않음)'),
    I('backup', 'recommended', '첫 백업 다운로드', f.ops?.backupAt, '운영 데이터 복구 대비', '17. 환경설정 → 데이터 관리', '[백업 다운로드]', '시스템 상태 진단의 \'데이터 백업\'에 날짜 표시', '사고 시 복구 자료 없음'),
    I('datagokr', 'optional', '공공데이터포털 인증키', f.env?.DATA_GO_KR_SERVICE_KEY, '재해사례·KOSHA 자료 추가 수집', 'data.go.kr 활용신청 → Vercel 환경변수 DATA_GO_KR_SERVICE_KEY', 'API별 활용신청 승인 필요', '해당 수집처 정상', '해당 자료만 수집 안 됨'),
    I('naver', 'optional', '네이버 뉴스 검색 키', f.env?.NAVER_CLIENT_ID && f.env?.NAVER_CLIENT_SECRET, '사고 보도 수집', '네이버 개발자센터·API HUB → NAVER_CLIENT_ID·SECRET', '애플리케이션 등록', '네이버 수집처 정상', '뉴스 수집 안 됨'),
    I('rules', 'external', '보안 규칙 운영 배포', f.ops?.rulesAt && f.ops?.rulesOk, '브라우저 직접 접근 차단', '17. 환경설정 → 데이터 관리 → 보안 규칙 다시 배포', '관리자 승인 후 실행', '시스템 상태 진단 \'보안 규칙 배포\' 성공', '규칙 변경분이 운영에 미반영'),
    I('guardians', 'external', '세이프티 가디언스 연동', f.guardians, '다른 시스템과 자료 교환', '14. 세이프티 가디언스 연동 → 연동 설정', '상대측 준비·관리자 승인 후 켜기', '연결 시험 성공', '연동 없음(기본값, 문제 아님)'),
  ];
  const req = items.filter((x) => x.level === 'required');
  return { items, required: req.length, requiredDone: req.filter((x) => x.done).length, percent: req.length ? Math.round((req.filter((x) => x.done).length / req.length) * 100) : 100 };
}
