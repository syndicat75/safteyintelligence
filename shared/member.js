// Firebase 비밀번호 인증용 내부 식별자. 이메일 발송·복구에는 사용하지 않는다.
const suffix = '@id.safety-intelligence.invalid';
const valid = /^[a-z0-9][a-z0-9_-]{2,29}$/;
export const ID_RULE = '영문 또는 숫자로 시작하고 영문, 숫자, _, - 조합으로 3~30자(대소문자 구분 없음)';
export const PW_RULE = '영문과 숫자를 모두 포함해 8자 이상';
export function memberEmail(input) {
  const id = String(input ?? '').trim().toLowerCase();
  if (!valid.test(id)) throw new Error('아이디는 영문 또는 숫자로 시작하고 영문, 숫자, _, - 조합으로 3~30자를 입력하세요.');
  return id + suffix;
}
export const isMemberEmail = (email) => String(email || '').toLowerCase().endsWith(suffix);
export function idProblem(input) {
  try { memberEmail(input); return ''; } catch (e) { return e.message; }
}
export function passwordProblem(pw, id = '') {
  const p = String(pw ?? '');
  if (p.length < 8) return '비밀번호는 8자 이상이어야 합니다.';
  if (p.length > 64) return '비밀번호는 64자 이하로 입력하세요.';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return '비밀번호는 영문과 숫자를 모두 포함해야 합니다.';
  if (id && p.toLowerCase().includes(String(id).toLowerCase())) return '비밀번호에 아이디를 포함할 수 없습니다.';
  return '';
}

// 사내 사용자 문서가 없는 비밀번호 계정만 대상. 업무 API의 req.user로 사용하지 않는다.
export function memberId(account) {
  if (!account?.unregistered || account.provider !== 'password') return null;
  const email = String(account.email || '').toLowerCase();
  const id = email.slice(0, -suffix.length);
  return email.endsWith(suffix) && valid.test(id) ? id : null;
}

// ───── 4.0-C 권한 등급(기존 역할명을 바꾸지 않고 대응) ─────
export const TIERS = {
  guest: '비회원', member: '일반회원', viewer: '회사 열람자', site: '사업장 담당자', user: '본사 업무담당자', admin: '최고관리자',
};
export const MEMBER_LEVELS = { basic: '일반회원', plus: '일반회원(AI 허용)' };
export const MEMBER_STATES = { active: '정상', suspended: '이용정지', withdrawn: '탈퇴' };

// 4.0-D 자료 공개범위
export const VISIBILITY = {
  public: '비회원 공개', members: '일반회원 공개', internal: '회사 내부 전용', site: '지정 사업장 전용',
  admin: '관리자 전용', private: '작성자 개인 전용', review: '공개 검토 대기', suspended: '공개 중지',
};

// 4.0-G 회원 AI 사용 기본 정책: 관리자가 켜기 전에는 신규 AI 생성 호출을 막는다.
export const MEMBER_AI_DEFAULTS = { enabled: false, perDay: 3, perMonth: 30, totalDay: 20, plusOnly: true, minIntervalSec: 20 };

// 회원 AI 호출 가능 여부(호출 없이 판단). 반환: { ok, reason }
// cfg: 관리자 설정, m: 회원 문서, totalToday: 전체 일반회원 오늘 호출 수, day/month: 한국 날짜 키
export function memberAiCheck(cfg = {}, m = {}, { totalToday = 0, day, month, nowMs = Date.now() } = {}) {
  const c = { ...MEMBER_AI_DEFAULTS, ...cfg };
  if (!c.enabled) return { ok: false, reason: '일반회원 AI 기능은 관리자가 아직 켜지 않았습니다. 공개 정보 검색과 열람은 계속 사용할 수 있습니다.' };
  if (m.restrict?.ai) return { ok: false, reason: '관리자가 이 계정의 AI 기능 이용을 제한했습니다.' };
  if (c.plusOnly && m.level !== 'plus') return { ok: false, reason: 'AI 생성 기능은 관리자가 허용한 회원 등급에서만 사용할 수 있습니다.' };
  const u = m.ai || {};
  const usedDay = u.day === day ? Number(u.dayCount || 0) : 0;
  const usedMonth = u.month === month ? Number(u.monthCount || 0) : 0;
  if (usedDay >= c.perDay) return { ok: false, reason: `오늘 AI 사용 한도(${c.perDay}회)에 도달했습니다. 기존 정보 검색·열람은 계속 사용할 수 있습니다.`, usedDay, usedMonth };
  if (usedMonth >= c.perMonth) return { ok: false, reason: `이번 달 AI 사용 한도(${c.perMonth}회)에 도달했습니다.`, usedDay, usedMonth };
  if (totalToday >= c.totalDay) return { ok: false, reason: '오늘 일반회원 전체 AI 사용 한도에 도달했습니다. 자동 수집 분석을 위해 남은 사용량을 보호합니다.', usedDay, usedMonth };
  if (u.lastAt && nowMs - Date.parse(u.lastAt) < c.minIntervalSec * 1000) return { ok: false, reason: `요청이 너무 잦습니다. ${c.minIntervalSec}초 후 다시 시도하세요.`, usedDay, usedMonth };
  return { ok: true, usedDay, usedMonth, leftDay: c.perDay - usedDay, leftMonth: c.perMonth - usedMonth };
}
