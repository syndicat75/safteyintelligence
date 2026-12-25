// 정보 수집처 상태 판정(서버·화면 공통). 저장된 수집 상태(collect_status)와 수집처 설정만으로 판정하며 외부 호출을 하지 않는다.
// 상태 11종: 정상 수집 · 정상 실행·신규자료 없음 · 수집 대기 · 수집 진행 중 · API 인증 오류 · 호출 한도 초과
//            사이트 구조 변경 · 네트워크 오류 · 수집 실패 · 사용 중지 · 필수 설정 누락 (+ 수동 관리: 자동 수집 대상 아님)
export const SOURCE_HEALTH = {
  ok: { label: '정상 수집', cls: 'green' },
  duplicate: {label:'전체 중복자료',cls:'green'},
  empty: { label: '정상 실행·신규자료 없음', cls: 'green' },
  waiting: { label: '수집 대기', cls: 'blue' },
  running: { label: '수집 진행 중', cls: 'blue' },
  auth: { label: 'API 인증 오류', cls: 'red' },
  quota: { label: '호출 한도 초과', cls: 'orange' },
  structure: { label: '사이트 구조 변경', cls: 'red' },
  network: { label: '네트워크 오류', cls: 'orange' },
  fail: { label: '수집 실패', cls: 'red' },
  off: { label: '사용 중지', cls: 'gray' },
  setup: { label: '필수 설정 누락', cls: 'orange' },
  manual: { label: '수동 관리', cls: 'gray' },
};

const AUTH = /HTTP 40[13]\b|401|403|인증|SERVICE_KEY|서비스키|SERVICE KEY|Authentication failed|API key|키가 (유효|올바르)|unauthorized|forbidden|NID AUTH/i;
const QUOTA = /HTTP 429|429|한도|LIMITED_NUMBER|EXCEEDS|quota|Too Many/i;
const STRUCT = /구조 변경|형식이 아닙니다|파싱|parse|항목을 찾을 수 없|selector/i;
const NET = /시간 초과|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|socket|HTTP 5\d\d|network|네트워크/i;
const SETUP_MSG = /설정되지 않았|미설정|주소가 설정|환경변수|인증값이 없/;

export const SOURCE_FIX = {
  ok: '조치 필요 없음.',
  duplicate: '기존 자료와 동일하여 신규 저장하지 않았습니다.',
  empty: '정상입니다. 정보원에 새 게시물이 없었습니다.',
  waiting: '다음 정기 실행(매일 06:10 KST 목표)에서 수집합니다. 바로 확인하려면 [지금 수집]을 누르세요.',
  running: '이전 실행에서 남은 작업을 다음 실행에서 이어서 처리합니다. 기다리거나 [지금 수집]을 누르세요.',
  auth: '인증키가 만료·미승인·오입력일 수 있습니다. 발급 기관에서 활용 승인 상태를 확인하고, 배포 담당자가 Vercel 환경변수 값을 갱신한 뒤 [연결 테스트]로 확인하세요.',
  quota: '기관 API 일일 호출 한도를 넘었습니다. 다음 날 자동으로 다시 시도합니다. 반복되면 수집 주기를 늘리세요(유료 증설은 관리자 승인 사항).',
  structure: '사이트 화면 구조가 바뀌어 목록을 읽지 못했습니다. 수집처 주소를 확인하고 개발 담당자에게 수집 규칙 점검을 요청하세요. 그동안은 원문을 직접 확인하세요.',
  network: '일시적인 연결 문제일 수 있습니다. 다음 실행에서 다시 시도합니다. 계속되면 사이트 접속 여부를 확인하세요.',
  fail: '실패 사유를 확인하고 [연결 테스트]로 재현하세요. 원인을 모르면 수집 기록을 개발 담당자에게 전달하세요.',
  off: '수집처가 사용 안 함 상태이거나 자동 수집이 꺼져 있습니다. 필요하면 수집처 관리 또는 환경설정에서 켜세요.',
  setup: '수집 주소 또는 API 인증값이 없습니다. 정보 수집처 관리에서 주소를 입력하거나, API 인증값(환경변수)을 등록하세요.',
  manual: '자동 수집 대상이 아닙니다(수동 확인 정보원).',
};

// src: 수집처 레코드, s: collectStatusAll() 한 행(auto, needsSetup, lastOk, lastMessage, cursor, structureAlert, lastNew ...)
// opts: { collectorEnabled, running }
export function sourceHealth(src, s, opts = {}) {
  const d = src?.data || {};
  const pick = (code, cause = '') => ({ code, ...SOURCE_HEALTH[code], cause, fix: SOURCE_FIX[code] });
  if (!d.active) return pick('off', '수집처가 사용 안 함 상태입니다.');
  if (!s?.auto) return pick('manual');
  if (opts.collectorEnabled === false) return pick('off', '환경설정에서 정기 자동 수집이 꺼져 있습니다.');
  const msg = String(s.lastMessage || '');
  if (s.needsSetup || (s.lastOk === false && SETUP_MSG.test(msg))) return pick('setup', msg || '필수 설정이 없습니다.');
  if (opts.running) return pick('running', '지금 수집 작업이 실행 중입니다.');
  if (s.lastOk === false) {
    if (s.structureAlert || STRUCT.test(msg)) return pick('structure', s.structureAlert || msg);
    if (QUOTA.test(msg)) return pick('quota', msg);
    if (AUTH.test(msg)) return pick('auth', msg);
    if (NET.test(msg)) return pick('network', msg);
    return pick('fail', msg || '실패 사유가 기록되지 않았습니다.');
  }
  if (s.cursor) return pick('running', '이전 실행에서 남은 작업이 있습니다.');
  if (s.lastOk === true) {
    if (s.structureAlert) return pick('structure', s.structureAlert);
    if(!s.lastNew&&!s.lastChanged&&s.lastSkipped>0)return pick('duplicate',msg);
    return (s.lastNew || 0) > 0 || (s.lastChanged || 0) > 0 ? pick('ok', msg) : pick('empty', msg);
  }
  return pick('waiting', '아직 한 번도 실행되지 않았습니다.');
}

// 화면 상단 요약: 상태별 건수
export function healthSummary(rows) {
  const out = {};
  for (const h of rows) out[h.code] = (out[h.code] || 0) + 1;
  if(out.duplicate)out.empty=(out.empty||0)+out.duplicate;
  return out;
}
