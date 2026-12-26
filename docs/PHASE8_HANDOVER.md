# 8단계 인수인계

다음 작업자(Claude Code·Codex)는 이 문서 → [진행 기록](PHASE8_PROGRESS.md) → [요구사항 추적표](PHASE8_REQUIREMENTS.md) 순서로 읽는다.

## 현재 상태
| 항목 | 내용 |
|---|---|
| 작업 브랜치 | `feature/phase8-command-center`(원격에 push함) |
| 기준 커밋 | `e8b7d11`(운영 main과 같음) |
| 최신 커밋 | 1차 커밋(이 문서가 들어간 커밋, `git log -1 origin/feature/phase8-command-center`로 확인) |
| 미커밋 작업 | 없음 |
| 완료한 작업 | 1차 — 8-A 진단, 8-R 공통 집계기준, 8-S 서버 권한 범위, 핵심 흐름(종합상황실 → 브리핑 → 사업장 미처리 → 업무 등록 → 진행현황 → 경영진 보고서) |
| 진행 중인 작업 | 없음 |
| 다음 작업 번호 | 2차: 8-B·8-C·8-D·8-E |
| 다음에 열 파일 | `shared/command8.js`(집계), `server/command8.js`(API·캐시), `client/src/pages/Command8.jsx`(화면), `server/improve4.js`(현장점검 성과 집계 재사용), `shared/dashboard.js`(카드 정의) |
| 운영 배포 여부 | 미배포. main 병합·운영 배포는 사용자 승인이 필요하다 |
| 사용자 설정 필요 | 없음(새 환경변수·보안 규칙 변경 없음) |
| 오류·미해결 | 진단 A-05(7.5 운영 일시 403, 재현 안 됨) 관찰 중 |

## 다음 명령
에뮬레이터를 새로 시작한다.
```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-safety
```
에뮬레이터 환경변수를 지정하고 8단계 시험을 실행한다.
```bash
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test test/phase8-unit.test.js test/phase8-cc.test.js
```
빌드한다.
```bash
npm run build
```
빌드 후 화면 점검을 실행한다.
```bash
node test/ui-command8.mjs /tmp/ui8
```

## 시험 결과(1차)
- 8단계 새 시험: 단위 3건, API 1건, 화면 20항목 모두 통과
- 전체 332/332 통과(새 에뮬레이터), INIT OK, 빌드 통과

## 주의
- 종합상황실 수치는 `shared/dashboard.js`의 카드 정의를 그대로 쓴다. 카드 계산을 바꾸면 대시보드와 종합상황실이 함께 바뀐다. `phase8-cc` 시험의 수치 일치 확인이 이를 잡는다.
- 새 API를 사업장 계정에 열 때는 `server/access.js`의 `SITE_ALLOW`에 추가하고, 다른 사업장 404와 응답 미노출을 시험한다.
- 6·6.5단계(Safety Guardians 실제 연동)는 보류 상태를 유지한다.
