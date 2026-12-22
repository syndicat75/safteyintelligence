# 4단계 진행 기록(Claude Code) · 2026-12-23 갱신

## 4.0 회원 서버 — 구현·에뮬레이터 검증 완료
기준점: 작업 전 `4d1eb77`(feature/phase4-platform). 운영 배포·main 병합 없음. 운영 데이터·환경변수 변경 없음.

| 영역 | 구현 위치 | 상태 |
|---|---|---|
| 4.0-A 가입·상태 | `shared/member.js`(아이디·비밀번호 규칙, 등급·상태 이름), `server/members.js` `attachMember`·`/api/auth/id-check`·`/api/me/withdraw` | 서버 완료. 기존 가입(브라우저 Firebase 가입) 그대로 재사용. 회원 문서 없는 기존 아이디 계정은 첫 요청 때 `members/{uid}` 자동 생성(호환) |
| 4.0-B 복구 | `/api/me/recovery/codes`(8개, 솔트 SHA-256만 저장, 재발급 시 이전 코드 무효), `/api/auth/recover`(코드 1회용, 실패 5회 30분 잠금, 사내 계정 제외), `/api/me/recovery/email`(등록·삭제, 미인증) | 서버 완료. 인증 메일 발송은 미설정(유료·외부 발송 금지) → 화면에 '관리자 설정 필요' 표시 예정 |
| 4.0-C 권한 | 회원은 `req.member`만 갖고 `req.user` 없음 → 기존 사내 API 전부 401/403 유지. 회원→회사 권한은 관리자 `/api/admin/members/:uid/company-role`(열람자·사업장·본사만, 관리자 불가) | 완료 |
| 4.0-D 공개범위 | 수집 자료 `pubVisibility`(public/''=회원/suspended)·`pubSummary`(관리자 확인 요약). `/api/pubadmin/articles` 관리자만. 일반 `/api/records` 경로로 공개범위·공개 콘텐츠 변경 차단(`pubWriteGuard`) | 완료 |
| 4.0-E 회원관리센터 | `/api/admin/members`(통계·목록·필터), `/:uid`(상세: 개인 메모·일정은 건수만), `/state`(정지·해제, Firebase 계정 비활성·세션 폐기), `/level`, `/restrict`(AI·다운로드), 조치 기록 `member_admin_log`, `/api/admin/member-settings` | 완료. 마지막 활성 관리자 권한 변경·중지 차단(`server/users.js`) |
| 4.0-F 마이페이지 데이터 | `personal/{uid}`(관심 업종·분야·키워드·법령, 알림, 화면, 위젯) + `personal/{uid}/items`(scrap·memo·event·folder·view·download·search·notif) | 완료. 회원·사내 사용자 공용, 본인 uid로만 접근 |
| 4.0-G 회원 AI | 설정 `memberService.ai`(기본 꺼짐, 등급 plus만, 1일 3·월 30·회원 전체 1일 20·20초 간격), 사내 한도 키 `limits3.memberDaily`(20) 분리, AI 미연동·실패·캐시 재사용은 차감 환원 | 완료(실제 Gemini 호출은 미시험) |
| 4.2-A·C·D·F·G·H·I | 맞춤 피드(규칙·이유), 반복 일정·ICS(`shared/personal.js`), 알림센터(열 때 생성, 주기·방해 금지, 외부 발송 없음), 웹 푸시는 `FCM_VAPID_KEY` 없으면 '관리자 설정 필요', 공개 자료실(`pub` 유형: 교육·서식·공지, 10개 공개 전 확인 항목, 예약·중지·폐기, 개정 시 버전·사유), 개인 브리핑(AI 미사용) | 서버 완료 |

새 Firestore 컬렉션: `members`, `personal`(+`items`), `member_admin_log`, `pub_stats`, `meta/member_usage`. 모두 서버(Admin SDK) 전용이며 보안 규칙 기본 거부로 브라우저 직접 접근 불가(규칙 배포 불필요).

검증: `node --test test/phase4.test.js test/member.test.js` 9/9, 에뮬레이터 `node --test --test-name-pattern='최초 설정|^4\.' test/api.test.js` 9/9, 빌드·INIT OK. 전체 `npm test` 재실행은 4.3에서 한다.

## 4.0·4.2 회원 화면 — 구현·브라우저 점검 완료(에뮬레이터)
- `client/src/pages/Member.jsx`·`Member.css`: 회원 셸(상단 검색·AI 비서·알림·계정, 좌측 메뉴 8개+브리핑·알림센터, 모바일 하단 메뉴 5개), 홈(요약 지표 클릭 이동·맞춤 정보·브리핑), 정보 피드(분류 탭·뉴스/카드/목록/표·필터·읽지 않은 자료·검색 지연 0.35초), 상세(출처·시행일 '원문 확인 필요'·요약 종류 구분·스크랩·메모·시행일 일정 추가), 자료실(교육·서식·공지, 서식 3구분, 다운로드), AI 비서(규칙 검색 + 관리자 허용 시 AI 초안), 나의 자료실(스크랩 폴더·태그·중요·원본 변경·일괄·CSV, 메모, 월/목록 달력·반복·ICS, 최근 열람, 다운로드 기록), 알림센터, 브리핑(인쇄), 마이페이지(계정·관심사·알림·화면·비밀번호·복구코드·복구 이메일·탈퇴). 해시 주소(`#/feed` 등) 사용.
- `client/src/pages/Auth.jsx`: 가입 시 아이디 중복 확인(0.5초 지연), 아이디·비밀번호 규칙 실시간 안내, 비밀번호 보기, 비밀번호 확인, 이용·개인정보 안내(요약, 정식 문안은 운영자 확정 필요) 확인, 가입 중단 표시, 복구코드 비밀번호 재설정 창, 비회원 공개 정보 보기.
- `client/src/pages/MemberAdmin.jsx`: `/members-admin` 회원 관리센터(통계 11종·목록·필터·상세·정지/해제·등급·기능 제한·회사 권한 부여·조치 기록·회원 서비스 설정), `/pubadmin` 공개자료 관리(작성·첨부·검토 요청·확인 10항목·게시·예약·중지·폐기·개정·정정 이력, 수집 자료 공개범위·확인 요약), `/member-preview` 회원 화면 미리보기(관리자 본인 개인자료로 표시, 계정 기능 비활성). 메뉴는 임시로 '17 환경설정' 아래(4.1 메뉴 개편 때 '09 관리센터'로 이동 예정).
- 서버: 가입 중단 시 새로 만든 아이디 계정(10분 이내 생성)은 서버가 삭제·차단, 기존 회원은 계속 사용.
- 브라우저 점검 `node test/ui-member.mjs <폴더>`(에뮬레이터 자료 초기화, 운영 금지): 22개 항목 통과(가입 UX·자동 로그인·맞춤 추천 이유·상세·스크랩·달력·알림·AI 꺼짐 안내·복구코드·모바일 하단 메뉴·360/768/1024/1366/1920px 가로 스크롤 없음·회원 관리센터·메모 미노출·미리보기). 화면 캡처 17장: `docs/phase4-screens/`.
- 확인된 기존 문제: `client/index.html`이 Pretendard 글꼴을 CDN(cdn.jsdelivr.net)에서 불러온다. 계획서는 CDN 미사용을 요구하므로 4.1에서 자체 제공으로 바꾼다.

## 4.1 사내 UI 개편 — 구현·브라우저 점검 완료(에뮬레이터)
- 메뉴 17그룹 → 9그룹(`shared/schema.js` `MENU`). **경로는 하나도 바꾸지 않아** 북마크·즐겨찾기·알림 링크가 그대로 동작. 기존 118개 항목 누락 0(자동 대조), 매핑표 [PHASE4_MENU_MAP.md](PHASE4_MENU_MAP.md).
- 디자인 토큰·글꼴 자체 제공·SVG 아이콘·사이드바 메뉴 검색·화면 설정·대시보드 위젯·모바일 하단 메뉴: [PHASE4_DESIGN_SYSTEM.md](PHASE4_DESIGN_SYSTEM.md) 상단 '적용 결과'.
- 서버: `GET /api/admin/members/summary`(관리자, 통계만 — 대시보드 관리자 요약 위젯용).
- 브라우저 점검 `node test/ui-company.mjs <폴더>`(에뮬레이터 초기화, 예시 자료로 최초 설정): 36항목 통과. 캡처 `docs/phase4-screens/c0*.png`.

## 4.3 검증·4.4 문서 — 완료(에뮬레이터·모의 AI), 운영 미확인
- 4.3-A: `test/api.test.js` '4.3-A 역할별 조회범위'(10개 역할 교차). 결과표 [PHASE4_PERMISSION_MATRIX.md](PHASE4_PERMISSION_MATRIX.md). 수정: 사이드바 즐겨찾기·최근 메뉴 사용자별 저장(`client/src/App.jsx`, 키 `si:navFav:<uid>`·`si:navRecent:<uid>`).
- 4.3-B: `test/perf.mjs`(에뮬레이터 전용, 가상 `[PERF]` 자료 후 삭제). 결과·구조 [PHASE4_COST_REPORT.md](PHASE4_COST_REPORT.md). 수정: `/api/auth/state`의 `member.articles` 최근 30건(필드 유지), `memberStats` 형식기 재사용, 회원 관리센터 기본 조회는 60초 캐시(새로고침만 fresh).
- 4.3-C: 시나리오 시험 2건 추가('4.3-C 시나리오 6·7·9·19·20·25'·'시나리오 14' 모의 Gemini), 회원 화면 시험에 비밀번호 변경·재로그인. 25개 결과표 [PHASE4_TEST_REPORT.md](PHASE4_TEST_REPORT.md).
- 발견·수정: `server/members.js`의 열람 이력·AI 비서 검색 이력·최근 접속 기록이 응답 뒤 비동기로 저장돼 서버리스에서 유실될 수 있었다 → 응답 전 저장(await).
- 최종 회귀 131/131(새 에뮬레이터), 회원 화면 27, 사내 화면 36, 빌드·INIT OK.
- 4.4: [최종 보고](PHASE4_FINAL_REPORT.md)(25개 항목, 개편 전후 캡처 `docs/phase4-screens/b0*`), ISSUES·OPERATION_GUIDE·PERMISSION_MATRIX·COST_REPORT·TEST_REPORT 갱신, PROJECT_STATUS·TODO·CHANGELOG·ARCHITECTURE·README 갱신.
- 데이터 구조 변경: 없음(4.0에서 추가한 새 컬렉션·필드 그대로). 관리자 설정 필요사항: [PHASE4_ISSUES.md](PHASE4_ISSUES.md) 상단 표.

## 남은 작업(순서)
1. ~~#44 회원 화면~~ 완료(위). 남은 회원 화면 보완: 통합 검색 자동완성·저장한 검색, 위젯 사용자 설정(회원 홈), 웹 푸시 실제 등록(VAPID 설정 후).
1-1. (원래 #44 설명) **회원 화면**: `client/src/pages/Member.jsx` 확장 — 가입 UX(중복 확인 `/api/auth/id-check`, 규칙 안내, 비밀번호 보기, 약관·개인정보 안내 자리), 회원 메뉴 8개, 피드(뉴스·카드·목록·표), 상세, 스크랩·메모·일정(ICS 내보내기는 `toIcs` 브라우저 생성), 알림센터, 브리핑(인쇄), 마이페이지(관심사·알림·화면·비밀번호 변경·복구코드·탈퇴). 관리자 화면: 회원관리센터·공개자료 관리·회원 화면 미리보기.
2. ~~#45 사내 UI 4.1~~ 완료(위). 후속 후보: 모바일 표 카드형 전환, 위젯 설정 서버 저장(기기 간 동기화), 통합검색 자동완성(4.1-I).
3. ~~#46 4.3 검증·4.4 문서~~ 완료(위). **남은 것은 사용자 승인 후 main 병합·운영 배포와 운영 확인뿐.**

## 이전 인계 기록

- 12월 23일 인계 문서 갱신 전 원격과 로컬 작업 브랜치는 모두 `988d9d7`, main은 `4fb35c8`이었다. 원격에서 main에 미병합된 브랜치는 `feature/phase4-platform` 하나다. 해당 브랜치 최신 커밋에서 작업한다. 과거 커밋으로 이동하지 않는다.
- 이전 인계 이후 GitHub와 현재 작업 트리에 추가 구현은 없었다. 다른 환경의 미저장 작업은 확인할 수 없다. 4.0-A부터 진행한다.
- [운영 점검](PHASE4_OPERATION_GUIDE.md) 4회 중 3회는 관리자 세션에 접근할 수 없어 미확인이다. 운영 조회와 격리 환경 개발은 독립적으로 진행할 수 있다.

## 12월 21일 최초 인계 당시 기록
- GitHub `syndicat75/safteyintelligence`의 `feature/phase4-platform` 최신 커밋에서 계속한다. 원격 main과 로컬 main 기준은 `4fb35c8`. 인계 직전 작업 트리와 stash는 비어 있었고 원격 미병합 브랜치는 없었다. 이전 3.6 브랜치로 돌아가지 않는다.
- **4단계는 요구사항 정리와 기존 코드 확인까지 완료했다. 4.0-A부터 구현·검증이 남았다.** 이번 인계는 문서만 변경했다. 데이터 구조·환경변수·운영 설정 변경, main 병합 및 운영 배포는 없다.
- 기존 `32beee6`의 아이디 가입·자동 로그인·공개 검색이 main에 통합됐다. `shared/member.js`의 회원 판정, `server/app.js`의 /api/auth/state, `server/member.js`의 공개 필드 제한, `client/src/App.jsx`의 회원 분기와 `client/src/pages/Member.jsx`를 재사용한다.
- 기존 3.6 운영 기록은 로컬 `codex/phase36-release-record`의 `a3b0c58`에 별도 보존했다. 핵심 확인 결과는 [운영 안내](PHASE4_OPERATION_GUIDE.md)에 옮겼다. 원격에서 이 로컬 커밋을 찾거나 병합할 필요가 없다.
- [메뉴](PHASE4_MENU_MAP.md) · [디자인](PHASE4_DESIGN_SYSTEM.md) · [권한](PHASE4_PERMISSION_MATRIX.md) · [테스트](PHASE4_TEST_REPORT.md) · [비용](PHASE4_COST_REPORT.md) · [미해결 사항](PHASE4_ISSUES.md). 이 문서들의 요구사항은 구현 결과와 구분한다.

## 다음 AI가 가장 먼저 해야 할 작업

`git fetch origin` 후 `feature/phase4-platform` 최신에서 시작한다. 4단계 개발·검증은 끝났다. 사용자가 main 병합·운영 배포를 승인했는지 먼저 확인한다. 승인 전에는 배포하지 않고, 필요하면 [미해결 사항](PHASE4_ISSUES.md)의 후속 과제(관리자 결정이 필요 없는 성능 개선)만 진행한다. 승인되면 [운영 안내](PHASE4_OPERATION_GUIDE.md) '4단계 배포 절차'를 따른다. 전체 시험은 새 에뮬레이터에서 `CLAUDE.md` 방법으로 실행한다.
