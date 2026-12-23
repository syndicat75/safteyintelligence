// 3-1 위험성평가 인정·재인정 심사관리 API
// 원칙: 공식 심사기준에 등록된 배점만 사용, AI는 '검토 후보'만 제안, 실제 실시·서명·참여는 문서만으로 확정하지 않음.
import { sealTags } from '../shared/fence.js';
import ExcelJS from 'exceljs';
import { OPT, kstToday, daysBetween } from '../shared/schema.js';
import { mockItemsFrom, mockSummary } from '../shared/cert.js';
import { allRecords, getRecord, createRecord, updateRecord, addHistory, link, commit, allFilesMeta } from './store.js';
import { recordTexts, fileText, unitsToText } from './doctext.js';
import { pickRelevant } from './extract.js';
import { aiJson, AI_RULES } from './ai3.js';
import { canSee } from './access.js';

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

// 모의심사 저장 전 정규화: 배점·항목 내용은 적용 심사기준의 값으로만(임의 배점 금지)
export function normalizeMock(data, before) {
  if (!data) return data;
  const critId = data.criteriaId ?? before?.data?.criteriaId;
  const crit = critId ? getRecord(critId) : null;
  const critChanged = !before || (data.criteriaId != null && Number(data.criteriaId) !== Number(before.data.criteriaId));
  if (critChanged) {
    const e = (m) => Object.assign(new Error(m), { status: 400 });
    if (!crit || crit.type !== 'criteria' || crit.deletedAt) throw e('적용 심사기준을 선택하세요.');
    if (crit.data.status !== '공식 확인 완료') throw e('모의심사는 공식 원문 대조가 끝난 심사기준(상태: 공식 확인 완료)으로만 실시할 수 있습니다.');
    if (!(crit.data.items || []).length) throw e('선택한 심사기준에 심사항목이 등록되지 않았습니다. 심사기준 상세에서 항목을 먼저 등록하세요.');
    if (before) return { ...data, items: mockItemsFrom(crit) }; // 기준을 바꾸면 항목을 새 기준으로 다시 생성
  }
  if (!Array.isArray(data.items)) {
    if (!before && crit) return { ...data, items: mockItemsFrom(crit) }; // 새 모의심사: 기준 항목으로 생성
    return data;
  }
  const byId = new Map((crit?.data?.items || []).map((x) => [x.id, x]));
  return {
    ...data,
    items: data.items.map((it) => {
      const c = byId.get(it.critItemId);
      const points = c ? (c.points ?? null) : null;
      const selfScore = points == null || it.selfScore == null || it.selfScore === '' ? null : Math.max(0, Math.min(Number(it.selfScore), points));
      const aiScore = points == null || it.aiScore == null ? null : Math.max(0, Math.min(Number(it.aiScore), points));
      return c ? { ...it, no: c.no, area: c.area, item: c.item, criteria: c.criteria, points, required: !!c.required, selfScore, aiScore } : { ...it, points: null, selfScore: null, aiScore: null };
    }),
  };
}

const SCORE_FIELDS = { selfScore: '자체평가 점수', scoreReason: '수정 사유', met: '충족 여부', missingEvidence: '부족한 증빙', recommend: '개선 권장사항', owner: '담당자', dueAt: '완료기한', improveStatus: '개선상태', docIds: '연결 증빙' };

export function registerCertRoutes(app, { wrap, requireEditor }) {
  // 모의심사 항목 수정(담당자 확정값). 점수 변경은 사유 필수 + 이력.
  app.patch('/api/mocks/:id/items/:itemId', requireEditor, wrap(async (req, res) => {
    const m = getRecord(req.params.id);
    if (!m || m.type !== 'mock' || m.deletedAt) return bad(res, '모의심사가 없습니다.', 404);
    const items = [...(m.data.items || [])];
    const i = items.findIndex((x) => x.id === req.params.itemId);
    if (i < 0) return bad(res, '항목이 없습니다.', 404);
    const cur = items[i]; const body = req.body || {};
    const next = { ...cur };
    for (const k of Object.keys(SCORE_FIELDS)) if (k in body) next[k] = body[k];
    if ('selfScore' in body) {
      const v = body.selfScore === '' || body.selfScore === null ? null : Number(body.selfScore);
      if (v !== null && cur.points == null) return bad(res, '공식 기준에 배점이 확인되지 않은 항목은 점수를 입력할 수 없습니다. 충족 여부만 기록하세요.');
      if (v !== null && (!Number.isFinite(v) || v < 0 || v > cur.points)) return bad(res, `점수는 0~${cur.points} 사이여야 합니다.`);
      if (v !== cur.selfScore && !String(body.scoreReason || '').trim()) return bad(res, '점수를 바꿀 때는 수정 사유를 입력하세요.');
      next.selfScore = v;
    }
    if (next.met && !OPT.mockMet.includes(next.met)) return bad(res, '충족 여부 값이 올바르지 않습니다.');
    if (next.improveStatus && !OPT.improveStatus.includes(next.improveStatus)) return bad(res, '개선상태 값이 올바르지 않습니다.');
    items[i] = next;
    const changes = Object.entries(SCORE_FIELDS).filter(([k]) => JSON.stringify(cur[k] ?? null) !== JSON.stringify(next[k] ?? null)).map(([k, l]) => ({ field: `${cur.no || ''} ${l}`.trim(), from: String(cur[k] ?? ''), to: String(next[k] ?? '') }));
    if (!changes.length) return res.json({ record: m });
    updateRecord(m.id, { items }, { userId: req.user.uid, noHistory: true });
    addHistory(m.id, req.user.uid, 'mock-item', changes);
    await commit();
    res.json({ record: getRecord(m.id) });
  }));

  // AI 증빙 검토: 같은 사업장(·심사)의 준비서류 첨부에서 항목별 관련 부분만 골라 전송
  app.post('/api/mocks/:id/ai-review', requireEditor, wrap(async (req, res) => {
    const m = getRecord(req.params.id);
    if (!m || m.type !== 'mock' || m.deletedAt) return bad(res, '모의심사가 없습니다.', 404);
    const want = new Set((req.body?.itemIds || []).map(String));
    const items = (m.data.items || []).filter((x) => !want.size || want.has(x.id)).slice(0, 8);
    if (!items.length) return bad(res, '검토할 항목이 없습니다.');
    const docs = allRecords({ type: 'certdoc' }).filter((d) => String(d.data.site) === String(m.data.site) && (!m.data.certId || !d.data.certId || Number(d.data.certId) === Number(m.data.certId)));
    const texts = [];
    for (const d of docs) for (const t of await recordTexts(d.id, { maxFiles: 5 })) if (t.units?.length) texts.push({ doc: d, file: t });
    const now = new Date().toISOString();
    if (!texts.length) {
      // 증빙 텍스트가 없으면 AI를 부르지 않고 '확인 불가'로만 표시
      const all = m.data.items.map((x) => (items.some((y) => y.id === x.id) ? { ...x, aiStatus: '확인 불가', aiOpinion: '등록된 준비서류(텍스트 추출 가능한 첨부)가 없어 검토하지 못했습니다.', aiScore: null } : x));
      updateRecord(m.id, { items: all }, { userId: req.user.uid, action: 'mock-ai-review' });
      await commit();
      return res.json({ record: getRecord(m.id), called: false, note: '증빙 문서 없음 — AI 호출 안 함' });
    }
    const blocks = items.map((it) => {
      const q = `${it.item} ${it.criteria}`;
      const ev = texts.flatMap(({ doc, file }) => pickRelevant(file.units, q, { maxChars: 900 }).map((u) => `(${doc.code} ${doc.data.docType || doc.data.title} / ${file.name}${u.loc ? ` / ${u.loc}` : ''}) ${u.text}`)).slice(0, 8).join('\n');
      return `### 항목 ${it.id}\n번호: ${it.no}\n평가항목: ${it.item}\n평가기준: ${it.criteria}\n배점: ${it.points == null ? '배점 미확인' : it.points}\n관련 문서 발췌:\n${ev || '(관련 문서 발췌 없음)'}`;
    }).join('\n\n');
    const system = `당신은 위험성평가 우수사업장 인정심사 준비를 돕는 검토 도우미입니다. 각 심사항목에 대해 제공된 문서 발췌만 근거로 증빙 충족 여부를 '후보'로 판단합니다.\n${AI_RULES}`;
    const schema = `{"items":[{"id":"항목 id","aiStatus":"충족 근거 확인|일부 충족|미흡 가능성|증빙 부족|확인 불가|해당 여부 검토 필요","opinion":"판단 근거(발췌 위치 표시)","missingEvidence":"부족해 보이는 증빙","recommend":"개선 권장사항","score":"배점이 숫자로 주어진 경우에만 0~배점 사이 예상 점수, 배점 미확인이면 null","refs":["(관리번호 / 파일 / 위치)"]}]}`;
    const r = await aiJson({ kind: 'cert', system, input: sealTags(`<자료>\n${blocks}\n</자료>`), schema });
    const got = new Map((r.data.items || []).map((x) => [String(x.id), x]));
    const all = m.data.items.map((x) => {
      const a = got.get(x.id); if (!a) return x;
      const st = OPT.mockAiStatus.includes(a.aiStatus) ? a.aiStatus : '확인 불가';
      const sc = x.points == null || a.score == null || a.score === '' ? null : Math.max(0, Math.min(Number(a.score) || 0, x.points));
      return { ...x, aiStatus: st, aiOpinion: `[AI 검토 전 초안 · ${now.slice(0, 10)}] ${String(a.opinion || '').slice(0, 1500)}${(a.refs || []).length ? `\n근거: ${a.refs.join(', ')}` : ''}`, aiScore: sc, missingEvidence: x.missingEvidence || String(a.missingEvidence || '').slice(0, 800), recommend: x.recommend || String(a.recommend || '').slice(0, 800) };
    });
    updateRecord(m.id, { items: all }, { userId: req.user.uid, action: 'mock-ai-review' });
    await commit();
    res.json({ record: getRecord(m.id), called: !r.cached, cached: r.cached, model: r.model });
  }));

  // 미흡 항목 → 개선 업무(본사 내부 업무로 생성, 사업장 배정은 별도 절차)
  app.post('/api/mocks/:id/tasks', requireEditor, wrap(async (req, res) => {
    const m = getRecord(req.params.id);
    if (!m || m.type !== 'mock' || m.deletedAt) return bad(res, '모의심사가 없습니다.', 404);
    const ids = new Set((req.body?.itemIds || []).map(String));
    const items = [...m.data.items]; const created = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!ids.has(it.id) || it.taskId) continue;
      const t = await createRecord('task', {
        title: `[모의심사 개선] ${it.no ? `${it.no} ` : ''}${it.item}`.slice(0, 200), taskType: '재인정심사 준비', workKind: '인정·재인정 심사 준비', priority: it.required ? '중요' : '일반',
        status: '미착수', dueAt: it.dueAt || '', site: m.data.site || null,
        memo: [`모의심사 ${m.code} 항목 개선`, it.missingEvidence && `부족한 증빙: ${it.missingEvidence}`, it.recommend && `개선 권장: ${it.recommend}`].filter(Boolean).join('\n'),
      }, { userId: req.user.uid });
      link(m.id, t.id);
      items[i] = { ...it, taskId: t.id, improveStatus: it.improveStatus === '해당 없음' || !it.improveStatus ? '개선 필요' : it.improveStatus };
      created.push(t.id);
    }
    if (created.length) updateRecord(m.id, { items }, { userId: req.user.uid, action: 'mock-tasks' });
    await commit();
    res.json({ created, record: getRecord(m.id) });
  }));

  // 모의심사 결과 Excel
  app.get('/api/mocks/:id/xlsx', wrap(async (req, res) => {
    const m = getRecord(req.params.id);
    if (!m || m.type !== 'mock' || !canSee(req.user, m)) return bad(res, '모의심사가 없습니다.', 404);
    const cert = m.data.certId ? getRecord(m.data.certId) : null;
    const crit = getRecord(m.data.criteriaId);
    const site = m.data.site ? getRecord(m.data.site) : null;
    const sum = mockSummary(m.data.items, { auditAt: cert?.data.auditAt || '' });
    const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence';
    const s1 = wb.addWorksheet('요약');
    s1.addRows([
      ['위험성평가 자체 모의심사 결과', ''], ['※ ' + sum.label, ''], ['', ''],
      ['모의심사', `${m.data.title} (${m.code})`], ['사업장', site?.data.name || '-'], ['적용 심사기준', crit ? `${crit.data.name} ${crit.data.version} (${crit.data.status})` : '-'],
      ['모의심사일', m.data.mockAt || '-'], ['심사 예정일', cert?.data.auditAt || '-'], ['심사일까지', sum.daysToAudit == null ? '-' : `${sum.daysToAudit}일`],
      ['전체 점수(자체평가)', sum.total == null ? '배점 확인된 항목 없음' : `${sum.got} / ${sum.total} (${sum.rate}%)`],
      ['배점 미확인 항목', sum.unknownPoints.length], ['필수항목 미충족·미평가', sum.requiredUnmet.length], ['증빙 부족 항목', sum.evidenceShort.length], ['미평가 항목', sum.unrated.length],
      ['개선 완료율', sum.improveRate == null ? '개선 대상 없음' : `${sum.improveDone}/${sum.improveTotal} (${sum.improveRate}%)`], ['출력일', kstToday()],
    ]);
    s1.getColumn(1).width = 24; s1.getColumn(2).width = 70; s1.getCell('A1').font = { bold: true, size: 14 };
    const s2 = wb.addWorksheet('항목별 평가');
    s2.columns = [['항목번호', 10], ['평가영역', 16], ['평가항목', 30], ['평가기준', 40], ['배점', 8], ['자체평가 점수', 10], ['AI 예상점수(참고)', 10], ['충족 여부', 10], ['AI 검토 상태', 14], ['AI 검토 의견', 50], ['부족한 증빙', 30], ['개선 권장사항', 30], ['담당자', 10], ['완료기한', 12], ['개선상태', 10], ['수정 사유', 30]]
      .map(([h, w]) => ({ header: h, width: w }));
    for (const it of m.data.items) s2.addRow([it.no, it.area, it.item, it.criteria, it.points ?? '배점 미확인', it.selfScore ?? '', it.aiScore ?? '', it.met, it.aiStatus, it.aiOpinion, it.missingEvidence, it.recommend, it.owner, it.dueAt, it.improveStatus, it.scoreReason]);
    s2.getRow(1).font = { bold: true }; s2.views = [{ state: 'frozen', ySplit: 1 }];
    s2.eachRow((r) => r.eachCell((c) => { c.alignment = { wrapText: true, vertical: 'top' }; }));
    const s3 = wb.addWorksheet('영역별 달성률');
    s3.addRow(['평가영역', '배점 합계', '획득 점수', '달성률(%)', '평가 항목 수']);
    for (const a of sum.areas) s3.addRow([a.area, a.total, a.got, a.rate ?? '', a.count]);
    s3.getRow(1).font = { bold: true };
    const buf = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`모의심사_${site?.data.name || ''}_${kstToday()}.xlsx`)}`);
    res.send(Buffer.from(buf));
  }));

  // 준비서류 목록 생성(미등록 상태의 점검 행만 만든다 — 증빙을 생성하지 않음)
  app.post('/api/certdocs/seed', requireEditor, wrap(async (req, res) => {
    const { site, certId = null, preview = true } = req.body || {};
    const s = getRecord(site);
    if (!s || s.type !== 'site') return bad(res, '사업장을 선택하세요.');
    const have = new Set(allRecords({ type: 'certdoc' }).filter((d) => String(d.data.site) === String(s.id) && (!certId || Number(d.data.certId) === Number(certId))).map((d) => d.data.docType));
    const todo = OPT.certDocTypes.filter((t) => !have.has(t));
    if (preview) return res.json({ todo, existing: [...have] });
    const created = [];
    for (const t of todo) created.push((await createRecord('certdoc', { title: `${s.data.name} · ${t}`, site: s.id, certId: certId || null, docType: t, docClass: '적용 여부 확인 필요', status: '미등록' }, { userId: req.user.uid })).id);
    if (certId) for (const id of created) link(Number(certId), id);
    await commit();
    res.json({ created });
  }));

  // 준비서류 점검: 날짜 논리(규칙) + AI 문서 점검(첨부 텍스트 기반)
  app.post('/api/certdocs/:id/check', requireEditor, wrap(async (req, res) => {
    const d = getRecord(req.params.id);
    if (!d || d.type !== 'certdoc' || d.deletedAt) return bad(res, '준비서류가 없습니다.', 404);
    const rule = dateChecks(d);
    const texts = (await recordTexts(d.id, { maxFiles: 5 }));
    const usable = texts.filter((t) => t.units?.length);
    const fileStates = texts.map((t) => `${t.name}: ${t.status}${t.note ? ` (${t.note})` : ''}`);
    let ai = null; let aiNote = '';
    if (!usable.length) aiNote = texts.length ? '첨부파일에서 텍스트를 추출하지 못해 AI 점검을 하지 않았습니다.' : '첨부파일이 없어 AI 점검을 하지 않았습니다.';
    else if (req.body?.ai !== false) {
      const related = allRecords({ type: 'certdoc' }).filter((x) => x.id !== d.id && String(x.data.site) === String(d.data.site) && allFilesMeta().some((f) => f.record_id === x.id)).slice(0, 4);
      const rel = [];
      for (const x of related) for (const t of await recordTexts(x.id, { maxFiles: 2 })) if (t.units?.length) rel.push(`(${x.code} ${x.data.docType}) ${unitsToText(t.units, 1200)}`);
      const system = `당신은 위험성평가 인정심사 준비서류를 점검하는 도우미입니다. 문서에 적힌 내용의 형식적 일관성만 점검하고, 실제 실시·참여·서명 여부를 확정하지 않습니다.\n${AI_RULES}`;
      const schema = `{"checks":[{"check":"작성일·실시일 일치|문서 간 날짜 관계|참여자 기록 누락|확인·승인란 작성|위험요인-개선대책 연결|개선 전후 위험성 일관성|감소대책 완료 증빙|결과 공유기록|관련 문서 간 내용 불일치|최신 기준 반영","result":"확인됨|불일치 의심|누락 의심|확인 불가","detail":"근거(문서 위치 포함)"}],"summary":"요약","suggestStatus":"등록 완료|최신성 확인 필요|내용 보완 필요|기준 확인 필요"}`;
      const input = `<자료>\n[점검 대상] ${d.code} ${d.data.docType}\n문서 기재 작성일: ${d.data.writtenAt || '미입력'} / 실시일: ${d.data.conductedAt || '미입력'} / 승인일: ${d.data.approvedAt || '미입력'}\n${usable.map((t) => `--- ${t.name}\n${unitsToText(t.units, 5000)}`).join('\n')}\n[관련 준비서류 발췌]\n${rel.join('\n').slice(0, 3000)}\n</자료>`;
      ai = await aiJson({ kind: 'certdoc', system, input: sealTags(input), schema, confirmedLarge: req.body?.confirmLarge === true });
    }
    const lines = [
      `[점검일 ${kstToday()}] ※ 문서 기재 내용의 형식 점검 결과이며 실제 실시·참여·서명 사실을 확정하지 않습니다.`,
      '■ 첨부 텍스트 추출', ...fileStates.map((x) => `- ${x}`),
      '■ 날짜 논리(규칙 점검)', ...rule.map((x) => `- ${x}`),
      ...(ai ? ['■ AI 문서 점검(검토 전 초안)', ...(ai.data.checks || []).map((c) => `- [${c.result}] ${c.check}: ${c.detail || ''}`), ai.data.summary ? `요약: ${ai.data.summary}` : '', ai.data.suggestStatus ? `상태 제안: ${ai.data.suggestStatus} (담당자 확인 후 변경)` : ''] : [`■ AI 점검: ${aiNote || '요청하지 않음'}`]),
    ].filter(Boolean);
    updateRecord(d.id, { aiReview: lines.join('\n') }, { userId: req.user.uid, action: 'certdoc-check' });
    await commit();
    res.json({ record: getRecord(d.id), aiCalled: !!ai && !ai.cached, cached: !!ai?.cached });
  }));

  // 심사기준 항목 가져오기: Excel 심사표는 열 이름으로 해석, 그 밖의 문서는 AI가 '원문에 있는 항목·배점만' 초안 추출(저장은 담당자 확인 후)
  app.post('/api/criteria/:id/items-from-file', requireEditor, wrap(async (req, res) => {
    const c = getRecord(req.params.id);
    if (!c || c.type !== 'criteria') return bad(res, '심사기준이 없습니다.', 404);
    const f = allFilesMeta().find((x) => x.id === Number(req.body?.fileId) && x.record_id === c.id);
    if (!f) return bad(res, '이 심사기준에 첨부된 파일을 선택하세요.');
    const t = await fileText(f.id);
    if (!t.units?.length) return res.json({ items: [], status: t.status, note: t.note || '텍스트를 추출하지 못했습니다.' });
    if (/\.xlsx$/i.test(f.original_name)) return res.json({ items: itemsFromSheetUnits(t.units), status: t.status, note: 'Excel 열 이름(항목번호·평가항목·평가기준·배점 등)으로 해석했습니다. 원문과 대조 후 저장하세요.' });
    const system = `당신은 공식 심사기준 문서에서 심사항목 표를 옮겨 적는 도우미입니다. 문서에 실제로 적힌 항목·기준·배점만 옮기고, 배점이 문서에 없으면 null로 둡니다. 해석·요약·추가하지 않습니다.\n${AI_RULES}`;
    const schema = `{"items":[{"no":"항목번호","area":"평가영역","item":"평가항목","criteria":"세부 평가기준(원문)","points":"숫자 또는 null","required":"원문에 필수 표시가 있으면 true","evidence":"확인 증빙(원문)","loc":"문서 위치"}]}`;
    const r = await aiJson({ kind: 'cert', system, input: sealTags(`<자료>\n${unitsToText(t.units, 11000)}\n</자료>`), schema });
    res.json({ items: (r.data.items || []).map((x) => ({ ...x, points: x.points === null || x.points === '' || !Number.isFinite(Number(x.points)) ? null : Number(x.points), note: x.loc ? `원문 위치: ${x.loc}` : '' })), status: t.status, cached: r.cached, note: 'AI가 옮겨 적은 초안입니다. 반드시 원문과 대조하고 확인한 항목만 저장하세요.' });
  }));
}

export function dateChecks(d) {
  const x = d.data; const out = [];
  if (!x.writtenAt && !x.conductedAt && !x.approvedAt) return ['문서 기재 날짜가 입력되지 않았습니다(작성일·실시일·승인일).'];
  if (x.conductedAt && x.writtenAt && x.writtenAt < x.conductedAt) out.push(`작성일(${x.writtenAt})이 실시일(${x.conductedAt})보다 앞섭니다 — 사전 작성 문서인지 확인하세요.`);
  if (x.approvedAt && x.writtenAt && x.approvedAt < x.writtenAt) out.push(`승인일(${x.approvedAt})이 작성일(${x.writtenAt})보다 앞섭니다.`);
  const today = kstToday();
  for (const [k, l] of [['writtenAt', '작성일'], ['conductedAt', '실시일'], ['approvedAt', '승인일']]) if (x[k] && x[k] > today) out.push(`${l}(${x[k]})이 오늘 이후입니다.`);
  if (x.writtenAt && daysBetween(x.writtenAt, today) > 365) out.push(`작성일로부터 ${daysBetween(x.writtenAt, today)}일 경과 — 최신성 확인이 필요할 수 있습니다.`);
  return out.length ? out : ['입력된 날짜 사이의 순서에 이상이 없습니다.'];
}

const COLMAP = [['no', /항목\s*번호|번호|no/i], ['area', /영역|분야|구분/], ['item', /평가\s*항목|심사\s*항목|항목/], ['criteria', /평가\s*기준|세부|기준|내용/], ['points', /배점|점수/], ['evidence', /증빙|확인\s*자료|서류/], ['method', /평가\s*방법|확인\s*방법|방법/], ['required', /필수/]];
export function itemsFromSheetUnits(units) {
  const rows = units.map((u) => ({ loc: u.loc, cells: u.text.split(' | ') }));
  const hi = rows.findIndex((r) => r.cells.filter((c) => COLMAP.some(([, re]) => re.test(c))).length >= 2);
  if (hi < 0) return [];
  const head = rows[hi].cells; const idx = {};
  for (const [k, re] of COLMAP) { const j = head.findIndex((h, n) => re.test(h) && !Object.values(idx).includes(n)); if (j >= 0) idx[k] = j; }
  return rows.slice(hi + 1).map((r) => {
    const g = (k) => (idx[k] === undefined ? '' : String(r.cells[idx[k]] || '').trim());
    const pts = g('points'); const n = Number(pts.replace(/[^0-9.]/g, ''));
    return { no: g('no'), area: g('area'), item: g('item'), criteria: g('criteria'), points: pts && Number.isFinite(n) && /\d/.test(pts) ? n : null, required: /필수|o|y|예/i.test(g('required')), evidence: g('evidence'), method: g('method'), note: `원문 위치: ${r.loc}` };
  }).filter((x) => x.item || x.criteria);
}
