import React, { useMemo, useState } from 'react';
import { useStore, useRoute, setQuery, navigate } from '../store.jsx';
import { api } from '../api.js';
import { ENTITIES, OPT, titleOf, fmtDate, recordText, snippet, kstDate, isOverdue, entityPath } from '../util.js';
import { PageHead, Empty, Badge, DemoBadge, Hl, Pager } from '../components/ui.jsx';
import { matchExpanded, didYouMean, suggest, vocabOf, expandTerm } from '@shared/searchAssist.js';

// 4.5-J 최근 검색어(이 브라우저·사용자별, 서버에 저장하지 않음)
const RKEY = (uid) => `si:recent-search:${uid || 'anon'}`;
const recentOf = (uid) => { try { return JSON.parse(localStorage.getItem(RKEY(uid)) || '[]'); } catch { return []; } };
function pushRecent(uid, q) {
  const t = String(q || '').trim(); if (t.length < 2 || t.length > 60) return;
  const list = recentOf(uid).filter((x) => x.q !== t); list.unshift({ q: t, n: (recentOf(uid).find((x) => x.q === t)?.n || 0) + 1 });
  localStorage.setItem(RKEY(uid), JSON.stringify(list.slice(0, 30)));
}

const SEARCH_TYPES = ['info', 'law_change', 'law', 'incident', 'task', 'content', 'ra', 'cert', 'checklist', 'doc', 'source', 'event', 'inbox', 'ai'];
const FILTERS = [
  ['infoTypes', '정보 유형', OPT.infoTypes], ['industries', '업종', OPT.industries], ['priority', '중요도', OPT.priority], ['reviewStatus', '검토상태', OPT.reviewStatus],
  ['applicability', '당사 적용 여부', OPT.applicability], ['followupStatus', '후속조치 상태', OPT.followupStatus], ['contentStatus', '콘텐츠 제작 상태', [...OPT.contentStatus, ...OPT.contentNeedStatus.slice(1)]],
  ['accidentType', '재해 유형', OPT.accidentTypes],
];

export default function SearchPage() {
  const store = useStore();
  const { query } = useRoute();
  const q = query.q || '';
  const [page, setPage] = useState(1);
  const taxAll = [...new Set(Object.values(store.taxonomy).flat())];
  const sources = [...new Set(store.records.map((r) => r.data.sourceOrg).filter(Boolean))].sort();
  const results = useMemo(() => {
    const out = [];
    for (const r of store.records) {
      if (!SEARCH_TYPES.includes(r.type)) continue;
      if (query.type && r.type !== query.type) continue;
      const files = store.filesOf(r.id).map((f) => f.original_name).join(' ');
      const text = recordText(r, files);
      if (q && !matchExpanded(text, q)) continue;
      if (query.from && kstDate(r.createdAt) < query.from) continue;
      if (query.to && kstDate(r.createdAt) > query.to) continue;
      let ok = true;
      for (const [k] of FILTERS) {
        if (!query[k]) continue;
        const v = r.data[k === 'contentStatus' && r.type === 'content' ? 'status' : k];
        if (Array.isArray(v) ? !v.includes(query[k]) : v !== query[k]) { ok = false; break; }
      }
      if (!ok) continue;
      if (query.site && String(r.data.site || '') !== query.site) continue;
      if (query.process && !String(r.data.process || '').includes(query.process)) continue;
      if (query.equip && !(r.data.subcategories || r.data.equipment || []).includes(query.equip)) continue;
      if (query.sourceOrg && r.data.sourceOrg !== query.sourceOrg) continue;
      if (query.taskStatus && !(r.type === 'task' && r.data.status === query.taskStatus)) continue;
      if (query.fav === '1' && !r.data.favorite) continue;
      if (query.open === '1' && !(r.type === 'task' && !['완료', '보류', '해당 없음'].includes(r.data.status))) continue;
      if (query.overdue === '1' && !isOverdue(r)) continue;
      if (query.demo === 'real' && r.demo) continue;
      if (query.demo === 'demo' && !r.demo) continue;
      // 관련도: 제목 일치 가중
      const score = q ? q.toLowerCase().split(/\s+/).filter(Boolean).reduce((a, t) => a + expandTerm(t).reduce((b, w) => b + (titleOf(r).toLowerCase().includes(w) ? 5 : 0) + (text.split(w).length - 1), 0), 0) : 0;
      out.push({ r, score, files });
    }
    const latest = query.sort === 'latest';
    return out.sort((a, b) => (latest ? 0 : b.score - a.score) || String(b.r.data.publishedAt || b.r.createdAt).localeCompare(String(a.r.data.publishedAt || a.r.createdAt)) || b.r.updatedAt.localeCompare(a.r.updatedAt));
  }, [store, query, q]);
  const vocab = useMemo(() => vocabOf(store.records.filter((r) => SEARCH_TYPES.includes(r.type)).map((r) => `${titleOf(r)} ${(r.data.tags || []).join(' ')}`)), [store.records]);
  const fix = q && results.length < 3 ? didYouMean(q, vocab) : '';
  const sugg = q ? suggest(q, vocab) : [];
  const uid = store.user?.uid;
  const [recent, setRecent] = useState(() => recentOf(uid));
  React.useEffect(() => { if (!q) return undefined; const t = setTimeout(() => { pushRecent(uid, q); setRecent(recentOf(uid)); }, 1500); return () => clearTimeout(t); }, [q, uid]);
  const frequent = [...recent].sort((a, b) => b.n - a.n).slice(0, 8);
  const counts = {}; for (const x of results) counts[x.r.type] = (counts[x.r.type] || 0) + 1;
  const activeKeys = Object.keys(query).filter((k) => k !== 'q' && query[k]);
  async function saveSearch() {
    const name = window.prompt('저장할 검색 조건 이름을 입력하세요.');
    if (!name) return;
    try { await api.post('/api/saved-searches', { name, query }); await store.reload(); store.toast('검색 조건을 저장했습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  const sel = (k, label, opts) => (
    <select className="input" value={query[k] || ''} onChange={(e) => { setPage(1); setQuery({ [k]: e.target.value }); }} aria-label={label}><option value="">{label}: 전체</option>{opts.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>))}</select>
  );
  return (
    <div>
      <PageHead title="통합 검색" desc="정보 제목·본문·요약·법령명·조문·출처·태그·메모·재해사례·업무명·콘텐츠명·첨부파일명을 모두 검색합니다. 여러 단어는 모두 포함된 자료를 찾습니다." />
      <div className="card mb-16">
        <div className="toolbar">
          <input className="input grow" style={{ fontSize: 15 }} autoFocus placeholder="검색어 입력 (유사어 포함 검색: 끼임=협착, 산안법=산업안전보건법 등)" value={q} list="search-suggest" onChange={(e) => { setPage(1); setQuery({ q: e.target.value }); }} />
          <datalist id="search-suggest">{sugg.map((x) => <option key={x} value={x} />)}</datalist>
          <select className="input" aria-label="정렬" value={query.sort || ''} onChange={(e) => setQuery({ sort: e.target.value })}><option value="">관련도순</option><option value="latest">최신순</option></select>
          <button className="btn" onClick={saveSearch} disabled={!q && !activeKeys.length}>검색 조건 저장</button>
          {(q || activeKeys.length > 0) && <button className="btn ghost" onClick={() => navigate('/search')}>초기화</button>}
        </div>
        <div className="filters">
          {sel('type', '자료 구분', SEARCH_TYPES.map((t) => [t, ENTITIES[t].label]))}
          {FILTERS.map(([k, l, o]) => <React.Fragment key={k}>{sel(k, l, o)}</React.Fragment>)}
          {sel('site', '사업장', store.sites.map((s) => [String(s.id), s.data.name]))}
          {sel('equip', '공정·설비', taxAll)}
          {sel('sourceOrg', '출처 기관', sources)}
          {sel('taskStatus', '업무 진행상태', OPT.taskStatus)}
          {sel('demo', '데이터 구분', [['real', '실제 데이터'], ['demo', '예시 데이터']])}
          <input className="input" placeholder="공정(텍스트)" value={query.process || ''} onChange={(e) => setQuery({ process: e.target.value })} />
          <label className="row small" style={{ gap: 4 }}>기간 <input type="date" className="input" value={query.from || ''} onChange={(e) => setQuery({ from: e.target.value })} />~<input type="date" className="input" value={query.to || ''} onChange={(e) => setQuery({ to: e.target.value })} /></label>
          <label className="check small"><input type="checkbox" checked={query.fav === '1'} onChange={(e) => setQuery({ fav: e.target.checked ? '1' : '' })} />즐겨찾기</label>
          <label className="check small"><input type="checkbox" checked={query.open === '1'} onChange={(e) => setQuery({ open: e.target.checked ? '1' : '' })} />미완료 업무</label>
          <label className="check small"><input type="checkbox" checked={query.overdue === '1'} onChange={(e) => setQuery({ overdue: e.target.checked ? '1' : '' })} />기한 초과 업무</label>
        </div>
        {!q && recent.length > 0 && <div className="toolbar small" data-testid="recent-search"><span className="muted">최근 검색어:</span>{recent.slice(0, 8).map((x) => <button key={x.q} className="btn xs" onClick={() => setQuery({ q: x.q })}>{x.q}</button>)}
          <span className="muted ml-8">자주 찾은 검색어(이 브라우저):</span>{frequent.filter((x) => x.n > 1).map((x) => <button key={`f${x.q}`} className="btn xs" onClick={() => setQuery({ q: x.q })}>{x.q} · {x.n}</button>)}
          <button className="btn xs ghost" onClick={() => { localStorage.removeItem(RKEY(uid)); setRecent([]); }}>지우기</button></div>}
        {store.boot.savedSearches.length > 0 && (
          <div className="toolbar small"><span className="muted">저장된 검색:</span>
            {store.boot.savedSearches.map((s) => <span key={s.id} className="chip"><a href="#" onClick={(e) => { e.preventDefault(); navigate('/search?' + new URLSearchParams(s.query).toString()); }}>{s.name}</a><button onClick={async () => { await api.del(`/api/saved-searches/${s.id}`); store.reload(); }} aria-label="삭제">×</button></span>)}
          </div>
        )}
      </div>
      {!q && !activeKeys.length ? <div className="card"><Empty icon="🔎">검색어를 입력하거나 필터를 선택하세요.</Empty></div> : (
        <div className="card">
          {q.trim().split(/\s+/).length >= 3 && <div className="small muted mb-8">문장으로 물으셨다면 <a href="#" onClick={(e) => { e.preventDefault(); navigate(`/assistant?q=${encodeURIComponent(q)}`); }}>AI 업무비서에게 질문</a>하세요. 답변은 접근 가능한 자료만 근거로 출처·원문 링크를 붙이며, 근거가 없으면 자료 부족으로 답합니다(무료 사용량 1회 사용).</div>}
          {fix && <div className="notice small mb-8" data-testid="did-you-mean">혹시 <a href="#" onClick={(e) => { e.preventDefault(); setQuery({ q: fix }); }}><b>{fix}</b></a> 을(를) 찾으셨나요?</div>}
          <div className="toolbar small"><b>검색 결과 {results.length}건</b>{Object.entries(counts).map(([t, n]) => <button key={t} className={`btn xs ${query.type === t ? 'primary' : ''}`} onClick={() => setQuery({ type: query.type === t ? '' : t })}>{ENTITIES[t].label} {n}</button>)}</div>
          {!results.length ? <Empty>검색 결과가 없습니다.</Empty> : (
            <ul className="wlist">
              {results.slice((page - 1) * 20, page * 20).map(({ r, files }) => {
                const body = [r.data.summary, r.data.content, r.data.overview, r.data.after, r.data.memo, r.data.description, r.data.result].filter(Boolean).join(' ');
                return (
                  <li key={r.id} onClick={() => navigate(entityPath(r))}>
                    <span className="badge outline" style={{ minWidth: 92, justifyContent: 'center' }}>{ENTITIES[r.type].label}</span>
                    <div className="wt">
                      <div className="t"><DemoBadge rec={r} /> <Hl text={titleOf(r)} q={q} /></div>
                      <div className="small muted"><Hl text={snippet(body, q)} q={q} /></div>
                      {q && files && files.toLowerCase().includes(q.toLowerCase()) && <div className="small">📎 <Hl text={files} q={q} /></div>}
                      <div className="row small" style={{ gap: 4, marginTop: 3 }}>{r.data.priority && <Badge v={r.data.priority} />}{(r.data.reviewStatus || r.data.status) && <Badge v={r.data.reviewStatus || r.data.status} />}{(r.data.tags || []).map((t) => <span key={t} className="small muted">#<Hl text={t} q={q} /></span>)}</div>
                    </div>
                    <div className="wm">{r.code}<div>{fmtDate(r.updatedAt)}</div></div>
                  </li>
                );
              })}
            </ul>
          )}
          {results.length > 20 && <Pager page={page} total={results.length} size={20} onPage={setPage} />}
        </div>
      )}
    </div>
  );
}
