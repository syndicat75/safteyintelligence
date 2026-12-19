// Firebase Admin SDK 초기화 (서버 전용). 에뮬레이터 환경변수가 있으면 로컬 에뮬레이터에 연결한다.
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { adminCredentials, storageBucketName } from './env.js';
import { instrumentFirestore } from './usage.js';

let app = null;
export function firebaseStatus() {
  const c = adminCredentials();
  const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
  return { configured: emulator || !!(c.projectId && c.clientEmail && c.privateKey), emulator, projectId: c.projectId || process.env.GCLOUD_PROJECT || null, bucket: storageBucketName() || null };
}
export function fbApp() {
  if (app) return app;
  if (getApps().length) { app = getApps()[0]; return app; }
  const c = adminCredentials();
  const bucket = storageBucketName();
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    app = initializeApp({ projectId: c.projectId || process.env.GCLOUD_PROJECT || 'demo-safety', storageBucket: bucket || 'demo-safety.appspot.com' });
  } else {
    if (!(c.projectId && c.clientEmail && c.privateKey)) {
      const e = new Error('Firebase 서버 자격 증명(서비스 계정)이 설정되지 않았습니다. Vercel 환경변수를 확인하세요.');
      e.status = 503; throw e;
    }
    app = initializeApp({ credential: cert({ projectId: c.projectId, clientEmail: c.clientEmail, privateKey: c.privateKey }), projectId: c.projectId, storageBucket: bucket });
  }
  const db = getFirestore(app);
  db.settings({ ignoreUndefinedProperties: true });
  instrumentFirestore(); // 앱 내부 사용량 계측(추정값)
  return app;
}
export const fdb = () => getFirestore(fbApp());
export const fauth = () => getAuth(fbApp());
export const fbucket = () => getStorage(fbApp()).bucket();
export const frules = () => getSecurityRules(fbApp());
