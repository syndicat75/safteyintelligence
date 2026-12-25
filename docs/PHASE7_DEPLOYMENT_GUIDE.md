# 7단계 배포 안내

갱신 2026-12-25 · **운영 배포·main 병합은 사용자 승인 후에만 한다.** 현재 작업 브랜치 `feature/phase7-ai-inspection`에만 올렸다.

## 1. 배포 전 확인(완료 항목은 진행 기록 7차)
- 새 에뮬레이터 전체 시험·화면 시험·렌더 점검 통과
- 초기화 검사(INIT OK), `npm run build`
- 올린 파일 점검: 실제 회사 사진·영상·개인정보·비밀값·인증 파일·불필요한 큰 파일 없음, `dist/`·로그 미포함
- 환경변수 추가 없음(기존 `GEMINI_API_KEY` 사용). 운영 환경변수 변경 불필요
- Firestore·Storage 보안 규칙 변경 없음(운영 규칙 배포 불필요)
- 데이터 구조: 새 컬렉션(`inspections`·`inspect_photos`·`inspect_finds`·`meta/inspect_usage`)과 새 자료 종류(`nearmiss`·`goodcase`) 추가만, 기존 자료 변경 없음

## 2. 배포 절차(승인 후)
1. 관리자 '백업 다운로드'(설정 → 데이터 관리)로 운영 자료 백업
2. `git fetch origin` 후 main과 작업 브랜치 차이 확인(main이 앞서 있으면 병합 충돌 확인)
3. main에 병합(강제 push 금지) → Vercel 자동 배포(2~3분)
4. 확인(로그인 없이): 화면 번들 이름이 로컬 `dist/assets`와 같은지, `/api/health` 200, `/api/ppt/selftest`·`/api/creative/selftest` 통과
5. 확인(운영 검증 계정, 사용자에게 재설정 요청 → 조회만 → 다시 잠금): AI 현장점검 메뉴·대시보드·'AI 분석 꺼짐' 안내 표시. 운영에서 사진 등록·AI 분석 시험은 하지 않는다(별도 승인)
6. `PROJECT_STATUS.md`·`CHANGELOG.md`에 배포 커밋·확인 결과 기록

## 3. 되돌리기
- Vercel Instant Rollback(직전 배포로) 또는 `git revert <병합 커밋>` 후 push
- 7단계는 새 컬렉션만 쓰므로 되돌려도 기존 자료에 영향이 없다. 되돌린 뒤 남은 현장점검 자료는 다시 배포하면 그대로 보인다.

## 4. 배포 후 사용자 설정
현장 사진 AI 분석 허용(내부 승인 후), 사용자별 한도·보존기간 확인, 무료 한도는 Google AI Studio 사용량 화면에서 확인.
