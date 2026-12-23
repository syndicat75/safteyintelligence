# 5단계 인수인계

갱신 2026-12-23
- 브랜치 `feature/phase5-ai-platform`, 기준 커밋 `9b0c97c`(운영 main `03c7b69`).
- 완료: 5-A(화면 전수는 5-T에서), 5-B~5-S 전 항목(5-Q는 인텔리전스 쪽만, 가디언스 수신 미구현).
- 진행 중: 7차 5-T 통합 시험(전체 시험·60 시나리오·7해상도 화면·생성 파일 렌더링)과 문서 마감.
- 시험(마지막): 전체 166건(165 통과 + 5-D 시험 수정 후 단독 통과), `test/phase5.test.js` 9/9.
- 시험 명령: CLAUDE.md의 전체 시험(새 에뮬레이터 필수), `node --test test/phase45.test.js test/phase5.test.js`(에뮬레이터 불필요), 화면 점검 `node test/ui-sweep45.mjs <폴더> chromium`.
- 새 컬렉션: `users/{uid}/assistant_history`(질문 기록, 본인), `ai_answers`(답변 검증 기록, 질문 원문·계정 없음), `ai_feedback`(평가·신고, 작성자 uid는 서버에만). 둘 다 Firestore 기본 거부 규칙 적용.
- 미해결: 실제 AI 응답 품질 운영 검증 대기.
- 승인 필요: main 병합·운영 배포, 운영 자동화 활성화, 가디언스 실제 전송, 운영 환경변수.
