import React, { useMemo } from 'react';
import { useStore, navigate, useRoute, setQuery } from '../store.jsx';
import { findMasters, textOf, holdState, processState } from '@shared/match.js';
import { FLOW_CLOSED } from '../util.js';
import { titleOf, fmtDate, entityPath, ENTITIES } from '../util.js';
import { PageHead, Empty, Badge, DemoBadge, Link } from '../components/ui.jsx';

const SECTIONS = [['overview', '업종 개요'], ['processes', '주요 생산공정'], ['hazards', '공정별 유해위험요인'], ['equipment', '주요 기계·기구 및 설비'], ['laws', '주요 적용 법령'], ['measures', '위험성 감소대책'], ['sop', '안전작업절차'], ['techRefs', '안전보건 기술자료·위험성평가 참고자료']];

function MiniList({ title, items, more, render }) {
  return (
    <div className="card">
      <div className="card-h"><h2>{title} <span className="small muted">{items.length}</span></h2>{more && <Link className="small" to={more}>전체 →</Link>}</div>
      <div className="card-b tight">{items.length ? <ul className="wlist">{items.slice(0, 6).map((r) => <li key={r.id} onClick={() => navigate(entityPath(r))}><div className="wt"><div className="t"><DemoBadge rec={r} /> {titleOf(r)}</div><div className="small muted">{render?.(r)}</div></div></li>)}</ul> : <div className="empty" style={{ padding: 18 }}>관련 자료가 없습니다.</div>}</div>
    </div>
  );
}

export default function IndustryPage({ industry }) {
  const store = useStore();
  const profile = store.list('industry').find((r) => r.data.industry === industry);
  const has = (r) => (r.data.industries || []).includes(industry) || r.data.industry === industry;
  const tax = store.taxonomy[industry] || [];
  const info = store.list('info').filter(has).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const incidents = store.list('incident').filter(has);
  const contents = store.list('content').filter(has);
  const ra = store.list('ra').filter(has);
  const docs = store.list('doc').filter(has);
  const changes = store.list('law_change').filter(has);
  const enc = encodeURIComponent(industry);
  const edit = () => (profile ? store.openForm({ type: 'industry', record: profile }) : store.openForm({ type: 'industry', defaults: { industry }, goAfter: false }));
  return (
    <div>
      <PageHead crumb="04. 업종별 안전보건 정보" title={industry === '공통' ? '공통 산업안전보건' : `${industry} 업종`} desc="업종 개요·공정·유해위험요인 등은 사내 기준에 맞게 직접 작성하고, 아래 목록은 등록된 자료에서 업종 분류로 자동 집계됩니다.">
        {store.canEdit && <button className="btn" onClick={edit}>{profile ? '업종 정보 수정' : '업종 정보 작성'}</button>}
        {store.isAdmin && <Link className="btn" to="/settings?tab=taxonomy">공정·설비 분류 관리</Link>}
      </PageHead>
      {profile?.demo && <div className="notice demo mb-16">아래 업종 정보는 예시(DEMO) 내용입니다. 사내 공정·설비에 맞게 검토 후 수정하세요.</div>}
      <div className="card card-b mb-16"><div className="small muted mb-8">세부 공정·설비 분류 (클릭 시 관련 정보 검색)</div><div className="row" style={{ gap: 6 }}>{tax.map((t) => <button key={t} className="btn xs" onClick={() => navigate(`/info?subcategories=${encodeURIComponent(t)}&industries=${enc}`)}>{t} ({store.list('info').filter((r) => (r.data.subcategories || []).includes(t)).length + store.list('incident').filter((r) => (r.data.equipment || []).includes(t)).length})</button>)}</div></div>
      <FocusView industry={industry} />
      <div className="grid g2 mb-16">
        {SECTIONS.map(([k, l]) => (
          <div key={k} className={`card ${['hazards', 'measures'].includes(k) ? '' : ''}`}>
            <div className="card-h"><h2>{l}</h2></div>
            <div className="card-b pre">{profile?.data[k] || <span className="muted">작성되지 않았습니다.</span>}</div>
          </div>
        ))}
      </div>
      <div className="grid g3">
        <MiniList title="최근 신규 정보" items={info} more={`/info?industries=${enc}`} render={(r) => `${fmtDate(r.createdAt)} · ${r.data.reviewStatus}`} />
        <MiniList title="관련 산업재해 사례" items={incidents} more={`/incidents?industries=${enc}`} render={(r) => `${r.data.accidentType || ''} · ${fmtDate(r.data.occurredAt)}`} />
        <MiniList title="관련 법령 변경사항" items={changes} more={`/changes?industries=${enc}`} render={(r) => `시행 ${fmtDate(r.data.effectiveAt) || '-'}`} />
        <MiniList title="위험성평가 참고자료" items={ra} more={`/ra?industries=${enc}`} render={(r) => `${r.data.section} · ${r.data.topic || ''}`} />
        {/* 5.5-B 콘텐츠·자료실은 본사 내부 자료 — 볼 수 없는 계정(사업장)에는 늘 0건으로 보이므로 표시하지 않음 */}
        {store.canGo('/contents') && <MiniList title="업종별 교육 콘텐츠" items={contents} more={`/contents?industries=${enc}`} render={(r) => `${r.data.contentType || ''} · ${r.data.status}`} />}
        {store.canGo('/library') && <MiniList title="안전보건 기술자료(자료실)" items={docs} more={`/library?industries=${enc}`} render={(r) => `${r.data.category || ''} · ${r.data.version || ''}`} />}
      </div>
    </div>
  );
}

// 7. 공정·설비·위험요인 선택 → 관련 자료 모아보기(원문·원 자료로 연결만 하고 내용은 복사하지 않음)
function FocusView({ industry }) {
  const store = useStore();
  const { query } = useRoute();
  const inInd = (m) => industry === '공통' || !(m.data.industries || []).length || (m.data.industries || []).includes(industry);
  const masters = { process: store.list('process').filter((m) => m.data.active !== false && inInd(m)), equipment: store.list('equipment').filter((m) => m.data.active !== false && inInd(m)), hazard: store.list('hazard').filter((m) => m.data.active !== false) };
  const pick = { process: query.process || '', equipment: query.equipment || '', hazard: query.hazard || '' };
  const sel = Object.entries(pick).map(([t, id]) => id && masters[t].find((m) => String(m.id) === id)).filter(Boolean);
  const d = useMemo(() => {
    if (!sel.length) return null;
    const match = (r) => sel.every((m) => findMasters(textOf(r), [m]).length || (r.data[m.type === 'process' ? 'processes' : m.type === 'equipment' ? 'equipmentRefs' : 'hazards'] || []).map(String).some((v) => v === String(m.id) || v === m.data.name));
    const ind = (r) => industry === '공통' || !(r.data.industries || []).length || (r.data.industries || []).includes(industry);
    const L = (t) => store.list(t).filter((r) => ind(r) && match(r));
    const eq = sel.find((m) => m.type === 'equipment'); const pr = sel.find((m) => m.type === 'process');
    const hzNames = new Map();
    for (const m of sel) for (const h of (m.data.hazards || [])) { const hr = store.get(h); const n = hr ? hr.data.name : String(h); hzNames.set(n, (hzNames.get(n) || 0) + 1); }
    const incidents = L('incident');
    const accTypes = new Map(); for (const r of incidents) if (r.data.accidentType) accTypes.set(r.data.accidentType, (accTypes.get(r.data.accidentType) || 0) + 1);
    const sites = store.list('site').filter((s) => (!s.data.industry || industry === '공통' || s.data.industry === industry) && (!eq || holdState(s, eq.data.name) !== '미보유(확인됨)'));
    return {
      incidents, laws: [...L('law_change'), ...L('law')], guides: L('info'), checklists: L('checklist'), contents: L('content'), ra: L('ra'),
      tasks: L('task').filter((t) => (t.data.flow ? !FLOW_CLOSED.includes(t.data.flow) : !['완료', '보류', '해당 없음'].includes(t.data.status))),
      hazards: [...hzNames.keys()], accTypes: [...accTypes.entries()].sort((a, b) => b[1] - a[1]),
      sites: sites.map((s) => ({ s, eq: eq ? holdState(s, eq.data.name) : null, pr: pr ? processState(s, pr.data.name) : null })),
      lawText: sel.filter((m) => m.data.laws).map((m) => [m.data.name, m.data.laws]),
      raText: sel.filter((m) => m.data.raPoints).map((m) => [m.data.name, m.data.raPoints]),
    };
  }, [store, industry, pick.process, pick.equipment, pick.hazard]); // eslint-disable-line react-hooks/exhaustive-deps
  const Sel = ({ t, label }) => <select className="input sm" style={{ width: 'auto', maxWidth: 220 }} value={pick[t]} onChange={(e) => setQuery({ [t]: e.target.value })} aria-label={label}><option value="">{label} 전체</option>{masters[t].map((m) => <option key={m.id} value={m.id}>{m.data.name}</option>)}</select>;
  const Block = ({ title, items, render, empty = '관련 자료가 없습니다.' }) => (
    <div className="card"><div className="card-h"><h2>{title} <span className="small muted">{items.length}</span></h2></div>
      <div className="card-b tight">{items.length ? <ul className="wlist">{items.slice(0, 8).map((r) => <li key={r.id} onClick={() => navigate(entityPath(r))}><div className="wt"><div className="t"><DemoBadge rec={r} /> {titleOf(r)}</div><div className="small muted">{render?.(r)}</div></div></li>)}</ul> : <div className="empty" style={{ padding: 16 }}>{empty}</div>}{items.length > 8 && <div className="small muted" style={{ padding: '4px 12px' }}>외 {items.length - 8}건 — 목록 메뉴에서 검색하세요.</div>}</div></div>);
  return (
    <div className="card mb-16">
      <div className="card-h"><h2>공정·설비·위험요인별 모아보기</h2><div className="row" style={{ gap: 6, flexWrap: 'wrap' }}><Sel t="process" label="공정" /><Sel t="equipment" label="설비" /><Sel t="hazard" label="위험요인" />{sel.length > 0 && <button className="btn xs" onClick={() => setQuery({ process: '', equipment: '', hazard: '' })}>초기화</button>}</div></div>
      {!d ? <div className="card-b small muted">공정·설비·위험요인을 선택하면 관련 사고사례·법령·기술지침·체크리스트·교육자료·보유 사업장·진행 중 개선조치를 한 화면에서 볼 수 있습니다. (예: 레미콘 → 벨트컨베이어) 목록이 비어 있으면 환경설정 › 기준정보에서 해당 항목의 '매칭 키워드'를 보강하세요.</div> : (
        <div className="card-b">
          <div className="notice mb-8 small">선택: <b>{sel.map((m) => m.data.name).join(' + ')}</b> · 기준정보 이름·동의어·매칭 키워드가 본문에 나오거나 직접 연결된 자료(규칙 기반 관련 후보 — 적용 여부는 담당자가 판단)</div>
          <div className="grid g3">
            <Block title="1. 관련 사고사례" items={d.incidents} render={(r) => `${r.data.accidentType || ''} · ${fmtDate(r.data.occurredAt)}`} />
            <Block title="2. 관련 법령·법령 변경" items={d.laws} render={(r) => `${ENTITIES[r.type].label} · 시행 ${fmtDate(r.data.effectiveAt) || '-'}`} />
            <Block title="3. 기술지침·안전보건 정보" items={d.guides} render={(r) => `${(r.data.infoTypes || [])[0] || ''} · ${fmtDate(r.createdAt)}`} />
            <div className="card"><div className="card-h"><h2>4. 주요 유해·위험요인</h2></div><div className="card-b small">
              {d.hazards.length ? <div className="mb-8">기준정보 연결: {d.hazards.join(', ')}</div> : <div className="muted mb-8">기준정보에 연결된 위험요인이 없습니다.</div>}
              {d.accTypes.length ? <div>관련 사고 재해형태: {d.accTypes.map(([k, n]) => `${k}(${n})`).join(', ')}</div> : <div className="muted">관련 사고사례의 재해형태 정보 없음</div>}</div></div>
            <Block title="5. 점검 체크리스트" items={d.checklists} render={(r) => `${r.data.ctype || ''}${r.data.isTemplate ? ' · 양식' : ''}`} empty="관련 체크리스트가 없습니다. 재해사례 상세 › 유사사고·활용에서 초안을 만들 수 있습니다." />
            <Block title="6. 교육 자료" items={d.contents} render={(r) => `${r.data.contentType || ''} · ${r.data.status || ''}`} />
            <Block title="7. 위험성평가 자료" items={d.ra} render={(r) => `${r.data.section || ''}`} />
            <div className="card"><div className="card-h"><h2>8. 당사 해당 사업장 <span className="small muted">{d.sites.length}</span></h2></div><div className="card-b tight">{d.sites.length ? <table className="tbl compact"><tbody>{d.sites.map(({ s, eq, pr }) => <tr key={s.id}><td><Link to={entityPath(s)}>{s.data.name}</Link></td><td className="small">{eq && <Badge cls={eq === '보유' ? 'green' : 'gray'}>{eq}</Badge>} {pr && <Badge cls={pr === '수행' ? 'green' : 'gray'}>{pr}</Badge>}</td></tr>)}</tbody></table> : <div className="empty" style={{ padding: 16 }}>등록된 사업장이 없습니다. 환경설정 › 사업장에서 등록하세요.</div>}</div></div>
            <Block title="9. 진행 중 개선조치" items={d.tasks} render={(r) => `${r.data.flow || r.data.status || ''} · 기한 ${fmtDate(r.data.dueAt) || '-'}`} />
            <div className="card"><div className="card-h"><h2>10. 기준정보 참고(법령 조문·RA 검토사항)</h2></div><div className="card-b small pre">{d.lawText.length || d.raText.length ? <>{d.lawText.map(([n, t]) => <div key={n} className="mb-8"><b>{n} — 관련 법령</b><div>{t}</div></div>)}{d.raText.map(([n, t]) => <div key={`r${n}`} className="mb-8"><b>{n} — 위험성평가 검토사항</b><div>{t}</div></div>)}<div className="muted">기준정보에 입력된 내용이며 원문은 국가법령정보센터에서 확인하세요.</div></> : <span className="muted">기준정보에 입력된 법령·검토사항이 없습니다.</span>}</div></div>
          </div>
        </div>)}
    </div>
  );
}

export { ENTITIES, Badge, Empty };
