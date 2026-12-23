# 5단계 인수인계

갱신 2026-12-23 (5-T 종료)

## 1. 위치
| 항목 | 값 |
|---|---|
| 최신 브랜치 | `feature/phase5-ai-platform` (GitHub push 완료) |
| 기준 커밋 | `9b0c97c` (4.5단계 기록 커밋) |
| 운영 main | `03c7b69` (작업 브랜치의 조상, 충돌 없이 병합 가능 — 2026-12-23 확인) |
| 마지막 완료 커밋 | 이 문서를 포함한 5-T 문서 마감 커밋(`git log -1 origin/feature/phase5-ai-platform`로 확인) |
| 미커밋 변경 | 없음 |

## 2. 진행 상태
- 완료: 5-A ~ 5-T 전 항목.
  - 5-Q는 인텔리전스 쪽만 했습니다. 가디언스 수신 함수는 상대 저장소 작업이라 미구현입니다.
  - 5-L 자동화는 기능만 있고 운영 규칙은 꺼져 있습니다.
- 진행 중: 없음.
- 다음 개발번호: 없음(5단계 종료). 다음 단계 요청을 기다립니다. 남은 일은 [TODO](../TODO.md) '5단계 이후'.

## 3. 다음에 할 일
1. (승인 후) 운영 배포 — [배포 안내](PHASE5_DEPLOYMENT_GUIDE.md) 3절 순서. 배포 후 번들 일치·health·자체 진단, 운영 로그인 조회 확인.
2. 운영 확인 결과를 `PROJECT_STATUS.md`·`CHANGELOG.md`·[시험 보고](PHASE5_TEST_REPORT.md) 미검증 항목에 기록.
3. 다음 수정 대상 후보: 관리자 첫 화면 자료 나눠 받기(`server/app.js` `/api/bootstrap`, 클라이언트 `client/src/store.jsx`), 수집 자료 동일 사건 묶음(4.5-E 잔여).

## 4. 시험
| 시험 | 명령 | 마지막 결과 |
|---|---|---|
| 전체 | CLAUDE.md '시험·빌드 방법'의 전체 실행(새 에뮬레이터 필수, 환경변수 지정, 파일 하나씩) | 185/185 |
| 단위(에뮬레이터 불필요) | `node --test test/phase45.test.js test/phase5.test.js` | phase5 20/20 |
| 화면 전수 | `npm run build` 후 `node test/ui-sweep45.mjs <폴더> chromium` | 553/553 |
| 회원·사내 화면 | `node test/ui-member.mjs <폴더>`, `node test/ui-company.mjs <폴더>` | 27/27, 72/72 |
| 캘린더 | `node test/ui-calendar5.mjs` | 6/6 |
| 생성 파일 | `node test/render5.mjs <폴더>` → `soffice --headless --convert-to pdf`, `pdftoppm` | 7종 확인 |
- 화면·생성 파일 스크립트는 에뮬레이터 자료를 지웁니다. 전체 시험과 동시에 실행하지 마세요.
- 실패한 시험: 없음. 미검증: Firefox·WebKit, 운영 환경, 실제 AI 응답 품질, 가디언스 서버 간 전송.

## 5. 저장 구조(5단계 추가)
- records 유형 `obligation`, `ra` 작업표 필드.
- 컬렉션(브라우저 기본 거부):
  - `automations`, `automation_runs`
  - `ai_answers`(질문 원문·계정 없음)
  - `ai_feedback`(작성자 uid는 서버에만)
  - `users/{uid}/assistant_history`(본인)
- 회원 개인 설정 `prefs.excludeKeywords`·`excludeAgencies`.

## 6. 미해결 오류·주의
- 미해결 오류: 없음.
- 5-T에서 고친 '문장 앞 숫자 삭제' 오류는 **이미 만든 운영 PPT·홍보물에 자동 반영되지 않습니다**. 담당자가 다시 만들어야 하며, 일괄 재처리는 승인이 필요합니다.
- 필요한 환경설정: 새 환경변수 없음, 보안 규칙 재배포 불필요.

## 7. 승인 필요 사항
- main 병합·운영 배포
- 운영 자동화 규칙 켜기
- 가디언스 공유 비밀키 등록·실제 전송(상대 저장소 변경 포함)
- 운영 자료 일괄 재처리(예: 기존 PPT 다시 만들기)
- 유료 OCR·AI 도입
