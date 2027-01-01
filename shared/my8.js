// 8단계 5차 8-P 개인별 맞춤형 종합상황실 · 8-Q 대형 모니터 공통 규칙.
// - 역할별 기본 화면(프리셋)과 위젯 목록, 개인 설정 검증. 설정은 본인 계정에만 저장된다(다른 사용자에게 영향 없음).
// - 일반회원(회원 셸)은 4.2단계 회원 홈(최신 정보·관심 업종·법령·사고사례·교육자료·스크랩·일정·개인 AI 비서)을 그대로 쓴다.

export const MY8_WIDGETS = {
  system: { label: '시스템 상태', path: '/system', admin: true },
  sites: { label: '전체 사업장', path: '/command?tab=sites' },
  members: { label: '회원관리', path: '/members-admin', admin: true },
  risks: { label: '주요 위험(조기경보)', path: '/command?tab=alerts' },
  usage: { label: '운영비·AI 사용량', path: '/ai-center', admin: true },
  collect: { label: '수집 오류', path: '/system', admin: true },
  settings: { label: '설정 상태', path: '/settings', admin: true },
  siteCompare: { label: '사업장 비교', path: '/command?tab=sites' },
  improve: { label: '미완료 개선', path: '/inspect/actions' },
  law: { label: '법령 관제', path: '/command?tab=trends&view=law' },
  orders: { label: '업무지시·제출', path: '/command?tab=today&w=orders' },
  ra: { label: '위험성평가', path: '/command?tab=raedu' },
  eduPlan: { label: '교육·점검계획', path: '/command?tab=raedu&view=edu' },
  report: { label: '경영진 보고', path: '/command?tab=report' },
  mySite: { label: '소속 사업장', path: '/command?tab=sites' },
  todayTasks: { label: '오늘 업무', path: '/tasks?open=1' },
  newRequests: { label: '신규 요청', path: '/command?tab=today&w=orders' },
  improveDue: { label: '개선기한', path: '/inspect/actions' },
  inspect: { label: '현장점검', path: '/inspect' },
  equip: { label: '설비 이력', path: '/inspect/equip' },
  eduSchedule: { label: '교육일정', path: '/command?tab=raedu&view=edu' },
  kpi: { label: 'KPI', path: '/command?tab=perf' },
  unresolved: { label: '미해결 중요사항', path: '/command?tab=alerts' },
  monthly: { label: '월간 변화', path: '/command?tab=perf' },
  decisions: { label: '의사결정 필요사항', path: '/command?tab=today' },
  insights: { label: '인사이트(놓친 업무)', path: '/command?tab=today&w=insight' },
};
export const MY8_PRESETS = {
  admin: { label: '최고관리자', widgets: ['system', 'sites', 'members', 'risks', 'usage', 'collect', 'settings'] },
  hq: { label: '본사 담당자', widgets: ['siteCompare', 'improve', 'law', 'orders', 'ra', 'eduPlan', 'report', 'insights'] },
  site: { label: '사업장 담당자', widgets: ['mySite', 'todayTasks', 'newRequests', 'improveDue', 'inspect', 'equip', 'eduSchedule'] },
  exec: { label: '경영진', widgets: ['kpi', 'risks', 'unresolved', 'monthly', 'decisions', 'report'] },
};
// 역할별로 고를 수 있는 프리셋(첫 번째가 기본). 경영진 전용 권한은 따로 없어 조회 전용(viewer) 기본을 경영진 화면으로 둔다.
export const MY8_ALLOWED = { admin: ['admin', 'hq', 'exec'], user: ['hq', 'exec'], site: ['site'], viewer: ['exec'] };
export const presetsFor = (role) => MY8_ALLOWED[role] || [];
// 8.5 P1 구성 간 위젯 섞기: 같은 역할이 고를 수 있는 다른 구성의 위젯을 추가할 수 있다(관리자 전용 위젯은 관리자만). 최대 8개.
export const MY8_EXTRA_MAX = 8;
export function mixableFor(role, preset) {
  const own = new Set(MY8_PRESETS[preset]?.widgets || []);
  const out = [];
  for (const p of presetsFor(role)) for (const k of MY8_PRESETS[p].widgets) if (!own.has(k) && !out.includes(k) && (!MY8_WIDGETS[k].admin || role === 'admin')) out.push(k);
  return out;
}
export const MY8_PERIODS = [['today', '오늘'], ['7d', '최근 7일'], ['30d', '최근 30일'], ['month', '이번 달']];
export const MY8_FONTS = [['sm', '작게'], ['md', '보통'], ['lg', '크게'], ['xl', '아주 크게']];
export const MY8_THEMES = [['light', '라이트'], ['dark', '다크'], ['system', '시스템 설정']];
export const MY8_SIZES = ['s', 'm', 'l'];
export const MY8_INTERESTS = ['레미콘', '석산', '아스콘', '추락', '끼임', '부딪힘', '화재·폭발', '전기', '밀폐공간', '중대재해처벌법', '위험성평가', '교육', '보건(작업환경)', '협력업체'];
// 종합현황 카드 중 'KPI' 위젯에 보일 지표(shared/dashboard.js 카드 키)
export const MY8_STATS = ['urgent', 'todayDue', 'overdue', 'waiting', 'newImportant', 'openTasks', 'siteRate'];

const keyOk = (v) => /^[A-Za-z]{1,20}$/.test(String(v || ''));
const pathOk = (p) => /^\/[\w\-/?=&%.]{0,119}$/.test(String(p || ''));
export const MY8_DEFAULT = { preset: '', widgets: {}, favorites: [], period: '7d', sites: [], interests: [], stats: [], font: '', theme: '' };
// 입력 검증: 알 수 없는 값은 버린다. siteIds는 볼 수 있는 사업장만
export function validateMyPrefs(b = {}, { role, siteIds = null, statKeys = MY8_STATS } = {}) {
  const out = { ...MY8_DEFAULT };
  const allowed = presetsFor(role);
  if (b.preset !== undefined && b.preset !== '') { if (!allowed.includes(b.preset)) return { error: '고를 수 없는 화면 구성입니다.' }; out.preset = b.preset; }
  const w = b.widgets && typeof b.widgets === 'object' ? b.widgets : {};
  const widgets = {};
  for (const [p, cfg] of Object.entries(w).slice(0, 8)) {
    if (!MY8_PRESETS[p] || !allowed.includes(p) || !cfg || typeof cfg !== 'object') continue;
    const mix = new Set(mixableFor(role, p));
    const extra = [...new Set((Array.isArray(cfg.extra) ? cfg.extra : []).filter((k) => keyOk(k) && mix.has(k)))];
    if (extra.length > MY8_EXTRA_MAX) return { error: `다른 구성에서 가져오는 위젯은 ${MY8_EXTRA_MAX}개까지입니다.` };
    const valid = new Set([...MY8_PRESETS[p].widgets, ...extra]);
    const list = (arr) => [...new Set((Array.isArray(arr) ? arr : []).filter((k) => keyOk(k) && valid.has(k)))];
    const size = {}; for (const [k, v] of Object.entries(cfg.size || {})) if (valid.has(k) && MY8_SIZES.includes(v)) size[k] = v;
    widgets[p] = { order: list(cfg.order), hidden: list(cfg.hidden), size, extra };
  }
  out.widgets = widgets;
  out.favorites = [...new Set((Array.isArray(b.favorites) ? b.favorites : []).filter(pathOk))].slice(0, 12);
  out.period = MY8_PERIODS.some(([k]) => k === b.period) ? b.period : '7d';
  const sites = [...new Set((Array.isArray(b.sites) ? b.sites : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (siteIds && sites.some((s) => !siteIds.has(s))) return { error: '볼 수 없는 사업장은 기본 사업장으로 고를 수 없습니다.' };
  out.sites = sites.slice(0, 30);
  out.interests = [...new Set((Array.isArray(b.interests) ? b.interests : []).filter((x) => MY8_INTERESTS.includes(x)))];
  out.stats = [...new Set((Array.isArray(b.stats) ? b.stats : []).filter((x) => statKeys.includes(x)))];
  out.font = MY8_FONTS.some(([k]) => k === b.font) ? b.font : '';
  out.theme = MY8_THEMES.some(([k]) => k === b.theme) ? b.theme : '';
  return { prefs: out };
}
// 프리셋 위젯 배치: 저장된 순서 → 남은 기본 순서, 숨김 제외
export function arrangeWidgets(preset, cfg = {}, role = '') {
  const own = MY8_PRESETS[preset]?.widgets || [];
  const mix = role ? new Set(mixableFor(role, preset)) : new Set();
  const extra = (cfg.extra || []).filter((k) => mix.has(k)); // 역할이 바뀌어 못 쓰게 된 위젯은 빼고 보인다
  const base = [...own, ...extra];
  const order = [...(cfg.order || []).filter((k) => base.includes(k)), ...base.filter((k) => !(cfg.order || []).includes(k))];
  const hidden = new Set(cfg.hidden || []);
  return order.map((k) => ({ key: k, label: MY8_WIDGETS[k].label, path: MY8_WIDGETS[k].path, size: cfg.size?.[k] || 'm', hidden: hidden.has(k), extra: !own.includes(k) }));
}

// ───────── 8-Q 대형 모니터 ─────────
export const MON_MODES = [['exec', '경영진 종합현황'], ['improve', '사업장 개선조치 현황'], ['external', '외부 안전보건 정보'], ['incident', '주요 사고사례·예방정보'], ['campaign', '안전보건 캠페인'], ['best', '우수사례 홍보']];
export const MON_FORMATS = [['auto', '자동(화면 크기)'], ['fhd', 'Full HD 1920×1080'], ['qhd', 'QHD 2560×1440'], ['uhd', '4K 3840×2160']];
export const MON_REFRESH_MIN = 60; // 초 — 이보다 자주 다시 읽지 않는다(서버도 60초 캐시)
export const MON_PUBLIC_NOTICE = '공개 표시 모드: 개인 성명·연락처·이메일·개인 업무메모·사업장 내부 세부내용·현장 원본사진·정식 등록 전 사고자료·당사 내부 사고·관리자 운영정보는 서버가 보내지 않습니다.';
// 공개 모드에서 서버가 빼는 키(어느 깊이에서든)
export const MON_BLOCK_KEYS = new Set(['owner', 'ownerName', 'assignee', 'assigneeName', 'by', 'createdBy', 'updatedBy', 'resolvedBy', 'memo', 'note', 'detail', 'photo', 'photos', 'thumb', 'image', 'email', 'phone', 'name_person', 'equipment', 'place', 'link']);
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?:\+?82[-\s]?)?0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}/g;
export const maskText = (s) => String(s).replace(EMAIL_RE, '(이메일 가림)').replace(PHONE_RE, '(전화번호 가림)');
// 공개 모드 정리: 막힌 키 제거 + 모든 문자열의 이메일·전화번호 가림
export function publicSafe(v) {
  if (Array.isArray(v)) return v.map(publicSafe);
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (!MON_BLOCK_KEYS.has(k)) o[k] = publicSafe(x); return o; }
  return typeof v === 'string' ? maskText(v) : v;
}
