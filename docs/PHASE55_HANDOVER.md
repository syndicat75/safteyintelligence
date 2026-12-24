# 5.5단계 인수인계

갱신 2026-12-24 (2차 55-D·E 완료, 55-F 진행 중)

## 1. 위치
| 항목 | 값 |
|---|---|
| 현재 브랜치 | `feature/phase5.5-quality` |
| 기준 커밋 | `e70ab8d` (= 운영 main) |
| 최신 작업 커밋 | `git log -1 origin/feature/phase5.5-quality`로 확인 |
| 미커밋 변경 | 55-F 진행분(`shared/workMemory.js`, `server/memory.js`, `client/src/components/MemoryPanel.jsx`, `test/phase55-memory.test.js`) — 연결 전, 다음 커밋에 포함 예정 |
| 운영 반영 | 없음 — main 병합·운영 배포·운영 규칙 배포는 5.5 최종 후 사용자 승인 필요 |

## 2. 진행 상태
- 마지막 완료 작업: 2차 55-E 수집 진단 — `shared/collectDiag.js`(수집처별 진단·중점 기관 7곳·정정/후속/중복 판정·중요 변경), `server/collect/runner.js`(읽은 건수·무효·중복·제외·연속 0건 기록, 관계 연결, 공식 원문 우선), `server/collect/routes.js`(`GET /api/collect/diagnosis`, `POST /api/sources/:id/linkcheck`, 연결 테스트 읽기 진단), 화면 `Monitor.jsx`(수집 진단 카드·정정·후속·중복 탭). 그 전: 55-D 근거 상태([AI 품질 보고서](PHASE55_AI_QUALITY_REPORT.md)).
- 진행 중: 55-F 계정별 AI 업무 기억 — 저장 `work_memory/{uid}`(서버 전용, 보안 규칙 기본 거부), API `/api/me/memory`(조회·등록·수정·삭제·전체 초기화·사용 설정). 남은 일: `server/app.js`에 경로 연결, `server/access.js` 사업장 허용 목록, AI 업무비서 '활용된 기억'·업무 이어가기·이어서 질문, PPT `?from=` 설정 불러오기, 탈퇴·사용자 삭제 시 기억 삭제, API 시험.
- 다음 작업: 55-F 계정별 AI 업무 기억 → 55-G 업무 상태 11종·후속관리.
- 다음 수정 대상 파일(예상): `shared/assistant.js`·`server/assistant.js`(근거 상태), `server/collect/*`(수집 결과 구분), 새 `server/memory.js`(업무 기억, 계정별 분리), `shared/schema.js`·`server/tasks.js`(업무 상태).
- 1차에서 추가한 점검 도구(모두 에뮬레이터 자료를 지움):
  - `test/ui-buttons55.mjs` 버튼 전수(약 15분)
  - `test/ui-flows55.mjs` 기능 흐름 7단계(약 3분, `ONLY=<이름 정규식>`으로 일부만, `LAPS=1`로 구간 시간)
  - `test/ui-roles55.mjs` 권한별 메뉴·화면 안 링크(약 5분)
- 권한별 메뉴 규칙: `shared/menuAccess.js`. 사업장 계정은 허용 목록 방식이라 사업장 담당자가 쓸 새 화면을 만들면 `SITE_OK`에 추가하고 `node test/ui-roles55.mjs`로 확인합니다.

## 3. 실행 명령
```bash
npm ci
```
```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-safety
```
- 전체 시험 전에는 에뮬레이터를 새로 시작합니다(이전 자료가 남으면 실패).
```bash
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test --test-concurrency=1 test/*.test.js
```
```bash
npm run build && node test/ui-flows55.mjs
```
```bash
node test/ui-roles55.mjs <캡처 폴더>
```
```bash
node test/ui-buttons55.mjs <캡처 폴더>
```
- 화면·생성 파일 스크립트(`ui-*.mjs`, `render5.mjs`)는 에뮬레이터 자료를 지웁니다. 전체 시험·다른 화면 스크립트와 동시에 실행하지 마세요.

## 4. 시험 결과(1차 완료 시점, 새 에뮬레이터)
| 시험 | 결과 |
|---|---|
| 전체 시험 | 205/205 |
| 버튼 전수 점검 | 376/376 |
| 기능 흐름 7단계 | 105/105 |
| 권한별 메뉴·링크 | 19/19 |
| 회원 화면 `ui-member.mjs` | 27/27 |
| 사내 화면 `ui-company.mjs` | 72/72 |
| 서버 초기화 검사·빌드 | 통과 |

## 5. 미해결 오류·외부 설정·사용자 확인
- 미해결 오류: 없음. 미구현·보완 항목은 [문제 목록](PHASE55_ISSUES.md) 3절(G-01~G-08)에 차수와 함께 기록.
- 외부 설정 필요: 가디언스 수신 함수·공유 비밀키, 모바일 웹 푸시 키, 외부 그림 생성 서비스(모두 승인 필요).
- 사용자 확인 필요: main 병합·운영 배포(5.5 최종 후), 운영 자동화 규칙 켜기.
- 참고: 메뉴 숨김은 화면 정리이며 권한 검사는 서버(`server/access.js`)가 그대로 합니다.
