// 12. 당사 안전보건 기준정보 — 회사·사업장·공정·설비·위험요인·화학물질·협력업체·법정관리 대상·인정 현황·담당자·사내 문서
import React, { useEffect, useMemo, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api } from '../api.js';
import { ENTITIES, OPT, fmtDate, fmtDateTime, kstToday, dday, daysBetween } from '../util.js';
import { findMasters, textOf, holdState } from '@shared/match.js';
import RecordList from '../components/RecordList.jsx';
import RecordDetail from '../components/RecordDetail.jsx';
import { PageHead, Badge, Link, Empty, Modal } from '../components/ui.jsx';

const CRUMB = '12. 당사 안전보건 기준정보';
const isActiveSite = (s) => s.data.opStatus !== '비활성(폐쇄·매각 등)';
export const STATUS_CLS = { 해당: 'red', '일부 해당': 'orange', 비해당: 'gray', '확인 필요': 'blue', 미등록: 'outline' };

// 빈 화면 사유 표시(무엇이 없어서 비어 있는지 + 해결 방법)
export function EmptyReason({ reason, fix, to, toLabel }) {
  return (
    <div className="empty" style={{ padding: 24 }}>
      <div className="row" style={{ justifyContent: 'center', gap: 6 }}><Badge cls="gray">{reason}</Badge></div>
      {fix && <div className="mt-8">{fix}</div>}
      {to && <div className="mt-8"><Link className="btn sm" to={to}>{toLabel || '바로가기'}</Link></div>}
    </div>
  );
}

function siteGaps(s) {
  const g = [];
  if (!s.data.industry) g.push('업종');
  if (typeof s.data.workers !== 'number') g.push('상시근로자 수');
  if (!(s.data.processes || []).length) g.push('공정');
  if (!(s.data.equipment || []).length) g.push('보유설비');
  return g;
}

export function BaseHome() {
  const store = useStore();
  const company = store.list('company')[0];
  const sites = store.list('site');
  const active = sites.filter(isActiveSite);
  const cnt = (t) => store.list(t).length;
  const custom = (t) => store.list(t).filter((r) => !r.data.builtin).length;
  const inactive = (t) => store.list(t).filter((r) => r.data.active === false).length;
  const legal = sites.flatMap((s) => Object.values(s.data.legal || {}));
  const decided = legal.filter((x) => ['해당', '일부 해당', '비해당'].includes(x.status)).length;
  const gaps = active.map((s) => ({ s, g: siteGaps(s) })).filter((x) => x.g.length);
  const [busy, setBusy] = useState(false);
  async function seed() {
    setBusy(true);
    try { const r = await api.post('/api/base/seed-masters', {}); await store.sync(); store.toast(`기본 목록 등록: 공정 ${r.created.process}·설비 ${r.created.equipment}·위험요인 ${r.created.hazard}건 (이미 있는 이름은 건너뜀)`); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const cards = [
    { t: '회사 기본정보', to: '/base/company', v: company ? '등록됨' : '미등록', warn: !company, note: '없어도 시스템은 동작합니다. 회사 전체 공통 정보입니다.' },
    { t: '사업장', to: '/sites', v: `${active.length}곳 운영${sites.length - active.length ? ` · 비활성 ${sites.length - active.length}` : ''}`, warn: !sites.length, note: sites.length ? `기준정보 보완 필요 ${gaps.length}곳` : '사업장을 등록해야 사업장별 영향 분석·업무 배정이 가능합니다.' },
    { t: '공정(작업)', to: '/processes', v: `${cnt('process')}건`, note: `사용자 추가 ${custom('process')} · 비활성 ${inactive('process')}` },
    { t: '기계·기구 및 설비', to: '/equipment', v: `${cnt('equipment')}건`, note: `사용자 추가 ${custom('equipment')} · 비활성 ${inactive('equipment')}` },
    { t: '유해·위험요인', to: '/hazards', v: `${cnt('hazard')}건`, note: `사용자 추가 ${custom('hazard')} · 비활성 ${inactive('hazard')}` },
    { t: '화학물질', to: '/chemicals', v: `${cnt('chemical')}건` },
    { t: '법정 안전보건관리 대상', to: '/base/legal', v: sites.length ? `결정 ${decided} / ${sites.length * OPT.legalItems.length}` : '사업장 미등록', warn: !!sites.length && decided === 0, note: '시스템은 검토 보조만 제공하고, 해당 여부는 담당자가 결정합니다.' },
    { t: '도급 및 협력업체', to: '/contractors', v: `${cnt('contractor')}곳` },
    { t: '위험성평가 및 인정 현황', to: '/base/cert', v: `인정 ${sites.filter((s) => s.data.raCert === '인정 사업장').length}곳`, note: `심사 관리 ${cnt('cert')}건` },
    { t: '담당부서 및 담당자', to: '/depts', v: `${cnt('dept')}건` },
    { t: '사내 규정 및 관리문서', to: '/regdocs', v: `${cnt('regdoc')}건`, note: '법령 개정 시 영향 후보 문서를 찾는 데 사용합니다.' },
  ];
  return (
    <div>
      <PageHead crumb={CRUMB} title="기준정보 현황" desc="AI 영향 분석·사업장별 업무 배정·대시보드가 이 기준정보를 사용합니다. 등록되지 않은 정보는 '미등록' 또는 '확인 필요'로 표시되며, 시스템이 임의로 채우거나 '해당 없음'으로 판단하지 않습니다.">
        {store.isAdmin && <button className="btn" disabled={busy} onClick={seed} title="업종별 기본 공정·설비·공통 위험요인 목록을 등록합니다(이미 있는 이름은 건너뜀).">{busy ? '등록 중…' : '기본 목록 보충 등록'}</button>}
      </PageHead>
      <div className="notice info mb-16"><div><b>기준정보 사용 원칙</b> — 사업장에 등록하지 않은 설비는 '보유 여부 확인 필요'로 표시합니다(미보유로 간주하지 않음). 담당자 이름·연락처 등 개인정보와 사업장명은 관리자가 허용하기 전까지 외부 AI로 보내지 않습니다(회사 기본정보의 'AI 전송 허용' 설정).</div></div>
      <div className="grid g3">
        {cards.map((c) => (
          <div key={c.t} className="card card-b" role="link" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => navigate(c.to)} onKeyDown={(e) => e.key === 'Enter' && navigate(c.to)}>
            <div className="small muted">{c.t}</div>
            <div className="row between mt-8"><b style={{ fontSize: 20 }}>{c.v}</b>{c.warn && <Badge cls="orange">등록 필요</Badge>}</div>
            {c.note && <div className="small muted mt-8">{c.note}</div>}
          </div>
        ))}
      </div>
      {gaps.length > 0 && (
        <div className="card mt-16"><div className="card-h"><h2>기준정보 보완이 필요한 사업장</h2></div>
          <div className="card-b tight"><table className="tbl compact"><thead><tr><th>사업장</th><th>업종</th><th>미등록 항목</th><th>최종 확인일</th></tr></thead><tbody>
            {gaps.map(({ s, g }) => <tr key={s.id}><td><Link to={`/sites/${s.id}`}>{s.data.name}</Link></td><td>{s.data.industry || <span className="muted">미등록</span>}</td><td>{g.map((x) => <Badge key={x} cls="orange">{x}</Badge>)}</td><td>{fmtDate(s.data.lastConfirmedAt) || '-'}</td></tr>)}
          </tbody></table></div></div>
      )}
    </div>
  );
}

export function CompanyPage() {
  const store = useStore();
  const rec = store.list('company')[0];
  if (rec) return <RecordDetail id={rec.id} />;
  return (
    <div>
      <PageHead crumb={CRUMB} title="회사 기본정보" desc="회사 전체 공통 정보입니다. 입력하지 않아도 시스템은 동작하며, 확인된 정보만 입력하세요." />
      <div className="card"><EmptyReason reason="기준정보 미등록" fix="회사 기본정보가 아직 등록되지 않았습니다. 시스템이 임의 값으로 채우지 않습니다." />
        {store.canEdit && <div className="card-b row" style={{ justifyContent: 'center' }}><button className="btn primary" onClick={() => store.openForm({ type: 'company' })}>회사 기본정보 등록</button></div>}
      </div>
    </div>
  );
}

export function SitesPage() {
  const store = useStore();
  const { query } = useRoute();
  const showInactive = query.inactive === '1';
  const sites = store.list('site');
  return (
    <div>
      <PageHead crumb={CRUMB} title="사업장 관리" desc="사업장별 업종·인원·공정·보유설비를 등록합니다. 시스템은 사업장이나 담당자를 자동으로 만들지 않습니다. 엑셀로 여러 사업장을 한 번에 등록·수정할 수 있습니다(관리번호가 있으면 수정).">
        <button className={`btn ${showInactive ? 'on' : ''}`} onClick={() => navigate(showInactive ? '/sites' : '/sites?inactive=1')}>비활성 사업장 {showInactive ? '숨기기' : '포함'}</button>
        {store.canGo('/base/legal') && <Link className="btn" to="/base/legal">법정관리 대상</Link>}
      </PageHead>
      <div className="card card-b mb-16 stat-strip">
        {OPT.siteIndustries.map((i) => <span key={i}>{i}<b>{sites.filter((s) => s.data.industry === i && isActiveSite(s)).length}</b></span>)}
        <span>업종 미등록<b>{sites.filter((s) => !s.data.industry).length}</b></span>
        <span>비활성<b>{sites.filter((s) => !isActiveSite(s)).length}</b></span>
      </div>
      <RecordList type="site" allowImport preFilter={showInactive ? undefined : isActiveSite}
        columns={['name', 'siteNo', 'industry', 'opStatus', 'workers', 'equipment', 'lastConfirmedAt']}
        emptyText={sites.length ? '조건에 맞는 사업장이 없습니다. (비활성 사업장은 [비활성 사업장 포함]으로 볼 수 있습니다)' : '등록된 사업장이 없습니다(기준정보 미등록). [+ 신규 등록] 또는 [엑셀 가져오기]로 등록하세요. 사업장이 없어도 정보 수집·법령 모니터링은 동작하며, 사업장별 영향 분석만 표시되지 않습니다.'}
        cardExtra={(r) => { const g = siteGaps(r); return <span className="small muted">{r.data.industry || '업종 미등록'} · {typeof r.data.workers === 'number' ? `${r.data.workers}명` : '인원 미등록'}{g.length ? ` · 미등록: ${g.join(', ')}` : ''}</span>; }} />
    </div>
  );
}

const MASTER_DESC = {
  process: '업종별 공정(작업) 선택 목록입니다. 목록에 있다고 해서 사업장이 해당 공정을 수행한다고 보지 않습니다. 사업장 관리에서 실제 수행 공정을 선택하세요.',
  equipment: '업종별 설비 선택 목록입니다. 사업장에 등록한 설비만 "보유"로 봅니다. 매칭 키워드(동의어)는 수집 자료와의 연관성 비교에 사용됩니다.',
  hazard: '공통 유해·위험요인 목록입니다. 재해사례·법령과의 연관성 비교, 위험성평가 검토 초안에 사용됩니다.',
  chemical: '취급 화학물질 목록입니다. MSDS·작업환경측정·특수건강진단 대상 여부는 담당자가 확인한 값만 입력하세요.',
  contractor: '사업장 내 도급·협력업체입니다. 도급사업 안전보건관리 대상 검토에 사용됩니다.',
  dept: '담당부서와 담당자입니다. 이름·연락처는 내부 관리용이며 외부 AI로 전송하지 않습니다.',
  regdoc: '사내 규정·양식·절차서 목록입니다. 원본 파일을 첨부하면 텍스트를 추출해 법령 개정 시 문서 위치 단위로 대조합니다(13. 사내 문서·규정 영향 분석). 원본은 버전별로 보관되며 시스템이 바꾸지 않습니다. 대조 결과는 "위반" 판단이 아닌 검토 후보입니다.',
};
const MASTER_COLS = {
  process: ['name', 'industries', 'active'], equipment: ['name', 'industries', 'active'], hazard: ['name', 'category', 'active'],
  chemical: ['name', 'casNo', 'usage', 'active'], contractor: ['name', 'sites', 'workType', 'contractTo'], dept: ['name', 'role', 'person', 'sites'], regdoc: ['title', 'docNo', 'docKind', 'version', 'revisedAt'],
};
const USED_BY = { process: 'processes', equipment: 'equipment', hazard: 'hazards', chemical: 'chemicals' };

export function MasterPage({ type }) {
  const store = useStore();
  const { query } = useRoute();
  const ent = ENTITIES[type];
  const hasActive = ent.fields.some((f) => f.key === 'active');
  const showInactive = query.showInactive === '1';
  const sites = store.list('site');
  const usedBy = (r) => (USED_BY[type] ? sites.filter((s) => (s.data[USED_BY[type]] || []).includes(r.data.name)).length : null);
  return (
    <div>
      <PageHead crumb={CRUMB} title={MENU_TITLE[type] || ent.label} desc={MASTER_DESC[type]}>
        {hasActive && <button className={`btn ${showInactive ? 'on' : ''}`} onClick={() => navigate(`/${ent.path}${showInactive ? '' : '?showInactive=1'}`)}>비활성 항목 {showInactive ? '숨기기' : '포함'}</button>}
      </PageHead>
      <RecordList type={type} allowImport columns={MASTER_COLS[type]} preFilter={hasActive && !showInactive ? (r) => r.data.active !== false : undefined}
        cardExtra={(r) => { const n = usedBy(r); return <span className="small muted">{r.data.builtin ? '기본 제공 목록' : '사용자 등록'}{n !== null ? ` · 등록 사업장 ${n}곳` : ''}</span>; }} />
    </div>
  );
}
const MENU_TITLE = { process: '업종 및 공정 관리', equipment: '기계·기구 및 설비 관리', hazard: '유해·위험요인 관리', chemical: '화학물질 관리', contractor: '도급 및 협력업체 관리', dept: '담당부서 및 담당자 관리', regdoc: '사내 규정 및 관리문서 목록' };

// ───────── 법정 안전보건관리 대상 ─────────
function LegalEditor({ site, row, onClose, onSaved }) {
  const store = useStore();
  const [status, setStatus] = useState(row.status === '미등록' ? '' : row.status);
  const [note, setNote] = useState(row.note || '');
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!status) return store.toast('상태를 선택하세요.', 'warn');
    setBusy(true);
    try { const r = await api.put(`/api/sites/${site.id}/legal`, { item: row.item, status, note }); store.patchRecord(r.record); store.toast('저장했습니다. (변경이력에 기록됨)'); onSaved(); onClose(); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  return (
    <Modal title={`${site.data.name} — ${row.item}`} onClose={onClose} footer={store.canEdit && <><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={busy} onClick={save}>담당자 결정 저장</button></>}>
      <div className="kv mb-16">
        <div className="k">근거 법령·조문</div><div>{row.basis} <a href={row.url} target="_blank" rel="noopener noreferrer">원문 ↗</a> <span className="small muted">(원문 확인 필요)</span></div>
        <div className="k">일반 기준</div><div>{row.criteria}</div>
        <div className="k">시스템 검토 의견</div><div><Badge cls="indigo">참고</Badge> {row.hint || '-'}</div>
        <div className="k">부족한 기준정보</div><div>{row.missing.length ? row.missing.map((m) => <Badge key={m} cls="orange">{m}</Badge>) : <span className="muted">없음</span>}</div>
        <div className="k">현재 결정</div><div><Badge cls={STATUS_CLS[row.status]}>{row.status}</Badge>{row.decidedAt && <span className="small muted"> {fmtDateTime(row.decidedAt)} {store.userName(row.decidedBy)}</span>}</div>
      </div>
      <div className="notice warn mb-8">시스템 의견은 참고용입니다. 업종 세부 기준·예외·경과조치를 원문에서 확인한 뒤 담당자가 결정하세요. 시스템은 자동으로 '해당'·'비해당'을 확정하지 않습니다.</div>
      {store.canEdit ? <>
        <label className="label">담당자 결정</label>
        <select className="input mb-8" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">선택</option>{OPT.legalStatus.filter((x) => x !== '미등록').map((o) => <option key={o}>{o}</option>)}</select>
        <label className="label">판단 근거·메모</label>
        <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 상시근로자 62명, 별표 3 확인 — 안전관리자 1명 선임(겸직 불가 여부 확인)" />
      </> : <div className="small">메모: {row.note || '-'}</div>}
    </Modal>
  );
}

export function LegalPage() {
  const store = useStore();
  const { query } = useRoute();
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const sites = store.list('site').filter(isActiveSite);
  const siteKey = sites.map((s) => `${s.id}:${s.updatedAt}`).join(',');
  useEffect(() => { if (store.isSiteUser) return; api.get('/api/base/legal').then(setData).catch((e) => store.toast(e.message, 'error')); }, [siteKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = query.site ? sites.filter((s) => String(s.id) === query.site) : sites;
  const rowsOf = (s) => data?.sites.find((x) => x.id === s.id)?.rows || [];
  return (
    <div>
      <PageHead crumb={CRUMB} title="법정 안전보건관리 대상" desc="사업장별 19개 법정관리 항목의 해당 여부를 관리합니다. 시스템은 업종·상시근로자 수·보유설비로 검토 의견만 제시하며, 최종 결정은 담당자가 합니다. 결정 내용은 변경이력에 남습니다.">
        <select className="input" style={{ width: 220 }} value={query.site || ''} onChange={(e) => navigate(e.target.value ? `/base/legal?site=${e.target.value}` : '/base/legal')}><option value="">전체 사업장</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.data.name}</option>)}</select>
      </PageHead>
      {!sites.length ? <div className="card"><EmptyReason reason="기준정보 미등록" fix="운영 중인 사업장이 없습니다. 사업장을 등록하면 항목별 검토 의견이 표시됩니다." to="/sites" toLabel="사업장 관리" /></div>
        : store.isSiteUser ? <div className="card"><Empty>본사 담당자 전용 화면입니다(사업장 계정은 조회 권한 없음).</Empty></div>
        : !data ? <div className="card card-b muted">불러오는 중…</div> : (
          <div className="card"><div className="table-wrap sticky-head" style={{ maxHeight: '70vh' }}>
            <table className="tbl compact">
              <thead><tr><th style={{ minWidth: 180 }}>항목 / 근거</th>{sel.map((s) => <th key={s.id} style={{ minWidth: 120 }}><Link to={`/sites/${s.id}?tab=legal`}>{s.data.name}</Link><div className="small muted">{s.data.industry || '업종 미등록'} · {typeof s.data.workers === 'number' ? `${s.data.workers}명` : '인원 미등록'}</div></th>)}</tr></thead>
              <tbody>{data.items.map((it, i) => (
                <tr key={it.item}><td><b>{it.item}</b><div className="small muted">{it.basis}</div></td>
                  {sel.map((s) => { const r = rowsOf(s)[i]; if (!r) return <td key={s.id} />; return (
                    <td key={s.id} style={{ cursor: 'pointer' }} onClick={() => setEdit({ site: s, row: r })} title={r.hint}>
                      <Badge cls={STATUS_CLS[r.status]}>{r.status}</Badge>
                      {r.status === '미등록' && r.missing.length > 0 && <div className="small" style={{ color: 'var(--orange)' }}>정보 부족: {r.missing.join(', ')}</div>}
                      {r.note && <div className="small muted" style={{ maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.note}</div>}
                    </td>); })}
                </tr>))}</tbody>
            </table>
          </div></div>
        )}
      {edit && <LegalEditor site={edit.site} row={edit.row} onClose={() => setEdit(null)} onSaved={() => api.get('/api/base/legal').then(setData)} />}
    </div>
  );
}

// 사업장 상세의 '법정관리 대상' 탭
export function SiteLegal({ site }) {
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const store = useStore();
  const load = () => api.get('/api/base/legal').then((d) => setData(d.sites.find((x) => x.id === site.id)?.rows || [])).catch((e) => store.toast(e.message, 'error'));
  useEffect(() => { if (!store.isSiteUser) load(); }, [site.id, site.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (store.isSiteUser) return <Empty>법정관리 대상 판정은 본사 담당자가 관리합니다(사업장 계정은 조회 권한 없음).</Empty>;
  if (!data) return <div className="muted">불러오는 중…</div>;
  return (
    <div>
      <table className="tbl compact"><thead><tr><th>항목</th><th>담당자 결정</th><th>시스템 검토 의견(참고)</th><th>근거</th></tr></thead><tbody>
        {data.map((r) => <tr key={r.item} style={{ cursor: 'pointer' }} onClick={() => setEdit(r)}><td><b>{r.item}</b></td><td><Badge cls={STATUS_CLS[r.status]}>{r.status}</Badge>{r.note && <div className="small muted">{r.note}</div>}</td><td className="small">{r.hint}{r.missing.length > 0 && <div style={{ color: 'var(--orange)' }}>부족: {r.missing.join(', ')}</div>}</td><td className="small muted">{r.basis}</td></tr>)}
      </tbody></table>
      {edit && <LegalEditor site={site} row={edit} onClose={() => setEdit(null)} onSaved={load} />}
    </div>
  );
}

// ───────── 위험성평가 및 인정 현황 ─────────
export function CertStatusPage() {
  const store = useStore();
  const sites = store.list('site').filter(isActiveSite);
  const certs = store.list('cert');
  const today = kstToday();
  return (
    <div>
      <PageHead crumb={CRUMB} title="위험성평가 및 인정 현황" desc="사업장별 위험성평가 인정 여부·유효기간과 인정·재인정심사 관리 자료를 함께 봅니다. 공식 심사 결과는 기관 통보 내용만 입력하세요.">
        <Link className="btn" to="/certs">인정·재인정심사 관리</Link>
      </PageHead>
      {!sites.length ? <div className="card"><EmptyReason reason="기준정보 미등록" fix="사업장을 등록하고 '위험성평가 인정 여부'를 입력하세요." to="/sites" toLabel="사업장 관리" /></div> : (
        <div className="card"><div className="table-wrap"><table className="tbl compact"><thead><tr><th>사업장</th><th>업종</th><th>인정 여부</th><th>유효기간 만료일</th><th>심사 관리 자료</th><th>다음 심사 예정</th></tr></thead><tbody>
          {sites.map((s) => {
            const cs = certs.filter((c) => String(c.data.site) === String(s.id));
            const next = cs.map((c) => c.data.auditAt).filter((d) => d && d >= today).sort()[0];
            const exp = s.data.certValidUntil;
            return <tr key={s.id}><td><Link to={`/sites/${s.id}`}>{s.data.name}</Link></td><td>{s.data.industry || '-'}</td><td>{s.data.raCert ? <Badge v={s.data.raCert} /> : <span className="muted">미등록</span>}</td>
              <td>{exp ? <>{fmtDate(exp)} {exp >= today && daysBetween(today, exp) <= 90 ? <Badge cls="orange">{dday(exp)}</Badge> : exp < today ? <Badge cls="red">만료</Badge> : null}</> : <span className="muted">-</span>}</td>
              <td>{cs.length ? cs.map((c) => <div key={c.id}><Link to={`/certs/${c.id}`}>{c.data.title}</Link> <Badge v={c.data.status} /></div>) : <span className="muted">없음</span>}</td><td>{next ? `${fmtDate(next)} (${dday(next)})` : '-'}</td></tr>;
          })}
        </tbody></table></div></div>
      )}
    </div>
  );
}

// ───────── 사업장 상세 탭 ─────────
export function SiteHoldings({ site }) {
  const store = useStore();
  const eqs = store.list('equipment').filter((r) => r.data.active !== false && (!site.data.industry || !(r.data.industries || []).length || (r.data.industries || []).includes(site.data.industry)));
  const prs = store.list('process').filter((r) => r.data.active !== false && (!site.data.industry || (r.data.industries || []).includes(site.data.industry)));
  const cls = { 보유: 'green', '미보유(확인됨)': 'gray', '보유 여부 확인 필요': 'orange' };
  return (
    <div>
      <div className="notice info mb-8">사업장에 등록한 설비만 '보유'로 봅니다. 등록하지 않은 설비는 '보유 여부 확인 필요'이며 미보유로 판단하지 않습니다. [수정]에서 보유설비·미보유 확인 설비를 선택하세요.</div>
      <h3>설비 ({site.data.industry || '업종 미등록'} 기준 목록)</h3>
      {eqs.length ? <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{eqs.map((e) => { const st = holdState(site, e.data.name); return <span key={e.id} className={`badge ${cls[st]}`} title={st}>{e.data.name} · {st}</span>; })}</div> : <EmptyReason reason="기준정보 미등록" fix="설비 기준 목록이 없습니다." to="/equipment" toLabel="설비 관리" />}
      <h3 className="mt-16">공정</h3>
      {prs.length ? <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{prs.map((p) => { const on = (site.data.processes || []).includes(p.data.name); return <span key={p.id} className={`badge ${on ? 'green' : 'orange'}`}>{p.data.name} · {on ? '수행' : '수행 여부 확인 필요'}</span>; })}</div> : <EmptyReason reason={site.data.industry ? '기준정보 미등록' : '업종 미등록'} fix="사업장 업종을 등록하면 업종별 공정 목록이 표시됩니다." />}
      <h3 className="mt-16">유해·위험요인 · 화학물질</h3>
      <div>{(site.data.hazards || []).map((h) => <Badge key={h} cls="red">{h}</Badge>)}{!(site.data.hazards || []).length && <span className="muted">등록된 유해·위험요인 없음(미등록)</span>}</div>
      <div className="mt-8">{(site.data.chemicals || []).map((h) => <Badge key={h} cls="indigo">{h}</Badge>)}{!(site.data.chemicals || []).length && <span className="muted">등록된 화학물질 없음(미등록)</span>}</div>
    </div>
  );
}

// 사업장 보유설비·공정·위험요인과 연관된 자료(규칙 기반 후보, AI 미사용)
export function SiteRelated({ site, types, title, empty }) {
  const store = useStore();
  const masters = useMemo(() => [
    ...store.list('equipment').filter((m) => (site.data.equipment || []).includes(m.data.name)),
    ...store.list('process').filter((m) => (site.data.processes || []).includes(m.data.name)),
    ...store.list('hazard').filter((m) => (site.data.hazards || []).includes(m.data.name)),
  ], [store, site]);
  const rows = useMemo(() => {
    if (!masters.length) return [];
    const out = [];
    for (const t of types) for (const r of store.list(t)) {
      const ind = r.data.industries || [];
      if (site.data.industry && ind.length && !ind.includes(site.data.industry) && !ind.includes('공통')) continue;
      const hits = findMasters(textOf(r), masters);
      if (hits.length) out.push({ r, hits });
    }
    return out.sort((a, b) => b.hits.length - a.hits.length || String(b.r.createdAt).localeCompare(String(a.r.createdAt))).slice(0, 50);
  }, [store, masters, types, site]);
  if (!masters.length) return <EmptyReason reason="기준정보 미등록" fix="이 사업장의 공정·보유설비·위험요인이 등록되지 않아 연관 자료를 찾을 수 없습니다." />;
  if (!rows.length) return <EmptyReason reason="관련 자료 없음" fix={empty || '등록된 공정·설비·위험요인과 일치하는 자료가 없습니다.'} />;
  return (
    <div>
      <div className="small muted mb-8">{title} — 등록된 공정·설비·위험요인 이름(동의어 포함)이 본문에 나오는 자료입니다(규칙 기반 후보, 적용 여부는 담당자 검토 필요).</div>
      <table className="tbl compact"><thead><tr><th>자료</th><th>구분</th><th>일치 항목</th><th>등록일</th></tr></thead><tbody>
        {rows.map(({ r, hits }) => <tr key={r.id}><td><Link to={`/${ENTITIES[r.type].path}/${r.id}`}>{r.data.title || r.data.name}</Link>{r.data.draftState === '자동 반영(검토 전 초안)' && <> <Badge cls="orange">초안</Badge></>}</td><td className="small">{ENTITIES[r.type].label}</td><td>{hits.map((h) => <span key={h.type + h.name} className="badge outline">{h.name}</span>)}</td><td className="small nowrap">{fmtDate(r.data.occurredAt || r.data.promulgatedAt || r.data.postedAt || r.createdAt)}</td></tr>)}
      </tbody></table>
    </div>
  );
}

// 기준정보(공정·설비·위험요인) 상세의 연결 현황
export function MasterRelations({ rec }) {
  const store = useStore();
  const key = USED_BY[rec.type];
  const sites = key ? store.list('site').filter((s) => (s.data[key] || []).includes(rec.data.name)) : [];
  const absent = rec.type === 'equipment' ? store.list('site').filter((s) => (s.data.absentEquipment || []).includes(rec.data.name)) : [];
  const unknown = rec.type === 'equipment' ? store.list('site').filter(isActiveSite).filter((s) => holdState(s, rec.data.name) === '보유 여부 확인 필요' && (!(rec.data.industries || []).length || (rec.data.industries || []).includes(s.data.industry))) : [];
  const related = useMemo(() => {
    const out = [];
    for (const t of ['incident', 'law_change', 'info', 'checklist', 'content', 'ra']) for (const r of store.list(t)) if (findMasters(textOf(r), [rec]).length) out.push(r);
    return out;
  }, [store, rec]);
  const by = (t) => related.filter((r) => r.type === t);
  return (
    <div className="card card-b mb-16">
      <div className="row between"><b>연결 현황</b><span className="small muted">검색어: {[rec.data.name, ...(rec.data.keywords || [])].join(', ')}</span></div>
      {key && <div className="mt-8"><span className="small muted">등록 사업장 </span>{sites.length ? sites.map((s) => <Link key={s.id} className="badge green" to={`/sites/${s.id}`}>{s.data.name}</Link>) : <span className="muted small">없음</span>}
        {absent.length > 0 && <> <span className="small muted">미보유 확인 </span>{absent.map((s) => <span key={s.id} className="badge gray">{s.data.name}</span>)}</>}
        {unknown.length > 0 && <> <span className="small muted">보유 여부 확인 필요 </span>{unknown.map((s) => <span key={s.id} className="badge orange">{s.data.name}</span>)}</>}</div>}
      <div className="row mt-8" style={{ gap: 10, flexWrap: 'wrap' }}>
        {[['incident', '재해사례'], ['law_change', '법령 변경'], ['info', '안전보건 정보'], ['checklist', '체크리스트'], ['content', '교육·콘텐츠'], ['ra', '위험성평가']].map(([t, l]) => <span key={t} className="small">{l} <b>{by(t).length}</b></span>)}
      </div>
      {related.length > 0 && <div className="mt-8 small">{related.slice(0, 8).map((r) => <div key={r.id}><Badge cls="gray">{ENTITIES[r.type].label}</Badge> <Link to={`/${ENTITIES[r.type].path}/${r.id}`}>{r.data.title || r.data.name}</Link></div>)}{related.length > 8 && <div className="muted">외 {related.length - 8}건</div>}</div>}
    </div>
  );
}

// 사업장 상세의 '검토 필요사항' 탭: 기준정보 부족, 법정관리 미결정, 미완료 업무, 검토 대기 영향 분석
export function SiteReview({ site }) {
  const store = useStore();
  const gaps = siteGaps(site);
  const legal = site.data.legal || {};
  const undecided = OPT.legalItems.filter((i) => !legal[i] || ['미등록', '확인 필요'].includes(legal[i].status));
  const tasks = store.list('task').filter((t) => String(t.data.site) === String(site.id) && !['완료', '보류', '해당 없음', '최종 완료', '취소', '해당 없음 승인'].includes(t.data.status));
  const impacts = store.list('impact').filter((r) => (r.data.siteIds || []).includes(site.id) && r.data.reviewStatus !== '검토 완료');
  const exp = site.data.certValidUntil;
  const today = kstToday();
  const items = [
    ...gaps.map((g) => ({ k: '기준정보 미등록', t: `${g}이(가) 등록되지 않았습니다.`, to: null })),
    ...(undecided.length ? [{ k: '법정관리 대상', t: `${undecided.length}개 항목이 미등록 또는 확인 필요 상태입니다.`, to: `/sites/${site.id}?tab=legal` }] : []),
    ...(exp && exp >= today && daysBetween(today, exp) <= 90 ? [{ k: '위험성평가 인정', t: `인정 유효기간 만료 ${fmtDate(exp)} (${dday(exp)})`, to: '/base/cert' }] : []),
    ...(!site.data.lastConfirmedAt ? [{ k: '최종 확인일', t: '기준정보 최종 확인일이 없습니다. 현장 확인 후 입력하세요.', to: null }] : site.data.lastConfirmedAt < `${Number(today.slice(0, 4)) - 1}${today.slice(4)}` ? [{ k: '최종 확인일', t: `최종 확인 후 1년이 지났습니다(${fmtDate(site.data.lastConfirmedAt)}).`, to: null }] : []),
    ...tasks.map((t) => ({ k: '미완료 업무', t: `${t.data.title}${t.data.dueAt ? ` — 기한 ${fmtDate(t.data.dueAt)}` : ''}`, to: `/tasks/${t.id}` })),
    ...impacts.map((r) => ({ k: '영향 분석 검토 대기', t: r.data.title, to: `/${ENTITIES[r.type].path}/${r.id}` })),
  ];
  if (!items.length) return <EmptyReason reason="검토 필요사항 없음" fix="기준정보·법정관리 대상·업무 기준으로 현재 확인할 사항이 없습니다." />;
  return <table className="tbl compact"><thead><tr><th>구분</th><th>내용</th></tr></thead><tbody>{items.map((x, i) => <tr key={i}><td><Badge cls="orange">{x.k}</Badge></td><td>{x.to ? <Link to={x.to}>{x.t}</Link> : x.t}</td></tr>)}</tbody></table>;
}

// 사업장 상세의 '영향 분석 이력' 탭(당사 영향 분석 결과 중 이 사업장이 포함된 것)
export function SiteImpacts({ site }) {
  const store = useStore();
  const rows = store.list('impact').filter((r) => (r.data.siteIds || []).includes(site.id)).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  if (!rows.length) return <EmptyReason reason="관련 자료 없음" fix="이 사업장이 포함된 당사 영향 분석 결과가 아직 없습니다. 수집 자료의 '당사 영향 분석'에서 분석이 완료되면 여기에 표시됩니다." />;
  return <table className="tbl compact"><thead><tr><th>분석</th><th>상태</th><th>검토</th><th>분석일</th></tr></thead><tbody>{rows.map((r) => { const t = store.get(r.data.targetId); return <tr key={r.id}><td>{t ? <Link to={`/${ENTITIES[t.type].path}/${t.id}?tab=impact`}>{r.data.title}</Link> : r.data.title}</td><td><Badge v={r.data.status} /></td><td><Badge v={r.data.reviewStatus} /></td><td className="small">{fmtDateTime(r.data.analyzedAt) || '-'}</td></tr>; })}</tbody></table>;
}
