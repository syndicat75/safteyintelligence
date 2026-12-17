import React from 'react';
import { useStore, navigate } from '../store.jsx';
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
        <MiniList title="업종별 교육 콘텐츠" items={contents} more={`/contents?industries=${enc}`} render={(r) => `${r.data.contentType || ''} · ${r.data.status}`} />
        <MiniList title="안전보건 기술자료(자료실)" items={docs} more={`/library?industries=${enc}`} render={(r) => `${r.data.category || ''} · ${r.data.version || ''}`} />
      </div>
    </div>
  );
}

export { ENTITIES, Badge, Empty };
