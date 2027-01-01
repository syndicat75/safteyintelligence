// 3-1 위험성평가 인정·재인정 심사관리 화면
// 원칙: 공식 기준에 등록된 배점만 사용 · AI 결과는 '검토 전 초안' · 모의심사는 내부 참고용(인정 보장 아님)
import { useUnsaved } from '../ux.js';
import React, { useMemo, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api, postLarge } from '../api.js';
import { OPT, titleOf, fmtDate, kstToday, dday, daysBetween, download } from '../util.js';
import RecordList from '../components/RecordList.jsx';
import { PageHead, Badge, Progress, Link, Empty, DemoBadge, Modal } from '../components/ui.jsx';
import { siteReadiness, READINESS_NOTE } from '@shared/certReadiness.js';
import { raContext } from '@shared/raSheet.js';
import { CERT_CLOSED, compareCriteria, sitePrepFromDiff, applicableCriteria, mockSummary, suggestValidUntil, certAlertHits, ALL_ALERT_DAYS } from '@shared/cert.js';

const CRUMB = '03. 위험성평가 · 인정·재인정 심사';
const siteName = (store, id) => store.get(id)?.data?.name || '-';
const DOC_DONE = ['등록 완료', '검토 완료', '해당 없음'];
const NEEDS_FIX = (it) => ['미충족', '일부 충족'].includes(it.met) || ['미흡 가능성', '증빙 부족', '일부 충족'].includes(it.aiStatus);
const DD = ({ d, closed }) => (d ? <><span className="nowrap">{fmtDate(d)}</span> {!closed && <Badge cls={d < kstToday() ? 'red' : daysBetween(kstToday(), d) <= 30 ? 'orange' : 'blue'}>{dday(d)}</Badge>}</> : <span className="muted">-</span>);

export function CertNav() {
  const { path } = useRoute();
  const items = [['/certs/hub', '종합현황'], ['/certs', '사업장별 인정현황'], ['/criteria', '최신 심사기준'], ['/criteria/changes', '기준 변경사항'], ['/mocks', '자체 모의심사'], ['/certdocs', '심사 준비서류'], ['/certs/improve', '미흡·개선'], ['/certs/schedule', '심사 일정'], ['/certs/history', '과거 결과·이력'], [`/library?category=${encodeURIComponent('인정·재인정심사 참고자료')}`, '자료실']];
  return <div className="row mb-16" style={{ gap: 6 }}>{items.map(([to, l]) => <button key={to} className={`btn xs ${path === to.split('?')[0] ? 'primary' : ''}`} onClick={() => navigate(to)}>{l}</button>)}</div>;
}

function latestMock(store, cert) {
  return store.list('mock').filter((m) => Number(m.data.certId) === cert.id || (!m.data.certId && String(m.data.site) === String(cert.data.site)))
    .sort((a, b) => (b.data.mockAt || b.createdAt).localeCompare(a.data.mockAt || a.createdAt))[0] || null;
}
function docStats(store, cert) {
  const docs = store.list('certdoc').filter((d) => String(d.data.site) === String(cert.data.site) && (!d.data.certId || Number(d.data.certId) === cert.id));
  const done = docs.filter((d) => DOC_DONE.includes(d.data.status)).length;
  return { total: docs.length, done, rate: docs.length ? Math.round((done / docs.length) * 100) : null };
}

// ───────── 종합현황 ─────────
export function CertHubPage() {
  const store = useStore();
  const today = kstToday();
  const certs = store.list('cert');
  const active = certs.filter((c) => !CERT_CLOSED.includes(c.data.status));
  const within = (d, n) => d && d >= today && daysBetween(today, d) <= n;
  const crit = store.list('criteria');
  const docs = store.list('certdoc');
  const fixes = store.list('mock').flatMap((m) => (m.data.items || []).filter(NEEDS_FIX).map((it) => ({ ...it, mock: m })));
  const openFix = fixes.filter((it) => it.improveStatus !== '개선 완료');
  const kpis = [
    ['관리 중인 심사', active.length, '건', '/certs'],
    ['180일 내 심사 예정', active.filter((c) => within(c.data.auditAt, 180)).length, '건', '/certs/schedule'],
    ['180일 내 인정 만료', certs.filter((c) => within(c.data.validUntil, 180)).length, '건', '/certs/schedule'],
    ['공식 확인 필요 기준', crit.filter((c) => c.data.status === '공식 확인 필요').length, '건', '/criteria'],
    ['미등록·보완 필요 서류', docs.filter((d) => !DOC_DONE.includes(d.data.status)).length, '건', '/certdocs'],
    ['개선 미완료 항목', openFix.length, '건', '/certs/improve'],
  ];
  return (
    <div>
      <PageHead crumb={CRUMB} title="인정·재인정 심사 종합현황" desc="사업장별 심사 일정·적용 기준·모의심사·준비서류 현황을 한 화면에서 봅니다. 모의심사 점수는 내부 참고용이며 공식 심사 결과와 다릅니다." />
      <CertNav />
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        {kpis.map(([k, v, u, to]) => <button key={k} className="kpi" onClick={() => navigate(to)}><div className="k">{k}</div><div className="v">{v}<small>{u}</small></div></button>)}
      </div>
      <div className="card">
        <div className="card-b table-wrap">
          {!certs.length ? <Empty>등록된 인정·재인정 심사가 없습니다. '사업장별 인정현황'에서 사업장별로 등록하세요.</Empty> : (
            <table className="tbl">
              <thead><tr><th>심사</th><th>사업장</th><th>구분</th><th>진행 상태</th><th>심사 예정일</th><th>인정 만료일</th><th>적용 기준 판단</th><th>최근 모의심사(내부 참고)</th><th>준비서류 등록</th></tr></thead>
              <tbody>{certs.sort((a, b) => (a.data.auditAt || '9999').localeCompare(b.data.auditAt || '9999')).map((c) => {
                const ap = applicableCriteria(crit, c.data);
                const m = latestMock(store, c); const s = m ? mockSummary(m.data.items) : null;
                const ds = docStats(store, c); const closed = CERT_CLOSED.includes(c.data.status);
                return (
                  <tr key={c.id}>
                    <td><Link to={`/certs/${c.id}`}><DemoBadge rec={c} /> {c.data.title}</Link></td>
                    <td>{siteName(store, c.data.site)}</td><td>{c.data.kind || '-'}</td><td><Badge v={c.data.status} /></td>
                    <td><DD d={c.data.auditAt} closed={closed || !!c.data.auditedAt} /></td><td><DD d={c.data.validUntil} closed={closed && c.data.status !== '인정 완료'} /></td>
                    <td><Badge cls={ap.state === '판단 근거 있음' ? 'green' : 'orange'}>{ap.state}</Badge><div className="small muted">{ap.criteria ? `${ap.criteria.data.name} ${ap.criteria.data.version}` : ''}</div></td>
                    <td>{s ? <><Link to={`/mocks/${m.id}`}>{s.rate == null ? '배점 확인 항목 없음' : `${s.rate}%`}</Link><div className="small muted">{fmtDate(m.data.mockAt)}</div></> : <span className="muted">미실시</span>}</td>
                    <td>{ds.total ? <><Progress value={ds.rate} /><div className="small muted">{ds.done}/{ds.total}</div></> : <span className="muted">목록 없음</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </div>
      </div>
      <SiteReadiness />
    </div>
  );
}

// 5-I 사업장별 준비 항목 비교(건수·누락만, 점수·순위 없음)
function SiteReadiness() {
  const store = useStore(); const today = kstToday();
  const sites = store.list('site');
  const rows = useMemo(() => siteReadiness(sites, { cert: store.list('cert'), mock: store.list('mock'), certdoc: store.list('certdoc'), criteria: store.list('criteria'), ra: store.list('ra'), obligation: store.list('obligation'), raCtx: (r) => raContext(store.linked(r.id), store.filesOf(r.id).length) }, today), [store, sites, today]);
  const n = (v) => (v == null ? <span className="muted">-</span> : v);
  return <div className="card mt-12" data-testid="cert-readiness"><div className="card-h"><h3>사업장별 준비 항목 비교</h3></div>
    <div className="card-b table-wrap"><p className="small muted">{READINESS_NOTE}</p>
      {!rows.length ? <Empty>등록된 사업장이 없습니다.</Empty> : <table className="tbl compact"><thead><tr><th>사업장</th><th>다음 심사</th><th>적용 기준</th><th>최근 모의심사</th><th className="num">필수 미충족·미평가</th><th className="num">증빙 부족</th><th className="num">개선 미완료</th><th className="num">준비서류</th><th className="num" title="작업표가 있는 평가 수(품질검토 12종 의견 수)">작업표 평가(검토 의견)</th><th className="num">이행 기한 경과</th><th>확인 필요</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.site}><td>{r.name}</td>
          <td>{r.auditAt ? <>{fmtDate(r.auditAt)} {r.dday != null && <Badge cls={r.dday < 0 ? 'red' : r.dday <= 30 ? 'orange' : ''}>{r.dday < 0 ? `D+${-r.dday}` : `D-${r.dday}`}</Badge>}</> : <span className="muted">-</span>}<div className="small muted">{r.certTitle}</div></td>
          <td className="small">{r.criteriaState || '-'}</td><td className="small">{r.mockAt ? fmtDate(r.mockAt) : '-'}</td>
          <td className="num">{n(r.requiredUnmet)}</td><td className="num">{n(r.evidenceShort)}</td><td className="num">{n(r.openFix)}</td>
          <td className="num">{r.docsTotal ? `${r.docsDone}/${r.docsTotal}` : '-'}</td><td className="num">{r.raSheets ? `${r.raSheets}(${r.raIssues})` : '-'}</td><td className="num">{r.oblTotal ? r.oblLate : '-'}</td>
          <td className="small">{r.gaps.length ? r.gaps.join(' · ') : <span className="muted">등록된 범위에서 누락 없음</span>}</td></tr>)}</tbody></table>}
    </div></div>;
}

// ───────── 사업장별 인정현황 ─────────
export function CertsPage() {
  const store = useStore();
  return (
    <div>
      <PageHead crumb={CRUMB} title="사업장별 인정현황" desc="사업장별 인정 여부·유효기간·심사 일정·결과를 관리합니다. 유효기간과 신청 가능 기간은 공식 기준을 담당자가 입력하며 시스템이 임의로 정하지 않습니다." />
      <CertNav />
      <RecordList type="cert" columns={['title', 'site', 'kind', 'status', 'auditAt', 'validUntil', 'result']} defaultSort="auditAt"
        cardExtra={(r) => { const m = latestMock(store, r); const s = m ? mockSummary(m.data.items) : null; return <div className="small muted">모의심사(내부 참고): {s?.rate != null ? `${s.rate}%` : '-'}</div>; }} />
    </div>
  );
}

// ───────── 심사기준 ─────────
export function CriteriaPage() {
  return (
    <div>
      <PageHead crumb={CRUMB} title="최신 심사기준 관리" desc="고용노동부 지침·인정 운영기준·심사표·KRAS 공지 등 공식 자료를 버전별로 등록합니다. 원문과 대조를 마친 기준만 '공식 확인 완료'로 바꾸고, 모의심사는 그 기준으로만 실시합니다." />
      <CertNav />
      <div className="notice warn mb-16">시스템은 심사기준·배점을 만들어 내지 않습니다. 공식 원문(첨부파일)을 등록하고, 심사항목은 원문 그대로 입력하거나 Excel 심사표에서 가져오세요.</div>
      <RecordList type="criteria" columns={['name', 'critKind', 'version', 'issuer', 'effectiveAt', 'status', 'lastCheckedAt']} defaultSort="effectiveAt"
        cardExtra={(r) => <span className="small muted">심사항목 {(r.data.items || []).length}개</span>} />
    </div>
  );
}

export function CriteriaChangesPage() {
  const store = useStore();
  const { query } = useRoute();
  const all = store.list('criteria');
  const pairs = all.filter((c) => c.data.prevId && store.get(c.data.prevId)).sort((a, b) => (b.data.effectiveAt || '').localeCompare(a.data.effectiveAt || ''));
  const [newId, setNewId] = useState(query.b || pairs[0]?.id || '');
  const cur = store.get(newId);
  const [oldId, setOldId] = useState(query.a || cur?.data.prevId || '');
  const prev = store.get(oldId);
  return (
    <div>
      <PageHead crumb={CRUMB} title="심사기준 변경사항" desc="등록된 두 버전의 심사항목·배점·판단기준을 비교합니다. 이전 기준은 삭제하지 않고 함께 보관합니다." />
      <CertNav />
      <div className="card card-b mb-16 row">
        <label className="small muted">이전 버전</label>
        <select className="input" style={{ maxWidth: 340 }} value={oldId} onChange={(e) => setOldId(Number(e.target.value) || '')}><option value="">선택</option>{all.map((c) => <option key={c.id} value={c.id}>{c.data.name} {c.data.version}</option>)}</select>
        <label className="small muted">신규 버전</label>
        <select className="input" style={{ maxWidth: 340 }} value={newId} onChange={(e) => { const v = Number(e.target.value) || ''; setNewId(v); const p = store.get(v)?.data.prevId; if (p) setOldId(p); }}><option value="">선택</option>{all.map((c) => <option key={c.id} value={c.id}>{c.data.name} {c.data.version}</option>)}</select>
      </div>
      {prev && cur ? <CriteriaDiff oldRec={prev} newRec={cur} /> : <Empty>비교할 두 버전을 선택하세요. 심사기준 상세에서 '이전 버전'을 지정하면 자동으로 짝지어집니다.</Empty>}
    </div>
  );
}

function CriteriaDiff({ oldRec, newRec }) {
  const store = useStore();
  const d = useMemo(() => compareCriteria(oldRec, newRec), [oldRec, newRec]);
  const prep = sitePrepFromDiff(d, store.list('cert'), (id) => siteName(store, id));
  const fmtPts = (v) => (v == null || v === '' ? '배점 미확인' : v);
  return (
    <div className="col gap-16">
      <div className="notice info">{d.note}</div>
      <div className="grid g4">
        <div className="card card-b"><div className="small muted">신설 항목</div><b style={{ fontSize: 22 }}>{d.added.length}</b></div>
        <div className="card card-b"><div className="small muted">삭제 항목</div><b style={{ fontSize: 22 }}>{d.removed.length}</b></div>
        <div className="card card-b"><div className="small muted">변경 항목(배점 변경 {d.pointsChanged.length})</div><b style={{ fontSize: 22 }}>{d.changed.length}</b></div>
        <div className="card card-b"><div className="small muted">총 배점</div><b style={{ fontSize: 22 }}>{fmtPts(d.totalBefore)} → {fmtPts(d.totalAfter)}</b></div>
      </div>
      {d.certImpact.length > 0 && <div className="notice warn"><b>인정 여부에 영향을 줄 수 있는 변경(검토 후보)</b><ul>{d.certImpact.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      <div className="card card-b table-wrap"><h3 className="mb-8">항목별 비교 (이전 | 신규)</h3>
        <table className="tbl compact"><thead><tr><th>구분</th><th>항목</th><th>변경 내용</th><th>이전</th><th>신규</th></tr></thead>
          <tbody>
            {d.added.map((x) => <tr key={`a${x.no}${x.item}`}><td><Badge cls="green">신설</Badge></td><td>{x.no} {x.item}</td><td>{x.required ? '필수 항목' : ''}</td><td className="muted">-</td><td className="pre">{x.criteria}{'\n'}배점: {fmtPts(x.points)}</td></tr>)}
            {d.removed.map((x) => <tr key={`r${x.no}${x.item}`}><td><Badge cls="red">삭제</Badge></td><td>{x.no} {x.item}</td><td /><td className="pre">{x.criteria}{'\n'}배점: {fmtPts(x.points)}</td><td className="muted">-</td></tr>)}
            {d.changed.flatMap((c) => c.fields.map((f, i) => <tr key={`c${c.no}${c.item}${f.field}`}><td>{i === 0 && <Badge cls="orange">변경</Badge>}</td><td>{i === 0 && `${c.no} ${c.item}`}</td><td>{f.field}{i === 0 && c.topics.length > 0 && <div className="small muted">{c.topics.join(', ')}</div>}</td><td className="pre">{String(f.from)}</td><td className="pre">{String(f.to)}</td></tr>))}
            {!d.added.length && !d.removed.length && !d.changed.length && <tr><td colSpan={5} className="muted">심사항목 입력값에 차이가 없습니다.</td></tr>}
          </tbody></table>
      </div>
      {d.textChanges.length > 0 && <div className="card card-b"><h3 className="mb-8">판단기준·경과조치 등 변경</h3>{d.textChanges.map((t) => <div key={t.field} className="mb-8"><b>{t.field}</b><div className="grid g2"><div className="pre small">{t.from || '(없음)'}</div><div className="pre small">{t.to || '(없음)'}</div></div></div>)}</div>}
      <div className="card card-b"><h3 className="mb-8">주제별 변경 (자동 분류 후보)</h3>
        {Object.entries(d.topics).map(([k, v]) => <div key={k} className="mb-8"><b>{k}</b> {v.length ? <ul>{v.map((x) => <li key={x}>{x}</li>)}</ul> : <span className="muted small">해당 없음</span>}</div>)}
      </div>
      <div className="card card-b"><h3 className="mb-8">사업장별 추가 준비사항(검토 후보)</h3>
        {!prep.length ? <Empty>진행 중인 인정·재인정 심사가 없습니다.</Empty> : prep.map((p) => <div key={p.certId} className="mb-8"><Link to={`/certs/${p.certId}`}>{p.siteName} · {p.title}</Link>{p.items.length ? <ul>{p.items.map((x) => <li key={x}>{x}</li>)}</ul> : <div className="muted small">추가 준비 후보 없음</div>}</div>)}
      </div>
    </div>
  );
}

// ───────── 모의심사·준비서류 목록 ─────────
export function MocksPage() {
  const store = useStore();
  const official = store.list('criteria').filter((c) => c.data.status === '공식 확인 완료' && (c.data.items || []).length);
  return (
    <div>
      <PageHead crumb={CRUMB} title="자체 모의심사" desc="공식 확인을 마친 심사기준의 항목·배점으로 자체 점검합니다. 결과는 내부 참고용이며 인정 여부를 보장하지 않습니다." />
      <CertNav />
      {!official.length && <div className="notice warn mb-16">모의심사에 쓸 수 있는 심사기준이 없습니다. '최신 심사기준'에서 공식 원문을 등록하고 심사항목을 입력한 뒤 상태를 '공식 확인 완료'로 바꾸세요.</div>}
      <RecordList type="mock" columns={['title', 'site', 'mockAt', 'state']} defaultSort="mockAt" newDefaults={{ mockAt: kstToday(), criteriaId: official[0]?.id || '' }}
        cardExtra={(r) => { const s = mockSummary(r.data.items); return <div><div className="small muted">자체평가 달성률(내부 참고)</div><Progress value={s.rate ?? 0} /></div>; }} />
    </div>
  );
}

export function CertDocsPage() {
  const store = useStore();
  const [site, setSite] = useState('');
  const [certId, setCertId] = useState('');
  const [pv, setPv] = useState(null);
  const certs = store.list('cert').filter((c) => !site || String(c.data.site) === String(site));
  const seed = async (preview) => {
    try {
      const r = await api.post('/api/certdocs/seed', { site: Number(site), certId: Number(certId) || null, preview });
      if (preview) setPv(r); else { await store.sync(); setPv(null); store.toast(`${r.created.length}건의 준비서류 점검 행을 만들었습니다(상태: 미등록).`); }
    } catch (e) { store.toast(e.message, 'error'); }
  };
  return (
    <div>
      <PageHead crumb={CRUMB} title="심사 준비서류" desc="사업장별 준비서류의 등록·최신성·보완 상태를 관리합니다. 법령상 의무 여부는 근거를 확인해 담당자가 구분하며, 시스템은 서명·날짜·참여기록을 만들지 않습니다." />
      <CertNav />
      {store.canEdit && <div className="card card-b mb-16">
        <div className="small muted mb-8">사업장 준비서류 목록 만들기 — 18개 자료 종류 중 아직 없는 항목을 '미등록' 상태로 추가합니다(문서 내용은 만들지 않음).</div>
        <div className="row">
          <select className="input" style={{ maxWidth: 240 }} value={site} onChange={(e) => { setSite(e.target.value); setCertId(''); setPv(null); }}><option value="">사업장 선택</option>{store.sites.map((s) => <option key={s.id} value={s.id}>{s.data.name}</option>)}</select>
          <select className="input" style={{ maxWidth: 300 }} value={certId} onChange={(e) => { setCertId(e.target.value); setPv(null); }}><option value="">심사 연결 안 함</option>{certs.map((c) => <option key={c.id} value={c.id}>{c.data.title}</option>)}</select>
          <button className="btn" disabled={!site} onClick={() => seed(true)}>미리보기</button>
          {pv && <button className="btn primary" disabled={!pv.todo.length} onClick={() => seed(false)}>{pv.todo.length}건 추가</button>}
        </div>
        {pv && <div className="small mt-8">추가 예정: {pv.todo.join(', ') || '없음(모두 등록됨)'}</div>}
      </div>}
      <RecordList type="certdoc" columns={['title', 'site', 'docType', 'docClass', 'status']} defaultSort="updatedAt" />
    </div>
  );
}

// ───────── 미흡사항 및 개선관리 ─────────
export function CertImprovePage() {
  const store = useStore();
  const [only, setOnly] = useState('open');
  const rows = store.list('mock').flatMap((m) => (m.data.items || []).filter(NEEDS_FIX).map((it) => ({ it, m })))
    .filter(({ it }) => only === 'all' || it.improveStatus !== '개선 완료')
    .sort((a, b) => (a.it.dueAt || '9999').localeCompare(b.it.dueAt || '9999'));
  const certImp = store.list('cert').filter((c) => (c.data.improvements || '').trim() && c.data.improveDone !== '개선 완료');
  return (
    <div>
      <PageHead crumb={CRUMB} title="미흡사항 및 개선관리" desc="모의심사 미흡 항목과 공식 심사 개선 요구사항을 모아 봅니다. 개선 업무는 모의심사 상세에서 항목을 선택해 생성합니다." />
      <CertNav />
      <div className="btn-group mb-8"><button className={`btn sm ${only === 'open' ? 'on' : ''}`} onClick={() => setOnly('open')}>미완료</button><button className={`btn sm ${only === 'all' ? 'on' : ''}`} onClick={() => setOnly('all')}>전체</button></div>
      <div className="card card-b table-wrap mb-16"><h3 className="mb-8">모의심사 미흡 항목 ({rows.length})</h3>
        {!rows.length ? <Empty>해당 항목이 없습니다.</Empty> : <table className="tbl compact"><thead><tr><th>사업장</th><th>항목</th><th>충족 여부</th><th>AI 검토(초안)</th><th>부족한 증빙</th><th>담당자</th><th>완료기한</th><th>개선상태</th><th>업무</th></tr></thead>
          <tbody>{rows.map(({ it, m }) => <tr key={m.id + it.id}><td>{siteName(store, m.data.site)}</td><td><Link to={`/mocks/${m.id}`}>{it.no} {it.item}</Link>{it.required && <Badge cls="red">필수</Badge>}</td><td>{it.met}</td><td>{it.aiStatus || '-'}</td><td className="small">{it.missingEvidence}</td><td>{it.owner}</td><td><DD d={it.dueAt} closed={it.improveStatus === '개선 완료'} /></td><td><Badge v={it.improveStatus} /></td><td>{it.taskId ? <Link to={`/tasks/${it.taskId}`}>{store.get(it.taskId)?.data.status || '업무'}</Link> : '-'}</td></tr>)}</tbody></table>}
      </div>
      <div className="card card-b"><h3 className="mb-8">공식 심사 개선 요구사항 (미완료 {certImp.length})</h3>
        {!certImp.length ? <Empty>미완료 개선 요구사항이 없습니다.</Empty> : certImp.map((c) => <div key={c.id} className="mb-8"><Link to={`/certs/${c.id}`}>{siteName(store, c.data.site)} · {c.data.title}</Link> <Badge v={c.data.improveDone || '확인 필요'} /><div className="pre small">{c.data.improvements}</div></div>)}
      </div>
    </div>
  );
}

// ───────── 심사 일정 관리 ─────────
export function CertSchedulePage() {
  const store = useStore();
  const today = kstToday();
  const ev = store.list('cert').flatMap((c) => [['applyPlanAt', '신청 예정'], ['appliedAt', '신청'], ['auditAt', '심사 예정'], ['auditedAt', '실제 심사'], ['validUntil', '인정 만료'], ['nextPrepAt', '다음 심사 준비']]
    .filter(([k]) => c.data[k]).map(([k, l]) => ({ c, k, l, d: c.data[k] })))
    .sort((a, b) => a.d.localeCompare(b.d));
  const upcoming = ev.filter((e) => e.d >= today); const past = ev.filter((e) => e.d < today).reverse().slice(0, 30);
  const rules = store.settings.certRules || {};
  const Row = ({ e }) => {
    const hits = certAlertHits(e.c, today).filter((h) => h.key === e.k);
    return <tr><td className="nowrap">{fmtDate(e.d)}</td><td>{e.d >= today ? <Badge cls={daysBetween(today, e.d) <= 30 ? 'orange' : 'blue'}>{dday(e.d)}</Badge> : <span className="muted">지남</span>}</td><td>{e.l}</td><td><Link to={`/certs/${e.c.id}`}>{e.c.data.title}</Link></td><td>{siteName(store, e.c.data.site)}</td><td className="small muted">{(e.c.data.alertDays?.length ? e.c.data.alertDays : ALL_ALERT_DAYS).map((n) => `D-${n}`).join(' ')}{hits.length ? ' · 오늘 알림 대상' : ''}</td></tr>;
  };
  return (
    <div>
      <PageHead crumb={CRUMB} title="심사 일정 관리" desc="신청·심사·인정 만료 일정을 모아 봅니다. 알림은 사업장별 D-day 설정(기본 D-180·120·90·60·30·14·7·3·1)에 따라 매일 아침 발송됩니다." />
      <CertNav />
      <div className="notice info mb-16">신청 가능 기간·유효기간 규칙: {rules.validYears ? `인정일로부터 ${rules.validYears}년${rules.minusOneDay ? '(전날까지)' : ''}` : '미설정'} · {rules.applyWindowDays ? `만료 ${rules.applyWindowDays}일 전부터 신청 가능` : '신청 가능 기간 미설정'} {rules.note && `· ${rules.note}`} — 환경설정 &gt; 일반에서 공식 기준을 입력합니다.</div>
      <div className="card card-b table-wrap mb-16"><h3 className="mb-8">다가오는 일정 ({upcoming.length})</h3>{!upcoming.length ? <Empty>예정된 일정이 없습니다.</Empty> : <table className="tbl compact"><thead><tr><th>일자</th><th>D-day</th><th>구분</th><th>심사</th><th>사업장</th><th>알림 기준</th></tr></thead><tbody>{upcoming.map((e) => <Row key={e.c.id + e.k} e={e} />)}</tbody></table>}</div>
      <div className="card card-b table-wrap"><h3 className="mb-8">지난 일정 (최근 30건)</h3>{!past.length ? <Empty>지난 일정이 없습니다.</Empty> : <table className="tbl compact"><thead><tr><th>일자</th><th /><th>구분</th><th>심사</th><th>사업장</th><th /></tr></thead><tbody>{past.map((e) => <Row key={e.c.id + e.k} e={e} />)}</tbody></table>}</div>
    </div>
  );
}

// ───────── 과거 심사결과 및 이력 ─────────
export function CertHistoryPage() {
  const store = useStore();
  const done = store.list('cert').filter((c) => c.data.auditedAt || c.data.result || CERT_CLOSED.includes(c.data.status))
    .sort((a, b) => (b.data.auditedAt || b.data.certifiedAt || '').localeCompare(a.data.auditedAt || a.data.certifiedAt || ''));
  return (
    <div>
      <PageHead crumb={CRUMB} title="과거 심사결과 및 이력" desc="실제 심사일·결과·기관 통보 점수·지적사항을 보관합니다. 기관이 통보한 결과만 입력하며 모의심사 점수와 구분합니다." />
      <CertNav />
      <div className="card card-b table-wrap">{!done.length ? <Empty>심사 결과가 등록된 자료가 없습니다.</Empty> : <table className="tbl"><thead><tr><th>사업장</th><th>심사</th><th>구분</th><th>실제 심사일</th><th>심사기관</th><th>결과</th><th>기관 통보 점수</th><th>인정번호</th><th>개선 요구</th></tr></thead>
        <tbody>{done.map((c) => <tr key={c.id}><td>{siteName(store, c.data.site)}</td><td><Link to={`/certs/${c.id}`}><DemoBadge rec={c} /> {c.data.title}</Link></td><td>{c.data.kind}</td><td>{fmtDate(c.data.auditedAt) || '-'}</td><td>{c.data.auditOrg || '-'}</td><td><Badge v={c.data.result || c.data.status} /></td><td>{c.data.officialScore || '미통보'}</td><td>{c.data.certNo || '-'}</td><td className="small">{(c.data.improvements || '').slice(0, 80)}{c.data.improveDone && <div><Badge v={c.data.improveDone} /></div>}</td></tr>)}</tbody></table>}</div>
    </div>
  );
}

// ═════════ 상세 패널 ═════════
export function CertPanel({ rec }) {
  const store = useStore();
  const today = kstToday();
  const d = rec.data;
  const ap = applicableCriteria(store.list('criteria'), d);
  const mocks = store.list('mock').filter((m) => Number(m.data.certId) === rec.id);
  const ds = docStats(store, rec);
  const rule = store.settings.certRules || {};
  const sug = suggestValidUntil(d.certifiedAt, rule);
  const applyFrom = d.validUntil && Number(rule.applyWindowDays) > 0 ? (() => { const t = new Date(`${d.validUntil}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - Number(rule.applyWindowDays)); return t.toISOString().slice(0, 10); })() : '';
  const official = store.list('criteria').filter((c) => c.data.status === '공식 확인 완료' && (c.data.items || []).length);
  const newMock = () => {
    const cid = d.criteriaId && official.some((c) => c.id === Number(d.criteriaId)) ? Number(d.criteriaId) : ap.criteria && official.includes(ap.criteria) ? ap.criteria.id : official[0]?.id;
    if (!cid) return store.toast('공식 확인 완료 상태이고 심사항목이 등록된 심사기준이 없어 모의심사를 시작할 수 없습니다.', 'error');
    store.openForm({ type: 'mock', links: [rec.id], defaults: { title: `${siteName(store, d.site)} 모의심사 ${today}`, site: d.site || '', certId: rec.id, criteriaId: cid, mockAt: today, state: '작성 중' } });
  };
  const report = () => {
    const m = mocks.sort((a, b) => (b.data.mockAt || '').localeCompare(a.data.mockAt || ''))[0];
    const s = m ? mockSummary(m.data.items, { auditAt: d.auditAt }) : null;
    const docs = store.list('certdoc').filter((x) => String(x.data.site) === String(d.site) && (!x.data.certId || Number(x.data.certId) === rec.id));
    const html = `<h1>심사 준비 보고서 (내부 참고용)</h1><p class="m">${esc(d.title)} · ${esc(siteName(store, d.site))} · 출력일 ${today}</p>
      <table><tr><th>심사 구분</th><td>${esc(d.kind || '-')}</td><th>진행 상태</th><td>${esc(d.status || '-')}</td></tr><tr><th>심사 예정일</th><td>${esc(d.auditAt || '-')} ${d.auditAt ? `(${dday(d.auditAt)})` : ''}</td><th>인정 만료일</th><td>${esc(d.validUntil || '-')}</td></tr>
      <tr><th>적용 기준 판단</th><td colspan="3">${esc(ap.state)} — ${esc(ap.reasons.join(' / '))}</td></tr></table>
      <h2>모의심사(내부 참고)</h2>${s ? `<p>${esc(m.data.title)} (${esc(m.data.mockAt || '')}) · 자체평가 ${s.total == null ? '배점 확인 항목 없음' : `${s.got}/${s.total} (${s.rate}%)`} · 필수 미충족·미평가 ${s.requiredUnmet.length} · 증빙 부족 ${s.evidenceShort.length} · 개선 완료율 ${s.improveRate ?? '-'}%</p>
      <table><tr><th>우선 개선 항목</th><th>충족 여부</th><th>부족한 증빙</th><th>담당·기한</th></tr>${s.priorities.map((it) => `<tr><td>${esc(`${it.no} ${it.item}`)}</td><td>${esc(it.met)}</td><td>${esc(it.missingEvidence)}</td><td>${esc(`${it.owner} ${it.dueAt}`)}</td></tr>`).join('')}</table>` : '<p>모의심사 미실시</p>'}
      <h2>준비서류 (${docs.filter((x) => DOC_DONE.includes(x.data.status)).length}/${docs.length})</h2><table><tr><th>자료 종류</th><th>구분</th><th>상태</th></tr>${docs.map((x) => `<tr><td>${esc(x.data.docType)}</td><td>${esc(x.data.docClass)}</td><td>${esc(x.data.status)}</td></tr>`).join('')}</table>
      <h2>기존 지적사항·예상 질의</h2><p class="pre">${esc(d.prevFindings || '-')}</p><p class="pre">${esc(d.qna || '-')}</p>
      <p class="m">※ 내부 참고용 자료이며 공식 인정 여부나 심사 결과를 보장하지 않습니다.</p>`;
    printHtml(`심사준비보고서_${siteName(store, d.site)}`, html);
  };
  return (
    <div className="mb-16">
      <div className="grid g3 mb-16">
        <div className="card card-b"><div className="small muted">주요 일정</div>
          <div>심사 예정일: <b>{fmtDate(d.auditAt) || '-'}</b> {d.auditAt && d.auditAt >= today && !d.auditedAt && <Badge cls="orange">{dday(d.auditAt)}</Badge>}</div>
          <div>인정 만료일: <b>{fmtDate(d.validUntil) || '-'}</b> {d.validUntil && <Badge cls={d.validUntil < today ? 'red' : 'orange'}>{dday(d.validUntil)}</Badge>}</div>
          {sug && sug !== d.validUntil && <div className="small muted">설정 기준 만료일 후보: {sug} (공식 인정서와 대조 후 입력)</div>}
          {applyFrom && <div className="small muted">설정 기준 신청 가능 시작일: {applyFrom}</div>}
          <div className="small muted">알림: {(d.alertDays?.length ? d.alertDays : ALL_ALERT_DAYS).map((n) => `D-${n}`).join(' ')}</div></div>
        <div className="card card-b"><div className="small muted">적용 심사기준 판단</div>
          <Badge cls={ap.state === '판단 근거 있음' ? 'green' : 'orange'}>{ap.state}</Badge>
          {ap.criteria && <div><Link to={`/criteria/${ap.criteria.id}`}>{ap.criteria.data.name} {ap.criteria.data.version}</Link></div>}
          <ul className="small" style={{ paddingLeft: 16, margin: '4px 0 0' }}>{ap.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          {d.criteriaId && <div className="small">담당자 지정 기준: <Link to={`/criteria/${d.criteriaId}`}>{titleOf(store.get(d.criteriaId) || { type: 'criteria', data: {} })}</Link></div>}</div>
        <div className="card card-b"><div className="small muted">공식 심사점수 (기관 통보)</div><div style={{ fontSize: 24, fontWeight: 800 }}>{d.officialScore || '미통보'}</div><div className="help">모의심사 점수와 구분됩니다.</div>
          <div className="small mt-8">준비서류 등록: {ds.total ? `${ds.done}/${ds.total} (${ds.rate}%)` : '목록 없음'}</div></div>
      </div>
      {store.canEdit && <div className="row mb-8">
        <button className="btn sm primary" onClick={newMock}>모의심사 실시</button>
        <button className="btn sm" onClick={() => navigate('/certdocs')}>증빙서류 확인</button>
        <button className="btn sm" onClick={() => navigate('/certs/improve')}>부족사항 분석</button>
        <button className="btn sm" onClick={() => store.openForm({ type: 'task', links: [rec.id], defaults: { title: `[개선조치] ${d.title}`.slice(0, 200), taskType: '재인정심사 준비', status: '미착수', site: d.site || null, startAt: today, memo: d.improvements || '' } })}>개선조치 등록</button>
        <button className="btn sm" onClick={report}>심사 준비보고서 작성</button>
      </div>}
      {mocks.length > 0 && <div className="small">모의심사: {mocks.map((m) => { const s = mockSummary(m.data.items); return <Link key={m.id} to={`/mocks/${m.id}`}>{fmtDate(m.data.mockAt)} {s.rate != null ? `${s.rate}%` : ''} · </Link>; })}</div>}
    </div>
  );
}

// 심사기준 상세: 심사항목 편집·파일에서 가져오기·이전 버전 비교
export function CriteriaPanel({ rec }) {
  const store = useStore();
  const [rows, setRows] = useState(() => (rec.data.items || []).map((x) => ({ ...x })));
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  const [imp, setImp] = useState(null);
  const [busy, setBusy] = useState(false);
  const files = store.filesOf(rec.id);
  const prev = rec.data.prevId ? store.get(rec.data.prevId) : null;
  const set = (i, k, v) => { const n = [...rows]; n[i] = { ...n[i], [k]: v }; setRows(n); setDirty(true); };
  const add = () => { setRows([...rows, { id: Math.random().toString(36).slice(2, 10), no: '', area: '', item: '', criteria: '', points: null, required: false, evidence: '', method: '', note: '' }]); setDirty(true); };
  const save = async () => {
    try { const r = await api.patch(`/api/records/${rec.id}`, { data: { items: rows.map((x) => ({ ...x, id: x.id || Math.random().toString(36).slice(2, 10), points: x.points === '' || x.points == null ? null : Number(x.points) })) } }); store.patchRecord(r.record); setRows(r.record.data.items.map((x) => ({ ...x }))); setDirty(false); store.toast('심사항목을 저장했습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  };
  const fromFile = async (fileId) => {
    setBusy(true);
    try { const r = await api.post(`/api/criteria/${rec.id}/items-from-file`, { fileId }); setImp({ ...r, pick: new Set(r.items.map((_, i) => i)) }); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const total = rows.some((x) => x.points == null || x.points === '') ? null : rows.reduce((s, x) => s + Number(x.points || 0), 0);
  const cell = (i, k, w = 120, area = false) => (area ? <textarea className="input" rows={2} style={{ minWidth: w }} value={rows[i][k] || ''} disabled={!store.canEdit} onChange={(e) => set(i, k, e.target.value)} />
    : <input className="input" style={{ minWidth: w }} value={rows[i][k] ?? ''} disabled={!store.canEdit} onChange={(e) => set(i, k, e.target.value)} />);
  return (
    <div className="card card-b mb-16">
      <div className="row mb-8"><h3 className="grow">심사항목·배점·평가기준 ({rows.length}개 · 총 배점 {total ?? '일부 배점 미확인'})</h3>
        {store.canEdit && <><button className="btn sm" onClick={add}>+ 항목 추가</button>
          {files.length > 0 && <select className="input" style={{ maxWidth: 260 }} value="" disabled={busy} onChange={(e) => e.target.value && fromFile(Number(e.target.value))}><option value="">첨부 원문에서 가져오기…</option>{files.map((f) => <option key={f.id} value={f.id}>{f.original_name}</option>)}</select>}
          <button className="btn sm primary" disabled={!dirty} onClick={save}>저장</button></>}
        {prev && <Link className="btn sm" to={`/criteria/changes?a=${prev.id}&b=${rec.id}`}>이전 버전과 비교</Link>}
      </div>
      <div className="help mb-8">원문에 적힌 항목·기준·배점만 입력합니다. 배점이 원문에 없으면 비워 두세요(모의심사에서 '배점 미확인'으로 처리되고 점수를 만들지 않습니다). {rec.data.status !== '공식 확인 완료' && <b>현재 '공식 확인 필요' 상태라 모의심사에 사용할 수 없습니다.</b>}</div>
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>번호</th><th>평가영역</th><th>평가항목</th><th>평가기준</th><th>배점</th><th>필수</th><th>확인 증빙</th><th>평가방법</th><th>비고</th><th /></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id || i}><td>{cell(i, 'no', 60)}</td><td>{cell(i, 'area', 120)}</td><td>{cell(i, 'item', 180, true)}</td><td>{cell(i, 'criteria', 240, true)}</td>
          <td><input className="input" type="number" min={0} style={{ width: 70 }} value={r.points ?? ''} disabled={!store.canEdit} onChange={(e) => set(i, 'points', e.target.value === '' ? null : Number(e.target.value))} /></td>
          <td><input type="checkbox" checked={!!r.required} disabled={!store.canEdit} onChange={(e) => set(i, 'required', e.target.checked)} /></td><td>{cell(i, 'evidence', 160, true)}</td><td>{cell(i, 'method', 120)}</td><td>{cell(i, 'note', 120)}</td>
          <td>{store.canEdit && <button className="btn xs" onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }}>삭제</button>}</td></tr>)}
          {!rows.length && <tr><td colSpan={10} className="muted">등록된 심사항목이 없습니다.</td></tr>}</tbody></table></div>
      {imp && <Modal title="원문에서 가져온 항목 (초안)" size="lg" onClose={() => setImp(null)} footer={<><button className="btn" onClick={() => setImp(null)}>닫기</button><button className="btn primary" disabled={!imp.pick.size} onClick={() => { setRows([...rows, ...imp.items.filter((_, i) => imp.pick.has(i)).map((x) => ({ id: Math.random().toString(36).slice(2, 10), no: x.no || '', area: x.area || '', item: x.item || '', criteria: x.criteria || '', points: x.points ?? null, required: !!x.required, evidence: x.evidence || '', method: x.method || '', note: x.note || '' }))]); setDirty(true); setImp(null); store.toast('선택 항목을 추가했습니다. 원문과 대조 후 저장하세요.'); }}>선택 {imp.pick.size}개 추가</button></>}>
        <div className="notice warn mb-8">{imp.note} (추출 상태: {imp.status})</div>
        {!imp.items.length ? <Empty>가져올 수 있는 항목이 없습니다.</Empty> : <div className="table-wrap"><table className="tbl compact"><thead><tr><th /><th>번호</th><th>영역</th><th>항목</th><th>기준</th><th>배점</th><th>위치</th></tr></thead><tbody>{imp.items.map((x, i) => <tr key={i}><td><input type="checkbox" checked={imp.pick.has(i)} onChange={() => { const p = new Set(imp.pick); p.has(i) ? p.delete(i) : p.add(i); setImp({ ...imp, pick: p }); }} /></td><td>{x.no}</td><td>{x.area}</td><td>{x.item}</td><td className="small">{x.criteria}</td><td>{x.points ?? '미확인'}</td><td className="small muted">{x.note}</td></tr>)}</tbody></table></div>}
      </Modal>}
    </div>
  );
}

// 모의심사 상세
export function MockPanel({ rec }) {
  const store = useStore();
  const cert = rec.data.certId ? store.get(rec.data.certId) : null;
  const crit = store.get(rec.data.criteriaId);
  const items = rec.data.items || [];
  const s = mockSummary(items, { auditAt: cert?.data.auditAt || '' });
  const [sel, setSel] = useState(new Set());
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState('');
  const toggle = (id) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  const aiReview = async () => {
    if (sel.size > 8) return store.toast('AI 검토는 한 번에 8개 항목까지 선택할 수 있습니다.', 'error');
    if (!(await store.confirm(`선택한 ${sel.size || Math.min(items.length, 8)}개 항목을 같은 사업장 준비서류 첨부(관련 부분 발췌)로 AI 검토합니다.\n개인정보는 마스킹되며 결과는 검토 전 초안입니다. 진행할까요?`))) return;
    setBusy('ai');
    try { const r = await api.post(`/api/mocks/${rec.id}/ai-review`, { itemIds: [...sel] }); store.patchRecord(r.record); store.toast(r.called === false ? r.note : r.cached ? '이전 검토 결과를 재사용했습니다.' : 'AI 검토 초안을 반영했습니다.'); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const tasks = async () => {
    try { const r = await api.post(`/api/mocks/${rec.id}/tasks`, { itemIds: [...sel] }); store.patchRecord(r.record); await store.sync(); setSel(new Set()); store.toast(`개선 업무 ${r.created.length}건을 만들었습니다.`); } catch (e) { store.toast(e.message, 'error'); }
  };
  const xlsx = async () => { try { download(await api.blob('GET', `/api/mocks/${rec.id}/xlsx`), `모의심사_${siteName(store, rec.data.site)}_${kstToday()}.xlsx`); } catch (e) { store.toast(e.message, 'error'); } };
  const pdf = () => printHtml(`모의심사_${siteName(store, rec.data.site)}`, `<h1>위험성평가 자체 모의심사 결과</h1><p class="warn">※ ${esc(s.label)}</p>
    <p class="m">${esc(rec.data.title)} · ${esc(siteName(store, rec.data.site))} · 기준: ${esc(crit ? `${crit.data.name} ${crit.data.version}` : '-')} · 모의심사일 ${esc(rec.data.mockAt || '-')}</p>
    ${summaryHtml(s)}<h2>항목별 평가</h2><table><tr><th>번호</th><th>평가항목</th><th>배점</th><th>자체평가</th><th>충족 여부</th><th>AI 검토(초안)</th><th>부족한 증빙</th><th>개선 권장</th><th>담당·기한·상태</th></tr>
    ${items.map((it) => `<tr><td>${esc(it.no)}</td><td>${esc(it.item)}</td><td>${it.points ?? '배점 미확인'}</td><td>${it.selfScore ?? ''}</td><td>${esc(it.met)}</td><td>${esc(it.aiStatus)}</td><td>${esc(it.missingEvidence)}</td><td>${esc(it.recommend)}</td><td>${esc(`${it.owner} ${it.dueAt} ${it.improveStatus}`)}</td></tr>`).join('')}</table>`);
  if (!crit) return <div className="notice danger mb-16">적용 심사기준을 찾을 수 없습니다.</div>;
  return (
    <div className="mb-16">
      <div className="notice warn mb-8"><b>내부 참고용</b> — {s.label} 점수는 공식 기준({crit.data.name} {crit.data.version}, {crit.data.status})의 배점과 담당자가 확정한 자체평가로만 계산합니다.</div>
      <div className="grid g4 mb-8">
        <Metric k="전체 점수(자체평가)" v={s.total == null ? '배점 확인 항목 없음' : `${s.got} / ${s.total}`} sub={s.rate != null ? `${s.rate}%` : ''} />
        <Metric k="필수항목 미충족·미평가" v={s.requiredUnmet.length} />
        <Metric k="증빙 부족 항목" v={s.evidenceShort.length} />
        <Metric k="미평가 항목" v={s.unrated.length} />
        <Metric k="배점 미확인 항목" v={s.unknownPoints.length} sub="점수 산정 제외" />
        <Metric k="감점 예상(자체평가 기준)" v={s.deductions.reduce((a, x) => a + x.lost, 0)} sub={s.deductions[0] ? `최대: ${s.deductions[0].no} ${s.deductions[0].item}` : ''} />
        <Metric k="심사일까지 남은 기간" v={s.daysToAudit == null ? '심사일 미정' : s.daysToAudit >= 0 ? `${s.daysToAudit}일` : '지남'} />
        <Metric k="개선 완료율" v={s.improveRate == null ? '개선 대상 없음' : `${s.improveRate}%`} sub={s.improveTotal ? `${s.improveDone}/${s.improveTotal}` : ''} />
      </div>
      {s.areas.length > 0 && <div className="card card-b mb-8"><div className="small muted mb-8">영역별 달성률(자체평가)</div>{s.areas.map((a) => <div key={a.area} className="row nowrap mb-4"><span style={{ width: 160 }} className="small">{a.area}</span><div className="grow"><Progress value={a.rate ?? 0} /></div><span className="small" style={{ width: 120 }}>{a.got}/{a.total} ({a.rate ?? '-'}%)</span></div>)}</div>}
      {s.priorities.length > 0 && <div className="card card-b mb-8"><div className="small muted mb-8">우선 개선 항목</div><ol className="small" style={{ margin: 0, paddingLeft: 18 }}>{s.priorities.map((it) => <li key={it.id}>{it.no} {it.item} {it.required && <Badge cls="red">필수</Badge>} — {it.met}{it.aiStatus ? ` / AI: ${it.aiStatus}` : ''}</li>)}</ol></div>}
      <div className="row mb-8">
        <span className="small muted grow">선택 {sel.size}개</span>
        {store.canEdit && <><button className="btn sm" disabled={busy === 'ai'} onClick={aiReview}>{busy === 'ai' ? 'AI 검토 중…' : 'AI 증빙 검토(선택·최대 8)'}</button><button className="btn sm" disabled={!sel.size} onClick={tasks}>개선 업무 생성</button></>}
        <button className="btn sm" onClick={xlsx}>Excel</button><button className="btn sm" onClick={pdf}>PDF·인쇄</button>
      </div>
      <div className="table-wrap card"><table className="tbl compact">
        <thead><tr><th className="chk"><input type="checkbox" checked={sel.size === items.length && items.length > 0} onChange={(e) => setSel(e.target.checked ? new Set(items.map((x) => x.id)) : new Set())} /></th><th>번호</th><th>평가항목·기준</th><th>배점</th><th>자체평가</th><th>충족 여부</th><th>AI 검토 (초안)</th><th>부족한 증빙·개선 권장</th><th>담당·기한</th><th>개선상태</th><th /></tr></thead>
        <tbody>{items.map((it) => (
          <tr key={it.id}>
            <td className="chk"><input type="checkbox" checked={sel.has(it.id)} onChange={() => toggle(it.id)} /></td>
            <td>{it.no}{it.required && <div><Badge cls="red">필수</Badge></div>}</td>
            <td style={{ minWidth: 220 }}><b>{it.item}</b><div className="small muted pre">{it.criteria}</div></td>
            <td>{it.points ?? <span className="small muted">배점 미확인</span>}</td>
            <td>{it.selfScore ?? '-'}{it.scoreReason && <div className="small muted" title={it.scoreReason}>사유 있음</div>}</td>
            <td><Badge v={it.met || '미평가'} /></td>
            <td style={{ minWidth: 200 }}>{it.aiStatus ? <><Badge cls="outline">{it.aiStatus}</Badge>{it.aiScore != null && <span className="small muted"> 예상 {it.aiScore}</span>}<div className="small pre">{it.aiOpinion}</div></> : <span className="muted small">-</span>}</td>
            <td style={{ minWidth: 180 }} className="small">{it.missingEvidence && <div>증빙: {it.missingEvidence}</div>}{it.recommend && <div>권장: {it.recommend}</div>}</td>
            <td className="small">{it.owner}<div>{it.dueAt}</div>{it.taskId && <Link to={`/tasks/${it.taskId}`}>업무 →</Link>}</td>
            <td><Badge v={it.improveStatus || '해당 없음'} /></td>
            <td>{store.canEdit && <button className="btn xs" onClick={() => setEdit(it)}>평가</button>}</td>
          </tr>))}
          {!items.length && <tr><td colSpan={11} className="muted">평가 항목이 없습니다.</td></tr>}</tbody></table></div>
      {edit && <MockItemModal rec={rec} it={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
const Metric = ({ k, v, sub }) => <div className="card card-b"><div className="small muted">{k}</div><div style={{ fontSize: 20, fontWeight: 800 }}>{v}</div>{sub && <div className="small muted">{sub}</div>}</div>;

function MockItemModal({ rec, it, onClose }) {
  const store = useStore();
  const [f, setF] = useState({ selfScore: it.selfScore ?? '', scoreReason: '', met: it.met || '미평가', missingEvidence: it.missingEvidence || '', recommend: it.recommend || '', owner: it.owner || '', dueAt: it.dueAt || '', improveStatus: it.improveStatus || '해당 없음' });
  const scoreChanged = (f.selfScore === '' ? null : Number(f.selfScore)) !== (it.selfScore ?? null);
  const save = async () => {
    try {
      const body = { ...f, selfScore: f.selfScore === '' ? null : Number(f.selfScore) };
      if (!scoreChanged) delete body.scoreReason; else body.scoreReason = f.scoreReason;
      if (it.points == null) delete body.selfScore;
      const r = await api.patch(`/api/mocks/${rec.id}/items/${it.id}`, body); store.patchRecord(r.record); store.toast('저장했습니다(변경이력에 기록).'); onClose();
    } catch (e) { store.toast(e.message, 'error'); }
  };
  const field = (k, l, type = 'text') => <div><label className="label">{l}</label><input className="input" type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>;
  return (
    <Modal title={`${it.no} ${it.item}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={scoreChanged && !f.scoreReason.trim()} onClick={save}>저장</button></>}>
      <div className="small muted pre mb-8">{it.criteria}</div>
      {it.aiOpinion && <div className="notice info mb-8 small pre">AI 검토(초안): {it.aiStatus}{it.aiScore != null ? ` · 예상 ${it.aiScore}점` : ''}{'\n'}{it.aiOpinion}</div>}
      <div className="grid g2">
        <div><label className="label">자체평가 점수 {it.points != null ? `(0~${it.points})` : ''}</label>{it.points == null ? <div className="help">공식 기준에 배점이 없어 점수를 입력하지 않습니다. 충족 여부만 기록하세요.</div> : <input className="input" type="number" min={0} max={it.points} value={f.selfScore} onChange={(e) => setF({ ...f, selfScore: e.target.value })} />}</div>
        <div><label className="label">충족 여부</label><select className="input" value={f.met} onChange={(e) => setF({ ...f, met: e.target.value })}>{OPT.mockMet.map((o) => <option key={o}>{o}</option>)}</select></div>
      </div>
      {scoreChanged && <div className="mt-8"><label className="label">점수 수정 사유 (필수)</label><input className="input" value={f.scoreReason} onChange={(e) => setF({ ...f, scoreReason: e.target.value })} placeholder="예: 근로자 참여 회의록 확인(2026-03 정기평가)" /></div>}
      <div className="mt-8"><label className="label">부족한 증빙</label><textarea className="input" rows={2} value={f.missingEvidence} onChange={(e) => setF({ ...f, missingEvidence: e.target.value })} /></div>
      <div className="mt-8"><label className="label">개선 권장사항</label><textarea className="input" rows={2} value={f.recommend} onChange={(e) => setF({ ...f, recommend: e.target.value })} /></div>
      <div className="grid g3 mt-8">{field('owner', '담당자')}{field('dueAt', '완료기한', 'date')}
        <div><label className="label">개선상태</label><select className="input" value={f.improveStatus} onChange={(e) => setF({ ...f, improveStatus: e.target.value })}>{OPT.improveStatus.map((o) => <option key={o}>{o}</option>)}</select></div></div>
    </Modal>
  );
}

// 준비서류 상세: 첨부 텍스트 추출 상태 + 점검
export function CertDocPanel({ rec }) {
  const store = useStore();
  const files = store.filesOf(rec.id);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(null);
  const check = async (ai) => {
    if (ai && !(await store.confirm('첨부 문서의 텍스트(개인정보 마스킹)를 AI로 보내 형식 점검합니다. 결과는 검토 전 초안입니다. 진행할까요?'))) return;
    setBusy(true);
    try { const r = await postLarge(`/api/certdocs/${rec.id}/check`, { ai }); store.patchRecord(r.record); store.toast(r.cached ? '이전 점검 결과를 재사용했습니다.' : '점검 결과를 기록했습니다.'); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const extract = async (f) => { try { const r = await api.post(`/api/files/${f.id}/extract`, {}); await store.sync([rec.id]); setView({ name: f.original_name, ...r }); } catch (e) { store.toast(e.message, 'error'); } };
  const show = async (f) => { try { setView({ name: f.original_name, ...(await api.get(`/api/files/${f.id}/text`)) }); } catch (e) { store.toast(e.message, 'error'); } };
  return (
    <div className="card card-b mb-16">
      <div className="row mb-8"><h3 className="grow">문서 점검</h3>
        {store.canEdit && <><button className="btn sm" disabled={busy} onClick={() => check(false)}>날짜 규칙 점검</button><button className="btn sm primary" disabled={busy || !files.length} onClick={() => check(true)}>{busy ? '점검 중…' : 'AI 문서 점검'}</button></>}</div>
      <div className="help mb-8">시스템은 서명·날짜·참여기록을 만들거나 고치지 않습니다. 점검 결과는 담당자가 원본과 대조해 상태를 변경하세요.</div>
      {!files.length ? <div className="muted small">첨부파일이 없습니다. 첨부자료 탭에서 원본 문서를 올리세요.</div> : (
        <table className="tbl compact mb-8"><thead><tr><th>첨부파일</th><th>텍스트 추출</th><th /></tr></thead>
          <tbody>{files.map((f) => <tr key={f.id}><td>{f.original_name}{f.duplicateOf && <Badge cls="orange">중복 파일</Badge>}</td><td>{f.extract ? <><Badge v={f.extract.status} /> <span className="small muted">{f.extract.chars?.toLocaleString?.() || 0}자 {f.extract.note || ''}</span></> : <span className="muted small">미추출</span>}</td>
            <td className="nowrap">{f.extract ? <button className="btn xs" onClick={() => show(f)}>텍스트 보기</button> : store.canEdit && <button className="btn xs" onClick={() => extract(f)}>텍스트 추출</button>}</td></tr>)}</tbody></table>)}
      {rec.data.aiReview && <div className="pre small" style={{ background: 'var(--surface-2)', padding: 10, borderRadius: 8 }}>{rec.data.aiReview}</div>}
      {view && <Modal title={`추출 텍스트 — ${view.name}`} size="lg" onClose={() => setView(null)}><div className="small muted mb-8">상태: {view.status} · 방식: {view.method || '-'} · {view.chars || 0}자 {view.note || ''}</div>
        <div style={{ maxHeight: '60vh', overflow: 'auto' }}>{(view.units || []).map((u, i) => <div key={i} className="mb-8"><div className="small muted">{u.loc}</div><div className="pre small">{u.text}</div></div>)}{!(view.units || []).length && <Empty>추출된 텍스트가 없습니다.</Empty>}</div></Modal>}
    </div>
  );
}

// ───────── 인쇄(PDF 저장) ─────────
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function summaryHtml(s) {
  return `<table><tr><th>전체 점수(자체평가)</th><td>${s.total == null ? '배점 확인 항목 없음' : `${s.got} / ${s.total} (${s.rate}%)`}</td><th>배점 미확인 항목</th><td>${s.unknownPoints.length}</td></tr>
  <tr><th>필수항목 미충족·미평가</th><td>${s.requiredUnmet.length}</td><th>증빙 부족 항목</th><td>${s.evidenceShort.length}</td></tr>
  <tr><th>미평가 항목</th><td>${s.unrated.length}</td><th>감점 예상</th><td>${s.deductions.reduce((a, x) => a + x.lost, 0)}</td></tr>
  <tr><th>심사일까지</th><td>${s.daysToAudit == null ? '심사일 미정' : `${s.daysToAudit}일`}</td><th>개선 완료율</th><td>${s.improveRate == null ? '개선 대상 없음' : `${s.improveRate}%`}</td></tr></table>
  <h2>영역별 달성률</h2><table><tr><th>영역</th><th>배점</th><th>획득</th><th>달성률</th></tr>${s.areas.map((a) => `<tr><td>${esc(a.area)}</td><td>${a.total}</td><td>${a.got}</td><td>${a.rate ?? '-'}%</td></tr>`).join('')}</table>`;
}
export function printHtml(title, body) {
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(fr);
  const doc = fr.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{size:A4;margin:14mm} body{font-family:'Noto Sans KR','Malgun Gothic',sans-serif;color:#0f1d3a;font-size:11pt;line-height:1.5}
    h1{font-size:17pt;color:#12306b;border-bottom:3px solid #1f5fd1;padding-bottom:6px} h2{font-size:13pt;color:#12306b;margin-top:18px}
    table{border-collapse:collapse;width:100%;margin:6px 0} th,td{border:1px solid #c7d2e6;padding:5px 7px;vertical-align:top;font-size:9.5pt;text-align:left} th{background:#eef3fb}
    .m{color:#55617a;font-size:9.5pt} .warn{background:#fff4e0;padding:6px 8px;border:1px solid #f0c27a} .pre{white-space:pre-wrap}
  </style></head><body>${body}</body></html>`);
  doc.close();
  setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 1000); }, 300);
}
