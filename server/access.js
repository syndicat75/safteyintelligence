// 2-D — 사업장 담당자(site) 자료 접근 범위. 화면에서 버튼을 숨기는 것과 별개로 서버에서 검증한다.
// - 사업장 담당자는 허용된 사업장(users/{uid}.siteIds)의 사업장 정보·배정 업무만 본다.
// - 공개 수집 정보(법령·변경사항·재해사례·정보)와 공정·설비·위험요인 목록은 열람 가능.
// - 그 밖의 내부 자료(사내 문서·협력업체·회사정보·영향 분석·보고서·수집함 등)는 볼 수 없다.
// - API는 허용 목록 방식: 목록에 없는 API는 사업장 담당자에게 403.
import { getRecord, cachedUsers, allRecords } from './store.js';

const PUBLIC_TYPES = new Set(['info', 'law', 'law_change', 'incident', 'process', 'equipment', 'hazard', 'chemical', 'event', 'criteria']);
const SITE_SCOPED = new Set(['task', 'ra', 'checklist', 'cert', 'mock', 'certdoc', 'obligation', 'nearmiss', 'goodcase']); // 7-O 아차사고·양호사례도 자기 사업장 것만 // 5-F 이행 항목은 자기 사업장 것만(읽기) // data.site 로 범위 판단

export const isSiteUser = (u) => u?.role === 'site';
export function scopeOf(u) {
  const me = cachedUsers().find((x) => x.uid === u?.uid);
  return new Set((me?.siteIds || []).map(Number));
}

export function canSee(u, rec, scope = scopeOf(u)) {
  if (!rec) return false;
  if (!isSiteUser(u)) return true;
  if (rec.type === 'site') return scope.has(rec.id);
  if (SITE_SCOPED.has(rec.type)) return !!rec.data?.site && scope.has(Number(rec.data.site));
  if (PUBLIC_TYPES.has(rec.type)) return rec.data?.draftState !== '자동 반영(검토 전 초안)'; // 승인된 정보만
  return false;
}

// 사업장 담당자가 조치결과를 등록할 수 있는 자료: 자기 사업장에 배정된 개별 업무
export function canActOnTask(u, rec) {
  if (!rec || rec.type !== 'task' || rec.deletedAt) return false;
  if (!isSiteUser(u)) return u?.role === 'admin' || u?.role === 'user';
  return !!rec.data.parentTask && scopeOf(u).has(Number(rec.data.site));
}

export function filterForUser(u, { records, links, files }) {
  if (!isSiteUser(u)) return { records, links, files };
  const scope = scopeOf(u);
  const vis = new Set();
  const outR = records.filter((r) => { const ok = canSee(u, r, scope); if (ok) vis.add(r.id); return ok; });
  return {
    records: outR,
    links: links ? links.filter(([a, b]) => vis.has(a) && vis.has(b)) : links,
    files: files ? files.filter((f) => f.record_id && vis.has(Number(f.record_id))) : files,
  };
}

// 변경이력의 연결 기록에는 상대 자료의 관리번호·제목이 남는다. 사업장 계정에는 볼 수 있는 자료의 것만 보여 준다.
export function redactHistory(u, rows) {
  if (!isSiteUser(u)) return rows;
  const byCode = new Map(allRecords({ includeDeleted: true }).map((r) => [r.code, r]));
  const scope = scopeOf(u);
  const hide = (v) => { if (!v) return v; const r = byCode.get(String(v).split(' ')[0]); return r && canSee(u, r, scope) ? v : '(권한 밖 자료)'; };
  return rows.map((h) => (Array.isArray(h.changes) && h.changes.some((c) => c.field === '_link') ? { ...h, changes: h.changes.map((c) => (c.field === '_link' ? { ...c, from: hide(c.from), to: hide(c.to) } : c)) } : h));
}

// 허용 목록(메서드 경로 정규식). :id 가 있는 경로는 각 라우트에서 canSee/canActOnTask로 다시 확인.
const SITE_ALLOW = [
  ['GET', /^\/api\/(health|config|auth\/state|bootstrap|records\/sync|notifications|saved-searches)$/],
  ['POST', /^\/api\/(notifications\/(read-all|refresh|\d+\/(read|unread)|[\w-]+\/(read|unread))|saved-searches)$/],
  ['DELETE', /^\/api\/saved-searches\/[\w-]+$/],
  ['GET', /^\/api\/records\/\d+\/history$/],
  ['GET', /^\/api\/files\/\d+\/url$/],
  ['POST', /^\/api\/files\/(prepare|commit)$/],
  ['GET', /^\/api\/tasks\/\d+\/progress$/],
  ['GET', /^\/api\/tasks\/\d+\/bundle$/], // 5.5-M 자료함(자료마다 canSee)
  ['POST', /^\/api\/tasks\/\d+\/bundle\/zip$/],
  ['GET', /^\/api\/tasks\/\d+\/followup$/], // 5.5-G 업무 후속정보·관련 문서 후보(볼 수 있는 자료만)
  ['GET', /^\/api\/ra\/\d+\/export$/], // 5.5-H 자기 사업장 위험성평가표 Excel/PPTX 내려받기(canSee 확인)
  // 7단계 AI 현장점검: 작성자·공유 범위(자기 사업장 공유)는 server/inspect.js canSeeInspection 이 확인. 설정 변경은 제외
  ['GET', /^\/api\/inspect(\/(meta|summary|[\w]+|[\w]+\/report|photos\/[\w]+\/image))?$/],
  // 7단계 4차: 근거·결과물은 볼 수 있는 점검만, 개선조치는 자기 사업장 업무만(canSee). 위험성평가 초안·개선조치 등록은 본사 담당자만(목록에 없음)
  ['GET', /^\/api\/inspect\/([\w]+\/(evidence|output\/[a-z]+)|actions\/export|outputs\/[a-z]+)$/],
  // 7단계 5차: 교육자료·위험요인 찾기·사례(아차사고·양호사례) 등록·공유 승인 요청(확정·승인은 본사·관리자만 — 라우트에서 확인)
  ['GET', /^\/api\/inspect\/([\w]+\/(edu\/[a-z]+|edu-links)|cases\/book|photos\/[\w]+\/find\/(reveal|sessions))$/],
  ['POST', /^\/api\/inspect\/(cases|photos\/[\w]+\/find\/sessions|find-sessions\/[\w]+\/promote|[\w]+\/share)$/],
  // 7.5단계 개선 전후 비교: 원래 점검을 볼 수 있을 때만(server/improve.js loadImp). 승인·반려·승인 취소·판단 입력은 서버에서 본사 담당자만
  ['GET', /^\/api\/improve(\/(meta|report|[\w]+|[\w]+\/before-candidates|[\w]+\/after\/[\w]+\/image))?$/],
  ['POST', /^\/api\/improve(\/[\w]+\/(after|after\/import-task|after\/[\w]+\/privacy-ok|compare|state|revision-requests))?$/], ['PATCH', /^\/api\/improve\/[\w]+$/], ['PUT', /^\/api\/improve\/[\w]+\/before$/], ['DELETE', /^\/api\/improve\/[\w]+\/after\/[\w]+$/],
  // 7.5단계 3차(server/improve3.js): 사업장 계정은 자기 사업장 자료만(모듈 안 canSeeSite·canSeeShared). 설비 등록·수정·연결·QR 재발급은 서버에서 본사 담당자만
  ['GET', /^\/api\/imp4\/(meta|perf|perf\/export|priority|chats|chats\/[0-9a-f]{16})$/], ['POST', /^\/api\/imp4\/(ask|ask\/ai)$/], ['DELETE', /^\/api\/imp4\/chats\/[0-9a-f]{16}$/], // 7.5 4차(자기 사업장 자료만 집계)
  ['GET', /^\/api\/imp6\/(meta|quality|qa\/[\w]+|estimate)$/], ['POST', /^\/api\/imp6\/qa\/[\w]+\/reports$/], // 7.5 6차(자기 사업장 자료만, 수정·처리·비용·보안 제외)
  ['GET', /^\/api\/imp5\/(meta|candidates|best|best\/[0-9a-z]{6,40}|best\/[0-9a-z]{6,40}\/image|outputs\/[a-z0-9]{2,16}|outputs\/[a-z0-9]{2,16}\/preview|edu|edu\/preview)$/], ['POST', /^\/api\/imp5\/(candidates\/ai|best|best\/[0-9a-z]{6,40}\/(state|share|apply))$/], ['PUT', /^\/api\/imp5\/best\/[0-9a-z]{6,40}$/], // 7.5 5차(승인·적용 승인은 본사 담당자 — 서버에서 다시 확인)
  ['GET', /^\/api\/ims\/(meta|recur|recur\/[\w]+|equip|equip\/[\w]+|equip\/[\w]+\/(qr|card|bundle)|qr\/[0-9a-f]{32}|maps|maps\/[\w]+|maps\/[\w]+\/(image|hazards)|cl|cl\/[\w]+|cl\/[\w]+\/export|cl\/[\w]+\/photos\/[\w]+)$/],
  ['POST', /^\/api\/ims\/(recur|recur\/[\w]+\/task|maps|maps\/[\w]+\/(image|pins)|cl\/generate|cl\/[\w]+\/(revise|copy|ai-suggest|submit)|cl\/[\w]+\/items\/[\w]+\/photo)$/],
  ['PATCH', /^\/api\/ims\/(recur|maps)\/[\w]+$/], ['PATCH', /^\/api\/ims\/maps\/[\w]+\/pins\/[\w]+$/], ['PUT', /^\/api\/ims\/cl\/[\w]+$/],
  ['DELETE', /^\/api\/ims\/(recur|maps|cl)\/[\w]+$/], ['DELETE', /^\/api\/ims\/maps\/[\w]+\/pins\/[\w]+$/], ['DELETE', /^\/api\/ims\/cl\/[\w]+\/items\/[\w]+\/photo\/[\w]+$/],
  ['POST', /^\/api\/inspect\/actions\/\d+\/(state|photo)$/], ['PUT', /^\/api\/inspect\/photos\/[\w]+\/refs$/],
  ['POST', /^\/api\/inspect(\/[\w]+\/photos|\/photos\/[\w]+\/(analyze|privacy-ok))?$/],
  ['PATCH', /^\/api\/inspect\/(photos\/)?[\w]+$/], ['PUT', /^\/api\/inspect\/photos\/[\w]+\/hazards$/], ['PUT', /^\/api\/inspect\/[\w]+\/photo-order$/], ['POST', /^\/api\/inspect\/[\w]+\/photo-note$/], // 10단계 2차: 작성자만(server/inspect.js loadIns edit)
  ['DELETE', /^\/api\/inspect\/(photos\/)?[\w]+$/], // 11단계 2차: 10단계 2차에서 주석 뒤로 밀려 빠졌던 자기 점검·사진 삭제 허용을 되살림(작성자만, loadIns edit)
  // 11단계 2차: 사진·점검표 항목 음성 메모 — 녹음·삭제는 작성자(점검표는 편집 가능한 사람), 듣기는 볼 수 있는 사람(server/inspect.js·improve3.js가 확인)
  ['POST', /^\/api\/inspect\/photos\/[\w]+\/voice$/], ['GET', /^\/api\/inspect\/photos\/[\w]+\/voice\/[\w]+$/], ['DELETE', /^\/api\/inspect\/photos\/[\w]+\/voice\/[\w]+$/],
  ['POST', /^\/api\/ims\/cl\/[\w]+\/items\/[0-9a-f]{10}\/voice$/], ['GET', /^\/api\/ims\/cl\/[\w]+\/voices\/[\w]+$/], ['DELETE', /^\/api\/ims\/cl\/[\w]+\/items\/[0-9a-f]{10}\/voice\/[\w]+$/],
  ['POST', /^\/api\/tasks\/\d+\/flow$/],
  ['GET', /^\/api\/cc8\/(overview|sites|site\/\d+|trends|inspect|brief|goals|goal-meta|dash)$/], ['PUT', /^\/api\/cc8\/brief\/\d+$/], ['GET', /^\/api\/cc8\/(plan|plan\/compare)$/], ['GET', /^\/api\/cc8\/(alerts|alert-rules|law|law\/\d+|incidents|ra|edu|edu\/candidates)$/], ['PUT', /^\/api\/cc8\/alerts\/[^/]+$/], ['POST', /^\/api\/cc8\/alerts\/manual$/], ['GET', /^\/api\/cc8\/(insights|ask\/catalog|ask\/xlsx|my|my\/prefs|monitor)$/], ['PUT', /^\/api\/cc8\/(insights\/[^/]+|my\/prefs)$/], ['POST', /^\/api\/cc8\/ask$/], ['DELETE', /^\/api\/cc8\/my\/prefs$/], // 8단계 5차: 자기 사업장 범위로 계산(server/insight8.js) // 8단계 종합상황실: 자기 사업장 자료만(server/command8.js resolveSites·canSee)
  ['GET', /^\/api\/sites\/\d+\/tasks$/],
  // AI 업무비서: 검색·답변은 canSee 범위 자료만, 즐겨찾기는 본인 것만
  ['GET', /^\/api\/assistant\/(config|favorites|history)$/], // 5-C 질문 기록은 본인 것만
  ['DELETE', /^\/api\/assistant\/history$/],
  ['POST', /^\/api\/assistant\/(search|ai|favorites|feedback)$/], // 5-R 답변 평가는 본인 기록만
  ['DELETE', /^\/api\/assistant\/favorites\/[\w-]+$/],
  // 4단계 개인 기능(본인 자료만)·공개 자료(공개용 필드만)
  ['GET', /^\/api\/(me(\/[\w-]+)*|pub\/[\w/-]+)$/],
  ['POST', /^\/api\/me\/(items(\/bulk)?|searches|notifications\/read-all|assistant\/search|library\/\d+\/files\/\d+)$/],
  ['PUT', /^\/api\/me\/prefs$/],
  ['POST', /^\/api\/me\/memory(\/reset|\/settings)?$/], // 5.5-F 본인 업무 기억(계정별 분리)
  ['PATCH', /^\/api\/me\/memory\/[\w-]+$/],
  ['DELETE', /^\/api\/me\/memory\/[\w-]+$/],
  ['PATCH', /^\/api\/me\/items\/[\w-]+$/],
  ['DELETE', /^\/api\/me\/items\/[\w-]+$/],
];
export function siteGuard(req, res, next) {
  if (!isSiteUser(req.user)) return next();
  const p = req.path.startsWith('/api') ? req.path : `/api${req.path}`;
  if (SITE_ALLOW.some(([m, re]) => m === req.method && re.test(p))) return next();
  return res.status(403).json({ error: '사업장 담당자 권한으로는 사용할 수 없는 기능입니다.' });
}

// 단일 자료 접근 확인(조회 라우트에서 사용)
export function ensureVisible(req, res, id) {
  const r = getRecord(id);
  if (!r || !canSee(req.user, r)) { res.status(404).json({ error: '자료를 찾을 수 없습니다.' }); return null; }
  return r;
}
