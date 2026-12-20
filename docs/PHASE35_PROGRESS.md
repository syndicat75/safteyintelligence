# 3.5단계 진행 기록 (운영 안정화·전수 검증·AI 분석 고도화·비용 최적화)

> Claude Code·Codex 교대 작업용. 각 세부 단계가 끝날 때마다 갱신한다.
> 기준: origin/main `fe35239` · 작업 브랜치 `claude/phase35-1797750871` · main 병합·운영 배포·운영 규칙 배포·운영 데이터 일괄 변경은 **별도 승인 후**.

## 현재 단계
- 3.5-A 진행 중 → 이후 C → D → E/F → G/L/M → B/H/I/J/K → 문서·최종 보고 순.

## 세부 작업계획 (실제 구현 상태 기준)
| 단계 | 기존 구현(재사용) | 이번에 할 일 |
|---|---|---|
| A | 전체 시험 77건, PDF CMap 경로 수정(134f8cc) | 시험 재실행, Windows 경로 변환 함수 분리·시험, 외부 CMap 필요 한글 PDF 시험, 64↔77 비교 |
| B | 메뉴 21그룹·하위 100여 경로, API 통합 시험 | 전 경로 자동 순회(역할 4종 × PC·모바일, 오류·빈 화면·넘침·없는 경로), 점검표 작성, 발견 오류 수정 |
| C | 수집처 상태(`collect_status`)·로그·재시도·잠금 | 정보원 상태 11종 판정 함수, 실패 사유·해결 방법·다음 실행 표시 |
| D | 관리센터(`/ai-center`)·대기열·분야별 순환 | AI 상태 9종, 관리 지표 보강, 선택/변경 재분석(예상 호출·비용 표시 후 실행), 중지·재개, 분석 속도(호출 지연) 개선 |
| E·F | 통합 추천(`/recs`)·영향 분석·법령 검토 | 'AI 업무 대응센터'로 개선, P1~P4·법적 구분·기한 3종, 추가 전환 버튼, 근거·피드백·확정 |
| G·L·M | 대시보드·브리핑·외부 연동 상태 | 오늘의 업무 브리핑, 시스템 상태 진단, 초기 설정 도우미, 즐겨찾기·최근 메뉴 |
| H | 사용량·비용(추정) 13항목 | 예산 50/80/100% 알림 확인·보완, 비용 보고서 |
| I | 권한 4종·사업장 제한·규칙 | 권한별 허용/차단 시험 보강 |
| J | PPT·홍보물·경영진 보고·문서 추출 | 4:3/16:9·글꼴·렌더링 확인, HWP/HWPX 현황 |
| K | 3-J 통합 시나리오 | 3.5 시나리오 모의 통합 시험 |

## 완료한 작업
### 3.5-A 인수·환경 안정화
- origin/main `fe35239` 확인. 원격 작업 브랜치(codex/ai-center, codex/windows-audit, claude/*)에 main 에 없는 커밋 없음. 로컬 미커밋 변경 없음.
- Node v22.23.5(Linux 컨테이너), npm 10.9.9, `npm ci` 성공(audit 경고만, 강제 수정 안 함). engines `22.x` 일치.
- 새 demo-safety 에뮬레이터(auth·firestore·storage)에서 기존 전체 시험 **77/77 통과**(실패·취소·건너뜀 0).
- 시험 목록 비교: 3-J(f78ea68) 64건 → 현재 77건. 삭제 0, 추가 13(추천 통합 5 = 8f0605d, 대기 집계·동시 요청 2 = 134f8cc, 관리센터 6 = 7eb45a7). 시험 코드에서 지운 줄은 포트 범위 1줄뿐(검증 조건 완화 없음).
- PDF(Windows) 원인: pdf.js(unpdf)는 `cMapUrl` 이 `/` 로 끝나지 않으면 "Invalid factory url" 로 실패하고, Node 에서는 그 문자열에 파일명을 붙여 `fs.readFile` 한다. 예전 코드는 `path.join(...)+path.sep` 이라 Windows 에서 `\` 로 끝나 실패 → 134f8cc 에서 수정됨. 이번에 계산을 `cmapDirOf()` 로 분리하고 Windows 드라이브·한글·공백 경로 변환 시험, **글꼴 없이 외부 CMap(UniKS-UCS2-H)으로만 읽히는 한글 PDF** 시험을 추가. 한글·공백 폴더에 복사해 실제 추출 성공, CMap 폴더를 치우면 실패(대조 시험)함을 확인.
- 임시 파일: 추출은 메모리 버퍼만 사용(임시 파일 생성 없음). 업로드는 multer 메모리 저장.
- **미검증**: 실제 Windows 에서의 실행(이 환경은 Linux). Windows 에서 `node --test test/phase3.test.js` 로 확인 필요.

### 3.5-C 정보 자동수집 상태 구분
- 기존 구조 확인(유지): 수집처별 try/catch 로 한 곳 실패가 전체 중단으로 이어지지 않음, 실패 시 1회 재시도(robots·4xx·설정 누락은 재시도 안 함), 전역 잠금(`meta/collect_lock`)으로 중복 실행 방지, 시간 예산 초과 시 남은 수집처는 `pending` 으로 다음 실행에 이어서 처리, 원문 해시로 변경 감지·중복 제외.
- 신규 `shared/sourceHealth.js`: 저장된 상태만으로 11종 판정(정상 수집·정상 실행·신규자료 없음·수집 대기·수집 진행 중·API 인증 오류·호출 한도 초과·사이트 구조 변경·네트워크 오류·수집 실패·사용 중지·필수 설정 누락) + 수동 관리. 상태별 원인·해결 방법 문구.
- 수집처 연결 상태 표: 상태 배지(원인·해결 방법 툴팁), 상단 상태별 건수, '조치가 필요한 수집처' 목록(원인·해결), 수집 실행 중 안내, 최근 결과에 중복 제외 건수·연속 실패 횟수.
- 수집처 상세: 현재 상태·원인·해결 방법, 중복 제외·연속 실패·다음 실행 예정, 수집 기록에 중복 제외 열.
- 서버: 성공 시 `lastSkipped`(중복 제외 건수)·로그 `skip_count` 저장(새 필드), `/api/collect/status` 에 `collectorEnabled`, `meta.running`(잠금 유효 시) 추가. 기존 필드·동작 변경 없음.
- 시험: `test/phase35.test.js` 상태 판정(운영 로그의 실제 문구 401·SERVICE_KEY·LIMITED·시간 초과 포함).
- 정기 실행 시각: 앱 기록상 12/20 정기 수집 로그 07:08 KST(06:10 목표, Vercel Hobby 지연). Vercel 쪽 호출 로그는 연결 계정에서 프로젝트 조회 불가로 미확인.

## 작업 중인 내용
- (없음 — 다음 단계 시작 전)

## 수정한 파일
- 3.5-C: `shared/sourceHealth.js`(신규), `server/collect/runner.js`, `server/collect/routes.js`, `client/src/pages/Monitor.jsx`, `client/src/components/RecordDetail.jsx`, `test/phase35.test.js`(신규)
- 3.5-A: `server/extract.js`(cmapDirOf 분리), `test/phase3.test.js`(시험 1건 추가), `test/fixtures/docs/cid-korean.pdf`, `test/fixtures/mkcid.mjs`(생성 스크립트)

## 발견·해결·미해결 오류
| 번호 | 내용 | 상태 |
|---|---|---|

## 관리자 확인사항
- (최종 보고에서 모아 정리)

## 다음 작업 시작 위치
- 3.5-D: `server/collect/analyze.js`(processAiQueue), `server/collect/routes.js`(/api/ai/center), `client/src/pages/AiCenter.jsx`, `server/ai.js`(Gemini 호출).

## 관련 커밋
