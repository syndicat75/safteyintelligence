# 8.5단계 진행 기록

작업 브랜치 `feature/phase8.5-refine`. 기준점(복구 지점) main `dc48438`. 운영 미반영.

## 1차(2027-01-01 KST) — ④ 남은 🟠 정리: G1·L1·P1
### G1 법령 진행 단계 직접 지정
- `shared/watch8.js`: `lawStageManual`(저장된 지정값이 단계 목록 안일 때만), `validateLawStage`(지정 시 근거 필수, '신규 발표'·해제 제외), `lawStage`는 지정값 우선 → 없으면 이전 자동 분류. 목록 행에 `stageManual`·`stageNote`.
- `server/watch8.js`: `GET /api/cc8/law/:id`에 `stage`(현재·지정값·근거·지정자·시각·선택지·수정 가능 여부), 새 `PUT /api/cc8/law/:id/stage`(관리자·본사 담당자만, 법령 변경 자료만, 빈 값 = 해제). 지정값은 정의된 입력 항목이 아니라 `updateRecord(..., { extra })`로 저장하고 변경 이력(`law-stage`)을 직접 남김(입력 정리 `sanitize`가 모르는 필드를 버리므로).
- `client/src/pages/Command8Tabs3.jsx`: 법령 상세의 '진행 단계' 지정 칸(`cc8-lawstage`), 목록 단계 칸에 '(담당자 지정)'.
### L1 업무지시 제출 첨부 묶음·담당자별 통계
- `shared/plan8.js`: 행에 `assignee`(업무 담당자)·`fileCount`(제출 판에 연결된 파일 수), `orderAssigneeStats`(담당자별 사업장 업무·완료·검토 대기·미제출·기한 초과·지시 수·완료율 — '해당 없음' 제외, 분모 0이면 완료율 표시 안 함, 미지정은 '담당자 미지정'으로 마지막).
- `server/plan8.js`: 목록·상세에 `byAssignee`(이름만, 이메일 없음), 처리현황 Excel에 '업무 담당자'·'첨부 수' 열과 '담당자별' 시트, 새 `GET /api/cc8/orders/:id/files`(사업장 업무 첨부 목록 — 저장 경로 제외, 제출 판 표시), 새 `POST /api/cc8/orders/:id/files/zip`(전체 또는 선택 파일, 지시 밖 파일 403, 원본 합계 4MB 초과 413, 폴더 `사업장_관리번호/제출N판_파일명`, 처리현황 Excel 포함). 본사 관제 화면이므로 사업장 계정은 403(기존 지시 목록과 같음).
- `server/app.js`: 묶음 요청은 자료를 바꾸지 않으므로 `READ_POST`에 추가(계산 캐시 유지).
- `client/src/pages/Command8Tabs4.jsx`: 목록·상세 '담당자별 처리현황' 표, 상세 '담당자' 열, '제출 첨부 묶음' 상자(사업장 선택·크기 표시·초과 안내).
### P1 내 화면 구성 간 위젯 섞기
- `shared/my8.js`: `mixableFor(role, preset)` — 역할이 고를 수 있는 다른 구성의 위젯(관리자 전용 위젯은 관리자만, 사업장 계정·조회 전용은 구성이 하나라 없음), `MY8_EXTRA_MAX = 8`, 설정 검증이 허용 밖 위젯을 버리고 상한 초과는 거부, `arrangeWidgets(preset, cfg, role)`이 추가 위젯을 붙이고 `extra: true` 표시(역할 없이 부르면 이전과 같음).
- `server/insight8.js`: 설정 조회에 구성별 `mixable`·`extraMax`, 내 화면 응답에 역할 반영.
- `client/src/pages/Command8Tabs5.jsx`: 설정 편집에 '다른 구성 위젯 추가' 선택·빼기 버튼, '(다른 구성)' 표시.
### 시험
- 새 시험: `test/phase85-unit.test.js`(에뮬레이터 불필요, 3건), `test/phase85-cc.test.js`(포트 3399 — 단계 지정 권한·근거·이력·해제, 첨부 목록·묶음·선택·지시 밖 파일·사업장 계정, 담당자별 통계·Excel, 위젯 섞기 권한·상한·표시), 화면 `node test/ui-refine85.mjs <폴더>`(빌드 후, 포트 3400) 23항목.
- 날짜 의존 시험 결함 수정(코드 오류 아님): `test/phase8-cc2.test.js`·`test/phase8-t.test.js`의 목표 실적 확인이 1~2일 전·12일 전 자료를 만들고 '올해 누적' 목표를 오늘 연도로 만들어, 1월 초에 실행하면 자료가 지난해라 범위 밖이 되어 실패했다(main 코드에서도 같은 실패 확인). 목표 연도를 시험 자료가 속한 해로 정하고 조회에 `year`를 넘김. 월별 목표 조회 확인은 빈 목록으로 통과하지 않게 '1건 이상'을 더함(검증 기준 완화 없음).
- 결과: 전체 365/365(새 에뮬레이터, 8단계 361 + 8.5 4), 화면 `ui-refine85` 23·`ui-command8b` 53·`ui-command8c` 45·`ui-command8d` 39·`ui-command8e` 53·`ui-command8g` 30항목(합계 243), INIT OK, 빌드 통과.
- 남은 것: 좁은 화면(390px) 법령 목록의 단계 칸이 '(담당자 지정)' 표시로 세로로 길어짐(가로 넘침은 없음, 2차에 표시 줄이기 검토). 첨부 묶음은 원본 4MB 한도(Vercel 응답 크기) — 큰 지시는 사업장별로 받음.

## 다음(2차) — ② 속도
- 메인 대시보드 서버 사전 집계, 사업장 상세 점검 조회를 사업장별 색인으로(권한 판정 함께). 시험 포트는 3401부터.
