# 7.5단계 진행 기록

작업 브랜치 `feature/phase7.5-improvement` · 기준 커밋 `aa794a2`(운영 main `3dd581c` + 7단계 배포 기록) · 날짜는 한국 표준시
상태 기호는 [요구사항 추적표](PHASE75_REQUIREMENTS.md)와 같다.

---

## 1차 — 7.5-A 검증표 · 7.5-S 기반 · 핵심 흐름(2026-12-25)

| 항목 | 내용 |
|---|---|
| 작업일시 | 2026-12-25 |
| 개발단계 | 7.5단계 1차 |
| 요구사항 번호 | P75-A1, B1~B6, C1(기본), D1·D2(기본), N1, Q1(기반), R1(기반), S1(기반) |
| 기존 구현상태 | 7단계 개선조치 업무(task, `actionState` 10상태)와 완료사진(업무 첨부 `done-photo`)만 있음. 개선 전후 비교·AI 비교·승인 흐름 없음 |
| 운영 배포 여부 | 하지 않음(작업 브랜치에만 push, main 병합·운영 배포는 별도 승인) |

### 기준 확보
- 시작 전 새 에뮬레이터 전체 시험: **300/300 통과**(7단계 299 + 7-T 시나리오 1). 7.5 핵심 흐름을 막는 7단계 오류 없음 → 7.5-A 분류는 [추적표 1절](PHASE75_REQUIREMENTS.md).

### 실제 개발내용
1. **개선 전후 검토(새 컬렉션 `inspect_improves`)** — 위험부위(`hid`) 하나에 검토 하나. 같은 위험부위의 진행 중 검토가 있으면 새로 만들지 않고 기존 것을 돌려준다. 같은 점검의 기존 개선조치 업무(`inspectHid`)가 있으면 연결하고 기한·담당자를 가져온다.
2. **개선 후 사진** — 점검 사진과 같은 처리(브라우저 가림·방향 보정·재인코딩, 서버 JPEG 검사·EXIF 제거·품질 측정·해시). 단계(개선 전 추가·진행 중·개선 후)·촬영일·설명. 같은 사진 중복 거부, 빼기는 표시만(기록 보존). 업무 완료사진 가져오기. 저장 위치 Storage `improve/{검토}/{사진}/`.
3. **비교 전 확인(프로그램 계산, `shared/improve.js` `precheck`)** — 차단: 개선 전/후 사진 없음, 같은 사진(해시 동일). 경고: 촬영 순서(개선 후 촬영일이 점검일보다 앞섬), 해상도 차이, 화면 비율 차이, 밝기 차이, 흐림. 안내: 가림 사진 포함.
4. **AI 개선 전후 비교** — 조직 허용(현장 사진 AI 분석 설정)·사용자 동의·모든 비교 사진 개인정보 확인·차단 항목 없음이 조건. 개선 전 최대 2장 + 개선 후 최대 2장을 기존 `aiJson`(캐시·한도·대체 모델)으로 보냄. 사진 분석과 같은 개인 한도(`reserveInspect`) 사용. 결과는 7종 판단(개선 확인 표현은 '외관상', 조치 완료 판단 없음)·같은 대상 여부·전후 사실·변경·개선된 것으로 보이는 사항·잔존 의심·새 위험(위치)·현장 확인·사진으로 판단 불가·근거. 일관성 규칙: 다른 대상이면 '판단 불가', 새 위험이 있는데 개선으로 판단하면 '새 위험요인 발견'. **AI는 처리상태를 바꾸지 않는다.** AI 최초 결과(`aiOriginal`)·프롬프트 버전(`c75-1`)·모의 여부 저장. 사용자 설명은 '지시가 아닌 자료'로 감싸 보냄.
5. **담당자 검토·상태·승인** — 실제 개선내용·근거·조치 구분(사업장 계정 입력 가능), 같은 대상 확인·담당자 판단·현장 확인 결과·잔여 위험·의견·재점검일(본사 담당자만). 상태 15종, 사업장 계정은 계획 수립·개선 진행 중·개선결과 등록·검토 요청만. '승인 완료'는 승인 기능으로만, 승인은 담당자 판단 + 현장 확인 결과(미확인 불가) + 개선 후 사진(없으면 명시적 확인)이 필요. 반려(보완 필요·추가자료 요청)는 사유 필수. 승인 당시 기록(snapshot)·승인 이력(approvals) 보존, 승인 후 수정은 사유 필수로 수정 전후 기록(revisions), 승인 취소는 사유 필수로 '검토 필요'.
6. **개선조치 업무 상태 연동** — 개선 검토 상태를 기존 업무 `actionState`/`status`에 같은 뜻으로 반영(`IMP_TO_ACTION` + 기존 `ACTION_TO_TASK`). 승인 전에는 업무를 '완료'로 바꾸지 않는다. 기한·담당자 변경도 업무에 반영.
7. **개선결과보고서 PDF·PPTX** — A4 가로(PDF)·16:9(PPTX). 좌 개선 전(위험부위 표시본), 우 개선 후(AI가 표시한 개선 부위·새 위험 표시, 담당자가 끌 수 있음). 지적사항·실제 개선내용(담당자 입력)·AI 비교(초안/모의 구분)·담당자 검토(확정)·처리상태·승인·승인 후 수정을 구분. 여러 건(최대 30) 묶음 가능.
8. **화면** — `/inspect/improve`(목록·상태별 건수·기한 초과·보고서 묶음), `/inspect/improve/:id`(상세). 비교 보기 좌우·상하·슬라이더, 확대(최대 400%)·좌우 동시 이동, 위험·개선 부위 표시 전환, 개선 전·후 사진 선택. 진입: 점검 화면 위험요인의 '개선 전후 검토', 개선조치 현황의 '개선 전후 비교'. 메뉴 '10 AI 현장점검 > 개선 전후 비교·검토'(사업장 계정 메뉴 허용).
9. **권한(7.5-S 기반)** — 원래 점검을 볼 수 있어야 검토·사진·보고서에 접근(서버에서 확인, 볼 수 없으면 404). 조회 전용은 변경 403. 승인·반려·승인 취소·판단 입력은 본사 담당자(관리자·담당자)만. 사업장 계정 허용 경로(`SITE_ALLOW`)에 `/api/improve` 추가.

### 수정 파일
- 새 파일: `shared/improve.js`, `server/improve.js`, `client/src/pages/Improve.jsx`, `test/phase75-improve.test.js`, `test/ui-improve75.mjs`, `docs/PHASE75_*.md`(계획·추적표·진행·인수인계)
- 수정: `server/app.js`(라우트 등록), `server/access.js`(사업장 허용 경로), `shared/schema.js`(메뉴), `shared/menuAccess.js`(사업장 메뉴), `client/src/App.jsx`(경로), `client/src/pages/Inspect.jsx`(공용 함수 export·진입 버튼), `client/src/pages/Inspect4.jsx`(개선조치 현황 진입 링크), `client/src/pages/Inspect.css`(화면 스타일)

### 데이터구조 변경사항
- 새 컬렉션 `inspect_improves/{id}`: `insId, photoId, hid, round, title, hazard{no,name,category,priority,fact,improvement,fieldChecks,box,source}, state, dueAt, assignee, taskId, recheckAt, beforeIds[], after[{id,name,note,stage,takenAt,workPath,thumbPath,hash,bytes,width,height,quality,qualityFlags,masks,masked,hadExif,source,fromFile,privacyCheckedAt,deletedAt,by,createdAt}], compare, aiOriginal, compareError, failLog[], review{actualWork,evidenceNote,improveKind,judgement,fieldResult,fieldNote,remainingNote,opinion,recheckNeeded}, sameTargetOk, approval{at,by,opinion,snapshot}, approvals[], revisions[], revoked, history[], demo, createdBy, createdAt, updatedAt`
- 새 Storage 경로 `improve/{검토}/{사진}/work.jpg·thumb.jpg`(서버 전달만). 기존 업무(task)는 기존 필드(`actionState·status·doneAt·finalBy·finalAt·reviewNote·dueAt·assignee`)만 갱신 — 새 필드 없음, 하위 호환.
- 새 설정 키 없음(사진 분석 설정·한도 재사용). Firestore·Storage 보안 규칙 변경 없음(서버 Admin SDK로만 접근).

### 테스트 결과(새 로컬 에뮬레이터 demo-safety)
- 초기화 검사 INIT OK, `npm run build` 성공.
- `test/phase75-improve.test.js` 1/1 통과(생성·중복·권한·비교 전 확인·사진 등록·업무 연동·AI 비교 모의·동의·개인정보·실패 시 결과 없음·재사용 무차감·판단/승인 권한·승인 조건·반려·승인 기록 보존·승인 후 수정·승인 취소·보고서 PDF/PPTX·설정 꺼짐).
- 화면 `node test/ui-improve75.mjs <폴더>` **35/35 통과**(진입·사진 등록·비교 보기 3종·확대·동시 이동·AI 비교·검토·승인·보고서·목록·7종 해상도 가로 넘침 없음·사업장 계정).
- 전체 회귀: 아래 '전체 시험' 줄에 기록. 권한별 메뉴 화면 `ui-roles55` 19/19.
- 개선결과보고서 PDF 렌더를 눈으로 확인(겹침·잘림 없음). PPTX 렌더 점검은 5차(결과물)에서 LibreOffice로.

### 오류 및 수정사항
- 시험 기한을 과거 날짜로 주어 상태가 '기한 초과'로 보임 → 먼 미래 날짜로 바꿈(기능 정상: 기한 초과는 상태와 별도 표시).
- AI 실패 시 사용량: 제공자에게 보낸 뒤 실패한 요청은 7단계 사진 분석과 같이 사용량에 포함(보내지 못한 경우만 되돌림). 시험을 이 정책에 맞춤.
- 목록·보고서 경로가 상세 경로(`/:id`)에 먼저 걸리지 않도록 라우트 순서 조정. App.jsx 가져오기 누락(빌드는 통과하나 화면 오류) 수정.
- 상세 화면 카드 여백이 없어 겹쳐 보임 → 7.5 화면 범위에만 여백 추가.

### 실제 AI 검증 여부
- **실제 Gemini 호출 없음.** 모든 AI 비교는 로컬 모의 서버 응답이며 화면·보고서에 '모의시험 응답'으로 표시된다. 실제 AI 비교 품질은 승인 후 시험 사진으로 확인 필요.

### 외부 설정 필요사항
- 없음(새 환경변수·보안 규칙·운영 설정 없음). 운영에서 쓰려면 기존 '현장 사진 AI 분석' 설정이 켜져 있어야 AI 비교가 가능하다(꺼져 있어도 사진 비교·검토·승인·보고서는 가능).

### 다음 작업(2차: 7.5-B·C·D·K)
- 이전 점검 사진을 개선 전 사진으로 선택, 해상도·밝기·흐림 경고 시험, 완료사진 가져오기 성공 경로 시험.
- 적정성 검토 전체 항목(임시/근본 조치, 추가 위험, 재점검 결과), 상태 15종 전환표·다단계 승인·개정 요청.
- 위험성평가 개선효과(사용자 입력 점수, 감소율을 사고 확률로 표현하지 않음).

### 전체 시험
- 새 에뮬레이터 전체(`node --test --test-concurrency=1 test/*.test.js`) **301/301 통과**(시작 기준 300 + `phase75-improve` 1). 7단계까지의 기존 시험은 바꾸지 않음.

### 관련 커밋
- `964d963` 1차 구현·시험·문서
