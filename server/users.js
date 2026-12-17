// 사용자 인증·권한 (Firebase Authentication + Firestore users/{uid})
// 브라우저는 Firebase Auth로 로그인한 뒤 ID 토큰을 Authorization: Bearer 헤더로 보낸다.
// 권한(role)은 Firestore users 문서와 커스텀 클레임에 함께 저장해 서버와 보안 규칙 양쪽에서 확인한다.
import { fauth, fdb, fbApp } from './firebase.js';
import { cachedUsers, publicUser, now, bumpState } from './store.js';

export const ROLES = ['admin', 'user', 'viewer'];

export function checkPasswordPolicy(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return '비밀번호는 8자 이상이어야 합니다.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return '비밀번호는 영문과 숫자를 모두 포함해야 합니다.';
  return null;
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 토큰 검증 → req.user 설정 (users 문서가 없거나 비활성 사용자는 거부)
export async function authenticate(req) {
  const h = req.headers.authorization || '';
  const m = h.match(/^Bearer (.+)$/);
  if (!m) return null;
  let decoded;
  try { decoded = await fauth().verifyIdToken(m[1]); } catch (e) {
    if (e.code === 'auth/user-disabled') return { blocked: true };
    return null;
  }
  const u = cachedUsers().find((x) => x.uid === decoded.uid);
  if (!u || u.active === false) return { blocked: true, uid: decoded.uid, email: decoded.email };
  return { ...publicUser(u), uid: u.uid };
}

export const requireAuth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: '로그인이 필요합니다.' }));
export const requireEditor = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다.' });
  if (req.user.role === 'viewer') return res.status(403).json({ error: '조회 전용 사용자는 변경할 수 없습니다.' });
  next();
};
export const requireAdmin = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: '관리자만 사용할 수 있는 기능입니다.' });
  next();
};

async function setClaims(uid, role, active) {
  await fauth().setCustomUserClaims(uid, { role, active: !!active });
}

// 최초 설정: users 컬렉션이 비어 있을 때만 관리자 계정 생성 (트랜잭션으로 중복 생성 방지)
export async function setupFirstAdmin({ email, name, password }) {
  if (!EMAIL_RE.test(email || '')) { const e = new Error('올바른 이메일 주소를 입력하세요.'); e.status = 400; throw e; }
  const pe = checkPasswordPolicy(password); if (pe) { const e = new Error(pe); e.status = 400; throw e; }
  const lock = fdb().doc('meta/setup');
  await fdb().runTransaction(async (tx) => {
    const s = await tx.get(lock);
    if (s.exists && s.data().done) { const e = new Error('이미 초기 설정이 완료되었습니다.'); e.status = 400; throw e; }
    tx.set(lock, { done: true, at: now() });
  });
  let user;
  try {
    try { user = await fauth().createUser({ email, password, displayName: name || email }); } catch (e) {
      if (e.code !== 'auth/email-already-exists') throw e;
      user = await fauth().getUserByEmail(email);
      await fauth().updateUser(user.uid, { password, displayName: name || email, disabled: false });
    }
    await fdb().doc(`users/${user.uid}`).set({ email, name: name || email, role: 'admin', active: true, createdAt: now() });
    await setClaims(user.uid, 'admin', true);
    await bumpState('usersRev');
  } catch (e) {
    await lock.delete(); // 실패 시 다시 시도할 수 있도록
    throw e;
  }
  return user.uid;
}

export async function isSetupDone() {
  const s = await fdb().doc('meta/setup').get();
  return s.exists && !!s.data().done;
}

export async function createUser({ email, name, password, role = 'user' }) {
  if (!EMAIL_RE.test(email || '')) { const e = new Error('올바른 이메일 주소를 입력하세요.'); e.status = 400; throw e; }
  if (!ROLES.includes(role)) { const e = new Error('권한 값 오류'); e.status = 400; throw e; }
  const pe = checkPasswordPolicy(password); if (pe) { const e = new Error(pe); e.status = 400; throw e; }
  let user;
  try { user = await fauth().createUser({ email, password, displayName: name || email }); } catch (e) {
    const err = new Error(e.code === 'auth/email-already-exists' ? '이미 등록된 이메일입니다.' : `사용자 생성 실패: ${e.message}`); err.status = 400; throw err;
  }
  await fdb().doc(`users/${user.uid}`).set({ email, name: name || email, role, active: true, createdAt: now() });
  await setClaims(user.uid, role, true);
  await bumpState('usersRev');
}

export async function updateUser(uid, { name, role, active, password }, actor) {
  const ref = fdb().doc(`users/${uid}`);
  const snap = await ref.get();
  if (!snap.exists) { const e = new Error('사용자가 없습니다.'); e.status = 404; throw e; }
  if (uid === actor.uid && ((role && role !== 'admin') || active === false)) { const e = new Error('본인의 관리자 권한·활성 상태는 변경할 수 없습니다.'); e.status = 400; throw e; }
  const cur = snap.data();
  const patch = {};
  if (name) patch.name = String(name).slice(0, 60);
  if (role && ROLES.includes(role)) patch.role = role;
  if (active !== undefined) patch.active = !!active;
  if (password) {
    const pe = checkPasswordPolicy(password); if (pe) { const e = new Error(pe); e.status = 400; throw e; }
    await fauth().updateUser(uid, { password });
  }
  if (Object.keys(patch).length) await ref.set(patch, { merge: true });
  if (patch.active !== undefined) {
    await fauth().updateUser(uid, { disabled: !patch.active });
    if (!patch.active) await fauth().revokeRefreshTokens(uid);
  }
  await setClaims(uid, patch.role || cur.role, patch.active ?? cur.active !== false);
  await bumpState('usersRev');
}

export async function touchLogin(uid) {
  await fdb().doc(`users/${uid}`).set({ lastLogin: now() }, { merge: true }).catch(() => {});
}

// Firebase Authentication의 '이메일/비밀번호' 로그인 방법이 꺼져 있으면 서버(서비스 계정)가 켠다.
// 이 시스템의 유일한 로그인 방식이므로 필요 시 자동 설정하며, 인스턴스당 한 번만 확인한다.
let emailSignIn = null;
export function ensureEmailSignIn() {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) return Promise.resolve({ ok: true, emulator: true });
  if (emailSignIn) return emailSignIn;
  emailSignIn = (async () => {
    const app = fbApp();
    const projectId = app.options.projectId;
    const { access_token: token } = await app.options.credential.getAccessToken();
    const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config`;
    const cur = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const cj = await cur.json().catch(() => ({}));
    if (!cur.ok) throw new Error(`인증 설정 조회 실패 (HTTP ${cur.status}) ${cj.error?.message || ''}`);
    if (cj.signIn?.email?.enabled && cj.signIn.email.passwordRequired !== false) return { ok: true, changed: false };
    const up = await fetch(`${url}?updateMask=signIn.email.enabled,signIn.email.passwordRequired`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ signIn: { email: { enabled: true, passwordRequired: true } } }),
    });
    const uj = await up.json().catch(() => ({}));
    if (!up.ok) throw new Error(`이메일/비밀번호 로그인 사용 설정 실패 (HTTP ${up.status}) ${uj.error?.message || ''}`);
    return { ok: true, changed: true };
  })().catch((e) => { emailSignIn = null; return { ok: false, error: e.message }; });
  return emailSignIn;
}
