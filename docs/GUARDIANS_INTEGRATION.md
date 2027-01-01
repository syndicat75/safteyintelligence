# 세이프티 인텔리전스 ↔ 세이프티 가디언스 연동 규격 (si-sg/1)

두 시스템은 각자의 GitHub·Vercel·Firebase 프로젝트로 **독립 운영**합니다. 데이터베이스를 합치지 않고,
관리자가 승인한 자료만 서버 간 서명 요청으로 주고받습니다.

## 1. 현재 상태 (2026-12-20 확인)

| 항목 | 결과 |
|---|---|
| `syndicat75/safety-guardians` | 저장소가 비어 있음(커밋 없음) — 운영 소스 확인 불가 |
| `syndicat75/safety-guardians-external-edition` v1.0.0 | 브라우저가 Firestore에 직접 저장하는 구조. 서버 함수(`api/*.ts`)는 AI 요약·OCR·Google Drive·안전보건캘린더 푸시용이며 Firebase ID 토큰(사용자 로그인)으로 인증. **다른 시스템이 호출할 서버 간 연동 API 없음** |
| 세이프티 인텔리전스 | 연동 인터페이스·관리 화면·모의 테스트 구현 완료, **기본 꺼짐** |

→ 상태: **외부 시스템 연동 대기**. 아래 2절 작업이 가디언스에 구현되고 공유 비밀키가 양쪽에 등록되기 전까지는
"파일 내보내기·가져오기(JSON/Excel)"로 주고받습니다.

## 2. 세이프티 가디언스 쪽에서 필요한 작업

1. 서버 함수 2개 추가: `POST /si/v1/inbound`(인텔리전스 → 가디언스 수신), `GET /si/v1/ping`(연결 시험).
2. 요청 서명 검증(아래 3절). 5분 넘은 요청, 이미 쓴 nonce는 거부.
3. 응답 서명(아래 3절). 인텔리전스는 응답 서명이 맞지 않으면 전송 성공으로 보지 않습니다.
4. 중복 방지: 봉투의 `idempotencyKey` 기준으로 한 번만 저장하고, 다시 오면 `duplicate`로 응답.
5. 응답 형식: `{"results":[{"idempotencyKey":"…","result":"accepted|duplicate|rejected","sgId":"…","reason":"…"}]}`.
   `sgId`는 가디언스에서 만든 문서 ID(이후 개선조치·일정 이행 보고의 연결키로 사용).
6. 받은 자료는 가디언스 관리자 승인 화면을 거쳐 반영(자동 공지·자동 업무 배정·알림 대량 발송 금지).
7. 가디언스 → 인텔리전스 보내기: `POST https://safteyintelligence.vercel.app/api/guardians/inbound`, 같은 서명 방식,
   봉투 `schema: "si-sg/1"`, `direction: "sg→si"`, 최대 100건(`{"items":[…]}`).
8. 보내기 전 개인정보 제거: 재해자 성명·생년월일·연락처·주소·서명·사진은 보내지 않음(인텔리전스도 받을 때 다시 제거).
9. ID 매핑: 가디언스 사업장 ID(`workplaces` 문서 ID)를 `workplaceId`로, 조치 요청 응답의 `sgId`를 개선조치 `requestKey`로 사용.
10. 공유 비밀키는 양쪽 서버 환경변수에만 저장(`VITE_` 접두어 금지, 저장소·로그 금지). 교체 시 양쪽 동시 변경.

## 3. 인증(HMAC-SHA256)

요청 헤더
- `X-SI-Key-Id`: 키 식별자(기본 `si-1`)
- `X-SI-Timestamp`: 유닉스 초
- `X-SI-Nonce`: 일회용 값(UUID, 8~80자, 영문·숫자·하이픈)
- `X-SI-Signature`: `hex(HMAC_SHA256(비밀키, METHOD + "\n" + 경로 + "\n" + 시각 + "\n" + nonce + "\n" + hex(SHA256(본문))))`
- `Idempotency-Key`: 봉투의 `idempotencyKey`

응답 헤더
- `X-SG-Timestamp`, `X-SG-Signature = hex(HMAC_SHA256(비밀키, 상태코드 + "\n" + 시각 + "\n" + hex(SHA256(응답본문))))`

경로는 쿼리 문자열을 뺀 경로(예: `/si/v1/inbound`, 가디언스가 하위 경로에 있으면 그 경로 전체)입니다.

## 4. 봉투(envelope)

```json
{
  "schema": "si-sg/1",
  "direction": "si→sg",
  "type": "action_request",
  "idempotencyKey": "si:action_request:123:ab12cd34ef56ab78",
  "sentAt": "2026-12-20T01:00:00.000Z",
  "source": { "system": "safety-intelligence", "id": "123", "code": "TSK-2026-0001", "version": "2026-12-19T23:00:00.000Z" },
  "targets": [{ "sgWorkplaceId": "W1", "siSiteId": "45" }],
  "approvedAt": "…", "approvedRole": "admin",
  "payload": { "title": "…", "dueAt": "…", "details": "…" }
}
```

### 보내는 자료 14종 (인텔리전스 → 가디언스)
| type | 내용 | 원본 |
|---|---|---|
| law_change_notice | 법령·제도 변경 안내 | 법령·제도 변경사항 |
| incident_lesson | 재해사례 교훈 공유 | 산업재해 사례 |
| hazard_info | 유해·위험요인 정보 | 유해·위험요인 |
| checklist_template | 점검표 양식 | 체크리스트 |
| ra_reference | 위험성평가 참고자료 | 위험성평가 자료 |
| education_material | 교육자료 안내 | 안전보건 콘텐츠 |
| action_request | 조치 요청(업무) | 업무·후속조치 |
| calendar_event | 안전보건 일정 | 일정 |
| cert_schedule | 인정·재인정 심사 일정 | 인정·재인정심사 |
| regulation_notice | 사내 규정 개정 안내(승인된 초안만) | 사내 문서 개정 초안 |
| safety_notice | 안전보건 정보 공지 | 산업안전보건 정보 |
| edu_ppt_notice | 교육 PPT 안내(4.5-R, 검토 완료·자료실 등록만, 슬라이드 본문 제외) | 교육 PPT |
| obligation_notice | 법규 이행 항목 안내(5-Q, 적용 여부가 정해진 항목만) | 법규 이행관리 |
| ra_worksheet | 위험성평가 작업표(5-Q, 담당자 열·참여자 기록 제외) | 위험성평가 자료 |

필드는 `shared/guardians.js`의 `GX_SEND[type].fields`만 보냅니다. 비공개 필드·메모·담당자 개인정보는 보내지 않고,
본문 속 전화번호·이메일·주민번호 형태는 가립니다.

### 받는 자료 10종 (가디언스 → 인텔리전스)
| type | 내용 | 인텔리전스 반영 |
|---|---|---|
| workplace | 사업장 정보 | 사업장(이름·업종, 충돌 시 관리자 선택) |
| inspection_result | 현장 점검 결과 요약 | 참고 보관 |
| improvement_status | 개선조치 이행 현황 | 연결된 업무의 진행 단계·결과 기록(본사 '최종 완료'는 자동 아님) |
| accident_report | 재해 발생 보고(개인정보 제외) | 참고 보관 |
| self_inspection_result | 사업장 자체점검 결과 | 참고 보관 |
| legal_training_status | 법정교육 이행 현황(집계) | 참고 보관 |
| legal_inspection_status | 법정검사 이행 현황 | 참고 보관 |
| calendar_progress | 안전보건 일정 이행 | 연결된 일정 메모에 이행 기록 |
| monthly_checklist | 월별 점검표 결과 | 참고 보관 |
| safety_goal | 안전보건 목표 이행 | 참고 보관 |

허용 필드는 `GX_RECV[type].fields`. 그 밖의 항목과 개인정보로 보이는 키(이름·전화·이메일·생년월일·주소·서명·사진 등)는 버립니다.
받은 자료는 모두 "검토 대기" 또는 "충돌 검토"로만 저장되고, 관리자가 반영·참고 보관·반영 안 함을 선택합니다.

## 5. 인텔리전스 쪽 설정(사용자 작업)
1. Vercel 프로젝트 환경변수(서버 전용) 추가: `GUARDIANS_API_URL`(가디언스 배포 주소, 예: `https://guardians.example.com`),
   `GUARDIANS_SHARED_SECRET`(32자 이상 임의값, 가디언스와 동일), 선택 `GUARDIANS_KEY_ID`. 등록 후 재배포.
2. 메뉴 14 > 연동 설정·연결 시험에서 "서버 간 연동 사용"과 유형별 허용을 켜고 "연결 시험".
3. 메뉴 14 > 사업장 매핑에서 사업장별 가디언스 사업장 ID 입력.

## 6. 저장 위치(Firestore, 브라우저 직접 접근 차단)
`gx_outbox`(전송 요청·승인·전송 결과), `gx_inbox`(수신 자료·검토 결과), `gx_map`(사업장·자료 ID 매핑),
`gx_log`(연동 기록), `gx_nonce`(재전송 차단용 일회용 값), `settings/app` 문서의 `guardians` 항목(연동 스위치·유형별 허용·최근 연결 시험).
기존 `records` 자료 구조는 바꾸지 않으며, 반영 시 바뀐 자료에는 수정 이력(`guardians-sync`)이 남습니다.
