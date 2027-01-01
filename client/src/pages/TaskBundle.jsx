// 5.5-M 업무 자료함(업무 상세의 '자료함' 탭). 자료를 복사하지 않고 연결된 것을 모아 보여 준다.
import { useEffect, useState } from 'react';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { storageUrl } from '../firebase.js';
import { download, fmtDate, fmtDateTime, bytes, entityPath } from '../util.js';
import { Badge, Spinner } from '../components/ui.jsx';
import { RelatedSuggest } from '../components/Panels.jsx';
import { BUNDLE_SECTIONS, zipBatches } from '@shared/bundle.js';

const ACT = { create: '등록', update: '수정', delete: '삭제', file: '첨부', 'file-delete': '첨부 삭제', link: '연결', restore: '복구' };

export function TaskBundle({ rec, onLink }) {
  const store = useStore();
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [section, setSection] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState('');
  const linkedKey = store.linkedIds(rec.id).join(',');
  const fileKey = store.filesOf(rec.id).length;
  useEffect(() => { api.get(`/api/tasks/${rec.id}/bundle`).then(setData).catch((e) => store.toast(e.message, 'error')); }, [rec.id, rec.updatedAt, linkedKey, fileKey]); // eslint-disable-line
  if (!data) return <Spinner />;

  const word = q.trim().toLowerCase();
  const filesOf = (id) => data.files.filter((f) => f.record_id === id);
  const shown = data.items.filter((i) => (!section || i.section === section) && (!word || [i.code, i.title, i.typeLabel, i.status, ...filesOf(i.id).map((f) => f.original_name)].join(' ').toLowerCase().includes(word)));
  const shownFiles = shown.flatMap((i) => filesOf(i.id));
  const chosen = data.files.filter((f) => picked.has(f.id));
  const toggle = (ids, on) => setPicked((s) => { const n = new Set(s); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return n; });

  const one = async (f) => { const r = await api.get(`/api/files/${f.id}/url`); const a = document.createElement('a'); a.href = r.url || (await storageUrl(r.path)); a.target = '_blank'; a.rel = 'noopener'; a.download = f.original_name; document.body.appendChild(a); a.click(); a.remove(); };
  const zip = async (files) => {
    setBusy('묶는 중…');
    try {
      const { batches, big } = zipBatches(files, data.zipMax);
      const list = batches.length ? batches : [[]];
      for (let i = 0; i < list.length; i++) {
        const b = await api.blob('POST', `/api/tasks/${rec.id}/bundle/zip`, { fileIds: list[i].map((f) => f.id), index: i === 0 });
        download(b, `${rec.code}_자료${list.length > 1 ? `_${i + 1}` : ''}.zip`);
      }
      for (const f of big) await one(f);
      store.toast(`ZIP ${list.length}개를 내려받았습니다.${big.length ? ` 큰 파일 ${big.length}개는 따로 내려받았습니다(팝업 차단 시 개별 '받기' 사용).` : ''}`);
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(''); }
  };

  return (
    <div data-testid="bundle">
      <p className="small muted">이 업무와 연결된 자료(상위·하위 업무 포함)를 모아 봅니다. 자료를 복사하지 않으며, 볼 수 있는 권한이 있는 것만 나옵니다. 본문에 적은 관리번호와 관련 사고사례는 저장할 때 자동으로 연결됩니다.</p>
      <div className="row mb-8">
        <input className="input grow" data-testid="bundle-q" placeholder="자료함에서 검색(관리번호·제목·파일명)" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" data-testid="bundle-section" value={section} onChange={(e) => setSection(e.target.value)}><option value="">전체 구분</option>{BUNDLE_SECTIONS.filter(([k]) => data.items.some((i) => i.section === k)).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
      </div>
      <div className="row mb-8">
        <button className="btn sm primary" data-testid="bundle-all" disabled={!!busy} onClick={() => zip(data.files)}>{busy || `전체 내려받기(파일 ${data.files.length}개 + 자료목록)`}</button>
        <button className="btn sm" data-testid="bundle-zip" disabled={!!busy || !chosen.length} onClick={() => zip(chosen)}>선택 {chosen.length}개 ZIP</button>
        {!!shownFiles.length && <button className="btn sm" onClick={() => toggle(shownFiles.map((f) => f.id), true)}>보이는 파일 모두 선택</button>}
        {!!picked.size && <button className="btn sm" onClick={() => setPicked(new Set())}>선택 해제</button>}
        <span className="grow" />
        {store.canEdit && <button className="btn sm" onClick={onLink}>+ 자료 직접 연결</button>}
      </div>
      {BUNDLE_SECTIONS.map(([key, label]) => {
        const list = shown.filter((i) => i.section === key);
        if (!list.length) return null;
        return (
          <div key={key} className="mb-16"><h4>{label} <span className="muted small">{list.length}</span></h4>
            <div className="card">
              {list.map((i) => (
                <div key={i.id} data-testid="bundle-item" className="card-b" style={{ borderTop: '1px solid var(--border)' }}>
                  <a href={entityPath(i)} onClick={(e) => { e.preventDefault(); navigate(entityPath(i)); }}>{i.title}</a>{' '}
                  {i.stage && <Badge cls={i.stage === '확정본' ? 'green' : 'orange'}>{i.stage}</Badge>}
                  <div className="small muted">{[i.code, i.typeLabel, i.via, i.status, `작성 ${fmtDate(i.createdAt)}`, `수정 ${fmtDate(i.updatedAt)}`].filter(Boolean).join(' · ')}</div>
                  {filesOf(i.id).map((f) => (
                    <div key={f.id} className="row small" style={{ gap: 6 }}>
                      <label style={{ overflowWrap: 'anywhere' }}><input type="checkbox" checked={picked.has(f.id)} onChange={(e) => toggle([f.id], e.target.checked)} /> {f.original_name}</label>
                      <span className="muted">{f.versions > 1 ? `v${f.version}/${f.versions}${f.latest ? ' 최신' : ''} · ` : ''}{bytes(f.size)}</span>
                      <button className="btn xs ghost" onClick={() => one(f).catch((e) => store.toast(e.message, 'error'))}>받기</button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {!shown.length && <p className="small muted">조건에 맞는 자료가 없습니다.</p>}
      {!store.isSiteUser && <RelatedSuggest rec={rec} />}
      <details className="mt-16" data-testid="bundle-history"><summary>업무 진행이력(연결 자료 포함, 최근 {data.history.length}건)</summary>
        <table className="tbl compact"><tbody>{data.history.map((h) => <tr key={`${h.recordId}-${h.id}`}><td className="small nowrap">{fmtDateTime(h.at)}</td><td className="small">{h.code}</td><td className="small">{ACT[h.action] || h.action}</td><td className="small">{h.user_name || '시스템'}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}
