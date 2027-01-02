# AGENTS.md — Codex(및 기타 AI 에이전트) 작업 지침

> 2027-01-02 · 11단계(현장 기록 보완) 1~2차 완료: `feature/phase11-fieldrecord`에서 [인수인계](docs/PHASE11_HANDOVER.md)·[진행 기록](docs/PHASE11_PROGRESS.md)을 먼저 읽는다. 1차 = 오프라인 사진 대기열(`client/src/outbox.js`·`Outbox.jsx`, 브라우저 IndexedDB `si-outbox`, 같은 사진 409 `duplicate: true`)·두 번째 탭 로그아웃 수정(`setPersistence` 다시 넣지 않음). 2차 = 음성 메모(`server/voice.js`, 점검 사진·점검표 항목, 글자 변환·외부 전송 없음, Storage `voice11/`)·앱 안 설비 QR 스캔(`client/src/QrScan.jsx`, 같은 주소 `/q/<32자리>`만 엶)·사업장 계정 점검·사진 삭제 허용 되살림(`server/access.js` 줄 끝 `//` 뒤에 규칙을 붙이면 꺼진다). 시험 `test/phase11-outbox.test.js`(포트 3416)·`test/phase11-voice.test.js`(포트 3418), 화면 `node test/ui-outbox11.mjs <폴더>`(포트 3417) 51항목·`node test/ui-field11.mjs <폴더>`(빌드 후, 포트 3419, ffmpeg 필요) 51항목, 전체 378/378. 3차 = 통합 시험·문서·최종 보고. 새 11단계 시험 포트는 3420부터. 별도 승인 전 main 병합·운영 배포 금지. 6·6.5단계 보류.

> 2027-01-01 · 10단계(현장점검 편의 보완) 1~3차 개발·통합 시험 완료: `feature/phase10-fieldwork`에서 [최종 보고](docs/PHASE10_FINAL_REPORT.md)·[시험 보고](docs/PHASE10_TEST_REPORT.md)·[배포 안내](docs/PHASE10_DEPLOYMENT_GUIDE.md)·[인수인계](docs/PHASE10_HANDOVER.md)를 먼저 읽는다. 1차 위험지도 PDF 도면·핀/구역 끌어 옮기기·되돌리기, 2차 점검 사진 손그림 위험부위·사진 순서·공통 설명. 시험 `test/phase10-map.test.js`(포트 3411)·`test/phase10-photo.test.js`(포트 3413)·통합 `test/phase10-t.test.js`(포트 3415, `P10T_SAMPLES=<폴더>` → `node test/render10.mjs <폴더>`), 화면 `node test/ui-field10.mjs <폴더>`(포트 3412) 45항목·`node test/ui-photo10.mjs <폴더>`(포트 3414) 73항목(빌드 후), 전체 374/374. 2027-01-01 운영 배포 완료(main `e2d2e32`, 번들·health·selftest·PDF 작업 파일 확인). 위험지도 핀·구역은 `changePins`(트랜잭션) 안에서 현재 값으로 고친다. 손그림 점은 `{x,y}` 객체(Firestore는 배열 안 배열 불가)이고 바깥 사각형 `box`를 늘 함께 저장한다. 새 10단계 시험 포트는 3416부터. 별도 승인 전 main 병합·운영 배포 금지. 6·6.5단계 보류.

> 2027-01-01 · 9단계(첫 화면 속도 개선) 1~3차 개발·통합 시험 완료: `feature/phase9-fastload`에서 [최종 보고](docs/PHASE9_FINAL_REPORT.md)·[시험 보고](docs/PHASE9_TEST_REPORT.md)·[배포 안내](docs/PHASE9_DEPLOYMENT_GUIDE.md)·[인수인계](docs/PHASE9_HANDOVER.md)를 먼저 읽는다. 시험 `test/phase9-fast.test.js`(포트 3403·3408)·통합 `test/phase9-t.test.js`(포트 3409·3410, 서버 두 개), 화면 `node test/ui-fast9.mjs <폴더>`(빌드 후, 포트 3405) 39항목, 측정 `node test/perf9.mjs`, 전체 371/371. 2027-01-01 운영 배포 완료(main `247d628`, 번들·health·selftest·조회 확인). 날짜 형식기를 함수 안에서 호출마다 만들지 않는다(자료 1만 건에서 1초 이상). 재접속 브라우저 보관본은 공개 수집자료(수집함)만(`client/src/bootCache.js`) — 자료를 바꾸면 변경 번호(rev)를 반드시 올린다. 새 9단계 시험 포트는 3411부터. 다음 단계도 별도 승인 전 main 병합·운영 배포 금지. 6·6.5단계 보류.

> 2027-01-01 · 8.5단계 1~3차 개발·통합 시험 완료, 2027-01-01 운영 배포 완료(main `2ea8b14`, 번들·health·selftest·조회 확인): `feature/phase8.5-refine`에서 [최종 보고](docs/PHASE85_FINAL_REPORT.md)·[시험 보고](docs/PHASE85_TEST_REPORT.md)·[배포 안내](docs/PHASE85_DEPLOYMENT_GUIDE.md)·[인수인계](docs/PHASE85_HANDOVER.md)를 먼저 읽는다. 시나리오 시험 `test/phase85-t.test.js`(포트 3402), 화면 `ui-refine85` 44항목, 전체 367/367. 새 8.5 시험 포트는 3403부터. 별도 승인 전 main 병합·운영 배포 금지. 6·6.5단계 보류.

> 2027-01-01 · 8.5단계 2차 완료(② 메인 대시보드 서버 집계 `GET /api/cc8/dash`·사업장 상세 점검 사업장별 색인): 시험 `test/phase85-cc2.test.js`(포트 3401), 화면 `ui-refine85` 31항목, 전체 366/366. 대시보드 상단 계산은 `shared/dashboard.js`(+`dashView`) 하나로 서버·브라우저가 같이 쓴다. 새 8.5 시험 포트는 3402부터. 별도 승인 전 main 병합·운영 배포 금지.

> 2027-01-01 · 8.5단계(8단계 보완 ②+④) 1차 완료: `feature/phase8.5-refine`에서 [인수인계](docs/PHASE85_HANDOVER.md)·[진행 기록](docs/PHASE85_PROGRESS.md)을 먼저 읽는다. 1차 = G1 법령 단계 직접 지정·L1 업무지시 첨부 묶음·담당자별 통계·P1 위젯 섞기. 시험 `test/phase85-unit.test.js`·`test/phase85-cc.test.js`(포트 3399), 화면 `node test/ui-refine85.mjs <폴더>`(빌드 후, 포트 3400), 새 8.5 시험 포트는 3401부터. 목표·기간 시험은 시험 자료 날짜가 속한 해로 목표를 만든다(1월 초 실패 사례). 별도 승인 전 main 병합·운영 배포 금지. 6·6.5단계 보류.

> 2026-12-26 · 8단계(AI 안전보건 종합상황실·지능형 업무관제) 1~7차 개발·통합 시험 완료, 2026-12-26 운영 배포 완료(main `692da97`, 번들·health·selftest 확인): `feature/phase8-command-center`에서 [최종 보고](docs/PHASE8_FINAL_REPORT.md)·[인수인계](docs/PHASE8_HANDOVER.md)·[배포 안내](docs/PHASE8_DEPLOYMENT_GUIDE.md)를 먼저 읽는다. 7차 = 75개 시험 항목·실무 시나리오 7종·9종 해상도·회귀·문서 19종(다크 모드 가독성 오류 수정 포함). 별도 승인 전 main 병합·운영 배포 금지. 6·6.5단계 보류.

> 2026-12-26 · 7.5단계 1~7차 개발·모의 검증 완료(7차 = 75개 시험·실무 시나리오 5종·문서 17종): `feature/phase7.5-improvement`에서 [최종 보고](docs/PHASE75_FINAL_REPORT.md)·[시험 보고](docs/PHASE75_TEST_REPORT.md)·[인수인계](docs/PHASE75_HANDOVER.md)를 먼저 읽는다. 2026-12-26 운영 배포 완료(main `24f6d1c`, 번들·health·selftest 확인). 다음 단계도 별도 승인 전 main 병합·운영 배포 금지. 6·6.5단계 보류.

> 2026-12-25 · 7.5단계(개선 전후 비교) 진행 중: `feature/phase7.5-improvement`에서 [인수인계](docs/PHASE75_HANDOVER.md)·[진행 기록](docs/PHASE75_PROGRESS.md)을 먼저 읽는다. 별도 승인 전 main 병합·운영 배포 금지. 6·6.5단계 보류.

> 2026-12-25 · 5.5단계 완료: A~S 운영 배포(main `584ebbc`), 55-T 통합 시험·문서 마감 — [최종 보고](docs/PHASE55_FINAL_REPORT.md), [인수인계](docs/PHASE55_HANDOVER.md). 다음 단계도 별도 승인 전 main 병합·운영 배포·운영 규칙 배포 금지.

> 2026-12-24 · 5.5단계 인계는 `feature/phase5.5-quality`에서 [인수인계](docs/PHASE55_HANDOVER.md)와 [진행 기록](docs/PHASE55_PROGRESS.md)을 먼저 읽는다. 별도 승인 전 main 병합·운영 배포·운영 규칙 배포 금지. 아래 5단계 안내는 과거 기록이다.

> 2026-12-23 · 5단계 인계는 `feature/phase5-ai-platform`에서 [인수인계](docs/PHASE5_HANDOVER.md)와 [진행 기록](docs/PHASE5_PROGRESS.md)을 먼저 읽는다. 별도 승인 전 main 병합·운영 배포·운영 자동화 켜기 금지. 아래 4.5단계 안내는 과거 기록이다.

> 2026-12-23 · 4.5단계 인계는 `feature/phase4.5-intelligence`에서 [인수인계](docs/PHASE45_HANDOVER.md)와 [진행 기록](docs/PHASE45_PROGRESS.md)을 먼저 읽는다. 별도 승인 전 main 병합·운영 배포 금지. 아래 4단계 안내는 과거 기록이다.

> 2026-12-21 · 4단계 인계는 `feature/phase4-platform`에서 [진행 기록](docs/PHASE4_PROGRESS.md)과 [전체 요청](docs/PHASE4_PLAN.md)을 먼저 읽는다. 별도 승인 전 main 병합·운영 배포 금지.
아래 3.6 작업 브랜치 안내는 과거 기록이다.

> 2026-12-21 3.6 보완은 로컬 `codex/phase36-intake`에서 진행한다. [전체 요청](docs/PHASE36_FOLLOWUP.md)과 [진행 기록](docs/PHASE36_PROGRESS.md)을 먼저 읽는다. 회사자료 미등록은 정상이며 별도 승인 전 main 병합·운영 배포를 하지 않는다.

> OpenAI Codex 등 AI 에이전트가 이 저장소에서 작업할 때 가장 먼저 읽는 문서입니다. Claude Code 용 `CLAUDE.md` 와 같은 규칙을 공유합니다.
> 두 AI 가 번갈아 작업하므로, 한쪽 문서의 공통 규칙을 바꾸면 다른 쪽도 같이 바꿉니다.

## 2026-12-20 교대 개발 시작점
- 저장소는 syndicat75/safteyintelligence. GitHub 기본 브랜치가 과거 Claude 브랜치일 수 있으므로 반드시 `origin/main`을 직접 확인한다. 관리센터 코드 7eb45a7과 운영 검증 ef73a6b가 모두 조상이어야 한다. 인계 후에는 두 커밋으로 되돌리지 않는다.
- 먼저 `git status -sb`, `git remote -v`, `git fetch origin`, `git log -5 --oneline origin/main` 확인. 미커밋 작업을 보존하고 최신 main에서 새 작업 브랜치를 만든다. 이미 통합된 이전 작업 브랜치를 다시 병합하지 않는다.
- 다음 점검은 [운영 안내](docs/OPERATIONS_CHECK.md)의 관리센터 첫 정기 실행이다. 실제 확인 전에는 대기 감소를 단정하지 않는다. 운영 검증은 조회만 하고 실제 실행·재등록·소급 반영·규칙 배포는 별도 승인 범위를 확인한다.
- 전체 시험은 새 로컬 demo-safety에서만 실행한다. test/api.test.js가 해당 에뮬레이터의 인증·문서 데이터를 초기화하므로 기존 실행 환경이나 운영 자격증명을 사용하지 않는다.

## 공통 작업 규칙 (Claude Code · Codex 동일)
1. 작업 시작 전 공통 인수인계 문서를 확인한다. (`PROJECT_STATUS.md` → `TODO.md` → `ARCHITECTURE.md` → `CHANGELOG.md` → 관련 `docs/`)
2. 작업 완료 시 진행 상황과 변경 이력을 갱신한다. (`PROJECT_STATUS.md`, `CHANGELOG.md`, 필요하면 `TODO.md`·`docs/PHASE3_PROGRESS.md`)
3. 미완료 작업은 다음 AI가 이어서 작업할 수 있도록 구체적으로 기록한다. (무엇을·어느 파일에서·어디까지 했고·다음 단계와 확인 방법)
4. 기존 기능을 임의로 삭제하지 않는다.
5. 비밀키와 개인정보를 문서에 기록하지 않는다. (환경변수는 이름과 용도만, 계정 주소·비밀번호·실명·연락처 금지)
6. 문서는 한국어로 작성한다.

## 프로젝트 한눈에 보기
- **Safety Intelligence(세이프티 인텔리전스)**: 레미콘·석산·아스콘 사업장 안전보건 담당자용 산업안전보건 정보 수집·분석·업무관리 웹앱.
- 운영: https://safteyintelligence.vercel.app — GitHub `main` push 시 Vercel 자동 배포(2~3분).
- 스택: React 19 + Vite(`client/`) / Express 5(`server/app.js`) → Vercel 함수 `api/index.js` / Firebase Firestore·Auth·Storage / Gemini(무료 등급) / Vercel Cron(수집 06:10, AI 07:30·11:30·16:30 KST 목표).
- 상세 구조·DB·배포·외부 API·환경변수: `ARCHITECTURE.md`. 현황·알려진 문제: `PROJECT_STATUS.md`. 할 일: `TODO.md`. 이력: `CHANGELOG.md`.

## 반드시 지킬 운영 원칙
- 기존 Firebase 운영 데이터 삭제·초기화 금지. 관리번호·첨부파일·사용자 권한·검토/승인 기록 유지. 기존 데이터 구조와 하위 호환(새 기능은 새 `type`·새 필드 추가 방식).
- 운영환경에 가상 사업장·임의 실적·시험 자료·대량 시험 알림 등록 금지. 예시 자료는 반드시 `[DEMO]`/예시로 표시.
- 확인되지 않은 법령·조문·시행일·공식 심사기준·재해사례를 만들지 않음. AI 결과는 'AI 초안'으로 구분, 담당자 확정 결과와 섞지 않음. AI 연동이 안 됐으면 분석 완료처럼 표시하지 않음.
- API 키·비밀키는 서버에서만 사용(브라우저·소스코드·GitHub·로그 노출 금지). Vercel 환경변수 값을 복호화·출력하지 않음. 기존 환경변수 임의 삭제 금지.
- 유료 서비스 가입·유료 API/모델 자동 전환 금지. Firebase·AI 사용료 최소화(records 크기 증가 주의).
- 개인정보·회사 내부 기밀자료를 무료 AI API로 보내지 않음(가림 처리, '민감' 문서 차단).
- 이메일·문자·외부 메신저 발송, 외부 게시, 외부 시스템(세이프티 가디언스 등) 데이터 변경은 관리자 승인 없이 실행 금지. 가디언스 저장소는 읽기 전용 확인만.
- 공개 게시판 수집은 이용약관·robots.txt 준수, 로그인·CAPTCHA·접근제한 우회 금지, SSRF 차단 유지(`server/netguard.js`).
- 운영 데이터에 영향을 주는 대량 변경은 미리보기(사전 검증) → 별도 실행 → 복구 가능 구조로. 업종 재분류 등 승인 대기 항목을 임의 적용하지 않음.
- UI: 기존 네이비·블루 계열 디자인 유지, 한글 중심, PC·모바일 지원, 날짜는 한국 표준시.
- 외부 연동·자동화가 안 되는 기능은 화면에 제한사항을 명확히 표시. 확인하지 못한 기능을 정상이라고 보고하지 않고, 일부만 구현했으면 전체 완료라고 보고하지 않음.
- 개발 전 복구 가능한 Git 기준점 확보(커밋 번호를 진행 문서에 기록).

## 수정 시 주의사항
- `server/app.js` 는 라우트가 모여 있는 큰 파일 — 수정 후 반드시 아래 초기화 검사(INIT OK) 통과. 무거운 라이브러리는 `createRequire` 로 필요할 때만 로드(배포 환경 ESM 오류로 과거 5~8분 장애).
- 큰 본문(추출 텍스트·슬라이드·보고서 본문)을 `records` 에 넣지 말 것 → Storage(`texts/`, `ppt/`, `creative/`, `execreport/`) 또는 별도 컬렉션.
- 새 설정 키는 `server/store.js` 의 `DEFAULT_SETTINGS` 에도 추가해야 저장 시 사라지지 않음.
- 권한: 사업장 계정(`site`)은 `server/access.js` 의 `SITE_ALLOW`·`canSee` 로 제한 — 새 API 를 만들면 사업장 계정 노출 여부를 반드시 시험.
- 보안 규칙은 `server/rules.js` 와 `firestore.rules`/`storage.rules` 를 함께 수정(`npm run rules:write`). 운영 적용은 관리자 '보안 규칙 다시 배포'.
- 상태 배지(`shared/status.js`)는 기록된 값으로만 표시 — 근거 없는 상태 표시 추가 금지.
- AI 호출은 `server/ai3.js` 의 `aiJson`(가림→길이→캐시→한도→대용량 확인) 경로를 사용.
- `firebase-debug.log`, `firestore-debug.log`, `dist/` 는 커밋하지 않음(.gitignore).

## 시험·빌드 방법
```bash
npm ci
```
```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-safety
```
```bash
npm test
```
```bash
npm run build
```
```bash
node --no-experimental-detect-module -e "import('./server/app.js').then(()=>{console.log('INIT OK');process.exit(0)}).catch(e=>{console.error(e);process.exit(1)})"
```
- `npm test` = `node --test test/*.test.js` (에뮬레이터 필요). 2026-12-20 기준 103/103 통과(3.5단계 99건 + 수집·분석 분리 4건). **전체 실행 전 에뮬레이터를 새로 시작**(부분 실행 자료가 남으면 실패).
- 2026-12-26 8단계 7차(8-T) 후 시나리오 시험 `test/phase8-t.test.js`(포트 3397, 실무 시나리오 1~6·기기 간 설정·8단계 컬렉션 백업 복원, `P8T_SAMPLES=<폴더>`면 보고서 결과물 저장 → `node test/render8.mjs <폴더>` 렌더 점검, LibreOffice·pdftotext 필요), 화면 `node test/ui-command8g.mjs <폴더>`(빌드 후, 포트 3398) 30항목, 전체 360/360(6차 359 + `phase8-t` 1) 통과(새 에뮬레이터, 배포 후 법령 시행일 수정 뒤 361/361). 75개 항목 추적표는 docs/PHASE8_TEST_REPORT.md. `Command8.css`는 전역 테마 변수만 쓴다(정의되지 않은 변수는 다크 모드에서 밝은 기본값이 된다). 새 8단계 시험 포트는 3399부터.
- 2026-12-26 8단계 6차 후 6차 시험 `test/phase8-diag.test.js`(에뮬레이터 불필요)·`test/phase8-cc6.test.js`(포트 3394, 8단계 조회 API 25개 × 6역할 권한 전수), 화면 `node test/ui-command8f.mjs <폴더>`(빌드 후, 포트 3396), 규모별 성능 모의시험 `node test/perf8.mjs <결과.md>`(포트 3395, 에뮬레이터 전용·자료를 지우고 대량 생성, 세 규모 1시간 이상 — `PERF8_SCALES`로 줄임), 화면 23항목, 전체 359/359(5차 356 + `phase8-diag` 2 + `phase8-cc6` 1) 통과(새 에뮬레이터). 8단계 계산 캐시(`calcCached`)는 쓰기 요청마다 비워지므로 자료를 바꾸지 않는 새 POST는 `server/app.js`의 `READ_POST`에 넣고, 자료를 바꾸는 요청을 GET으로 만들지 않는다. 집계 점검 항목을 더하면 `phase8-cc6`의 일치 확인을 함께 본다. 새 8단계 시험 포트는 3397부터.
- 2026-12-26 8단계 5차 후 5차 시험 `test/phase8-insight.test.js`(에뮬레이터 불필요)·`test/phase8-cc5.test.js`(포트 3392), 화면 `node test/ui-command8e.mjs <폴더>`(빌드 후, 포트 3393) 53항목, 전체 356/356(4차 349 + `phase8-insight` 6 + `phase8-cc5` 1) 통과(새 에뮬레이터). 새 개인 설정 API를 만들면 `phase55-security`의 열람자 본인 설정 제외 목록도 함께 본다. 인사이트 키를 바꾸면 담당자가 닫은 추천이 다시 나타난다. 대형 모니터 공개 모드는 서버 `publicSafe`가 정리하므로 모니터 응답에 새 필드를 넣으면 `phase8-cc5`로 확인한다. 데이터 질문은 서버 정의 조회만 실행한다(읽기 전용). 새 8단계 시험 포트는 3394부터.
- 2026-12-26 8단계 4차 후 4차 시험 `test/phase8-plan.test.js`(에뮬레이터 불필요)·`test/phase8-cc4.test.js`(포트 3390), 화면 `node test/ui-command8d.mjs <폴더>`(빌드 후, 포트 3391) 39항목, 전체 349/349(3차 343 + `phase8-plan` 5 + `phase8-cc4` 1) 통과(새 에뮬레이터). 연간 계획 회차 키는 회차 시작일(`planRef`=계획 id|회차)이라 규칙을 바꾸면 실적·연결 업무가 끊긴다. 업무지시 상태 10종은 기존 이행 절차(`flow`)에서 계산한다. 확정 보고서를 만든 시험 뒤에는 에뮬레이터를 새로 시작한다(Storage 확정본이 남음). 새 8단계 시험 포트는 3392부터.
- 2026-12-26 8단계 3차 후 3차 시험 `test/phase8-watch.test.js`(에뮬레이터 불필요)·`test/phase8-cc3.test.js`(포트 3388), 화면 `node test/ui-command8c.mjs <폴더>`(빌드 후, 포트 3389) 45항목, 전체 343/343 통과(새 에뮬레이터). 조기경보 규칙은 `shared/watch8.js`, 경보 키를 바꾸면 저장된 처리상태와 연결이 끊긴다. 교육 '실시 완료'는 실시 기록으로만 정한다. 새 8단계 시험 포트는 3390부터.
- 2026-12-26 8단계 2차 후 2차 시험 `test/phase8-cc2.test.js`(포트 3386), 화면 `node test/ui-command8b.mjs <폴더>`(빌드 후, 포트 3387) 49항목, 전체 335/335 통과(새 에뮬레이터). 지표를 바꾸면 `shared/kpi8.js`의 `METRICS`와 docs/PHASE8_KPI_DEFINITIONS.md를 함께 고친다. 새 8단계 시험 포트는 3388부터.
- 2026-12-26 8단계 1차 후 8단계 시험 `test/phase8-unit.test.js`(에뮬레이터 불필요)·`test/phase8-cc.test.js`(포트 3384), 화면 `node test/ui-command8.mjs <폴더>`(빌드 후, 포트 3385) 20항목, 전체 332/332 통과(새 에뮬레이터). 종합상황실 카드는 `shared/dashboard.js` 정의를 재사용하므로 카드 계산을 바꾸면 `phase8-cc`의 수치 일치 확인을 함께 본다. 새 8단계 시험 포트는 3386부터.
- 2026-12-26 7.5단계 7차(7.5-T) 후 전체 328/328 통과(6차 327 + `phase75-scenarios` 1)(새 에뮬레이터). 7차 시험 `test/phase75-scenarios.test.js`(포트 3382, 실무 시나리오 5종·백업 복원), 화면 `node test/ui-improve75f.mjs <폴더>`(빌드 후, 포트 3383) 21항목. 75개 시험 결과는 docs/PHASE75_TEST_REPORT.md. 새 7.5 시험 포트는 3384부터.
- 2026-12-26 7.5단계 6차 후 전체 327/327 통과(5차 322 + `phase75-unit` 4 + `phase75-improve6` 1)(새 에뮬레이터). 6차 시험 `test/phase75-improve6.test.js`(포트 3380, 역할 전수·Firestore/Storage 직접 접근·백업 포함), 화면 `node test/ui-improve75e.mjs <폴더>`(빌드 후, 포트 3381) 49항목. 새 AI 기능은 `noteInspect({feature})`에 기능 이름을 넘기고 `shared/improve6.js`의 `FEATURES`에 추가한다. 새 7.5 시험 포트는 3382부터.
- 2026-12-26 7.5단계 5차 후 전체 322/322 통과(새 에뮬레이터). 5차 시험 `test/phase75-improve5.test.js`(포트 3378, `P75_SAMPLES=<폴더>`면 결과물 저장 → `node test/render-improve75.mjs <폴더>` 렌더 점검, LibreOffice·pdftotext 필요), 화면 `node test/ui-improve75d.mjs <폴더>`(빌드 후, 포트 3379) 69항목. 새 7.5 시험 포트는 3380부터.
- 2026-12-26 7.5단계 4차 후 전체 316/316(새 에뮬레이터). 4차 시험 `test/phase75-improve4.test.js`(포트 3376), 화면 `node test/ui-improve75c.mjs <폴더>`(빌드 후, 포트 3377) 75항목. 새 7.5 시험 포트는 3378부터.
- 2026-12-26 7.5단계 3차 후 전체 311/311(새 에뮬레이터). 3차 시험 `test/phase75-improve3.test.js`(포트 3374), 화면 `node test/ui-improve75b.mjs <폴더>`(빌드 후, 포트 3375) 56항목. 새 7.5 시험 포트는 3376부터.
- 2026-12-25 7.5단계 2차 후 전체 306/306(새 에뮬레이터). 2차 시험 `test/phase75-improve2.test.js`(포트 3373), 규칙 시험 `test/phase75-unit.test.js`(에뮬레이터 불필요), 화면 `ui-improve75` 47항목. 새 7.5 시험 포트는 3374부터.
- 2026-12-25 7.5단계 1차 후 전체 301/301(새 에뮬레이터, 시작 기준 300/300). 개선 전후 비교 `test/phase75-improve.test.js`(포트 3371), 화면 `node test/ui-improve75.mjs <폴더>`(빌드 후, 포트 3372) 35항목. 7.5단계 인계는 `feature/phase7.5-improvement`에서 [인수인계](docs/PHASE75_HANDOVER.md)부터 읽는다.
- 2026-12-25 7단계 7차(7-T) 후 299/299 + `test/phase7-scenarios.test.js` 1/1 통과(화면 ui-inspect7 96항목, 결과물 렌더 `node test/render-inspect7.mjs <ui-inspect7 폴더>`, 75개 시나리오는 docs/PHASE7_TEST_REPORT.md). 7단계 운영 배포 완료(main `3dd581c`). 6차 후 299/299(화면 87항목, 버튼 전수 407, 대량 모의는 사용자별 사진 한도 0으로 실행). 5차 후 299/299(화면 80항목), 4차 후 299/299(화면 67항목). 1차 기준도 299/299 통과(새 에뮬레이터, `test/phase7-inspect.test.js` 포함, 작업 브랜치 `feature/phase7-ai-inspection`). AI 현장점검 화면 `node test/ui-inspect7.mjs <폴더>`(빌드 후, 포트 3368). 대량 사진 모의시험 `node test/perf-inspect7.mjs <폴더>`(포트 3369, 1~100장). 7단계 인계는 [인수인계](docs/PHASE7_HANDOVER.md)부터 읽는다(최종 보고 docs/PHASE7_FINAL_REPORT.md).
- 2026-12-25 자동 분석 혼잡 대응 후 298/298 통과(새 에뮬레이터, `test/phase55-aifallback.test.js` 포함, 운영 main `285eb25` 반영).
- 2026-12-25 5.5단계 7차 55-T 후 297/297 통과(새 에뮬레이터, 보고서 16종 `test/phase55-t.test.js` 포함). 화면 17종·렌더 2종 전부 통과 — [시험 보고](docs/PHASE55_TEST_REPORT.md).
- 2026-12-25 5.5단계 6차 55-S 후 296/296 통과(새 에뮬레이터, 가디언스 10개 상황 `test/phase55-guardians.test.js` 포함).
- 2026-12-25 5.5단계 5차 55-R 후 294/294 통과(새 에뮬레이터). 장애·복구 화면 `node test/ui-recovery55.mjs <폴더>`(빌드 후, 포트 3362).
- 2026-12-25 5.5단계 5차 55-Q 후 292/292 통과(새 에뮬레이터, 역할 접근 전수 `test/phase55-security.test.js` 포함).
- 2026-12-25 5.5단계 5차 55-P 후 291/291 통과(새 에뮬레이터).
- 2026-12-25 5.5단계 4차 55-O 후 288/288 통과(새 에뮬레이터). 회원 화면 `node test/ui-member.mjs <폴더>` 34/34.
- 5.5단계 4차 55-N 사용성 화면 `node test/ui-usability55.mjs <폴더>`(빌드 후, 포트 3359).
- 2026-12-25 5.5단계 4차 55-M 후 284/284 통과(새 에뮬레이터). 업무 자료함 화면 `node test/ui-bundle55.mjs <폴더>`(빌드 후, 포트 3358).
- 2026-12-25 5.5단계 3차 55-L 후 280/280 통과(새 에뮬레이터). 문서 검토 화면 `node test/ui-docreview55.mjs <폴더>`(빌드 후, 포트 3357).
- 2026-12-25 5.5단계 3차 55-K 후 273/273 통과(새 에뮬레이터). 경영진 보고 화면 `node test/ui-exec55.mjs <폴더>`(빌드 후, 포트 3356).
- 2026-12-25 5.5단계 3차 55-J 후 268/268 통과(새 에뮬레이터). 홍보물 화면 `node test/ui-creative55.mjs <폴더>`(빌드 후, 포트 3355). 저장 시각(UTC)을 KST 날짜와 비교할 때는 변환한다(00~09시에도 시험이 통과해야 함).
- 2026-12-24 5.5단계 3차 55-I 후 261/261 통과(새 에뮬레이터, 55-H 후 250, 2차 후 239, 1차 후 205). 교육 PPT·자막 화면 `node test/ui-edu55.mjs <폴더>`, 교육 PPT 렌더 점검(PPTX·PDF 겹침·잘림·그림 비율·순서) `node test/render55i.mjs <폴더>`(LibreOffice·pdftotext 필요). 5.5 화면 점검(빌드 후, 에뮬레이터 자료 초기화): 버튼 전수 `node test/ui-buttons55.mjs <폴더>`, 기능 흐름 7단계 `node test/ui-flows55.mjs`, 권한별 메뉴·화면 안 링크 `node test/ui-roles55.mjs <폴더>`, 업무 후속관리 `node test/ui-followup55.mjs <폴더>`, 위험성평가 작업표 `node test/ui-ra55.mjs <폴더>`. 사업장 계정이 쓸 새 화면은 `shared/menuAccess.js`의 허용 목록에 추가한다.
- 업무(`task`)는 처리 중인 같은 업무(제목 공백·기호 무시, 사업장·상위 업무·기한)를 다시 만들면 409다. 시험·자동 생성 코드에서 같은 제목 업무를 여러 번 만들 때는 `force: true`를 준다.
- 2026-12-23 사고사례 보완 추가 후 189/189 통과(새 에뮬레이터, 보완 화면 `node test/ui-incidentfill.mjs` 9/9). 5단계 기준 185/185 통과(새 에뮬레이터). 화면: `node test/ui-sweep45.mjs <폴더> chromium`(79경로×7해상도), 생성 파일: `node test/render5.mjs <폴더>`, 캘린더: `node test/ui-calendar5.mjs`. 2026-12-23 4.5단계 기준 153/153 통과(새 에뮬레이터). 2026-12-23 4단계 기준 131/131 통과(4.3 시나리오 포함). 전체 실행은 에뮬레이터 환경변수를 셸에 지정하고 파일을 하나씩 실행한다: `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-safety node --test --test-concurrency=1 test/*.test.js`. 환경변수가 없으면 `ai.test.js` 5건이 자격 증명 오류로 실패하고, 파일을 동시에 실행하면 같은 에뮬레이터의 사용량 기록이 섞여 3.5-H 동시 요청 시험이 흔들린다. 화면 점검: `node test/ui-member.mjs <폴더>`, `node test/ui-company.mjs <폴더>`(빌드 후, 에뮬레이터 자료 초기화). 성능 모의시험: `node test/perf.mjs`(에뮬레이터 전용).
- 로컬 실행: 에뮬레이터 환경변수(`test/api.test.js` 참고) 지정 후 `npm run build && npm start` → http://localhost:3000.
- 운영 확인(로그인 없이): 화면 번들 이름이 로컬 `dist/assets` 와 같은지, `/api/health` 200, `/api/ppt/selftest`·`/api/creative/selftest` 통과. 비로그인 `/api/*` 는 없는 경로도 401 이라 401 만으로 배포 확인 불가.
- 운영 로그인 확인: 운영 검증용 관리자 계정은 평소 잠금. 사용자에게 재설정 요청 → 조회만 → 확인 후 무작위 비밀번호로 다시 잠금.

## Git·배포 절차
- 작업 브랜치에 커밋하고 승인된 범위에서만 push한다. main push는 문서만 바꿔도 Vercel 운영 배포를 유발할 수 있다. 배포 전 fetch 후 차이를 다시 확인하고 강제 push하지 않는다. 요청 없는 PR은 만들지 않는다.
- 커밋·코드·문서에 AI 모델 식별자나 비밀값을 넣지 않음.
- push 후 운영 배포 반영(번들 일치·health)을 확인하고 결과를 `PROJECT_STATUS.md`·`CHANGELOG.md` 에 기록.
- 문제 발생 시 Vercel Instant Rollback 또는 `git revert`. 운영 데이터는 관리자 '백업 다운로드'(설정 → 데이터 관리)로 사전 백업.
