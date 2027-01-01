# 8.5단계 인수인계

갱신 2027-01-01(KST, 3차 완료 — 8.5단계 개발·시험·문서 마감). 작업 브랜치 `feature/phase8.5-refine`(기준점 main `dc48438`). **별도 승인 전 main 병합·운영 배포 금지.** 6·6.5단계 보류.

## 먼저 읽을 것
1. [계획](PHASE85_PLAN.md) — 범위(②+④)·제외·원칙
2. [진행 기록](PHASE85_PROGRESS.md) — 차수별 변경 파일·시험
3. [8단계 오류·제약](PHASE8_ISSUES.md) — G1·L1·P1 해결 표시, 남은 D2·I1·O1·63

## 현재 상태
- 1~3차 완료·push([최종 보고](PHASE85_FINAL_REPORT.md)·[시험 보고](PHASE85_TEST_REPORT.md)·[배포 안내](PHASE85_DEPLOYMENT_GUIDE.md)). 2027-01-01 운영 배포 완료(main `2ea8b14`) — 확인 결과는 PROJECT_STATUS.md. 다음 단계도 별도 승인 전 main 병합·운영 배포 금지.
- 데이터 구조: 새 컬렉션·환경변수·보안 규칙 변경 없음. 법령 변경 자료에 `lawStageManual`·`lawStageNote`·`lawStageBy`·`lawStageAt`(선택 필드, 없으면 자동 분류), 내 화면 설정 `widgets.<구성>.extra`(없으면 이전과 같음).

## 주의
- 법령 단계 지정값은 `updateRecord`의 `extra`로 저장한다. `sanitize`가 입력 항목 정의 밖 필드를 버리므로 patch로 넘기면 조용히 사라진다. 이력은 `addHistory(..., 'law-stage', ...)`로 직접 남긴다.
- 첨부 묶음은 원본 합계 `ZIP_MAX`(4MB, `shared/bundle.js`)까지. Vercel 함수 응답 크기 제한 때문이며, 넘으면 사업장을 골라 나눠 받는다.
- 묶음 요청(`POST /api/cc8/orders/:id/files/zip`)은 `READ_POST`에 있다 — 자료를 바꾸는 기능을 이 경로에 더하지 않는다.
- 위젯 섞기는 역할이 원래 볼 수 있는 구성의 위젯만. `arrangeWidgets`는 역할이 없으면 추가 위젯을 붙이지 않는다(저장값이 있어도 권한 밖 위젯은 표시 안 함).
- 메인 대시보드 상단 계산을 바꾸면 `shared/dashboard.js` 하나만 고친다(서버 `/api/cc8/dash`·브라우저 계산 모두 같은 함수 + `dashView`). 화면에 그리는 건수를 늘리면 `dashView`의 자르는 수도 함께 바꾼다. `phase85-cc2`가 서버 = 브라우저 계산 완전 일치를 확인한다.
- 사업장 상세 점검 조회는 사업장별 색인(`server/improve3.js` `inspectionsOfSite`·`docsIn`). 점검·개선·설비 연결 필드(`site`·`insId`·`linkedIns`)를 바꾸면 이 조회도 바꾼다. 같은 지적사항 개선 기록이 여럿일 때 결과를 전체 읽기와 같게 하려고 문서 번호 순으로 정렬한다.
- 날짜 의존 시험: 목표·기간 시험은 시험 자료 날짜가 속한 해로 목표를 만든다(1월 초 실행 실패 사례, 진행 기록 참조).

## 시험
- `node --test test/phase85-unit.test.js`(에뮬레이터 불필요)
- `test/phase85-cc.test.js`(포트 3399, 에뮬레이터 전용)
- `test/phase85-cc2.test.js`(포트 3401, 에뮬레이터 전용 — 대시보드 서버 집계·점검 색인 일치)
- `test/phase85-t.test.js`(포트 3402, 에뮬레이터 전용 — 실무 시나리오 7종·백업 포함)
- 화면 `node test/ui-refine85.mjs <폴더>`(빌드 후, 포트 3400) 44항목(다크 모드 명암비·좁은 화면 버튼 위치 포함)
- 규모 비교 `PERF8_SCALES=100x10x10000x1000x5000,1000x50x50000x5000x25000 node test/perf8.mjs <결과.md>`(에뮬레이터 전용, 자료를 지우고 대량 생성)
- 전체는 새 에뮬레이터에서 파일 하나씩(`--test-concurrency=1`). 새 8.5 시험 포트는 3403부터.
