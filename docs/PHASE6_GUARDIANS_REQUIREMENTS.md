# 6단계 세이프티 가디언스 연동 개발 지시서·시험 규격 (5.5-S 산출물)

> 작성 2026-12-25. 대상: 세이프티 가디언스(상대 프로젝트) 개발자. 이 문서는 세이프티 인텔리전스(이하 SI) 쪽에 **이미 구현되어 모의 서버로 시험한 규격**을 정리한 것입니다.
> - SI는 가디언스(이하 SG) 저장소를 수정하지 않았고, 실제 SG 서버에 자료를 보낸 적이 없습니다. 아래 결과는 모두 **로컬 모의 서버** 결과입니다.
> - 기본 규격(서명·봉투)은 [docs/GUARDIANS_INTEGRATION.md](GUARDIANS_INTEGRATION.md), 5단계 추가 유형은 [docs/GUARDIANS_PHASE5_REQUIREMENTS.md](GUARDIANS_PHASE5_REQUIREMENTS.md)와 같으며, 이 문서가 그 둘을 대체하지 않고 보완합니다.

## 1. 연동 항목별 준비 상태(SI 쪽)
| 항목 | SI 구현 | 상태 |
|---|---|---|
| 사업장 정보 매핑 | 사업장 매핑 화면·API(`PUT /api/guardians/sites/:siteId`), 같은 SG 사업장 중복 연결 차단, **보내기 직전 매핑 재확인(5.5-S)** | 준비됨 |
| 관리자·담당자 매핑 | 사람 이름·연락처는 양방향 모두 보내지 않음(개인정보). 담당자 연결은 각 시스템 안에서 처리 | **설계상 제외** — 필요하면 6단계에서 역할 코드만 주고받는 방식 협의 |
| 법령 변경 검토업무 | `law_change_notice`, `obligation_notice`(적용 확정 후만) | 준비됨 |
| 산업재해 사례 | 보내기 `incident_lesson`, 받기 `accident_report`(개인정보 제거, 참고 보관) | 준비됨 |
| 위험성평가 초안 | `ra_worksheet`(작업표 행, 담당자·참여자 제외), `ra_reference` | 준비됨 |
| 특별점검 체크리스트 | `checklist_template`(항목 필수) | 준비됨 |
| 개선조치 요청 | `action_request` → 응답 `sgId`를 개선조치 연결키로 저장 | 준비됨 |
| 교육자료 전달 | `education_material`, `edu_ppt_notice`(슬라이드 본문은 보내지 않음) | 준비됨 |
| 업무처리 상태 | 받기 `improvement_status`(접수·조치중·조치완료·검토중·반려·최종완료) | 준비됨 |
| 완료결과 수신 | `improvement_status` 최종완료 → SI 관리자가 '반영'해야 업무가 '조치결과 제출'로 바뀜(자동 반영 없음) | 준비됨 |
| 전송·수신 이력 | 요청·승인·반려·전송 성공/실패·수신·반영 기록(`GET /api/guardians/log`, 관리자) | 준비됨 |

## 2. API 주소 규격
| 방향 | 주소 | 방식 | 인증 |
|---|---|---|---|
| SI → SG 자료 보내기 | `{SG 주소}/si/v1/inbound` | POST, 봉투 1건 | HMAC 서명(요청·응답 모두) |
| SI → SG 연결 시험 | `{SG 주소}/si/v1/ping` | GET | HMAC 서명 |
| SG → SI 자료 보내기 | `https://safteyintelligence.vercel.app/api/guardians/inbound` | POST, `{"items":[봉투…]}` 최대 100건 또는 봉투 1건 | HMAC 서명 |
| SG → SI 연결 시험 | `…/api/guardians/ping` | GET | HMAC 서명 |

- SG 주소는 SI 서버 환경변수 `GUARDIANS_API_URL`, 공유 비밀키는 `GUARDIANS_SHARED_SECRET`(양쪽 서버 환경변수에만, 브라우저·저장소·로그 금지).
- **SI 운영 환경에는 아직 두 값이 없습니다(미설정 = 전송 불가).** 설정은 운영 환경변수 변경이므로 관리자 승인 사항입니다.

## 3. 인증 방식
`X-SI-Timestamp`(유닉스 초), `X-SI-Nonce`(8~80자 영문·숫자·하이픈), `X-SI-Signature = hex(HMAC_SHA256(비밀키, METHOD\n경로\n시각\nnonce\nhex(SHA256(본문))))`.
응답은 `X-SG-Timestamp`, `X-SG-Signature = hex(HMAC_SHA256(비밀키, 상태코드\n시각\nhex(SHA256(응답본문))))`. 시각 허용 오차 5분, nonce 1회만. SI는 응답 서명이 틀리면 성공으로 보지 않습니다.

## 4. 요청·응답 데이터
요청 봉투(SI → SG):
```json
{ "schema": "si-sg/1", "direction": "si→sg", "type": "action_request",
  "idempotencyKey": "si:action_request:123:ab12cd34ef56ab78", "sentAt": "2026-12-25T01:00:00.000Z",
  "source": { "system": "safety-intelligence", "id": "123", "code": "TSK-2026-0001", "version": "2026-12-24T23:00:00.000Z" },
  "targets": [{ "sgWorkplaceId": "W1", "siSiteId": "45" }],
  "approvedAt": "…", "approvedRole": "admin", "payload": { "title": "…" } }
```
응답(SG → SI): `{"results":[{"idempotencyKey":"…","result":"accepted|duplicate|rejected","sgId":"…","reason":"…"}]}` — `accepted`·`duplicate`만 전송 완료로 처리합니다.

### 4.1 보내는 자료(SI → SG) — 필수·선택 항목
| 유형 | 이름 | 원본 자료 | 사업장 대상 | 필수 | 선택 |
|---|---|---|---|---|---|
| `law_change_notice` | 법령·제도 변경 안내 | law_change | 예 | title | promulgationNo, articles, changeType, lawStatus, promulgatedAt, effectiveAt, companyApplyAt, keyChanges, obligations, workerItems, industries, url |
| `incident_lesson` | 재해사례 교훈 공유 | incident | 아니오 | title | occurredAt, accidentType, industries, process, work, agent, overview, directCause, mgmtCause, prevention, extraPrevention, url |
| `hazard_info` | 유해·위험요인 정보 | hazard | 아니오 | name | category, keywords, measures, laws, description |
| `checklist_template` | 점검표 양식 | checklist | 예 | title, items | ctype |
| `ra_reference` | 위험성평가 참고자료 | ra | 예 | title | section, topic, year, industries, content, url |
| `education_material` | 교육자료 안내 | content | 아니오 | title | contentType, purpose, audience, industries, message, eduYear, eduMonth, eduHours, publishUrl |
| `action_request` | 조치 요청(업무) | task | 예 | title | taskType, priority, urgency, relatedLaw, dueAt, legalDue, details, needDocs, status |
| `calendar_event` | 안전보건 일정 | event | 아니오 | title, date | kind, endDate |
| `cert_schedule` | 인정·재인정 심사 일정 | cert | 예 | title | kind, status, validUntil, applyPlanAt, auditAt, nextPrepAt |
| `regulation_notice` | 사내 규정 개정 안내 | docdraft | 아니오 | title, body | kind |
| `edu_ppt_notice` | 교육 PPT 안내 | ppt | 아니오 | title | target, purpose, audience, industries, durationMin, slideCount, status |
| `obligation_notice` | 법규 이행 항목 안내 | obligation | 예 | title | status, lawName, article, basisText, sourceUrl, effectiveAt, cycle, legalDue, dueAt, action |
| `ra_worksheet` | 위험성평가 작업표 | ra | 예 | title, sheetRows | raMethod, freqMax, sevMax, bands, evalDate |
| `safety_notice` | 안전보건 정보 공지 | info | 아니오 | title | infoTypes, postedAt, effectiveAt, industries, summary, url |

- 필수 항목이 비면 SI가 전송 요청 자체를 만들지 않습니다(5.5-S).
- 날짜는 `YYYY-MM-DD`, 시각은 ISO 8601(UTC). 문자열은 전화번호·이메일·주민번호 형태를 가림 처리한 뒤 보냅니다.
- 선택 항목은 값이 없으면 키 자체가 빠집니다(빈 문자열을 보내지 않음).

### 4.2 받는 자료(SG → SI)
| 유형 | 이름 | 받는 항목 | 반영 대상 |
|---|---|---|---|
| `workplace` | 사업장 정보 | name, workplaceCode, region, industry, status, statusLabel | site |
| `inspection_result` | 현장 점검 결과(요약) | workplaceId, quarter, inspectionDate, score, grade, poorCount, totalItems | 참고 보관 |
| `improvement_status` | 개선조치 이행 현황 | workplaceId, requestKey, status, dueDate, completedAt, actionSummary | task |
| `accident_report` | 재해 발생 보고(개인정보 제외) | workplaceId, accidentDate, accidentType, seriousAccidentStatus, injuryPart, summary, cause, countermeasure | 참고 보관 |
| `self_inspection_result` | 사업장 자체점검 결과 | workplaceId, templateName, inspectionDate, result, issueCount, openActions | 참고 보관 |
| `legal_training_status` | 법정교육 이행 현황(집계) | workplaceId, trainingType, period, targetCount, completedCount, dueSoonCount, expiredCount | 참고 보관 |
| `legal_inspection_status` | 법정검사 이행 현황 | workplaceId, assetType, assetCount, validCount, dueSoonCount, expiredCount, nextDueDate | 참고 보관 |
| `calendar_progress` | 안전보건 일정 이행 | workplaceId, eventKey, title, date, status, completedAt | event |
| `monthly_checklist` | 월별 점검표 결과 | workplaceId, month, templateName, completed, issueCount | 참고 보관 |
| `safety_goal` | 안전보건 목표 이행 | workplaceId, year, goalTitle, target, actual, rate, status | 참고 보관 |

- 위 항목 외의 키와 개인정보로 보이는 키(이름·연락처·주소·생년월일·서명·사진·피해자 등)는 SI가 받을 때 버립니다. SG에서 먼저 빼서 보내 주세요.
- 수신 자료는 SI 관리자 검토 후 반영합니다(자동 반영 없음). '반영 대상'이 없는 유형은 참고 보관만 됩니다.
- `improvement_status.requestKey`는 SI가 보낸 `action_request`에 SG가 응답한 `sgId`입니다. `status` 값: 접수, 조치중, 조치완료, 검토중, 반려, 최종완료.

## 5. 접근 권한·승인 방식
- SI: 전송 요청은 편집 권한 이상, **승인·전송·수신 반영은 관리자만**. 사업장 담당자·열람자는 연동 기능 사용 불가.
- 원본이 요청 후 바뀌면 승인 시 다시 확인을 요구합니다. 예시(DEMO) 자료는 보낼 수 없습니다.
- 연동은 기본 꺼짐이며, 관리자가 유형별로 보내기·받기를 따로 켭니다.
- SG도 받은 자료를 관리자 승인 화면을 거쳐 반영해야 합니다(자동 공지·업무 배정·대량 알림 금지).

## 6. 오류 처리·재시도·중복 기준
| 상황 | SI 동작 | SG에 바라는 동작 |
|---|---|---|
| 연동 주소·비밀키 미설정 | 전송 거부, 외부 호출 없음, 파일 내보내기 안내 | — |
| 연결 실패 | '전송 실패' + "상대 서버에 연결할 수 없습니다" 기록, 관리자가 다시 전송 | — |
| 응답 15초 초과 | '전송 실패' + "응답 시간 초과" | 15초 안에 응답(무거운 처리는 접수 후 비동기) |
| 서명 오류·오래된 시각·재사용 nonce | 수신 401, 보낼 때는 실패 처리 | 같은 기준으로 401 |
| 필수 항목 누락 | 요청 단계에서 거부 | 누락 시 `rejected` + `reason` |
| 사업장 매핑 없음 | 보내지 않고 '전송 실패'(원인에 사업장명), 매핑 후 재전송 | 알 수 없는 `sgWorkplaceId`면 `rejected` |
| 거부(`rejected`) | '전송 실패' + 상대 사유 저장, 재전송 가능 | 사유를 한국어로 |
| 재시도 | 자동 재시도 없음(관리자가 '다시 전송'). 시도 횟수·마지막 오류 기록 | 같은 `idempotencyKey`로 다시 오면 `duplicate` + 같은 `sgId` |
| 중복 | 같은 내용(같은 자료·유형·내용 해시)의 요청은 409. 전송 완료 건은 다시 보내지 않음 | `idempotencyKey` 기준 1회 저장 |

## 7. 개정 이력
- 같은 자료를 고쳐 다시 보내면 **새 `idempotencyKey`**(내용 해시가 바뀜)와 **같은 `source.id`**, 새 `source.version`으로 보냅니다.
- SG는 `source.id`가 같으면 같은 자료의 개정본으로 보고 최신 판으로 갱신하되, 이전 판 기록은 남겨 주세요.
- SI는 유형별 마지막 `sgId`를 매핑에 보관합니다(`GET /api/guardians/map`).

## 8. 시험 규격(SG 개발자용)
SI 저장소의 `test/phase55-guardians.test.js`가 아래 10개 상황을 모의 서버로 확인합니다(2026-12-25 통과). SG 서버가 준비되면 **SG 시험 환경**에서 같은 순서로 확인합니다. 운영 SG·실제 회사자료는 쓰지 않습니다.

| # | 상황 | 준비 | 기대 결과 |
|---|---|---|---|
| 1 | 정상 전송 | 사업장 매핑 W1, 조치 요청 승인 | SG `accepted` + `sgId`, SI '전송 완료', 대상 `sgWorkplaceId`=W1 |
| 2 | 중복 전송 | 1과 같은 내용 | SI 요청 409, 완료 건 재전송은 건너뜀. SG는 같은 키에 `duplicate` |
| 3 | 필수자료 누락 | 항목 없는 점검표 | SI 요청 단계 400(`items`), SG로 안 감 |
| 4 | 인증정보 미설정 | 연동 환경변수 없음 | SI '연동 정보 미설정', 전송 400, 외부 호출 0건 |
| 5 | 서버 연결 실패 | SG 연결 끊김 | SI '전송 실패' + 연결 안내 |
| 6 | 응답시간 초과 | SG 20초 지연 | 15초에 끊고 '전송 실패' + 시간 초과 |
| 7 | 재시도 | 5·6 뒤 SG 정상화 | 다시 전송 → '전송 완료', 시도 3회, SG 저장 1건 |
| 8 | 같은 자료 개정본 | 조치 요청 내용 수정 후 재요청 | 새 키·같은 `source.id`·다른 `version`, 둘 다 저장 |
| 9 | 사업장 매핑 실패 | 매핑 없는 사업장의 조치 요청 | SG로 보내지 않고 '전송 실패'(사업장명), 매핑 후 재전송 성공 |
| 10 | 처리완료 결과 수신 | SG가 `improvement_status` 최종완료 전송 | SI '검토 대기'(개인정보 제거) → 관리자 반영 시 업무 '조치결과 제출'·결과 기록 |

추가로 확인할 것: 서명 틀림·5분 넘은 시각·nonce 재사용 거부(양쪽), 응답 서명 확인, 100건 묶음 수신, 한국어 `reason`.

## 9. 6단계 진행 순서와 승인 필요 사항
1. SG 개발자: 2~7절에 맞춰 `/si/v1/inbound`·`/si/v1/ping`, SI로 보내는 기능 구현(SG 시험 환경).
2. 양쪽 시험 환경에 시험용 공유 비밀키 설정 → 8절 10개 상황 시험.
3. **승인 필요**: SI 운영 환경변수(`GUARDIANS_API_URL`, `GUARDIANS_SHARED_SECRET`) 등록, 운영 연동 켜기, 첫 실제 자료 전송, SG 프로젝트 수정.
4. 운영 첫 전송은 관리자 1건 승인 → 결과·이력 확인 후 유형별로 넓힙니다.
