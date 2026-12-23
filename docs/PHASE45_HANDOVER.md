# 4.5단계 인수인계(Claude ↔ Codex)

갱신 2026-12-23. 이 문서만 읽고 이어서 작업할 수 있도록 적는다.

## 1. 브랜치·커밋
- 작업 브랜치: `feature/phase4.5-intelligence` (로컬). 기준 커밋 `a5b748a`(운영 main `20e0814` + 운영 확인 기록).
- 4.5 커밋: `238a4fd`(1~3차) → `27e00fd`(G·H) → `de27aec`(I·J) → `63408c4`(K) → `89fbbe0`(M) → `b216fbf`(N) → `288b4d7`(O) → `c241ffa`(R) → `b41d0ef`·`9276e43`(S) → `7ceef67`(문서·표) → `8845956`(시험 보고·최종 보고).
- **GitHub push 불가**: 이 세션의 GitHub 권한이 읽기 전용(403). 원격에는 4.5 커밋이 없다. 전달용 git 번들은 `handoff/`(저장소 제외 폴더)에 만들었다. 받는 쪽: `git fetch <번들 파일> feature/phase4.5-intelligence:feature/phase4.5-intelligence`.
- 미커밋 변경: 없음(문서 커밋 후 기준).

## 2. 단계 상태
- 완료: 4.5-A~R 구현·단위/통합 시험(진행 기록 `docs/PHASE45_PROGRESS.md`).
- 7차: S 전체 시험 153/153 통과, 화면 전수 점검(Chromium 6해상도) 진행·수정 완료, T 문서 작성 완료.
- 남은 작업(🟠): 동일 사건 기사 묶음·삭제 링크 표시(4.5-E 잔여), 넓은 표 카드형 전환, 사내 첫 화면 지연 로딩, 모바일 웹 푸시(외부 설정 필요), Firefox·WebKit 점검(브라우저 설치 필요).

## 3. 시험
- 전체(새 에뮬레이터 필수): CLAUDE.md의 `node --test --test-concurrency=1 test/*.test.js`(에뮬레이터 환경변수 지정) → 153/153.
- 4.5 단위: `node --test test/phase45.test.js`(에뮬레이터 불필요) → 19/19.
- 화면 전수 점검: `npm run build` 후 `node test/ui-sweep45.mjs <캡처 폴더> chromium`(에뮬레이터 자료를 지움, 운영 금지). 결과는 `docs/PHASE45_TEST_REPORT.md`.
- 실패 중인 시험: 없음.

## 4. 다음에 볼 파일
- `shared/today.js`, `shared/incidentFlow.js`, `shared/articleDiff.js`, `shared/searchAssist.js`, `shared/briefDelta.js`, `shared/calendarPlus.js`, `shared/scaleModel.js`(4.5 신규 규칙 모듈 — 모두 AI 호출 없음).
- 서버: `server/members.js`(가입 제한·약관·desk·스크랩 캐시·회원 목록 페이지), `server/recs.js`(진행 중·완료·나중에 알림), `server/backup36.js`(diff), `server/collect/plan.js`·`analyze.js`(대기열·시간대 배분).

## 5. 사용자 승인이 필요한 작업
운영 배포(main 병합), 운영 환경변수(가디언스·푸시 키), 운영 보안 규칙 배포(현재 필요 없음), 실제 알림·이메일 발송, 가디언스 실제 전송, GitHub 권한 연결(사용자가 GitHub 연결·Claude GitHub App 설치).

## 6. 지켜야 할 것
운영 데이터 변경·시험 금지, 운영 검증 계정은 사용자 재설정 후 조회만·확인 후 다시 잠금, 비밀값·개인정보·모델 식별자를 문서·커밋에 쓰지 않음.
