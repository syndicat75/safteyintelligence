# 4.5-R 세이프티 가디언스 연동 준비 점검

작성 2026-12-23. 가디언스 저장소는 읽기 전용으로만 확인 대상이며 이번 작업에서 수정하지 않았다. 실제 회사자료는 외부로 보내지 않았고, 송수신은 로컬 에뮬레이터의 모의 서버(시험 `3-D`)로만 검증했다.

## 1. 요구 기능 → 인텔리전스 쪽 준비 상태

| 요구 | 구현 위치 | 상태 | 검증 |
|---|---|---|---|
| 법령 변경 검토 업무 전달 | `law_change_notice`(변경사항) + `action_request`(검토 업무) | ✅ 구현 | `test/api.test.js` 3-D(모의 서버) |
| 사고사례 전달 | `incident_lesson` | ✅ 구현 | 3-D |
| 위험성평가 초안 전달 | `ra_reference`(위험성평가 자료, 초안 포함) | ✅ 구현 | 3-D |
| 개선조치 요청안 전달 | `action_request`(업무·후속조치) | ✅ 구현 | 3-D |
| 점검 체크리스트 전달 | `checklist_template` | ✅ 구현 | 3-D |
| 교육자료 전달 | `education_material`(콘텐츠) + **`edu_ppt_notice`(4.5-R 추가, 교육 PPT 안내)** | ✅ 구현 | 3-D 종류 수(12) |
| 처리상태 확인 | 가디언스 → 인텔리전스 수신 `GX_RECV`(조치 결과·이행 보고) + 전송 결과 `accepted/duplicate/rejected` | ✅ 인텔리전스 쪽 구현 | 3-D |
| 전송이력 | `/guardians/outbox`(상태별 목록), 연동 기록 `/guardians/log` | ✅ 구현 | 3-D |
| 중복 전송 방지 | 봉투 `idempotencyKey`(자료·버전 기준) + 상대측 `duplicate` 응답 처리 | ✅ 구현 | 3-D |
| 오류 및 재시도 관리 | 전송 실패 상태 표시·관리자 개별 전송 재실행(`/api/guardians/outbox/:id/send`, 화면 `/guardians/outbox?status=전송 실패`) | ✅ 구현 | 3-D |
| 연동 설정 상태 진단 | `/api/guardians/status`(설정·키 존재 여부만, 값 비노출), `/api/guardians/test`(관리자 연결 시험) | ✅ 구현 | 3-D |
| 자동 반영 금지 | 받은 자료는 관리자 검토 후 반영(`/api/guardians/inbox/:id/decide`) | ✅ 구현 | 3-D |

상대 시스템 실제 연결: 🟡 **외부 설정·상대측 개발 필요**(아래 2·3절). 모의 서버 검증 외의 실제 송수신은 하지 않았다(미검증).

## 2. 인텔리전스 쪽 환경변수(이름과 용도만)

| 이름 | 용도 | 비고 |
|---|---|---|
| `GUARDIANS_API_URL` | 가디언스 수신 주소(기본 경로 `/si/v1`) | 미설정이면 전송 버튼이 '연동 정보 없음'으로 막힘 |
| `GUARDIANS_SHARED_SECRET` | 요청·응답 HMAC 서명 공유 비밀키 | 서버 전용. `VITE_` 접두어 금지, 저장소·로그 금지 |
| `GUARDIANS_KEY_ID` | 키 식별자(기본 `si-1`) | 키 교체 시 양쪽 동시 변경 |

운영 환경변수 등록은 별도 승인 항목이다(이번 작업에서 등록하지 않음).

## 3. 가디언스 쪽 개발사항(상대 프로젝트 — 이번 작업에서 수정하지 않음)
`docs/GUARDIANS_INTEGRATION.md` 2절과 같다. 요약:
1. `POST /si/v1/inbound`, `GET /si/v1/ping` 서버 함수.
2. HMAC 서명 검증(5분 시각 창, nonce 재사용 거부)과 응답 서명.
3. `idempotencyKey` 기준 1회 저장, 재수신 시 `duplicate`.
4. 받은 자료는 가디언스 관리자 승인 후 반영(자동 공지·대량 알림 금지).
5. 새 종류 `edu_ppt_notice`(교육 PPT 안내) 수신 처리 — 필드: title, target, purpose, audience, industries, durationMin, slideCount, status.
6. 처리 결과를 `POST /api/guardians/inbound`로 회신(같은 서명 방식).

## 4. 다음 단계(승인 필요)
1. 가디언스 측 2절 구현 완료 확인(읽기 전용).
2. 양쪽 운영 환경변수 등록(관리자 승인).
3. 관리자 화면 '연결 시험' → 가상 자료 1건으로 `ping`·`inbound` 확인 → 결과를 이 문서에 기록.
