// 사용자 인증·권한 (Firebase Authentication + Firestore users/{uid})
// 브라우저는 Firebase Auth로 로그인한 뒤 ID 토큰을 Authorization: Bearer 헤더로 보낸다.
// 권한(role)은 Firestore users 문서와 커스텀 클레임에 함께 저장해 서버와 보안 규칙 양쪽에서 확인한다.
import { fauth, fdb, fbApp } from './firebase.js';
import { cachedUsers, publicUser, now, bumpState } from './store.js';

// admin=최고관리자, user=본사 안전보건 담당자, site=사업장 담당자(허용 사업장만), viewer=일반 열람자
export const ROLES = ['admin', 'user', 'site', 'viewer'];
const cleanSiteIds = (v) => (Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200) : []);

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
  if (!u) return { blocked: true, unregistered: true, uid: decoded.uid, email: decoded.email || null, name: decoded.name || null, provider: decoded.firebase?.sign_in_provider || null, emailVerified: !!decoded.email_verified, authTime: decoded.auth_time || 0 };
  if (u.active === false) return { blocked: true, uid: decoded.uid, email: decoded.email };
  return { ...publicUser(u), uid: u.uid };
}

export const requireAuth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: '로그인이 필요합니다.' }));
export const requireEditor = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다.' });
  if (req.user.role === 'viewer') return res.status(403).json({ error: '조회 전용 사용자는 변경할 수 없습니다.' });
  if (req.user.role === 'site') return res.status(403).json({ error: '사업장 담당자는 배정된 업무의 조치결과만 등록할 수 있습니다.' });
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
    try { user = await fauth().createUser({ email, password, displayName: name || email, emailVerified: true }); } catch (e) {
      if (e.code !== 'auth/email-already-exists') throw e;
      user = await fauth().getUserByEmail(email);
      await fauth().updateUser(user.uid, { password, displayName: name || email, disabled: false, emailVerified: true });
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

export async function createUser({ email, name, password, role = 'user', siteIds }) {
  if (!EMAIL_RE.test(email || '')) { const e = new Error('올바른 이메일 주소를 입력하세요.'); e.status = 400; throw e; }
  if (!ROLES.includes(role)) { const e = new Error('권한 값 오류'); e.status = 400; throw e; }
  const pe = checkPasswordPolicy(password); if (pe) { const e = new Error(pe); e.status = 400; throw e; }
  // 관리자가 등록하는 이메일은 확인된 것으로 표시한다(emailVerified). 그래야 같은 Gmail 주소로 Google 로그인 시
  // Firebase가 비밀번호를 지우지 않고 Google 로그인을 같은 계정(uid)에 연결한다.
  let user;
  try { user = await fauth().createUser({ email, password, displayName: name || email, emailVerified: true }); } catch (e) {
    if (e.code !== 'auth/email-already-exists') { const err = new Error(`사용자 생성 실패: ${e.message}`); err.status = 400; throw err; }
    // Firebase 계정은 있지만 이 시스템 사용자로 등록되지 않은 경우(예: 승인 전 Google 로그인) → 그 계정을 등록한다.
    user = await fauth().getUserByEmail(email);
    if (cachedUsers().some((x) => x.uid === user.uid)) { const err = new Error('이미 등록된 이메일입니다.'); err.status = 400; throw err; }
    await fauth().updateUser(user.uid, { password, displayName: user.displayName || name || email, disabled: false, emailVerified: true });
  }
  await fdb().doc(`users/${user.uid}`).set({ email, name: name || user.displayName || email, role, active: true, createdAt: now(), ...(role === 'site' ? { siteIds: cleanSiteIds(siteIds) } : {}) });
  await fdb().doc(`signup_requests/${user.uid}`).delete().catch(() => {});
  await setClaims(user.uid, role, true);
  await bumpState('usersRev');
}

// ───────── Google 로그인 가입 요청 (관리자 승인 후 사용) ─────────
// 등록되지 않은 Google 계정으로 로그인하면 요청만 기록하고 접근은 차단한다. 승인 전에는 어떤 데이터도 볼 수 없다.
export async function recordSignupRequest(b) {
  if (!b?.unregistered || b.provider !== 'google.com' || !b.emailVerified || !b.email) return false;
  const ref = fdb().doc(`signup_requests/${b.uid}`);
  const snap = await ref.get();
  if (!snap.exists) {
    const pending = await fdb().collection('signup_requests').count().get().then((c) => c.data().count).catch(() => 0);
    if (pending >= 100) return false; // 과도한 요청 누적 방지
  }
  await ref.set({ email: b.email, name: String(b.name || b.email).slice(0, 60), provider: b.provider, requestedAt: snap.exists ? snap.data().requestedAt : now(), lastTriedAt: now() }, { merge: true });
  return true;
}
export async function listSignupRequests() {
  const qs = await fdb().collection('signup_requests').get();
  return qs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => !cachedUsers().some((u) => u.uid === r.id)).sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt)));
}
export async function approveSignupRequest(uid, role = 'user') {
  if (!ROLES.includes(role)) { const e = new Error('권한 값 오류'); e.status = 400; throw e; }
  const ref = fdb().doc(`signup_requests/${uid}`);
  const snap = await ref.get();
  if (!snap.exists) { const e = new Error('가입 요청이 없습니다.'); e.status = 404; throw e; }
  const fu = await fauth().getUser(uid).catch(() => null);
  if (!fu) { await ref.delete(); const e = new Error('해당 Google 계정이 더 이상 존재하지 않습니다.'); e.status = 404; throw e; }
  const r = snap.data();
  await fdb().doc(`users/${uid}`).set({ email: fu.email || r.email, name: r.name || fu.displayName || fu.email, role, active: true, createdAt: now() });
  if (fu.disabled) await fauth().updateUser(uid, { disabled: false });
  await setClaims(uid, role, true);
  await ref.delete();
  await bumpState('usersRev');
}
export async function rejectSignupRequest(uid) {
  await fdb().doc(`signup_requests/${uid}`).delete();
  // 시스템 사용자로 등록되지 않은 Firebase 계정만 삭제한다(등록된 사용자는 건드리지 않음).
  if (!cachedUsers().some((u) => u.uid === uid)) await fauth().deleteUser(uid).catch(() => {});
}

export async function updateUser(uid, { name, role, active, password, siteIds }, actor) {
  const ref = fdb().doc(`users/${uid}`);
  const snap = await ref.get();
  if (!snap.exists) { const e = new Error('사용자가 없습니다.'); e.status = 404; throw e; }
  if (uid === actor.uid && ((role && role !== 'admin') || active === false)) { const e = new Error('본인의 관리자 권한·활성 상태는 변경할 수 없습니다.'); e.status = 400; throw e; }
  const cur = snap.data();
  // 4.0-E 관리자 전원 잠김 방지: 마지막 활성 관리자는 권한 변경·비활성화할 수 없다
  if (cur.role === 'admin' && ((role && role !== 'admin') || active === false)) {
    const others = cachedUsers().filter((x) => x.uid !== uid && x.role === 'admin' && x.active !== false);
    if (!others.length) { const e = new Error('활성 관리자가 1명뿐이라 권한을 바꾸거나 중지할 수 없습니다. 다른 관리자를 먼저 지정하세요.'); e.status = 400; throw e; }
  }
  const patch = {};
  if (name) patch.name = String(name).slice(0, 60);
  if (role && ROLES.includes(role)) patch.role = role;
  if (active !== undefined) patch.active = !!active;
  if (siteIds !== undefined) patch.siteIds = cleanSiteIds(siteIds);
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
  const diff = [
    patch.role && patch.role !== cur.role ? `권한 ${cur.role} → ${patch.role}` : '',
    patch.active !== undefined && patch.active !== (cur.active !== false) ? (patch.active ? '사용 재개' : '사용 중지') : '',
    patch.siteIds && JSON.stringify(patch.siteIds) !== JSON.stringify(cur.siteIds || []) ? `담당 사업장 ${(cur.siteIds || []).length}곳 → ${patch.siteIds.length}곳` : '',
    password ? '비밀번호 재설정' : '',
  ].filter(Boolean).join(', ');
  if (diff) await logUserAdmin(actor, uid, '계정 변경', diff);
  await bumpState('usersRev');
}

export async function touchLogin(uid) {
  await fdb().doc(`users/${uid}`).set({ lastLogin: now() }, { merge: true }).catch(() => {});
}

// Firebase Authentication 설정 확인 (서비스 계정 권한으로 Identity Toolkit 관리 API 호출)
// - '이메일/비밀번호' 로그인이 꺼져 있으면 켠다.
// - Vercel 운영 도메인(VERCEL_PROJECT_PRODUCTION_URL)이 승인된 도메인 목록에 없으면 추가한다(Google 팝업 로그인에 필요).
// - Google 로그인 사용 여부는 확인만 한다. Google 제공업체는 OAuth 클라이언트가 필요해 Firebase 콘솔에서 켜야 한다.
// 결과는 인스턴스당 캐시하며, Google이 꺼져 있으면 5분마다 다시 확인한다(콘솔에서 켠 뒤 재배포 없이 반영).
let authCfg = null;
let authCfgAt = 0;
function productionDomains() {
  return [process.env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean).map((d) => String(d).replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase());
}
export function ensureAuthConfig() {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) return Promise.resolve({ ok: true, emulator: true, google: true });
  if (authCfg && (Date.now() - authCfgAt < 5 * 60 * 1000 || authCfg.__final)) return authCfg;
  authCfgAt = Date.now();
  authCfg = (async () => {
    const app = fbApp();
    const projectId = app.options.projectId;
    const { access_token: token } = await app.options.credential.getAccessToken();
    const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config`;
    const cur = await fetch(url, { headers: H });
    const cj = await cur.json().catch(() => ({}));
    if (!cur.ok) throw new Error(`인증 설정 조회 실패 (HTTP ${cur.status}) ${cj.error?.message || ''}`);
    const out = { ok: true, changed: [] };
    const mask = []; const body = {};
    if (!(cj.signIn?.email?.enabled && cj.signIn.email.passwordRequired !== false)) { mask.push('signIn.email.enabled', 'signIn.email.passwordRequired'); body.signIn = { email: { enabled: true, passwordRequired: true } }; out.changed.push('email'); }
    const domains = cj.authorizedDomains || [];
    const missing = productionDomains().filter((d) => !domains.includes(d));
    if (missing.length) { mask.push('authorizedDomains'); body.authorizedDomains = [...domains, ...missing]; out.changed.push(`authorizedDomains:${missing.join(',')}`); }
    if (mask.length) {
      const up = await fetch(`${url}?updateMask=${mask.join(',')}`, { method: 'PATCH', headers: H, body: JSON.stringify(body) });
      const uj = await up.json().catch(() => ({}));
      if (!up.ok) throw new Error(`로그인 설정 변경 실패 (HTTP ${up.status}) ${uj.error?.message || ''}`);
    }
    out.authorizedDomains = [...domains, ...missing];
    const g = await fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/defaultSupportedIdpConfigs/google.com`, { headers: H });
    const gj = await g.json().catch(() => ({}));
    out.google = g.ok && !!gj.enabled;
    if (!out.google) out.googleNote = 'Firebase 콘솔 → Authentication → 로그인 방법에서 Google을 사용 설정하세요.';
    return out;
  })().then((r) => { if (r.google) authCfg.__final = true; return r; })
    .catch((e) => { authCfg = null; return { ok: false, google: false, error: e.message }; });
  return authCfg;
}
export const ensureEmailSignIn = ensureAuthConfig;

// 5.5-Q 사내 계정 권한 변경 이력(서버만 읽고 쓴다). 비밀번호 값은 남기지 않는다.
const userLog = () => fdb().collection('user_admin_log');
export async function logUserAdmin(actor, uid, action, detail = '') {
  const u = cachedUsers().find((x) => x.uid === uid);
  await userLog().add({ at: now(), by: actor.uid, byName: actor.name || '', uid, name: u?.name || '', action, detail: String(detail).slice(0, 300) });
}
export async function userAdminLog() {
  const q = await userLog().orderBy('at', 'desc').limit(200).get();
  return q.docs.map((d) => d.data());
}
