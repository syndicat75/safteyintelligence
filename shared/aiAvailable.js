// 5.5-C 시나리오 9: AI 사용 한도에 걸렸을 때 '다음 사용 가능 시점'을 계산한다(한국시간 기준 한도 초기화 시각).
// 사유 문구로 범위를 판단한다.
//  - 무료 사용량 초과 대기 → 기록된 대기 종료 시각(blockedUntil)
//  - 월간·이번 달 한도 → 다음 달 1일 00:00(한국시간)
//  - 하루·오늘·일일 한도 → 다음 날 00:00(한국시간)
// 관리자 설정(한도 0·자동 분석 중지 등)처럼 시간이 지나도 풀리지 않는 사유는 null(관리자 확인 필요).
export function availableAt(reason, { nowMs = Date.now(), blockedUntil = null } = {}) {
  const t = String(reason || '');
  if (!t || /한도가 0|관리자 설정|미연동/.test(t)) return null;
  const k = new Date(nowMs + 9 * 3600e3);
  const at = (y, m, d) => new Date(Date.UTC(y, m, d) - 9 * 3600e3).toISOString();
  if (/무료/.test(t)) return blockedUntil && blockedUntil > new Date(nowMs).toISOString() ? blockedUntil : null;
  if (/월간|이번 달/.test(t)) return at(k.getUTCFullYear(), k.getUTCMonth() + 1, 1);
  if (/하루|오늘|일일/.test(t)) return at(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() + 1);
  return null;
}

// 화면 표시용: '12월 24일 00:00' (한국시간)
export function availableLabel(iso) {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 9 * 3600e3);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
