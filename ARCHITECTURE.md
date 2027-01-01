# ARCHITECTURE — 시스템 구조

- 55-N 사용성: `client/src/ux.js`(저장 전 경고·목록 조건/스크롤 복귀·최근 본 자료, 브라우저 저장), `components/ScreenHelp.jsx`(화면 도움말·처음 안내).
- 55-O 일반회원: `shared/personal.js`(피드 거르기·새 자료 1일·추천 키워드·AI 남은 횟수), `server/members.js`의 맞춤정보·읽지 않은 자료 조건을 서버에서 적용(I-47).
- 55-P 비용·성능: `server/ai3.js` 같은 AI 요청 동시 처리 1회(진행 중 요청 공유), `shared/automation.js`·`server/automation.js` 자동화 하루 실행 상한 `maxRunsPerDay`(기본 5, 최대 24, 넘으면 429), `server/app.js` `sendLarge`(100KB 넘는 JSON을 gzip, `/api/bootstrap`).
- 55-Q 보안: `server/users.js` 사내 계정 권한 변경 이력(`user_admin_log`, 비밀번호 값 없음) + `GET /api/users/log`(관리자). 역할별 접근 전수 시험 `test/phase55-security.test.js`.
- 55-R 장애·복구: `shared/incidents.js`(실패 묶음·연속 3회 경고), `server/diag.js` `GET /api/system/incidents`(관리자). 복원 직전 자동 백업(`before-restore-`, 실패 시 복원 중단), 백업에 자동화 규칙 포함(복원 시 꺼짐). 화면: 업로드 끊김 즉시 안내·1분 재시도 한도(`client/src/firebase.js`), 여러 파일 중 일부 실패 시 성공분 등록(`Panels.jsx`), 닫기 직전 임시 저장(`RecordForm.jsx`).
- 55-S 가디언스: `shared/guardians.js` `GX_REQUIRED`·`missingRequired`(유형별 필수 항목), `server/guardians.js` 보내기 직전 사업장 매핑 재확인(미매핑이면 보내지 않음)·연결 실패/시간 초과 한국어 원인. 규격은 `docs/PHASE6_GUARDIANS_REQUIREMENTS.md`.
## 8단계 안전보건 종합상황실(2026-12-26~, feature/phase8-command-center)
- `shared/command8.js`: 공통 집계기준(`CC_BASIS`·`resolveStatsScope`·`basisList`)과 종합현황(`ccOverview`)·사업장별 미처리(`siteBoard`). 카드 계산은 `shared/dashboard.js`를 재사용해 대시보드와 같은 수치. 화면 `store.jsx`도 예시 자료 범위에 같은 함수를 쓴다.
- `server/command8.js`: `GET /api/cc8/overview`·`/api/cc8/sites`. `canSee`로 볼 수 있는 자료만 집계, 사업장 계정은 자기 사업장 강제(다른 사업장 404). 메모리 캐시(최대 200, 키 = 사용자·권한·사업장·기간·자료/설정/사용자 버전). 새 컬렉션·새 설정 키 없음.
- 2차 API: `GET /api/cc8/site/:id`·`trends`·`inspect`·`brief`(분량 `len=1|3|full`), `PUT /api/cc8/brief/:id`(상태 6종), `GET·POST /api/cc8/goals`, `PUT·DELETE /api/cc8/goals/:id`, `GET /api/cc8/goal-meta`. 목표 등록·수정은 관리자·본사 담당자만.
- 2차 저장소: Firestore `cc8_goals`(목표·변경 이력 `revisions`, 삭제는 `deletedAt` 표시. 서버 전용·기본 거부 규칙, 백업 `extra.inspect.cc8_goals`), `users/{uid}/cc8/brief`(브리핑 상태 최근 500건·범위별 하루 순서 기록 10개). 목표 실적은 저장하지 않고 조회할 때 `shared/kpi8.js`로 계산.
- 3차: `shared/watch8.js`(조기경보·법령 관제·재해 분석·위험성평가 현황·교육 규칙, AI 없음)·`server/watch8.js`: `GET /api/cc8/alerts`, `PUT /api/cc8/alerts/:key`(처리상태 5종, 해제 시 근거 목록 저장 → 새 근거만 재알림), `POST /api/cc8/alerts/manual`(긴급 직접 등록), `GET·PUT /api/cc8/alert-rules`(관리자, 설정 `cc8Alert`), `GET /api/cc8/law`·`law/:id`, `GET /api/cc8/incidents`, `GET /api/cc8/ra`, `GET·POST /api/cc8/edu`, `PUT·DELETE /api/cc8/edu/:id`, `PUT /api/cc8/edu/:id/held`, `GET /api/cc8/edu/candidates`. 저장소 `cc8_alerts`(처리상태·직접 등록)·`cc8_edu`(교육계획·실시 기록·이력), 서버 전용·백업 포함. 경보는 조회할 때 계산(현장점검은 `server/improve4.js` `priorityData` 재사용).
- 4차: `shared/plan8.js`(연간 계획 회차·상태·계획 대비 실적·다음 연도 초안, 업무지시 상태 10종·문서 초안 — 규칙, AI 없음)·`server/plan8.js`: `GET·POST /api/cc8/plan`, `PUT·DELETE /api/cc8/plan/:id`(일정 변경 시 연결 업무 `planRef` 기한 이동), `PUT /api/cc8/plan/:id/occ`·`confirm-cycle`(관리자), `POST /api/cc8/plan/:id/task`, `GET /api/cc8/plan/compare`, `POST /api/cc8/plan/next-year`, `GET /api/cc8/orders`·`/:id`·`/:id/xlsx`·`/:id/report`, `PUT /api/cc8/orders/:id/due`, `POST /api/cc8/orders/:id/review-all`·`/draft`(본사만). 저장 `cc8_plan`(서버 전용, 백업 `extra.inspect.cc8_plan`). `server/report8.js`: 경영진 보고 종합상황실 항목(`cc_goals`~`cc_nextplan`).
- 5차: `shared/insight8.js`(인사이트 12종·중복 키·확인상태)·`shared/ask8.js`(질문 해석·조회 12종)·`shared/my8.js`(위젯·역할 구성·개인 설정 검증·모니터 화면·공개 모드 `publicSafe`) — 규칙, AI 없음. `server/insight8.js`: `GET /api/cc8/insights`, `PUT /api/cc8/insights/:key`(선택 7종, 조회 전용 403), `GET /api/cc8/ask/catalog`, `POST /api/cc8/ask`(읽기 전용), `GET /api/cc8/ask/xlsx`, `GET /api/cc8/my`, `GET·PUT·DELETE /api/cc8/my/prefs`, `GET /api/cc8/monitor?public=1|0`(공개 모드 기본, 60초 메모리 캐시). 저장소 Firestore `cc8_insights`(문서 id `범위|키`, 확인상태·근거 목록·연결 업무·이력 30건)·`cc8_prefs`(사용자별 문서) — 서버 전용·기본 거부 규칙, 백업 `extra.inspect`
- 6차: `shared/diag8.js`(화면별 값 비교·자료 누락 8종)·`server/diag8.js`: `GET /api/cc8/diag`(관리자·본사, 읽기 전용 — 같은 조건 수치를 대시보드·종합상황실·사업장별·목표 지표·대형 모니터·법령 관제·현장점검 집계 경로로 비교). 계산 캐시 `server/command8.js` `calcCached`(키 = 사용자·역할·사업장 범위·기준일·`stateStamp`의 rev·설정·사용자 판·쓰기 순번, 60초, 최대 300) — 인사이트·질문·내 화면·`inspectSummaryC`·`priorityDataC`. 쓰기 순번은 `server/app.js`가 GET이 아닌 `/api` 요청 시작·끝에 올림(`READ_POST` 제외). 시험용 `CC8_NOCACHE=1`
- 8.5단계 1차: `PUT /api/cc8/law/:id/stage`(법령 단계 직접 지정, 관리자·본사), `GET /api/cc8/orders/:id/files`·`POST /api/cc8/orders/:id/files/zip`(제출 첨부 묶음, 4MB, `READ_POST`), 업무지시 목록·상세 `byAssignee`, 내 화면 설정 `widgets.<구성>.extra`(`shared/my8.js` `mixableFor`).
- 8.5단계 2차: `GET /api/cc8/dash`(메인 대시보드 상단 서버 집계 — `shared/dashboard.js` 같은 규칙, 자료는 `{$r: id}` 번호만, 계산 캐시, 사업장 계정 허용), 화면 `DashTop.jsx`는 서버 값을 쓰고 실패·1.5초 초과·브라우저에 없는 자료면 브라우저 계산. `server/improve3.js` 사업장 하나 조회는 사업장별 색인(`inspections.site in [n, 'n']`, 개선 `insId in`, 설비 `linkedIns array-contains-any`, 30개씩, 문서 번호 순 — 전체 읽기와 같은 결과).
- 화면 `/command`(`client/src/pages/Command8.jsx`, 탭은 `Command8Tabs.jsx`·`Command8Tabs3.jsx`·`Command8Tabs4.jsx`(오늘의 업무 안 하위 보기 `w=plan|orders|insight|ask`)·`Command8Tabs6.jsx`(집계 점검)·`Command8Tabs5.jsx`(인사이트·데이터 질문·내 화면·대형 모니터 `/command/monitor`), 탭 9종, `?tab=`). 기존 `/` 대시보드는 유지. 상세는 [8단계 진행 기록](docs/PHASE8_PROGRESS.md).

- 7차: 통합 시험(`test/phase8-t.test.js` 시나리오, `test/ui-command8g.mjs` 화면, `test/render8.mjs` 결과물 렌더). `Command8.css`는 전역 테마 변수만 쓴다(다크 모드). 8단계 구조 요약은 [8단계 구조](docs/PHASE8_ARCHITECTURE.md)

## 5.5단계 추가 구조(2026-12-25 운영 반영, main `584ebbc`)
- 자동 분석 혼잡 대응(2026-12-25 운영 반영, main `285eb25`): Gemini 혼잡(500·503) 시 허용 목록(무료 Flash 계열, 관리자 설정 `aiAllowedModels`) 안의 다른 모델로 1회만 다시 요청(`server/ai.js` runGemini). 유료·Pro·preview 모델 제외, 사용량 한도(429)는 대체하지 않음. 혼잡으로 처리되지 않은 요청은 하루·월간 자동 분석 한도에서 돌려줌(`server/aiQuota.js` releaseGeneration, 대기열·영향 분석 자동 실행). 혼잡 실패는 재시도 횟수(aiTries)에 넣지 않음(기존과 같음). 시험 `test/phase55-aifallback.test.js`.
- 규칙 모듈(`shared/`, AI 호출 없음):
  - `menuAccess`(권한별 메뉴·화면 안 링크 노출 기준, 1차), `evidence`(문장별 근거 상태 7종·법령 표시 항목, 55-D), `aiAvailable`(AI 한도 막힘 시 다음 사용 가능 시각, 한국시간)
  - `collectDiag`(수집처별 진단 12개 항목·누락 가능성·중복률·중점 기관, 55-E)
  - `workMemory`(업무 기억 13종·저장 거절 규칙·질문별 활용 기억·이어서 질문, 55-F)
  - `followup`(업무 상태 11종 표시·자동 분류·우선순위 점수·월간 이월·효과 확인·완료 후 정보·중복 판단·관리번호 추출·반복업무 템플릿 8종, 55-G)
  - `eduScript`(교육 난이도 3종·글자량·목차 대조·정답 및 해설·강사 대본·내레이션, 55-I), `srt`(SRT 읽기·쓰기·검사·규칙 교정·AI 교정 받아들이기 판단 — 순번·타임코드·줄바꿈 방식 유지, 55-I). `ppt.js`에 구성 요소 29종·표준 17종(`PPT_STANDARD`)·글꼴(`PPT_FONTS`)·흐름도/비교 배치·상자 위치(`slideBoxes`) 추가(55-I)
  - `raReview`(위험성평가 품질검토 12종·규칙 기반 감소대책 후보, 55-H). `raSheet.js`에 작업 유형 10종(`RA_KINDS`)·상세 열·사내 기본 기준 정리(`cleanRaDefaults`)·AI 초안 행 정리(`cleanAiRows`)·연결 자료 맥락(`raContext`) 추가. `raReview.js`는 `schema.js`가 불러오지 않음(순환 참조 방지)
- 새 API:
  - 55-E `GET /api/collect/diagnosis`, `POST /api/sources/:id/linkcheck`(담당자 이상)
  - 55-F `GET·POST /api/me/memory`, `PATCH·DELETE /api/me/memory/:id`, `POST /api/me/memory/reset`, `POST /api/me/memory/settings` — 본인 기억만, 사내·일반회원 공용
  - 55-G `GET·POST /api/tasks/carry`, `POST /api/tasks/carry/undo`(담당자 이상), `GET /api/tasks/:id/followup`(볼 수 있는 업무만 — 사업장 계정은 자기 사업장), `POST /api/tasks/templates/:key`(담당자 이상)
  - 55-I(모두 담당자 이상, 조회 전용·사업장 403): `GET /api/ppts/:id/edukit|script|narration|srt`(교안 미리보기·강사 대본 Word·내레이션 TXT·자막 초안 SRT, AI 사용 안 함), `GET /api/srt/config`, `POST /api/srt/check`, `POST /api/srt/correct`(규칙 정리 또는 AI 교정, 저장 안 함), `GET /api/ppt/sentence-styles`, `POST /api/ppts/:id/slides/:sid/sentence`(문장 하나 AI 다듬기, 저장 안 함). 기존 `POST/PUT /api/ppts` 에 `level`·`fontFace`, `regenerate`에 목차·정답 및 해설, `GET /api/ppts/:id/pdf?print=1`(인쇄용) 추가
  - 55-H `POST /api/ra/:id/ai-rows`(담당자 이상, 저장 안 함 — AI 행 초안만 돌려줌), `GET /api/ra/:id/export?format=xlsx|pptx&ratio=16:9|4:3`(볼 수 있는 평가표만 — 사업장 계정은 자기 사업장, `SITE_ALLOW`에 추가). 라우트는 `server/raSheet.js`의 `registerRaRoutes`(로그인 확인 뒤 등록)
  - 기존 `POST /api/records`(업무): 처리 중인 같은 업무(제목 공백·기호 무시, 사업장·상위 업무·처리기한 기준)는 409 `duplicates`, `force`로 그래도 등록. 일괄 등록은 건너뜀. AI 업무 등록 초안도 같은 기준
- 새 저장 위치: `work_memory/{uid}`(사용 여부)·`work_memory/{uid}/items/{id}`(기억) — 서버 전용(보안 규칙 기본 거부), 탈퇴 시 삭제. 관리자 백업(`BACKUP_COLLECTIONS`)에는 아직 없음(55-R에서 검토).
- 업무(`task`) 필드 추가: `foundAt`(최초 발굴일), `incidentRefs`(관련 사고사례), `followupAt`·`followupResult`(효과 확인). 상태 값 4종 추가(`검토 예정`·`검토 요청`·`보완 필요`·`해당 없음`) — 기존 값 유지, `해당 없음`은 종료로 취급. 이월 기록은 `extra`(`carriedTo`·`carryCount`·`carryLog`).
- 업무 저장·수정 시 관련 자료 자동 연결: '관련 사고사례'와 발생 근거·세부 내용·메모의 관리번호(볼 수 있는 자료, 같은 시험/운영 구분)만. 제목이 비슷한 자료는 후보로만 보여 주고 연결은 담당자가 정함.
- 위험성평가(`ra`) 필드 추가: `raKind`(평가 작업 유형 10종 선택, 다른 값 400)·`shareMethod`(평가결과 공유 방법)·`refs`(관련 법령·기술지침 확인)·`evidence`(증빙자료 확인). 작업표 행(`sheetRows`) 선택 열 추가: `work`·`step`·`place`·`equip`·`agent`·`accType`·`basis`·`verify`·`workerAsk`(값이 있을 때만 저장), 표시 `aiDraft`(AI 초안 확인 전). 설정 `raDefaults`(사내 기본 평가 기준, 관리자 저장, `DEFAULT_SETTINGS`에 추가).
- AI 행 초안은 `aiJson` 경로(가림·길이·캐시·한도)로 `kind: 'ra'`(일일 한도 `aiDaily`)를 씁니다. 응답의 점수·담당자·날짜·참여·완료 값은 버리고, 입력에 없는 조문·법령·수치가 든 부분은 지웁니다(`screenAiRows`).
- Excel(ExcelJS)·PPTX(pptxgenjs, `createRequire`로 필요할 때 로드)는 `server/raSheet.js`에서 만듭니다. PPTX는 스트림 출력의 압축 옵션으로 저장(`write` 버퍼 출력은 압축 옵션을 무시 — 교육 PPT·경영진 보고는 55-I·55-K에서 같은 방식으로 바꿀 예정).
- 교육 PPT·경영진 보고 PPTX도 스트림 출력의 압축 옵션으로 저장합니다(55-I).
- PDF(pdf-lib)에 Noto Sans KR을 넣을 때는 `server/ppt.js`의 `PDF_FONT_OPTS`를 씁니다. 대체 글자 기능을 끄는 설정이라, 글자 뒤 숫자가 벌어지고 복사할 때 빠지는 문제를 막습니다(I-32).
- 교육 PPT 필드 추가: `level`(기초·일반·심화), `fontFace`(PPTX 글꼴). 슬라이드는 기존처럼 Storage `ppt/` 본문에 있고, 새 필드 `key`(핵심 메시지 80자)가 늘었습니다. 흐름도는 `bullets`를 단계로, 비교표는 기존 `bullets`·`bullets2`를 좌우로 씁니다. 그림 원래 크기는 저장하지 않고 PPTX·PDF를 만들 때 파일 머리에서 읽습니다.
- 자막 AI 교정은 `aiJson` 경로의 `kind: 'srt'`(일일 한도 `aiDaily`)를 쓰고, 문장 다듬기는 `kind: 'slide'`를 씁니다. 자막 글자만 보냅니다(타임코드·파일 이름은 보내지 않음).
- 화면: 교육 PPT 만들기 마법사(난이도·업종·표준 17종·글꼴)·편집(핵심 메시지·그림 올리기·문장 다듬기·목차 다시 만들기)·교안 탭, `/ppt/srt` 자막 검사·교정(담당자 이상, 사업장 메뉴에 없음).
- 자동화(`shared/automation.js`): 대상 유형에 `content`·`execreport` 추가. 반복업무 템플릿 규칙은 기존 자동화로 꺼진 상태로만 생성.
- 설정 저장(`server/store.js setSettings`): 최상위 항목 단위로 바꿔 씀(`mergeFields`). 이전에는 저장소가 하위 항목을 깊게 합쳐, 지운 하위 값이 새 인스턴스에서 되살아날 수 있었음.
- 화면: 위험성평가 상세 작업표 카드(작업 유형·상세 항목 표시·품질검토 12칸·대책 후보·AI 행 초안 창·Excel/PPTX 내려받기·사내 기본 기준), `/tasks/followup`(업무 후속관리), 업무 상세 '후속관리' 카드, 업무비서 '업무 기억'·이어서 질문, 회원 마이페이지 'AI 업무 기억', 수집처 '수집 진단' 카드.

## 5단계 추가 구조(2026-12-23, feature/phase5-ai-platform)
- 규칙 모듈(`shared/`, AI 호출 없음):
  - `obligation`(법규 이행 상태 규칙·초안·요약), `incidentTrend`, `incidentFill`(재해사례 발생 시점·유형 원문 규칙, 수집 구조화와 소급 보완 공용 — `server/incidentFill.js` 미리보기·실행·되돌리기, 재해사례 새 필드 `occurredMonth`·`accidentTypeHint`), `raSheet`(작업표 계산·점검), `certReadiness`
  - `eduHandout`(퀴즈·유인물), `automation`(규칙 검증·일치·실행 계획), `calendarPlus`(연간 요약·겹침)
  - `docFormats`(지원 형식·문서 내 위치), `personal.excludeFilter`
- 새 records 유형: `obligation`(OBL, 사업장 범위 `SITE_SCOPED`). `ra`에 작업표 필드(`sheetRows` 등, 300행).
- 새 API:
  - `POST /api/obligations/from-law-change/:id`, `POST /api/obligations/:id/confirm`(관리자)
  - `/api/admin/automations*` 7개(관리자), `GET /api/ppts/:id/quiz`·`/handout`
  - `/api/assistant/history`·`feedback`, `/api/admin/ai-quality*`, `POST /api/records/:id/related-hide`
- 새 Firestore 컬렉션(서버 전용, 브라우저 기본 거부): `automations`, `automation_runs`, `ai_answers`, `ai_feedback`.
- 정기 작업: `/api/cron/daily`가 `dailyJob` 뒤 `runDailyAutomations()` 실행. 켜진 규칙만 실행하며 주기는 바꾸지 않았습니다.
- 가디언스: `GX_SEND` 14종(`obligation_notice`, `ra_worksheet` 추가), 작업표 행 허용 열 `GX_RA_ROW_COLS`.
- 화면: `/obligations`, `/incidents/trends`, `/automations`, 캘린더 연간 보기, 위험성평가 작업표 패널, 사업장별 준비 비교, PPT 유인물 버튼, 회원 제외 설정.

## 4.5단계 추가 구조(2026-12-23, feature/phase4.5-intelligence)
- 규칙 모듈(`shared/`, 서버·브라우저 공통, AI 호출 없음): `aiState`(상태 집계)·`aiPriority`(우선순위)·`aiRates`(지표)·`sourceQuality`·`fence`(외부 자료 경계 봉인)·`today`(오늘의 업무비서)·`incidentFlow`·`articleDiff`·`searchAssist`·`briefDelta`·`calendarPlus`(반복·ics)·`scaleModel`(규모 모의).
- 새 API: `GET /api/sources/quality`, `POST /api/me/hide`, `POST /api/me/prefs/reset`, `GET·POST /api/admin/policies…`, `GET /api/admin/backups`. `/api/me/prefs`에 사내 사용자 `desk`(즐겨찾기·위젯). `/api/admin/members`에 `page·size·sort=ai`. `/api/recs/action`에 `progress·complete·snooze`.
- 새 저장 위치: `policies/{terms|privacy}`, `meta/member_signup`(서버 전용 — 기존 규칙의 기본 차단). 설정 `aiSlotPlan`·`aiInterest`(`DEFAULT_SETTINGS`). 일정 필드 `repeat·repeatUntil·priority·done`.
- 화면: `/today`, 사고사례 상세 '대응 흐름', 비교 화면 조문 표, 캘린더 도구줄, `ScreenBoundary`·`ScrollTop`(`components/Resilience.jsx`), `deskSync.js`.

## 4단계 추가 구조(2026-12-23, feature/phase4-platform)
- **회원 서비스**: `server/members.js`(attachMember, `/api/pub/*` 공개, `/api/me/*` 개인, `/api/admin/members*`·`/api/admin/member-settings`·`/api/pubadmin/*` 관리), `server/member.js`(공개 필드 변환 `publicArticles`·`pidOf`), `shared/member.js`(아이디·비밀번호 규칙, 등급·상태), `shared/personal.js`(맞춤 추천·탭·반복 일정·ICS·알림 주기).
- **새 Firestore 컬렉션(서버 전용, 브라우저 기본 거부)**: `members/{uid}`(아이디·등급·상태·복구코드 해시·AI 사용량), `personal/{uid}`(관심사·알림·화면·위젯) + `personal/{uid}/items`(scrap·memo·event·folder·view·download·search·notif), `member_admin_log`, `pub_stats`, `meta/member_usage`. 사내 백업(`BACKUP_COLLECTIONS`)에는 포함하지 않음.
- **records 확장**: 새 유형 `pub`(교육·서식·공지, 상태·버전·확인 체크리스트), `inbox`의 `pubVisibility`(public/''/suspended)·`pubSummary`. 일반 `/api/records`로는 변경 불가(`pubWriteGuard`).
- **설정**: `memberService`(가입 허용·AI·다운로드 한도), `limits3.memberDaily`.
- **화면**: `client/src/pages/Member.jsx`(회원 셸), `MemberAdmin.jsx`(회원 관리센터·공개자료 관리·미리보기), `Auth.jsx`(가입·복구). 메뉴는 `shared/schema.js` `MENU` 9그룹, 화면 설정·위젯은 브라우저 localStorage(`si:view`, `si:theme`, `si:dash:<uid>:<pc|m>`, `si:navFav:<uid>`).
- 시험: `test/phase4.test.js`, `test/member.test.js`, `test/api.test.js`의 `4.*`, 화면 `test/ui-member.mjs`·`test/ui-company.mjs`, 성능 `test/perf.mjs`(모두 에뮬레이터 전용).

> 2026-12-21 · 4단계 인계는 `feature/phase4-platform`에서 [진행 기록](docs/PHASE4_PROGRESS.md)과 [전체 요청](docs/PHASE4_PLAN.md)을 먼저 읽는다. 별도 승인 전 main 병합·운영 배포 금지.
4fb35c8에서 /api/auth/state는 일반회원에게 server/member.js의 publicArticles 결과를 전달한다. 회사 업무 권한과 분리해 유지한다.

> Safety Intelligence(세이프티 인텔리전스) 의 기술 구조 문서입니다.
> 진행 상황은 `PROJECT_STATUS.md`, 할 일은 `TODO.md`, 변경 이력은 `CHANGELOG.md` 를 봅니다.
> 비밀키 값·개인정보는 이 문서에 기록하지 않습니다(환경변수는 **이름과 용도만**).

## 1. 프로젝트 목적과 운영 방식
- 목적: 레미콘·석산·아스콘 사업장의 안전보건 담당자가 **정보 수집 → 중요도 분류 → 분석 → 당사 적용 검토 → 후속조치 → 콘텐츠 제작 → 보고**를 한 곳에서 관리.
- 운영 주소: https://safteyintelligence.vercel.app (Vercel 프로젝트 1개, 운영 = `main` 브랜치 자동 배포).
- 운영 원칙: AI 결과는 항상 'AI 초안'으로 구분하고 담당자가 확정해야 반영. 근거 없는 법령·조문·시행일·사고사례·심사기준을 만들지 않음. 무료 등급 API만 사용, 유료 자동 전환 없음. 이메일·문자·외부 게시 자동 발송 없음.
- 사용자 권한: `admin`(전체·환경설정·사용자·백업) / `user`(등록·수정) / `viewer`(조회) / `site`(사업장 담당자: 배정 사업장 자료만).

## 2. 기술 스택
| 영역 | 구성 |
|---|---|
| 화면 | React 19 + Vite (`client/`), 빌드 결과 `dist/` (정적 파일) |
| 서버 | Node 22.x, Express 5 (`server/app.js`), ESM(`"type":"module"`) |
| 배포 | Vercel 서버리스 함수 `api/index.js` 1개 + 정적 파일, Vercel Cron |
| 데이터 | Firebase Cloud Firestore (서버 Admin SDK 로만 접근, 브라우저 직접 접근은 보안 규칙으로 차단) |
| 로그인 | Firebase Authentication (이메일/비밀번호, Google). ID 토큰을 `Authorization: Bearer` 로 전달 |
| 파일 | Firebase Storage (서버가 경로 발급 → 브라우저 직접 업로드, 내려받기는 서명 URL) |
| AI | Google Gemini API (무료 등급, 서버에서만 호출). Gemini 키가 없고 OpenAI 키만 있으면 OpenAI 사용(구형 호환) |
| 문서 생성 | pptxgenjs(PPTX), pdf-lib + fontkit(PDF), docx(DOCX), exceljs(XLSX), @resvg/resvg-js(SVG→PNG), jpeg-js, qrcode |
| 문서 추출 | unpdf(PDF), fflate(ZIP 계열), cfb(HWP), fast-xml-parser |

## 3. 폴더 구조
```
api/index.js            Vercel 함수 진입점 (server/app.js 를 불러옴)
server/                 서버 코드
  app.js                Express 라우트 전체(인증·권한·레코드·파일·관리자·cron 등) — 가장 큰 파일
  store.js              Firestore 메모리 캐시·스냅샷·증분 동기화·기본 설정(DEFAULT_SETTINGS)
  firebase.js           Admin SDK 초기화(서비스 계정 환경변수)
  env.js                환경변수 이름 해석(여러 후보 이름 지원), /api/health 용 보고(값 비공개)
  access.js             권한(canSee·isSiteUser·filterForUser·siteGuard·SITE_ALLOW)
  users.js              사용자·가입 요청·권한
  rules.js              Firestore/Storage 보안 규칙 문자열(서버가 배포), scripts/write-rules.js 로 파일 생성
  ai.js                 Gemini/OpenAI 호출·모델 선택·일일 한도·사용량 기록(meta/ai_usage)
  ai3.js                3단계 AI 공통(aiJson): 개인정보 가림→길이 제한→캐시→한도→대용량 확인→호출
  privacy.js            개인정보 가림(maskPII 등)
  usage.js              Firestore 읽기/쓰기 계측(meta/usage)
  costsummary.js        비용 요약 13항목·Storage 실측
  netguard.js           외부 요청 SSRF 차단(내부망 주소 거부)
  jobs.js               매일 작업(알림·인정 D-day 등)
  collect/              자동 정보 수집 (adapters·runner·analyze·reflect·laws·keywords·routes·setup·net)
  impact.js / review.js / tasks.js / reclassify.js   2단계: 영향 분석·적용 검토·업무 배정·업종 재분류
  certs.js              3-B 인정·재인정 심사
  extract.js / doctext.js  문서 텍스트 추출(압축 폭탄 검사 포함)
  docimpact.js          3-C 사내 문서·규정 영향 분석
  guardians.js          3-D 세이프티 가디언스 연동(HMAC, 기본 꺼짐)
  ppt.js                3-E 교육 PPT
  creative.js           3-F 웹툰·포스터·카드뉴스·TBM·홈페이지 · 55-J 사내 게시물·전자책·교육영상 스토리보드(8종). API: POST /api/creatives/:id/sequel, GET /api/creative/series, out?format=thumb|txt|srt. 스키마 숨김 필드 series·episode·prevId·pptId
  execreport.js         3-G 경영진 업무보고 · 55-K 보고 16종·항목 28, 이전 보고 비교(applyCompare)·원본 연결(list.links)·개정 이력(content GET의 history)
  assistant.js          3-H AI 업무비서
  (화면) client/src/ux.js 5.5-N 저장 전 경고·목록 복귀·최근 자료 / components/ScreenHelp.jsx 도움말·처음 안내
  bundle.js             5.5-M 업무 자료함(GET /api/tasks/:id/bundle, POST …/zip — 자료마다 canSee, 사본 저장 없음)
  docReview.js          5.5-L 문서 검토·교정(결과는 Storage docreview/{id}.json, 수정본은 새 첨부파일). 규칙은 shared/docReview.js
  base.js / xlsx.js / seed.js / dev.js   기준정보·엑셀·예시자료·로컬 실행
  cmaps/ fonts/         pdf.js 한글 CMap, Noto Sans KR 글꼴(OFL) — vercel.json includeFiles 로 배포에 포함
shared/                 서버·화면 공통 로직 (schema.js = 자료 유형·선택값·MENU, status.js = 상태 배지 등)
client/src/             화면
  App.jsx               라우팅
  api.js                서버 호출(postLarge = 대용량 확인 후 재시도)
  store.jsx             브라우저 캐시·30초 증분 동기화
  pages/                메뉴별 화면(Dashboard·Lists·Cert·DocImpact·Guardians·Ppt·Creative·ExecReport·Assistant·Settings 등)
  components/           RecordDetail(상세·바로 처리 버튼·배지)·RecordForm·RecordList·Panels(첨부)·UsagePanel(비용) 등
test/                   node:test 시험 (api.test.js 통합, phase3.test.js 단위, ai/dashboard/markdown)
docs/                   단계별 진행 문서(PHASE2_PROGRESS, PHASE2_REPORT, PHASE3_PROGRESS, GUARDIANS_INTEGRATION)
scripts/write-rules.js  firestore.rules / storage.rules 파일 생성
firestore.rules, storage.rules, firebase.json   보안 규칙·에뮬레이터 설정
vercel.json             배포 설정
```

## 4. 메뉴 구성 (`shared/schema.js` 의 `MENU`)
01 통합 대시보드 · 02 산업안전보건 정보 모니터링 · 03 위험성평가(인정·재인정 포함) · 04 업종별 안전보건 정보 · 05 법령·제도 변경사항 분석 · 06 안전보건 콘텐츠 제작(교육 PPT·홍보물) · 07 업무 및 후속조치 관리 · 08 안전보건 캘린더 · 09 체크리스트 · 10 업무 보고(월간·경영진) · 11 자료실 · 12 당사 안전보건 기준정보 · 13 사내 문서·규정 영향 분석 · 14 세이프티 가디언스 연동 · 15 안전보건 AI 업무비서 · 16 정보 수집처 관리 · 17 환경설정

## 5. Firebase 데이터 구조
### Firestore
| 경로 | 용도 |
|---|---|
| `records/{id}` | **모든 업무자료**(단일 컬렉션, `type` 으로 구분: law_change, incident, info, ra, cert, criteria, mock, certdoc, regdoc, docimpact, docdraft, ppt, creative, execreport, task, site, company, process, equipment, hazard, content, checklist 등). 관리번호(예: CHG-2026-0005, ACC-2026-0310) 유지 |
| `links/{id}` | 자료 간 연결 |
| `files/{id}` | 첨부파일 메타(이름·크기·경로·`uploadHash` 등) |
| `history/{id}` | 변경·검토·승인 이력 |
| `reports/{id}` | 월간 보고서(확정 시 스냅샷) |
| `users/{uid}` | 사용자·권한(Auth 커스텀 클레임과 함께 저장) |
| `users/{uid}/notifications`, `saved_searches`, `assistant_favs` | 사용자별 알림·저장 검색·AI 비서 즐겨찾기 |
| `signup_requests/{uid}` | Google 로그인 가입 요청 |
| `settings/app` | 환경설정(limits3·costConfig·certRules·guardians·imageGen·assistant 등) |
| `meta/state` | 변경 번호(rev) — 서버 인스턴스·브라우저 증분 동기화 기준 |
| `meta/snap`, `meta/snap_{i}` | records 청크 스냅샷(콜드 스타트 시 한 번에 적재, 읽기 비용 절감) |
| `meta/usage`, `meta/ai_usage` | Firestore·AI 사용량 계측(일자별·모델별·유형별, 한도 초과 이력) |
| `meta/ai_lock`, `ai_queue`, `collect`, `collect_lock`, `collect_setup`, `cron`, `notify`, `reflect`, `setup` | 작업 잠금·대기열·정기 작업 상태·마이그레이션 버전 |
| `collect_status/{id}`, `collect_logs`, `collect_text/{id}`, `law_backfill_runs`, `reflect_runs` | 자동 수집 상태·로그·원문·법령 소급 수집·자동 반영 기록 |
| `ai_cache/{hash}` | AI 결과 캐시(입력 해시 기준 재사용) |
| 가디언스 연동 기록(gx_log 등) | `server/guardians.js` 참고 |

### Storage
| 경로 | 용도 |
|---|---|
| `files/{recordId}/{fileId}-{rand}` | 첨부 원본(50MB, 덮어쓰기·삭제 규칙 차단). 읽기는 admin/user/viewer 만(사업장 계정은 서명 URL로만) |
| `texts/` | 문서 추출 텍스트(레코드에는 요약만) |
| `execreport/`, `ppt/`, `creative/` | 3단계 산출물 JSON(덱·보고서 본문 등 대용량은 records 밖에 저장) |
| `backups/` | 관리자 백업 |

### 설계상 중요한 점
- 서버는 `records` 전체를 메모리에 올리고(스냅샷), 요청마다 `meta/state` 의 rev 만 확인해 변경분만 읽음. 브라우저는 `/api/bootstrap` + `/api/records/sync?since=rev` 증분.
- 따라서 **records 1건의 크기가 전체 비용에 곱해짐** → 큰 본문(추출 텍스트·슬라이드·보고서)은 Storage/별도 컬렉션에 두고 필요할 때만 읽음.
- `store.js` API: `createRecord`, `updateRecord(id, patch, {userId, action})`, `getRecord`, `allRecords({type})`, `getSettings`, `setSettings`, `commit`, `link`, `stateStamp()`, `bumpState(field)`.

### AI 업무 추천(추천 후속조치)
- 규칙: `shared/recs.js`(`buildRecs`·`filterRecs`·`emptyReasons`) — 서버(`server/recs.js`)와 화면(`client/src/pages/Recs.jsx`)이 같은 함수를 사용. 별도 컬렉션 없이 records 에서 계산.
- 처리 상태: 원본 자료 `data.recState[추천키] = {status, assignee, created{task,checklist,ra,content,event}, log[]}`. 처리 API `POST /api/recs/action`(편집 권한, 사업장 계정 403). 생성 자료는 `data.origin = {id, kind:'rec', recKey}`.
- 기존 `aiSuggestions`(수락·거절) 기록은 읽기 전용으로 상태 복원에 사용.

## 6. Vercel 배포 구조 (`vercel.json`)
- 함수: `api/index.js` (maxDuration 300초, 리전 `icn1` 서울 — 국내 공공기관 해외 IP 차단 대응).
- `includeFiles`: `{shared/**,server/cmaps/**,server/fonts/**}`.
- 재작성: `/api/:path*` → `/api?__p=...` (Express 가 경로 복원).
- 수집은 /api/cron/daily (UTC 21:10), AI는 /api/cron/analysis-morning, analysis-midday, analysis-afternoon (UTC 22:30, 02:30, 07:30)으로 분리했다. 분석은 CRON_SECRET 필수이며 meta/analysis_schedule에 한국 날짜와 시간대별로 시작을 한 번만 기록한다. 같은 예약의 중복 요청은 건너뛴다. 중단된 자료는 다음 시간대에 다시 선별한다.
- 설치·출력: `npm ci`, `dist/`.
- 배포 흐름: `main` 에 push → Vercel 자동 빌드·배포(약 2~3분). 문제가 생기면 Vercel Instant Rollback 또는 `git revert`.
- **배포 환경 주의**: Vercel Node 는 일부 ESM 라이브러리를 CommonJS 로 잘못 읽을 수 있음(3-E 장애 원인). 무거운 라이브러리(pptxgenjs 등)는 `createRequire` 로 **필요할 때만** 불러옴. push 전 아래 초기화 검사를 반드시 통과시킬 것:
  ```bash
  node --no-experimental-detect-module -e "import('./server/app.js').then(()=>{console.log('INIT OK');process.exit(0)}).catch(e=>{console.error(e);process.exit(1)})"
  ```

## 7. 외부 API 연동
| 연동 | 위치 | 상태 |
|---|---|---|
| Google Gemini | `server/ai.js`, `server/ai3.js` | 사용 중(무료 등급). Flash 계열만, 429 시 일정 시간 차단, 유료 모델 자동 전환 없음 |
| 국가법령정보센터 Open API | `server/collect/laws.js` | 사용 중(OC 값 필요) |
| 공공데이터포털 Open API | `server/collect/adapters.js` (dataGoKr) | 사용 중(서비스키 필요) |
| KOSHA 산업안전포털·중대재해 사이렌(공개 조회) | `adapters.js` (koshaPortal, koshaSiren) | 사용 중 |
| RSS/Atom, 공개 게시판(HTML, robots.txt 준수), 공개 데이터 파일, 웹페이지 변경 감지 | `adapters.js` | 사용 중 |
| 네이버 뉴스 검색 API | `adapters.js` (naverNews) | 선택(키가 있을 때만) |
| 세이프티 가디언스 | `server/guardians.js`, `shared/guardians.js` | **기본 꺼짐·외부 연동 대기**(상대 시스템에 API 없음, `docs/GUARDIANS_INTEGRATION.md`) |
| 외부 그림 생성 | — | **미연결**(유료 서비스·인증정보·관리자 승인 필요). 현재는 프롬프트 복사 → 외부 도구 → 업로드 |
| 실제 클라우드 청구 정보 | — | **미연결**. 비용 화면은 계측값 × 관리자가 입력한 단가로만 추정 |

외부 요청은 모두 `server/netguard.js`(SSRF 차단)를 거치고, 같은 호스트 1.2초 이상 간격·응답 크기/시간 제한·로그인/CAPTCHA 페이지 수집 안 함.

## 8. 환경변수 (이름과 용도만 — 값은 절대 기록 금지)
서버는 `server/env.js` 의 후보 이름 중 **이미 등록된 이름**을 그대로 사용합니다. 인식 결과는 관리자 화면(환경설정 → 외부 연동 상태) 또는 `/api/health` 에서 이름만 확인.

| 용도 | 이름(후보) |
|---|---|
| Firebase 서비스 계정 JSON | `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_SERVICE_ACCOUNT_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_ADMIN_SDK`, `FIREBASE_ADMIN_CREDENTIALS`, `GOOGLE_APPLICATION_CREDENTIALS_JSON`, `GOOGLE_SERVICE_ACCOUNT_KEY` |
| 서비스 계정 개별 값 | `FIREBASE_ADMIN_PROJECT_ID`/`FIREBASE_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`/`FIREBASE_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`/`FIREBASE_PRIVATE_KEY` |
| Firebase 웹 설정(공개값, 실행 시 `/api/config` 로 전달) | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID` (또는 `NEXT_PUBLIC_`/`FIREBASE_` 접두사, `FIREBASE_CONFIG` JSON) |
| Gemini | `GEMINI_API_KEY`(또는 `GOOGLE_GENERATIVE_AI_API_KEY` 등), `GEMINI_MODEL`(선택), `GEMINI_THINKING`(선택), `GEMINI_BASE_URL`(시험용 모의 서버) |
| OpenAI(구형 대체) | `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` — Gemini 키가 없을 때만 |
| 정기 작업 인증 | `CRON_SECRET` |
| 국가법령정보센터 | `LAW_API_OC`(또는 `LAW_OC`, `LAW_GO_KR_OC`), `LAW_API_REFERER`(등록 도메인), `LAW_API_BASE`(시험용) |
| 공공데이터포털 | `DATA_GO_KR_SERVICE_KEY`(또는 `DATA_GO_KR_API_KEY`, `PUBLIC_DATA_SERVICE_KEY`) |
| 네이버 뉴스 검색(선택) | `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` |
| 세이프티 가디언스(미등록) | `GUARDIANS_API_URL`(또는 `SAFETY_GUARDIANS_API_URL`), `GUARDIANS_SHARED_SECRET`(또는 `SAFETY_GUARDIANS_SECRET`, 32자 이상), `GUARDIANS_KEY_ID`(기본 si-1) |
| 시험·로컬 전용 | `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`, `FIREBASE_STORAGE_EMULATOR_HOST`, `GCLOUD_PROJECT`, `ALLOW_PRIVATE_FETCH`, `ALLOW_PRIVATE_FETCH_HOSTS`, `PORT` |
| Vercel 시스템 | `VERCEL_PROJECT_PRODUCTION_URL`(Auth 승인 도메인 자동 등록) |

## 9. AI 처리 규칙 (`server/ai3.js`)

### 자동 분석과 비용 관리
- 서버의 GEMINI_API_KEY와 선택 설정 GEMINI_MODEL을 사용한다. 자동 분석은 aiAutoEnabled와 limits3.autoAnalyze 중 하나라도 false이면 중지한다. 기본 허용 계열은 Flash와 Flash-Lite이며 유료 전환을 자동으로 하지 않는다. 한국 날짜 기준 자동 한도는 설정값과 15회 중 작은 값이다. 공급자의 실제 잔여량과 다른 기능의 limits3.aiDaily는 별도다.
- 15회 기준 법령·신규·누적에 각각 4회, 당사 영향에 3회를 배분한다. 실제 사업장이 있으면 첫 묶음 3회 이후 남는 한도에서 당사 영향 몫을 확보한다. 영향 몫이 있으면 85초를 남긴다. 남은 시간과 대상에 따라 배분이 달라진다. meta/ai_lock으로 동시 분석을 제한한다. 동일 본문은 결과를 재사용하며 유사 기사 묶음은 자료별 응답을 검사한다. 429가 발생하면 대기 종료 시각을 확인한다.
- Firestore 조회 절감은 활성 화면 30초 증분 동기화, 숨김 시 중단, 포커스 복귀 시 5초 이내 중복 억제, 동시 요청 통합을 사용한다. 서버는 meta/state의 변경 번호와 메모리 캐시를 사용한다. 일반 조회의 짧은 캐시에서 수집 상태와 관리센터를 제외한다. 사용량은 모아서 기록하고 대용량 첨부는 Storage로 분리한다. 비용 화면은 입력 단가에 따른 추정치이며 실제 청구 연동과 절감액 검증은 남아 있다.

### 실행 기록과 공통 AI 처리

- 자동 분석은 server/collect/plan.js에서 신규·누적·법령 분류와 순환 순서를 계산한다. routes.js의 dailyJob은 수집을 수행하고 analysisJob은 회당 260초 안에서 분석을 진행한다. 예약 분석은 저장 여유 10초 외에 80초가 남지 않으면 다음 묶음을 시작하지 않는다. server/collect/analyze.js의 trackedQueue가 영향 처리와 동일한 잠금을 사용한다.
- server/aiQuota.js에서 settings/app과 meta/ai_usage를 한 트랜잭션에서 읽고 한국 날짜 기준 months[연월].calls를 차감한다. 자동 요청은 days[날짜].auto 및 slots도 동시에 차감한다. 수동 생성은 재시도·대체 요청도 각각 월간 한도에 포함한다. 중단된 예약은 보수적으로 유지한다. 일별 결과와 토큰은 응답 시 기록하므로 월간 예약 수와 차이가 날 수 있다.
- meta/ai_queue.runs에 최근 100회 시작·종료를 기록한다. 원문·계정·오류 전문은 저장하지 않는다. GET /api/ai/center는 관리자 전용이다. 기존 /api/ai/queue/run의 지정 모드와 영향 실행도 관리자만 사용한다. 수집함 일반 실행은 기존 편집자 권한 유지.
1. 개인정보 가림(`maskPII`·`maskKnown`) → 2. 입력 길이 제한(`maxInputChars`) → 3. 캐시(`ai_cache`) 확인 → 4. 기능별 일일 한도(`limits3`: aiDaily 30, docDaily 20, pptDaily 10, imageDaily 0, warnPercent 80, 월간 합계 aiMonthly 0=미설정) → 5. 대용량 입력 확인(`confirmLarge`, 409 반환 후 화면에서 확인·재시도) → 6. 호출.
- `autoAnalyze=false` 면 수집·영향 분석 자동 AI 중단.
- 결과의 조문 번호·숫자·인용은 근거 원문에 없으면 서버에서 제거. '민감' 보안 등급 문서는 AI 전송 차단.

### 3.5단계 추가 모듈 (`docs/PHASE35_PROGRESS.md` 상세)
| 모듈 | 위치 | 역할 |
|---|---|---|
| 수집처 상태 11종 | `shared/sourceHealth.js` | 수집 기록의 실제 실패 문구로 원인 구분(인증·차단·형식 변경 등), 해결 방법·다음 실행 표시 |
| AI 분석 상태 9종 | `shared/aiState.js` | 관리센터 상태 구분, 선택 분석(예상 → 확인 → 실행), 중지 요청 |
| AI 업무 대응센터 | `shared/recs.js`·`server/recs.js` | P1~P4 우선순위·법적 구분 8종·기한 3종·담당자 확정·평가 |
| 오늘의 업무 브리핑·시스템 진단 | `shared/todayBrief.js`·`shared/sysDiag.js`·`server/diag.js` | 집계 문장, 진단 7종 상태(설정됨 ≠ 연결 확인), 초기 설정 도우미 |
| 비용 경고 단계 | `shared/costAlert.js` | 예산 50/80/100% **알림**과 월간·일일 한도·무료 한도 초과·일시정지 **차단**을 구분한 목록. `server/costsummary.js` 가 사용, 화면은 `UsagePanel.jsx` '경고·차단 현황' |
| 월간 AI 한도 | limits3.aiMonthly (0은 미설정) | 자동·수동·당사 영향·일반 생성 모두 같은 월간 카운터를 사용한다. 기존 캐시 재사용은 차감하지 않는다. |
| 업무비서 질문 해석 | `shared/assistant.js` `parseQuestion` | 3.5-K에서 서술어·범용어 제외, 기한 초과(`overdueOnly`)·미검토(`unreviewedOnly`)·전파·오늘(최근 7일) 의도 추가 |
| 모바일 공유 홍보물 | `shared/creative.js` `CR_SIZES['모바일 세로']` | 1080×1920px PNG |

## 10. 설계 결정과 이유
| 결정 | 이유 |
|---|---|
| Firestore 를 서버에서만 접근 | 권한 검증을 서버 한 곳에서, 브라우저 직접 접근 차단 |
| records 단일 컬렉션 + 메모리 캐시·스냅샷 | 서버리스 콜드 스타트마다 전체 읽기 비용 방지, 대시보드 집계를 추가 읽기 없이 처리 |
| 대용량 본문은 Storage/별도 컬렉션 | records 크기가 전체 동기화 비용에 곱해지기 때문 |
| 새 기능 = 새 `type` 추가, 기존 필드 유지 | 운영 데이터 하위 호환·삭제 금지 원칙 |
| 데이터 일괄 변경은 `server/collect/setup.js` 버전 마이그레이션 | 재실행 안전, 기존 값 덮어쓰지 않음 |
| 업종 재분류는 '미리보기 → 선택 적용' | 운영 데이터 변경은 담당자 승인 후에만 |
| 무거운 라이브러리 지연 로드(createRequire) | 배포 환경 ESM 오류(3-E 장애) 재발 방지, 콜드 스타트 단축 |
| 가디언스 연동 기본 꺼짐·승인 후 전송·HMAC | 외부 시스템 데이터 변경은 별도 승인, 상대 API 미존재 |
| 비용 추정은 단가 미입력 시 계산 안 함 | 확인되지 않은 금액을 실제처럼 표시하지 않기 위함 |
| 상태 배지는 기록된 값으로만 표시(`shared/status.js`) | AI 분석 완료 등을 근거 없이 표시하지 않기 위함 |
| 월 예산 단계는 알림만, 차단은 건수 기반 한도로 | 추정 비용은 단가 입력·계측 범위에 좌우되어 업무를 막는 근거로 쓰기 어려움. 정확히 계측되는 AI 호출 건수로 차단 |
| 함수 리전 icn1 | 국내 공공기관 사이트의 해외 IP 차단 |

## 3.6 보완 변경
- shared/question36.js는 권한 필터를 거친 기존 검색에 적용한다. 규칙 검색과 더 보기는 AI를 호출하지 않는다.
- server/schedule.js는 meta/analysis_schedule에 회차 시작·종료를 기록한다. shared/schedule.js에서 한국 시간과 60분 유예를 적용한다. meta/ai_usage 날짜별 pendingIds는 전송 직전 예약, 처리 기록 저장 후 해제한다. 화면에는 건수만 보낸다.
- shared/flow36.js는 현재 수집함과 대기열 실행 기록을 사용한다. 재분석 직전 결과는 history에 저장한다. 백업 v3 검사와 내보내기 필터는 server/backup36.js에서 담당한다.

## 7단계 AI 현장점검(2026-12-25~)
- 서버 `server/inspect.js`, 공통 정의 `shared/inspect.js`, 화면 `client/src/pages/Inspect.jsx`(+`Inspect.css`).
- 데이터: Firestore `inspections/{id}`(점검), `inspect_photos/{id}`(사진·AI 원본 `aiOriginal`·사람 수정 `hazards`·검토·이력). `records`에 넣지 않음(개인 사진 메타를 전체 적재·전송하지 않기 위해).
- 파일: Storage `inspect/{소유자}/{점검}/{사진}/work.jpg·thumb.jpg` — 서버가 권한 확인 후 직접 전달(서명 URL 없음). 보안 규칙은 기본 차단 그대로.
- 권한: 작성자, 공유 범위 `staff`(본사 계정)·`site`(해당 사업장 계정+본사). 관리자도 남의 비공개 점검은 건수만. 사업장 계정 허용 경로는 `server/access.js` SITE_ALLOW.
- AI: `aiJson({ kind: 'inspect', images })` → Gemini `inlineData`. 설정 `settings.inspect.aiEnabled`(기본 꺼짐) + 요청마다 `consent: true` + 개인정보 확인. 같은 사진·같은 조건은 `ai_cache` 재사용. 시험 환경(`GEMINI_BASE_URL`)이면 결과에 `mock: true`.
- 좌표: AI `box_2d` [ymin,xmin,ymax,xmax](0~1000) → `{x,y,w,h}`(0~1000). 범위 밖이면 `null`(위치 미확정).
- 2~7차 추가: 근거·위험성평가 초안·개선조치(`server/inspect4.js`), 교육·사례(`inspect5.js`), 사용량·비용·보존기간(`inspect6.js`·`inspectQuota.js`, `meta/inspect_usage`), 브라우저 임시저장(`client/src/pages/inspectDraft.js`, IndexedDB). 전체 구조는 [7단계 구조](docs/PHASE7_ARCHITECTURE.md).
- 7.5단계 개선 전후 비교(1차~, 작업 브랜치): `server/improve.js`·`shared/improve.js`·`client/src/pages/Improve.jsx`. Firestore `inspect_improves/{id}`(위험부위 하나에 검토 하나, 개선 후 사진 정보·AI 비교 초안·`aiOriginal`·담당자 검토·승인 기록), Storage `improve/{검토}/{사진}/`. 권한은 원래 점검 공개 범위, AI 비교는 사진 분석 한도 공유, 기존 개선조치 업무 상태와 연동. 상세는 [7.5 진행 기록](docs/PHASE75_PROGRESS.md).
- 7.5단계 7차: 백업 복원이 `INSPECT_BACKUP`(현장점검·개선 기록 9개 컬렉션)을 지금 없는 문서만 되살린다(`server/app.js` `inspectRestorePlan`, 현재 문서는 덮어쓰지 않음). 7.5 전체 구조는 [docs/PHASE75_ARCHITECTURE.md](docs/PHASE75_ARCHITECTURE.md).

