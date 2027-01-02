// Firebase 웹 SDK (브라우저): 로그인(Authentication)과 첨부파일 업로드(Storage)만 사용한다.
// 업무 데이터는 서버 API를 통해서만 읽고 쓴다. 웹 설정값은 서버(/api/config)가 Vercel 환경변수에서 읽어 전달한다.
import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword, getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  EmailAuthProvider, reauthenticateWithCredential, updatePassword,
  GoogleAuthProvider, signInWithPopup, linkWithPopup,
} from 'firebase/auth';
import { getStorage, connectStorageEmulator, ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';

let fb = null;
export async function initFirebase() {
  if (fb) return fb;
  const res = await fetch('/api/config');
  if (!res.ok) throw new Error(`설정 정보를 불러오지 못했습니다. (HTTP ${res.status})`);
  const cfg = await res.json();
  if (!cfg.firebase?.apiKey || !cfg.firebase?.projectId) {
    throw new Error('Firebase 웹 설정(apiKey, projectId 등)이 서버 환경변수에 없습니다. Vercel 환경변수를 확인하세요.');
  }
  const app = initializeApp(cfg.firebase);
  const auth = getAuth(app);
  const storage = getStorage(app);
  storage.maxUploadRetryTime = 60000; // 5.5-R 연결이 끊기면 기본 10분 대신 1분 안에 실패를 알린다
  if (cfg.emulator?.auth) connectAuthEmulator(auth, `http://${cfg.emulator.auth}`, { disableWarnings: true });
  if (cfg.emulator?.storage) { const [h, p] = cfg.emulator.storage.split(':'); connectStorageEmulator(storage, h, Number(p)); }
  // 11단계: 로그인 유지는 getAuth 기본값(이 기기에 유지: IndexedDB → localStorage 순)을 그대로 쓴다.
  // 이전에는 시작할 때마다 setPersistence(localStorage)로 옮겼는데, 새 탭이 열리며 기본 저장소로 다시 옮기는 순간
  // 먼저 열린 탭의 로그인 정보가 지워져 첫 탭이 로그아웃되었다(두 번째 탭·QR로 연 화면에서 재현). 기존 localStorage 로그인은 getAuth가 읽어 옮긴다.
  fb = { app, auth, storage, emulator: !!cfg.emulator };
  return fb;
}
export const fbAuth = () => fb?.auth;

export function onAuth(cb) { return onAuthStateChanged(fb.auth, cb); }

export async function idToken(force = false) {
  const u = fb?.auth.currentUser;
  return u ? u.getIdToken(force) : null;
}

const AUTH_ERR = {
  'auth/invalid-credential': '아이디(이메일) 또는 비밀번호가 올바르지 않습니다.',
  'auth/invalid-login-credentials': '아이디(이메일) 또는 비밀번호가 올바르지 않습니다.',
  'auth/wrong-password': '아이디(이메일) 또는 비밀번호가 올바르지 않습니다.',
  'auth/user-not-found': '아이디(이메일) 또는 비밀번호가 올바르지 않습니다.',
  'auth/invalid-email': '이메일 형식이 올바르지 않습니다.',
  'auth/user-disabled': '사용이 중지된 계정입니다. 관리자에게 문의하세요.',
  'auth/too-many-requests': '로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요.',
  'auth/network-request-failed': '네트워크 오류로 로그인 서버에 연결하지 못했습니다.',
  'auth/operation-not-allowed': 'Firebase 콘솔에서 해당 로그인 방법(이메일/비밀번호 또는 Google)이 사용 설정되지 않았습니다.',
  'auth/configuration-not-found': 'Firebase 콘솔에서 Authentication(이메일/비밀번호)이 아직 설정되지 않았습니다.',
  'auth/weak-password': '비밀번호가 너무 약합니다.',
  'auth/requires-recent-login': '보안을 위해 다시 로그인한 뒤 시도하세요.',
  'auth/internal-error': '로그인 처리 중 오류가 발생했습니다. 네트워크 연결과 브라우저 설정(팝업 허용·쿠키 차단 여부)을 확인한 뒤 다시 시도하세요.',
  'auth/popup-closed-by-user': 'Google 로그인 창이 닫혀 로그인이 취소되었습니다.',
  'auth/cancelled-popup-request': 'Google 로그인이 취소되었습니다.',
  'auth/popup-blocked': '브라우저가 Google 로그인 팝업을 차단했습니다. 이 사이트의 팝업을 허용한 뒤 다시 시도하세요.',
  'auth/unauthorized-domain': '이 사이트 주소가 Firebase 승인된 도메인에 없습니다. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 추가하세요.',
  'auth/account-exists-with-different-credential': '이 이메일은 비밀번호 로그인 계정으로 이미 등록되어 있습니다. 비밀번호로 로그인한 뒤 환경설정 → 내 계정에서 \'Google 계정 연결\'을 누르세요.',
  'auth/credential-already-in-use': '이 Google 계정은 이미 다른 사용자에게 연결되어 있습니다.',
  'auth/provider-already-linked': '이미 Google 계정이 연결되어 있습니다.',
};
export const authMessage = (e) => AUTH_ERR[e?.code] || e?.message || '로그인 처리 중 오류가 발생했습니다.';

export async function signup(email, password) {
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password))
    throw new Error('비밀번호는 영문과 숫자를 포함해 8자 이상 입력하세요.');
  try {
    await createUserWithEmailAndPassword(fb.auth, email, password);
  } catch (e) {
    if (e.code === 'auth/email-already-in-use') throw new Error('이미 사용 중인 아이디입니다. 다른 아이디를 입력하세요.');
    throw new Error(authMessage(e));
  }
}

export async function login(email, password) {
  try { await signInWithEmailAndPassword(fb.auth, email, password); } catch (e) { throw new Error(authMessage(e)); }
}
export const logout = () => signOut(fb.auth);

const googleProvider = () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
export async function loginWithGoogle() {
  try { await signInWithPopup(fb.auth, googleProvider()); } catch (e) { throw new Error(authMessage(e)); }
}
// 현재(비밀번호로 로그인한) 계정에 Google 로그인을 연결한다. 연결 후에는 두 방법 모두로 로그인할 수 있다.
export async function linkGoogle() {
  try { await linkWithPopup(fb.auth.currentUser, googleProvider()); } catch (e) { throw new Error(authMessage(e)); }
}
export const signInProviders = () => (fb?.auth.currentUser?.providerData || []).map((p) => p.providerId);

export async function changePassword(current, next) {
  const u = fb.auth.currentUser;
  try {
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current));
    await updatePassword(u, next);
  } catch (e) { throw new Error(authMessage(e)); }
}

// Storage 직접 업로드 (경로는 서버가 발급). onProgress(0~1)
export function uploadTo(path, file, onProgress) {
  return new Promise((resolve, reject) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { reject(new Error('인터넷 연결이 끊겨 업로드하지 못했습니다. 연결을 확인한 뒤 다시 올려 주세요.')); return; }
    const task = uploadBytesResumable(ref(fb.storage, path), file, { contentType: file.type || 'application/octet-stream' });
    // 5.5-R 업로드 중 연결이 끊기면 바로 멈추고 알린다(조용히 재시도하지 않음)
    const off = () => { task.cancel(); };
    window.addEventListener('offline', off, { once: true });
    const done = (fn) => (x) => { window.removeEventListener('offline', off); fn(x); };
    resolve = done(resolve); const rejectRaw = reject; reject = done((e) => rejectRaw(e));
    task.on('state_changed', (s) => onProgress?.(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0), (e) => {
      reject(new Error(e.code === 'storage/canceled' || e.code === 'storage/retry-limit-exceeded' ? '인터넷 연결이 끊기거나 응답이 없어 업로드하지 못했습니다. 연결을 확인한 뒤 다시 올려 주세요.' : e.code === 'storage/unauthorized' ? '첨부파일 업로드 권한이 없습니다. (Storage 보안 규칙·사용자 권한 확인)' : e.code === 'storage/unknown' || e.code === 'storage/bucket-not-found' || e.code === 'storage/project-not-found' ? `Firebase Storage에 연결할 수 없습니다. (${e.code}) Storage 버킷 생성 여부를 확인하세요.` : e.message));
    }, () => resolve());
  });
}
export const storageUrl = (path) => getDownloadURL(ref(fb.storage, path));
