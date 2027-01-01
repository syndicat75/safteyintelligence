// 3-2 사내 문서·규정 영향 분석 화면
// 원칙: 원본 문서는 바꾸지 않음 · AI 결과는 검토 전 초안 · 문서에 없는 위치는 표시하지 않음 · 사내 강화기준 완화 권고 금지
import React, { useEffect, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api, postLarge } from '../api.js';
import { OPT, fmtDate, kstToday, daysBetween, download, titleOf } from '../util.js';
import RecordList from '../components/RecordList.jsx';
import { PageHead, Badge, Link, Empty, DemoBadge, Modal } from '../components/ui.jsx';

import { DOC_FORMATS, FORMAT_LIMIT_MB } from '@shared/docFormats.js';

const CRUMB = '13. 사내 문서·규정 영향 분석';
// 5-P 지원 형식 표(서버 추출 처리와 같은 목록)
function FormatTable() {
  return <details className="card card-b mb-12" data-testid="doc-formats"><summary><b>지원 문서 형식</b> <span className="small muted">— 파일당 최대 {FORMAT_LIMIT_MB}MB</span></summary>
    <div className="table-wrap mt-8"><table className="tbl compact"><thead><tr><th>형식</th><th>처리</th><th>근거 위치 표시</th><th>제한·안내</th></tr></thead>
      <tbody>{DOC_FORMATS.map((f) => <tr key={f.label}><td>{f.label}</td><td><Badge cls={f.status === '자동 추출' ? 'green' : 'orange'}>{f.status}</Badge></td><td>{f.where}</td><td className="small">{f.note || '-'}</td></tr>)}</tbody></table></div>
    <p className="small muted">업로드한 문서 안의 문장은 지시로 실행하지 않고 자료로만 취급합니다. 원본 파일은 수정하지 않습니다.</p></details>;
}
const NEED = ['개정 필요 후보', '일부 변경 검토', '텍스트 추출 필요'];

export function DocNav() {
  const { path, search } = useRoute();
  const items = [['/docs/hub', '현황'], ['/regdocs', '사내 문서 목록'], ['/docs/run', '법령 변경 → 문서 대조'], ['/docimpacts', '영향 검토 목록'], ['/docimpacts?status=' + encodeURIComponent('개정 필요 후보'), '개정 필요 후보'], ['/docdrafts', '개정 초안·승인'], ['/docs/stricter', '사내 강화기준'], ['/docs/extract', '텍스트 추출 현황']];
  const cur = path + (search || '');
  return <div className="row mb-16" style={{ gap: 6 }}>{items.map(([to, l]) => <button key={to} className={`btn xs ${decodeURIComponent(cur) === decodeURIComponent(to) ? 'primary' : ''}`} onClick={() => navigate(to)}>{l}</button>)}</div>;
}

const fileOf = (store, rd) => { const fs = store.filesOf(rd.id); return fs.find((f) => f.id === Number(rd.data.currentFileId)) || [...fs].sort((a, b) => String(b.uploaded_at || '').localeCompare(String(a.uploaded_at || '')))[0] || null; };

export function DocHubPage() {
  const store = useStore();
  const today = kstToday();
  const docs = store.list('regdoc').filter((d) => d.data.status !== '폐지');
  const imps = store.list('docimpact');
  const drafts = store.list('docdraft');
  const noFile = docs.filter((d) => !fileOf(store, d));
  const noText = docs.filter((d) => { const f = fileOf(store, d); return f && (!f.extract || !f.extract.chars); });
  const k = [
    ['사내 문서(사용 중·개정 중)', docs.length, '/regdocs'], ['원본 파일 미등록', noFile.length, '/docs/extract'], ['텍스트 미추출·추출 실패', noText.length, '/docs/extract'],
    ['개정 필요 후보', imps.filter((i) => i.data.status === '개정 필요 후보').length, `/docimpacts?status=${encodeURIComponent('개정 필요 후보')}`],
    ['초안 승인 대기', drafts.filter((d) => ['초안(검토 전)', '검토 중'].includes(d.data.status)).length, '/docdrafts'],
    ['30일 내 정기 검토', docs.filter((d) => d.data.nextReviewAt && d.data.nextReviewAt >= today && daysBetween(today, d.data.nextReviewAt) <= 30).length, '/regdocs'],
  ];
  const changes = store.list('law_change').sort((a, b) => (b.data.promulgatedAt || b.createdAt).localeCompare(a.data.promulgatedAt || a.createdAt)).slice(0, 15);
  return (
    <div>
      <PageHead crumb={CRUMB} title="사내 문서·규정 영향 현황" desc="법령 변경이 사내 규정·절차서·양식에 미치는 영향을 문서 위치(페이지·슬라이드·조항·시트/셀) 단위로 검토합니다. 원본 문서는 바뀌지 않으며, 결과는 담당자 확인 전 후보입니다." />
      <DocNav />
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>{k.map(([l, v, to]) => <button key={l} className="kpi" onClick={() => navigate(to)}><div className="k">{l}</div><div className="v">{v}<small>건</small></div></button>)}</div>
      <div className="card card-b table-wrap"><h3 className="mb-8">최근 법령 변경사항 — 사내 문서 대조</h3>
        {!changes.length ? <Empty>법령 변경사항이 없습니다.</Empty> : <table className="tbl compact"><thead><tr><th>변경사항</th><th>시행일</th><th>문서 검토</th><th /></tr></thead>
          <tbody>{changes.map((c) => { const mine = imps.filter((i) => Number(i.data.lawChangeId) === c.id); return <tr key={c.id}><td><Link to={`/changes/${c.id}`}><DemoBadge rec={c} /> {c.data.title}</Link><div className="small muted">{c.data.articles}</div></td><td>{fmtDate(c.data.effectiveAt) || '-'}</td><td>{mine.length ? mine.map((m) => <div key={m.id}><Badge v={m.data.status} /></div>) : <span className="muted small">미검토</span>}</td><td><button className="btn xs" onClick={() => navigate(`/docs/run?lc=${c.id}`)}>문서 대조</button></td></tr>; })}</tbody></table>}
      </div>
    </div>
  );
}

export function DocRunPage() {
  const store = useStore();
  const { query } = useRoute();
  const [lc, setLc] = useState(query.lc ? Number(query.lc) : '');
  const [deep, setDeep] = useState(false);
  const [data, setData] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [ai, setAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const changes = store.list('law_change').sort((a, b) => (b.data.promulgatedAt || b.createdAt).localeCompare(a.data.promulgatedAt || a.createdAt));
  useEffect(() => {
    setData(null); setRes(null); setSel(new Set());
    if (!lc) return;
    api.get(`/api/docimpact/candidates/${lc}${deep ? '?deep=1' : ''}`).then((r) => { setData(r); setSel(new Set(r.candidates.filter((c) => c.strong).map((c) => c.id))); }).catch((e) => store.toast(e.message, 'error'));
  }, [lc, deep]);
  const run = async () => {
    if (ai && !(await store.confirm('선택한 문서에서 법령 변경과 관련된 부분만 발췌해(개인정보 가림) AI로 비교합니다. 보안 등급 "민감" 문서는 보내지 않습니다. 진행할까요?'))) return;
    setBusy(true);
    try { let r = await api.post('/api/docimpact/run', { lawChangeId: lc, regdocIds: [...sel], ai }); const big = (r.results || []).filter((x) => x.needConfirmLarge); if (big.length && window.confirm(`${big.length}건의 문서가 1회 최대 입력량을 넘습니다(최대 ${Number(big[0].max).toLocaleString()}자).\n앞부분만 잘라 AI로 보내 다시 분석할까요?`)) { const r2 = await api.post('/api/docimpact/run', { lawChangeId: lc, regdocIds: big.map((x) => x.regdocId), ai, confirmLarge: true }); r = { ...r, results: [...r.results.filter((x) => !x.needConfirmLarge), ...r2.results] }; } await store.sync(); setRes(r.results); store.toast('대조를 마쳤습니다. 결과는 담당자 확인 전 후보입니다.'); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const docs = store.list('regdoc');
  return (
    <div>
      <PageHead crumb={CRUMB} title="법령 변경 → 사내 문서 대조" desc="① 법령 변경 선택 → ② 관련 후보 문서 검색 → ③ 현행 원본 텍스트 추출 → ④ 관련 부분 발췌 → ⑤~⑦ 비교·위치 검증 → ⑧ 법령 의무와 사내 강화기준 구분 → ⑨ 검토 결과 저장 → ⑩ 담당자 확인 후 초안" />
      <DocNav />
      <div className="card card-b mb-16 row">
        <select className="input grow" value={lc} onChange={(e) => setLc(Number(e.target.value) || '')}><option value="">법령 변경사항 선택</option>{changes.map((c) => <option key={c.id} value={c.id}>{c.demo ? '[DEMO] ' : ''}{c.data.title} {c.data.effectiveAt ? `(시행 ${c.data.effectiveAt})` : ''}</option>)}</select>
        <label className="check small"><input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> 추출된 본문도 검색</label>
      </div>
      {lc && !data && <div className="muted">후보 문서를 찾는 중…</div>}
      {data && <div className="card card-b mb-16">
        <div className="row mb-8"><h3 className="grow">후보 문서 {data.candidates.length}건 <span className="small muted">(전체 사내 문서 {data.total}건 중)</span></h3>
          <button className="btn xs" onClick={() => setSel(new Set(docs.filter((d) => d.data.status !== '폐지').map((d) => d.id).slice(0, 10)))}>후보 외 문서 직접 선택…</button></div>
        {!data.candidates.length && <div className="notice info mb-8">조문·문서 종류·키워드가 일치하는 문서가 없습니다. 사내 문서에 '관련 법령·조문'과 '검색 키워드'를 등록하면 더 정확히 찾습니다.</div>}
        <table className="tbl compact"><thead><tr><th className="chk" /><th>문서</th><th>종류</th><th>보안 등급</th><th>후보 근거</th></tr></thead>
          <tbody>{[...data.candidates, ...docs.filter((d) => sel.has(d.id) && !data.candidates.some((c) => c.id === d.id)).map((d) => ({ id: d.id, title: d.data.title, docKind: d.data.docKind, security: d.data.security, reasons: ['담당자 직접 선택'] }))].map((c) => (
            <tr key={c.id}><td className="chk"><input type="checkbox" checked={sel.has(c.id)} onChange={() => { const n = new Set(sel); n.has(c.id) ? n.delete(c.id) : n.add(c.id); setSel(n); }} /></td>
              <td><Link to={`/regdocs/${c.id}`}>{c.title}</Link> {c.docNo && <span className="small muted">{c.docNo}</span>}</td><td>{c.docKind}</td><td>{c.security === '민감(AI 전송 안 함)' ? <Badge cls="red">민감</Badge> : c.security}</td><td className="small">{c.reasons.join(' / ')}</td></tr>))}</tbody></table>
        {data.existing.length > 0 && <div className="small muted mt-8">이미 검토한 문서 {data.existing.length}건 — 다시 실행하면 결과를 갱신하고 담당자 결정은 유지합니다(담당자 확인 완료 건은 같은 파일이면 건너뜀).</div>}
        {store.canEdit && <div className="row mt-8"><label className="check small"><input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} /> AI 비교 사용(관련 부분 발췌만 전송, 무료 한도 내)</label><span className="grow" /><button className="btn primary" disabled={!sel.size || busy || sel.size > 10} onClick={run}>{busy ? '대조 중…' : `선택 ${sel.size}건 대조`}</button></div>}
      </div>}
      {res && <div className="card card-b"><h3 className="mb-8">결과</h3>{res.map((r) => <div key={r.regdocId} className="mb-4">{titleOf(store.get(r.regdocId) || { type: 'regdoc', data: {} })}: {r.error ? <Badge cls="red">{r.error}</Badge> : r.skipped ? <span className="muted small">{r.skipped}</span> : <><Badge v={r.status} /> <Link to={`/docimpacts/${r.id}`}>검토 열기 →</Link></>}</div>)}</div>}
    </div>
  );
}

export function DocImpactsPage() {
  return (
    <div>
      <PageHead crumb={CRUMB} title="문서 영향 검토 목록" desc="법령 변경별·문서별 검토 결과입니다. 상태는 담당자가 확인 후 '담당자 확인 완료'로 바꿉니다." />
      <DocNav />
      <RecordList type="docimpact" columns={['title', 'regdocId', 'status', 'effectiveAt']} defaultSort="updatedAt" allowImport={false} />
    </div>
  );
}
export function DocDraftsPage() {
  return (
    <div>
      <PageHead crumb={CRUMB} title="개정 초안·승인" desc="신구조문 대비표·개정 사유서·개정안·검토요청서·사업장 안내문·요약본·교육 반영사항 초안입니다. 승인 전에는 확정되지 않으며, 승인해도 현행 원본 문서는 자동으로 바뀌지 않습니다." />
      <DocNav />
      <RecordList type="docdraft" columns={['title', 'kind', 'status', 'regdocId']} defaultSort="updatedAt" allowImport={false} />
    </div>
  );
}
export function StricterPage() {
  const store = useStore();
  const docs = store.list('regdoc').filter((d) => (d.data.stricter || '').trim());
  const rows = store.list('docimpact').flatMap((i) => (i.data.rows || []).filter((r) => r.stricter).map((r) => ({ r, i })));
  return (
    <div>
      <PageHead crumb={CRUMB} title="사내 강화기준" desc="법령보다 엄격하게 운영하는 사내 기준입니다. 법령 개정 비교에서 완화 권고 대상에서 제외되며, 변경은 담당자가 판단합니다." />
      <DocNav />
      <div className="card card-b mb-16"><h3 className="mb-8">문서에 지정된 강화기준 ({docs.length})</h3>{!docs.length ? <Empty>지정된 강화기준이 없습니다. 사내 문서 수정 화면의 '사내 강화기준'에 입력하세요.</Empty> : docs.map((d) => <div key={d.id} className="mb-8"><Link to={`/regdocs/${d.id}`}>{d.data.title}</Link><div className="pre small">{d.data.stricter}</div></div>)}</div>
      <div className="card card-b table-wrap"><h3 className="mb-8">대조 결과에서 강화기준으로 분류된 위치 ({rows.length})</h3>{!rows.length ? <Empty>없습니다.</Empty> : <table className="tbl compact"><thead><tr><th>문서·위치</th><th>문서 내용</th><th>관련 법령</th><th>검토</th></tr></thead><tbody>{rows.map(({ r, i }) => <tr key={i.id + r.id}><td>{titleOf(store.get(i.data.regdocId) || { type: 'regdoc', data: {} })}<div className="small muted">{r.loc}</div></td><td className="small">{r.docText}</td><td className="small">{r.lawArticle}</td><td><Link to={`/docimpacts/${i.id}`}>열기</Link></td></tr>)}</tbody></table>}</div>
    </div>
  );
}
export function ExtractPage() {
  const store = useStore();
  const [busy, setBusy] = useState(0);
  const docs = store.list('regdoc').filter((d) => d.data.status !== '폐지');
  const ext = async (f) => { setBusy(f.id); try { const r = await api.post(`/api/files/${f.id}/extract`, {}); await store.sync(); store.toast(`추출 결과: ${r.status}`); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(0); } };
  return (
    <div>
      <PageHead crumb={CRUMB} title="텍스트 추출 현황" desc="PDF·DOCX·PPTX·XLSX·HWP·HWPX·TXT는 서버에서 텍스트를 추출합니다. 스캔 이미지(JPG·PNG, 텍스트 없는 PDF)는 'OCR 필요', 구형 DOC·PPT·XLS는 '변환 필요'로 표시됩니다(유료 OCR 미사용). 추출 본문은 별도 저장소에 보관되며 원본 파일은 바뀌지 않습니다." />
      <DocNav />
      <FormatTable />
      <div className="card card-b table-wrap"><table className="tbl compact"><thead><tr><th>문서</th><th>현행 원본 파일</th><th>추출 상태</th><th>방식·분량</th><th /></tr></thead>
        <tbody>{docs.map((d) => { const f = fileOf(store, d); return <tr key={d.id}><td><Link to={`/regdocs/${d.id}`}>{d.data.title}</Link></td><td>{f ? f.original_name : <Badge cls="gray">원본 미등록</Badge>}</td><td>{f ? (f.extract ? <Badge v={f.extract.status} /> : <span className="muted small">미추출</span>) : '-'}</td><td className="small muted">{f?.extract ? `${f.extract.method || ''} · ${(f.extract.chars || 0).toLocaleString()}자 ${f.extract.note || ''}` : ''}</td><td>{f && store.canEdit && <button className="btn xs" disabled={busy === f.id} onClick={() => ext(f)}>{f.extract ? '다시 추출' : '추출'}</button>}</td></tr>; })}
          {!docs.length && <tr><td colSpan={5} className="muted">등록된 사내 문서가 없습니다.</td></tr>}</tbody></table></div>
    </div>
  );
}

// ═════════ 상세 패널 ═════════
export function RegdocPanel({ rec }) {
  const store = useStore();
  const files = store.filesOf(rec.id);
  const cur = fileOf(store, rec);
  const vers = rec.data.versions || [];
  const [f, setF] = useState({ fileId: '', version: '', revisedAt: kstToday(), note: '' });
  const imps = store.list('docimpact').filter((i) => Number(i.data.regdocId) === rec.id);
  const add = async () => { try { const r = await api.post(`/api/regdocs/${rec.id}/version`, { ...f, fileId: Number(f.fileId) }); store.patchRecord(r.record); setF({ ...f, fileId: '', version: '', note: '' }); store.toast('새 버전을 등록했습니다. 이전 원본은 그대로 보관됩니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  const unversioned = files.filter((x) => !vers.some((v) => Number(v.fileId) === x.id));
  return (
    <div className="card card-b mb-16">
      <div className="grid g3 mb-8">
        <div><div className="small muted">현행 원본 파일</div>{cur ? <><b>{cur.original_name}</b> {cur.extract && <Badge v={cur.extract.status} />}</> : <span className="muted">첨부자료 탭에서 원본을 올리세요</span>}</div>
        <div><div className="small muted">보안 등급</div>{rec.data.security === '민감(AI 전송 안 함)' ? <Badge cls="red">민감 — AI 전송 안 함</Badge> : rec.data.security || '사내 한정'}</div>
        <div><div className="small muted">영향 검토</div>{imps.length ? imps.map((i) => <div key={i.id}><Link to={`/docimpacts/${i.id}`}><Badge v={i.data.status} /> {titleOf(store.get(i.data.lawChangeId) || { type: 'law_change', data: {} })}</Link></div>) : <span className="muted small">없음</span>}</div>
      </div>
      <h3 className="mb-8">버전 이력 <span className="small muted">— 원본 파일은 삭제·덮어쓰지 않고 버전별로 보관합니다.</span></h3>
      {vers.length ? <table className="tbl compact mb-8"><thead><tr><th>버전</th><th>개정일</th><th>파일</th><th>메모</th><th>등록</th></tr></thead><tbody>{[...vers].reverse().map((v) => <tr key={v.fileId}><td>{v.version || '-'} {Number(v.fileId) === Number(rec.data.currentFileId) && <Badge cls="green">현행</Badge>}</td><td>{fmtDate(v.revisedAt)}</td><td>{files.find((x) => x.id === Number(v.fileId))?.original_name || `파일 ${v.fileId}`}</td><td className="small">{v.note}</td><td className="small muted">{v.by} {String(v.at || '').slice(0, 10)}</td></tr>)}</tbody></table> : <div className="muted small mb-8">등록된 버전이 없습니다.</div>}
      {store.canEdit && unversioned.length > 0 && <div className="row">
        <select className="input" style={{ maxWidth: 260 }} value={f.fileId} onChange={(e) => setF({ ...f, fileId: e.target.value })}><option value="">첨부 파일 선택</option>{unversioned.map((x) => <option key={x.id} value={x.id}>{x.original_name}</option>)}</select>
        <input className="input" style={{ width: 110 }} placeholder="버전(예: 3차)" value={f.version} onChange={(e) => setF({ ...f, version: e.target.value })} />
        <input className="input" style={{ width: 150 }} type="date" value={f.revisedAt} onChange={(e) => setF({ ...f, revisedAt: e.target.value })} />
        <input className="input grow" placeholder="개정 내용 메모" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        <button className="btn" disabled={!f.fileId} onClick={add}>현행 버전으로 등록</button></div>}
    </div>
  );
}

export function DocImpactPanel({ rec }) {
  const store = useStore();
  const rows = rec.data.rows || [];
  const [kind, setKind] = useState('신구조문 대비표');
  const [useAi, setUseAi] = useState(false);
  const [edit, setEdit] = useState(null);
  const lc = store.get(rec.data.lawChangeId); const rd = store.get(rec.data.regdocId);
  const setRow = async (r, body) => {
    try { const x = await api.patch(`/api/docimpacts/${rec.id}/rows/${r.id}`, body); store.patchRecord(x.record); return true; } catch (e) {
      if (e.status === 409 && (await store.confirm(`${e.message}\n그래도 저장할까요?`))) { const x = await api.patch(`/api/docimpacts/${rec.id}/rows/${r.id}`, { ...body, confirmLoosen: true }); store.patchRecord(x.record); return true; }
      store.toast(e.message, 'error'); return false;
    }
  };
  const confirmDone = async () => { try { const x = await api.patch(`/api/records/${rec.id}`, { data: { status: '담당자 확인 완료', reviewedAt: kstToday() } }); store.patchRecord(x.record); store.toast('담당자 확인 완료로 바꿨습니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  const draft = async () => { try { const x = await postLarge(`/api/docimpacts/${rec.id}/draft`, { kind, ai: useAi }); await store.sync(); navigate(`/docdrafts/${x.record.id}`); } catch (e) { store.toast(e.message, 'error'); } };
  const JC = { '수정 필요 후보': 'orange', '누락 후보': 'red', '사내 강화기준(유지)': 'blue', '일치(조치 불필요 후보)': 'green', '판단 불가': 'gray' };
  return (
    <div className="mb-16">
      <div className="notice warn mb-8">검토 전 후보입니다. 위치·인용은 추출된 문서 텍스트에 실제로 있는 것만 표시합니다. 원본 문서는 바뀌지 않습니다. {rec.data.method && <span className="small">· 방식: {rec.data.method}{rec.data.sentChars ? ` · AI 전송 ${rec.data.sentChars.toLocaleString()}자` : ''}</span>}</div>
      <div className="grid g3 mb-8">
        <div className="card card-b"><div className="small muted">법령 변경</div>{lc ? <Link to={`/changes/${lc.id}`}>{lc.data.title}</Link> : '-'}<div className="small">시행일 {fmtDate(rec.data.effectiveAt) || '확인 필요'}</div></div>
        <div className="card card-b"><div className="small muted">사내 문서</div>{rd ? <Link to={`/regdocs/${rd.id}`}>{rd.data.title}</Link> : '-'}<div className="small muted">{rec.data.fileName}</div></div>
        <div className="card card-b"><div className="small muted">검토 상태</div><Badge v={rec.data.status} />{store.canEdit && !['담당자 확인 완료', '개정 반영 완료'].includes(rec.data.status) && <div className="mt-8"><button className="btn xs" onClick={confirmDone}>담당자 확인 완료</button></div>}</div>
      </div>
      {rec.data.summary && <div className="card card-b mb-8 pre small">{rec.data.summary}</div>}
      <div className="table-wrap card mb-8"><table className="tbl compact">
        <thead><tr><th>위치</th><th>현행 문서 내용</th><th>관련 법령(개정 전→후)</th><th>판단</th><th>법령상 의무</th><th>수정 제안·근거</th><th>담당자 확인 필요</th><th>결정</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}>
          <td className="small nowrap">{r.loc}{r.ai && <div><Badge cls="outline">AI</Badge></div>}</td>
          <td className="small" style={{ minWidth: 200 }}>{r.docText}</td>
          <td className="small" style={{ minWidth: 160 }}>{r.lawArticle}{r.lawBefore && <div className="muted">전: {r.lawBefore}</div>}{r.lawAfter && <div>후: {r.lawAfter}</div>}</td>
          <td><Badge cls={JC[r.judgement] || 'gray'}>{r.judgement}</Badge>{r.stricter && <div className="small muted">사내 강화기준</div>}</td>
          <td className="small">{r.obligation}</td>
          <td className="small" style={{ minWidth: 180 }}>{r.suggestion}{r.basis && <div className="muted">근거: {r.basis}</div>}{store.canEdit && <div><button className="btn xs" onClick={() => setEdit(r)}>제안 수정</button></div>}</td>
          <td className="small">{r.needsCheck}</td>
          <td>{store.canEdit ? <select className="input" style={{ minWidth: 100 }} value={r.decision || ''} onChange={(e) => setRow(r, { decision: e.target.value })}>{OPT.docDecision.map((o) => <option key={o} value={o}>{o || '미결정'}</option>)}</select> : r.decision || '-'}</td>
        </tr>)}{!rows.length && <tr><td colSpan={8} className="muted">비교할 위치가 없습니다.</td></tr>}</tbody></table></div>
      {store.canEdit && rows.length > 0 && <div className="card card-b row">
        <span className="small muted">초안 작성 — '반영 안 함'으로 결정한 위치는 제외됩니다.</span><span className="grow" />
        <select className="input" style={{ maxWidth: 180 }} value={kind} onChange={(e) => setKind(e.target.value)}>{OPT.docDraftKinds.map((k) => <option key={k}>{k}</option>)}</select>
        {kind !== '신구조문 대비표' && <label className="check small"><input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} /> AI 문안 작성</label>}
        <button className="btn primary" onClick={draft}>초안 만들기</button>
      </div>}
      {edit && <SuggestModal r={edit} onClose={() => setEdit(null)} onSave={async (v) => { if (await setRow(edit, { suggestion: v })) setEdit(null); }} />}
    </div>
  );
}
function SuggestModal({ r, onClose, onSave }) {
  const [v, setV] = useState(r.suggestion || '');
  return <Modal title={`수정 제안 — ${r.loc}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" onClick={() => onSave(v)}>저장(이력 기록)</button></>}>
    <div className="small muted mb-8 pre">{r.docText}</div>{r.stricter && <div className="notice info mb-8">사내 강화기준으로 분류된 위치입니다. 법령 개정만을 이유로 완화하지 않습니다.</div>}
    <textarea className="input" rows={6} value={v} onChange={(e) => setV(e.target.value)} /></Modal>;
}

export function DocDraftPanel({ rec }) {
  const store = useStore();
  const t = rec.data.table || [];
  const docx = async () => { try { download(await api.blob('GET', `/api/docdrafts/${rec.id}/docx`), `${rec.data.kind || '초안'}_${kstToday()}.docx`); } catch (e) { store.toast(e.message, 'error'); } };
  const approve = async (reject) => {
    if (!(await store.confirm(reject ? '이 초안을 반려할까요?' : '이 초안을 승인할까요?\n승인해도 현행 원본 문서는 자동으로 바뀌지 않습니다. 개정본 파일은 사내 문서에 새 버전으로 등록하세요.'))) return;
    try { const r = await api.post(`/api/docdrafts/${rec.id}/approve`, { reject }); store.patchRecord(r.record); store.toast(reject ? '반려했습니다.' : r.note); } catch (e) { store.toast(e.message, 'error'); }
  };
  return (
    <div className="mb-16">
      <div className="notice warn mb-8">{rec.data.status === '승인' ? `승인된 초안(${rec.data.approvedAt}) — 현행 원본 문서는 자동으로 바뀌지 않았습니다.` : '검토 전 초안 — 승인 전에는 확정되지 않습니다.'}</div>
      <div className="row mb-8"><button className="btn sm" onClick={docx}>Word(DOCX) 내려받기</button><button className="btn sm" onClick={() => { navigator.clipboard?.writeText(rec.data.body || ''); store.toast('본문을 복사했습니다.'); }}>본문 복사</button>
        {store.isAdmin && !['승인', '폐기'].includes(rec.data.status) && <><span className="grow" /><button className="btn sm" onClick={() => approve(true)}>반려</button><button className="btn sm primary" onClick={() => approve(false)}>승인</button></>}</div>
      {t.length > 0 && <div className="table-wrap card mb-8"><table className="tbl compact"><thead><tr><th>구분</th><th>현행</th><th>개정안</th><th>개정 사유</th><th>관련 법령</th><th>시행 예정일</th><th>검토 의견</th></tr></thead><tbody>{t.map((r) => <tr key={r.id}><td className="small">{r.gubun}</td><td className="small">{r.current}</td><td className="small">{r.proposed}</td><td className="small">{r.reason}</td><td className="small">{r.law}</td><td className="small">{r.effectiveAt}</td><td className="small">{r.opinion}</td></tr>)}</tbody></table></div>}
    </div>
  );
}

export function LawDocLink({ rec }) {
  const store = useStore();
  const imps = store.list('docimpact').filter((i) => Number(i.data.lawChangeId) === rec.id);
  return <div className="card card-b mb-16 row"><span className="small muted">사내 문서 영향</span>{imps.length ? imps.map((i) => <Link key={i.id} to={`/docimpacts/${i.id}`}><Badge v={i.data.status} /> {titleOf(store.get(i.data.regdocId) || { type: 'regdoc', data: {} })}</Link>) : <span className="small muted">검토한 문서 없음</span>}<span className="grow" />{store.canEdit && <button className="btn xs" onClick={() => navigate(`/docs/run?lc=${rec.id}`)}>사내 문서 대조</button>}</div>;
}
