// 5.5-B 권한별 메뉴 노출 규칙. 사내 화면 메뉴(사이드 메뉴·메뉴 검색·즐겨찾기·최근 메뉴)와 시험(test/ui-roles55.mjs)이 함께 쓴다.
// 메뉴를 숨겨도 권한 검사는 서버가 그대로 한다(server/access.js의 canSee·SITE_ALLOW, requireEditor, requireAdmin).
// 숨기는 이유는 열어도 거부되거나 자료가 나올 수 없는 화면을 보여 주지 않기 위해서다.
// 관리자 전용 화면은 MENU의 adminOnly로 따로 숨긴다.

// 사업장 담당자(site): 서버가 보여 주는 자료(공개 정보, 자기 사업장 업무·위험성평가·체크리스트·인정심사·법규 이행)와
// AI 업무비서·알림·캘린더·내 설정 화면만. 허용 목록 방식이라 새 메뉴는 여기에 넣기 전까지 숨는다.
const q = '(\\?|$)'; // 같은 화면의 조회 조건(?…)은 허용
const SITE_OK = [
  '/', '/command', '/command/monitor', '/today', '/briefing', '/notifications', '/search',
  '/info', '/incidents', '/incidents/trends', '/industry/[^/?]+',
  '/assistant', '/assistant/favorites',
  '/tasks', '/tasks/followup', '/calendar', '/checklists', '/events',
  '/sites', '/processes', '/equipment', '/hazards', '/chemicals', '/base/cert',
  '/changes', '/changes/compare', '/obligations', '/laws', '/ra',
  '/inspect', '/inspect/new', '/inspect/library', '/inspect/actions', '/inspect/cases', '/inspect/improve',
  '/inspect/recur', '/inspect/recur/[^/?]+', '/inspect/maps', '/inspect/maps/[^/?]+', '/inspect/equip', '/inspect/equip/[^/?]+', '/inspect/checklists', '/inspect/checklists/[^/?]+', '/inspect/perf', '/inspect/best', '/inspect/ai-quality', '/inspect/best/[^/?]+', '/inspect/outputs', '/inspect/edu', '/inspect/priority', '/inspect/assistant', '/inspect/run/[^/?]+', '/q/[^/?]+', // 7.5 3차(자기 사업장 자료만 — server/improve3.js) / 7단계 AI 현장점검(자기 점검·자기 사업장 공유 점검만 — 서버 canSeeInspection)
  '/certs', '/certs/hub', '/certs/improve', '/certs/schedule', '/certs/history', '/criteria', '/criteria/changes', '/mocks', '/certdocs',
].map((p) => new RegExp(`^${p.replace(/\//g, '\\/')}${p === '/' ? '$' : q}`));
SITE_OK.push(/^\/settings$/); // 환경설정(내 계정 등) — 휴지통·관리 탭은 화면에서 따로 숨김

// 조회 전용(viewer): 만들기·관리 화면(저장 단계에서 '조회 전용 사용자는 변경할 수 없습니다'로 거부)과
// 편집 권한이 있어야 열리는 화면(교육 주제 추천·보고 항목 설정·가디언스 연동 — 화면이 '편집 권한 필요' 안내만 표시)
const VIEWER_HIDE = [
  ...['/ppt/new', '/ppt/topics', '/ppt/srt', '/creative/new', '/execreport/new', '/execreport/items', '/docs/run', '/pubadmin', '/inspect/new']
    .map((p) => new RegExp(`^${p.replace(/\//g, '\\/')}${q}`)),
  /^\/guardians(\/|\?|$)/,
];

export function menuVisible(path, role) {
  const p = String(path || '');
  if (role === 'site') return SITE_OK.some((re) => re.test(p));
  if (role === 'viewer') return !VIEWER_HIDE.some((re) => re.test(p));
  return true;
}

// 환경설정 화면 탭: 사업장 담당자는 휴지통(삭제 자료)을 볼 수 없다(서버 403)
export function settingsTabVisible(key, role) {
  return !(role === 'site' && key === 'trash');
}
