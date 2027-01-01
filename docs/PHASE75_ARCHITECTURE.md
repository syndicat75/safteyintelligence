# 7.5단계 구조

갱신 2026-12-26 · 전체 구조는 [ARCHITECTURE.md](../ARCHITECTURE.md), 7단계 구조는 [PHASE7_ARCHITECTURE.md](PHASE7_ARCHITECTURE.md).

## 1. 흐름
7단계 점검(`inspections`) → 사진(`inspect_photos`, 위험부위 `hazards[].hid`) → **개선 전후 검토**(`inspect_improves`, 위험부위 하나에 하나):
1. 개선 후 사진
2. 비교 전 확인(프로그램)
3. AI 비교 초안
4. 담당자 검토(적정성·현장 확인)
5. 승인(본사)
6. 재점검

그 뒤 연결되는 기능:
- 반복 위험요인
- 위험지도
- 설비 이력
- 맞춤 점검표
- 성과·우선순위·전문비서
- 우수사례
- 결과물·교육자료
- 품질 관리
- 비용·보안 점검

원래 점검·사진 기록은 바꾸지 않는다. 개선조치 업무(`records` type=task)는 `syncTask`가 같은 뜻의 상태로 맞춘다. 승인 전에는 업무가 '완료'가 되지 않는다.

## 2. 파일
| 영역 | 서버 | 공용 규칙 | 화면 |
|---|---|---|---|
| 1·2차 개선 전후 검토·승인·위험성 효과·보고서 | `server/improve.js` | `shared/improve.js` | `client/src/pages/Improve.jsx` |
| 3차 반복·지도·설비·QR·점검표·모바일 점검 | `server/improve3.js` | `shared/improve3.js` | `Improve3.jsx` |
| 4차 성과·우선순위·전문비서 | `server/improve4.js` | `shared/improve4.js` | `Improve4.jsx` |
| 5차 우수사례·결과물 18종·교육자료 | `server/improve5.js`, `server/improve5render.js` | `shared/improve5.js` | `Improve5.jsx` |
| 6차 품질 관리·비용·보안 점검 | `server/improve6.js` | `shared/improve6.js` | `Improve6.jsx` |
| 공통 | `server/inspectQuota.js`(한도·사용량·`noteInspect({feature})`), `server/access.js`, `server/app.js`(백업·복원) | `shared/menuAccess.js` | `App.jsx`(경로) |

## 3. 데이터(새 컬렉션만, 기존 구조 변경 없음)
| 컬렉션 | 내용 |
|---|---|
| `inspect_improves` | 개선 전후 검토. 상태, 개선 전·후 사진 id, `compare`(AI 초안), `aiFirst`(최초 AI 결과), `qa`(담당자 수정), `review`, `adequacy`, `risk`, `approval`, `approvals[]`, `revisions[]`, `history[]` |
| `imp_recur` | 담당자가 확정한 반복 위험요인 묶음(members = 사진:위험부위) |
| `imp_maps` | 위험지도(구역·핀, 기본 비공개, 도면 Storage `imp-maps/`) |
| `imp_equip` | 설비(관리번호·주기·연결 점검·QR 토큰) |
| `imp_cl` | 맞춤 점검표·점검본(버전·항목·배점·사진) |
| `imp_best` | 우수 개선사례(승인 사본·공유·적용) |
| `meta/inspect_usage` | 기능별 사용량(7단계부터, 7.5에서 기능 이름 추가) |

Storage:
- 개선 후 사진: `improve/{검토}/{사진}/work.jpg·thumb.jpg`
- 도면: `imp-maps/`
- 점검표 사진: `imp-cl/`

모두 서버가 권한을 확인한 뒤 전달하며, 응답에 `Cache-Control: private`를 붙인다.

## 4. 권한
- 원래 점검의 공개 범위(`canSeeInspection`)를 그대로 따른다. 사업장 계정은 자기 사업장만 볼 수 있다. 조회 전용 계정은 쓰기가 막혀 있다.
- 승인·담당자 지정·적정성 판단은 본사 담당자(관리자·담당자)만 할 수 있다.
- 비용·보안 점검·복원·승인 단계 설정은 관리자만 할 수 있다.
- 새 화면 경로는 `shared/menuAccess.js`, 사업장 계정 API는 `server/access.js` `SITE_ALLOW`에 등록되어 있다.

## 5. AI
- 비교는 `aiJson`(가림 → 길이 → 캐시 → 한도 → 대용량 확인)을 거친다. 7단계 '현장 사진 AI 분석' 허용 설정과 사용자별 하루 한도를 함께 쓴다.
- 같은 사진 조합·같은 지침이면 저장 결과를 재사용하고 한도를 차감하지 않는다.
- 응답은 `normalizeCompare`로 보정한다(다른 대상 → 비교 불가, 새 위험 → 새 위험요인 발견 등). 상태는 바꾸지 않는다.
- 모델명은 코드에 넣지 않고 기존 선택 규칙을 따른다.

## 6. 백업·복원(7차)
백업에는 `inspections`, `inspect_photos`, `inspect_finds`, `inspect_improves`, `imp_best`, `imp_equip`, `imp_maps`, `imp_cl`, `imp_recur`가 들어간다(`INSPECT_BACKUP`).

복원 미리보기는 컬렉션별 '되살림·그대로' 수를 보여 준다. 복원은 **지금 없는 문서만** 다시 쓰고, 있는 문서(승인 이후 수정 포함)는 건드리지 않는다. 사진·도면 파일은 백업에 들어가지 않는다.
