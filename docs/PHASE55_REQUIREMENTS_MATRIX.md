# 5.5-A 요구사항 추적표(1~5단계 + 5.5단계)

작성 2026-12-23 · 기준 커밋 `e70ab8d` · 판정 근거: 실제 코드 위치와 **이번 단계에서 다시 실행한 시험** 결과. 문서에 '완료'로 적혀 있어도 시험·화면 확인으로 재판정했습니다.

## 분류(현재 상태 열)
| 번호 | 분류 | 판정 기준 |
|---|---|---|
| 1 | 구현 및 실제 검증 완료 | 자동 시험(에뮬레이터·브라우저) 통과, 또는 운영 확인 기록 있음 |
| 2 | 구현되었으나 테스트 미완료 | 코드는 있으나 해당 동작을 확인하는 시험·화면 확인이 없음 |
| 3 | 화면만 구현 | 버튼·화면은 있으나 서버 저장·처리 없음 |
| 4 | 일부 기능만 구현 | 요구 범위 중 일부만 동작 |
| 5 | 기존 기능과 중복 | 같은 일을 하는 화면·기능이 둘 이상 |
| 6 | 오류 발생 | 시험·화면 확인에서 실패 |
| 7 | 외부 설정 필요 | 키·상대 시스템·관리자 값 입력 전에는 동작 불가 |
| 8 | 회사자료 등록 후 이용 가능 | 공개정보만으로는 결과가 비어 있는 것이 정상 |
| 9 | 완전 미구현 | 코드 없음 |
| 10 | 추가 개선 필요 | 동작하지만 5.5단계 요구 수준에 못 미침 |

공통 열 줄임말:
- 권한: 관=관리자, 담=사내 담당자(user), 열=열람자(viewer), 사=사업장 계정(site), 회=일반회원(member), 비=비로그인
- 시험 파일: `test/` 아래 이름. 화면 점검 `ui-sweep45`(79경로×7해상도), `ui-company`(사내 72항목), `ui-member`(회원 27항목)
- 기준 시험: 전체 191/191(새 에뮬레이터), 화면 553/553 — 5.5단계 시작 시점. 이번 단계 재실행 결과는 [시험 보고](PHASE55_TEST_REPORT.md)

## 1단계 — 수집·분류·기본 업무관리
| 번호 | 기능 | 메뉴 | 소스 | API | 저장 | 권한 | 시험 | 상태 | 문제점 | 수정결과 | 남은 작업 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1-01 | 자료 등록·수정·삭제·변경이력 | 각 목록 | `server/store.js`, `client/src/components/RecordForm.jsx` | `/api/records` | records | 관·담 | api, ui-company | 1 | — | — | — |
| 1-02 | 로그인·Firebase 인증·보안 규칙 | 로그인 | `server/firebase.js`, `server/rules.js` | `/api/bootstrap` 등 | Auth·rules | 전체 | api(권한) | 1 | — | — | 운영 규칙 재배포는 승인 |
| 1-03 | 서버리스 함수·정기 실행 | — | `api/index.js`, `vercel.json` | `/api/cron/*` | meta | 시스템 | 운영 기록(3.5·4.5) | 1 | — | — | — |
| 1-04 | 수집 틀(분할·백필·재시도·중복 방지·변경 이력) | 자동 정보 수집함 | `server/collect/*` | `/api/collect/run`, `/api/collect/status` | inbox, sources | 관 | queue, phase3, api | 1 | — | — | — |
| 1-05 | 키워드·규칙 분류 | 수집함 | `server/collect/keywords.js` | — | inbox | 관 | api | 1 | — | — | — |
| 1-06 | Gemini 분석 대기열(무료 한도) | AI 분석 결과 | `server/collect/analyze.js`, `server/ai3.js` | `/api/ai/run`, `/api/ai/queue` | ai_jobs, meta | 관 | queue, ai, center | 1 | 실제 AI 응답 품질은 운영 미검증 | — | 55-D 모의 검증 |
| 1-07 | 수집함·브리핑·대시보드 | `/inbox` `/briefing` `/` | `client/src/pages/Dashboard.jsx` 등 | — (화면 계산) | — | 관·담 | ui-sweep45, dashboard | 1 | — | — | — |
| 1-08 | 실제 수집처(고용노동부·법령정보·공단·공공데이터) | 정보 수집처 관리 | `server/collect/adapters.js` | `/api/sources` | sources | 관 | 운영 수집 기록 | 1, 7 | 일부 수집처는 키 필요 | — | 55-E 진단 |
| 1-09 | 월간 업무 보고서 | `/reports` | `client/src/pages/Reports.jsx` | `/api/reports` | records | 관·담 | api | 1 | — | — | — |
| 1-10 | 공단 포털·페이지 변경 감시 | 수집함 | `server/collect/adapters.js` | — | inbox | 관 | phase3 | 1 | — | — | — |
| 1-11 | 수집함 → 메뉴 자동 반영(검토 전 초안) | 각 목록 | `server/collect/reflect.js` | `/api/collect/reflect-all` | records | 관 | api, phase5 | 1 | — | — | — |
| 1-12 | 사고사례 구조화·정보 보완 | 재해사례 | `server/collect/reflect.js`, `shared/incidentFill.js` | `/api/incidents/fill/*` | records | 관 | phase5, api, ui-incidentfill | 1 | — | 2026-12-23 운영 보완 실행 | 유형 후보 35건 담당자 선택 |
| 1-13 | 법령 1년 이력·개정 전후 비교 | `/changes/compare` | `client/src/pages/Compare.jsx`, `shared/articleDiff.js` | `/api/laws/backfill`, `/api/law-changes` | records | 관·담 | phase45 | 1 | — | — | — |

## 2단계 — 기준정보·매칭·사업장 업무
| 번호 | 기능 | 메뉴 | 소스 | API | 저장 | 권한 | 시험 | 상태 | 문제점 | 수정결과 | 남은 작업 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2-A | 기준정보(회사·사업장·공정·설비·유해요인·화학물질·협력업체·부서) | `/base` 이하 | `client/src/pages/Base.jsx`, `shared/schema.js` | `/api/records` | records | 관·담 | api, ui-company | 1, 8 | 실제 회사 기준정보 미등록(정상) | — | 회사자료 등록 |
| 2-B | 서버 매칭·당사 영향 분석 | 영향 분석 | `shared/match.js`, `server/impact.js` | `/api/impact`, `/api/impact-queue/run` | records | 관·담 | api | 1, 8 | — | — | — |
| 2-C | 법령·재해 당사 적용 분석 | 사내 적용 검토 | `shared/impact.js` | `/api/impact` | records | 관·담 | api | 1, 8 | — | — | — |
| 2-D | 사업장별 업무·후속조치·권한 | `/tasks` | `server/tasks.js`, `server/access.js` | `/api/tasks` | records | 관·담·사 | api(사업장 격리) | 1 | — | — | — |
| 2-E | 대시보드·업종·캘린더·보고서 연계 | `/` `/calendar` | `shared/dashboard.js` | — (화면 계산) | — | 관·담 | dashboard, ui-sweep45 | 1 | — | — | — |
| 2-F | Firebase·Gemini 사용량 최적화 | 비용 및 사용량 | `server/usage.js`, `shared/aiRates.js` | `/api/admin/usage` | meta | 관 | api | 1 | 운영 실측 필요 | — | 55-P |

## 3단계 — 심사·문서·콘텐츠·보고·비서
| 번호 | 기능 | 메뉴 | 소스 | API | 저장 | 권한 | 시험 | 상태 | 문제점 | 수정결과 | 남은 작업 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 3-B | 인정·재인정 심사(기준·모의심사·증빙·D-day) | `/certs/hub` 등 | `server/certs.js`, `shared/cert.js` | `/api/criteria`, `/api/mocks`, `/api/certdocs` | records | 관·담 | phase3, api | 1, 8 | 공식 배점 미등록 시 계산 안 함(정상) | — | 심사기준 등록 |
| 3-C | 사내 문서 추출·버전·법령 대조 | `/docs/hub` | `server/doctext.js`, `server/docimpact.js` | `/api/regdocs`, `/api/docimpact/*`, `/api/docdrafts` | records, Storage `texts/` | 관·담 | phase3 | 1, 8 | 구형 DOC/PPT/XLS·스캔 PDF 추출 불가 | — | 55-L 검토 결과표 |
| 3-D | 가디언스 연동 인터페이스(모의) | 가디언스 연동 | `server/guardians.js`, `shared/guardians.js` | `/api/guardians/preview`, `/api/guardians/test` | guardians_log | 관 | api(모의 서버) | 7 | 상대 수신 함수·비밀키 없음 | — | 55-S |
| 3-E | 교육 PPT(16:9·4:3, 블록, 강사 메모, 넘침 검사) | `/ppt/new` | `server/ppt.js`, `shared/ppt.js` | `/api/ppts/*` | records, Storage `ppt/` | 관·담 | phase3, render5 | 1 | 편집 후 목차 자동 갱신 없음 → 55-I에서 목차 대조 경고·목차 다시 만들기 추가 | — | 55-I |
| 3-F | 웹툰·포스터·카드뉴스·TBM·홈페이지 | `/creative/new` | `server/creative.js`, `shared/creative.js` | `/api/creatives/*`, `/api/creative/*` | records, Storage `creative/` | 관·담 | phase3, render5 | 1, 7 | 외부 그림 생성 미연결(프롬프트·업로드 방식) | — | 55-J |
| 3-G | 경영진 업무보고(PDF·PPTX·Excel) | `/execreport/new` | `server/execreport.js`, `shared/execreport.js` | `/api/execreports/*` | records, Storage `execreport/` | 관·담 | phase3, render5 | 1 | — | — | 55-K |
| 3-H | AI 업무비서(검색 14종·근거 링크·권한 범위) | `/assistant` | `server/assistant.js`, `shared/assistant.js` | `/api/assistant/search`, `/api/assistant/ai` | ai_answers, assistant_history | 관·담·회 | api, phase5 | 1 | 근거상태 구분 표시 없음 | — | 55-D·55-F |
| 3-I | 비용·보안·권한·성능 | 비용 및 사용량 | `server/usage.js`, `server/access.js` | — | meta | 관 | api, perf | 1 | — | — | 55-P·55-Q |
| 3-J | 상태 배지·화면·통합 시험 | 전체 | `shared/status.js` | — | — | 전체 | phase3, ui-sweep45 | 1 | — | — | — |
| 3-R | AI 추천 후속조치(원인·통합 추천·처리) | `/recs` | `server/recs.js`, `shared/recs.js` | `/api/recs/*` | records | 관·담 | recs | 1 | — | — | — |
| 3-X | AI 자동 분석 관리센터 | `/ai-center` | `client/src/pages/AiCenter.jsx` | `/api/ai/center` | meta | 관 | center | 1 | — | — | — |

## 3.5·3.6단계 — 안정화·진단·질문 해석
| 번호 | 기능 | 메뉴 | 소스 | API | 저장 | 권한 | 시험 | 상태 | 문제점 | 수정결과 | 남은 작업 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 3.5-C | 수집 상태 구분·정보원별 상세 | 정보 수집처 관리 | `shared/sourceHealth.js` | `/api/sources/*` | sources | 관 | phase35 | 1 | '요청 성공'과 '신규자료 실제 읽음' 구분 진단 부족 | 55-E에서 읽은 건수·연속 0건·읽기 진단 추가 | — |
| 3.5-D | AI 분석 흐름·선택 분석 | `/ai-center` | `server/collect/analyze.js` | `/api/ai/run`, `/api/ai/queue` | ai_jobs | 관 | center, queue | 1 | — | — | — |
| 3.5-E/F | 당사 맞춤 대응·신뢰성(P1~P4, 법적 구분) | `/recs` | `shared/aiPriority.js` | — | records | 관·담 | phase35 | 1 | — | — | — |
| 3.5-G/L/M | 브리핑·시스템 진단·초기 설정 도우미 | `/system` | `shared/sysDiag.js` | `/api/system/diag` | meta | 관 | phase35 | 1 | — | — | — |
| 3.5-H | 비용·사용량 경고·차단 | 비용 및 사용량 | `shared/costAlert.js` | — | meta | 관 | phase35 | 1 | — | — | — |
| 3.6-A~D | 질문 해석(날짜·등급·업종) | AI 업무비서 | `shared/question36.js` | — | — | 관·담 | search36 | 1 | — | — | — |
| 3.6-G | 수집 중단 대응·개별 재시도 | 수집처 관리 | `server/collect/*` | — | sources | 관 | flow36 | 4 | 개별 재시도 연결 남음(3.6 결과) | — | 55-R |
| 3.6-K | 백업·복원(첨부 포함, 손상 거부) | 설정 → 데이터 관리 | `server/backup36.js` | `/api/admin/backup`, `/api/admin/restore` | Storage | 관 | api, phase45 | 1, 4 | 중간 장애 복구 훈련 남음 | — | 55-R |
| 3.6-M·N | 추천·품질(이전 분석 비교 UI) | `/recs` | `shared/recs.js` | — | records | 관 | recs | 4 | 이전 분석 비교 화면 남음 | — | 55-D |

## 4단계 — 회원·사내 UI·맞춤 정보
| 번호 | 기능 | 메뉴 | 소스 | API | 저장 | 권한 | 시험 | 상태 | 문제점 | 수정결과 | 남은 작업 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 4.0-A | 아이디·비밀번호 가입·즉시 이용 | 회원가입 | `server/members.js`, `client/src/pages/Auth.jsx` | `/api/auth/setup`, `/api/auth/id-check` | users | 비·회 | member, api, ui-member | 1 | — | — | — |
| 4.0-B | 복구코드·비밀번호 변경·탈퇴·정지 | 마이페이지 | `server/members.js` | `/api/me/recovery/*`, `/api/me/withdraw` | users | 회 | api, ui-member | 1 | — | — | — |
| 4.0-C | 회원관리센터·회원 AI 한도 | `/members-admin` | `client/src/pages/MemberAdmin.jsx` | `/api/admin/members/*` | users | 관 | api, ui-member | 1 | — | — | — |
| 4.1 | 사내 UI(메뉴 9그룹·메뉴 검색·최근 메뉴·화면설정·위젯) | 전체 | `client/src/App.jsx`, `shared/schema.js` MENU | — | localStorage·계정 | 관·담 | ui-company, ui-sweep45 | 1 | — | — | 55-N |
| 4.2 | 맞춤 피드·스크랩·메모·일정(.ics)·알림·브리핑·자료실 | 회원 화면 | `client/src/pages/Member.jsx`, `server/members.js` | `/api/me/feed`, `/api/me/items`, `/api/me/notifications` | users/{uid}/* | 회 | member, ui-member | 1, 7 | 모바일 웹 푸시는 키 필요 | — | 55-O |
| 4.3 | 역할 격리·성능·25 시나리오 | — | `test/api.test.js`, `test/perf.mjs` | — | — | 전체 | api, perf | 1 | — | — | 55-Q |

## 4.5단계 — 지능화
| 번호 | 기능 | 메뉴 | 소스 | API | 저장 | 권한 | 시험 | 상태 | 문제점 | 수정결과 | 남은 작업 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 4.5-B/C | 대기열 우선순위·시간대 배분·긴급 예비 | `/ai-center` | `server/collect/plan.js` | — | meta | 관 | phase45, center | 1 | — | — | — |
| 4.5-D | 공통 집계(성공률 분리) | 관리센터 | `shared/aiState.js` | — | — | 관 | phase45 | 1 | — | — | — |
| 4.5-E | 수집 품질·장기 미수집 경고 | 수집처 관리 | `shared/sourceQuality.js` | — | sources | 관 | phase45 | 1 | 같은 사건 기사 묶음·삭제 링크 표시 남음 | 55-E에서 정정·후속·중복 후보 연결, 원문 링크 점검(없음·접근 제한) 추가 | — |
| 4.5-F | 업종 맞춤 추천·숨기기·개인화 끄기 | 회원 피드 | `shared/personal.js` | `/api/me/feed`, `/api/me/hide` | users | 회 | phase45, member | 1 | — | — | 55-O |
| 4.5-G | 오늘의 업무비서 14구역 | `/today` | `shared/today.js` | — (화면 계산) | — | 관·담 | phase45 | 1 | — | — | — |
| 4.5-H | 사고사례 15단계 흐름 | 재해사례 상세 | `shared/incidentFlow.js` | — | records | 관·담 | phase45 | 1 | — | — | — |
| 4.5-I | 법령 조문 비교·시행 D-day | `/changes/compare` | `shared/articleDiff.js` | — | records | 관·담 | phase45 | 1 | — | — | — |
| 4.5-J | 통합 검색(유사어·오타·자동완성·최근 검색) | `/search` | `shared/searchAssist.js` | `/api/saved-searches` | — | 관·담 | search36 | 1 | — | — | — |
| 4.5-K | 브리핑·보고 직전 기간 비교 | 브리핑·보고 | `shared/briefDelta.js` | — | — | 관·담 | phase45 | 1 | — | — | 55-K |
| 4.5-M | 일정·알림(반복·.ics·브라우저 알림) | `/calendar` | `shared/calendarPlus.js` | — | records | 관·담·회 | phase45, ui-calendar5 | 1, 7 | 모바일 웹 푸시는 외부 설정 | — | — |
| 4.5-N | 화면(설정 동기화·오류 복구·스켈레톤) | 전체 | `client/src/components/Resilience.jsx` | — | — | 전체 | ui-sweep45 | 4 | 넓은 표 카드형 전환 일부만 | — | 55-N |
| 4.5-O | 비용·성능 규모 모의 | 비용 | `shared/scaleModel.js` | — | — | 관 | phase45, perf | 1 | 운영 실측 아님 | — | 55-P |
| 4.5-P | 외부 자료 지시 주입 차단·관리자 API 42종 | — | `shared/fence.js` | — | — | — | phase45 | 1 | — | — | 55-Q |
| 4.5-Q | 백업 복원 미리보기(차이·충돌) | 데이터 관리 | `server/backup36.js` | `/api/admin/restore` | Storage | 관 | phase45 | 1 | — | — | 55-R |
| 4.5-R | 가디언스 12종 준비 | 가디언스 연동 | `server/guardians.js` | — | — | 관 | api | 7 | 상대 시스템·키 | — | 55-S |

## 5단계 — AI 업무 플랫폼
| 번호 | 기능 | 메뉴 | 소스 | API | 저장 | 권한 | 시험 | 상태 | 문제점 | 수정결과 | 남은 작업 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 5-B | AI 업무총괄센터(이번 달·다음 달·계절·반복) | `/today` | `shared/today.js` | `/api/records`(업무 필드) | records | 관·담 | phase5, api | 1 | 업무 상태 7종(요구 11종) → 55-G에서 11종 보완 | — | 55-G |
| 5-C | 분야별 AI 비서 12분야·질문 기록 | `/assistant` | `shared/assistantDomains.js` | `/api/assistant/history`, `/api/assistant/settings` | assistant_history | 관·담 | phase5, api | 1 | 계정별 업무기억 없음 → 55-F에서 보완 | — | 55-F |
| 5-D | 통합 지식 연결(이유 표시) | 자료 상세 | `shared/knowledge.js` | `/api/links` | records | 관·담 | phase5, api | 1 | — | — | 55-M |
| 5-E | 지능형 모니터링(상태·변경 부분) | 자료 상세 | `shared/infoTrack.js` | — | records | 관·담 | phase5 | 1 | — | — | — |
| 5-F | 법규 이행관리 | `/obligations` | `shared/obligation.js` | `/api/obligations`, `/api/obligations/from-law-change` | records | 관·담 | phase5, api | 1, 8 | 사업장 없으면 확정 불가(정상) | — | — |
| 5-G | 사고 동향 분석 | `/incidents/trends` | `shared/incidentTrend.js` | — | — | 관·담 | phase5, ui-incidentfill | 1 | — | — | — |
| 5-H | 위험성평가 작업표·4방법·점검 6종 | `/ra` | `shared/raSheet.js`, `client/src/pages/RaSheet.jsx` | `/api/records`(작업표 필드) | records | 관·담 | phase5, api | 1, 8 | 품질검토 6종(요구 12종), 출력 형식 | — | 55-H |
| 5-I | 인정심사 사업장별 비교 | `/certs/hub` | `shared/certReadiness.js` | — | — | 관·담 | phase5 | 8 | — | — | — |
| 5-J | 교육자료(퀴즈·유인물·정답지) | 교육 PPT | `shared/eduHandout.js` | `/api/ppts/:id/quiz` 등 | records | 관·담 | phase5, render5 | 1 | 대본·SRT 없음 → 55-I에서 대본(Word)·내레이션·SRT 초안·SRT 교정 추가 | — | 55-I |
| 5-K | 홍보 콘텐츠(웹툰 4~12컷·포스터) | 홍보물 | `shared/creative.js` | `/api/creatives/*` | records | 관·담 | phase5, render5 | 1 | 55-J에서 썸네일·스토리보드 추가 | — | 55-J 완료 |
| 5-L | 사용자 지정 자동화(기본 꺼짐) | `/automations` | `server/automation.js`, `shared/automation.js` | `/api/admin/automations` | automations | 관 | phase5, api | 1, 7 | 운영 규칙 켜기는 승인. 55-G 반복업무 템플릿 8종(꺼진 상태로 생성)·대상 유형 콘텐츠·경영진 보고 추가 | — | 55-G 템플릿 |
| 5-M | 통합 캘린더(연간·겹침·인쇄) | `/calendar` | `shared/calendarPlus.js` | — | records | 관·담 | ui-calendar5 | 1 | — | — | — |
| 5-N | 경영진 인사이트(법규 이행 보고) | 경영진 보고 | `server/execreport.js` | — | records | 관·담 | phase5, render5 | 1 | — | — | 55-K |
| 5-O | 개인 맞춤(제외 키워드·기관) | 회원 설정 | `server/members.js` | `/api/me/prefs`, `/api/me/prefs/reset` | users | 회 | phase5, api | 1 | — | — | 55-O |
| 5-P | 문서·근거 검색(문서 내 위치) | AI 업무비서 | `shared/docFormats.js` | — | — | 관·담 | phase5, api | 1, 7 | 스캔 PDF OCR 없음(유료·외부는 승인) | — | — |
| 5-Q | 가디언스 전송 14종 | 가디언스 연동 | `server/guardians.js` | — | guardians_log | 관 | api | 7 | 상대 수신 미구현 | — | 55-S |
| 5-R | AI 인용 검증·평가·신고 | AI 업무비서 | `shared/citeCheck.js` | `/api/assistant/feedback`, `/api/admin/ai-quality` | ai_feedback | 관·담 | phase5, api | 1 | 근거상태 7종 구분 없음 | — | 55-D |
| 5-S | 기능별 AI 사용량·급증 경고 | 비용 및 사용량 | `shared/aiFeatureUsage.js` | — | meta | 관 | phase5 | 1 | — | — | — |

## 5.5단계(이번 단계) — 진행에 따라 갱신
번호별 결과는 [진행 기록](PHASE55_PROGRESS.md)을 따릅니다. 이 표는 각 차수 종료 시 갱신합니다.

| 번호 | 기능 | 상태 | 비고 |
|---|---|---|---|
| 55-A | 요구사항 추적표·기준 시험 | 1 구현 및 실제 검증 완료 | 이 문서, 기준 전체 시험 191/191 |
| 55-B | 메뉴·버튼·기능 전수 점검과 수정 | 1 구현 및 실제 검증 완료 | 버튼 376/376, 기능 흐름 105/105(36개 기능), 권한별 메뉴·링크 19/19. 수정 I-01~I-04·I-08·I-09·I-12~I-15. [화면 점검](PHASE55_UI_AUDIT.md) |
| 55-C | 업무 시나리오 10종 | 1 구현 및 실제 검증 완료 | 에뮬레이터 시험 10건, 처리 시간·문제·수정 기록. 수정 I-05~I-07·I-10·I-11. [시나리오](PHASE55_WORKFLOW_TEST.md) |
| 55-D | AI 답변 근거 상태 7종·법령 8개 항목·답변 검증 | 1 구현 및 실제 검증 완료(모의 응답) | 검증 질문 56문항, 전체 시험 214/214. 실제 Gemini 응답·공식 원문 대조는 ⚪ 미실행. [AI 품질 보고서](PHASE55_AI_QUALITY_REPORT.md) |
| 55-E | 수집 진단(요청 성공·실제 읽음 구분, 누락 가능성, 중복률, 링크·접근 제한, 중점 기관 7곳, 정정·후속·중복, 공식 원문 우선, 중요 변경) | 1 구현 및 실제 검증 완료(모의 피드) | 순수 함수 7건 + API 시험 1건. 운영 수집처 실제 응답·지방관서 RSS 제공 여부는 ⚪ 미검증. 지방관서는 기본 수집처 없음(진단 화면에 표시) |
| 55-F | 계정별 AI 업무 기억 13종(등록·목록·수정·삭제·초기화·끄기·활용 표시)·업무 이어가기 4종·이어서 질문·이전 결과물 기반 수정 | 1 구현 및 실제 검증 완료(모의 응답) | `/assistant` 업무 기억·이어서 질문, 회원 마이페이지 'AI 업무 기억', `/api/me/memory*`. 순수 함수 6건 + API 시험 1건(계정 분리·비밀정보 거절·AI 전송 범위). 실제 Gemini 응답은 ⚪ 미실행 |
| 55-G | 업무 후속관리(관리 항목 14종·상태 11종·자동 분류·장기 미처리 경고·기한 임박·우선순위 추천·월간 이월·효과 확인·완료 후 후속정보·중복 등록 방지·관련 문서 자동연결·반복업무 템플릿 8종) | 1 구현 및 실제 검증 완료 | `/tasks/followup`, 업무 상세 '후속관리' 카드, `/api/tasks/carry*`·`/api/tasks/:id/followup`·`/api/tasks/templates/:key`. 순수 함수 8건 + API 시험 1건. 자동화 규칙은 꺼진 상태로만 생성(켜기는 관리자 승인) |
| 55-H | 위험성평가서 작성 품질(작업 유형 10종·작업표 항목 16종·추상적 위험요인/일반 문구 대책 점검·규칙 기반 대책 후보·AI 행 초안·품질검토 12종·사용자 기준(사내 기본 기준)·근로자 참여/현장 확인/서명/조치 결과 대신 작성 금지·편집 가능한 Excel·PPTX) | 1 구현 및 실제 검증 완료(모의 AI 응답) | `/ra/:id` 작업표 카드, `shared/raReview.js`·`server/raSheet.js`(새), `/api/ra/:id/ai-rows`·`/api/ra/:id/export`. 순수 시험 10건 + API 시험 1건, 화면 점검 `test/ui-ra55.mjs` 36/36, 출력 렌더는 [출력물 품질 보고서](PHASE55_OUTPUT_QUALITY_REPORT.md). 실제 Gemini 응답·Microsoft Office 열기 ⚪ 미실행. 회사 고유 양식 파일 채우기 미지원(G-09). 수정 I-24~I-29 |
| 55-I | 교육 PPT 품질(4:3·16:9·사용자 글꼴·난이도 3종·업종 관련 자료 추천·구성 요소 29종 중 표준 17종 선택·핵심 메시지·아이콘·위험 강조·흐름도·비교표·그림 자리·그림 비율 유지·미리보기·슬라이드/문장 다시 만들기·순서/추가/삭제·그림 교체·강사용 대본·유인물·퀴즈·내레이션·SRT 초안·SRT 검사/교정(순번·타임코드 유지)·렌더 점검) | 1 구현 및 실제 검증 완료(실제 Gemini 품질·MS Office 열기는 ⚪) | 순수 10, API 1(5.5-I), 화면 `ui-edu55.mjs`, 렌더 `render55i.mjs` 45/45. 수정 I-30~I-37. [출력물 품질](PHASE55_OUTPUT_QUALITY_REPORT.md) 3장. 남은 제한 G-10 |
| 55-J | 홍보물(웹툰·사고사례 만화·포스터·카드뉴스·TBM 인쇄자료·사내 게시물·홈페이지·전자책·교육영상 스토리보드), 선택 항목, 시리즈·후속편·썸네일, 그림 없이도 동작 | 1 구현 및 실제 검증 완료(실물 인쇄·외부 그림 생성은 ⚪/연결 없음) | 순수 6, API 1(5.5-J), 화면 `ui-creative55.mjs` 41/41. [출력물 품질](PHASE55_OUTPUT_QUALITY_REPORT.md) 4장 |
| 55-K | 경영진 보고(일일~연간·1페이지·특별·추진현황), 13개 기본 구성, 이전 보고 비교·중복 제거·변경 강조·그래프·계획 대비·KPI·원본 바로가기·수정·확정·개정 이력·PPTX/PDF/Excel, 외부 동향 중심 | 1 구현 및 실제 검증 완료(실제 Gemini 문체·MS Office 열기는 ⚪) | 순수 4, API 1(5.5-K), 화면 `ui-exec55.mjs` 22/22 |
| 55-L | AI 문서 검토·교정(11개 대상 문서·14개 검토 기준·위치/원본/문제/권장/이유/근거/중요도·원본과 수정안 비교·고른 항목만 수정·형식 유지·수정본 별도 생성·미지원 형식 안내) | 1 구현 및 실제 검증 완료(모의 AI 응답). 맞춤법은 자주 틀리는 표기만, 모순·표와 본문 불일치는 AI 연동 시에만 | `/docreviews`, `shared/docReview.js`·`server/docReview.js`, `/api/docreviews/:id(/analyze·/apply·/report)`. 순수 6, API 1(5.5-L), 화면 `ui-docreview55.mjs` 17/17. 남은 제한 G-11 |
| 55-M | 업무별 통합 자료관리(자료함·자동연결·직접연결·관련자료 추천·버전·초안/확정 구분·작성/수정일·관련 업무 이동·일괄/선택 ZIP·진행이력·업무 내 검색, 중복 저장 없음, 원래 접근권한 유지) | 1 구현 및 실제 검증 완료 | 업무 상세 '자료함' 탭, `shared/bundle.js`·`server/bundle.js`, `/api/tasks/:id/bundle(/zip)`. 순수 3, API 1(5.5-M), 화면 `ui-bundle55.mjs` 15/15. 남은 제한 G-12 |
| 55-N | UI/UX 개선(오늘 업무 홈·메뉴 검색·즐겨찾기·최근 메뉴/자료/화면·빠른 업무/AI/등록·화면별 도움말·처음 안내·자동 저장·저장 전 경고·뒤로 가기 조건/위치 유지·키보드·모바일 터치, 7개 해상도) | 1 구현 및 실제 검증 완료(일부 제한 G-13) | `client/src/ux.js`·`components/ScreenHelp.jsx`, `ui-usability55.mjs` 15/15(7개 해상도 홈·업무 캡처), 버튼 전수 392/392 |
| 55-O | 일반회원(가입 필수는 아이디·비밀번호, 업종 간단 선택, 키워드 추천, 추천 이유, 관심 없음, 읽음 표시, 새 자료만, 읽은 자료 숨기기, 관련성 낮은 자료 후순위, AI 남은 사용량, 복구 안내, 탈퇴·개인정보 안내, 본인·공개 자료만) | 1 구현 및 실제 검증 완료 | `shared/personal.js`(filterFeed·suggestKeywords), `/api/me/feed`·`/api/me/keyword-suggest`, 시험 `phase55-member` 3·API 1, 화면 `ui-member.mjs` 34/34. 남은 제한 G-14 |
| 55-P | AI·운영비 절감(중복 분석·요청 차단, 재사용, 한도, 자동화 실행 상한, Firestore 최적화, 규모별 성능 전후 비교, 모의/실측 구분) | 2 구현 완료(운영 수치 미검증) | `PHASE55_COST_REPORT`·`PHASE55_PERFORMANCE_REPORT`, 시험 `phase55-cost` 2·API. 남은 제한 G-15 |
| 55-Q | 역할별 권한 시험(비로그인~최고관리자), 자료 분리, 권한 변경 이력, 비밀값·개인정보 노출, 가입 제한 | 2 구현 완료(경로 전수+기존 개별 시험, 운영 미검증) | `PHASE55_SECURITY_REPORT`, 시험 `phase55-security`. '최고관리자'는 별도 등급이 없어 관리자로 갈음 |
| 55-R | 장애 대응(원인 안내·재시도·임시 저장·중복 방지·실패 작업 목록·반복 오류 경고), 백업·복원(범위·무결성·미리보기·충돌·직전 자동 백업·자동화 규칙) | 2 구현 완료(에뮬레이터, 운영 복구 미실행) | `PHASE55_OPERATION_GUIDE`, 시험 `phase55-recovery`·API 5.5-R·`ui-recovery55` 10/10 |
| 55-S | Guardians 연동 사전검증(항목별 준비 상태, 모의 서버 10개 상황, 자료별 규격, 6단계 지시서·시험 규격) | 2 구현 완료(모의 서버, 실제 SG 미연결) | `PHASE6_GUARDIANS_REQUIREMENTS`, 시험 `phase55-guardians` 2. 관리자·담당자 매핑은 개인정보로 설계상 제외 |
| 55-T | 통합 시험 60항목(기록 9개 항목)·문서 17종·최종 보고 | 1 구현 및 실제 검증 완료(로컬). 13항목은 모의·에뮬레이터 한정 | `PHASE55_TEST_REPORT`, `PHASE55_FINAL_REPORT`, 시험 `phase55-t` 1 |
