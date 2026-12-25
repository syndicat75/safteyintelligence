import { rememberList } from '../ux.js';
import React, { useMemo, useState, useEffect } from 'react';
import { nextEffective, ENTITIES, OPT, titleOf, fmtDate, isOverdue, taskProgress, checklistRate, kstToday, weekStart, kstDate, recordText, matchQuery, download, dday, daysBetween } from '../util.js';
import { useStore, navigate, setQuery, useRoute } from '../store.jsx';
import { api } from '../api.js';
import { Badge, DemoBadge, Empty, Pager, Star, Progress, Hl, Modal } from './ui.jsx';

const DONE_CONTENT = ['제작 완료', '배포 완료', '보류'];

// URL 쿼리 기반의 공통 특수 필터
export function specialMatch(rec, q, today = kstToday()) {
  const d = rec.data;
  if (q.fav === '1' && !d.favorite) return false;
  if (q.since === 'week' && kstDate(rec.createdAt) < weekStart(today)) return false;
  if (q.since === 'month' && kstDate(rec.createdAt).slice(0, 7) !== today.slice(0, 7)) return false;
  if (q.important === '1' && !['긴급', '중요'].includes(d.priority)) return false;
  if (q.unreviewed === '1' && !['신규 등록', '검토 예정'].includes(d.reviewStatus)) return false;
  if (q.overdue === '1' && !isOverdue(rec, today)) return false;
  if (q.open === '1' && rec.type === 'task' && ['완료', '보류', '해당 없음'].includes(d.status)) return false;
  if (q.active === '1' && rec.type === 'content' && (DONE_CONTENT.includes(d.status) || d.status === '주제 발굴')) return false;
  if (q.upcoming === '1' && !nextEffective(rec, today)) return false;
  if (q.demo === '1' && !rec.demo) return false;
  if (q.real === '1' && rec.demo) return false;
  // 재해사례 정리용: 발생 시점 없음(발생일·발생 연월 모두 없음), 날짜 없음(게시일도 없음), 유형 후보만 있음
  if (q.notime === '1' && (d.occurredAt || /^\d{4}-\d{2}$/.test(d.occurredMonth || ''))) return false;
  if (q.nodate === '1' && (d.occurredAt || /^\d{4}-\d{2}$/.test(d.occurredMonth || '') || d.disclosedAt)) return false;
  if (q.typehint === '1' && !(d.accidentTypeHint && (!d.accidentType || d.accidentType === '미확인'))) return false;
  if (q.from && kstDate(rec.createdAt) < q.from) return false;
  if (q.to && kstDate(rec.createdAt) > q.to) return false;
  return true;
}

export function fieldMatch(rec, key, val, store) {
  const f = ENTITIES[rec.type].fields.find((x) => x.key === key);
  if (!f) return true;
  const v = rec.data[key];
  if (f.type === 'bool') return val === '1' ? !!v : !v;
  if (f.type === 'sites') return (v || []).map(String).includes(String(val));
  if (Array.isArray(v)) return v.includes(val);
  if (f.type === 'site' || f.type === 'user' || f.type === 'ref') return String(v || '') === String(val);
  return (v || '') === val;
}

export function CellValue({ rec, f, q }) {
  const store = useStore();
  const v = rec.data[f.key];
  switch (f.type) {
    case 'select':
      if (!v) return <span className="muted">-</span>;
      return <Badge v={v} />;
    case 'sites': {
      const names = (v || []).map((id) => store.get(id)?.data.name).filter(Boolean);
      return names.length ? <span className="row" style={{ gap: 3 }}>{names.slice(0, 3).map((x) => <span key={x} className="badge outline">{x}</span>)}{names.length > 3 && <span className="small muted">+{names.length - 3}</span>}</span> : <span className="muted">{f.key === 'sites' && rec.type === 'regdoc' ? '전사 공통' : '-'}</span>;
    }
    case 'users': { const names = (v || []).map((id) => store.userName(id) || '(알 수 없는 계정)'); return names.length ? names.join(', ') : <span className="muted">-</span>; }
    case 'multi': case 'tags': case 'taxonomy': case 'mref':
      if (f.type === 'mref' && !(v || []).length) return <span className="muted">미등록</span>;
      return <span className="row" style={{ gap: 3 }}>{(v || []).slice(0, 3).map((x) => <span key={x} className="badge outline">{x}</span>)}{(v || []).length > 3 && <span className="small muted">+{v.length - 3}</span>}</span>;
    case 'date': {
      const warn = rec.type === 'task' && f.key === 'dueAt' && isOverdue(rec);
      if (!v) return <span className="muted">-</span>;
      const upcoming = v >= kstToday() && daysBetween(kstToday(), v) <= 30 && ['effectiveAt', 'dueAt', 'auditAt', 'validUntil'].includes(f.key);
      return <span className="nowrap">{fmtDate(v)}{warn && <> <Badge cls="red">기한 초과</Badge></>}{upcoming && !warn && <span className="small" style={{ color: 'var(--orange)', marginLeft: 4 }}>{dday(v)}</span>}</span>;
    }
    case 'bool': return v ? <Badge cls="blue">예</Badge> : <span className="muted">-</span>;
    case 'user': return store.userName(v) || <span className="muted">-</span>;
    case 'site': return store.get(v)?.data.name || <span className="muted">-</span>;
    case 'ref': { const r = store.get(v); return r ? <a href={`/${ENTITIES[r.type].path}/${r.id}`} onClick={(e) => { e.preventDefault(); navigate(`/${ENTITIES[r.type].path}/${r.id}`); }}>{titleOf(r)}</a> : <span className="muted">-</span>; }
    case 'number':
      if (f.key === 'progress') return <div style={{ minWidth: 110 }}><Progress value={taskProgress(rec.data)} cls={rec.data.status === '완료' ? 'green' : ''} /></div>;
      return v ?? '';
    case 'url': return v ? <a href={v} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>원문 ↗</a> : '';
    default: return <Hl text={String(v || '')} q={q} />;
  }
}

function ImportModal({ type, onClose }) {
  const store = useStore();
  const [rows, setRows] = useState(null);
  const [unknown, setUnknown] = useState([]);
  const [busy, setBusy] = useState(false);
  const [skip, setSkip] = useState(true);
  async function parse(file) {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append('type', type); fd.append('file', file);
      const r = await api.post('/api/import/parse', fd);
      setRows(r.rows); setUnknown(r.unknown);
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  async function commit() {
    setBusy(true);
    try {
      const ok = rows.filter((x) => x.action !== 'error');
      const r = await api.post('/api/records/bulk-upsert', { type, rows: ok.map((x) => ({ data: x.data, id: x.id || undefined })), skipDuplicates: skip });
      store.toast(`${r.created}건 등록${r.updated ? `, ${r.updated}건 수정` : ''}${r.skipped.length ? `, 중복 ${r.skipped.length}건 제외` : ''}${r.errors.length ? `, 오류 ${r.errors.length}건` : ''}${rows.length - ok.length ? `, 검증 오류로 ${rows.length - ok.length}행 제외` : ''}`, r.errors.length ? 'warn' : 'ok');
      if (r.errors.length) await store.confirm(r.errors.join('\n'), { title: '등록되지 않은 행' });
      await store.sync();
      onClose();
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const tk = ENTITIES[type].titleKey;
  return (
    <Modal title={`${ENTITIES[type].label} 엑셀 일괄 등록`} onClose={onClose} size="lg"
      footer={rows && <><label className="check" style={{ marginRight: 'auto' }}><input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} /> 중복 의심 행은 제외</label><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={busy || !rows.some((x) => x.action !== 'error')} onClick={commit}>{rows.filter((x) => x.action === 'create').length}건 등록 · {rows.filter((x) => x.action === 'update').length}건 수정</button></>}>
      <ol style={{ paddingLeft: 18, marginTop: 0 }}>
        <li><button className="btn sm" onClick={async () => download(await api.blob('GET', `/api/import/template?type=${type}`), `${ENTITIES[type].label}_등록양식.xlsx`)}>등록 양식 다운로드</button> — 첫 행의 항목명을 유지하고 작성하세요. '관리번호' 열을 비우면 신규 등록, 기존 관리번호를 넣으면 해당 자료를 수정합니다. (내보내기 파일도 그대로 가져올 수 있습니다)</li>
        <li className="mt-8">작성한 xlsx 또는 csv 파일 선택: <input type="file" accept=".xlsx,.csv" onChange={(e) => e.target.files[0] && parse(e.target.files[0])} /></li>
      </ol>
      {busy && <p className="muted">처리 중…</p>}
      {unknown.length > 0 && <div className="notice warn mb-8">인식하지 못한 열(무시됨): {unknown.join(', ')}</div>}
      {rows && (
        <div className="table-wrap card" style={{ maxHeight: 380 }}>
          <table className="tbl compact"><thead><tr><th>#</th><th>{ENTITIES[type].fields.find((f) => f.key === tk)?.label || '제목'}</th><th>처리</th><th>중복 검사</th><th>검증 결과</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i} style={r.action === 'error' ? { background: 'var(--red-bg, #fdecec)' } : undefined}><td>{i + 1}</td><td>{r.data[tk] || <span style={{ color: 'var(--red)' }}>미입력</span>}</td>
              <td>{r.action === 'error' ? <Badge cls="red">오류 — 제외</Badge> : r.action === 'update' ? <Badge cls="blue">수정(관리번호)</Badge> : <Badge cls="green">신규</Badge>}</td>
              <td>{r.duplicates?.length ? <Badge cls="orange">{r.duplicates[0].reason}: {r.duplicates[0].code}</Badge> : <span className="muted small">없음</span>}</td>
              <td className="small">{(r.errors || []).map((e) => <div key={e} style={{ color: 'var(--red)' }}>{e}</div>)}{(r.warnings || []).map((e) => <div key={e} style={{ color: 'var(--orange)' }}>{e}</div>)}{!(r.errors || []).length && !(r.warnings || []).length && <span className="muted">정상</span>}</td></tr>)}</tbody></table>
        </div>
      )}
    </Modal>
  );
}

function BulkModal({ type, ids, onClose }) {
  const store = useStore();
  const fields = ENTITIES[type].fields.filter((f) => ['select', 'multi', 'taxonomy', 'tags', 'bool', 'user', 'date', 'mref'].includes(f.type) && !f.hidden && !f.optionsBy);
  const [key, setKey] = useState(fields[0]?.key);
  const [val, setVal] = useState('');
  const [mode, setMode] = useState('set');
  const f = fields.find((x) => x.key === key);
  const isArr = ['multi', 'taxonomy', 'tags', 'mref'].includes(f?.type);
  const opts = f?.type === 'mref' ? store.list(f.refType).map((r) => r.data.name) : f?.type === 'taxonomy' ? [...new Set(Object.values(store.taxonomy).flat())] : typeof f?.options === 'string' ? OPT[f.options] : [];
  async function apply() {
    let v = val;
    if (f.type === 'bool') v = val === '1';
    if (isArr) v = String(val).split(',').map((s) => s.trim()).filter(Boolean);
    try {
      const r = await api.post('/api/records/bulk-update', { ids, patch: { [key]: v }, mode: isArr ? mode : 'set' });
      store.toast(`${r.updated}건 변경되었습니다.`); await store.sync(ids); onClose();
    } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <Modal title={`선택한 ${ids.length}건 일괄 변경`} onClose={onClose} size="sm" footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" onClick={apply}>적용</button></>}>
      <label className="label">변경할 항목</label>
      <select className="input mb-16" value={key} onChange={(e) => { setKey(e.target.value); setVal(''); }}>{fields.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
      <label className="label">값</label>
      {f?.type === 'bool' ? <select className="input" value={val} onChange={(e) => setVal(e.target.value)}><option value="">선택</option><option value="1">예</option><option value="0">아니오</option></select>
        : f?.type === 'date' ? <input type="date" className="input" value={val} onChange={(e) => setVal(e.target.value)} />
          : f?.type === 'user' ? <select className="input" value={val} onChange={(e) => setVal(e.target.value)}><option value="">선택</option>{store.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            : f?.type === 'tags' ? <input className="input" placeholder="쉼표로 구분" value={val} onChange={(e) => setVal(e.target.value)} />
              : <select className="input" value={val} onChange={(e) => setVal(e.target.value)}><option value="">선택</option>{opts.map((o) => <option key={o}>{o}</option>)}</select>}
      {isArr && <div className="mt-8 row"><label className="check"><input type="radio" checked={mode === 'add'} onChange={() => setMode('add')} /> 기존 값에 추가</label><label className="check"><input type="radio" checked={mode === 'set'} onChange={() => setMode('set')} /> 값 교체</label></div>}
    </Modal>
  );
}

/**
 * 공통 목록 컴포넌트
 * props: type, preFilter(rec)=>bool, columns(필드 key 배열), extraTools, newDefaults, kanbanField, title 등
 */
export default function RecordList({ type, preFilter, columns, extraTools, newDefaults, kanbanField, kanbanOptions, cardExtra, defaultSort = 'updatedAt', defaultDir = 'desc', mapRecord, colLabels = {}, allowImport = true, hideFilters = [], emptyText }) {
  const store = useStore();
  const { query, path: listPath, search: listSearch } = useRoute();
  const ent = ENTITIES[type];
  useEffect(() => { rememberList(listPath, listSearch); }, [listPath, listSearch]); // 5.5-N 상세에서 목록으로 돌아올 때 검색조건 유지
  const viewKey = `si:view:${type}`;
  const [view, setView] = useState(() => localStorage.getItem(viewKey) || (window.innerWidth < 720 ? 'card' : 'table'));
  const [sort, setSort] = useState({ key: defaultSort, dir: defaultDir });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [sel, setSel] = useState(new Set());
  const [modal, setModal] = useState(() => (query.import === '1' && allowImport && store.canEdit ? 'import' : null));
  const [showFilters, setShowFilters] = useState(window.innerWidth >= 720);
  const q = query.q || '';
  useEffect(() => { setPage(1); setSel(new Set()); }, [query.q, JSON.stringify(query)]); // eslint-disable-line
  useEffect(() => localStorage.setItem(viewKey, view), [view, viewKey]);

  const filterFields = ent.fields.filter((f) => f.filter && !hideFilters.includes(f.key));
  const allCols = (columns || ent.fields.filter((f) => f.list).map((f) => f.key)).map((k) => ent.fields.find((f) => f.key === k)).filter(Boolean);
  const colKey = `si:cols:${type}`;
  const [hiddenCols, setHiddenCols] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem(colKey) || '[]')); } catch { return new Set(); } });
  const toggleCol = (k) => setHiddenCols((h) => { const n = new Set(h); n.has(k) ? n.delete(k) : n.add(k); localStorage.setItem(colKey, JSON.stringify([...n])); return n; });
  const cols = allCols.filter((f) => f.key === ent.titleKey || !hiddenCols.has(f.key));

  const filtered = useMemo(() => {
    const today = kstToday();
    let arr = store.list(type);
    if (preFilter) arr = arr.filter(preFilter);
    arr = arr.filter((r) => specialMatch(r, query, today));
    for (const f of filterFields) if (query[f.key]) arr = arr.filter((r) => fieldMatch(r, f.key, query[f.key], store));
    if (q) arr = arr.filter((r) => matchQuery(recordText(r, store.filesOf(r.id).map((x) => x.original_name).join(' ')), q));
    if (mapRecord) arr = arr.map(mapRecord);
    const dir = sort.dir === 'asc' ? 1 : -1;
    const val = (r) => {
      if (sort.key === 'updatedAt' || sort.key === 'createdAt') return r[sort.key];
      if (sort.key === 'title') return titleOf(r);
      if (sort.key === 'priority') return OPT.priority.indexOf(r.data.priority);
      if (sort.key === 'progress') return taskProgress(r.data);
      const v = r.data[sort.key]; return Array.isArray(v) ? v.join(',') : v ?? '';
    };
    return [...arr].sort((a, b) => { const x = val(a); const y = val(b); if (x === y) return b.id - a.id; if (x === '' || x == null) return 1; if (y === '' || y == null) return -1; return x > y ? dir : -dir; });
  }, [store, type, query, q, sort, preFilter, mapRecord]); // eslint-disable-line

  const pageRows = filtered.slice((page - 1) * size, page * size);
  const allSel = pageRows.length > 0 && pageRows.every((r) => sel.has(r.id));
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const open = (r) => navigate(`/${ent.path}/${r.id}`);
  const toggleFav = async (r) => { try { const res = await api.patch(`/api/records/${r.id}`, { data: { favorite: !r.data.favorite } }); store.patchRecord(res.record); } catch (e) { store.toast(e.message, 'error'); } };
  const hasFav = ent.fields.some((f) => f.key === 'favorite');

  async function exportData(format, onlySel) {
    try {
      const ids = onlySel ? [...sel] : filtered.map((r) => r.id);
      const blob = await api.blob('POST', '/api/export', { type, ids, format });
      download(blob, `${ent.label}_${kstToday()}.${format}`);
    } catch (e) { store.toast(e.message, 'error'); }
  }
  async function bulkDelete() {
    if (!(await store.confirm(`선택한 ${sel.size}건을 삭제하시겠습니까?\n삭제된 자료는 환경설정 > 휴지통에서 복구할 수 있습니다.`, { danger: true, ok: '삭제' }))) return;
    try { await api.post('/api/records/bulk-delete', { ids: [...sel] }); store.toast('삭제되었습니다. (휴지통에서 복구 가능)'); setSel(new Set()); await store.sync(); } catch (e) { store.toast(e.message, 'error'); }
  }

  const activeFilterCount = filterFields.filter((f) => query[f.key]).length + ['fav', 'since', 'important', 'unreviewed', 'overdue', 'open', 'active', 'upcoming', 'from', 'to', 'demo', 'real', 'notime', 'nodate', 'typehint'].filter((k) => query[k]).length;
  const SPECIAL_LABEL = { fav: '즐겨찾기', since: query.since === 'week' ? '금주 신규' : '금월 신규', important: '중요 정보', unreviewed: '미검토', overdue: '기한 초과', open: '미완료', active: '제작 진행 중', upcoming: '시행 예정', demo: '예시 데이터만', real: '실제 데이터만', notime: '발생 시점 없음', nodate: '발생일·게시일 모두 없음', typehint: '유형 후보만 있음(미확인)' };

  return (
    <div className="card">
      <div className="toolbar">
        <input className="input" style={{ maxWidth: 300 }} placeholder={`${ent.label} 내 검색 (제목·내용·태그·메모·첨부파일명)`} value={q} onChange={(e) => setQuery({ q: e.target.value })} />
        <button className={`btn ${showFilters ? 'on' : ''}`} onClick={() => setShowFilters((s) => !s)}>필터{activeFilterCount ? ` (${activeFilterCount})` : ''}</button>
        {activeFilterCount > 0 && <button className="btn ghost sm" onClick={() => navigate(location.pathname)}>필터 초기화</button>}
        <div className="grow" />
        <div className="btn-group">
          <button className={`btn sm ${view === 'table' ? 'on' : ''}`} onClick={() => setView('table')}>목록</button>
          <button className={`btn sm ${view === 'card' ? 'on' : ''}`} onClick={() => setView('card')}>카드</button>
          {view === 'table' && <details className="coltoggle"><summary className="btn sm" title="표시할 열 선택">열{hiddenCols.size ? ` (${allCols.length - hiddenCols.size}/${allCols.length})` : ''}</summary><div className="coltoggle-menu">{allCols.filter((f) => f.key !== ent.titleKey).map((f) => <label key={f.key} className="check small"><input type="checkbox" checked={!hiddenCols.has(f.key)} onChange={() => toggleCol(f.key)} /> {colLabels[f.key] || f.label}</label>)}</div></details>}
          {kanbanField && <button className={`btn sm ${view === 'kanban' ? 'on' : ''}`} onClick={() => setView('kanban')}>칸반</button>}
        </div>
        <div className="btn-group">
          <button className="btn sm" onClick={() => exportData('xlsx')} title="현재 필터 결과를 엑셀로 내보내기">엑셀</button>
          <button className="btn sm" onClick={() => exportData('csv')}>CSV</button>
        </div>
        {store.canEdit && allowImport && <button className="btn sm" onClick={() => setModal('import')}>엑셀 가져오기</button>}
        {extraTools}
        {store.canEdit && !ent.hiddenType && (ent.noCreate ? <button className="btn primary" onClick={() => navigate(ent.noCreate)}>+ 신규 등록</button> : <button className="btn primary" onClick={() => store.openForm({ type, defaults: newDefaults })}>+ 신규 등록</button>)}
      </div>
      {showFilters && (
        <div className="filters">
          {filterFields.map((f) => {
            let opts = [];
            if (f.type === 'select' || f.type === 'multi') opts = (f.optionsBy ? (OPT[f.optionsMap][query[f.optionsBy]] || Object.values(OPT[f.optionsMap]).flat()) : OPT[f.options]).map((o) => [o, o]);
            else if (f.type === 'taxonomy') opts = [...new Set(Object.values(store.taxonomy).flat())].map((o) => [o, o]);
            else if (f.type === 'bool') opts = [['1', '예'], ['0', '아니오']];
            else if (f.type === 'user') opts = store.users.map((u) => [String(u.id), u.name]);
            else if (f.type === 'site' || f.type === 'sites') opts = store.list('site').map((s) => [String(s.id), s.data.name]);
            else if (f.type === 'mref') opts = store.list(f.refType).map((r) => [r.data.name, r.data.name]);
            else if (f.type === 'source' || f.type === 'text') opts = [...new Set(store.list(type).map((r) => r.data[f.key]).filter(Boolean))].sort().map((o) => [o, o]);
            return (
              <select key={f.key} className="input" value={query[f.key] || ''} onChange={(e) => setQuery({ [f.key]: e.target.value })} aria-label={f.label}>
                <option value="">{f.label}: 전체</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            );
          })}
          <label className="row small" style={{ gap: 4 }}>등록일 <input type="date" className="input" value={query.from || ''} onChange={(e) => setQuery({ from: e.target.value })} />~<input type="date" className="input" value={query.to || ''} onChange={(e) => setQuery({ to: e.target.value })} /></label>
          {hasFav && <label className="check small"><input type="checkbox" checked={query.fav === '1'} onChange={(e) => setQuery({ fav: e.target.checked ? '1' : '' })} /> 즐겨찾기만</label>}
          {Object.keys(SPECIAL_LABEL).filter((k) => query[k] && k !== 'fav').map((k) => <span key={k} className="chip">{SPECIAL_LABEL[k]}<button onClick={() => setQuery({ [k]: '' })} aria-label="해제">×</button></span>)}
        </div>
      )}
      {sel.size > 0 && (
        <div className="bulkbar">
          <b>{sel.size}건 선택</b>
          {store.canEdit && <button className="btn sm" onClick={() => setModal('bulk')}>일괄 상태·분류 변경</button>}
          <button className="btn sm" onClick={() => exportData('xlsx', true)}>선택 항목 엑셀</button>
          {store.canEdit && <button className="btn sm danger" onClick={bulkDelete}>삭제</button>}
          <button className="btn sm ghost" onClick={() => setSel(new Set())}>선택 해제</button>
        </div>
      )}
      {filtered.length === 0 ? <Empty>{emptyText || (q || activeFilterCount ? '조건에 맞는 자료가 없습니다.' : '등록된 자료가 없습니다. [+ 신규 등록]으로 추가하세요.')}</Empty> : view === 'kanban' && kanbanField ? (
        <Kanban type={type} rows={filtered} field={kanbanField} options={kanbanOptions} cardExtra={cardExtra} />
      ) : view === 'card' ? (
        <div className="list-cards">
          {pageRows.map((r) => (
            <div key={r.id} className={`rcard ${sel.has(r.id) ? 'sel' : ''}`} onClick={() => open(r)}>
              <div className="row between nowrap">
                <div className="row" style={{ gap: 4 }}><input type="checkbox" checked={sel.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(r.id)} aria-label="선택" /><DemoBadge rec={r} />{r.data.priority && <Badge v={r.data.priority} />}{isOverdue(r) && <Badge cls="red">기한 초과</Badge>}</div>
                {hasFav && <Star on={r.data.favorite} onClick={() => toggleFav(r)} />}
              </div>
              <div className="t"><Hl text={titleOf(r)} q={q} /></div>
              <div className="row" style={{ gap: 4 }}>{cols.filter((f) => f.type === 'select' && f.key !== 'priority').slice(0, 3).map((f) => r.data[f.key] && <Badge key={f.key} v={r.data[f.key]} />)}</div>
              {cardExtra?.(r)}
              <div className="meta">{r.code} · {cols.filter((f) => f.type === 'date' && r.data[f.key]).slice(0, 2).map((f) => `${f.label} ${fmtDate(r.data[f.key])}`).join(' · ') || `등록 ${fmtDate(r.createdAt)}`}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr>
              <th className="chk"><input type="checkbox" checked={allSel} onChange={() => setSel((s) => { const n = new Set(s); if (allSel) pageRows.forEach((r) => n.delete(r.id)); else pageRows.forEach((r) => n.add(r.id)); return n; })} aria-label="전체 선택" /></th>
              {hasFav && <th style={{ width: 30 }} />}
              <th className="sortable" onClick={() => setSort((s) => ({ key: 'title', dir: s.key === 'title' && s.dir === 'asc' ? 'desc' : 'asc' }))}>{ENTITIES[type].fields.find((f) => f.key === ent.titleKey)?.label || '제목'} {sort.key === 'title' ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</th>
              {cols.filter((f) => f.key !== ent.titleKey).map((f) => <th key={f.key} className="sortable" onClick={() => setSort((s) => ({ key: f.key, dir: s.key === f.key && s.dir === 'desc' ? 'asc' : 'desc' }))}>{colLabels[f.key] || f.label} {sort.key === f.key ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</th>)}
              <th className="sortable hide-sm" onClick={() => setSort((s) => ({ key: 'updatedAt', dir: s.key === 'updatedAt' && s.dir === 'desc' ? 'asc' : 'desc' }))}>수정일 {sort.key === 'updatedAt' ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            </tr></thead>
            <tbody>
              {pageRows.map((r) => (
                <tr key={r.id} className={sel.has(r.id) ? 'sel' : ''}>
                  <td className="chk"><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label="선택" /></td>
                  {hasFav && <td><Star on={r.data.favorite} onClick={() => toggleFav(r)} /></td>}
                  <td className="title-cell">
                    <div className="t-title" onClick={() => open(r)} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && open(r)}><DemoBadge rec={r} /> <Hl text={titleOf(r)} q={q} /></div>
                    <div className="small muted">{r.code}{store.filesOf(r.id).length > 0 && ` · 첨부 ${store.filesOf(r.id).length}`}{store.linkedIds(r.id).length > 0 && ` · 연결 ${store.linkedIds(r.id).length}`}{r.type === 'checklist' && checklistRate(r.data.items) !== null && ` · 완료율 ${checklistRate(r.data.items)}%`}</div>
                  </td>
                  {cols.filter((f) => f.key !== ent.titleKey).map((f) => <td key={f.key}><CellValue rec={r} f={f} q={q} /></td>)}
                  <td className="small muted nowrap hide-sm">{fmtDate(r.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view !== 'kanban' && filtered.length > 0 && <Pager page={page} total={filtered.length} size={size} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} />}
      {modal === 'import' && <ImportModal type={type} onClose={() => { setModal(null); if (query.import) setQuery({ import: '' }); }} />}
      {modal === 'bulk' && <BulkModal type={type} ids={[...sel]} onClose={() => { setModal(null); setSel(new Set()); }} />}
    </div>
  );
}

export function Kanban({ type, rows, field, options, cardExtra }) {
  const store = useStore();
  const ent = ENTITIES[type];
  const opts = options || OPT[ent.fields.find((f) => f.key === field).options];
  const [over, setOver] = useState(null);
  async function move(id, val) {
    const r = store.get(id);
    if (!r || r.data[field] === val) return;
    const patch = { [field]: val };
    if (type === 'task' && val === '완료' && !r.data.doneAt) patch.doneAt = kstToday();
    if (type === 'content' && val === '배포 완료') patch.published = true;
    try { const res = await api.patch(`/api/records/${id}`, { data: patch }); store.patchRecord(res.record); store.toast(`'${val}'(으)로 변경되었습니다.`); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div className="kanban">
      {opts.map((o) => {
        const items = rows.filter((r) => (r.data[field] || opts[0]) === o);
        return (
          <div key={o} className={`kcol ${over === o ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(o); }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); setOver(null); move(Number(e.dataTransfer.getData('text/plain')), o); }}>
            <div className="kcol-h"><span>{o}</span><span className="muted">{items.length}</span></div>
            <div className="kcol-b">
              {items.map((r) => (
                <div key={r.id} className="kcard" draggable={store.canEdit} onDragStart={(e) => e.dataTransfer.setData('text/plain', String(r.id))} onClick={() => navigate(`/${ent.path}/${r.id}`)}>
                  <div className="t"><DemoBadge rec={r} /> {titleOf(r)}</div>
                  <div className="row" style={{ gap: 4 }}>{r.data.priority && <Badge v={r.data.priority} />}{r.data.contentType && <span className="badge outline">{r.data.contentType}</span>}{r.data.taskType && <span className="badge outline">{r.data.taskType}</span>}{isOverdue(r) && <Badge cls="red">기한 초과</Badge>}</div>
                  {cardExtra?.(r)}
                  {r.data.dueAt && <div className="small muted mt-8">완료 예정 {fmtDate(r.data.dueAt)} ({dday(r.data.dueAt)})</div>}
                  {store.canEdit && <select className="input sm mt-8 mobile-only" style={{ display: undefined }} value={r.data[field] || ''} onClick={(e) => e.stopPropagation()} onChange={(e) => move(r.id, e.target.value)} aria-label="상태 변경">{opts.map((x) => <option key={x}>{x}</option>)}</select>}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
