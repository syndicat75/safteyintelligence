> 2026-12-26 · 8단계(AI 안전보건 종합상황실·지능형 업무관제) 1~7차 개발·통합 시험 완료(`feature/phase8-command-center`, 운영 미반영·배포 승인 대기) — 새 화면 `/command` 안전보건 종합상황실(탭 9종·일일 브리핑·사업장 현황·KPI·목표관리·조기경보·법령 관제·산업재해 분석·위험성평가·교육계획·연간 업무계획·업무지시 관제·경영진 종합보고·인사이트·데이터 질문·내 화면·대형 모니터·집계 점검), [최종 보고](docs/PHASE8_FINAL_REPORT.md)·[사용 안내](docs/PHASE8_DASHBOARD_GUIDE.md)·[인수인계](docs/PHASE8_HANDOVER.md).
> 2026-12-26 · 7.5단계(AI 개선 전후 비교·개선조치 검증·지능형 현장 안전관리) 개발·모의 검증 완료, 운영 배포 완료(main `24f6d1c`) — [최종 보고](docs/PHASE75_FINAL_REPORT.md), [시험 보고](docs/PHASE75_TEST_REPORT.md), [사용 안내](docs/PHASE75_COMPARISON_GUIDE.md). 실제 AI 비교 품질·실제 휴대폰은 미검증. 7단계는 운영 배포됨(main `3dd581c`).

> 2026-12-25 · 7단계(AI 현장점검 — 사진·영상 위험요인 분석·결과물 자동 제작) 개발·모의 검증 완료, 작업 브랜치 `feature/phase7-ai-inspection`, 운영 배포 승인 대기 — [최종 보고](docs/PHASE7_FINAL_REPORT.md), [시험 보고](docs/PHASE7_TEST_REPORT.md). 실제 AI 분석 품질·실제 휴대폰은 미검증.

> 2026-12-25 · 5.5단계(품질 고도화·실무 검증) 개발·검증 완료, A~S 운영 배포(main `584ebbc`) — [최종 보고](docs/PHASE55_FINAL_REPORT.md), [시험 보고](docs/PHASE55_TEST_REPORT.md)

# Safety Intelligence (세이프티 인텔리전스)

> 2026-12-23 · 5단계(AI 자율형 안전보건 업무관리·실무 자동화) 개발·검증 완료, 운영 배포 승인 대기 — [최종 보고](docs/PHASE5_FINAL_REPORT.md)

> 2026-12-23 · 4.5단계(AI 대기열·오늘의 업무비서·사고 대응 흐름·조문 비교·일정·화면 안정화) 개발·검증 완료, 운영 배포 승인 대기 — [최종 보고](docs/PHASE45_FINAL_REPORT.md) · [인수인계](docs/PHASE45_HANDOVER.md)

> 2026-12-23 · 4단계(일반회원 서비스·사내 UI 개편) 개발·검증 완료, 운영 배포 승인 대기 — [최종 보고](docs/PHASE4_FINAL_REPORT.md)

> 2026-12-21 · 4단계 인계는 `feature/phase4-platform`에서 [진행 기록](docs/PHASE4_PROGRESS.md)과 [전체 요청](docs/PHASE4_PLAN.md)을 먼저 읽는다. 별도 승인 전 main 병합·운영 배포 금지.
회원 서비스와 화면 개편은 계획 단계다.

> 2026-12-21 3.6 보완은 로컬 `codex/phase36-intake`에서 진행한다. [전체 요청](docs/PHASE36_FOLLOWUP.md)과 [진행 기록](docs/PHASE36_PROGRESS.md)을 먼저 읽는다. 회사자료 미등록은 정상이며 별도 승인 전 main 병합·운영 배포를 하지 않는다.

산업안전보건 정보·분석 통합관리 시스템 — 레미콘·석산·아스콘 사업장의 안전보건 담당자가
정보 수집 → 중요도 분류 → 분석 → 법적 적용 검토 → 후속조치 → 콘텐츠 제작 → 월간 보고까지
한 곳에서 관리하는 웹앱입니다. PC·태블릿·모바일에서 사용할 수 있습니다.

운영 주소: https://safteyintelligence.vercel.app

## 기술 구성

| 영역 | 구성 |
|---|---|
| 화면 | React 19 + Vite (정적 파일, `dist/`) |
| 서버 API | Express 5 → Vercel 서버리스 함수 `api/index.js` (`/api/*`) |
| 데이터 | Firebase **Cloud Firestore** (서버에서 Admin SDK로만 접근) |
| 로그인 | Firebase **Authentication** (이메일/비밀번호 + Google 로그인, ID 토큰을 `Authorization: Bearer` 로 전달) |
| 첨부파일·백업 | Firebase **Storage** (브라우저가 서버 발급 경로로 직접 업로드, 다운로드는 15분 유효 서명 URL) |
| 정기 작업 | Vercel Cron · 수집 06:10, AI 분석 07:30·11:30·16:30 (KST 목표, 각각 하루 한 번) |
| AI 분석 | **Google Gemini API** (서버에서만 호출, Gemini 키가 없고 OpenAI 키만 있으면 OpenAI 사용) |

서버 디스크에는 아무것도 저장하지 않습니다. 각 서버리스 인스턴스는 Firestore `meta/state` 의 변경 번호(rev)를
확인해 변경분만 다시 읽고, 화면은 30초 간격(탭이 보일 때)으로 변경분을 동기화합니다.

## Vercel 환경변수 (모두 서버 측에서 읽음)

서버는 아래 이름 중 **이미 등록된 이름을 그대로** 사용합니다(왼쪽부터 우선). 어떤 이름이 인식되었는지는
환경설정 → 외부 연동 상태(관리자) 또는 `/api/health` 에서 확인할 수 있습니다(값은 표시하지 않음).

| 용도 | 인식하는 이름 |
|---|---|
| 서비스 계정 JSON(통째로) | `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_SERVICE_ACCOUNT_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_ADMIN_SDK`, `FIREBASE_ADMIN_CREDENTIALS`, `GOOGLE_APPLICATION_CREDENTIALS_JSON`, `GOOGLE_SERVICE_ACCOUNT_KEY` (JSON 또는 base64) |
| 또는 서비스 계정 개별 값 | `FIREBASE_ADMIN_PROJECT_ID`/`FIREBASE_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`/`FIREBASE_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`/`FIREBASE_PRIVATE_KEY` |
| 웹 설정(로그인·업로드용 공개값) | `VITE_FIREBASE_*` / `NEXT_PUBLIC_FIREBASE_*` / `FIREBASE_*` 의 `API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`, `MEASUREMENT_ID` 또는 `FIREBASE_CONFIG`(JSON) |
| AI (Gemini) | `GEMINI_API_KEY` (또는 `GOOGLE_GENERATIVE_AI_API_KEY`, `GOOGLE_AI_API_KEY`, `GOOGLE_API_KEY`), `GEMINI_MODEL` (선택 — 없으면 사용 가능한 최신 정식 Gemini Flash 모델 자동 선택) |
| AI (대체: OpenAI) | `OPENAI_API_KEY`, `OPENAI_MODEL` — Gemini 키가 없을 때만 사용 |
| 정기 작업 | `CRON_SECRET` (Vercel Cron 요청 인증) |
| 국가법령정보센터 Open API | `LAW_API_OC` (또는 `LAW_OC`, `LAW_GO_KR_OC`) — open.law.go.kr 공동활용 OPEN API 신청 시 등록한 OC 값 |
| 공공데이터포털 Open API | `DATA_GO_KR_SERVICE_KEY` (또는 `DATA_GO_KR_API_KEY`, `PUBLIC_DATA_SERVICE_KEY`) — 활용신청 후 일반 인증키(Decoding) |
| 네이버 뉴스 검색 API(선택) | `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` — developers.naver.com 애플리케이션 등록(검색 API) |

웹 설정값은 빌드 시점이 아니라 실행 시점에 `/api/config` 로 전달되므로 접두사(`VITE_` 등)와 관계없이 동작합니다.

## Firebase 프로젝트 준비 (콘솔에서 1회)

1. Authentication → 로그인 방법 → **이메일/비밀번호** 사용 설정 (꺼져 있으면 서버가 자동으로 켭니다)
   - Google 로그인을 쓰려면 같은 화면에서 **Google** → 사용 설정 → 프로젝트 지원 이메일 선택 → 저장.
     (Google 제공업체는 OAuth 클라이언트가 필요해 서버가 자동으로 켤 수 없습니다. 켜면 5분 이내에 로그인 화면에 버튼이 나타납니다.)
   - Vercel 운영 도메인(`VERCEL_PROJECT_PRODUCTION_URL`, Vercel 시스템 환경변수)은 서버가 Authentication → 설정 → **승인된 도메인**에 자동 추가합니다.
     별도 도메인을 연결했다면 그 도메인을 직접 추가하세요.
2. Firestore Database 생성 (네이티브 모드)
3. Storage 버킷 생성 (요금제에 따라 Blaze 필요할 수 있음)
4. 보안 규칙: 최초 관리자 설정 시 서버가 자동 배포합니다. 실패하면 환경설정 → 외부 연동 상태 → '보안 규칙 다시 배포'
   또는 `npm run rules:write` 후 Firebase CLI로 `firestore.rules`, `storage.rules` 를 배포하세요.

배포 후 사이트에 처음 접속하면 관리자 계정(이메일) 생성 화면이 나타납니다.

## 로컬 개발·테스트 (Firebase 에뮬레이터)

```bash
npm install
```

```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-safety
```

```bash
npm test
```

`npm test` 는 에뮬레이터에 연결해 로그인·권한·CRUD·첨부파일·보안 규칙·백업/복원·Cron 인증 등 17개 시나리오와 Gemini 연동(모의 서버) 2개 시나리오를 검증합니다.
화면까지 로컬에서 실행하려면 에뮬레이터 환경변수(`FIRESTORE_EMULATOR_HOST` 등, `test/api.test.js` 참고)를 지정하고
`npm run build && npm start` 후 `http://localhost:3000` 에 접속합니다.

## 보안·권한

- 업무 데이터(Firestore)는 브라우저에서 직접 읽고 쓸 수 없고(보안 규칙으로 차단), 서버 API가 로그인·권한을 확인한 뒤 처리합니다.
- 권한: 관리자(전체+환경설정·사용자·백업) / 일반 사용자(등록·수정·삭제) / 조회 전용(열람만). 권한은 Firestore `users` 문서와 Auth 커스텀 클레임에 함께 저장됩니다.
- Storage: `files/{자료ID}/{파일ID}` 경로에만 일반 사용자 이상이 새로 업로드(50MB 이하, 덮어쓰기·삭제 불가). `backups/` 는 관리자 전용.
- 사용 중지된 사용자는 Auth 계정 비활성 + 토큰 폐기 + 서버 차단.
- Google 로그인: 등록되지 않은 Google 계정은 로그인해도 아무 자료에 접근할 수 없고 '가입 요청'만 남습니다.
  관리자가 환경설정 → 사용자·권한에서 권한을 골라 승인해야 사용할 수 있으며, 거절하면 해당 Firebase 계정이 삭제됩니다.
  관리자가 Gmail 주소로 추가한 사용자는 같은 Google 계정으로 바로 로그인할 수 있고(같은 계정으로 연결),
  그 밖의 주소는 비밀번호로 로그인한 뒤 환경설정 → 내 계정 → 'Google 계정 연결'로 연결합니다.
- API 키·서비스 계정 키는 서버에서만 사용하며 브라우저로 전달되지 않습니다.

## 제한사항 (실제 동작 범위)

- **자동 정보 모니터링**: 매일 06:10에 수집·반영·알림을 처리합니다. AI 분석은 별도 예약으로 07:30, 11:30, 16:30에 실행하며 세 시간대가 일일 자동 한도(최대 15회)를 공유합니다. 각 시각은 한국 시간 기준 목표이며 지연될 수 있습니다. 함수 실행 시간(300초) 안에서 수집처별로 독립 실행하고, 다 못한 작업은 커서를 저장해 다음 실행에서 이어서 처리합니다. 수집처 화면·자동 정보 수집함에서 '지금 전체 수집'/'지금 수집'/'연결 테스트'로 언제든 수동 실행할 수 있습니다.
  - 수집 방식: 공식 RSS/Atom, 국가법령정보센터 Open API, 공공데이터포털 Open API, 공개 데이터 파일(CSV/XLSX/JSON), 공개 게시판(HTML, robots.txt 허용 시), KOSHA 중대재해 사이렌(포털 공개 목록 조회), 네이버 뉴스 검색 API, 수동 URL 등록.
  - 중복 방지: 수집처+외부 ID(또는 URL) 해시, 원문 URL, 정식 등록된 정보의 URL. 같은 자료의 본문·첨부가 바뀌면 새로 등록하지 않고 '원문 변경' 이력을 남깁니다.
  - 국내 공공기관 사이트는 해외 IP 접속을 차단하는 경우가 있어 Vercel 함수 리전을 서울(`icn1`)로 지정했습니다(vercel.json `regions`).
  - 로그인·CAPTCHA·접근제한이 있는 페이지는 수집하지 않습니다. 같은 호스트에는 1.2초 이상 간격을 두고, 응답 크기·시간을 제한하며, 내부망 주소(SSRF)는 차단합니다.
- **AI 자동 분석**은 한국 시간 하루 최대 15회(관리자가 더 낮게 설정 가능)다. 법령·오늘 신규·누적을 번갈아 처리하며 사업장 영향 분석도 이 한도를 공유한다. 무료 할당량은 공급자 설정에 따라 더 작을 수 있다. 자동 요청은 Flash·Flash-Lite 허용 목록을 유지하고 같은 요청의 즉시 재시도와 유료 모델 전환을 하지 않는다. 결과는 검토 전 초안이다.
- **02 → AI 자동 분석 관리센터**(관리자)는 7일·30일 요청 추이, 실행 이력, 중단 사유, 보류·중복 후보와 실패 재등록을 제공한다. [관리자 안내](docs/OPERATIONS_CHECK.md)를 참고한다.
- **비용 경고·차단(3.5단계)**: 환경설정 → 사용량·비용의 '경고·차단 현황'에서 월 예산 50/80/100%는 **알림**(실행 계속), 월간 AI 호출 한도·기능별 일일 한도·무료 한도 초과·일시정지는 **차단**으로 구분해 보여 줍니다. 월간 AI 호출 한도는 환경설정 → 일반 → AI 기능별 사용 한도에서 정하며 기본 0(미설정 = 제한 없음)입니다. 비용 금액은 관리자가 입력한 단가로 계산한 추정치이며 실제 청구액이 아닙니다([비용 보고서](docs/PHASE35_COST_REPORT.md)).
- **3.5단계 문서**: [진행 기록](docs/PHASE35_PROGRESS.md) · [시험 보고서](docs/PHASE35_TEST_REPORT.md) · [운영 안내](docs/PHASE35_OPERATION_GUIDE.md) · [비용 보고서](docs/PHASE35_COST_REPORT.md)
- **AI 분석**: `GEMINI_API_KEY` 가 설정된 경우에만 동작합니다. 결과는 'AI 생성'으로 구분 표시되며 담당자가 확정해야 본문에 반영됩니다. 미연동 상태에서는 어떤 AI 결과도 만들지 않습니다.
  Gemini 무료 등급은 모델별 일일 요청 수(예: 20회)가 제한됩니다. 한도 초과·과부하 시 서버가 다른 Gemini 모델로 자동 전환하며, 모두 소진되면 한도 초과 안내를 표시합니다. 안정적으로 쓰려면 Google AI Studio에서 유료 등급을 설정하세요. 응답 시간 단축을 위해 사고(thinking) 수준을 낮게 요청하며(`GEMINI_THINKING=default` 로 해제), API 함수 최대 실행 시간은 300초입니다.
- **AI 현장점검(7단계, 배포 전)**: 사진 AI 분석은 관리자 허용 전 꺼짐(기본), 사진마다 동의·개인정보 확인 후 가림 반영본만 전송. 얼굴·차량번호 자동 감지 없음(직접 가림), 영상은 서버로 보내지 않고 브라우저에서 장면만 뽑음, 결과는 'AI 초안'. 실제 AI 분석 품질은 검증하지 않았다 — [운영 안내](docs/PHASE7_OPERATION_GUIDE.md).
- **알림**: 시스템 내 알림센터에만 표시합니다(화면 접속 시 10분 간격 + 매일 Cron 점검). 이메일·문자 발송, 외부 게시 기능은 없습니다.
- **PDF**: 월간 보고서는 브라우저 인쇄 기능(A4)으로 PDF 저장합니다.
- **엑셀 가져오기**: 서버리스 요청 크기 제한으로 4MB 이하 파일만 가능합니다.
- **예시 데이터**: 최초 설정 시 선택한 경우 생성되며 모두 `[DEMO]` 로 표시되는 가상 자료입니다. 실제 데이터가 등록되면 집계에서 자동 제외되고, 환경설정에서 일괄 삭제할 수 있습니다.
- 법령 조문·시행일·심사기준은 시스템이 생성하지 않습니다. 반드시 공식 출처(국가법령정보센터, 고용노동부, 안전보건공단 등)에서 확인해 등록하세요.
