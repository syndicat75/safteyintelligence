// 5.5-L 문서 검토·교정 패널(검토 건 상세 화면). 고른 항목만 수정본에 반영하고 원본은 그대로 둔다.
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store.jsx';
import { api, postLarge } from '../api.js';
import { download } from '../util.js';
import { storageUrl } from '../firebase.js';
import RecordList from '../components/RecordList.jsx';
import { PageHead } from '../components/ui.jsx';

const SEV = { '높음': 'red', '보통': 'orange', '낮음': 'outline' };

export function DocReviewPanel({ rec }) {
  const store = useStore();
  const files = store.filesOf(rec.id).filter((f) => !/_수정본_v\d+\./.test(f.original_name));
  const [data, setData] = useState(null);
  const [fileId, setFileId] = useState('');
  const [useAi, setUseAi] = useState(false);
  const [busy, setBusy] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [edited, setEdited] = useState({});
  const [filter, setFilter] = useState('');

  useEffect(() => { api.get(`/api/docreviews/${rec.id}`).then(setData).catch((e) => store.toast(e.message, 'error')); }, [rec.id]); // eslint-disable-line
  const result = data?.result;
  const chosen = fileId || result?.fileId || files[files.length - 1]?.id || '';
  const canFix = result && data.fixable.includes(result.ext);
  const items = useMemo(() => (result?.items || []).filter((i) => !filter || i.category === filter), [result, filter]);
  const categories = [...new Set((result?.items || []).map((i) => i.category))];
  const fixables = items.filter((i) => i.fix);

  const analyze = async () => {
    setBusy('검토 중…');
    try { setData(await postLarge(`/api/docreviews/${rec.id}/analyze`, { fileId: Number(chosen), useAi })); setPicked(new Set()); setEdited({}); setFilter(''); await store.sync(); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const apply = async () => {
    setBusy('수정본 만드는 중…');
    try {
      const r = await api.post(`/api/docreviews/${rec.id}/apply`, { ids: [...picked], replacements: edited });
      setData(r); await store.sync();
      store.toast(`수정본을 만들었습니다: ${r.name} (${r.applied.length}건 반영${r.missed.length ? `, ${r.missed.length}건은 파일에서 찾지 못함` : ''}). 원본은 그대로입니다.`, r.missed.length ? 'warn' : 'ok');
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const report = async () => { try { download(await api.blob('GET', `/api/docreviews/${rec.id}/report`), `${rec.data.title}_검토표.xlsx`); } catch (e) { store.toast(e.message, 'error'); } };
  const getFile = async (id) => { try { const r = await api.get(`/api/files/${id}/url`); const a = document.createElement('a'); a.href = r.url || (await storageUrl(r.path)); a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { store.toast(e.message, 'error'); } };
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (!data) return <div className="card card-b mb-16 small">검토 정보를 불러오는 중…</div>;
  return (
    <div className="mb-16" data-testid="docreview">
      <div className="card card-b mb-8">
        <h3>문서 검토·교정</h3>
        <p className="small muted">아래 '첨부자료' 탭에 문서를 올린 뒤 검토를 실행합니다. 원본은 바꾸지 않고, 고른 항목만 반영한 수정본을 새 파일로 만듭니다. 자막(SRT)은 교육 PPT의 자막 검사를 사용하세요.</p>
        {!files.length ? <div className="notice">검토할 첨부파일이 없습니다. 아래 '첨부자료' 탭에서 DOCX·PPTX·XLSX·HWPX·HWP·PDF·TXT 파일을 올리세요.</div> : store.canEdit && (
          <div className="row">
            <select className="input" data-testid="dr-file" value={chosen} onChange={(e) => setFileId(Number(e.target.value))}>{files.map((f) => <option key={f.id} value={f.id}>{f.original_name}</option>)}</select>
            <label className="small"><input type="checkbox" data-testid="dr-ai" checked={useAi} disabled={String(rec.data.security || '').startsWith('민감') || !data.ai?.ok} onChange={(e) => setUseAi(e.target.checked)} /> AI 초안도 함께(모순·표와 본문 불일치)</label>
            <button className="btn primary" data-testid="dr-run" disabled={!!busy} onClick={analyze}>{busy || (result ? '다시 검토' : '검토 실행')}</button>
          </div>
        )}
        {String(rec.data.security || '').startsWith('민감') ? <div className="small muted">'민감' 문서는 AI로 보내지 않습니다.</div> : !data.ai?.ok && <div className="small muted">AI 사용 불가: {data.ai?.reason} — 규칙 검사는 가능합니다.</div>}
      </div>
      {result && <>
        <div className="notice mb-8" data-testid="dr-summary">{result.fileName} · 발견 {result.items.length}건(높음 {result.items.filter((i) => i.severity === '높음').length}) · {result.ai ? `AI 초안 ${result.ai.added}건 포함${result.ai.dropped ? `, 원문에서 확인되지 않아 버린 ${result.ai.dropped}건` : ''}${result.ai.cut ? ', 긴 문서라 앞부분만 AI 검토' : ''}` : '규칙 검사만(AI 미사용)'}{result.truncated ? ' · 문서가 길어 일부만 읽었습니다' : ''}{result.note ? ` · ${result.note}` : ''}. 자동 검토 결과는 초안이며 담당자 확인이 필요합니다.</div>
        <div className="notice warn mb-8">{data.formatNote[result.ext]}</div>
        <div className="row mb-8">
          <select className="input" data-testid="dr-filter" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">전체 분류</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
          {canFix && store.canEdit && <button className="btn sm" onClick={() => setPicked(new Set([...picked, ...fixables.map((i) => i.id)]))} disabled={!fixables.length}>자동 수정 가능 항목 모두 고르기({fixables.length})</button>}
          {!!picked.size && <button className="btn sm" onClick={() => setPicked(new Set())}>고르기 해제</button>}
          <span className="grow" />
          <button className="btn sm" data-testid="dr-report" onClick={report}>검토표(Excel)</button>
          {canFix && store.canEdit && <button className="btn sm primary" data-testid="dr-apply" disabled={!picked.size || !!busy} onClick={apply}>고른 {picked.size}건으로 수정본 만들기</button>}
        </div>
        {items.length ? <div className="table-wrap card mb-8"><table className="tbl compact"><thead><tr><th>반영</th><th>중요도·분류</th><th>위치</th><th>원본 내용</th><th>발견 문제</th><th>수정 권장 (원본 → 수정)</th><th>이유·근거</th></tr></thead><tbody>
          {items.map((i) => (
            <tr key={i.id} data-testid="dr-item">
              <td>{i.fix && canFix && store.canEdit ? <input type="checkbox" aria-label={`${i.id}번 반영`} checked={picked.has(i.id)} onChange={() => toggle(i.id)} /> : <span className="small muted">직접</span>}</td>
              <td className="small"><span className={`badge ${SEV[i.severity]}`}>{i.severity}</span><br />{i.category}<br /><span className="muted">{i.source}{result.applied.includes(i.id) ? ' · 반영됨' : ''}</span></td>
              <td className="small">{i.loc || '위치 확인 불가'}</td>
              <td className="small">{i.original}</td>
              <td className="small">{i.issue}</td>
              <td className="small">{i.fix ? <><del>{i.fix.find}</del> → <input className="input" aria-label={`${i.id}번 수정안`} value={edited[i.id] ?? i.fix.replace} onChange={(e) => setEdited({ ...edited, [i.id]: e.target.value })} /></> : i.suggestion}</td>
              <td className="small">{i.reason}{i.basis && <><br /><span className="muted">근거: {i.basis}</span></>}</td>
            </tr>
          ))}
        </tbody></table></div> : <div className="notice mb-8">이 방법으로는 고칠 곳을 찾지 못했습니다(문제가 없다는 뜻은 아닙니다).</div>}
        <details className="card card-b mb-8" data-testid="dr-coverage"><summary>이번에 검사한 범위(14개 기준)</summary><table className="tbl compact"><tbody>{result.coverage.map((c) => <tr key={c.name}><th className="small">{c.name}</th><td className="small">{c.how}</td></tr>)}</tbody></table></details>
        {!!result.versions?.length && <div className="card card-b mb-8" data-testid="dr-versions"><h4>수정본</h4>{result.versions.slice().reverse().map((v) => <div key={v.version} className="row small"><span>v{v.version} · {v.name} · {v.count}건 반영 · {new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(v.at))}</span><button className="btn sm" onClick={() => getFile(v.fileId)}>내려받기</button></div>)}</div>}
      </>}
    </div>
  );
}

export function DocReviewsPage() {
  return (
    <div>
      <PageHead crumb="사내 문서" title="AI 문서 검토·교정" desc="기존 업무문서를 올려 맞춤법·날짜·계산·중복·필수항목 등을 검토합니다. 고른 항목만 반영한 수정본을 따로 만들며 원본은 바뀌지 않습니다. '신규 등록' 후 첨부파일을 올리고 검토를 실행하세요." />
      <RecordList type="docreview" allowImport={false} />
    </div>
  );
}
