// 3-5 홍보물 제작: 포스터·카드뉴스·웹툰(10단계)·TBM 자료·홈페이지 게시글
// 미리보기는 서버 출력과 같은 SVG(shared/creative.js)를 화면 글꼴로 표시한다.
import React, { useEffect, useMemo, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api } from '../api.js';
import { ENTITIES, download } from '../util.js';
import RecordList from '../components/RecordList.jsx';
import { PageHead, Badge, Link, Empty, DemoBadge, Modal } from '../components/ui.jsx';
import {
  CREATIVE_KINDS, POSTER_TYPES, DESIGNS, SIZES, CARD_SIZES, PICTOS, WEBTOON_STEPS, NEEDS_INPUT, AI_IMAGE_LABEL, KIND_OF_CONTENT_TYPE,
  WEBTOON_DISCLAIMER, TBM_SIGN_NOTE, HOMEPAGE_NOTE, sanitizeSpec, checkSpec, imagesOf, posterSvg, cardSvgs, webtoonSvg, tbmSvgs, homepageHtml, homepageText, pictoSvg,
  WEBTOON_CUT_COUNTS,
} from '@shared/creative.js';

const CRUMB = '06. 안전보건 콘텐츠 제작 · 홍보물';
const SRC_TYPES = ['law_change', 'law', 'incident', 'hazard', 'regdoc', 'ra', 'checklist', 'info', 'content'];
const FMT_LABEL = { png: 'PNG', jpg: 'JPG', pdf: 'PDF', zip: 'ZIP(묶음)', docx: 'Word(DOCX)', html: 'HTML', txt: '텍스트' };

export function CreativeNav() {
  const { path } = useRoute();
  return <div className="row mb-16" style={{ gap: 6, flexWrap: 'wrap' }}>{[['/creative/new', '홍보물 만들기'], ['/creatives', '홍보물 목록'], ['/creative/images', '그림 라이브러리']].map(([to, l]) => <button key={to} className={`btn xs ${path === to ? 'primary' : ''}`} onClick={() => navigate(to)}>{l}</button>)}</div>;
}
const fitSvg = (svg) => svg.replace(/^<svg([^>]*?) width="[\d.]+" height="[\d.]+"/, '<svg$1 style="width:100%;height:auto;display:block"');
const Svg = ({ svg, maxWidth = 520 }) => <div style={{ maxWidth, border: '1px solid #cbd5e1', background: '#fff' }} dangerouslySetInnerHTML={{ __html: fitSvg(svg) }} />;

export function CreativeListPage() {
  return <div><PageHead crumb={CRUMB} title="홍보물 목록" desc="근거 자료로 만든 포스터·카드뉴스·웹툰·TBM 자료·홈페이지 게시글 초안입니다. 외부 게시는 자동으로 하지 않습니다." /><CreativeNav />
    <RecordList type="creative" columns={['title', 'kind', 'status', 'issueCount']} defaultSort="updatedAt" allowImport={false} /></div>;
}

// ───────── 만들기 ─────────
export function CreativeNewPage() {
  const store = useStore();
  const { query } = useRoute();
  const content = query.contentId ? store.get(query.contentId) : null;
  const [cfg, setCfg] = useState(null);
  const [f, setF] = useState(() => ({ kind: CREATIVE_KINDS.includes(query.kind) ? query.kind : (content && KIND_OF_CONTENT_TYPE[content.data.contentType]) || '포스터', title: query.title || content?.data.title || '', orgName: store.settings.orgName || '', dateText: '', posterType: POSTER_TYPES[query.posterType] ? query.posterType : '안전수칙 안내', design: '네이비 기본', size: 'A3', cutCount: 6, industries: [] }));
  const [src, setSrc] = useState(() => new Set([...String(query.sources || '').split(',').map(Number).filter(Boolean), ...(content ? store.linkedIds(content.id).filter((id) => SRC_TYPES.includes(store.get(id)?.type)) : [])]));
  const [q, setQ] = useState(''); const [qt, setQt] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!store.canEdit) return; api.get('/api/creative/config').then(setCfg).catch((e) => store.toast(e.message, 'error')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const cands = useMemo(() => SRC_TYPES.filter((t) => !qt || t === qt).flatMap((t) => store.list(t)).filter((r) => !q || JSON.stringify([r.code, r.data.title, r.data.name]).includes(q)).slice(0, 200), [q, qt, store]);
  const set = (k, v) => setF({ ...f, [k]: v });
  const go = async (ai) => {
    if (ai && !(await store.confirm('선택한 근거 자료의 관련 문장만 발췌해(개인정보 가림) AI로 문장 초안을 만듭니다. 결과는 검토 전 초안이며, 근거에 없는 조문 번호는 제외됩니다. 진행할까요?'))) return;
    setBusy(true);
    try {
      const r = await api.post('/api/creatives', { ...f, sourceIds: [...src], contentId: content?.id, ai });
      await store.sync();
      store.toast(`${f.kind} 초안을 만들었습니다.${r.ai ? ` AI 반영 ${r.ai.fields.length}항목${r.ai.dropped ? `, 근거 없는 문장 ${r.ai.dropped}건 제외` : ''}` : ''}`);
      navigate(`/creatives/${r.record.id}`);
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  if (!store.canEdit) return <div><PageHead crumb={CRUMB} title="홍보물 만들기" /><Empty>편집 권한이 필요합니다.</Empty></div>;
  return (
    <div>
      <PageHead crumb={CRUMB} title="홍보물 만들기" desc="근거 자료를 고르면 그 문장으로 초안을 만듭니다. 근거가 없는 부분은 지어내지 않고 '(담당자 작성 필요)'로 남깁니다." />
      <CreativeNav />
      {content && <div className="card card-b mb-16 small">콘텐츠 제작 과제 <Link to={`/contents/${content.id}`}>{content.code} {content.data.title}</Link>와 연결합니다(과제 상태는 자동으로 바뀌지 않습니다).</div>}
      {!cfg ? <div className="muted">불러오는 중…</div> : <div className="card card-b">
        <div className="row mb-16" style={{ gap: 6, flexWrap: 'wrap' }}>{CREATIVE_KINDS.map((k) => <button key={k} className={`btn sm ${f.kind === k ? 'primary' : ''}`} onClick={() => set('kind', k)}>{k}</button>)}</div>
        <div className="grid2">
          <label><div className="label">제목 *</div><input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} /></label>
          <label><div className="label">기관명(표시용)</div><input className="input" value={f.orgName} onChange={(e) => set('orgName', e.target.value)} /></label>
          {f.kind === '포스터' && <>
            <label><div className="label">포스터 종류(12)</div><select className="input" value={f.posterType} onChange={(e) => set('posterType', e.target.value)}>{cfg.posterTypes.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label><div className="label">크기(7)</div><select className="input" value={f.size} onChange={(e) => set('size', e.target.value)}>{cfg.sizes.map((s) => <option key={s.key} value={s.key}>{s.label}{s.print ? ` · ${s.px.join('×')}px(300dpi)` : ''}</option>)}</select></label>
          </>}
          {['포스터', '카드뉴스'].includes(f.kind) && <label><div className="label">디자인(8)</div><select className="input" value={f.design} onChange={(e) => set('design', e.target.value)}>{cfg.designs.map((t) => <option key={t}>{t}</option>)}</select></label>}
          {f.kind === '웹툰' && <label><div className="label">컷 수</div><select className="input" data-testid="cr-cutcount" value={f.cutCount} onChange={(e) => set('cutCount', Number(e.target.value))}>{WEBTOON_CUT_COUNTS.map((n) => <option key={n} value={n}>{n}컷</option>)}</select></label>}
          <label><div className="label">표시 날짜(선택)</div><input className="input" value={f.dateText} placeholder="예: 2026년 12월" onChange={(e) => set('dateText', e.target.value)} /></label>
        </div>
        {f.kind === '웹툰' && <div className="small muted mt-8">웹툰은 10단계({cfg.webtoonSteps.join(' → ')})로 만듭니다. 등장인물은 가상 이름만 사용하며, 면책 문구가 항상 들어갑니다.</div>}
        {f.kind === 'TBM 자료' && <div className="small muted mt-8">A4 1~2쪽. {cfg.notes.tbm}</div>}
        {f.kind === '홈페이지 게시글' && <div className="small muted mt-8">{cfg.notes.homepage}</div>}
        <h4 className="mt-16">근거 자료 (선택 {src.size}건)</h4>
        <div className="row mb-8"><input className="input grow" placeholder="제목·관리번호 검색" value={q} onChange={(e) => setQ(e.target.value)} /><select className="input" style={{ width: 'auto' }} value={qt} onChange={(e) => setQt(e.target.value)}><option value="">전체 유형</option>{SRC_TYPES.map((t) => <option key={t} value={t}>{ENTITIES[t].label}</option>)}</select></div>
        <div style={{ maxHeight: 300, overflow: 'auto' }}><table className="tbl compact"><tbody>{cands.map((r) => <tr key={r.id}><td style={{ width: 30 }}><input type="checkbox" checked={src.has(r.id)} onChange={(e) => { const n = new Set(src); e.target.checked ? n.add(r.id) : n.delete(r.id); setSrc(n); }} /></td><td className="small muted">{ENTITIES[r.type].label}</td><td><DemoBadge rec={r} /> {r.code} {r.data.title || r.data.name}</td></tr>)}</tbody></table></div>
        <div className="row mt-16" style={{ gap: 8 }}>
          <button className="btn primary" disabled={busy || !f.title.trim()} onClick={() => go(false)}>근거 자료로 만들기(AI 사용 안 함)</button>
          <button className="btn" disabled={busy || !f.title.trim() || !src.size || !cfg.ai?.ok} onClick={() => go(true)}>AI 문장 초안 포함</button>
        </div>
        {!cfg.ai?.ok && <div className="small muted mt-8">AI 사용 불가: {cfg.ai?.reason}</div>}
      </div>}
    </div>
  );
}

// ───────── 그림 선택 ─────────
function ImagePicker({ rec, value, onChange, onClose }) {
  const store = useStore();
  const [lib, setLib] = useState(null);
  const own = store.filesOf(rec.id).filter((f) => /\.(png|jpe?g)$/i.test(f.original_name));
  useEffect(() => { api.get('/api/creative/images').then((r) => setLib(r.items)).catch(() => setLib([])); }, []);
  const pick = (id) => { onChange({ ...(value || {}), fileId: id, ai: value?.ai || false }); onClose(); };
  return (
    <Modal title="그림 선택" onClose={onClose} size="lg">
      <div className="small mb-8">이 제작물의 '첨부파일' 탭에서 PNG·JPG를 올리거나, 다른 자료에 첨부된 그림을 고릅니다. 출처와 이용 조건을 꼭 입력하세요.</div>
      <h4>이 제작물의 첨부 그림</h4>
      {own.length ? own.map((f) => <button key={f.id} className="btn xs" style={{ margin: 3 }} onClick={() => pick(f.id)}>{f.original_name}</button>) : <div className="small muted">없음 — 아래 '첨부파일' 탭에서 올리세요.</div>}
      <h4 className="mt-16">그림 라이브러리(볼 수 있는 자료의 첨부 그림)</h4>
      {!lib ? <div className="muted">불러오는 중…</div> : !lib.length ? <div className="small muted">없음</div> : <div style={{ maxHeight: 300, overflow: 'auto' }}><table className="tbl compact"><tbody>{lib.map((x) => <tr key={x.id}><td>{x.name}</td><td className="small muted">{x.recordCode} {x.recordTitle}</td><td><button className="btn xs" onClick={() => pick(x.id)}>선택</button></td></tr>)}</tbody></table></div>}
    </Modal>
  );
}
function ImageFields({ rec, value, onChange, allowPicto, picto, onPicto }) {
  const [open, setOpen] = useState(false);
  const store = useStore();
  const f = value ? store.filesOf(rec.id).concat([]).find((x) => x.id === value.fileId) : null;
  return (
    <div className="card card-b" style={{ background: 'var(--bg2, #f8fafc)' }}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <b className="small">그림</b>
        {value ? <span className="small">파일 #{value.fileId}{f ? ` ${f.original_name}` : ''}</span> : <span className="small muted">{picto ? `기호: ${PICTOS[picto]}` : '없음'}</span>}
        <button className="btn xs" onClick={() => setOpen(true)}>그림 선택</button>
        {value && <button className="btn xs" onClick={() => onChange(null)}>그림 빼기</button>}
        {allowPicto && <select className="input sm" style={{ width: 'auto' }} value={picto || ''} onChange={(e) => onPicto(e.target.value)}><option value="">기호 없음</option>{Object.entries(PICTOS).map(([k, v]) => <option key={k} value={k}>기호: {v}</option>)}</select>}
      </div>
      {value && <div className="grid2 mt-8">
        <label><div className="label">설명</div><input className="input" value={value.caption || ''} onChange={(e) => onChange({ ...value, caption: e.target.value })} /></label>
        <label><div className="label">출처 *</div><input className="input" value={value.source || ''} placeholder="예: 당사 촬영, KOSHA 자료" onChange={(e) => onChange({ ...value, source: e.target.value })} /></label>
        <label><div className="label">이용 조건 *</div><input className="input" value={value.license || ''} placeholder="예: 사내 촬영, 공공누리 1유형" onChange={(e) => onChange({ ...value, license: e.target.value })} /></label>
        <label className="check small"><input type="checkbox" checked={!!value.ai} onChange={(e) => onChange({ ...value, ai: e.target.checked })} /> AI로 만든 그림 — "{AI_IMAGE_LABEL}" 표시가 항상 붙습니다</label>
      </div>}
      {open && <ImagePicker rec={rec} value={value} onChange={onChange} onClose={() => setOpen(false)} />}
    </div>
  );
}
const lines = (v) => (v || []).join('\n');
const toLines = (t) => t.split('\n');

// ───────── 편집·출력 (자료 상세 화면) ─────────
export function CreativePanel({ rec }) {
  const store = useStore();
  const kind = rec.data.kind;
  const [spec, setSpec] = useState(null);
  const [issues, setIssues] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [outputs, setOutputs] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [urls, setUrls] = useState({});
  const [page, setPage] = useState(0);
  const [cfg, setCfg] = useState(null);
  const load = () => api.get(`/api/creatives/${rec.id}/spec`).then((r) => { setSpec(r.spec); setIssues(r.issues); setPrompt(r.prompt); setOutputs(r.outputs); setDirty(false); }).catch((e) => store.toast(e.message, 'error'));
  useEffect(() => { load(); api.get('/api/creative/config').then(setCfg).catch(() => {}); }, [rec.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 미리보기용 그림 주소(서명 URL)
  const ids = spec ? imagesOf(kind, sanitizeSpec(kind, spec)).map((i) => i.fileId).filter((id) => !(id in urls)) : [];
  useEffect(() => { ids.forEach((id) => api.get(`/api/files/${id}/url?inline=1`).then((r) => setUrls((u) => ({ ...u, [id]: r.url }))).catch(() => setUrls((u) => ({ ...u, [id]: null })))); }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const clean = useMemo(() => (spec ? sanitizeSpec(kind, spec) : null), [spec, kind]);
  const preview = useMemo(() => {
    if (!clean) return null; const o = { imgHref: (id) => urls[id] || null, title: rec.data.title, qrSvg: clean.qr?.url ? qrPlaceholder : null };
    if (kind === '포스터') { const r = posterSvg(clean, o); return { pages: [r.svg], issues: r.issues }; }
    if (kind === '카드뉴스') return cardSvgs(clean, o);
    if (kind === '웹툰') { const r = webtoonSvg(clean, o); return { pages: [r.svg], issues: r.issues }; }
    if (kind === 'TBM 자료') return tbmSvgs(clean, o);
    return { pages: [], issues: [] };
  }, [clean, urls, kind, rec.data.title]);
  if (!spec || !clean) return <div className="card card-b mb-16 muted">내용을 불러오는 중…</div>;
  const upd = (patch) => { setSpec({ ...spec, ...patch }); setDirty(true); };
  const liveIssues = [...checkSpec(kind, clean), ...(preview?.issues || [])];
  const save = async () => { setBusy(true); try { const r = await api.put(`/api/creatives/${rec.id}/spec`, { spec }); setSpec(r.spec); setIssues(r.issues); setPrompt(r.prompt); setDirty(false); await store.sync(); store.toast('저장했습니다.'); return true; } catch (e) { store.toast(e.message, 'error'); return false; } finally { setBusy(false); } };
  const redraft = async (mode) => {
    if (!(await store.confirm(mode === 'ai' ? '근거 자료 발췌문으로 AI가 문장 초안을 다시 씁니다(검토 전 초안). 지금 내용의 글이 바뀝니다. 진행할까요?' : '근거 자료로 초안을 다시 만듭니다. 지금 고친 글은 바뀝니다(그림·QR은 유지). 진행할까요?'))) return;
    setBusy(true); try { const r = await api.post(`/api/creatives/${rec.id}/redraft`, { mode }); setSpec(r.spec); setIssues(r.issues); setDirty(false); await store.sync(); store.toast('다시 만들었습니다.'); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const out = async (fmt, pg) => {
    if (dirty && !(await save())) return;
    try { const b = await api.blob('GET', `/api/creatives/${rec.id}/out?format=${fmt}${pg ? `&page=${pg}` : ''}`); download(b, `${rec.data.title}${pg ? `_${pg}` : ''}.${fmt}`); await store.sync(); } catch (e) { store.toast(e.message, 'error'); }
  };
  const library = async () => {
    if (dirty && !(await save())) return;
    const body = {};
    for (;;) {
      try { const r = await api.post(`/api/creatives/${rec.id}/library`, body); await store.sync(); store.toast(`자료실에 등록했습니다(${r.doc.code}, ${r.files.join('·')}).`); return; } catch (e) {
        if (/검토 전 초안/.test(e.message) && !body.confirmDraft && (await store.confirm(`${e.message}\n초안 상태 그대로 자료실에 등록할까요?`))) { body.confirmDraft = true; continue; }
        if (/확인이 필요한 항목/.test(e.message) && !body.confirmIssues && (await store.confirm(`${e.message}\n그대로 등록할까요?`))) { body.confirmIssues = true; continue; }
        if (!/검토 전 초안|확인이 필요한 항목/.test(e.message)) store.toast(e.message, 'error');
        return;
      }
    }
  };
  const genImage = async () => {
    try { await api.post(`/api/creatives/${rec.id}/image-generate`, { count: 1 }); } catch (e) { store.toast(e.message, 'error'); }
  };
  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); store.toast(`${what}을(를) 복사했습니다.`); } catch { store.toast('복사하지 못했습니다. 직접 선택해 복사하세요.', 'error'); } };
  const allIssues = dirty ? liveIssues : issues;
  const pages = preview?.pages || [];

  return (
    <div className="card card-b mb-16">
      <div className="row between mb-8" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="small"><Badge cls="blue">{kind}</Badge> 확인 필요 {allIssues.length}건{rec.data.aiUsed && <> · <Badge cls="orange">AI 문장 초안 포함</Badge></>}{rec.data.lastRender && <span className="muted"> · 최근 출력: {rec.data.lastRender}</span>}</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn sm primary" disabled={busy || !dirty} onClick={save}>{dirty ? '저장' : '저장됨'}</button>
          {outputs.map((fmt) => <button key={fmt} className="btn sm" disabled={busy} onClick={() => out(fmt, ['png', 'jpg'].includes(fmt) && pages.length > 1 ? page + 1 : null)}>{FMT_LABEL[fmt]}{['png', 'jpg'].includes(fmt) && pages.length > 1 ? `(${page + 1}쪽)` : ''}</button>)}
          <button className="btn sm" disabled={busy} onClick={library}>자료실 등록</button>
        </div>
      </div>
      {kind === '웹툰' && <div className="small mb-8">※ {WEBTOON_DISCLAIMER}</div>}
      {kind === 'TBM 자료' && <div className="small mb-8">※ {TBM_SIGN_NOTE}</div>}
      {kind === '홈페이지 게시글' && <div className="small mb-8">※ {HOMEPAGE_NOTE}</div>}
      {allIssues.map((x, i) => <div key={i} className="small" style={{ color: x.kind === '작성 필요' ? '#c2410c' : '#b91c1c' }}>⚠ {x.kind}: {x.detail}</div>)}
      <div style={{ display: 'grid', gridTemplateColumns: kind === '홈페이지 게시글' ? '1fr' : 'minmax(280px, 1fr) minmax(280px, 1.1fr)', gap: 16 }} className="mt-8 cr-edit">
        {kind !== '홈페이지 게시글' && <div>
          {pages.length > 1 && <div className="row mb-8" style={{ gap: 4, flexWrap: 'wrap' }}>{pages.map((_, i) => <button key={i} className={`btn xs ${page === i ? 'primary' : ''}`} onClick={() => setPage(i)}>{i + 1}</button>)}</div>}
          {pages[Math.min(page, pages.length - 1)] && <Svg svg={pages[Math.min(page, pages.length - 1)]} />}
          <div className="small muted mt-8">미리보기는 화면 글꼴로 표시됩니다. 내려받는 파일은 Noto Sans KR로 만들고 실제 픽셀 크기를 검증합니다.{clean.qr?.url ? ' QR 자리는 미리보기용 표시이며, 출력 파일에 실제 QR이 들어갑니다.' : ''}</div>
        </div>}
        <div>
          <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn xs" disabled={busy} onClick={() => redraft('rule')}>근거 자료로 다시 만들기</button>
            <button className="btn xs" disabled={busy || !cfg?.ai?.ok} title={cfg?.ai?.ok ? '' : cfg?.ai?.reason} onClick={() => redraft('ai')}>AI 문장 초안</button>
          </div>
          {kind === '포스터' && <PosterEditor rec={rec} s={clean} upd={upd} />}
          {kind === '카드뉴스' && <CardsEditor rec={rec} s={clean} upd={upd} page={page} setPage={setPage} />}
          {kind === '웹툰' && <WebtoonEditor rec={rec} s={clean} upd={upd} />}
          {kind === 'TBM 자료' && <TbmEditor s={clean} upd={upd} />}
          {kind === '홈페이지 게시글' && <HomepageEditor rec={rec} s={clean} upd={upd} copy={copy} />}
          <CommonFields s={clean} upd={upd} />
          {kind !== 'TBM 자료' && kind !== '홈페이지 게시글' && <div className="card card-b mt-8">
            <div className="label">외부 그림 도구용 설명(복사해서 사용)</div>
            <textarea className="input small" rows={5} readOnly value={prompt} />
            <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
              <button className="btn xs" onClick={() => copy(prompt, '그림 설명')}>설명 복사</button>
              <button className="btn xs" onClick={genImage}>외부 그림 생성(유료·기본 꺼짐)</button>
            </div>
            <div className="small muted mt-8">외부 도구로 만든 그림은 첨부파일로 올리고 'AI로 만든 그림'에 표시하세요. 실제 사진처럼 쓰지 않습니다.{cfg && ` 외부 그림 생성 상태: ${cfg.imageGen.available ? '사용 가능' : '사용 불가'} — ${cfg.imageGen.reasons.join(', ')}`}</div>
          </div>}
        </div>
      </div>
    </div>
  );
}
// QR 미리보기 자리(실제 QR은 서버 출력에서 생성)
const qrPlaceholder = '<svg viewBox="0 0 7 7"><path fill="#1B2B4B" d="M0 0h3v3h-3zM4 0h3v3h-3zM0 4h3v3h-3zM4 4h1v1h-1zM6 6h1v1h-1zM5 5h1v1h-1z"/></svg>';

function CommonFields({ s, upd }) {
  return <div className="grid2 mt-8">
    <label><div className="label">기관명</div><input className="input" value={s.orgName} onChange={(e) => upd({ orgName: e.target.value })} /></label>
    <label><div className="label">표시 날짜</div><input className="input" value={s.dateText} onChange={(e) => upd({ dateText: e.target.value })} /></label>
    <label style={{ gridColumn: '1 / -1' }}><div className="label">출처 표시</div><input className="input" value={s.sourceNote} onChange={(e) => upd({ sourceNote: e.target.value })} /></label>
  </div>;
}
function PosterEditor({ rec, s, upd }) {
  return <div className="grid2">
    <label><div className="label">포스터 종류</div><select className="input" value={s.posterType} onChange={(e) => upd({ posterType: e.target.value, picto: s.picto || POSTER_TYPES[e.target.value].picto })}>{Object.keys(POSTER_TYPES).map((t) => <option key={t}>{t}</option>)}</select></label>
    <label><div className="label">디자인</div><select className="input" value={s.design} onChange={(e) => upd({ design: e.target.value })}>{Object.keys(DESIGNS).map((t) => <option key={t}>{t}</option>)}</select></label>
    <label><div className="label">크기</div><select className="input" value={s.size} onChange={(e) => upd({ size: e.target.value })}>{Object.entries(SIZES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select><div className="small muted">{SIZES[s.size].px.join('×')}px{SIZES[s.size].print ? ' · 300dpi 인쇄용' : ' · 화면용'}</div></label>
    <label><div className="label">제목</div><input className="input" value={s.headline} onChange={(e) => upd({ headline: e.target.value })} /></label>
    <label style={{ gridColumn: '1 / -1' }}><div className="label">부제</div><input className="input" value={s.sub} onChange={(e) => upd({ sub: e.target.value })} /></label>
    <label style={{ gridColumn: '1 / -1' }}><div className="label">수칙(한 줄에 하나, 최대 6)</div><textarea className="input" rows={5} value={lines(s.bullets)} onChange={(e) => upd({ bullets: toLines(e.target.value) })} /></label>
    <div style={{ gridColumn: '1 / -1' }}><ImageFields rec={rec} value={s.image} onChange={(v) => upd({ image: v })} allowPicto picto={s.picto} onPicto={(p) => upd({ picto: p })} /></div>
    <label><div className="label">QR 주소(http·https만)</div><input className="input" value={s.qr.url} placeholder="https://" onChange={(e) => upd({ qr: { ...s.qr, url: e.target.value } })} /></label>
  </div>;
}
function CardsEditor({ rec, s, upd, page, setPage }) {
  const i = Math.min(page, s.cards.length - 1); const c = s.cards[i];
  const setCard = (patch) => { const cards = s.cards.slice(); cards[i] = { ...cards[i], ...patch }; upd({ cards }); };
  const move = (d) => { const j = i + d; if (j < 0 || j >= s.cards.length) return; const cards = s.cards.slice(); [cards[i], cards[j]] = [cards[j], cards[i]]; upd({ cards }); setPage(j); };
  return <div>
    <div className="grid2">
      <label><div className="label">디자인</div><select className="input" value={s.design} onChange={(e) => upd({ design: e.target.value })}>{Object.keys(DESIGNS).map((t) => <option key={t}>{t}</option>)}</select></label>
      <label><div className="label">카드 크기</div><select className="input" value={s.cardSize} onChange={(e) => upd({ cardSize: e.target.value })}>{Object.keys(CARD_SIZES).map((t) => <option key={t}>{t}</option>)}</select></label>
    </div>
    <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
      <b className="small">{i + 1} / {s.cards.length}번 카드</b>
      <button className="btn xs" onClick={() => move(-1)} disabled={i === 0}>▲ 앞으로</button><button className="btn xs" onClick={() => move(1)} disabled={i === s.cards.length - 1}>▼ 뒤로</button>
      <button className="btn xs" disabled={s.cards.length >= 12} onClick={() => { const cards = s.cards.slice(); cards.splice(i + 1, 0, { title: '새 카드', body: [NEEDS_INPUT] }); upd({ cards }); setPage(i + 1); }}>+ 카드 추가</button>
      <button className="btn xs" disabled={s.cards.length <= 1} onClick={() => { upd({ cards: s.cards.filter((_, k) => k !== i) }); setPage(Math.max(0, i - 1)); }}>삭제</button>
    </div>
    {c && <div className="mt-8">
      <label><div className="label">카드 제목</div><input className="input" value={c.title} onChange={(e) => setCard({ title: e.target.value })} /></label>
      <label><div className="label">본문(한 줄에 하나)</div><textarea className="input" rows={4} value={lines(c.body)} onChange={(e) => setCard({ body: toLines(e.target.value) })} /></label>
      <ImageFields rec={rec} value={c.image} onChange={(v) => setCard({ image: v })} allowPicto picto={c.picto} onPicto={(p) => setCard({ picto: p })} />
    </div>}
  </div>;
}
function WebtoonEditor({ rec, s, upd }) {
  const step = s.step; const setStep = (n) => upd({ step: n });
  const setCut = (i, patch) => { const cuts = s.cuts.slice(); cuts[i] = { ...cuts[i], ...patch }; upd({ cuts }); };
  const names = s.characters.map((c) => c.name);
  return <div>
    <div className="row mb-8" style={{ gap: 4, flexWrap: 'wrap' }}>{WEBTOON_STEPS.map((t, i) => <button key={t} className={`btn xs ${step === i + 1 ? 'primary' : ''}`} onClick={() => setStep(i + 1)}>{i + 1}. {t}</button>)}</div>
    {step === 1 && <div className="small">제목: <b>{rec.data.title}</b>. 근로자가 한 번에 이해할 한 가지 행동을 주제로 정하세요. 제목은 위 '기본정보 → 수정'에서 바꿉니다.</div>}
    {step === 2 && <div className="small">근거 자료: {(rec.data.sourceIds || []).length}건(아래 '연결 자료' 탭). 근거 자료를 바꾸려면 새로 만드세요. 실제 재해를 쓸 때는 사업장·인물을 알아볼 수 없게 각색합니다.</div>}
    {step === 3 && <label><div className="label">핵심 메시지</div><input className="input" value={s.message} onChange={(e) => upd({ message: e.target.value })} /></label>}
    {step === 4 && <div>
      {s.characters.map((c, i) => <div key={i} className="row mb-8" style={{ gap: 6 }}><input className="input" value={c.name} placeholder="가상 이름(예: 작업자 A)" onChange={(e) => { const ch = s.characters.slice(); ch[i] = { ...c, name: e.target.value }; upd({ characters: ch }); }} /><input className="input" value={c.role} placeholder="역할" onChange={(e) => { const ch = s.characters.slice(); ch[i] = { ...c, role: e.target.value }; upd({ characters: ch }); }} /><button className="btn xs" onClick={() => upd({ characters: s.characters.filter((_, k) => k !== i) })}>삭제</button></div>)}
      {s.characters.length < 4 && <button className="btn xs" onClick={() => upd({ characters: [...s.characters, { name: `작업자 ${'ABCD'[s.characters.length]}`, role: '' }] })}>+ 등장인물</button>}
      <div className="small muted mt-8">실명·연락처·실제 소속을 쓰지 마세요. 실명처럼 보이면 등록이 막힙니다.</div>
    </div>}
    {step === 5 && <div>
      <div className="small mb-8">컷 수 {s.cuts.length} / 10</div>
      <div className="row" style={{ gap: 6 }}><button className="btn xs" disabled={s.cuts.length >= 10} onClick={() => upd({ cuts: [...s.cuts, { scene: NEEDS_INPUT, narration: '', lines: [] }] })}>+ 컷 추가</button><button className="btn xs" disabled={s.cuts.length <= 1} onClick={() => upd({ cuts: s.cuts.slice(0, -1) })}>마지막 컷 삭제</button></div>
    </div>}
    {step === 6 && s.cuts.map((c, i) => <label key={i}><div className="label">#{i + 1} 장면 설명</div><input className="input" value={c.scene} onChange={(e) => setCut(i, { scene: e.target.value })} /></label>)}
    {step === 7 && s.cuts.map((c, i) => <div key={i} className="card card-b mb-8">
      <b className="small">#{i + 1}</b>
      <input className="input" value={c.narration} placeholder="내레이션(선택)" onChange={(e) => setCut(i, { narration: e.target.value })} />
      {[0, 1, 2].map((k) => <div key={k} className="row mt-8" style={{ gap: 6 }}>
        <select className="input" style={{ width: 'auto' }} value={c.lines[k]?.who || names[0] || ''} onChange={(e) => { const l = c.lines.slice(); l[k] = { who: e.target.value, text: l[k]?.text || '' }; setCut(i, { lines: l }); }}>{names.map((n) => <option key={n}>{n}</option>)}</select>
        <input className="input grow" value={c.lines[k]?.text || ''} placeholder="대사" onChange={(e) => { const l = c.lines.slice(); l[k] = { who: l[k]?.who || names[0] || '', text: e.target.value }; setCut(i, { lines: l.filter(Boolean) }); }} />
      </div>)}
    </div>)}
    {step === 8 && s.cuts.map((c, i) => <div key={i} className="mb-8"><div className="small"><b>#{i + 1}</b> {c.scene}</div><ImageFields rec={rec} value={c.image} onChange={(v) => setCut(i, { image: v })} /></div>)}
    {step === 9 && <div className="small"><div className="card card-b mb-8">※ {WEBTOON_DISCLAIMER}</div>면책 문구는 지울 수 없고 항상 출력됩니다. 아래 '출처 표시'를 확인하세요. 그림마다 출처·이용 조건이 있어야 합니다.</div>}
    {step === 10 && <div className="small">위 '확인 필요' 목록을 모두 확인한 뒤 PNG·PDF로 내려받거나 자료실에 등록하세요. 개인정보 의심 항목이 있으면 등록되지 않습니다.</div>}
    <div className="row mt-8" style={{ gap: 6 }}><button className="btn xs" disabled={step <= 1} onClick={() => setStep(step - 1)}>이전 단계</button><button className="btn xs primary" disabled={step >= 10} onClick={() => setStep(step + 1)}>다음 단계</button></div>
  </div>;
}
function TbmEditor({ s, upd }) {
  return <div className="grid2">
    <label><div className="label">장소</div><input className="input" value={s.place} onChange={(e) => upd({ place: e.target.value })} /></label>
    <label><div className="label">작업 내용</div><input className="input" value={s.work} onChange={(e) => upd({ work: e.target.value })} /></label>
    {[['hazards', '오늘의 위험요인'], ['rules', '안전수칙'], ['checks', '작업 전 확인사항'], ['emergency', '비상시 조치']].map(([k, l]) => <label key={k}><div className="label">{l}(한 줄에 하나)</div><textarea className="input" rows={4} value={lines(s[k])} onChange={(e) => upd({ [k]: toLines(e.target.value) })} /></label>)}
    <label><div className="label">참석자 확인 빈칸 행 수</div><input className="input" type="number" min={5} max={30} value={s.attendeeRows} onChange={(e) => upd({ attendeeRows: Number(e.target.value) })} /><div className="small muted">이름·서명은 비워 두며 자동으로 채우지 않습니다.</div></label>
  </div>;
}
function HomepageEditor({ rec, s, upd, copy }) {
  const setSec = (i, patch) => { const sections = s.sections.slice(); sections[i] = { ...sections[i], ...patch }; upd({ sections }); };
  const html = homepageHtml(s, { imgSrc: s.image ? 'images/그림.png' : '' }); const text = homepageText(s);
  return <div>
    <label><div className="label">제목</div><input className="input" value={s.title} onChange={(e) => upd({ title: e.target.value })} /></label>
    <label><div className="label">요약</div><textarea className="input" rows={2} value={s.summary} onChange={(e) => upd({ summary: e.target.value })} /></label>
    {s.sections.map((x, i) => <div key={i} className="card card-b mt-8">
      <div className="row" style={{ gap: 6 }}><input className="input grow" value={x.heading} placeholder="소제목" onChange={(e) => setSec(i, { heading: e.target.value })} /><button className="btn xs" onClick={() => upd({ sections: s.sections.filter((_, k) => k !== i) })}>삭제</button></div>
      <textarea className="input mt-8" rows={4} value={lines(x.paragraphs)} placeholder="문단(한 줄에 하나)" onChange={(e) => setSec(i, { paragraphs: toLines(e.target.value) })} />
    </div>)}
    {s.sections.length < 8 && <button className="btn xs mt-8" onClick={() => upd({ sections: [...s.sections, { heading: '', paragraphs: [NEEDS_INPUT] }] })}>+ 소제목</button>}
    <div className="mt-8"><ImageFields rec={rec} value={s.image} onChange={(v) => upd({ image: v })} /></div>
    <div className="grid2 mt-16">
      <div><div className="row between"><b className="small">HTML 원고</b><button className="btn xs" onClick={() => copy(html, 'HTML')}>HTML 복사</button></div><textarea className="input small mt-8" rows={10} readOnly value={html} /></div>
      <div><div className="row between"><b className="small">텍스트 원고</b><button className="btn xs" onClick={() => copy(text, '텍스트')}>텍스트 복사</button></div><textarea className="input small mt-8" rows={10} readOnly value={text} /></div>
    </div>
  </div>;
}

// ───────── 그림 라이브러리·템플릿·외부 생성 설정 ─────────
export function CreativeImagesPage() {
  const store = useStore();
  const [lib, setLib] = useState(null); const [cfg, setCfg] = useState(null); const [form, setForm] = useState(null);
  useEffect(() => {
    if (!store.canEdit) { setLib([]); return; } // 편집 권한 전용 API(3.5-B: 열람자·사업장 오류 알림 방지)
    api.get('/api/creative/images').then((r) => setLib(r.items)).catch((e) => { store.toast(e.message, 'error'); setLib([]); });
    api.get('/api/creative/config').then((c) => { setCfg(c); setForm({ enabled: c.imageGen.enabled, provider: c.imageGen.provider, costPerImage: c.imageGen.costPerImage ?? '', currency: c.imageGen.currency }); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const saveGen = async () => { try { const st = await api.put('/api/creative/image-settings', form); setCfg({ ...cfg, imageGen: st }); store.toast('저장했습니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  const open = async (id) => { try { const r = await api.get(`/api/files/${id}/url?inline=1`); window.open(r.url, '_blank', 'noopener'); } catch (e) { store.toast(e.message, 'error'); } };
  return (
    <div>
      <PageHead crumb={CRUMB} title="그림 라이브러리" desc="자료에 첨부된 PNG·JPG 그림과 기본 안전 기호 템플릿입니다. 그림을 쓸 때는 출처와 이용 조건을 입력합니다." />
      <CreativeNav />
      <div className="card card-b mb-16">
        <h4>기호 템플릿({Object.keys(PICTOS).length}종, 직접 그린 단순 도형)</h4>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 8 }}>{Object.entries(PICTOS).map(([k, v]) => <div key={k} className="small" style={{ textAlign: 'center' }}><div dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 220 220" style="width:80px;height:80px">${pictoSvg(k, 110, 110, 100)}</svg>` }} />{v}</div>)}</div>
        <div className="small muted mt-8">KS 안전표지 원본이 아닌 단순 도형입니다. 법정 안전표지가 필요한 곳에는 공식 규격 표지를 사용하세요.</div>
      </div>
      <div className="card card-b mb-16">
        <h4>첨부 그림({lib ? lib.length : '…'})</h4>
        {!lib ? <div className="muted">불러오는 중…</div> : !lib.length ? <Empty>첨부된 PNG·JPG 그림이 없습니다. 홍보물 상세의 '첨부파일' 탭에서 올리세요.</Empty> : <div className="table-wrap"><table className="tbl"><thead><tr><th>파일</th><th>자료</th><th>등록</th><th /></tr></thead><tbody>{lib.map((x) => <tr key={x.id}><td>{x.name}</td><td className="small"><Link to={`/${ENTITIES[store.get(x.recordId)?.type]?.path || 'records'}/${x.recordId}`}>{x.recordCode}</Link> {x.recordTitle}</td><td className="small">{String(x.uploadedAt || '').slice(0, 10)}</td><td><button className="btn xs" onClick={() => open(x.id)}>보기</button></td></tr>)}</tbody></table></div>}
      </div>
      {cfg && <div className="card card-b">
        <h4>외부 그림 생성(유료 서비스) — <Badge cls={cfg.imageGen.available ? 'green' : 'gray'}>{cfg.imageGen.available ? '사용 가능' : '사용 불가'}</Badge></h4>
        <div className="small">{cfg.imageGen.reasons.map((r) => <div key={r}>· {r}</div>)}</div>
        <div className="small muted mt-8">기본값은 꺼짐이며, 유료 서비스에 자동으로 가입하거나 결제하지 않습니다. 현재 연결된 그림 생성 서비스가 없어 생성 버튼은 비용·설명만 보여 주고 그림을 만들지 않습니다. 사용하려면 서비스 선택·인증정보 등록·비용 입력·운영비 설정의 일일 그림 한도가 필요합니다.</div>
        {store.isAdmin && form && <div className="grid2 mt-16">
          <label className="check"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> 사용(관리자)</label>
          <label><div className="label">서비스 이름(메모)</div><input className="input" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} /></label>
          <label><div className="label">1장당 비용</div><input className="input" type="number" min={0} value={form.costPerImage} onChange={(e) => setForm({ ...form, costPerImage: e.target.value })} /></label>
          <label><div className="label">통화</div><input className="input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></label>
          <div><button className="btn sm primary" onClick={saveGen}>저장</button></div>
        </div>}
      </div>}
    </div>
  );
}
