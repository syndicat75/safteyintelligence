import React from 'react';
import { useStore, useRoute, setQuery, navigate } from '../store.jsx';
import { titleOf, fmtDate } from '../util.js';
import { PageHead, Empty, Badge, Link, DemoBadge } from '../components/ui.jsx';
import { DiffView } from '../components/Panels.jsx';
import { articleDiff } from '@shared/articleDiff.js';
import { kstToday } from '../util.js';

const KIND_CLS = { 신설: 'green', 삭제: 'red', 수정: 'orange', 유지: 'gray' };
// 4.5-I 조문 단위 구분 + 시행일까지 남은 일수 + 원문/AI 정리 구분
function ArticleTable({ a, before, after }) {
  const d = articleDiff(before, after);
  const eff = a.data.effectiveAt; const left = eff ? Math.round((Date.parse(eff) - Date.parse(kstToday())) / 86400000) : null;
  return (
    <div className="mb-16" data-testid="article-diff">
      <div className="row mb-8" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Badge cls="indigo">진행 단계: {a.data.lawStatus || '미확인'}</Badge>
        {eff && <Badge cls={left != null && left >= 0 && left <= 30 ? 'red' : ''}>시행 {fmtDate(eff)}{left != null ? (left >= 0 ? ` · D-${left}` : ` · 시행 ${-left}일 지남`) : ''}</Badge>}
        {a.data.promulgatedAt && <Badge>공포 {fmtDate(a.data.promulgatedAt)}</Badge>}
        {(!a.data.applicability || /확인|검토|불명/.test(a.data.applicability)) && <Badge cls="orange">당사 적용 여부: 검토 필요</Badge>}
      </div>
      {d.ok ? <>
        <div className="small mb-8">{Object.entries(d.counts).map(([k, n]) => <Badge key={k} cls={KIND_CLS[k]}>{k} {n}</Badge>)}</div>
        <div className="table-wrap"><table className="tbl compact"><thead><tr><th>조문</th><th>구분</th><th>개정 전(원문)</th><th>개정 후(원문)</th></tr></thead>
          <tbody>{d.rows.filter((r) => r.kind !== '유지').map((r) => <tr key={r.article}><td className="nowrap">{r.article}</td><td><Badge cls={KIND_CLS[r.kind]}>{r.kind}</Badge></td><td className="small pre">{r.before.slice(0, 400)}</td><td className="small pre">{r.after.slice(0, 400)}</td></tr>)}</tbody></table></div>
      </> : <div className="notice warn small">{d.reason}</div>}
    </div>
  );
}

// 개정 전후 비교: (1) 한 변경사항의 개정 전/후, (2) 같은 법령의 두 버전 비교
export default function ComparePage() {
  const store = useStore();
  const { query } = useRoute();
  const changes = [...store.list('law_change')].sort((a, b) => (b.data.promulgatedAt || '').localeCompare(a.data.promulgatedAt || ''));
  const a = store.get(query.a);
  const b = query.b ? store.get(query.b) : null;
  const sameLaw = a ? changes.filter((c) => c.id !== a.id && c.data.lawId && c.data.lawId === a.data.lawId) : [];
  const before = b ? b.data.after : a?.data.before;
  const after = a?.data.after;
  return (
    <div>
      <PageHead crumb="05. 법령·제도 변경사항 분석" title="개정 전후 비교" desc="좌측은 개정 전, 우측은 개정 후 내용입니다. 삭제는 적색, 추가는 녹색, 변경 문장은 황색으로 표시하며 변경된 문자를 강조합니다." />
      <div className="card card-b mb-16">
        <div className="form-grid">
          <div><label className="label">비교할 변경사항</label>
            <select className="input" value={query.a || ''} onChange={(e) => setQuery({ a: e.target.value, b: '' })}><option value="">선택하세요</option>{changes.map((c) => <option key={c.id} value={c.id}>{c.demo && !String(c.data.title).includes('[DEMO]') ? '[DEMO] ' : ''}{c.data.title} ({fmtDate(c.data.promulgatedAt) || '공포일 미입력'})</option>)}</select></div>
          <div><label className="label">비교 기준 (선택)</label>
            <select className="input" value={query.b || ''} disabled={!a} onChange={(e) => setQuery({ b: e.target.value })}><option value="">이 변경사항의 '개정 전 내용'</option>{sameLaw.map((c) => <option key={c.id} value={c.id}>같은 법령의 다른 버전: {c.data.title} 개정 후 내용</option>)}</select>
            <div className="help">같은 법령·지침으로 등록된 과거 버전의 '개정 후 내용'과 비교할 수 있습니다.</div></div>
        </div>
      </div>
      {!a ? <div className="card"><Empty icon="⚖️">비교할 변경사항을 선택하세요. 변경사항이 없다면 <a href="/changes" onClick={(e) => { e.preventDefault(); navigate('/changes'); }}>변경사항 목록</a>에서 먼저 등록하세요.</Empty></div> : (
        <div className="card">
          <div className="card-h"><div><h2><DemoBadge rec={a} /> {titleOf(a)}</h2><div className="small muted">{store.get(a.data.lawId)?.data.name} {a.data.articles} · 공포 {fmtDate(a.data.promulgatedAt) || '-'} · 시행 {fmtDate(a.data.effectiveAt) || '-'} · 사내 적용 {fmtDate(a.data.companyApplyAt) || '-'}</div></div><Link className="btn sm" to={`/changes/${a.id}`}>상세 보기</Link></div>
          <div className="card-b">
            {a.data.keyChanges && <div className="notice info mb-16"><div><b>주요 변경사항</b> <Badge cls="orange">해석(AI 정리 또는 담당자 입력) — 원문 아님</Badge><div className="pre">{a.data.keyChanges}</div></div></div>}
            <div className="small muted mb-4"><Badge cls="green">법령 원문</Badge> 아래 조문 표와 문장 비교는 등록된 개정 전·후 원문 그대로입니다. '해석' 표시 항목은 AI 또는 담당자의 해석입니다.</div>
            <ArticleTable a={a} before={before} after={after} />
            <DiffView before={before} after={after} labels={[b ? `기준: ${titleOf(b)}` : '개정 전', '개정 후']} />
            {a.data.transition && <div className="mt-16"><Badge cls="indigo">경과조치·특례</Badge> <span className="pre">{a.data.transition}</span></div>}
          </div>
        </div>
      )}
    </div>
  );
}
