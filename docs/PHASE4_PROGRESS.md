# 4단계 Claude Code 인계 · 2026-12-21

## 시작점
- GitHub `syndicat75/safteyintelligence`의 `feature/phase4-platform` 최신 커밋에서 계속한다. 원격 main과 로컬 main 기준은 `4fb35c8`. 인계 직전 작업 트리와 stash는 비어 있었고 원격 미병합 브랜치는 없었다. 이전 3.6 브랜치로 돌아가지 않는다.
- **4단계는 요구사항 정리와 기존 코드 확인까지 완료했다. 4.0-A부터 구현·검증이 남았다.** 이번 인계는 문서만 변경했다. 데이터 구조·환경변수·운영 설정 변경, main 병합 및 운영 배포는 없다.
- 기존 `32beee6`의 아이디 가입·자동 로그인·공개 검색이 main에 통합됐다. `shared/member.js`의 회원 판정, `server/app.js`의 /api/auth/state, `server/member.js`의 공개 필드 제한, `client/src/App.jsx`의 회원 분기와 `client/src/pages/Member.jsx`를 재사용한다.
- 기존 3.6 운영 기록은 로컬 `codex/phase36-release-record`의 `a3b0c58`에 별도 보존했다. 핵심 확인 결과는 [운영 안내](PHASE4_OPERATION_GUIDE.md)에 옮겼다. 원격에서 이 로컬 커밋을 찾거나 병합할 필요가 없다.
- [메뉴](PHASE4_MENU_MAP.md) · [디자인](PHASE4_DESIGN_SYSTEM.md) · [권한](PHASE4_PERMISSION_MATRIX.md) · [테스트](PHASE4_TEST_REPORT.md) · [비용](PHASE4_COST_REPORT.md) · [미해결 사항](PHASE4_ISSUES.md). 이 문서들의 요구사항은 구현 결과와 구분한다.

## 다음 AI가 가장 먼저 해야 할 작업

git status -sb와 git fetch origin 후 원격 작업 브랜치 및 main과 차이를 확인한다. PHASE4_PLAN.md 전체를 읽고 독립 demo-safety에서 가입 → 자동 로그인 → 로그아웃 → 재로그인과 회사 API 접근 거부 시험을 추가한다. 기존 회사 계정과 권한을 유지한다.
