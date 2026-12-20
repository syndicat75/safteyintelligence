// Firebase 비밀번호 인증용 내부 식별자. 이메일 발송·복구에는 사용하지 않는다.
const suffix = '@id.safety-intelligence.invalid';
const valid = /^[a-z0-9][a-z0-9_-]{2,29}$/;
export function memberEmail(input) {
  const id = String(input ?? '').trim().toLowerCase();
  if (!valid.test(id)) throw new Error('아이디는 영문 또는 숫자로 시작하고 영문, 숫자, _, - 조합으로 3~30자를 입력하세요.');
  return id + suffix;
}

// 사내 사용자 문서가 없는 비밀번호 계정만 대상. 업무 API의 req.user로 사용하지 않는다.
export function memberId(account) {
  if (!account?.unregistered || account.provider !== 'password') return null;
  const email = String(account.email || '').toLowerCase();
  const id = email.slice(0, -suffix.length);
  return email.endsWith(suffix) && valid.test(id) ? id : null;
}
