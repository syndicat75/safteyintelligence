# 5.5단계 인수인계

갱신 2026-12-25 (7차 55-T 완료 — 5.5단계 개발 종료, A~S 운영 배포 완료)

## 1. 위치
| 항목 | 값 |
|---|---|
| 현재 브랜치 | `feature/phase5.5-quality` |
| 기준 커밋(5.5 시작·직전 운영) | `e70ab8d` |
| 운영 main | `285eb25`(5.5 A~S `584ebbc` + 55-T 시험·문서 + 자동 분석 혼잡 대응, 2026-12-25 사용자 승인 배포) |
| 최신 작업 커밋 | `git log -1 origin/feature/phase5.5-quality`로 확인(55-T 시험·문서) |
| 미커밋 변경 | 없음(55-T 커밋·push 후) |
| 운영 반영 | 55-T는 시험 파일·문서만 → 운영 재배포 불필요. 운영 보안 규칙 변경 없음 |

## 2. 진행 상태
- 마지막 완료 작업: 7차 55-T 통합 시험 60항목(자동 297/297, 화면 17종 1,477항목, 렌더 45, 성능 모의) — [시험 보고](PHASE55_TEST_REPORT.md), [최종 보고](PHASE55_FINAL_REPORT.md), [배포 안내](PHASE55_DEPLOYMENT_GUIDE.md).
- 진행 중 작업: 없음.
- 다음 작업(6단계 후보): [최종 보고](PHASE55_FINAL_REPORT.md) 27절. 운영 로그인 조회 확인은 2026-12-25 완료(16항목, 재잠금). 운영 AI 대기열 연속 실패는 Gemini 503 혼잡 반복으로 확인(모델 인식 정상, 대기 537건). 자동 분석 대체 모델 개선은 2026-12-25 운영 배포(main `285eb25`) — 다음 정기 실행 후 효과 확인 필요(TODO).
- 다음 수정 대상 파일(6단계 시작 시): 가디언스 `server/guardians.js`·`shared/guardians.js`, 첫 화면 분할 `server/app.js`(`/api/bootstrap`)·`client/src/store.jsx`.
- 마지막 완료 작업: 6차 55-S(전체 296/296). 다음은 55-T 통합 시험 60항목·문서 마감·최종 보고.
- 그 전: 5차 55-R(294/294, 화면 `ui-recovery55` 10/10)
- 그 전: 5차 55-Q(292/292)
- 그 전: 5차 55-P(전체 291/291, 성능 보고 `PHASE55_PERFORMANCE_REPORT.md`). 다음은 55-Q 보안·55-R 백업.
- 그 전 작업: 4차 55-O 일반회원(`shared/personal.js`, `server/members.js`, `client/src/pages/Member.jsx`, 전체 288/288, `ui-member` 34/34). 다음은 5차 55-P·Q·R.
- 그 전 작업: 4차 55-N 사용성(`client/src/ux.js`, `components/ScreenHelp.jsx`, `test/ui-usability55.mjs`, 화면 점검 11종 통과). 다음은 55-O.
- 그 전 작업: 4차 55-M 업무 자료함(`shared/bundle.js`·`server/bundle.js`·`client/src/pages/TaskBundle.jsx`, 화면 시험 `test/ui-bundle55.mjs`, 전체 시험 284/284). 다음은 55-N.
- 그 전 작업: 3차 55-L 문서 검토·교정(`shared/docReview.js`·`server/docReview.js`·`client/src/pages/DocReview.jsx`, 화면 시험 `test/ui-docreview55.mjs`, 전체 시험 280/280, 화면 점검 9종 통과). 다음은 4차 55-M.
- 그 전 작업: 3차 55-K 경영진 보고(`shared/execreport.js`·`server/execreport.js`·`client/src/pages/ExecReport.jsx`, 화면 시험 `test/ui-exec55.mjs`, 전체 시험 273/273). 기존 화면 시험 7종은 55-K 뒤 미실행.
- 그 전 작업: 3차 55-J 홍보물 제작 확대(8종, `shared/creative.js`·`server/creative.js`·`client/src/pages/Creative.jsx`, 화면 시험 `test/ui-creative55.mjs`). 내용은 [진행 기록](PHASE55_PROGRESS.md) 55-J 절을 보세요.
- 그 전 작업: 3차 55-I 교육 PPT·교안·자막 품질(한 커밋).
  - 공통 규칙:
    - `shared/ppt.js`: 구성 요소 29종(기존 22 유지), 표준 17종 `PPT_STANDARD`, 글꼴 `PPT_FONTS`, 흐름도·비교 배치, 상자 위치 `slideBoxes`.
    - `shared/eduScript.js`(새): 난이도, 목차 대조, 정답 및 해설, 대본, 내레이션.
    - `shared/srt.js`(새): SRT 읽기·쓰기·검사·규칙 교정·AI 교정 받아들이기 판단.
  - 서버:
    - `server/ppt.js`: 검사 추가, 그림 비율, 인쇄용 PDF, `PDF_FONT_OPTS`.
    - `server/eduTools.js`(새): 교안·자막·문장 다듬기 API.
  - 화면: `client/src/pages/Ppt.jsx`(마법사·편집·교안 탭), `client/src/pages/Srt.jsx`(새, `/ppt/srt`).
  - PDF 숫자 표시(I-32) 수정은 경영진 보고 PDF(`server/execreport.js`)에도 적용했습니다. PDF를 새로 만드는 코드는 `PDF_FONT_OPTS`로 글꼴을 넣으세요.
- 이전 완료 작업: 3차 55-H 위험성평가서 작성 품질(한 커밋).
  - 공통 규칙: `shared/raSheet.js`(작업 유형 10종·상세 열·AI 초안 행 정리·사내 기본 기준 정리), `shared/raReview.js`(새: 품질검토 12종·감소대책 후보 — `schema.js`가 불러오면 순환 참조가 되므로 따로 둠).
  - 서버: `server/raSheet.js`(새: `POST /api/ra/:id/ai-rows` AI 행 초안·저장 안 함, `GET /api/ra/:id/export` Excel·PPTX). `server/app.js`는 라우트 등록·작업 유형 값 검사·`raDefaults` 정리만.
  - 화면: `client/src/pages/RaSheet.jsx`(위험성평가 상세 작업표 카드, AI 행 초안 창 `RaAiModal`).
  - 인정심사 준비 비교(`shared/certReadiness.js`)도 품질검토 12종으로 셈 — 배포하면 '작업표 평가(검토 의견)' 수가 늘 수 있음(자료 변경 없음, 사용자에게 알릴 것).
- 2차까지 완료 작업: 55-F 계정별 AI 업무 기억(`shared/workMemory.js`, `server/memory.js`), 55-G 업무 후속관리(`shared/followup.js`, `server/followup.js`, `/tasks/followup`), I-20 설정 저장 결함 수정.
- 다음 작업: 55-L 문서 검토·교정(지시서 5.5-L) → 4차 M/N/O.
- 다음 수정 대상 파일(예상): 사내 문서 검토(`server/app.js`의 문서 라우트와 관련 `server/`·`shared/` 문서 모듈).
- 날짜 비교 주의: 저장 시각은 UTC라서 KST 날짜와 비교할 때 변환이 필요합니다(I-38). 전체 시험은 KST 00~09시에도 통과해야 합니다.
- PPTX 압축 주의(I-24): pptxgenjs의 `write({ outputType: 'nodebuffer' })`는 압축 옵션을 무시합니다. `server/ppt.js`·`server/execreport.js`도 `Buffer.from(await p.stream({ compression: true }))`로 바꾸고 기존 시험(슬라이드 XML·selftest)으로 확인하세요.
- 렌더 점검 방법: `soffice --headless --convert-to pdf` 후 `pdftoppm -png`. 이 환경에는 Noto Sans KR이 없어 대체 글꼴로 렌더됩니다(대체 글꼴이 더 넓어 넘침 확인에는 더 엄격). 결과는 [출력물 품질 보고서](PHASE55_OUTPUT_QUALITY_REPORT.md)에 기록합니다.
- 브라우저 내려받기 시험 주의: 이 컨테이너의 headless Chromium은 로캘이 없으면 한글 파일 이름을 'download'로 바꿉니다. 시험 브라우저를 `LANG=C.UTF-8`로 띄우세요(`test/ui-ra55.mjs` 참고). 실제 사용자 브라우저와는 무관합니다.
- 업무 중복 등록 방지 주의: 처리 중인 같은 업무(제목·사업장·상위 업무·기한)를 다시 만들면 409입니다. 시험·자동 생성 코드에서 같은 제목 업무를 여러 번 만들 때는 `force: true`를 주거나 제목을 다르게 하세요.
- 1차에서 추가한 점검 도구(모두 에뮬레이터 자료를 지움):
  - `test/ui-buttons55.mjs` 버튼 전수(약 15분)
  - `test/ui-flows55.mjs` 기능 흐름 7단계(약 3분, `ONLY=<이름 정규식>`으로 일부만, `LAPS=1`로 구간 시간)
  - `test/ui-roles55.mjs` 권한별 메뉴·화면 안 링크(약 8분)
  - `test/ui-followup55.mjs` 업무 후속관리 화면(약 1분, 2차 추가)
  - `test/ui-ra55.mjs` 위험성평가 작업표 화면(약 30초, 3차 추가 — 내려받은 Excel·PPTX 내용까지 확인)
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
```bash
node test/ui-ra55.mjs <캡처 폴더>
```
- 화면·생성 파일 스크립트(`ui-*.mjs`, `render5.mjs`)는 에뮬레이터 자료를 지웁니다. 전체 시험·다른 화면 스크립트와 동시에 실행하지 마세요.

## 4. 시험 결과(7차 55-T, 2026-12-25, 새 에뮬레이터)
| 시험 | 결과 |
|---|---|
| 전체 자동 시험 | 296/296 + `phase55-t` 1/1 = 297 |
| 화면 17종 | 버튼 392, 흐름 105, 권한 19, 후속관리 49, 위험성평가 36, 교육 56, 홍보물 41, 경영진 보고 22, 문서 검토 17, 자료함 15, 사용성 15, 복구 10, 회원 34, 사내 72, 캘린더 6, 사고 보완 14, 해상도 574 — 전부 통과 |
| 렌더 | `render55i` 45/45(PNG 126장), `render5` 파일 7종 |
| 빌드·INIT | 통과(번들 `index-BLR2sWbE.js`) |

### 3차 55-J 완료 시점(과거 기록)
| 시험 | 결과 |
|---|---|
| 전체 시험 | 268/268 통과(최종 코드, KST 01시대 실행) |
| 화면 점검 | 7종 모두 통과 — 버튼 전수 389/389(96경로, 802개 누름, 반응 없음 0), 기능 흐름 105/105, 권한 19/19, 후속관리 49/49, 위험성평가 36/36, 교육 56/56, 홍보물 41/41 |

### 3차 55-I 완료 시점
| 시험 | 결과 |
|---|---|
| 전체 시험 | 261/261 |
| 버튼 전수 점검 | 389/389(96경로, 799개 누름) |
| 기능 흐름 7단계 | 105/105 |
| 권한별 메뉴·링크 | 19/19 |
| 업무 후속관리 | 49/49 |
| 위험성평가 작업표 화면 | 36/36 |
| 교육 PPT·자막 화면 `test/ui-edu55.mjs` | 56/56 |
| 교육 PPT 렌더 점검 `test/render55i.mjs` | 45/45 |
| 서버 초기화 검사·빌드 | 통과 |

### 3차 55-H 완료 시점
| 시험 | 결과 |
|---|---|
| 전체 시험 | 250/250(새 에뮬레이터, 커밋 직전 재실행) |
| 버튼 전수 점검 | 386/386(95경로, 792개 누름) |
| 기능 흐름 7단계 | 105/105 |
| 권한별 메뉴·링크 | 19/19 |
| 위험성평가 작업표 화면 | 36/36(해상도 7종·권한 포함) |
| 서버 초기화 검사·빌드 | 통과 |

2차 완료 시점: 전체 239/239, 버튼 386/386, 기능 흐름 105/105, 권한별 19/19, 업무 후속관리 49/49. 1차 완료 시점: 전체 205/205, 버튼 376/376, 기능 흐름 105/105, 권한별 19/19, 회원 화면 27/27, 사내 화면 72/72.

## 5. 미해결 오류·외부 설정·사용자 확인
- 미해결 오류: 없음. 미구현·보완 항목은 [문제 목록](PHASE55_ISSUES.md) 3절에 차수와 함께 기록(G-01~G-03 처리 완료).
- 외부 설정 필요: 가디언스 수신 함수·공유 비밀키, 모바일 웹 푸시 키, 외부 그림 생성 서비스(모두 승인 필요).
- 사용자 확인 필요: main 병합·운영 배포(5.5 최종 후), 운영 자동화 규칙 켜기(반복업무 템플릿 규칙 포함 — 꺼진 상태로만 만들어짐).
- 확인하지 못한 것(⚪): 실제 Gemini 응답(업무 기억을 쓴 답변 포함), 공식 원문 대조, 운영 수집처 실제 응답.
- 참고: 메뉴 숨김은 화면 정리이며 권한 검사는 서버(`server/access.js`)가 그대로 합니다.
- 배포 시 알릴 것(55-H): 위험성평가 품질검토가 6종에서 12종으로 늘어, 같은 평가표라도 인정심사 준비 비교의 '작업표 평가(검토 의견)' 건수가 늘어날 수 있습니다(운영 자료는 바뀌지 않음, 화면 계산만 달라짐).
- 확인하지 못한 것(55-H, ⚪): 위험성평가 작업표 PPTX·Excel을 Microsoft Office에서 직접 열기(이 환경에 없음). LibreOffice 변환으로 행 높이·인쇄 너비·칸 잘림 안내만 확인했습니다.
- 확인하지 못한 것(55-I, ⚪):
  - 교육 PPT를 Microsoft PowerPoint에서 직접 열기.
  - Noto Sans KR이 없는 PC에서 보이는 모습(G-10).
  - 실제 Gemini 자막 교정·문장 다듬기 품질.
  - 인쇄물 실물.
- 사용자 확인 필요(G-09): 회사가 쓰던 고유 양식 Excel(칸 위치가 다른 파일)에 그대로 채워 넣는 기능은 없습니다. 양식 파일 칸 대응표를 정해 주시면 만들 수 있습니다(5.5 범위 밖으로 기록).
