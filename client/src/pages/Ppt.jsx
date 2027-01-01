// 3-4 교육 PPT 자동 제작 화면: 만들기(1~4단계) · 편집(5단계) · 출력·자료실 등록(6단계) · 주제 추천
// 5.5-I: 표준 구성 17종·난이도·글꼴, 흐름도·비교·핵심 메시지·아이콘 미리보기, 문장 하나 다듬기(AI), 그림 바로 올리기, 강사용 대본·내레이션·자막 초안
import { useUnsaved } from '../ux.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api } from '../api.js';
import { uploadTo } from '../firebase.js';
import { OPT, ENTITIES, download } from '../util.js';
import RecordList from '../components/RecordList.jsx';
import { PageHead, Badge, Link, Empty, DemoBadge } from '../components/ui.jsx';
import { PPT_STEPS, PPT_BLOCKS, PPT_STANDARD, BLOCK_LABEL, PPT_DESIGNS, PPT_RATIOS, PPT_LAYOUTS, PPT_LEGAL_NOTE, AI_IMAGE_LABEL, NEEDS_INPUT, DEFAULT_SIZES, PPT_FONT, PPT_FONTS, ICONS, DANGER_BLOCKS, COMPARE_HEADS, FLOW_MAX, boxesFor, flowBoxes, estimateMinutes } from '@shared/ppt.js';
import { EDU_LEVELS, levelOf } from '@shared/eduScript.js';

const CRUMB = '06. 안전보건 콘텐츠 제작 · 교육 PPT';
const SRC_TYPES = ['law_change', 'law', 'incident', 'hazard', 'regdoc', 'ra', 'checklist', 'info', 'content', 'nearmiss', 'goodcase'];

export function PptNav() {
  const { path } = useRoute();
  return <div className="row mb-16" style={{ gap: 6 }}>{[['/ppt/new', '교육 PPT 만들기'], ['/ppts', '교육 PPT 목록'], ['/ppt/topics', '교육 주제 추천'], ['/ppt/srt', '자막(SRT) 검사·교정']].map(([to, l]) => <button key={to} className={`btn xs ${path === to ? 'primary' : ''}`} onClick={() => navigate(to)}>{l}</button>)}</div>;
}
const LegalNote = () => <div className="card card-b mb-16 small" style={{ borderLeft: '4px solid var(--orange, #d97706)' }}>⚠ {PPT_LEGAL_NOTE}</div>;

export function PptListPage() {
  return <div><PageHead crumb={CRUMB} title="교육 PPT 목록" desc="근거 자료로 만든 교육 PPT 초안입니다. 근거가 없는 내용은 '(담당자 작성 필요)'로 표시되며, 담당자 검토 후 자료실에 등록합니다." /><PptNav /><LegalNote />
    <RecordList type="ppt" columns={['title', 'target', 'status', 'slideCount']} defaultSort="updatedAt" allowImport={false} /></div>;
}

// ───────── 1~4단계 ─────────
export function PptWizardPage() {
  const store = useStore();
  const { query } = useRoute();
  const [cfg, setCfg] = useState(null);
  const [step, setStep] = useState(0);
  // 5.5-F 이전 결과물 기반: ?from=<이전 PPT 번호>면 그 PPT의 형식(대상·비율·디자인·수강자·시간·업종·기관명)을 불러온다(내용·근거 자료는 새로 선택)
  const base = query.from ? store.get(query.from) : null; const prev = base?.type === 'ppt' && !base.deletedAt ? base.data : null;
  const [f, setF] = useState(() => ({ title: query.title || '', target: OPT.pptTargets.includes(query.target) ? query.target : OPT.pptTargets.includes(prev?.target) ? prev.target : OPT.pptTargets[0], purpose: '', audience: prev?.audience || '', industries: Array.isArray(prev?.industries) ? prev.industries : [], durationMin: prev?.durationMin || '', ratio: prev?.ratio === '4:3' ? '4:3' : '16:9', design: prev?.design || '화이트 기본', orgName: prev?.orgName || store.settings.orgName || '', fontFace: prev?.fontFace || PPT_FONT }))
  const [level, setLevel] = useState(null); // null이면 교육 대상에 따라 자동(기초·일반·심화)
  const [indOnly, setIndOnly] = useState(false);
  const lv = level || (EDU_LEVELS[prev?.level] && !query.target ? prev.level : levelOf(f.target));;
  const [src, setSrc] = useState(() => new Set(String(query.sources || '').split(',').map(Number).filter(Boolean)));
  const [blocks, setBlocks] = useState(null);
  const [q, setQ] = useState(''); const [qt, setQt] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!store.canEdit) return; api.get('/api/ppt/config').then((c) => { setCfg(c); setBlocks(new Set(c.byTarget?.[f.target] || c.defaults)); }).catch((e) => store.toast(e.message, 'error')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (cfg) setBlocks(new Set(cfg.byTarget?.[f.target] || cfg.defaults)); }, [f.target]); // eslint-disable-line react-hooks/exhaustive-deps
  // 5.5-I 업종별 교육내용: 고른 업종과 관련된 근거 자료(등록된 자료의 '업종' 값 기준)를 추천
  const indHit = (r) => f.industries.length > 0 && (r.data.industries || []).some((x) => f.industries.includes(x));
  const indRecs = useMemo(() => (f.industries.length ? SRC_TYPES.flatMap((t) => store.list(t)).filter(indHit).slice(0, 100) : []), [f.industries, store]); // eslint-disable-line react-hooks/exhaustive-deps
  const cands = useMemo(() => SRC_TYPES.filter((t) => !qt || t === qt).flatMap((t) => store.list(t)).filter((r) => (!q || JSON.stringify([r.code, r.data.title, r.data.name]).includes(q)) && (!indOnly || indHit(r))).slice(0, 200), [q, qt, store, indOnly, f.industries]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => setF({ ...f, [k]: v });
  const generate = async (ai) => {
    if (ai && !(await store.confirm('선택한 근거 자료의 관련 문장만 발췌해(개인정보 가림) AI로 슬라이드 문장 초안을 만듭니다. 결과는 검토 전 초안이며, 근거에 없는 조문 번호는 제외됩니다. 진행할까요?'))) return;
    setBusy(true);
    try {
      const r = await api.post('/api/ppts', { ...f, level: lv, durationMin: Number(f.durationMin) || null, sourceIds: [...src], blocks: PPT_BLOCKS.map((b) => b.key).filter((k) => blocks.has(k)), ai });
      await store.sync();
      store.toast(`슬라이드 ${r.slides.length}장을 만들었습니다.${r.ai ? ` AI 반영 ${r.ai.applied}장${r.ai.dropped ? `, 근거 없는 문장 ${r.ai.dropped}건 제외` : ''}` : ''}`);
      navigate(`/ppts/${r.record.id}`);
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const saveDefault = async () => {
    try { const byTarget = { ...(cfg.byTarget || {}), [f.target]: [...blocks] }; const r = await api.put('/api/ppt/blocks', { defaults: cfg.defaults, byTarget }); setCfg({ ...cfg, ...r }); store.toast(`'${f.target}' 기본 구성으로 저장했습니다.`); } catch (e) { store.toast(e.message, 'error'); }
  };
  if (!store.canEdit) return <div><PageHead crumb={CRUMB} title="교육 PPT 만들기" /><Empty>편집 권한이 필요합니다.</Empty></div>;
  return (
    <div>
      <PageHead crumb={CRUMB} title="교육 PPT 만들기" desc="근거 자료를 고르면 그 내용으로 슬라이드를 만듭니다. 근거가 없는 구성 요소는 지어내지 않고 '(담당자 작성 필요)'로 남깁니다." />
      <PptNav />
      {prev && <div className="notice mb-12" data-testid="ppt-from">이전 교육자료 <b>{base.code} {prev.title}</b>의 형식(대상 {prev.target || '-'} · 비율 {prev.ratio || '16:9'} · 디자인 {prev.design || '-'}{prev.audience ? ` · 수강자 ${prev.audience}` : ''}{prev.durationMin ? ` · ${prev.durationMin}분` : ''})을 불러왔습니다. 내용은 새로 고른 근거 자료로 만듭니다.</div>}
      <div className="row mb-16" style={{ gap: 4, flexWrap: 'wrap' }}>{PPT_STEPS.map((s, i) => <span key={s} className={`badge ${i === step ? 'blue' : i < step ? 'green' : 'gray'}`}>{i + 1}. {s}</span>)}</div>
      {!cfg || !blocks ? <div className="muted">불러오는 중…</div> : <div className="card card-b">
        {step === 0 && <div className="grid2">
          <label><div className="label">교육 제목 *</div><input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} /></label>
          <label><div className="label">교육 대상 구분</div><select className="input" value={f.target} onChange={(e) => set('target', e.target.value)}>{OPT.pptTargets.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label><div className="label">난이도</div><select className="input" data-testid="ppt-level" value={lv} onChange={(e) => setLevel(e.target.value)}>{Object.entries(EDU_LEVELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select><div className="small muted">교육 대상에 따라 자동으로 고릅니다(바꿀 수 있음). 슬라이드당 항목 수·기본 글자 크기·AI 문장 길이에 반영합니다.</div></label>
          <label><div className="label">교육 대상자</div><input className="input" value={f.audience} placeholder="예: 생산직 근로자" onChange={(e) => set('audience', e.target.value)} /></label>
          <label><div className="label">교육시간(분)</div><input className="input" type="number" value={f.durationMin} onChange={(e) => set('durationMin', e.target.value)} /><div className="small muted">법정 교육시간 충족 여부는 담당자가 확인합니다.</div></label>
          <label style={{ gridColumn: '1 / -1' }}><div className="label">교육 목적</div><textarea className="input" rows={3} value={f.purpose} onChange={(e) => set('purpose', e.target.value)} /></label>
          <div><div className="label">업종</div>{OPT.industries.map((i) => <label key={i} className="check small" style={{ marginRight: 10 }}><input type="checkbox" checked={f.industries.includes(i)} onChange={(e) => set('industries', e.target.checked ? [...f.industries, i] : f.industries.filter((x) => x !== i))} /> {i}</label>)}</div>
        </div>}
        {step === 1 && <div>
          <div className="row mb-8"><input className="input grow" placeholder="제목·관리번호 검색" value={q} onChange={(e) => setQ(e.target.value)} /><select className="input" style={{ width: 'auto' }} value={qt} onChange={(e) => setQt(e.target.value)}><option value="">전체 유형</option>{SRC_TYPES.map((t) => <option key={t} value={t}>{ENTITIES[t].label}</option>)}</select></div>
          {f.industries.length > 0 && <div className="notice mb-8" data-testid="ppt-ind">업종({f.industries.join(', ')}) 관련으로 등록된 자료 <b>{indRecs.length}</b>건{indRecs.length > 0 && <> · <button className="btn xs" onClick={() => setSrc(new Set([...src, ...indRecs.slice(0, 30).map((r) => r.id)]))}>업종 관련 자료 선택(최대 30건)</button> <label className="check small"><input type="checkbox" checked={indOnly} onChange={(e) => setIndOnly(e.target.checked)} /> 업종 관련만 보기</label></>}{!indRecs.length && ' — 자료의 업종 값이 비어 있으면 추천되지 않습니다.'}</div>}
          <div className="small mb-8">선택 {src.size}건 · 근거 자료의 제목·핵심 내용·원인·대책·수칙 문장만 사용합니다.</div>
          <div style={{ maxHeight: 420, overflow: 'auto' }}><table className="tbl compact"><tbody>{cands.map((r) => <tr key={r.id}><td style={{ width: 30 }}><input type="checkbox" checked={src.has(r.id)} onChange={(e) => { const n = new Set(src); e.target.checked ? n.add(r.id) : n.delete(r.id); setSrc(n); }} /></td><td className="small muted">{ENTITIES[r.type].label}</td><td><DemoBadge rec={r} /> {r.code} {r.data.title || r.data.name}</td></tr>)}</tbody></table></div>
        </div>}
        {step === 2 && <div>
          <div className="small muted mb-8">구성 요소 {PPT_BLOCKS.length}종(표준 구성 {PPT_STANDARD.length}종 + 추가 {PPT_BLOCKS.length - PPT_STANDARD.length}종) 중 원하는 것만 고릅니다(처음에는 교육 대상 '{f.target}' 기본 구성). 근거 자료가 없는 요소는 지어내지 않고 '작성 필요'로 표시됩니다.</div>
          <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn xs" data-testid="ppt-std17" onClick={() => setBlocks(new Set(PPT_STANDARD))}>표준 구성 {PPT_STANDARD.length}종 모두 선택</button>
            <button className="btn xs" onClick={() => setBlocks(new Set(cfg.byTarget?.[f.target] || cfg.defaults))}>대상별 기본 구성으로</button>
            <button className="btn xs" onClick={() => setBlocks(new Set())}>모두 해제</button>
            <span className="small">선택 {blocks.size}개</span>
          </div>
          <div className="label">표준 구성(교육자료 순서)</div>
          <div className="grid3 mb-8" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 4 }}>{PPT_STANDARD.map((k, i) => <label key={k} className="check small"><input type="checkbox" checked={blocks.has(k)} onChange={(e) => { const n = new Set(blocks); e.target.checked ? n.add(k) : n.delete(k); setBlocks(n); }} /> {i + 1}. {BLOCK_LABEL[k]}</label>)}</div>
          <div className="label">추가 구성 요소</div>
          <div className="grid3" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 4 }}>{PPT_BLOCKS.filter((b) => !b.std).map((b) => <label key={b.key} className="check small"><input type="checkbox" checked={blocks.has(b.key)} onChange={(e) => { const n = new Set(blocks); e.target.checked ? n.add(b.key) : n.delete(b.key); setBlocks(n); }} /> {b.label}</label>)}</div>
          <div className="small muted mt-4">슬라이드는 표준 구성 순서로 만들고, 추가 요소는 관련된 자리(예: 사고 원인은 사고 발생 과정 뒤)에 들어갑니다. 목차는 만든 슬라이드 제목으로 채웁니다.</div>
          {store.isAdmin && <button className="btn xs mt-8" onClick={saveDefault}>이 구성을 '{f.target}' 기본 구성으로 저장(관리자)</button>}
          <div className="grid2 mt-16">
            <label><div className="label">화면 비율</div><select className="input" value={f.ratio} onChange={(e) => set('ratio', e.target.value)}>{Object.keys(PPT_RATIOS).map((r) => <option key={r}>{r}</option>)}</select></label>
            <label><div className="label">디자인(흰색·네이비·블루)</div><select className="input" value={f.design} onChange={(e) => set('design', e.target.value)}>{Object.keys(PPT_DESIGNS).map((r) => <option key={r}>{r}</option>)}</select></label>
            <label><div className="label">표지 기관명</div><input className="input" value={f.orgName} onChange={(e) => set('orgName', e.target.value)} /></label>
            <label><div className="label">글꼴(PPTX)</div><input className="input" list="ppt-fonts" data-testid="ppt-font" value={f.fontFace} onChange={(e) => set('fontFace', e.target.value)} /><datalist id="ppt-fonts">{PPT_FONTS.map((x) => <option key={x} value={x} />)}</datalist><div className="small muted">PPTX에 그대로 지정됩니다(그 글꼴이 없는 PC는 PowerPoint가 다른 글꼴로 보여 줌). PDF·미리보기·넘침 검사는 Noto Sans KR 기준입니다.</div></label>
          </div>
        </div>}
        {step === 3 && <div>
          <p>제목: <b>{f.title || '(없음)'}</b> · {f.target} · 난이도 {lv} · 근거 자료 {src.size}건 · 구성 요소 {blocks.size}개 · {f.ratio} · {f.design} · 글꼴 {f.fontFace || PPT_FONT}</p>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" disabled={busy || !f.title || !blocks.size} onClick={() => generate(false)}>근거 자료로 만들기(AI 사용 안 함)</button>
            <button className="btn" disabled={busy || !f.title || !src.size || !cfg.ai?.ok} onClick={() => generate(true)}>AI 문장 초안 포함</button>
          </div>
          {!cfg.ai?.ok && <div className="small muted mt-8">AI 사용 불가: {cfg.ai?.reason}</div>}
          {!src.size && <div className="small muted mt-8">근거 자료가 없으면 대부분 슬라이드가 '작성 필요'로 만들어집니다.</div>}
        </div>}
        <div className="row mt-16" style={{ gap: 8 }}>{step > 0 && <button className="btn" onClick={() => setStep(step - 1)}>이전</button>}{step < 3 && <button className="btn primary" disabled={step === 0 && !f.title.trim()} onClick={() => setStep(step + 1)}>다음</button>}</div>
      </div>}
    </div>
  );
}

// ───────── 미리보기 ─────────
// 서버(PPTX·PDF·넘침 검사)와 같은 상자 위치(boxesFor·flowBoxes)를 쓴다. 글꼴은 Noto Sans KR 기준.
export function SlidePreview({ s, ratio, design, width = 320, imgUrl }) {
  const R = PPT_RATIOS[ratio] || PPT_RATIOS['16:9']; const d = PPT_DESIGNS[design] || PPT_DESIGNS['화이트 기본'];
  const k = width / (R.w * 72); const bx = boxesFor(ratio, s);
  const pos = (b) => ({ position: 'absolute', left: b.x * 72 * k, top: b.y * 72 * k, width: b.w * 72 * k, height: b.h * 72 * k, overflow: 'hidden' });
  const fs = (pt) => Math.max(5, pt * k * 1.0);
  const danger = DANGER_BLOCKS.has(s.block);
  const item = (t, mark) => { const [head, ...rest] = String(t).split(' — '); return danger && rest.length ? <><b style={{ color: '#b42318' }}>{head}</b> — {rest.join(' — ')}</> : <span style={{ color: String(t).includes(NEEDS_INPUT) ? '#c2410c' : undefined }}>{t}</span>; };
  const list = (items, b, mark = '•') => b && items?.length ? <div style={{ ...pos(b), fontSize: fs(s.fontSize), color: `#${d.text}`, lineHeight: 1.3 }}>{items.map((t, i) => <div key={i} style={{ display: 'flex', gap: 4, marginBottom: fs(s.fontSize) * 0.3 }}><span>{mark}</span><span>{item(t)}</span></div>)}</div> : null;
  const icon = ICONS[s.block];
  return (
    <div data-testid="ppt-preview" style={{ position: 'relative', width, height: R.h * 72 * k, background: `#${d.bg}`, border: '1px solid #cbd5e1', fontFamily: "'Noto Sans KR', sans-serif", overflow: 'hidden' }}>
      {s.layout === 'title' ? <>
        <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 18 * k, background: `#${d.accent}` }} />
        <div style={{ ...pos(bx.title), fontSize: fs(DEFAULT_SIZES.cover), fontWeight: 700, color: `#${d.titleBg || d.title}`, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{s.title}</div>
        <div style={{ ...pos(bx.body), fontSize: fs(s.fontSize), color: `#${d.sub}`, textAlign: 'center', whiteSpace: 'pre-line' }}>{s.bullets.join('\n')}</div>
      </> : <>
        {d.titleBg && <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: (bx.title.y + bx.title.h + 0.05) * 72 * k, background: `#${d.titleBg}` }} />}
        {bx.icon && icon && <div aria-label={icon.label} style={{ ...pos(bx.icon), background: `#${icon.color}`, color: '#fff', fontWeight: 700, fontSize: fs(18), display: 'flex', alignItems: icon.shape === 'tri' ? 'flex-end' : 'center', justifyContent: 'center', borderRadius: icon.shape === 'tri' ? 0 : '50%', clipPath: icon.shape === 'tri' ? 'polygon(50% 0, 100% 100%, 0 100%)' : undefined, paddingBottom: icon.shape === 'tri' ? fs(3) : 0 }}>{icon.glyph}</div>}
        <div style={{ ...pos(bx.title), fontSize: fs(DEFAULT_SIZES.title), fontWeight: 700, color: `#${d.title}`, display: 'flex', alignItems: 'center', borderBottom: d.titleBg ? 'none' : `2px solid #${d.accent}` }}>{s.title}</div>
        {danger && bx.body && s.layout !== 'flow' && <div style={{ position: 'absolute', left: (bx.body.x - 0.14) * 72 * k, top: (bx.body.y + 0.05) * 72 * k, width: Math.max(2, 0.06 * 72 * k), height: (bx.body.h - 0.1) * 72 * k, background: '#d9480f' }} />}
        {s.table && bx.body ? <div style={pos(bx.body)}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(Math.min(s.fontSize, 16)) }}><tbody>{[s.table.cols, ...s.table.rows].map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={{ border: '1px solid #b8c4d8', padding: 2, background: i === 0 ? `#${d.accent}` : undefined, color: i === 0 ? '#fff' : `#${d.text}` }}>{c}</td>)}</tr>)}</tbody></table></div>
          : s.layout === 'flow' && bx.body ? (() => { const steps = s.bullets.filter(Boolean).slice(0, FLOW_MAX); return flowBoxes(bx.body, steps.length).map((b, i) => <React.Fragment key={i}>
            <div data-testid="ppt-flow-step" style={{ ...pos(b), background: `#${danger ? 'FDF1EC' : d.band}`, border: `1px solid #${danger ? 'D9480F' : d.accent}`, borderRadius: 6 * k, padding: `${0.62 * 72 * k}px ${0.15 * 72 * k}px 0`, boxSizing: 'border-box', fontSize: fs(Math.min(s.fontSize, 20)), color: `#${d.text}`, lineHeight: 1.3 }}>
              <span style={{ position: 'absolute', left: 0.12 * 72 * k, top: 0.12 * 72 * k, width: 0.42 * 72 * k, height: 0.42 * 72 * k, borderRadius: '50%', background: `#${danger ? 'D9480F' : d.accent}`, color: '#fff', fontSize: fs(14), fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>{steps[i]}
            </div>
            {!b.last && <div style={{ position: 'absolute', left: (b.x + b.w + 0.08) * 72 * k, top: (b.y + b.h / 2 - 0.15) * 72 * k, fontSize: fs(18), color: `#${d.accent}`, lineHeight: 1 }}>▶</div>}
          </React.Fragment>); })()
          : s.layout === 'compare' ? <>{[[bx.head1, bx.body, s.bullets, '#b42318', '#fdf1f0', '×'], [bx.head2, bx.body2, s.bullets2, '#15803d', '#eef7f0', '○']].map(([hb, body, items, col, bg, mark], i) => <React.Fragment key={i}>
            <div style={{ ...pos(hb), background: col, color: '#fff', fontWeight: 700, fontSize: fs(18), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{COMPARE_HEADS[i]}</div>
            <div style={{ ...pos(body), background: bg }} />{list(items, body, mark)}
          </React.Fragment>)}</>
          : <>{list(s.bullets, bx.body)}{list(s.bullets2, bx.body2)}</>}
        {bx.image && (s.image ? <div style={{ ...pos(bx.image), display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#eef2f7' }}>{imgUrl ? <img src={imgUrl} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /> : <span className="small muted">그림</span>}</div>
          : <div data-testid="ppt-img-slot" style={{ ...pos(bx.image), display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f1f5f9', border: '1px dashed #94a3b8', boxSizing: 'border-box', color: '#64748b', fontSize: fs(14) }}>사진·일러스트 넣을 자리</div>)}
        {s.image && bx.caption && <div style={{ ...pos(bx.caption), fontSize: fs(10), color: `#${d.sub}` }}>{[s.image.ai ? AI_IMAGE_LABEL : '', s.image.caption, s.image.source && `출처: ${s.image.source}`].filter(Boolean).join(' · ')}</div>}
        {bx.key && <div data-testid="ppt-key" style={{ ...pos(bx.key), background: `#${d.band}`, border: `1px solid #${d.accent}`, borderLeft: `${Math.max(3, 0.12 * 72 * k)}px solid #${d.accent}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: fs(8), paddingLeft: 0.13 * 72 * k, fontSize: fs(16), fontWeight: 700, color: `#${d.text}`, whiteSpace: 'nowrap' }}><span style={{ color: `#${d.accent}` }}>핵심</span>{s.key}</div>}
      </>}
    </div>
  );
}

// ───────── 5~6단계: 편집·출력 (자료 상세 화면) ─────────
export function PptPanel({ rec }) {
  const store = useStore();
  const [d, setD] = useState(null);
  const [slides, setSlides] = useState([]);
  const [cur, setCur] = useState(0);
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState({ ratio: rec.data.ratio || '16:9', design: rec.data.design || '화이트 기본', logoFileId: rec.data.logoFileId || '', characterFileId: rec.data.characterFileId || '', fontFace: rec.data.fontFace || PPT_FONT, level: EDU_LEVELS[rec.data.level] ? rec.data.level : levelOf(rec.data.target) });
  const [cfg, setCfg] = useState(null); // AI 사용 가능 여부(문장 다듬기)
  const [sent, setSent] = useState({ idx: 0, style: '쉽게', cand: null });
  const [kit, setKit] = useState(null); // 교안·자막 미리보기
  const [kitTab, setKitTab] = useState('script');
  // 큰 미리보기 폭: 화면 폭이 바뀌어도(회전·창 크기) 칸에 맞춤(I-33, 처음 열 때의 창 폭으로 고정되어 모바일에서 가로로 넘쳤음)
  const bigRef = useRef(null); const [bigW, setBigW] = useState(() => Math.min(640, window.innerWidth - 60));
  useEffect(() => {
    const el = bigRef.current; if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { const w = Math.floor(el.clientWidth); if (w > 0) setBigW(Math.min(640, w)); }); ro.observe(el);
    return () => ro.disconnect();
  });
  const imgs = store.filesOf(rec.id).filter((f) => /\.(png|jpe?g)$/i.test(f.original_name));
  const load = () => api.get(`/api/ppts/${rec.id}/slides`).then((r) => { setD(r); setSlides(r.slides); setDirty(false); }).catch((e) => store.toast(e.message, 'error'));
  useEffect(() => { if (!store.canEdit) return; load(); api.get('/api/ppt/config').then(setCfg).catch(() => setCfg({ ai: { ok: false, reason: '확인 실패' } })); }, [rec.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSent((x) => ({ ...x, idx: 0, cand: null })); }, [cur]);
  // 슬라이드 편집·내려받기 API는 편집 권한만(서버 403) — 조회 전용 계정에는 불러오기 오류 대신 안내만(I-31)
  if (!store.canEdit) return <div className="card card-b mb-16 muted" data-testid="ppt-viewonly">교육 PPT 슬라이드 편집·내려받기는 편집 권한이 필요합니다. 이 계정은 위의 기본 정보만 볼 수 있습니다.</div>;
  if (!d) return <div className="card card-b mb-16 muted">슬라이드를 불러오는 중…</div>;
  const s = slides[cur];
  const upd = (patch) => { const n = slides.slice(); n[cur] = { ...n[cur], ...patch }; setSlides(n); setDirty(true); };
  const move = (dir) => { const j = cur + dir; if (j < 0 || j >= slides.length) return; const n = slides.slice(); [n[cur], n[j]] = [n[j], n[cur]]; setSlides(n); setCur(j); setDirty(true); };
  const add = () => { const n = slides.slice(); n.splice(cur + 1, 0, { id: `n${Date.now().toString(36)}`, block: 'custom', layout: 'bullets', title: '새 슬라이드', bullets: [NEEDS_INPUT], bullets2: [], notes: '', fontSize: 18, needsInput: true }); setSlides(n); setCur(cur + 1); setDirty(true); };
  const del = async () => { if (slides.length <= 1 || !(await store.confirm(`${cur + 1}번 슬라이드를 삭제할까요?`))) return; const n = slides.filter((_, i) => i !== cur); setSlides(n); setCur(Math.max(0, cur - 1)); setDirty(true); };
  const save = async () => { setBusy(true); try { const r = await api.put(`/api/ppts/${rec.id}/slides`, { slides, ...meta, logoFileId: Number(meta.logoFileId) || null, characterFileId: Number(meta.characterFileId) || null }); setSlides(r.slides); setD({ ...d, issues: r.issues, estMinutes: r.estMinutes }); setDirty(false); setKit(null); await store.sync(); store.toast('저장했습니다.'); return true; } catch (e) { store.toast(e.message, 'error'); return false; } finally { setBusy(false); } };
  // 5.5-I 문장 하나 다듬기(AI 초안 → 적용하면 편집 중 상태, 저장해야 반영)
  const polish = async () => {
    if (dirty && !(await save())) return;
    setBusy(true); try { const r = await api.post(`/api/ppts/${rec.id}/slides/${s.id}/sentence`, { field: 'bullets', index: sent.idx, style: sent.style }); setSent({ ...sent, cand: r }); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const applyCand = () => { const b = s.bullets.slice(); b[sent.cand.index] = sent.cand.text; upd({ bullets: b, ai: true }); setSent({ ...sent, cand: null }); store.toast('문장을 바꿨습니다. 저장해야 파일에 반영됩니다.'); };
  // 5.5-I 그림 바로 올리기(이 자료의 첨부파일로 등록한 뒤 이 슬라이드에 넣음)
  const uploadImage = async (file) => {
    if (!file) return;
    if (!/\.(png|jpe?g)$/i.test(file.name)) { store.toast('PNG·JPG 그림만 넣을 수 있습니다.', 'error'); return; }
    setBusy(true);
    try {
      const prep = await api.post('/api/files/prepare', { recordId: rec.id, files: [{ name: file.name, size: file.size, mime: file.type }] });
      const pf = prep.files[0]; if (pf.rejected) throw new Error(pf.rejected);
      await uploadTo(pf.path, file, () => {});
      const r = await api.post('/api/files/commit', { recordId: rec.id, files: [{ id: pf.id, path: pf.path, name: file.name, mime: file.type }] });
      if (!r.ids?.length) throw new Error((r.rejected || []).map((x) => x.reason).join(', ') || '그림을 등록하지 못했습니다.');
      await store.sync(); upd({ image: { ...(s.image || {}), fileId: r.ids[0] } }); store.toast('그림을 넣었습니다. 출처·이용 조건을 적고 저장하세요.');
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const loadKit = async () => { if (dirty && !(await save())) return; try { setKit(await api.get(`/api/ppts/${rec.id}/edukit`)); } catch (e) { store.toast(e.message, 'error'); } };
  const fileOut = async (path, name) => { if (dirty && !(await save())) return; try { download(await api.blob('GET', `/api/ppts/${rec.id}/${path}`), name); } catch (e) { store.toast(e.message, 'error'); } };
  const regen = async (mode) => {
    if (dirty && !(await save())) return;
    if (mode === 'ai' && !(await store.confirm('이 슬라이드를 근거 자료 발췌문으로 AI가 다시 씁니다(검토 전 초안). 진행할까요?'))) return;
    setBusy(true); try { const r = await api.post(`/api/ppts/${rec.id}/slides/${s.id}/regenerate`, { mode }); setSlides(r.slides); setD({ ...d, issues: r.issues }); store.toast('다시 만들었습니다.'); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const out = async (kind, q = '') => { if (dirty && !(await save())) return; try { download(await api.blob('GET', `/api/ppts/${rec.id}/${kind}${q}`), `${rec.data.title}${q ? '_인쇄용' : ''}.${kind}`); } catch (e) { store.toast(e.message, 'error'); } };
  const library = async () => {
    if (dirty && !(await save())) return;
    const body = {};
    for (;;) {
      try { const r = await api.post(`/api/ppts/${rec.id}/library`, body); await store.sync(); store.toast(`자료실에 등록했습니다(${r.doc.code}).`); return; } catch (e) {
        if (/검토 전 초안/.test(e.message) && !body.confirmDraft && (await store.confirm(`${e.message}\n초안 상태 그대로 자료실에 등록할까요?`))) { body.confirmDraft = true; continue; }
        if (/넘는 슬라이드/.test(e.message) && !body.confirmOverflow && (await store.confirm(`${e.message}\n그대로 등록할까요?`))) { body.confirmOverflow = true; continue; }
        if (!/검토 전 초안|넘는 슬라이드/.test(e.message)) store.toast(e.message, 'error');
        return;
      }
    }
  };
  const issuesOf = (sid) => (d.issues || []).filter((x) => x.id === sid);
  const est = estimateMinutes(slides);
  return (
    <div className="card card-b mb-16">
      <LegalNote />
      <div className="row between mb-8" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="small">슬라이드 <b>{slides.length}</b>장 · 예상 소요 약 <b>{est}</b>분{rec.data.durationMin ? ` / 교육시간 ${rec.data.durationMin}분` : ''} · 넘침 경고 {(d.issues || []).filter((x) => /넘침/.test(x.kind)).length} · 작성 필요 {(d.issues || []).filter((x) => x.kind === '작성 필요').length}{rec.data.aiUsed && <> · <Badge cls="orange">AI 초안 포함</Badge></>}</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <select className="input sm" style={{ width: 'auto' }} value={meta.ratio} onChange={(e) => { setMeta({ ...meta, ratio: e.target.value }); setDirty(true); }}>{Object.keys(PPT_RATIOS).map((r) => <option key={r}>{r}</option>)}</select>
          <select className="input sm" style={{ width: 'auto' }} value={meta.design} onChange={(e) => { setMeta({ ...meta, design: e.target.value }); setDirty(true); }}>{Object.keys(PPT_DESIGNS).map((r) => <option key={r}>{r}</option>)}</select>
          <select className="input sm" style={{ width: 'auto' }} aria-label="난이도" data-testid="ppt-panel-level" value={meta.level} onChange={(e) => { setMeta({ ...meta, level: e.target.value }); setDirty(true); }}>{Object.keys(EDU_LEVELS).map((k) => <option key={k} value={k}>난이도 {k}</option>)}</select>
          <input className="input sm" style={{ width: 120 }} aria-label="글꼴" list="ppt-fonts-panel" value={meta.fontFace} onChange={(e) => { setMeta({ ...meta, fontFace: e.target.value }); setDirty(true); }} /><datalist id="ppt-fonts-panel">{PPT_FONTS.map((x) => <option key={x} value={x} />)}</datalist>
          <select className="input sm" style={{ width: 'auto' }} value={meta.logoFileId} onChange={(e) => { setMeta({ ...meta, logoFileId: e.target.value }); setDirty(true); }}><option value="">로고 없음</option>{imgs.map((f) => <option key={f.id} value={f.id}>로고: {f.original_name}</option>)}</select>
          <select className="input sm" style={{ width: 'auto' }} value={meta.characterFileId} onChange={(e) => { setMeta({ ...meta, characterFileId: e.target.value }); setDirty(true); }}><option value="">캐릭터 없음</option>{imgs.map((f) => <option key={f.id} value={f.id}>캐릭터: {f.original_name}</option>)}</select>
          <button className="btn sm primary" disabled={busy || !dirty} onClick={save}>{dirty ? '저장' : '저장됨'}</button>
          <button className="btn sm" disabled={busy} onClick={() => out('pptx')}>PPTX</button>
          <button className="btn sm" disabled={busy} onClick={() => out('pdf')}>PDF</button>
          <button className="btn sm" disabled={busy} title="흰 바탕·제목 띠 없음(인쇄용)" onClick={() => out('pdf', '?print=1')}>PDF(인쇄용)</button>
          <button className="btn sm" disabled={busy} data-testid="ppt-handout" title="핵심 내용·퀴즈·정답지(별도 쪽). 브라우저에서 열어 인쇄하거나 PDF로 저장" onClick={async () => { if (dirty && !(await save())) return; try { download(await api.blob('GET', `/api/ppts/${rec.id}/handout`), `${rec.data.title}_유인물.html`); } catch (e) { store.toast(e.message, 'error'); } }}>유인물·정답지(인쇄용)</button>
          <button className="btn sm" disabled={busy} onClick={library}>자료실 등록</button>
        </div>
      </div>
      <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="ppt-edukit-bar">
        <span className="small muted">교안·영상 자료(슬라이드 문장으로 만든 초안, AI 사용 안 함):</span>
        <button className="btn xs" disabled={busy} data-testid="ppt-kit" onClick={() => (kit ? setKit(null) : loadKit())}>{kit ? '미리보기 닫기' : '대본·내레이션·자막 미리보기'}</button>
        <button className="btn xs" disabled={busy} data-testid="ppt-script" onClick={() => fileOut('script', `${rec.data.title}_강사용_발표대본.docx`)}>강사용 발표 대본(Word)</button>
        <button className="btn xs" disabled={busy} data-testid="ppt-narration" onClick={() => fileOut('narration', `${rec.data.title}_내레이션_원고.txt`)}>내레이션 원고(TXT)</button>
        <button className="btn xs" disabled={busy} data-testid="ppt-srt" onClick={() => fileOut('srt', `${rec.data.title}_자막_초안.srt`)}>자막 초안(SRT)</button>
        <button className="btn xs" onClick={() => navigate('/ppt/srt')}>기존 자막 교정</button>
      </div>
      {kit && <div className="card card-b mb-8" data-testid="ppt-kit-view">
        <div className="row mb-8" style={{ gap: 6 }}>{[['script', '강사용 발표 대본'], ['narration', '내레이션 원고'], ['srt', `자막 초안(${kit.cues.length}개)`]].map(([k2, l]) => <button key={k2} className={`btn xs ${kitTab === k2 ? 'primary' : ''}`} onClick={() => setKitTab(k2)}>{l}</button>)}<span className="small muted">난이도 {kit.level} · {kit.note}</span></div>
        <div style={{ maxHeight: 360, overflow: 'auto' }}>
          {kitTab === 'script' && kit.script.map((x) => <div key={x.id} className="mb-8"><b>{x.no}. {x.title || x.block}</b>{x.key && <span className="small"> · 핵심: {x.key}</span>}{(x.ai || x.needsInput) && <Badge cls="orange">{x.ai ? 'AI 초안' : '작성 필요'}</Badge>}<div className="small" style={{ whiteSpace: 'pre-line' }}>{x.text}</div></div>)}
          {kitTab === 'narration' && (kit.narration.length ? kit.narration.map((x) => <div key={x.id} className="mb-8"><b>[슬라이드 {x.no}] {x.title}</b><div className="small">{x.text}</div></div>) : <Empty>내레이션으로 바꿀 슬라이드 문장이 없습니다.</Empty>)}
          {kitTab === 'srt' && <><pre className="small" style={{ whiteSpace: 'pre-wrap' }}>{kit.srt}</pre>{kit.checks.length > 0 && <div className="small muted">길이·속도 경고 {kit.checks.length}개 — 실제 영상에 맞춰 시간을 조정하세요.</div>}</>}
        </div>
      </div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(170px, 210px) 1fr', gap: 12 }} className="ppt-edit">
        <div style={{ maxHeight: 640, overflow: 'auto' }}>
          {slides.map((x, i) => <div key={x.id} onClick={() => setCur(i)} style={{ cursor: 'pointer', marginBottom: 8, outline: i === cur ? '2px solid #1f5fd1' : 'none' }}>
            <div className="small">{i + 1}. {BLOCK_LABEL[x.block] || '직접 추가'} {x.ai && <Badge cls="orange">AI</Badge>} {issuesOf(x.id).length > 0 && <Badge cls="red">{issuesOf(x.id).length}</Badge>}</div>
            <SlidePreview s={x} ratio={meta.ratio} design={meta.design} width={190} />
          </div>)}
          <button className="btn xs" onClick={add}>+ 슬라이드 추가</button>
        </div>
        {s && <div>
          <div ref={bigRef} style={{ minWidth: 0 }}><SlidePreview s={s} ratio={meta.ratio} design={meta.design} width={bigW} /></div>
          {issuesOf(s.id).map((x, i) => <div key={i} className="small mt-8" style={{ color: '#c2410c' }}>⚠ {x.kind}: {x.detail}</div>)}
          <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn xs" onClick={() => move(-1)} disabled={cur === 0}>▲ 위로</button><button className="btn xs" onClick={() => move(1)} disabled={cur === slides.length - 1}>▼ 아래로</button>
            <button className="btn xs" onClick={del}>삭제</button>
            {BLOCK_LABEL[s.block] && <button className="btn xs" disabled={busy} onClick={() => regen('rule')}>근거 자료로 다시 만들기</button>}
            {BLOCK_LABEL[s.block] && <button className="btn xs" disabled={busy} onClick={() => regen('ai')}>AI로 다시 쓰기</button>}
          </div>
          <div className="grid2 mt-8">
            <label><div className="label">제목</div><input className="input" value={s.title} onChange={(e) => upd({ title: e.target.value })} /></label>
            <div className="row" style={{ gap: 8 }}>
              <label><div className="label">배치</div><select className="input" value={s.layout} onChange={(e) => upd({ layout: e.target.value })}>{Object.entries(PPT_LAYOUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label><div className="label">글자 크기(pt)</div><input className="input" type="number" min={10} max={40} value={s.fontSize} onChange={(e) => upd({ fontSize: Number(e.target.value) })} /></label>
            </div>
            {s.layout !== 'title' && <label style={{ gridColumn: '1 / -1' }}><div className="label">핵심 메시지(슬라이드 아래 띠 · 80자 이내 · 비우면 띠 없음)</div><input className="input" maxLength={80} data-testid="ppt-key-input" value={s.key || ''} placeholder="예: 청소 전 반드시 운전 정지·잠금" onChange={(e) => upd({ key: e.target.value })} /></label>}
            {s.layout !== 'table' && <label style={{ gridColumn: ['twoCol', 'compare'].includes(s.layout) ? undefined : '1 / -1' }}><div className="label">{s.layout === 'compare' ? `${COMPARE_HEADS[0]}(한 줄에 한 항목)` : s.layout === 'flow' ? `작업 단계(한 줄에 한 단계, 최대 ${FLOW_MAX}단계)` : '본문(한 줄에 한 항목)'}</div><textarea className="input" rows={7} value={s.bullets.join('\n')} onChange={(e) => upd({ bullets: e.target.value.split('\n'), needsInput: e.target.value.includes(NEEDS_INPUT) })} /></label>}
            {['twoCol', 'compare'].includes(s.layout) && <label><div className="label">{s.layout === 'compare' ? `${COMPARE_HEADS[1]}(한 줄에 한 항목)` : '오른쪽 본문'}</div><textarea className="input" rows={7} value={(s.bullets2 || []).join('\n')} onChange={(e) => upd({ bullets2: e.target.value.split('\n') })} /></label>}
            {s.layout !== 'table' && s.bullets.filter((b) => b.trim()).length > 0 && <div style={{ gridColumn: '1 / -1' }} className="card card-b" data-testid="ppt-sentence">
              <div className="label">문장 하나 다듬기(AI 초안 · 원래 문장에 없는 숫자·조문·법령 이름이 들어가면 반영하지 않음)</div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <select className="input sm" style={{ width: 'auto', maxWidth: 360 }} aria-label="다듬을 문장" value={sent.idx} onChange={(e) => setSent({ ...sent, idx: Number(e.target.value), cand: null })}>{s.bullets.map((b, k2) => <option key={k2} value={k2}>{k2 + 1}. {b.slice(0, 40)}</option>)}</select>
                <select className="input sm" style={{ width: 'auto' }} aria-label="다듬는 방식" value={sent.style} onChange={(e) => setSent({ ...sent, style: e.target.value, cand: null })}>{['쉽게', '짧게', '현장 말투', '외국인 근로자용', '맞춤법'].map((x) => <option key={x}>{x}</option>)}</select>
                <button className="btn xs" disabled={busy || !cfg?.ai?.ok} data-testid="ppt-polish" onClick={polish}>AI로 다듬기</button>
              </div>
              {cfg && !cfg.ai?.ok && <div className="small muted mt-4" data-testid="ppt-polish-off">AI 사용 불가: {cfg.ai?.reason || 'AI 미연동'} — 위 본문 칸에서 직접 고칠 수 있습니다.</div>}
              {sent.cand && <div className="notice mt-8" data-testid="ppt-polish-cand"><div className="small">원래 문장: {sent.cand.original}</div><div><b>제안({sent.cand.style}):</b> {sent.cand.text} <Badge cls="orange">AI 초안</Badge></div><div className="row mt-4" style={{ gap: 6 }}><button className="btn xs primary" onClick={applyCand}>이 문장으로 바꾸기</button><button className="btn xs" onClick={() => setSent({ ...sent, cand: null })}>그대로 두기</button></div></div>}
            </div>}
            {s.layout === 'table' && <label style={{ gridColumn: '1 / -1' }}><div className="label">표(첫 줄은 머리글, 칸은 | 로 구분)</div><textarea className="input" rows={7} value={s.table ? [s.table.cols, ...s.table.rows].map((r) => r.join(' | ')).join('\n') : ''} onChange={(e) => { const rows = e.target.value.split('\n').map((l) => l.split('|').map((c) => c.trim())); upd({ table: { cols: rows[0] || [], rows: rows.slice(1) } }); }} /></label>}
            {['image', 'imageText'].includes(s.layout) && <div style={{ gridColumn: '1 / -1' }} className="card card-b">
              <div className="label">그림(이 자료의 첨부파일 중 PNG·JPG — 여기서 바로 올리거나 아래 '첨부파일'에서 올립니다)</div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <select className="input" style={{ width: 'auto', minWidth: 200 }} value={s.image?.fileId || ''} onChange={(e) => upd({ image: e.target.value ? { ...(s.image || {}), fileId: Number(e.target.value) } : undefined })}><option value="">그림 없음(PPTX에는 넣을 자리만 표시)</option>{imgs.map((f) => <option key={f.id} value={f.id}>{f.original_name}</option>)}</select>
                {store.canEdit && <label className="btn xs">{s.image ? '다른 그림으로 바꾸기(올리기)' : '그림 올리기'}<input type="file" hidden accept=".png,.jpg,.jpeg" data-testid="ppt-img-upload" onChange={(e) => { uploadImage(e.target.files?.[0]); e.target.value = ''; }} /></label>}
              </div>
              <div className="small muted mt-4">그림은 원래 비율 그대로 상자 안에 맞춥니다(늘이거나 자르지 않음).</div>
              {s.image && <div className="grid2 mt-8">
                <label><div className="label">설명</div><input className="input" value={s.image.caption || ''} onChange={(e) => upd({ image: { ...s.image, caption: e.target.value } })} /></label>
                <label><div className="label">출처</div><input className="input" value={s.image.source || ''} placeholder="예: 당사 촬영, KOSHA 자료" onChange={(e) => upd({ image: { ...s.image, source: e.target.value } })} /></label>
                <label><div className="label">이용 조건(라이선스)</div><input className="input" value={s.image.license || ''} placeholder="예: 사내 촬영, 공공누리 1유형" onChange={(e) => upd({ image: { ...s.image, license: e.target.value } })} /></label>
                <label className="check small"><input type="checkbox" checked={!!s.image.ai} onChange={(e) => upd({ image: { ...s.image, ai: e.target.checked } })} /> AI로 만든 그림 — "{AI_IMAGE_LABEL}" 문구가 항상 함께 표시됩니다</label>
              </div>}
            </div>}
            <label style={{ gridColumn: '1 / -1' }}><div className="label">발표자 메모</div><textarea className="input" rows={3} value={s.notes || ''} onChange={(e) => upd({ notes: e.target.value })} /></label>
          </div>
          {s.sources?.length > 0 && <div className="small muted mt-8">근거: {s.sources.map((id) => store.get(id)).filter(Boolean).map((r) => <Link key={r.id} to={`/${ENTITIES[r.type].path}/${r.id}`}>{r.code} </Link>)}</div>}
        </div>}
      </div>
    </div>
  );
}

// ───────── 주제 추천 ─────────
export function PptTopicsPage() {
  const store = useStore();
  const [d, setD] = useState(null);
  const [crit, setCrit] = useState('');
  useEffect(() => { if (!store.canEdit) { setD({ topics: [], criteria: [], denied: true }); return; } api.get('/api/ppt/topics').then(setD).catch((e) => { store.toast(e.message, 'error'); setD({ topics: [], criteria: [] }); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = (d?.topics || []).filter((t) => !crit || t.criterion === crit);
  const make = (t) => navigate(`/ppt/new?title=${encodeURIComponent(t.topic)}&target=${encodeURIComponent(t.target || '')}&sources=${t.sourceIds.join(',')}`);
  return (
    <div>
      <PageHead crumb={CRUMB} title="교육 주제 추천" desc="등록된 법령 변경·재해사례·위험성평가·모의심사·교육 연간계획·기존 교육자료를 규칙으로 비교해 주제를 추천합니다(AI 사용 안 함). 근거 자료가 없는 추천은 '작성 필요'로 시작합니다." />
      <PptNav />
      {d?.denied ? <Empty>교육 주제 추천은 편집 권한(담당자 이상)이 필요합니다.</Empty> : !d ? <div className="muted">분석 중…</div> : <>
        <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}><button className={`btn xs ${!crit ? 'primary' : ''}`} onClick={() => setCrit('')}>전체 {d.topics.length}</button>{d.criteria.map((c) => <button key={c} className={`btn xs ${crit === c ? 'primary' : ''}`} onClick={() => setCrit(c)}>{c} {d.topics.filter((t) => t.criterion === c).length}</button>)}</div>
        {!rows.length ? <Empty>추천할 주제가 없습니다. 법령 변경·재해사례·교육 연간계획 등이 등록되면 추천됩니다.</Empty> : (
          <div className="card table-wrap"><table className="tbl"><thead><tr><th>우선순위</th><th>주제</th><th>추천 기준</th><th>추천 이유</th><th>근거 자료</th><th>근거 일자</th><th>권장 대상</th><th>업종</th><th>구분</th><th>예상 장수</th><th /></tr></thead>
            <tbody>{rows.map((t) => <tr key={t.no}><td><Badge cls={t.priority === '높음' ? 'red' : t.priority === '보통' ? 'orange' : 'gray'}>{t.priority}</Badge></td><td><b>{t.topic}</b></td><td className="small">{t.criterion}</td><td className="small">{t.reason}</td>
              <td className="small">{t.sources.length ? t.sources.map((s) => <div key={s.id}><Link to={`/${ENTITIES[s.type].path}/${s.id}`}>{s.code}</Link> {s.title}</div>) : <span className="muted">{t.basis}</span>}</td>
              <td className="small">{t.basisDate || '-'}</td><td className="small">{t.target}</td><td className="small">{(t.industries || []).join(', ') || '-'}</td>
              <td>{t.existing ? <><Badge cls="blue">갱신</Badge><div className="small"><Link to={`/ppts/${t.existing.id}`}>{t.existing.code}</Link></div></> : <Badge cls="green">신규</Badge>}</td>
              <td className="small">{t.slides}장</td><td>{store.canEdit && <button className="btn xs" onClick={() => make(t)}>이 주제로 만들기</button>}</td></tr>)}</tbody></table></div>
        )}
      </>}
    </div>
  );
}
