# 8단계 인수인계

다음 작업자(Claude Code·Codex)는 이 문서 → [진행 기록](PHASE8_PROGRESS.md) → [요구사항 추적표](PHASE8_REQUIREMENTS.md) 순서로 읽는다.

## 현재 상태
| 항목 | 내용 |
|---|---|
| 작업 브랜치 | `feature/phase8-command-center`(원격에 push함) |
| 기준 커밋 | `e8b7d11`(운영 main과 같음) |
| 최신 커밋 | 3차 커밋(이 문서가 들어간 커밋, `git log -1 origin/feature/phase8-command-center`로 확인). 1차 `d433cfd`, 2차 `61125b2` |
| 미커밋 작업 | 없음 |
| 완료한 작업 | 1차 — 8-A 진단, 8-R 공통 집계기준, 8-S 서버 권한 범위, 핵심 흐름. 2차 — 8-B 탭 7종, 8-C 일일 브리핑(분량·상태·순서 고정), 8-D 사업장 카드·비교표·묶음·상세, 8-E KPI·목표관리([KPI 정의서](PHASE8_KPI_DEFINITIONS.md)). 3차 — 8-F 조기경보(14종·5단계·병합·해제 후 새 근거 재알림·기준값·직접 등록), 8-G 법령·정책 관제(단계·목록 9종·기한 3종), 8-H 산업재해 분석(사례 묶음·내부/외부), 8-I 위험성평가 통합, 8-J 연간 교육계획(실시≠제작) |
| 진행 중인 작업 | 없음 |
| 다음 작업 번호 | 4차: 8-K·8-L·8-M |
| 다음에 열 파일 | `shared/watch8.js`(조기경보·법령·재해·위험성평가·교육 규칙), `server/watch8.js`(3차 API), `client/src/pages/Command8Tabs3.jsx`(3차 화면), `shared/command8.js`·`shared/kpi8.js`·`server/command8.js`(1·2차), `client/src/pages/Command8.jsx`(탭 9종) |
| 운영 배포 여부 | 미배포. main 병합·운영 배포는 사용자 승인이 필요하다 |
| 사용자 설정 필요 | 없음(새 환경변수·보안 규칙 변경 없음. 새 컬렉션 `cc8_goals`·`cc8_alerts`·`cc8_edu`와 `users/{uid}/cc8/brief`는 기본 거부 규칙으로 서버만 접근. 운영 적용 후 관리자가 조기경보 기준값을 확인) |
| 오류·미해결 | 진단 A-05(7.5 운영 일시 403, 재현 안 됨) 관찰 중 |

## 다음 명령
에뮬레이터를 새로 시작한다.
```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-safety
```
에뮬레이터 환경변수를 지정하고 8단계 시험을 실행한다.
```bash
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test test/phase8-unit.test.js test/phase8-watch.test.js test/phase8-cc.test.js test/phase8-cc2.test.js test/phase8-cc3.test.js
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

## 주의
- 종합상황실 수치는 `shared/dashboard.js`의 카드 정의를 그대로 쓴다. 카드 계산을 바꾸면 대시보드와 종합상황실이 함께 바뀐다. `phase8-cc` 시험의 수치 일치 확인이 이를 잡는다.
- 새 API를 사업장 계정에 열 때는 `server/access.js`의 `SITE_ALLOW`에 추가하고, 다른 사업장 404와 응답 미노출을 시험한다.
- 6·6.5단계(Safety Guardians 실제 연동)는 보류 상태를 유지한다.
- 일일 브리핑 상태와 순서 기록은 사용자 문서 `users/{uid}/cc8/brief` 하나에 있다(상태 최근 500건, 범위별 기록 10개). 크기를 늘리지 않는다.
- 목표 실적은 저장하지 않고 조회할 때 계산한다. 지표를 바꾸면 `shared/kpi8.js`의 `METRICS`와 [KPI 정의서](PHASE8_KPI_DEFINITIONS.md)를 함께 고친다.
- 분모 0과 원천 자료 없음은 '평가 불가'다. 0%·100%·0건 실적으로 바꾸지 않는다.
- 조기경보는 저장하지 않고 조회할 때 계산한다. `cc8_alerts`에는 처리상태(해제 때의 근거 목록 포함)와 직접 등록한 긴급사항만 있다. 경보 키(`longOpen_사업장_분류` 등)를 바꾸면 기존 처리상태와 연결이 끊어지므로 바꾸지 않는다.
- 교육 '실시 완료'는 실시 기록(`held`)으로만 정한다. 교육자료 상태로 실시를 추정하는 코드를 넣지 않는다.
- 재해 사례 수는 선행 자료(`parentIncident`)로 묶은 사례 기준이다. 새 집계를 만들 때 후속 보도를 따로 세지 않는다.
