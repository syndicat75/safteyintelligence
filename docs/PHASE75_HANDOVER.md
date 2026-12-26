# 7.5단계 인수인계

갱신 2026-12-26(7차 완료 — 7.5단계 개발 종료, 배포 승인 대기) · 다음 작업자는 이 문서 → [최종 보고](PHASE75_FINAL_REPORT.md) → [시험 보고](PHASE75_TEST_REPORT.md) → [진행 기록](PHASE75_PROGRESS.md) → [요구사항 추적표](PHASE75_REQUIREMENTS.md) → [계획](PHASE75_PLAN.md) 순서로 읽는다.

| 항목 | 내용 |
|---|---|
| 작업 브랜치 | `feature/phase7.5-improvement` (main 병합·운영 배포 금지 — 별도 승인) |
| 기준 커밋 | `aa794a2` (운영 main `3dd581c` + 7단계 배포 기록) |
| 최근 커밋 | `964d963`·`b59664d`(1차), `e63339e`·`d1ccb37`(2차), `78a70ba`·`821de28`(3차), `f9e7949`·`1e99eed`(4차), `5eb1a9b`·`47a16f4`(5차), `f00da44`·`4b13976`(6차), `abcced4`(7차) + 커밋 번호 기록 |
| 미커밋 작업 | 없음(7차 커밋 후) |
| 완료 항목 | 1차: 7.5-A 검증표, 개선 전후 검토 생성·개선 후 사진·비교 전 확인·AI 비교(모의)·담당자 검토·승인/반려/취소·업무 연동·개선결과보고서 PDF/PPTX·목록/상세 화면·권한 기반. 2차: 이전 점검 사진 후보·완료사진 가져오기 시험·비교 전 경고 시험·적정성 검토·상태 전환표·2단계 승인·개정 요청·재점검·위험성 점수 개선효과·관리대장 Excel. 3차: 반복 위험요인·위험지도·설비 이력·QR·맞춤 점검표·모바일 점검. 4차: 사업장별 성과분석(`/inspect/perf`)·사고예방 우선순위(`/inspect/priority`, 관리자 규칙)·현장점검 비서(`/inspect/assistant`). 5차: 우수 개선사례(`/inspect/best`, 후보 추천·승인·사내 공유·다른 사업장 적용), 개선 결과물 제작(`/inspect/outputs`, 12종+우수사례 6종·6형식·용지 5종×1/2/4건), 개선사례 교육자료(`/inspect/edu`, 모드 8종·자료 10종) |
| 현재 작업 | 7.5단계 완료·운영 배포 완료(main `24f6d1c`). 운영 로그인 조회 확인 완료(첫 순회 일시 403 3건, 재현 안 됨). 운영 백업 다운로드 완료(사용자). 남은 것: 일시 403 재발 관찰, 8단계는 사용자 지시 대기 |
| 다음 항목 | 운영 계정 조회 확인([배포 안내](PHASE75_DEPLOYMENT_GUIDE.md) 2절 5), 승인 시 실제 AI 비교 품질 시험([AI 품질 보고](PHASE75_AI_QUALITY_REPORT.md) 2절). 8단계 추천은 최종 보고 30절 |
| 다음 수정 파일 | 배포 시 `PROJECT_STATUS.md`·`CHANGELOG.md`(배포 커밋·확인 결과). 새 기능은 해당 `server/improveN.js`·`shared/improveN.js`·`client/src/pages/ImproveN.jsx`, 새 시험 포트는 3384부터 |
| 환경설정 | 새 환경변수·보안 규칙 없음. 설정 키 `improve`(승인 단계 1/2, 기본 1, 관리자 전용 API), `improve4`(종합점수 가중치·우선순위 규칙, 기본 없음/기본 규칙, 관리자 전용 API). AI 비교는 기존 '현장 사진 AI 분석' 설정·개인 한도 공유 |
| 승인 필요사항 | main 병합·운영 배포, 운영 규칙·환경변수·DB 변경, 실제 현장 사진의 외부 AI 전송·실제 AI 품질 시험, 대량 AI 호출, 유료 서비스, 외부 발송, 가디언스 상대 시스템 변경 |

## 다음 명령어
```bash
git fetch origin && git checkout feature/phase7.5-improvement && git pull --ff-only
```
```bash
npm ci
```
```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-safety
```
```bash
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test --test-concurrency=1 test/*.test.js
```
```bash
npm run build && node test/ui-improve75.mjs /tmp/ui-improve75 && node test/ui-improve75b.mjs /tmp/ui-improve75b && node test/ui-improve75c.mjs /tmp/ui-improve75c && node test/ui-improve75d.mjs /tmp/ui-improve75d && node test/ui-improve75e.mjs /tmp/ui-improve75e && node test/ui-improve75f.mjs /tmp/ui-improve75f
```
- 전체 시험은 반드시 새로 시작한 에뮬레이터에서. `phase75-improve`는 포트 3371, `phase75-improve2`는 3373, `phase75-improve3`는 3374, `ui-improve75`는 3372, `ui-improve75b`는 3375, `phase75-improve4`는 3376, `ui-improve75c`는 3377, `phase75-improve5`는 3378, `ui-improve75d`는 3379, `phase75-improve6`는 3380, `ui-improve75e`는 3381, `phase75-scenarios`는 3382, `ui-improve75f`는 3383을 쓴다(새 7.5 시험은 3384부터)(다른 시험과 동시에 돌리지 않는다). `phase75-unit`은 에뮬레이터가 필요 없다.

## 실행한 테스트
- 시작 기준: 새 에뮬레이터 전체 300/300 통과.
- 1차 후: INIT OK, 빌드 성공, `phase75-improve` 1/1, `ui-improve75` 35/35, 전체 회귀 301/301, 권한별 메뉴 `ui-roles55` 19/19.
- 2차 후: INIT OK, 빌드 성공, `phase75-unit` 4/4, `phase75-improve2` 1/1, `phase75-improve` 1/1, `ui-improve75` 47/47, 전체 회귀 306/306.
- 3차 후: INIT OK, 빌드 성공, `phase75-unit` 8/8, `phase75-improve3` 1/1, `ui-improve75b` 56/56, 전체 회귀 311/311.
- 4차 후: INIT OK, 빌드 성공, `phase75-unit` 12/12, `phase75-improve4` 1/1, `ui-improve75c` 75/75, `ui-improve75b` 56/56(표 스크롤 수정 후), 전체 회귀 316/316.
- 5차 후: INIT OK, 빌드 성공, `phase75-unit` 17/17, `phase75-improve5` 1/1, 결과물 렌더 `render-improve75` 102/102(`P75_SAMPLES=<폴더>`로 시험을 돌려 저장한 결과물 대상), `ui-improve75d` 69/69, 전체 회귀 322/322 통과.
- 6차 후: INIT OK, 빌드 성공, `phase75-unit` 21/21, `phase75-improve6` 1/1(역할 전수·직접 접근·백업 포함), `ui-improve75e` 49/49, 전체 회귀 327/327 통과(5차 322 + `phase75-unit` 4 + `phase75-improve6` 1).
- 7차 후: INIT OK, 빌드 성공, `phase75-unit` 21/21, `phase75-scenarios` 1/1(실무 시나리오 5종·백업 복원), 화면 `ui-improve75` 47/47·`75b` 56/56·`75c` 75/75·`75d` 69/69·`75e` 49/49·`75f` 21/21, 렌더 `render-improve75` 102/102, 전체 회귀 328/328 통과(6차 327 + `phase75-scenarios` 1). 75개 항목별 결과는 [시험 보고서](PHASE75_TEST_REPORT.md).

## 실패한 테스트·미해결 오류
- 없음(진행 기록 '오류 및 수정사항'은 모두 수정됨). 열린 제약은 [문제 목록](PHASE75_ISSUES.md).
- 제한: 실제 Gemini 비교·비서 AI 문장 정리 미시험(모의만), 비서 질문 해석은 낱말 규칙 범위만, 실기기(스마트폰) 사진 촬영 미시험. 우수사례 AI 추천 실제 품질 미시험, 사진 많은 결과물 ZIP의 운영 처리 시간·인쇄용 HTML 실제 인쇄 미확인.

## 구조 메모
- 개선 검토는 `inspect_improves`(위험부위 하나에 하나). 원래 점검(`inspections`)·사진(`inspect_photos`)은 바꾸지 않는다.
- 상태 문자열·판단 7종·비교 전 확인·AI 응답 정규화는 모두 `shared/improve.js`. 서버는 `server/improve.js`(`registerImproveRoutes`, `/api/improve/meta`·`/report`가 `/:id`보다 먼저 등록돼야 함).
- 업무 연동: `syncTask`가 `IMP_TO_ACTION` → `ACTION_TO_TASK`로 업무 상태를 맞춘다. 승인 전에는 업무를 '완료'로 바꾸지 않는다.
- 사진 처리 공용 함수(`useAuthImage, decodeImage, drawPrepared, toBlob, uploadXhr, PrepItem, PriorityBadge`)는 `client/src/pages/Inspect.jsx`에서 export.
- 2차: 상태 전환은 `IMP_NEXT`/`transitionError`(shared)만 고치면 서버·화면이 함께 바뀐다. 승인 대기·승인 완료는 승인 기능으로만, 재점검 결과는 `/recheck`로만 들어간다.
- 위험성 점수는 `shared/raSheet.js`의 `calcRow`를 그대로 쓴다(척도·등급 규칙을 따로 만들지 않음). 점수 효과는 `riskEffect`.
- 5차: 우수사례는 `imp_best`(개선 검토 하나에 하나). 승인·반려는 `/approve`·`/reject`로만, 상태 전환표는 `BEST_NEXT`(shared/improve5.js). 사내 공유 후 다른 사업장은 `/api/imp5/best/:id`·`/image`로만 보고(개인정보 확인 사진만), 원래 점검 사진 경로 권한은 그대로다.
- 결과물은 `buildOutput`(문서 모델: sections = lines·kpis·table·cases·slide) → `improve5render.js`의 `toPdf/toPptx/toHtml/toXlsx/compareJpg/zipOf`. 새 결과물은 문서 모델만 만들면 모든 형식이 나온다. 칸 배치는 `caseGrid`·`cellParts`·`fitBox`(shared)로 형식 간 같다.
- 교육자료 흐름은 `eduFlow`(shared) 한 곳. 퀴즈·웹툰 원고도 등록 기록으로만 만든다(AI 호출 없음).
- 6차: AI 비교 품질·비용·보안은 `server/improve6.js`(`/api/imp6/*`)와 `shared/improve6.js`. 최초 AI 결과는 `aiFirst`(비교 라우트가 처음 한 번만 씀), 담당자 수정은 `qa`(AI 결과·상태와 분리). 정확도 계산 기준은 `qaStats`·`EVAL_BASIS` 한 곳. 사용량 기능 이름은 `noteInspect({feature})`(새 AI 기능을 만들면 `FEATURES`에 추가), 다운로드는 `noteDownload`. 보안 점검 항목은 `SEC_ITEMS`, 규칙 검사는 `server/rules.js` 문구를 정규식으로 읽는다.

- 7차: 복원은 `INSPECT_BACKUP`(app.js) 9개 컬렉션을 `inspectRestorePlan`으로 계산해 지금 없는 문서만 되살린다(현재 문서는 건드리지 않음). 새 컬렉션을 만들면 이 목록에 넣는다. 위험지도 구역 집계 `zoneSummary`는 `linked === false`(위치 메모) 핀을 위험요인으로 세지 않는다.
