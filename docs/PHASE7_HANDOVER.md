# 7단계 인수인계

갱신 2026-12-25

| 항목 | 값 |
|---|---|
| 현재 브랜치 | `feature/phase7-ai-inspection` |
| 기준 커밋 | `2f146a2`(운영 main `285eb25` + 배포 기록 문서) |
| 최신 커밋 | `git log -1 origin/feature/phase7-ai-inspection`로 확인 |
| 미커밋 작업 | 이 문서 갱신 시점 기준 없음 |
| 마지막 완료 기능 | 5차 현장사진 교육·홍보자료 12종·외부 공개 승인·위험요인 찾기 모드·아차사고·양호사례·사례집(1~4차 포함) |
| 현재 개발 기능 | 6차 준비(7-Q·R·S 품질·비용·보안 마감). 1~5차 남은 항목은 TODO |
| 다음 개발 기능 | [계획](PHASE7_PLAN.md) 5절 6차(7-Q·R·S) — 비용은 공식 문서 확인 후 기록(모델명·무료 한도 하드코딩 금지), 백업 범위에 현장점검 컬렉션 포함 검토 |
| 다음 수정 대상 파일 | `server/inspect.js`·`inspect4.js`·`inspect5.js`, `server/ai3.js`(사용량), `server/backup*.js`(백업 범위), `shared/inspect*.js`, `client/src/pages/Inspect*.jsx`, `test/phase7-inspect.test.js`, `test/ui-inspect7.mjs` |
| 실행 명령 | 새 에뮬레이터 → `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test --test-concurrency=1 test/*.test.js` |
| 시험 결과 | 전체 299/299(새 에뮬레이터), 화면 `node test/ui-inspect7.mjs <폴더>`(빌드 후, 포트 3368) 80항목, 대량 모의 `node test/perf-inspect7.mjs <폴더>`(포트 3369) 31항목, 버튼 전수 407·권한 19·사용성 15 통과 |
| 미해결 오류 | 없음(7단계 기준) |
| 실제 AI 검증 | 하지 않음(운영 키·실제 사진 미사용). 모의 Gemini 서버로만 기능 검증 |
| 모의시험 범위 | 모의 Gemini(이미지 첨부 확인·응답 검증·혼잡 실패), 시험용 생성 이미지(실제 현장 사진 없음), 에뮬레이터 |
| 필요한 환경설정 | 없음(기존 `GEMINI_API_KEY` 사용). 운영 사용 시 관리자 설정에서 '현장 사진 AI 분석' 허용 필요 |
| 사용자 승인 필요 | main 병합·운영 배포, 실제 회사 사진의 외부 AI 전송, 대량 실사용 AI 시험 |
| 보류 | 6단계·6.5단계(가디언스 연동) — 기존 코드·문서 보존 |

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
