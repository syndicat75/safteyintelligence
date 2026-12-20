import { frules, firebaseStatus } from './firebase.js';
// Firebase 보안 규칙 (단일 원본). `npm run rules:write` 로 firestore.rules / storage.rules 파일을 생성하며,
// 관리자는 환경설정 → 외부 연동 상태에서 서버(서비스 계정)를 통해 규칙을 배포할 수 있다.
//
// 원칙
// - 업무 데이터(records, links, files, history, reports, settings 등)는 서버 API(Admin SDK)만 읽고 쓴다.
//   서버가 로그인·권한(관리자/일반/조회 전용)을 확인한 뒤 처리하므로 브라우저의 직접 접근은 모두 차단한다.
// - 사용자는 자기 프로필·자기 알림·자기 저장 검색만 직접 읽을 수 있고, 알림은 읽음 표시만 바꿀 수 있다.
// - 첨부파일은 Storage의 files/{recordId}/{fileId} 경로에만 올릴 수 있으며, 일반 사용자 이상만 업로드(50MB 이하),
//   활성 사용자만 열람할 수 있다. 덮어쓰기와 브라우저에서의 삭제는 금지(삭제는 서버가 처리)한다.
// - 백업 파일(backups/)은 관리자만 읽고 올릴 수 있다.

// 사업장 담당자(site)도 업로드 가능 — 서버가 자기 사업장 업무에만 업로드 경로를 발급한다.
export const FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function active() { return signedIn() && request.auth.token.active == true; }
    function isAdmin() { return active() && request.auth.token.role == 'admin'; }

    // 기본: 모든 직접 접근 차단 (업무 데이터는 서버 API를 통해서만 처리)
    match /{document=**} {
      allow read, write: if false;
    }

    match /users/{uid} {
      allow read: if signedIn() && request.auth.uid == uid;
      allow read: if isAdmin();
      allow write: if false;

      match /notifications/{nid} {
        allow read: if active() && request.auth.uid == uid;
        allow update: if active() && request.auth.uid == uid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['read_at']);
        allow create, delete: if false;
      }
      match /saved_searches/{sid} {
        allow read: if active() && request.auth.uid == uid;
        allow write: if false;
      }
    }
  }
}
`;

export const STORAGE_RULES = `rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    function active() { return request.auth != null && request.auth.token.active == true; }
    function editor() { return active() && request.auth.token.role in ['admin', 'user', 'site']; }
    function isAdmin() { return active() && request.auth.token.role == 'admin'; }

    match /{allPaths=**} {
      allow read, write: if false;
    }

    // 첨부파일: 서버가 발급한 경로(files/{recordId}/{fileId})에만 새로 업로드 가능
    match /files/{recordId}/{fileId} {
      // 직접 읽기는 본사 계정만. 사업장 계정은 서버가 권한을 확인한 뒤 발급하는 15분 서명 URL로만 내려받는다
      allow read: if active() && request.auth.token.role in ['admin', 'user', 'viewer'];
      allow create: if editor()
        && resource == null
        && request.resource.size < 50 * 1024 * 1024;
      allow update, delete: if false;
    }

    // 백업 파일: 관리자 전용
    match /backups/{name} {
      allow read: if isAdmin();
      allow create: if isAdmin() && request.resource.size < 500 * 1024 * 1024;
      allow update, delete: if false;
    }
  }
}
`;

// 서버(서비스 계정)로 규칙 배포. 에뮬레이터에서는 건너뜀.
export async function deployRules() {
  if (process.env.FIRESTORE_EMULATOR_HOST) return { skipped: 'emulator' };
  const out = {};
  try { await frules().releaseFirestoreRulesetFromSource(FIRESTORE_RULES); out.firestore = 'ok'; } catch (e) { out.firestore = `실패: ${e.message}`; }
  try { await frules().releaseStorageRulesetFromSource(STORAGE_RULES, firebaseStatus().bucket); out.storage = 'ok'; } catch (e) { out.storage = `실패: ${e.message}`; }
  return out;
}
