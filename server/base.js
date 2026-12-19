// 2단계 — 당사 안전보건 기준정보(사업장·공정·설비·위험요인 등) 서버 로직
// - 기본 목록(업종별 공정·설비·공통 위험요인)은 "선택 가능한 목록"으로만 등록한다(사업장·담당자는 자동 생성하지 않음).
// - 법정 안전보건관리 대상은 규칙 기반 "검토 보조"만 제공하고, 해당 여부는 담당자가 결정한다.
import { ENTITIES, OPT, BASE_MASTERS, MASTER_ALIASES, sanitize, validate, titleOf, kstToday } from '../shared/schema.js';
import { allRecords, getRecord, createRecord, updateRecord, commit, cachedUsers, addHistory } from './store.js';

export const MASTER_TYPES = ['process', 'equipment', 'hazard', 'chemical', 'contractor', 'dept', 'regdoc'];
const NAME_UNIQUE = new Set(['process', 'equipment', 'hazard', 'chemical', 'site']);

const HAZARD_CATEGORY = {
  '건강장해 요인': ['질식', '화상', '중독', '소음', '분진', '진동', '근골격계 부담', '온열질환', '한랭질환'],
  '작업·관리 요인': ['비정형작업', '도급작업', '정비작업', '밀폐공간 작업', '위험에너지 차단 미흡'],
};
const hazardCategory = (n) => Object.entries(HAZARD_CATEGORY).find(([, l]) => l.includes(n))?.[0] || '사고성 위험';

// 기본 목록 등록(멱등). 이미 같은 이름이 있으면(삭제한 기본 항목 포함) 다시 만들지 않는다.
export async function seedMasters({ userId = null } = {}) {
  const plan = { process: new Map(), equipment: new Map(), hazard: new Map() };
  for (const t of ['process', 'equipment']) {
    for (const [ind, names] of Object.entries(BASE_MASTERS[t])) for (const n of names) {
      if (!plan[t].has(n)) plan[t].set(n, []);
      plan[t].get(n).push(ind);
    }
  }
  for (const n of BASE_MASTERS.hazard) plan.hazard.set(n, []);
  const created = { process: 0, equipment: 0, hazard: 0 };
  for (const [type, items] of Object.entries(plan)) {
    const exists = new Set(allRecords({ type, includeDeleted: true }).map((r) => String(r.data.name || '').trim()));
    for (const [name, industries] of items) {
      if (exists.has(name)) continue;
      const keywords = (MASTER_ALIASES[name] || []).filter((x) => x !== name);
      const data = { name, active: true, builtin: true, keywords };
      if (type === 'hazard') data.category = hazardCategory(name);
      else data.industries = industries;
      await createRecord(type, data, { userId });
      created[type]++;
    }
  }
  await commit();
  return created;
}

// ───────── 법정 안전보건관리 대상(검토 보조) ─────────
// basis: 근거 법령·조문(원문 확인 필요), criteria: 일반 기준 요약, scale: 규모 기준(제조업·광업 기준의 참고값)
const LAW = (n) => `https://www.law.go.kr/법령/${encodeURIComponent(n)}`;
export const LEGAL_ITEMS = [
  { item: '안전보건관리책임자', basis: '산업안전보건법 제15조, 시행령 제14조·별표 2', criteria: '사업장을 실질적으로 총괄하는 사람을 지정. 업종·상시근로자 수 기준(별표 2) 적용.', minWorkers: 50, law: '산업안전보건법' },
  { item: '안전관리자', basis: '산업안전보건법 제17조, 시행령 제16조·별표 3', criteria: '업종·상시근로자 수에 따라 선임 인원·자격·전담 여부가 달라짐(별표 3).', minWorkers: 50, law: '산업안전보건법' },
  { item: '보건관리자', basis: '산업안전보건법 제18조, 시행령 제20조·별표 5', criteria: '업종·상시근로자 수에 따라 선임(별표 5).', minWorkers: 50, law: '산업안전보건법' },
  { item: '안전보건관리담당자', basis: '산업안전보건법 제19조, 시행령 제24조', criteria: '안전관리자·보건관리자 선임 대상이 아닌 일정 업종의 상시근로자 20명 이상 50명 미만 사업장.', rangeWorkers: [20, 49], law: '산업안전보건법' },
  { item: '산업안전보건위원회', basis: '산업안전보건법 제24조, 시행령 제34조·별표 9', criteria: '업종별 상시근로자 수 기준(별표 9) 이상 사업장에 설치·운영.', minWorkers: 50, law: '산업안전보건법' },
  { item: '안전보건관리규정', basis: '산업안전보건법 제25조, 시행규칙 제25조·별표 2', criteria: '업종별 상시근로자 수 기준 이상 사업장에 작성·변경.', minWorkers: 100, law: '산업안전보건법' },
  { item: '위험성평가', basis: '산업안전보건법 제36조, 사업장 위험성평가에 관한 지침', criteria: '사업주는 업종·규모와 관계없이 위험성평가를 실시.', all: true, law: '산업안전보건법' },
  { item: '정기 안전보건교육', basis: '산업안전보건법 제29조, 시행규칙 별표 4', criteria: '근로자 정기교육·채용 시·작업내용 변경 시 교육, 관리감독자 교육(일부 업종·대상 예외 있음).', all: true, law: '산업안전보건법' },
  { item: '특별안전보건교육', basis: '산업안전보건법 제29조 제3항, 시행규칙 별표 5', criteria: '별표 5의 유해·위험작업에 종사하는 근로자.', needs: 'work', law: '산업안전보건법' },
  { item: '안전검사', basis: '산업안전보건법 제93조, 시행령 제78조', criteria: '안전검사 대상 유해·위험기계(예: 컨베이어, 크레인, 압력용기, 국소배기장치 등) 보유 시. 대상 범위·제외 기준은 원문 확인.', equip: ['컨베이어', '벨트컨베이어', '스크루컨베이어', '공기압축기', '집진설비', '승강설비'], law: '산업안전보건법' },
  { item: '작업환경측정', basis: '산업안전보건법 제125조, 시행규칙 별표 21', criteria: '측정 대상 유해인자(소음·분진 등)에 노출되는 근로자가 있는 작업장.', hazards: ['소음', '분진', '중독'], law: '산업안전보건법' },
  { item: '특수건강진단', basis: '산업안전보건법 제130조, 시행규칙 별표 22', criteria: '특수건강진단 대상 유해인자에 노출되는 업무 종사자.', hazards: ['소음', '분진', '중독', '진동'], law: '산업안전보건법' },
  { item: '근골격계 유해요인조사', basis: '산업안전보건기준에 관한 규칙 제657조', criteria: '근골격계부담작업에 근로자를 종사하도록 하는 경우 정기(3년)·수시 조사.', hazards: ['근골격계 부담'], law: '산업안전보건기준에 관한 규칙' },
  { item: '밀폐공간 작업 프로그램', basis: '산업안전보건기준에 관한 규칙 제619조', criteria: '밀폐공간(사일로·탱크 내부 등)에서 근로자가 작업하는 경우.', hazards: ['밀폐공간 작업', '질식'], equip: ['시멘트 사일로', '아스팔트 저장탱크'], law: '산업안전보건기준에 관한 규칙' },
  { item: '공정안전관리(PSM)', basis: '산업안전보건법 제44조, 시행령 제43조', criteria: '특정 업종 또는 규정량 이상의 유해·위험물질을 취급하는 설비 보유 시. 취급 물질·수량 확인 필요.', needs: 'chemical', law: '산업안전보건법' },
  { item: '유해·위험방지계획서', basis: '산업안전보건법 제42조, 시행령 제42조', criteria: '일정 업종·전기 계약용량 이상 사업장의 설치·이전·주요 구조부분 변경, 또는 특정 기계·설비 설치·이전·변경 시.', needs: 'change', law: '산업안전보건법' },
  { item: '도급사업 안전보건관리', basis: '산업안전보건법 제63조·제64조', criteria: '사업장 내 도급작업(협력업체) 수행 시 도급인의 안전·보건조치, 협의체 운영 등.', contractor: true, law: '산업안전보건법' },
  { item: '물질안전보건자료(MSDS)', basis: '산업안전보건법 제110조~제114조', criteria: '물질안전보건자료 대상물질을 취급하는 경우 게시·비치·교육.', needs: 'chemical', law: '산업안전보건법' },
  { item: '기타 법정관리 사항', basis: '해당 법령 원문', criteria: '사업장 특성에 따라 담당자가 추가 확인.', law: '산업안전보건법' },
].map((x) => ({ ...x, url: LAW(x.law) }));

const MFG = new Set(['레미콘', '석산', '아스콘']);
// 사업장 1곳의 항목별 검토 보조 결과(확정 아님). status는 담당자 결정값, hint는 시스템 참고 의견.
export function legalReview(site, { contractors = [], chemicals = [] } = {}) {
  const d = site.data;
  const saved = d.legal || {};
  const w = typeof d.workers === 'number' ? d.workers : null;
  const eq = d.equipment || [];
  const hz = d.hazards || [];
  return LEGAL_ITEMS.map((it) => {
    const missing = [];
    let hint = '';
    if (!d.industry) missing.push('업종');
    if (it.minWorkers || it.rangeWorkers) {
      if (w === null) { missing.push('상시근로자 수'); hint = '상시근로자 수가 등록되지 않아 규모 기준을 비교할 수 없습니다.'; }
      else if (!MFG.has(d.industry)) hint = `업종(${d.industry || '미등록'})의 규모 기준을 원문에서 확인해야 합니다.`;
      else if (it.minWorkers) hint = w >= it.minWorkers ? `상시근로자 ${w}명 — 제조업·광업 참고 기준(${it.minWorkers}명 이상)에 해당할 가능성이 있습니다. 업종 세부 기준·예외 확인 후 결정하세요.` : `상시근로자 ${w}명 — 참고 기준(${it.minWorkers}명 이상) 미만으로 보입니다. 업종 세부 기준·예외 확인 후 결정하세요.`;
      else hint = w >= it.rangeWorkers[0] && w <= it.rangeWorkers[1] ? `상시근로자 ${w}명 — 참고 기준(${it.rangeWorkers[0]}~${it.rangeWorkers[1]}명) 범위입니다. 업종 해당 여부 확인 후 결정하세요.` : `상시근로자 ${w}명 — 참고 기준(${it.rangeWorkers[0]}~${it.rangeWorkers[1]}명) 범위 밖으로 보입니다.`;
    } else if (it.all) hint = '업종·규모와 관계없이 적용되는 의무입니다. 일부 예외 여부만 확인하세요.';
    else if (it.equip || it.hazards) {
      const he = (it.equip || []).filter((n) => eq.some((x) => x.includes(n) || n.includes(x)));
      const hh = (it.hazards || []).filter((n) => hz.includes(n));
      if (he.length || hh.length) hint = `등록된 ${[...he, ...hh].join(', ')} 기준으로 해당 가능성이 있습니다. 대상 범위를 원문에서 확인하세요.`;
      else { hint = '관련 설비·유해요인이 등록되지 않아 판단할 수 없습니다(미등록은 비해당으로 보지 않습니다).'; missing.push(it.equip ? '보유설비' : '유해·위험요인'); }
    } else if (it.contractor) {
      const cs = contractors.filter((c) => (c.data.sites || []).includes(site.id) && c.data.active !== false);
      hint = cs.length ? `등록된 협력업체 ${cs.length}곳이 이 사업장에서 작업합니다.` : '이 사업장의 협력업체가 등록되지 않았습니다.';
      if (!cs.length) missing.push('도급·협력업체');
    } else if (it.needs === 'chemical') {
      hint = (d.chemicals || []).length ? `등록된 취급 화학물질 ${(d.chemicals || []).length}종 — 대상 물질·수량을 확인하세요.` : '취급 화학물질이 등록되지 않았습니다.';
      if (!(d.chemicals || []).length) missing.push('취급 화학물질');
    } else if (it.needs === 'work') hint = '별표 5의 작업(밀폐공간·발파·크레인 등) 수행 여부를 확인하세요.';
    else if (it.needs === 'change') hint = '설비 신설·이전·변경 계획이 있을 때 검토합니다.';
    const s = saved[it.item] || {};
    return { ...it, status: OPT.legalStatus.includes(s.status) ? s.status : '미등록', note: s.note || '', decidedBy: s.by || null, decidedAt: s.at || '', hint, missing: [...new Set(missing)] };
  });
}

export function setLegalStatus(siteId, item, { status, note = '' }, userId) {
  const site = getRecord(siteId);
  if (!site || site.type !== 'site' || site.deletedAt) { const e = new Error('사업장을 찾을 수 없습니다.'); e.status = 404; throw e; }
  if (!OPT.legalItems.includes(item)) { const e = new Error('알 수 없는 법정관리 항목입니다.'); e.status = 400; throw e; }
  if (!OPT.legalStatus.includes(status)) { const e = new Error('상태 값이 올바르지 않습니다.'); e.status = 400; throw e; }
  const legal = { ...(site.data.legal || {}) };
  const prev = legal[item] || {};
  if (prev.status === status && (prev.note || '') === String(note || '')) return site;
  legal[item] = { status, note: String(note || '').slice(0, 2000), by: userId, at: new Date().toISOString() };
  const rec = updateRecord(site.id, {}, { userId, action: 'legal-status', extra: { legal }, noHistory: true });
  addHistory(site.id, userId, 'legal-status', [{ field: `법정관리 대상: ${item}`, from: prev.status || '미등록', to: status + (note ? ` (${String(note).slice(0, 100)})` : '') }]);
  return rec;
}

// ───────── 기준정보 이름 변경 시 참조(mref) 갱신 ─────────
export function propagateRename(type, from, to, userId) {
  if (!from || !to || from === to) return 0;
  let n = 0;
  for (const [t, ent] of Object.entries(ENTITIES)) {
    const keys = ent.fields.filter((f) => f.type === 'mref' && f.refType === type).map((f) => f.key);
    if (!keys.length) continue;
    for (const r of allRecords({ type: t })) {
      const patch = {};
      for (const k of keys) if ((r.data[k] || []).includes(from)) patch[k] = r.data[k].map((x) => (x === from ? to : x));
      if (Object.keys(patch).length) { updateRecord(r.id, patch, { userId, action: 'master-rename' }); n++; }
    }
  }
  return n;
}

// ───────── 엑셀 가져오기 검증(미리보기) ─────────
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, '');
export function importDuplicates(type, data, excludeId) {
  const out = [];
  if (!NAME_UNIQUE.has(type)) return out;
  const name = norm(data.name);
  const no = norm(data.siteNo);
  for (const r of allRecords({ type })) {
    if (r.id === excludeId) continue;
    if (name && norm(r.data.name) === name) out.push({ id: r.id, code: r.code, title: titleOf(r), reason: '동일 이름' });
    else if (type === 'site' && no && norm(r.data.siteNo) === no) out.push({ id: r.id, code: r.code, title: titleOf(r), reason: '동일 사업장 관리번호' });
  }
  return out;
}

// 원시 행(라벨 기준 문자열) → { data, id, action, errors, warnings, duplicates }
export function prepareImportRow(type, raw, code, seen) {
  const ent = ENTITIES[type];
  const errors = []; const warnings = [];
  const data = {};
  const users = cachedUsers();
  const sites = allRecords({ type: 'site' });
  for (const f of ent.fields) {
    let v = raw[f.key];
    if (v === undefined || v === '') continue;
    if (f.type === 'select') {
      const opts = typeof f.options === 'string' ? OPT[f.options] : f.options;
      if (opts && !opts.includes(String(v).trim())) { errors.push(`${f.label}: 허용되지 않는 값 '${v}'`); continue; }
    }
    if (f.type === 'multi') {
      const opts = typeof f.options === 'string' ? OPT[f.options] : f.options;
      const vals = String(v).split(/[,;]/).map((s) => s.trim()).filter(Boolean);
      const bad = opts ? vals.filter((x) => !opts.includes(x)) : [];
      if (bad.length) errors.push(`${f.label}: 허용되지 않는 값 ${bad.join(', ')}`);
      v = vals.filter((x) => !bad.includes(x));
    }
    if (f.type === 'number' && String(v).trim() !== '' && Number.isNaN(Number(String(v).replace(/,/g, '')))) { errors.push(`${f.label}: 숫자가 아닙니다('${v}')`); continue; }
    if (f.type === 'number') v = Number(String(v).replace(/,/g, ''));
    if (f.type === 'date') {
      const s = String(v).trim().replace(/[./]/g, '-');
      if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) { errors.push(`${f.label}: 날짜 형식 오류('${v}', YYYY-MM-DD)`); continue; }
      const [y, m, d] = s.split('-'); v = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    if (f.type === 'bool') v = /^(y|yes|예|true|1|o|사용)$/i.test(String(v).trim());
    if (f.type === 'mref') {
      const names = new Set(allRecords({ type: f.refType }).map((r) => r.data.name));
      const vals = String(v).split(/[,;]/).map((s) => s.trim()).filter(Boolean);
      const bad = vals.filter((x) => !names.has(x));
      if (bad.length) warnings.push(`${f.label}: 기준정보에 없는 항목 ${bad.join(', ')} — 제외됨(먼저 기준정보에 등록하세요)`);
      v = vals.filter((x) => names.has(x));
    }
    if (f.type === 'sites') {
      const vals = String(v).split(/[,;]/).map((s) => s.trim()).filter(Boolean);
      const ids = []; const bad = [];
      for (const x of vals) { const s = sites.find((r) => r.data.name === x || r.code === x || r.data.siteNo === x); if (s) ids.push(s.id); else bad.push(x); }
      if (bad.length) warnings.push(`${f.label}: 등록되지 않은 사업장 ${bad.join(', ')} — 제외됨`);
      v = ids;
    }
    if (f.type === 'users' || f.type === 'user') {
      const vals = String(v).split(/[,;]/).map((s) => s.trim()).filter(Boolean);
      const ids = []; const bad = [];
      for (const x of vals) { const u = users.find((y) => y.name === x || y.email === x || y.uid === x); if (u) ids.push(u.uid); else bad.push(x); }
      if (bad.length) warnings.push(`${f.label}: 사용자 계정을 찾을 수 없음 ${bad.join(', ')} — 제외됨`);
      v = f.type === 'user' ? (ids[0] || null) : ids;
    }
    data[f.key] = v;
  }
  let clean;
  try { clean = sanitize(type, data); } catch (e) { errors.push(e.message); clean = {}; }
  let id = null;
  if (code) {
    const rec = allRecords({ type }).find((r) => r.code === String(code).trim());
    if (rec) id = rec.id; else warnings.push(`관리번호 ${code}에 해당하는 자료가 없어 신규로 등록합니다.`);
  }
  if (!id) for (const e of validate(type, { ...clean })) errors.push(e);
  const duplicates = id ? importDuplicates(type, clean, id) : importDuplicates(type, clean);
  if (type === 'site' && duplicates.length && !id) errors.push(`이미 등록된 사업장과 중복: ${duplicates.map((x) => `${x.code} ${x.title}(${x.reason})`).join(', ')} — 수정하려면 관리번호 열에 기존 관리번호를 넣으세요.`);
  // 파일 안에서의 중복(정상 행끼리만 비교)
  seen.row = (seen.row || 0) + 1;
  const key = NAME_UNIQUE.has(type) ? norm(clean.name) : '';
  if (key) { if (seen.has(key)) errors.push(`파일 안에 같은 이름이 중복되어 있습니다(${seen.get(key)}번째 행).`); else if (!errors.length) seen.set(key, seen.row); }
  const action = errors.length ? 'error' : id ? 'update' : 'create';
  return { data: clean, id, action, errors, warnings, duplicates };
}

export function registerBaseRoutes(app, { wrap, requireEditor }) {
  // 법정 안전보건관리 대상 — 모든 사업장의 검토 보조 결과(메모리 캐시에서 계산, Firestore 추가 읽기 없음)
  app.get('/api/base/legal', wrap(async (req, res) => {
    const contractors = allRecords({ type: 'contractor' });
    const sites = allRecords({ type: 'site' });
    res.json({ items: LEGAL_ITEMS.map(({ item, basis, criteria, url }) => ({ item, basis, criteria, url })), sites: sites.map((s) => ({ id: s.id, rows: legalReview(s, { contractors }) })), today: kstToday() });
  }));
  app.put('/api/sites/:id/legal', requireEditor, wrap(async (req, res) => {
    const { item, status, note } = req.body || {};
    setLegalStatus(Number(req.params.id), String(item || ''), { status, note }, req.user.uid);
    await commit();
    res.json({ record: getRecord(Number(req.params.id)) });
  }));
  app.post('/api/base/seed-masters', requireEditor, wrap(async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '관리자만 실행할 수 있습니다.' });
    res.json({ created: await seedMasters({ userId: req.user.uid }) });
  }));
}
