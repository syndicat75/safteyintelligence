# 7단계 구조(AI 현장점검)

갱신 2026-12-25 · 기존 구조(`ARCHITECTURE.md`) 위에 새 컬렉션·새 경로만 더했다. 기존 `records` 구조와 하위 호환을 유지한다.

## 1. 흐름
1. 브라우저: 사진 선택·촬영 → 방향 보정·긴 변 1600px JPEG(0.85)·썸네일 320px → 사용자가 가림 영역을 그리면 **업로드 전에 픽셀에 반영** → (선택) 이 기기 임시저장(IndexedDB 7일)
2. 서버 `POST /api/inspect/:id/photos`: JPEG 내용 확인(415)·4MB 제한(413)·EXIF/GPS 등 APP1~15 제거·같은 사진(해시) 409·품질(밝기·선명도·해상도) 판정 → Storage `inspect/{owner}/{inspectionId}/{photoId}/work.jpg·thumb.jpg`
3. 사용자가 '개인정보 확인' → 전송 미리보기·동의 → `POST /api/inspect/photos/:pid/analyze`
4. 분석: 관리자 허용(`inspect.aiEnabled`)·동의·개인정보 확인 검사 → `ai3.js aiJson`(가림 → 길이 → 캐시 → 한도 → 처리 중 확인 → **실제 호출 직전 사용량 예약(`beforeCall`)**) → 결과 검증(`normalizeAiResult`) → 사진 문서에 분석 정보(`analysis`: 모델·시각·모의 여부·재사용 등), AI 최초 결과(`aiOriginal`), 사람이 고칠 목록(`hazards`)을 따로 저장
5. 담당자 검토·수정 → 근거 연결·위험성평가 초안·개선조치(기존 업무 task)·결과물·교육자료·아차사고/양호사례
6. 영상: 브라우저에서만 재생해 장면을 사진으로 뽑는다(간격·최대 장수·구간·비슷한 장면 건너뛰기). **영상 파일은 서버·AI로 보내지 않는다.**

## 2. 저장 구조
| 위치 | 내용 |
|---|---|
| Firestore `inspections` | 점검(제목·날짜·유형·방식·업종·사업장·공유 범위·작성자·사진 수·종합의견·공유 승인·`deletedAt`) |
| Firestore `inspect_photos` | 사진(경로·해시·크기·품질·가림·상태·`analysis`(분석 정보)·`aiOriginal`(AI 최초 결과)·`hazards`(사람 수정본)·`drawings`·검토 상태·`failLog`·영상 이름·시각·`deletedAt`) |
| Firestore `inspect_finds` | 위험요인 찾기 참여 기록(이름·점수 없음) |
| Firestore `meta/inspect_usage` | 사진 분석 사용량(일별 사용자별·월별 호출·재사용·전송량, 보존기간 정리 기록) |
| `records` 새 종류 | `nearmiss`(아차사고)·`goodcase`(양호사례). 개선조치는 기존 `task`(필드 `inspectId`·`inspectHid`·`actionState`) |
| 설정 `inspect` | `aiEnabled`·`maxPhotos`·`maxBytes`·`retentionDays`·`userDaily`·`monthlyMax`·`autoReserve`·`prices`·`templates` |
| Storage `inspect/…` | 작업본·썸네일(원본 보관은 기본 꺼짐), 개선 완료사진 |

보안 규칙: Firestore·Storage 모두 기본 차단(`match /{document=**}` false, `/{allPaths=**}` false)이라 새 컬렉션·경로에 브라우저 직접 접근이 없다. 7단계는 규칙을 바꾸지 않았다(운영 규칙 배포 불필요).

## 3. 코드
| 파일 | 역할 |
|---|---|
| `shared/inspect.js` | 유형·우선순위·30항목·검토 상태·품질 판정·AI 지시문·결과 검증·업종 템플릿 |
| `shared/inspect4.js`·`inspect5.js`·`inspect6.js` | 근거·위험성평가·결과물 / 교육·사례 / 비용 추정·보존기간 계산 |
| `server/inspect.js` | 점검·사진·분석·수정·보고서·설정·자료실·품질 |
| `server/inspect4.js` | 근거·위험성평가 초안·개선조치·결과물 10종 |
| `server/inspect5.js` | 교육자료·공유 승인·위험요인 찾기·아차사고·양호사례 |
| `server/inspect6.js` | 실행 전 예상·비용 추정·보존기간 정리 |
| `server/inspectQuota.js` | 사진 분석 사용량(사용자별·월간·자동 분석 몫) |
| `client/src/pages/Inspect.jsx`(+4·5·6) | 화면, `inspectDraft.js` 임시저장 |

경로 등록 순서(`server/app.js`): inspect6 → inspect5 → inspect4 → inspect(고정 경로가 `/:id`보다 먼저). 사업장 계정 허용은 `server/access.js` `SITE_ALLOW`, 메뉴는 `shared/menuAccess.js`.

## 4. 기존 기능 재사용
업로드 보호(multer·netguard), AI 호출(`aiJson`·캐시·한도·대체 모델), 업무(task)·캘린더, 위험성평가 작업표(`raSheet`), PPT·PDF·Excel 도구(`ppt.js`·`xlsx.js`·PDF 글꼴), 홍보물 제작 화면, 백업(`extra.inspect`).
