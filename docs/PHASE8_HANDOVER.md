# 8단계 인수인계

다음 작업자(Claude Code·Codex)는 이 문서 → [진행 기록](PHASE8_PROGRESS.md) → [요구사항 추적표](PHASE8_REQUIREMENTS.md) 순서로 읽는다.

## 현재 상태
| 항목 | 내용 |
|---|---|
| 작업 브랜치 | `feature/phase8-command-center`(원격에 push함) |
| 기준 커밋 | `e8b7d11`(운영 main과 같음) |
| 최신 커밋 | 7차 커밋(이 문서가 들어간 커밋, `git log -1 origin/feature/phase8-command-center`로 확인). 1차 `d433cfd`, 2차 `61125b2`, 3차 `ac11d58`, 4차 `a6e28bd`, 5차 `1afa2f0`, 6차 `e8da63e` |
| 미커밋 작업 | 없음 |
| 완료한 작업 | 1차 — 8-A 진단, 8-R 공통 집계기준, 8-S 서버 권한 범위, 핵심 흐름. 2차 — 8-B 탭 7종, 8-C 일일 브리핑(분량·상태·순서 고정), 8-D 사업장 카드·비교표·묶음·상세, 8-E KPI·목표관리([KPI 정의서](PHASE8_KPI_DEFINITIONS.md)). 3차 — 8-F 조기경보(14종·5단계·병합·해제 후 새 근거 재알림·기준값·직접 등록), 8-G 법령·정책 관제(단계·목록 9종·기한 3종), 8-H 산업재해 분석(사례 묶음·내부/외부), 8-I 위험성평가 통합, 8-J 연간 교육계획(실시≠제작) 4차 — 8-K 연간 업무계획(14개 업무구분·주기 8종·보기 5종·회차 실적·업무 연결·일정 변경 반영·법정 주기 확정·다음 연도 초안), 8-L 업무지시 관제(기존 배정·이행 절차 재사용, 상태 10종·기한 초과 분리·제출 판·일괄 확인·기한 변경·Excel·결과 보고·문서 초안 6종), 8-M 경영진 종합보고(보고 종류 5종·항목 9종 추가·전년 동기·이전 보고 미완료 진행결과·인쇄용 HTML·PPTX 4:3). 5차 — 8-N 인사이트(12종·선택 7종), 8-O 데이터 질문(조회 12종·읽기 전용), 8-P 역할별 내 화면(구성 4종·개인 설정 동기화), 8-Q 대형 모니터(6개 화면·공개 모드 서버 정리) 6차 — 8-R 집계 점검(화면 간 수치 비교·자료 누락 8종·자료 기준 시각)·계산 캐시·규모별 성능 모의시험([성능 보고](PHASE8_PERFORMANCE_REPORT.md)), 8-S 권한 전수 시험(조회 API 25개 × 6역할·저장소 직접 접근·권한 변경 직후·로그). 7차 — 8-T 통합 시험(75개 항목 추적표·실무 시나리오 7종·9종 해상도·회귀), 다크 모드 표시 오류 수정, 대형 모니터 갱신 실패 안내 보강, 문서 19종 마감·[최종 보고](PHASE8_FINAL_REPORT.md) |
| 진행 중인 작업 | 없음 |
| 다음 작업 번호 | 8단계 개발 완료(8-A~8-T). 다음은 사용자 승인 후 main 병합·운영 배포([배포 안내](PHASE8_DEPLOYMENT_GUIDE.md)), 이후 8.5단계(최종 보고 32절 추천) |
| 다음에 열 파일 | [최종 보고](PHASE8_FINAL_REPORT.md) → [배포 안내](PHASE8_DEPLOYMENT_GUIDE.md) → [오류·제약](PHASE8_ISSUES.md). 코드는 `server/command8.js`(종합현황·계산 캐시)·`server/insight8.js`·`server/diag8.js`, 시험은 `test/phase8-t.test.js`(시나리오)·`test/ui-command8g.mjs`(화면) |
| 운영 배포 여부 | 2026-12-26 운영 배포 완료(main `692da97`, 번들·health·selftest 확인). 운영 로그인 화면 확인은 계정 재설정 대기 |
| 사용자 설정 필요 | 없음(새 환경변수·보안 규칙 변경 없음. 새 컬렉션 `cc8_goals`·`cc8_alerts`·`cc8_edu`·`cc8_plan`·`cc8_insights`·`cc8_prefs`와 `users/{uid}/cc8/brief`는 기본 거부 규칙으로 서버만 접근. 운영 적용 후 관리자가 조기경보 기준값을 확인) |
| 오류·미해결 | 진단 A-05(7.5 운영 일시 403, 재현 안 됨) 관찰 중. 4차 미구현: 사업장 제출 첨부 전체 묶음 다운로드, 담당자별 묶음 통계(6차). 5차 미구현: 질문 해석은 키워드 규칙(예시 밖 표현은 안내만), 질문 화면 PPT 직접 생성 없음(경영진 보고로 연결), 구성 사이 위젯 섞기 없음, 실제 모니터 장비 전체화면 미확인 |

## 다음 명령
에뮬레이터를 새로 시작한다.
```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-safety
```
에뮬레이터 환경변수를 지정하고 8단계 시험을 실행한다.
```bash
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test --test-concurrency=1 test/phase8-*.test.js
```
빌드한다.
```bash
npm run build
```
빌드 후 화면 점검을 실행한다.
```bash
node test/ui-command8.mjs /tmp/ui8
```
```bash
node test/ui-command8b.mjs /tmp/ui8b
```
```bash
node test/ui-command8c.mjs /tmp/ui8c
```
```bash
node test/ui-command8d.mjs /tmp/ui8d
```
```bash
node test/ui-command8e.mjs /tmp/ui8e
```
```bash
node test/ui-command8f.mjs /tmp/ui8f
```
```bash
node test/ui-command8g.mjs /tmp/ui8g
```
7차 결과물 렌더 점검(LibreOffice·pdftotext 필요)은 시나리오 시험이 결과물을 저장하게 하고 연다.
```bash
P8T_SAMPLES=/tmp/p8t FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test test/phase8-t.test.js
```
```bash
node test/render8.mjs /tmp/p8t
```

## 시험 결과(1차)
- 8단계 새 시험: 단위 3건, API 1건, 화면 20항목 모두 통과
- 전체 332/332 통과(새 에뮬레이터), INIT OK, 빌드 통과

## 시험 결과(2차)
- 8단계 새 시험: 단위 5건, API 2건(`phase8-cc`·`phase8-cc2`), 화면 20항목 + 49항목 모두 통과
- 전체 335/335 통과(새 에뮬레이터), INIT OK, 빌드 통과
- 새 8단계 시험 포트는 3388부터

## 시험 결과(3차)
- 8단계 새 시험: 단위 5+7건(`phase8-unit`·`phase8-watch`), API 3건(`phase8-cc`·`phase8-cc2`·`phase8-cc3`), 화면 20 + 53 + 45항목 모두 통과
- 전체 343/343 통과(새 에뮬레이터), INIT OK, 빌드 통과
- 새 8단계 시험 포트는 3390부터

## 시험 결과(4차)
- 8단계 새 시험: 단위 5+7+5건(`phase8-unit`·`phase8-watch`·`phase8-plan`), API 4건(`phase8-cc`~`phase8-cc4`), 화면 20 + 53 + 45 + 39항목 모두 통과
- 전체 349/349(3차 343 + `phase8-plan` 5 + `phase8-cc4` 1) 통과(새 에뮬레이터), INIT OK, 빌드 통과
- 새 8단계 시험 포트는 3392부터
- 확정 보고서를 만드는 시험(`phase8-cc4`·`ui-exec55` 등)을 같은 에뮬레이터에서 이어 돌리면 Storage에 남은 확정본 때문에 '이미 확정본이 있습니다'가 날 수 있다(Firestore만 초기화되므로). 에뮬레이터를 새로 시작하면 된다

## 시험 결과(5차)
- 8단계 새 시험: 단위 5+7+5+6건(`phase8-unit`·`phase8-watch`·`phase8-plan`·`phase8-insight`), API 5건(`phase8-cc`~`phase8-cc5`), 화면 20 + 53 + 45 + 39 + 53항목 모두 통과
- 전체 356/356(4차 349 + `phase8-insight` 6 + `phase8-cc5` 1) 통과(새 에뮬레이터), INIT OK, 빌드 통과
- `phase55-security`의 열람자 쓰기 확인에서 본인 설정 경로 제외 목록에 `cc8/my/prefs`를 더했다(사유는 진행 기록 5차)
- 새 8단계 시험 포트는 3394부터

## 시험 결과(6차)
- 8단계 새 시험: 단위 `phase8-diag` 2건, API `phase8-cc6`(포트 3394) 1건, 화면 `ui-command8f`(포트 3396) 23항목 통과. 기존 화면 `ui-command8`~`ui-command8e` 다시 통과
- 전체 359/359(5차 356 + `phase8-diag` 2 + `phase8-cc6` 1) 통과(새 에뮬레이터), INIT OK, 빌드 통과
- 규모별 모의시험 `node test/perf8.mjs <결과.md>`(포트 3395, 에뮬레이터 자료를 지우고 대량 자료를 만든다 — 운영·공용 환경에서 실행 금지). 세 규모 전체는 1시간 이상 걸린다. `PERF8_SCALES=50x5x2000x200x1000`처럼 줄여 실행할 수 있다
- 새 8단계 시험 포트는 3397부터

## 시험 결과(7차)
- 전체 자동 시험: **360/360 통과**(새 에뮬레이터, 6차 359 + `phase8-t` 1, 이전 단계 시험 삭제·기준 완화 없음)
- 초기화 검사 INIT OK, `npm run build` 통과
- 8단계 화면 시험(빌드 후, 각각 새 에뮬레이터): `ui-command8` 20, `ui-command8b` 53, `ui-command8c` 45, `ui-command8d` 39, `ui-command8e` 53, `ui-command8f` 23, `ui-command8g` 30 — **263항목 모두 통과**(`useLoad` 수정 뒤 다시 실행한 결과)
- 일반회원 화면 `ui-member` 34항목 통과(시나리오 7)
- 보고서 결과물 렌더 `render8` 11항목 통과(PPTX 16:9·4:3, PDF 월간·1페이지(1쪽)·분기·연간, Excel 2종, 인쇄용 HTML — 한글 추출·깨진 글자 0·쪽 밖 글자 0)
- 첫 회귀 실행에서 `ui-command8e` 1항목('기본설정 복원')이 두 번 연속 실패 → 원인(`useLoad` 응답 순서 경쟁)을 고친 뒤 통과

## 주의
- 계산 캐시(`calcCached`): 키에 사용자·역할·사업장 범위·기준일·자료 판(rev·설정·사용자 판)·쓰기 순번이 들어간다. 자료를 바꾸지 않는 새 POST를 만들면 `server/app.js`의 `READ_POST`에 넣는다(넣지 않으면 그 요청마다 캐시가 비워진다 — 틀리지는 않고 느려질 뿐). 자료를 바꾸는 요청을 GET으로 만들지 않는다(캐시가 최대 60초 늦게 반영된다)
- 다른 서버 인스턴스(운영 Vercel 함수 여러 개)에서 records 밖 컬렉션(현장점검·교육계획·연간 계획)을 바꾸면 최대 60초 뒤 반영된다. 화면의 자료 기준 시각으로 확인한다
- 집계 점검에 항목을 더할 때는 '같은 조건, 다른 계산 경로'인지 확인한다(같은 함수를 두 번 부르면 비교 의미가 없다). 자료가 없는 값은 `null`로 넘겨 0과 구분한다
- 인사이트 키(`law:noTask`, `dup:<정규화 제목>|<사업장>` 등)는 `cc8_insights` 확인상태와 연결된다. 키 규칙을 바꾸면 담당자가 닫은 추천이 다시 나타난다.
- 인사이트·데이터 질문·모니터는 규칙 계산이다(AI 호출 없음). 위험 점수·사고 확률을 넣지 않는다. 새 질문은 `ASK8_QUERIES`와 `runAsk`에 함께 추가하고, 변경 요청 단어(`CHANGE_WORDS`)는 실행하지 않는다.
- 대형 모니터 공개 모드는 서버 `publicSafe`가 막을 키를 빼고 이메일·전화번호를 가린다. 모니터 응답에 새 필드를 넣을 때 개인·내부 정보면 `MON_BLOCK_KEYS`에 넣거나 공개 모드에서 빼고 `phase8-cc5`로 확인한다.
- 내 화면 설정(`cc8_prefs`)은 사용자별 문서 하나다. 화면 글자 크기·테마는 기존 화면 설정(`si:view`·`si:theme`)에 적용하므로 저장하지 않은 기기 설정은 그대로 둔다.
- 연간 업무계획의 회차 키는 회차 시작일이다. 일정을 바꾸면 서버가 순서대로 옮긴다(`remapOccurrences`). 회차 키 규칙을 바꾸면 저장된 실적·연결 업무(`planRef`)가 끊긴다.
- 업무지시 상태 10종은 기존 이행 절차(`flow`)에서 계산한다(`orderState`). 절차 이름을 바꾸면 함께 고친다.
- 경영진 보고 새 항목은 `MONTHLY_ITEMS`에서 `defaultOff`다. 기존 월간 보고 구성을 바꾸지 않기 위해서다.
- 종합상황실 수치는 `shared/dashboard.js`의 카드 정의를 그대로 쓴다. 카드 계산을 바꾸면 대시보드와 종합상황실이 함께 바뀐다. `phase8-cc` 시험의 수치 일치 확인이 이를 잡는다.
- 새 API를 사업장 계정에 열 때는 `server/access.js`의 `SITE_ALLOW`에 추가하고, 다른 사업장 404와 응답 미노출을 시험한다.
- 6·6.5단계(Safety Guardians 실제 연동)는 보류 상태를 유지한다.
- 종합상황실 스타일(`Command8.css`)은 전역 테마 변수(`--surface`·`--surface-2`·`--border`·`--text`·`--text-3`)만 쓴다. 정의되지 않은 변수를 쓰면 다크 모드에서 밝은 기본값이 적용된다(7차에 고친 오류). `ui-command8g`의 다크 모드 확인이 이를 잡는다.
- 새 8단계 시험 포트는 3399부터.
- 일일 브리핑 상태와 순서 기록은 사용자 문서 `users/{uid}/cc8/brief` 하나에 있다(상태 최근 500건, 범위별 기록 10개). 크기를 늘리지 않는다.
- 목표 실적은 저장하지 않고 조회할 때 계산한다. 지표를 바꾸면 `shared/kpi8.js`의 `METRICS`와 [KPI 정의서](PHASE8_KPI_DEFINITIONS.md)를 함께 고친다.
- 분모 0과 원천 자료 없음은 '평가 불가'다. 0%·100%·0건 실적으로 바꾸지 않는다.
- 조기경보는 저장하지 않고 조회할 때 계산한다. `cc8_alerts`에는 처리상태(해제 때의 근거 목록 포함)와 직접 등록한 긴급사항만 있다. 경보 키(`longOpen_사업장_분류` 등)를 바꾸면 기존 처리상태와 연결이 끊어지므로 바꾸지 않는다.
- 교육 '실시 완료'는 실시 기록(`held`)으로만 정한다. 교육자료 상태로 실시를 추정하는 코드를 넣지 않는다.
- 재해 사례 수는 선행 자료(`parentIncident`)로 묶은 사례 기준이다. 새 집계를 만들 때 후속 보도를 따로 세지 않는다.
