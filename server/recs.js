import {qualityOptions} from '../shared/recs.js';
// AI 업무 추천 처리 — 추천 목록은 shared/recs.js(저장된 분석 결과만 사용, Gemini 재호출 없음)
// 처리 상태는 원본 자료의 data.recState[추천키]에 저장하고 변경 이력(history)을 남긴다.
// - 업무 등록·사업장별 조치요청은 담당자 확인(confirm) 후에만 실행
// - 같은 추천에서 같은 종류의 자료는 한 번만 생성(삭제된 경우에만 다시 생성)
// - 외부 발송(이메일·문자·공문 발송) 없음. 사업장 배정 시 앱 내 알림만(기존 2-D 배정 기능)
import { OPT, kstToday } from '../shared/schema.js';
import { buildRecs, REC_ACTIONS, REC_LEGAL, REC_P, REC_CLOSED, recSig, letterDraft, noticeDraft } from '../shared/recs.js';
import { allRecords, getRecord, createRecord, updateRecord, addHistory, link, commit, now, cachedUsers } from './store.js';
import { assignTask } from './tasks.js';
import { isSiteUser } from './access.js';

const err = (msg, status = 400) => Object.assign(new Error(msg), { status, expose: true });
export const serverRecs = (today = kstToday()) => buildRecs({ list: (t) => allRecords({ type: t }), get: (id) => getRecord(id), today });
const alive = (id) => { const r = id ? getRecord(id) : null; return r && !r.deletedAt ? r : null; };
const WORK_KIND = { '법령 적용 검토': '법령 개정 대응', '사내 기준 개정': '사내 규정 변경', '안전보건 서식 개정': '사내 규정 변경', '위험성평가 반영': '위험성평가 검토', '재인정심사 준비': '인정·재인정 심사 준비', '교육자료 제작': '안전보건교육', '안전보건 콘텐츠 제작': '안전보건교육', '현장 적용 검토': '특별 안전점검' };

function taskData(r, today, extra = {}) {
  return {
    title: r.title.slice(0, 200), taskType: OPT.taskTypes.includes(r.taskType) ? r.taskType : '현장 적용 검토', workKind: WORK_KIND[r.taskType] || '기타',
    priority: r.priority, status: '미착수', startAt: today, dueAt: r.dueAt || '', cause: `AI 업무 추천(${r.source}) — ${r.reason}`.slice(0, 1000),
    relatedLaw: r.basis.join(' / ').slice(0, 500), industries: r.industries.filter((i) => OPT.industries.includes(i)),
    details: r.steps.map((x, i) => `${i + 1}. ${x}`).join('\n'), memo: `원본: ${r.infoCode || ''} ${r.infoTitle}\n추천 근거 구분: ${r.ai ? 'AI 분석 결과(검토 전 초안)' : '규칙 기반'}${r.dueBasis ? `\n권장 기한 근거: ${r.dueBasis}` : ''}`,
    subtasks: r.siteTodo.slice(0, 10).map((text) => ({ text, done: false })), ...extra,
  };
}

async function createFor(r, kind, user, body, today) {
  const origin = { id: r.infoId, code: r.infoCode, type: r.infoType, kind: 'rec', recKey: r.key, at: now() };
  let type; let data;
  if (kind === 'task') { type = 'task'; data = taskData(r, today, body.assignee ? { assignee: body.assignee } : {}); }
  else if (kind === 'checklist') {
    type = 'checklist';
    const items = [...r.steps, ...r.siteTodo].slice(0, 15).map((name) => ({ name: name.slice(0, 300), criteria: '', basis: '추천 업무 기반 검토 후보 — 근거 법령·기준은 담당자 확인 필요', refs: r.infoCode || '', result: '미확인', reviewFlag: true, evidence: '', fix: '', memo: '' }));
    data = { title: `[초안] ${r.title} 점검표`.slice(0, 200), ctype: r.cats.includes('법령 개정 대응') ? '신규 법령 적용 검토' : r.cats.includes('위험성평가 관련 업무') ? '수시위험성평가 검토' : '기타', isTemplate: false, dueAt: r.dueAt || '', memo: `원본: ${r.infoCode || ''} ${r.infoTitle}\n자동 생성 초안 — 항목·기준·주기는 담당자 검토 후 확정. 결과는 모두 '미확인'.`, items };
  } else if (kind === 'ra') {
    type = 'ra';
    data = { title: `[검토] ${r.title}`.slice(0, 200), section: '수시위험성평가', priority: r.priority, industries: r.industries.filter((i) => OPT.industries.includes(i)), reviewFlag: true, dueAt: r.dueAt || '',
      content: ['위험성평가 검토 등록(추천 업무에서 생성) — 위험성 수준은 자동 산정하지 않음. 담당자가 현장 확인 후 결정합니다.', `■ 검토 사유: ${r.reason}`, `■ 원본: ${r.infoCode || ''} ${r.infoTitle}`, `■ 대상 사업장: ${r.sites.join(', ') || '담당자 확인 필요'}`, `■ 공정·설비: ${[...r.processes, ...r.equipment].join(', ') || '담당자 확인 필요'}`, `■ 검토 항목:\n${r.steps.map((x) => `- ${x}`).join('\n')}`].join('\n') };
  } else if (kind === 'edu') {
    type = 'content';
    data = { title: `[교육 주제] ${r.title}`.slice(0, 200), contentType: r.cats.includes('법령 개정 대응') ? '정기 안전보건교육' : 'TBM 자료', status: '주제 발굴', priority: r.priority, industries: r.industries.filter((i) => OPT.industries.includes(i)),
      purpose: `추천 업무: ${r.title}\n${r.reason}`.slice(0, 2000), message: r.steps.join('\n').slice(0, 2000), laws: r.basis.join(' / ').slice(0, 500), dueAt: r.dueAt || '', review: '추천 업무에서 생성한 주제 — 제작·교육 완료로 처리되지 않음. 담당자 검토 후 진행' };
  } else if (kind === 'tbm') {
    type = 'content';
    data = { title: `[TBM] ${r.title}`.slice(0, 200), contentType: 'TBM 자료', status: '주제 발굴', priority: r.priority, industries: r.industries.filter((i) => OPT.industries.includes(i)),
      purpose: `추천 업무: ${r.title}\n${r.reason}`.slice(0, 2000), message: [...r.siteTodo, ...r.steps].slice(0, 8).join('\n').slice(0, 2000), laws: r.basis.join(' / ').slice(0, 500), dueAt: r.dueAt || '', review: '추천 업무에서 생성한 TBM 주제 — 담당자 검토 후 TBM 자료 제작(근거 없는 내용 추가 금지)' };
  } else if (kind === 'ruleTask') {
    type = 'task'; data = taskData({ ...r, taskType: '사내 기준 개정', title: `사내 규정 개정 검토: ${r.title}` }, today);
  } else if (kind === 'calendar') {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : r.dueAt;
    if (!date) throw err('일자를 지정하세요(권장 완료기한이 없습니다).');
    type = 'event';
    data = { title: `[후속조치] ${r.title}`.slice(0, 200), kind: '후속조치 완료 예정', date, memo: `원본: ${r.infoCode || ''} ${r.infoTitle}${r.dueBasis && date === r.dueAt ? `\n기한 근거: ${r.dueBasis}` : ''}` };
  } else throw err('알 수 없는 생성 종류입니다.');
  const rec = await createRecord(type, data, { userId: user.uid, extra: { origin } });
  link(rec.id, r.infoId); if (r.ownerId !== r.infoId) link(rec.id, r.ownerId);
  return rec;
}

export async function recAction(user, body = {}) {
  const { key, action, note = '', assignee, siteIds, date, confirm } = body;
  if (!REC_ACTIONS[action]) throw err('알 수 없는 처리입니다.');
  const today = kstToday();
  const r = serverRecs(today).recs.find((x) => x.key === key);
  if (!r) throw err('추천 업무를 찾을 수 없습니다(원본 분석 결과가 바뀌었거나 삭제됨). 화면을 새로 고치세요.', 404);
  const owner = getRecord(r.ownerId);
  const prev = owner.data.recState?.[key] || null;
  // 저장값이 없으면 기존 기록(추천 과제 확정·파생 자료)에서 소급한 상태를 시작값으로 보존
  const st = prev ? { ...prev, created: { ...(prev.created || {}) }, log: [...(prev.log || [])] } : { status: r.status, created: { ...(r.createdIds || {}) }, log: r.status !== '미처리' ? [{ at: now(), by: null, action: 'legacy', to: r.status, note: '기존 처리 기록에서 소급' }] : [] };
  const before = st.status;
  const result = { duplicate: false, created: null };
  const make = async (kind, typeName) => {
    const exist = alive(st.created[typeName]);
    if (exist) { result.duplicate = true; result.created = exist; return exist; }
    const rec = await createFor(r, kind, user, { assignee: st.assignee, date }, today);
    st.created[typeName] = rec.id; result.created = rec; return rec;
  };
  switch (action) {
    case 'task':
      if (confirm !== true) throw err('업무 등록은 담당자 확인 후 실행합니다(confirm 필요).', 409);
      await make('task', 'task');
      if (!['조치 요청', '검토 완료'].includes(st.status)) st.status = '업무 등록';
      break;
    case 'assign': {
      const u = cachedUsers().find((x) => x.uid === assignee && x.active !== false && x.role !== 'site');
      if (!u) throw err('본사 담당자를 선택하세요.');
            st.assignee = u.uid;
      const t = alive(st.created.task);
      if (t && t.data.assignee !== u.uid) updateRecord(t.id, { assignee: u.uid }, { userId: user.uid, action: 'rec-assign' });
      if (st.status === '미처리') st.status = '담당자 지정';
      break;
    }
    case 'siteReq': {
      const ids = (Array.isArray(siteIds) ? siteIds : []).map(Number).filter(Boolean);
      if (!ids.length) throw err('조치를 요청할 사업장을 1곳 이상 선택하세요.');
      if (confirm !== true) throw err('사업장별 조치요청은 담당자 확인 후 실행합니다(confirm 필요).', 409);
      const parent = await make('task', 'task');
      const a = await assignTask(parent, { mode: 'manual', siteIds: ids }, user);
      result.assigned = a;
      st.status = '조치 요청';
      break;
    }
    case 'checklist': await make('checklist', 'checklist'); break;
    case 'ra': await make('ra', 'ra'); break;
    case 'edu': await make('edu', 'content'); break;
    case 'calendar': await make('calendar', 'event'); break;
    case 'draft': result.draft = letterDraft(r, { today }); break;
    case 'notice': result.draft = noticeDraft(r, { today }); break;
    case 'tbm': await make('tbm', 'tbm'); break;
    case 'ruleRev':
      if (confirm !== true) throw err('사내 규정 개정 검토 업무 등록은 담당자 확인 후 실행합니다(confirm 필요).', 409);
      await make('ruleTask', 'ruleTask'); break;
    case 'exec': st.exec = body.off ? null : { at: now(), by: user.uid }; break;
    case 'link': {
      const t = alive(Number(body.linkId));
      if (!t || t.id === owner.id) throw err('연결할 기존 자료를 찾을 수 없습니다.', 404);
      if (t.type === 'site' || t.type === 'source') throw err('업무·자료만 연결할 수 있습니다.');
      st.links = [...new Set([...(st.links || []), t.id])].slice(-20);
      link(owner.id, t.id); result.linked = { id: t.id, code: t.code, type: t.type };
      break;
    }
    case 'reanalyze': {
      if (user.role !== 'admin') throw err('AI 재분석 요청은 관리자만 할 수 있습니다(무료 사용량 보호).', 403);
      if (owner.type !== 'inbox') throw err('수집 자료의 AI 분석만 여기서 다시 요청할 수 있습니다. 법령 변경은 법령 변경 화면의 AI 분석, 영향 분석은 영향 분석 화면을 사용하세요.');
      if (owner.data.aiStatus === '대기') { result.already = true; break; }
      updateRecord(owner.id, { aiStatus: '대기' }, { userId: user.uid, action: 'ai-requeue', extra: { aiTries: 0 } });
      st.reanalyzeAt = now(); result.queued = true; // 즉시 호출하지 않고 대기열에 등록(정기 실행·관리센터 선택 분석에서 처리)
      break;
    }
    case 'confirm': {
      const c = {};
      if (body.legal !== undefined) { if (!REC_LEGAL.includes(body.legal)) throw err('법적 구분 값이 올바르지 않습니다.'); c.legal = body.legal; }
      if (body.p !== undefined) { if (!REC_P[body.p]) throw err('우선순위는 P1~P4 중 하나입니다.'); c.p = body.p; }
      if (body.companyDue !== undefined) { if (body.companyDue && !/^\d{4}-\d{2}-\d{2}$/.test(body.companyDue)) throw err('회사 목표기한 형식은 YYYY-MM-DD 입니다.'); c.companyDue = body.companyDue || ''; }
      if (!Object.keys(c).length) throw err('확정할 값(법적 구분·우선순위·회사 목표기한)을 입력하세요.');
      st.confirm = { ...(st.confirm || {}), ...c, at: now(), by: user.uid };
      if (c.legal === '당사 비해당' && ['미처리', '담당자 지정'].includes(st.status)) st.status = '해당 없음';
      break;
    }
    case 'feedback':
      if (!qualityOptions.includes(body.rating)&&typeof body.useful !== 'boolean') throw err('도움이 되었는지(useful: true/false)를 선택하세요.');
      st.feedback = { ...(qualityOptions.includes(body.rating)?{rating:body.rating}:{useful:body.useful}), note: String(note || '').slice(0, 500), at: now(), by: user.uid };
      break;
    case 'done': st.status = '검토 완료'; break;
    case 'progress': st.status = '진행 중'; break;
    case 'complete': st.status = '완료'; break;
    case 'snooze': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || date <= today) throw err('다시 알릴 날짜(내일 이후)를 선택하세요.');
      st.snoozeUntil = date; break;
    }
    case 'na': st.status = '해당 없음'; break;
    case 'hold': st.status = '보류'; break;
    case 'reopen': st.status = st.assignee ? '담당자 지정' : '미처리'; break;
    default: break;
  }
  if (action === 'draft' || action === 'notice') return { ...result, rec: r }; // 초안 작성은 저장하지 않음(발송·게시 기능 없음)
  st.log.push({ at: now(), by: user.uid, action, ...(action==='feedback'?{feedback:st.feedback}:{}), from: before, to: st.status, note: String(note || '').slice(0, 1000), ...(result.created ? { createdId: result.created.id, duplicate: result.duplicate } : {}) });
  st.log = st.log.slice(-50);
  st.title = r.title; st.updatedAt = now(); st.by = user.uid;
  if (REC_CLOSED.includes(st.status)) st.sig = recSig(r); // 4.5-G 끝낸 시점의 원본 서명 — 이후 원본이 바뀌면 재검토 안내
  updateRecord(owner.id, {}, { userId: user.uid, action: 'rec-action', extra: { recState: { ...(owner.data.recState || {}), [key]: st } } });
  addHistory(owner.id, user.uid, 'rec-action', [{ field: `추천 업무: ${r.title.slice(0, 80)}`, from: before, to: `${st.status}${result.created && !result.duplicate ? ` (${REC_ACTIONS[action]} → ${result.created.code})` : ''}${note ? ` — ${String(note).slice(0, 200)}` : ''}` }]);
  await commit();
  return { ...result, state: st };
}

export function registerRecRoutes(app, { wrap, requireEditor }) {
  app.post('/api/recs/action', requireEditor, wrap(async (req, res) => {
    if (isSiteUser(req.user)) return res.status(403).json({ error: '본사 담당자만 처리할 수 있습니다.' });
    res.json(await recAction(req.user, req.body || {}));
  }));
}
