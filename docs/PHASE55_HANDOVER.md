# 5.5단계 인수인계

갱신 2026-12-24 (2차 55-D·E·F·G 완료, 다음 3차 55-H)

## 1. 위치
| 항목 | 값 |
|---|---|
| 현재 브랜치 | `feature/phase5.5-quality` |
| 기준 커밋 | `e70ab8d` (= 운영 main) |
| 최신 작업 커밋 | `git log -1 origin/feature/phase5.5-quality`로 확인 |
| 미커밋 변경 | 없음(2차 55-F·G 커밋·push 후) |
| 운영 반영 | 없음 — main 병합·운영 배포·운영 규칙 배포는 5.5 최종 후 사용자 승인 필요 |

## 2. 진행 상태
- 마지막 완료 작업: 2차 55-F·G(한 커밋).
  - 55-F 계정별 AI 업무 기억: `shared/workMemory.js`, `server/memory.js`(`work_memory/{uid}`, 서버 전용), `client/src/components/MemoryPanel.jsx`. 업무비서·회원 AI가 질문 주제에 맞는 기억만 쓰고 활용 표시. 업무 이어가기 4종·이어서 질문·이전 PPT 형식 불러오기(`/ppt/new?from=`).
  - 55-G 업무 후속관리: `shared/followup.js`, `server/followup.js`, 화면 `/tasks/followup`(`client/src/pages/TaskFollowup.jsx`)·업무 상세 '후속관리' 카드(`client/src/components/TaskFollowPanel.jsx`). 상태 11종(저장 값 4종 추가, '해당 없음'은 종료), 자동 분류·우선순위 점수·월간 이월(미리보기→실행→되돌리기)·효과 확인·완료 후 정보·중복 등록 방지(409, `force`로 등록)·관리번호 자동 연결·반복업무 템플릿 8종(규칙은 꺼진 상태로만 생성).
  - 함께 고친 기존 결함 I-20: 설정 저장이 하위 항목을 저장소에서만 깊게 합치던 문제(`server/store.js setSettings`).
- 다음 작업: 3차 55-H 위험성평가 품질 점검 12종(지시서 669행~) → 55-I 교육 PPT·강사용 교안·SRT → 55-J 홍보물 → 55-K 경영진 보고 → 55-L 문서 검토표.
- 다음 수정 대상 파일(예상): `shared/raSheet.js`·`client/src/pages/RaSheet.jsx`(위험성평가 점검), `server/ppt.js`·`shared/ppt.js`·`client/src/pages/Ppt.jsx`(교안·SRT), `server/creative.js`·`shared/creative.js`(홍보물), `server/execreport.js`·`shared/execreport.js`(경영진 보고), `server/docimpact.js`·`client/src/pages/DocImpact.jsx`(문서 검토).
- 업무 중복 등록 방지 주의: 처리 중인 같은 업무(제목·사업장·상위 업무·기한)를 다시 만들면 409입니다. 시험·자동 생성 코드에서 같은 제목 업무를 여러 번 만들 때는 `force: true`를 주거나 제목을 다르게 하세요.
- 1차에서 추가한 점검 도구(모두 에뮬레이터 자료를 지움):
  - `test/ui-buttons55.mjs` 버튼 전수(약 15분)
  - `test/ui-flows55.mjs` 기능 흐름 7단계(약 3분, `ONLY=<이름 정규식>`으로 일부만, `LAPS=1`로 구간 시간)
  - `test/ui-roles55.mjs` 권한별 메뉴·화면 안 링크(약 8분)
  - `test/ui-followup55.mjs` 업무 후속관리 화면(약 1분, 2차 추가)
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
```bash
node test/ui-followup55.mjs <캡처 폴더>
```
- 화면·생성 파일 스크립트(`ui-*.mjs`, `render5.mjs`)는 에뮬레이터 자료를 지웁니다. 전체 시험·다른 화면 스크립트와 동시에 실행하지 마세요.

## 4. 시험 결과(2차 완료 시점, 새 에뮬레이터)
| 시험 | 결과 |
|---|---|
| 전체 시험 | 239/239(새 에뮬레이터, 1회차 237/238은 I-20 설정 저장 결함 — 수정 후 통과) |
| 버튼 전수 점검 | 386/386(95경로) |
| 기능 흐름 7단계 | 105/105 |
| 권한별 메뉴·링크 | 19/19 |
| 업무 후속관리 화면 | 49/49(해상도 7종 포함) |
| 서버 초기화 검사·빌드 | 통과 |

1차 완료 시점: 전체 205/205, 버튼 376/376, 기능 흐름 105/105, 권한별 19/19, 회원 화면 27/27, 사내 화면 72/72.

## 5. 미해결 오류·외부 설정·사용자 확인
- 미해결 오류: 없음. 미구현·보완 항목은 [문제 목록](PHASE55_ISSUES.md) 3절에 차수와 함께 기록(G-01~G-03 처리 완료).
- 외부 설정 필요: 가디언스 수신 함수·공유 비밀키, 모바일 웹 푸시 키, 외부 그림 생성 서비스(모두 승인 필요).
- 사용자 확인 필요: main 병합·운영 배포(5.5 최종 후), 운영 자동화 규칙 켜기(반복업무 템플릿 규칙 포함 — 꺼진 상태로만 만들어짐).
- 확인하지 못한 것(⚪): 실제 Gemini 응답(업무 기억을 쓴 답변 포함), 공식 원문 대조, 운영 수집처 실제 응답.
- 참고: 메뉴 숨김은 화면 정리이며 권한 검사는 서버(`server/access.js`)가 그대로 합니다.
