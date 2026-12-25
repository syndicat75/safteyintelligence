# 7단계 인수인계

갱신 2026-12-25

| 항목 | 값 |
|---|---|
| 현재 브랜치 | `feature/phase7-ai-inspection` |
| 기준 커밋 | `2f146a2`(운영 main `285eb25` + 배포 기록 문서) |
| 최신 커밋 | `git log -1 origin/feature/phase7-ai-inspection`로 확인 |
| 미커밋 작업 | 이 문서 갱신 시점 기준 없음 |
| 마지막 완료 기능 | 4차 근거 연결·위험성평가 초안·결과물 10종·개선조치 업무(1~3차 포함) |
| 현재 개발 기능 | 5차 준비(7-N 교육·홍보 연계, 7-O 아차사고·양호사례). 1~4차 남은 항목은 TODO |
| 다음 개발 기능 | [계획](PHASE7_PLAN.md) 5절 5차(7-N·O) |
| 다음 수정 대상 파일 | `server/inspect.js`·`server/inspect4.js`, `shared/inspect.js`·`shared/inspect4.js`, `client/src/pages/Inspect.jsx`·`Inspect4.jsx`, `test/phase7-inspect.test.js`, `test/ui-inspect7.mjs` |
| 실행 명령 | 새 에뮬레이터 → `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test --test-concurrency=1 test/*.test.js` |
| 시험 결과 | 전체 299/299(새 에뮬레이터), 화면 `node test/ui-inspect7.mjs <폴더>`(빌드 후, 포트 3368) 67항목, 대량 모의 `node test/perf-inspect7.mjs <폴더>`(포트 3369) 31항목, 버튼 전수 404·권한 19·사용성 15 통과 |
| 미해결 오류 | 없음(7단계 기준) |
| 실제 AI 검증 | 하지 않음(운영 키·실제 사진 미사용). 모의 Gemini 서버로만 기능 검증 |
| 모의시험 범위 | 모의 Gemini(이미지 첨부 확인·응답 검증·혼잡 실패), 시험용 생성 이미지(실제 현장 사진 없음), 에뮬레이터 |
| 필요한 환경설정 | 없음(기존 `GEMINI_API_KEY` 사용). 운영 사용 시 관리자 설정에서 '현장 사진 AI 분석' 허용 필요 |
| 사용자 승인 필요 | main 병합·운영 배포, 실제 회사 사진의 외부 AI 전송, 대량 실사용 AI 시험 |
| 보류 | 6단계·6.5단계(가디언스 연동) — 기존 코드·문서 보존 |

## 4차 구조 메모(2026-12-25)
- 4차 API는 `server/inspect4.js`(`registerInspect4Routes`)에 있고 `server/app.js`에서 `registerInspectRoutes`보다 먼저 등록한다(고정 경로 `/api/inspect/actions`·`/outputs/*`가 `/:id`보다 먼저 잡히도록).
- 위험요인 고유번호 `hid`: 근거 연결(`refs`)과 개선조치(업무 `inspectHid`)를 잇는 값. 다시 분석하면 새 `hid`가 생겨 이전 개선조치는 남지만 새 위험요인과 연결되지 않는다.
- 개선조치는 기존 업무(task)다. 처리상태 `actionState`(10종 저장, '기한 초과'는 계산)와 업무 상태 `status`를 함께 바꾼다(`ACTION_TO_TASK`). 사업장 계정 허용 경로는 `server/access.js` SITE_ALLOW.
- 결과물 생성 파일 렌더 확인: `P7_OUT=<폴더>`를 주고 `node --test test/phase7-inspect.test.js`를 실행하면 결과물이 폴더에 저장된다 → `pdftoppm -r 60 -png`, `soffice --headless --convert-to pdf`로 확인.
