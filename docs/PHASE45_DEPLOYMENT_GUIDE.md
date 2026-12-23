# 4.5단계 배포·롤백 안내(승인 후에만 실행)

## 1. 현재 상태
- 작업 브랜치 `feature/phase4.5-intelligence`(기준 `a5b748a`). 운영 배포 없음. GitHub push는 저장소 권한(읽기 전용)으로 거부되어, 작업 내용은 git 번들(`handoff/`, 저장소 제외 폴더)로 전달.
- 운영 환경변수 변경 없음, 보안 규칙 변경 없음(새 컬렉션 `policies`·`meta/member_signup`은 서버 전용 → 기존 규칙의 기본 차단).

## 2. 배포 전 확인(로컬)
```bash
npm ci
```
```bash
npm run build
```
```bash
node --no-experimental-detect-module -e "import('./server/app.js').then(()=>{console.log('INIT OK');process.exit(0)}).catch(e=>{console.error(e);process.exit(1)})"
```
새 에뮬레이터에서 전체 시험(CLAUDE.md 명령) 153/153 확인.

## 3. 배포(사용자 승인 후)
1. 관리자 '백업 다운로드'로 운영 데이터 백업.
2. 작업 브랜치를 main에 병합(fast-forward 또는 병합 커밋, 강제 push 금지) → Vercel 자동 배포(2~3분).
3. 확인: 화면 번들 이름이 로컬 `dist/assets`와 같은지, `/api/health` 200, `/api/ppt/selftest`·`/api/creative/selftest` 통과.
4. 관리자 로그인(검증 계정은 사용자 재설정 후 조회만, 확인 후 다시 잠금): AI 분석 관리센터 숫자가 대시보드·시스템 진단과 같은지, /today, 캘린더, 회원 관리센터 페이지 나누기.

## 4. 롤백
- Vercel Instant Rollback(직전 배포) 또는 `git revert <병합 커밋>` 후 push.
- 데이터: 4.5에서 기존 데이터 형식을 바꾸지 않았다(새 필드·새 컬렉션 추가만). 롤백해도 새 필드(일정 반복·완료, 추천 진행 중·완료·나중에 알림 상태, 사내 화면설정)는 남지만 이전 버전이 무시한다.
