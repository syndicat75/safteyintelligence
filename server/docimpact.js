// 3-2 사내 문서·규정 영향 분석
// 절차(10단계): ① 법령 변경 선택 → ② 후보 문서 검색(조문·문서 종류·키워드·본문) → ③ 현행 원본 텍스트 확보(추출)
// → ④ 관련 부분 발췌(위치 단위) → ⑤ 관련 없음 판정 → ⑥ (허용 시) AI 비교 → ⑦ 위치·인용 검증(없는 위치는 버림)
// → ⑧ 법령 의무 vs 사내 강화기준 구분(완화 권고 차단) → ⑨ 검토 결과 저장(상태 8종) → ⑩ 담당자 확인 후 초안 작성
// 원칙: 원본 문서는 바꾸지 않는다. 초안은 승인 전 확정이 아니며, 승인해도 현행 문서를 자동 교체하지 않는다.
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, HeadingLevel } from 'docx';
import { OPT, kstToday } from '../shared/schema.js';
import { DOC_HINTS } from '../shared/impact.js';
import { allRecords, getRecord, createRecord, updateRecord, addHistory, link, commit, allFilesMeta, getFile, now, cachedUsers } from './store.js';
import { fileText } from './doctext.js';
import { pickRelevant } from './extract.js';
import { aiJson, aiGate, AI_RULES } from './ai3.js';

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const squash = (s) => String(s || '').replace(/\s+/g, '');
const rid = () => Math.random().toString(36).slice(2, 10);
const LOOSEN = /완화|삭제|폐지|낮추|낮게|줄이|축소|생략|면제|간소화/;

export function articleNums(text) {
  return [...new Set([...String(text || '').matchAll(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/g)].map((m) => (m[2] ? `${m[1]}-${m[2]}` : m[1])))];
}
function lawTextOf(lc) {
  const d = lc.data;
  return [d.title, d.articles, d.keyChanges, d.obligations, d.after, d.target].filter(Boolean).join('\n');
}
const lawNameOf = (lc) => getRecord(lc.data.lawId)?.data?.name || '';

// ② 후보 문서 검색(규칙). deepTexts: {regdocId: units} 가 있으면 본문 표현도 확인
export function docCandidates(lc, regdocs, deepTexts = {}) {
  const lawName = squash(lawNameOf(lc));
  const arts = articleNums(lc.data.articles);
  const t = squash(lawTextOf(lc)).toLowerCase();
  const out = [];
  for (const r of regdocs) {
    if (r.deletedAt || r.data.status === '폐지') continue;
    const reasons = [];
    const refHits = (r.data.articleRefs || []).filter((ref) => {
      const s = squash(ref);
      const nums = articleNums(ref);
      return lawName && s.startsWith(lawName) && nums.some((n) => arts.includes(n));
    });
    if (refHits.length) reasons.push(`관련 조문 일치: ${refHits.join(', ')}`);
    const hint = (DOC_HINTS[r.data.docKind] || []).filter((k) => t.includes(squash(k).toLowerCase()));
    if (hint.length) reasons.push(`문서 종류 관련 표현: ${hint.join(', ')}`);
    const kw = (r.data.keywords || []).filter((k) => k && t.includes(squash(k).toLowerCase()));
    if (kw.length) reasons.push(`키워드 일치: ${kw.join(', ')}`);
    const units = deepTexts[r.id];
    if (units?.length) {
      const body = squash(units.map((u) => u.text).join(' '));
      const bodyArts = arts.filter((n) => body.includes(`제${n.replace('-', '조의')}${n.includes('-') ? '' : '조'}`));
      if (lawName && body.includes(lawName) && bodyArts.length) reasons.push(`본문에 해당 법령·조문 표현(제${bodyArts.join('·')}조)`);
    }
    if (reasons.length) out.push({ id: r.id, code: r.code, title: r.data.title, docNo: r.data.docNo, docKind: r.data.docKind, security: r.data.security || '사내 한정', strong: refHits.length > 0, reasons });
  }
  return out.sort((a, b) => b.strong - a.strong || b.reasons.length - a.reasons.length);
}

function currentFile(regdoc) {
  const files = allFilesMeta().filter((f) => f.record_id === regdoc.id);
  if (regdoc.data.currentFileId) { const f = files.find((x) => x.id === Number(regdoc.data.currentFileId)); if (f) return f; }
  return files.sort((a, b) => String(b.uploaded_at || '').localeCompare(String(a.uploaded_at || '')))[0] || null;
}

// ⑦·⑧ AI 결과 검증: 발췌에 실제 있는 위치·인용만 남기고, 사내 강화기준은 완화 권고 차단
export function validateAiRows(aiRows, picked, { stricterText = '' } = {}) {
  const kept = []; let dropped = 0;
  for (const a of aiRows || []) {
    const u = picked[Number(String(a.unit || '').replace(/\D/g, '')) - 1];
    const quote = norm(a.quote);
    if (!u || !quote || !squash(u.text).includes(squash(quote))) { dropped += 1; continue; }
    let judgement = OPT.docJudgement.includes(a.judgement) ? a.judgement : '판단 불가';
    let suggestion = String(a.suggestion || '').slice(0, 1500);
    const stricter = !!a.stricter || judgement === '사내 강화기준(유지)' || (stricterText && squash(stricterText).includes(squash(quote).slice(0, 30)));
    if (stricter) {
      judgement = '사내 강화기준(유지)';
      if (LOOSEN.test(suggestion) || !suggestion) suggestion = '사내 강화기준 유지 — 법령 개정만을 이유로 완화하지 않습니다(변경 여부는 담당자 판단).';
    }
    kept.push({ id: rid(), loc: u.loc || '(위치 정보 없음 — 원문에서 인용문 검색)', docText: quote.slice(0, 1500), lawArticle: String(a.lawArticle || '').slice(0, 200), lawBefore: String(a.lawBefore || '').slice(0, 1500), lawAfter: String(a.lawAfter || '').slice(0, 1500), judgement, obligation: String(a.obligation || '').slice(0, 800), stricter, suggestion, basis: String(a.basis || '').slice(0, 800), needsCheck: String(a.needsCheck || '').slice(0, 800), ai: true, decision: '' });
  }
  return { rows: kept, dropped };
}

export function statusFromRows(rows) {
  if (!rows.length) return '관련 내용 없음(후보)';
  if (rows.some((r) => ['수정 필요 후보', '누락 후보'].includes(r.judgement))) return '개정 필요 후보';
  if (rows.every((r) => r.judgement === '사내 강화기준(유지)')) return '사내 강화기준 유지';
  if (rows.every((r) => r.judgement === '일치(조치 불필요 후보)')) return '관련 내용 없음(후보)';
  return '일부 변경 검토';
}

async function analyzeOne(lc, regdoc, { ai, userId, confirmedLarge = false }) {
  const lawArticle = `${lawNameOf(lc)} ${lc.data.articles || ''}`.trim();
  const base = { title: `[문서 대조] ${regdoc.data.title} ← ${lc.data.title}`.slice(0, 200), lawChangeId: lc.id, regdocId: regdoc.id, effectiveAt: lc.data.effectiveAt || '', priority: lc.data.priority || '일반', analyzedAt: now() };
  const f = currentFile(regdoc);
  if (!f) return { ...base, fileId: null, fileName: '', status: '텍스트 추출 필요', method: '규칙', rows: [], summary: '현행 원본 파일이 등록되지 않았습니다. 사내 문서에 원본 파일을 첨부하세요.', sentChars: 0 };
  let t;
  try { t = await fileText(f.id); } catch (e) { t = { status: '수동 확인 필요', note: e.message, units: [] }; }
  const fb = { ...base, fileId: f.id, fileName: f.original_name };
  if (!t.units?.length) return { ...fb, status: '텍스트 추출 필요', method: '규칙', rows: [], summary: `텍스트를 추출하지 못했습니다(${t.status}${t.note ? `: ${t.note}` : ''}). 변환본(PDF·DOCX 등)을 올리거나 담당자가 직접 확인하세요.`, sentChars: 0 };
  const query = [lc.data.articles, lc.data.title, lc.data.keyChanges, lc.data.after, ...(regdoc.data.keywords || [])].filter(Boolean).join(' ');
  const picked = pickRelevant(t.units, query, { maxChars: 5000 }).slice(0, 12);
  if (!picked.length) return { ...fb, status: '관련 내용 없음(후보)', method: '규칙(발췌)', rows: [], summary: '법령 변경 내용과 겹치는 표현을 문서에서 찾지 못했습니다. 관련 없음으로 단정하지 말고 필요하면 원문을 확인하세요.', sentChars: 0 };
  const ruleRows = picked.map((u) => ({ id: rid(), loc: u.loc || '(위치 정보 없음 — 원문에서 인용문 검색)', docText: u.text.slice(0, 1500), lawArticle, lawBefore: '', lawAfter: '', judgement: '판단 불가', obligation: '', stricter: false, suggestion: '', basis: '법령 변경 내용과 겹치는 표현이 있는 부분(규칙 발췌)', needsCheck: '개정 전후 조문과 직접 대조 필요', ai: false, decision: '' }));
  let why = '';
  if (ai) {
    if ((regdoc.data.security || '') === '민감(AI 전송 안 함)') why = '보안 등급이 "민감"이라 AI로 보내지 않았습니다.';
    else { const g = await aiGate('docimpact'); if (!g.ok) why = g.reason; }
  } else why = 'AI 비교를 요청하지 않았습니다.';
  if (why) return { ...fb, status: '일부 변경 검토', method: '규칙(발췌)', rows: ruleRows, summary: `관련 표현이 있는 ${picked.length}곳을 찾았습니다. ${why} 담당자가 개정 전후 조문과 대조하세요.`, sentChars: 0 };
  const lawPart = [`법령: ${lawArticle}`, lc.data.effectiveAt && `시행일: ${lc.data.effectiveAt}`, lc.data.before && `[개정 전]\n${lc.data.before.slice(0, 2500)}`, lc.data.after && `[개정 후]\n${lc.data.after.slice(0, 2500)}`, lc.data.obligations && `[의무사항 정리(검토 전 초안일 수 있음)]\n${lc.data.obligations.slice(0, 1000)}`].filter(Boolean).join('\n');
  const docPart = picked.map((u, i) => `[U${i + 1}] (${u.loc || '위치 없음'}) ${u.text}`).join('\n');
  const input = `<자료>\n${lawPart}\n\n[사내 문서: ${regdoc.data.docKind || ''} ${regdoc.data.title}]\n${docPart}\n${regdoc.data.stricter ? `\n[담당자가 지정한 사내 강화기준]\n${regdoc.data.stricter.slice(0, 1000)}` : ''}\n</자료>`;
  const system = `당신은 법령 개정 내용과 사내 규정 문서를 대조하는 검토 도우미입니다. 문서 발췌(U번호)마다 개정 법령과 비교해 수정이 필요해 보이는 곳만 찾습니다.\n- quote에는 해당 U 발췌의 문장을 글자 그대로 인용합니다(바꾸거나 요약하지 않음).\n- 법령상 의무(obligation)와 사내가 법령보다 엄격하게 정한 기준(stricter)을 구분합니다. 사내 기준이 법령보다 엄격하면 완화를 권고하지 않습니다.\n- 법령에 새로 생긴 의무가 문서에 없으면 judgement를 '누락 후보'로 하고 가장 관련 있는 U를 지정합니다.\n${AI_RULES}`;
  const schema = `{"rows":[{"unit":"U번호","quote":"발췌 원문 그대로","lawArticle":"관련 조문","lawBefore":"개정 전(자료에 있을 때만)","lawAfter":"개정 후(자료에 있을 때만)","judgement":"${OPT.docJudgement.join('|')}","obligation":"법령상 의무(자료 근거)","stricter":false,"suggestion":"수정 제안","basis":"판단 근거","needsCheck":"담당자 확인 필요사항"}],"summary":"요약"}`;
  const r = await aiJson({ kind: 'docimpact', system, input, schema, confirmedLarge });
  const v = validateAiRows(r.data.rows, picked, { stricterText: regdoc.data.stricter });
  const rows = v.rows.length ? v.rows : ruleRows;
  return { ...fb, status: v.rows.length ? statusFromRows(v.rows) : '일부 변경 검토', method: `AI 비교(${r.model}${r.cached ? ', 재사용' : ''}) + 위치 검증`, rows,
    summary: `[AI 검토 전 초안] ${String(r.data.summary || '').slice(0, 1500)}${v.dropped ? `\n문서에서 확인되지 않은 위치·인용 ${v.dropped}건은 제외했습니다.` : ''}${!v.rows.length ? '\n검증을 통과한 AI 결과가 없어 규칙 발췌만 표시합니다.' : ''}`, sentChars: input.length };
}

// ───────── 초안 ─────────
function tableRowsFrom(imp, lc) {
  return (imp.data.rows || []).filter((r) => r.decision !== '반영 안 함' && ['수정 필요 후보', '누락 후보'].includes(r.judgement))
    .map((r) => ({ id: rid(), gubun: r.loc, current: r.judgement === '누락 후보' ? `(해당 규정 없음) 관련 위치: ${r.docText}` : r.docText, proposed: r.suggestion || '(담당자 작성)', reason: r.basis || r.obligation || '', law: r.lawArticle || `${lawNameOf(lc)} ${lc?.data.articles || ''}`, effectiveAt: lc?.data.effectiveAt || '', opinion: '' }));
}
const DRAFT_GUIDE = {
  '개정 사유서': '개정 배경(법령 개정 내용), 개정 대상 조항, 개정 사유, 시행 예정일을 공문 형식으로 정리',
  개정안: '수정이 필요한 조항별로 개정 후 문안 초안을 제시(현행 문안은 그대로 인용)',
  검토요청서: '관계 부서에 검토를 요청하는 문서: 요청 사항, 검토 기한(담당자 기입란), 첨부 목록',
  '사업장 안내문': '사업장 관리감독자·근로자에게 알릴 변경 사항을 쉬운 말로 1쪽 이내',
  요약본: '경영진·담당자용 5줄 이내 요약과 조치 필요 사항',
  '교육 반영사항': '정기교육·TBM에 반영할 내용(교육 대상, 핵심 메시지 3~5개)',
};
function ruleDraftBody(kind, imp, lc, rd, rows) {
  const head = `※ 검토 전 초안 — 담당자 검토·승인 전에는 확정되지 않으며, 승인해도 현행 원본 문서는 자동으로 바뀌지 않습니다.\n\n대상 문서: ${rd?.data.title || '-'} ${rd?.data.docNo ? `(${rd.data.docNo})` : ''}\n관련 법령: ${lawNameOf(lc)} ${lc?.data.articles || ''}\n법령 변경: ${lc?.data.title || '-'}\n시행일: ${lc?.data.effectiveAt || '확인 필요'}\n`;
  const items = rows.map((r, i) => `${i + 1}. [${r.gubun}] ${r.reason || ''}\n   현행: ${r.current}\n   개정(안): ${r.proposed}`).join('\n');
  return `${head}\n■ ${kind}\n${items || '반영할 항목이 없습니다(담당자 확인 결과 반영 대상 없음).'}\n\n작성일: ${kstToday()}`;
}

async function draftDocx(dr) {
  const rd = dr.data.regdocId ? getRecord(dr.data.regdocId) : null;
  const P = (text, opt = {}) => new Paragraph({ children: [new TextRun({ text: String(text || ''), font: 'Noto Sans KR', ...opt })] });
  const children = [new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: dr.data.title, font: 'Noto Sans KR', bold: true })] }),
    P(`상태: ${dr.data.status}${dr.data.approvedAt ? ` · 승인일 ${dr.data.approvedAt}` : ''} · 대상 문서: ${rd?.data.title || '-'}`, { size: 18, color: '55617A' }),
    P('※ 검토 전 초안입니다. 승인 전에는 확정되지 않으며, 승인해도 현행 원본 문서는 자동으로 바뀌지 않습니다.', { size: 18, color: 'B45309' })];
  const rows = dr.data.table || [];
  if (rows.length) {
    const head = ['구분', '현행', '개정안', '개정 사유', '관련 법령', '시행 예정일', '검토 의견'];
    const cell = (t, b) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(t || ''), font: 'Noto Sans KR', size: 18, bold: !!b })] })] });
    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ tableHeader: true, children: head.map((h) => cell(h, true)) }),
      ...rows.map((r) => new TableRow({ children: [r.gubun, r.current, r.proposed, r.reason, r.law, r.effectiveAt, r.opinion].map((x) => cell(x)) }))] }));
  }
  for (const line of String(dr.data.body || '').split('\n')) children.push(P(line));
  const doc = new Document({ creator: 'Safety Intelligence', title: dr.data.title, sections: [{ properties: { page: { size: { orientation: rows.length ? 'landscape' : 'portrait' } } }, children }] });
  return Packer.toBuffer(doc);
}

export function registerDocImpactRoutes(app, { wrap, requireEditor, requireAdmin }) {
  // ② 후보 문서(규칙). deep=1 이면 이미 추출된 본문도 확인(추출되지 않은 파일은 새로 추출하지 않음)
  app.get('/api/docimpact/candidates/:lawChangeId', requireEditor, wrap(async (req, res) => {
    const lc = getRecord(req.params.lawChangeId);
    if (!lc || lc.type !== 'law_change') return bad(res, '법령 변경사항이 없습니다.', 404);
    const regdocs = allRecords({ type: 'regdoc' });
    const deep = {};
    if (req.query.deep === '1') for (const r of regdocs.slice(0, 40)) { const f = currentFile(r); if (f?.extract?.chars) { try { deep[r.id] = (await fileText(f.id)).units; } catch { /* 건너뜀 */ } } }
    const existing = allRecords({ type: 'docimpact' }).filter((d) => Number(d.data.lawChangeId) === lc.id).map((d) => ({ id: d.id, regdocId: d.data.regdocId, status: d.data.status }));
    res.json({ candidates: docCandidates(lc, regdocs, deep), existing, total: regdocs.length });
  }));

  // ③~⑨ 대조 실행: 선택한 문서마다 검토 레코드 생성·갱신(담당자 판단은 보존)
  app.post('/api/docimpact/run', requireEditor, wrap(async (req, res) => {
    const { lawChangeId, regdocIds = [], ai = false } = req.body || {};
    const lc = getRecord(lawChangeId);
    if (!lc || lc.type !== 'law_change') return bad(res, '법령 변경사항을 선택하세요.');
    const ids = [...new Set(regdocIds.map(Number))].slice(0, 10);
    if (!ids.length) return bad(res, '대조할 사내 문서를 선택하세요(한 번에 최대 10건).');
    const results = [];
    for (const id of ids) {
      const rd = getRecord(id);
      if (!rd || rd.type !== 'regdoc' || rd.deletedAt) { results.push({ regdocId: id, error: '문서가 없습니다.' }); continue; }
      let out;
      try { out = await analyzeOne(lc, rd, { ai: !!ai, userId: req.user.uid, confirmedLarge: req.body?.confirmLarge === true }); } catch (e) { results.push({ regdocId: id, error: e.message, ...(e.needConfirmLarge ? { needConfirmLarge: true, chars: e.chars, max: e.max } : {}) }); continue; }
      const prev = allRecords({ type: 'docimpact' }).find((d) => Number(d.data.lawChangeId) === lc.id && Number(d.data.regdocId) === rd.id);
      if (prev && ['담당자 확인 완료', '개정 반영 완료'].includes(prev.data.status) && Number(prev.data.fileId) === Number(out.fileId)) { results.push({ regdocId: id, id: prev.id, skipped: '담당자 확인 완료 — 같은 파일은 다시 분석하지 않음' }); continue; }
      if (prev) {
        // 같은 위치·인용의 담당자 결정은 유지
        const keep = new Map((prev.data.rows || []).filter((r) => r.decision).map((r) => [`${r.loc}|${squash(r.docText).slice(0, 60)}`, r.decision]));
        out.rows = out.rows.map((r) => ({ ...r, decision: keep.get(`${r.loc}|${squash(r.docText).slice(0, 60)}`) || '' }));
        updateRecord(prev.id, { ...out, reviewNote: prev.data.reviewNote }, { userId: req.user.uid, action: 'docimpact-rerun' });
        results.push({ regdocId: id, id: prev.id, status: out.status, updated: true });
      } else {
        const rec = await createRecord('docimpact', out, { userId: req.user.uid });
        link(rec.id, lc.id); link(rec.id, rd.id);
        results.push({ regdocId: id, id: rec.id, status: out.status, created: true });
      }
      updateRecord(rd.id, { lastAnalyzedAt: kstToday() }, { userId: req.user.uid, noHistory: true });
    }
    await commit();
    res.json({ results });
  }));

  // 위치별 담당자 결정(반영/반영 안 함/추가 확인) — 이력 기록
  app.patch('/api/docimpacts/:id/rows/:rowId', requireEditor, wrap(async (req, res) => {
    const d = getRecord(req.params.id);
    if (!d || d.type !== 'docimpact') return bad(res, '검토 자료가 없습니다.', 404);
    const rows = [...(d.data.rows || [])]; const i = rows.findIndex((r) => r.id === req.params.rowId);
    if (i < 0) return bad(res, '항목이 없습니다.', 404);
    const { decision, suggestion } = req.body || {};
    if (decision !== undefined && !OPT.docDecision.includes(decision)) return bad(res, '결정 값이 올바르지 않습니다.');
    const before = rows[i];
    if (suggestion !== undefined && before.stricter && LOOSEN.test(suggestion) && !req.body?.confirmLoosen) return bad(res, '사내 강화기준 항목에 완화 문구가 있습니다. 의도한 변경이면 확인 후 다시 저장하세요.', 409);
    rows[i] = { ...before, ...(decision !== undefined ? { decision } : {}), ...(suggestion !== undefined ? { suggestion: String(suggestion).slice(0, 1500) } : {}) };
    updateRecord(d.id, { rows }, { userId: req.user.uid, noHistory: true });
    addHistory(d.id, req.user.uid, 'docimpact-row', [{ field: `${before.loc} 결정`, from: before.decision || '', to: rows[i].decision || '' }, ...(suggestion !== undefined ? [{ field: `${before.loc} 수정 제안`, from: before.suggestion, to: rows[i].suggestion }] : [])]);
    await commit();
    res.json({ record: getRecord(d.id) });
  }));

  // ⑩ 초안 작성(신구조문 대비표는 규칙, 그 밖의 문서는 AI 선택)
  app.post('/api/docimpacts/:id/draft', requireEditor, wrap(async (req, res) => {
    const imp = getRecord(req.params.id);
    if (!imp || imp.type !== 'docimpact') return bad(res, '검토 자료가 없습니다.', 404);
    const kind = req.body?.kind;
    if (!OPT.docDraftKinds.includes(kind)) return bad(res, '초안 종류를 선택하세요.');
    if (!['담당자 확인 완료', '개정 필요 후보', '일부 변경 검토', '사내 강화기준 유지'].includes(imp.data.status)) return bad(res, '초안은 분석 결과가 있는 검토에서만 만들 수 있습니다.');
    const lc = getRecord(imp.data.lawChangeId); const rd = getRecord(imp.data.regdocId);
    const rows = tableRowsFrom(imp, lc);
    let body = ruleDraftBody(kind, imp, lc, rd, rows); let ai = null;
    if (kind !== '신구조문 대비표' && req.body?.ai) {
      if (rd?.data.security === '민감(AI 전송 안 함)') return bad(res, '보안 등급이 "민감"인 문서는 AI 초안을 만들 수 없습니다. 규칙 초안을 사용하세요.');
      const system = `당신은 사내 안전보건 문서 개정 업무를 돕는 작성 도우미입니다. 제공된 대조 결과만으로 '${kind}' 초안을 작성합니다(${DRAFT_GUIDE[kind]}). 사내 강화기준은 유지하며 완화하지 않습니다. 날짜·서명·승인자는 빈칸으로 둡니다.\n${AI_RULES}`;
      ai = await aiJson({ kind: 'docdraft', system, input: `<자료>\n${body}\n</자료>`, schema: '{"body":"본문(줄바꿈 포함)"}', confirmedLarge: req.body?.confirmLarge === true });
      body = `※ AI 작성 초안(검토 전) — ${ai.model}\n${String(ai.data.body || '').slice(0, 12000)}\n\n---\n[근거 대조 결과]\n${body}`;
    }
    const dr = await createRecord('docdraft', { title: `[${kind}] ${rd?.data.title || ''}`.slice(0, 200), kind, status: '초안(검토 전)', impactId: imp.id, regdocId: rd?.id || null, body, table: kind === '신구조문 대비표' ? rows : [] }, { userId: req.user.uid });
    link(dr.id, imp.id); if (rd) link(dr.id, rd.id);
    await commit();
    res.json({ record: getRecord(dr.id), ai: !!ai });
  }));

  app.get('/api/docdrafts/:id/docx', requireEditor, wrap(async (req, res) => {
    const dr = getRecord(req.params.id);
    if (!dr || dr.type !== 'docdraft') return bad(res, '초안이 없습니다.', 404);
    const buf = await draftDocx(dr);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${dr.data.kind || '초안'}_${kstToday()}.docx`)}`);
    res.send(buf);
  }));

  // 승인(관리자): 초안 상태만 바꾸며 현행 원본 문서는 바꾸지 않음
  app.post('/api/docdrafts/:id/approve', requireAdmin, wrap(async (req, res) => {
    const dr = getRecord(req.params.id);
    if (!dr || dr.type !== 'docdraft') return bad(res, '초안이 없습니다.', 404);
    const reject = !!req.body?.reject;
    const me = cachedUsers().find((u) => u.uid === req.user.uid);
    updateRecord(dr.id, reject ? { status: '반려' } : { status: '승인', approvedAt: kstToday(), approvedBy: me?.name || '' }, { userId: req.user.uid, action: reject ? 'docdraft-reject' : 'docdraft-approve' });
    await commit();
    res.json({ record: getRecord(dr.id), note: '현행 원본 문서는 바뀌지 않았습니다. 개정본 파일을 사내 문서에 새 버전으로 등록하세요.' });
  }));

  // 새 버전 등록: 이전 원본 파일은 그대로 보존하고 현행 파일 지정만 바꿈
  app.post('/api/regdocs/:id/version', requireEditor, wrap(async (req, res) => {
    const rd = getRecord(req.params.id);
    if (!rd || rd.type !== 'regdoc') return bad(res, '문서가 없습니다.', 404);
    const f = getFile(req.body?.fileId);
    if (!f || f.record_id !== rd.id) return bad(res, '이 문서에 첨부된 파일을 선택하세요.');
    const versions = [...(rd.data.versions || [])];
    if (versions.some((v) => Number(v.fileId) === f.id)) return bad(res, '이미 버전으로 등록된 파일입니다.');
    const v = { fileId: f.id, version: String(req.body?.version || '').slice(0, 50), revisedAt: req.body?.revisedAt || '', note: String(req.body?.note || '').slice(0, 500), by: cachedUsers().find((u) => u.uid === req.user.uid)?.name || '', at: now() };
    versions.push(v);
    const patch = { versions };
    if (req.body?.makeCurrent !== false) Object.assign(patch, { currentFileId: f.id, ...(v.version ? { version: v.version } : {}), ...(v.revisedAt ? { revisedAt: v.revisedAt } : {}) });
    updateRecord(rd.id, patch, { userId: req.user.uid, action: 'regdoc-version' });
    await commit();
    res.json({ record: getRecord(rd.id) });
  }));
}
