# 7단계 인수인계

갱신 2026-12-25(7차)

문서 17종: [계획](PHASE7_PLAN.md) · [요구사항](PHASE7_REQUIREMENTS.md) · [진행](PHASE7_PROGRESS.md) · [문제](PHASE7_ISSUES.md) · [구조](PHASE7_ARCHITECTURE.md) · [AI 분석](PHASE7_AI_ANALYSIS_GUIDE.md) · [개인정보](PHASE7_PRIVACY_GUIDE.md) · [AI 품질](PHASE7_AI_QUALITY_REPORT.md) · [시험](PHASE7_TEST_REPORT.md) · [결과물 품질](PHASE7_OUTPUT_QUALITY_REPORT.md) · [비용](PHASE7_COST_REPORT.md)([기준](PHASE7_COST.md)) · [성능](PHASE7_PERFORMANCE_REPORT.md) · [보안](PHASE7_SECURITY_REPORT.md) · [운영](PHASE7_OPERATION_GUIDE.md) · [배포](PHASE7_DEPLOYMENT_GUIDE.md) · 인수인계(이 문서) · [최종 보고](PHASE7_FINAL_REPORT.md)

| 항목 | 값 |
|---|---|
| 현재 브랜치 | `feature/phase7-ai-inspection` |
| 기준 커밋 | `2f146a2`(운영 main `285eb25` + 배포 기록 문서) |
| 최신 커밋 | `git log -1 origin/feature/phase7-ai-inspection`로 확인 |
| 미커밋 작업 | 이 문서 갱신 시점 기준 없음 |
| 마지막 완료 기능 | 7차(7-T) 통합 검증 — 75개 시나리오·회귀 시험·결과물 렌더·문서 17종·최종 보고, 임시저장·네트워크 복구·영상 구간·비슷한 장면 건너뛰기 |
| 현재 개발 기능 | 없음(7단계 운영 배포 완료, main `3dd581c`, 2026-12-25) |
| 다음 개발 기능 | 승인 시 main 병합·운영 배포([배포 안내](PHASE7_DEPLOYMENT_GUIDE.md)), 승인 시 실제 AI 표본 확인, 7.5단계 추천([최종 보고](PHASE7_FINAL_REPORT.md) 26절) |
| 다음 수정 대상 파일 | 배포 기록: `PROJECT_STATUS.md`·`CHANGELOG.md`. 남은 기능은 [문제 목록](PHASE7_ISSUES.md)·`TODO.md` |
| 실행 명령 | 새 에뮬레이터 → `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test --test-concurrency=1 test/*.test.js` |
| 시험 결과 | 전체 299/299 + `phase7-scenarios` 1/1(새 에뮬레이터), 화면 `node test/ui-inspect7.mjs <폴더>`(빌드 후, 포트 3368) 96항목, 렌더 `node test/render-inspect7.mjs <같은 폴더>` 21/21, 대량 모의 `node test/perf-inspect7.mjs <폴더>`(포트 3369) 31/31(1~100장), 버튼 전수 407·권한 19·사용성 15, 화면 순회 609/609(87경로×7해상도). 75개 시나리오는 [시험 보고](PHASE7_TEST_REPORT.md) |
| 미해결 오류 | 기능 오류 없음. 개발 서버 `MaxListenersExceededWarning` 경고(영향 낮음, I-11) |
| 실제 AI 검증 | 하지 않음(운영 키·실제 사진 미사용). 모의 Gemini 서버로만 기능 검증. 실제 휴대폰도 미검증 |
| 모의시험 범위 | 모의 Gemini(이미지 첨부 확인·응답 검증·혼잡 실패), 시험용 생성 이미지(실제 현장 사진 없음), 에뮬레이터 |
| 필요한 환경설정 | 없음(기존 `GEMINI_API_KEY` 사용). 운영 사용 시 관리자 설정에서 '현장 사진 AI 분석' 허용 필요 |
| 사용자 승인 필요 | main 병합·운영 배포, 실제 회사 사진의 외부 AI 전송, 대량 실사용 AI 시험 |
| 보류 | 6단계·6.5단계(가디언스 연동) — 기존 코드·문서 보존 |

## 7차 구조 메모(2026-12-25)
- 임시저장은 브라우저 IndexedDB `si-inspect-drafts`(키 `key`, 색인 `insId`)에 가림 전 1600px JPEG와 이름·설명·가림 영역을 둔다. 서버와 무관하며 7일 경과분은 불러올 때 지운다.
- 네트워크 복구: 업로드 실패 시 `navigator.onLine===false`면 `offline` 표시, `online` 이벤트에서 `uploadAllRef`로 다시 올린다.
- 영상 `extractFrames(file,{every,max,start,end,dedupe})` — dedupe는 후보를 최대 장수의 3배까지 보고 16×16 밝기 평균 차 6 미만을 건너뛴다.
- 시험: 보강 API는 `test/phase7-scenarios.test.js`(포트 3370), 결과물 렌더는 ui-inspect7 저장 폴더를 `render-inspect7.mjs`로.

## 6차 구조 메모(2026-12-25)
- 사진 분석 사용량은 `server/inspectQuota.js`(`meta/inspect_usage`). `aiJson`(server/ai3.js)에 `beforeCall`을 추가해 저장 결과·처리 중 결과를 못 쓸 때만, 즉 실제 호출 직전에 예약한다. 상대 서버에 전달되지 않은 오류(`notSent`)만 예약을 돌려준다.
- 한도에 걸려 AI로 보내지 않은 요청(429, 예약 전)은 사진을 '분석 실패'로 바꾸지 않고 이전 상태로 둔다. 실제 실패는 `failLog`(최근 10건)에 남고 재분석 성공 뒤에도 지우지 않는다.
- 6차 API는 `server/inspect6.js`(`registerInspect6Routes`)이며 5차보다 먼저 등록한다(`/api/inspect/estimate`·`cost`·`retention`이 `/:id`에 먹히지 않게). 사업장 계정은 기존 `GET /api/inspect/[\w]+` 허용으로 예상만 쓰고, 비용·보존기간은 관리자 전용(requireAdmin).
- 비용 추정 계산은 `shared/inspect6.js`(`costScenario`·`OPS_PER_PHOTO`). 쓰기·읽기 횟수는 코드 흐름을 센 대략값이므로 흐름을 바꾸면 이 값도 고친다. 단가는 설정 `inspect.prices`(관리자 입력)만 쓴다. 기준은 [비용 기준](PHASE7_COST.md).
- 보존기간 정리는 삭제 표시(`deletedAt`) 후 `retentionDays`가 지난 점검·사진·찾기 기록만 지운다. 실행 요청에 미리보기 건수를 그대로 보내야 하며(다르면 409) 파일 삭제가 하나라도 실패하면 기록을 지우지 않는다. 운영에서 실행하지 않았다(에뮬레이터 시험만).
- 백업: `extra.inspect`에 `inspections`·`inspect_photos`·`inspect_finds`(사진 파일 제외). 복원(`/api/admin/restore`)은 이 항목을 쓰지 않는다 — 복원 기능 확장은 별도 승인 범위.
- 대량 모의(`perf-inspect7.mjs`)는 한 관리자가 100장을 분석하므로 사용자별 한도를 0(없음)으로 두고 측정한다.

## 5차 구조 메모(2026-12-25)
- 5차 API는 `server/inspect5.js`(`registerInspect5Routes`)에 있고 `registerInspect4Routes`보다 먼저 등록한다(고정 경로 `/api/inspect/cases`가 `/api/inspect/:id`에 먹히지 않게). AI를 부르지 않는다. 출력 도구(PDF 글꼴·HTML 틀·Excel)는 `server/inspect4.js`에서 내보낸 것을 재사용한다
- 교육자료: `GET /api/inspect/:id/edu/:kind?format=&photos=&audience=`(8종). 포스터·카드뉴스·웹툰·캠페인은 `GET /api/inspect/:id/edu-links`가 주는 기존 홍보물 제작 주소로 연결. 사진은 `annotated(ph,'clean'|'report')`(가림 처리본)
- 공유 승인: `POST /api/inspect/:id/share {action: request|cancel|approve|reject}` → 점검 문서 `share`. 외부 공개본(`audience=external`)은 `share.state==='승인'`일 때만
- 위험요인 찾기: 공개 `GET /api/inspect/photos/:pid/find/reveal`(사진 상태 '사용자 검토 완료'만), 기록 `POST|GET /api/inspect/photos/:pid/find/sessions`(컬렉션 `inspect_finds`), 반영 `POST /api/inspect/find-sessions/:sid/promote`(점검 작성자, 반영하면 사진 검토 완료가 풀림). 맞춤 판정 `shared/inspect5.js` `matchPicks`(상자 여유 40/1000)
- 아차사고·양호사례: 자료 종류 `nearmiss`·`goodcase`(`shared/schema.js`, 사업장 범위). 전용 API `GET|POST /api/inspect/cases`, `POST /api/inspect/cases/:id/confirm`(본사), `GET /api/inspect/cases/book`(확정분만). 일반 자료 API로 저장해도 `server/app.js` `preSave`가 등록 시 검토 전 상태로 되돌리고 상태 변경 시 확인자·확인일을 기록
- 교육 PPT·홍보물 근거: `server/ppt.js` `sourceLines`에 두 종류 추가(확인 전 원인·후보 양호사례 제외), 화면 근거 종류 목록(`Ppt.jsx`·`Creative.jsx` `SRC_TYPES`)에도 추가
- 화면 배지 색은 `Badge`의 `cls`(green·red·blue·orange·gray)로 준다. 4차 화면에서 쓰던 `tone`은 적용되지 않던 값이라 5차에 `cls`로 고침

## 4차 구조 메모(2026-12-25)
- 4차 API는 `server/inspect4.js`(`registerInspect4Routes`)에 있고 `server/app.js`에서 `registerInspectRoutes`보다 먼저 등록한다(고정 경로 `/api/inspect/actions`·`/outputs/*`가 `/:id`보다 먼저 잡히도록).
- 위험요인 고유번호 `hid`: 근거 연결(`refs`)과 개선조치(업무 `inspectHid`)를 잇는 값. 다시 분석하면 새 `hid`가 생겨 이전 개선조치는 남지만 새 위험요인과 연결되지 않는다.
- 개선조치는 기존 업무(task)다. 처리상태 `actionState`(10종 저장, '기한 초과'는 계산)와 업무 상태 `status`를 함께 바꾼다(`ACTION_TO_TASK`). 사업장 계정 허용 경로는 `server/access.js` SITE_ALLOW.
- 결과물 생성 파일 렌더 확인: `P7_OUT=<폴더>`를 주고 `node --test test/phase7-inspect.test.js`를 실행하면 결과물이 폴더에 저장된다 → `pdftoppm -r 60 -png`, `soffice --headless --convert-to pdf`로 확인.
