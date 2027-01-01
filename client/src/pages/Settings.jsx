import React, { useEffect, useState } from 'react';
import { useStore, useRoute, setQuery, navigate } from '../store.jsx';
import { api } from '../api.js';
import { changePassword, uploadTo, storageUrl, linkGoogle, signInProviders } from '../firebase.js';
import { ENTITIES, titleOf, fmtDateTime, download, kstToday, OPT, ROLE_LABEL } from '../util.js';
import { PageHead, Tabs, Badge, Empty, DemoBadge, Modal } from '../components/ui.jsx';
import RecordList from '../components/RecordList.jsx';
import { settingsTabVisible } from '@shared/menuAccess.js';
import UsagePanel from '../components/UsagePanel.jsx';
import { MonitorSettings, EnvStatus, useCollectStatus } from './Monitor.jsx';

function General() {
  const store = useStore();
  const [s, setS] = useState(store.settings);
  const save = async (patch) => { try { await api.put('/api/settings', patch); await store.reload(); store.toast('저장되었습니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  return (
    <div className="col gap-16" style={{ maxWidth: 720 }}>
      <div><label className="label">조직(회사)명</label><div className="row"><input className="input grow" value={s.orgName || ''} disabled={!store.isAdmin} onChange={(e) => setS({ ...s, orgName: e.target.value })} />{store.isAdmin && <button className="btn" onClick={() => save({ orgName: s.orgName })}>저장</button>}</div></div>
      <div><label className="label">대시보드·보고서 집계 범위 (기본값)</label>
        <select className="input" value={s.statsScope} disabled={!store.isAdmin} onChange={(e) => { setS({ ...s, statsScope: e.target.value }); save({ statsScope: e.target.value }); }}>
          <option value="auto">자동 — 실제 데이터가 등록되면 예시(DEMO) 데이터 제외</option><option value="real">항상 실제 데이터만</option><option value="all">예시 포함 전체</option>
        </select>
        <div className="help">현재 적용: {store.scope === 'real' ? '실제 데이터만' : store.scope === 'all' ? '예시 포함 전체' : '예시 데이터만'} (대시보드에서 개인별로 임시 변경 가능)</div></div>
      <div><label className="label">화면 테마</label><ThemeSwitch /></div>
      <CertRules />
      {store.isAdmin && <Limits3 />}
    </div>
  );
}

// 인정 유효기간·신청 가능 기간: 공식 기준을 관리자가 입력(빈 값이면 시스템이 계산하지 않음)
function CertRules() {
  const store = useStore();
  const [r, setR] = useState({ validYears: '', minusOneDay: false, applyWindowDays: '', note: '', ...(store.settings.certRules || {}) });
  const save = async () => { try { await api.put('/api/settings', { certRules: r }); await store.reload(); store.toast('저장되었습니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  const dis = !store.isAdmin;
  return (
    <div className="card card-b"><b>위험성평가 인정 유효기간·신청 가능 기간</b>
      <div className="help mb-8">공식 운영기준·인정서에 적힌 값을 입력합니다. 비워 두면 만료일 후보·신청 가능일을 계산하지 않습니다. 계산값은 후보이며 인정서 기재 만료일이 우선합니다.</div>
      <div className="row">
        <label className="small">유효기간(년)</label><input className="input" style={{ width: 80 }} type="number" min={0} value={r.validYears} disabled={dis} onChange={(e) => setR({ ...r, validYears: e.target.value })} />
        <label className="check small"><input type="checkbox" checked={!!r.minusOneDay} disabled={dis} onChange={(e) => setR({ ...r, minusOneDay: e.target.checked })} /> 만료일 = 기간 마지막 날의 전날</label>
        <label className="small">만료 며칠 전부터 신청 가능</label><input className="input" style={{ width: 80 }} type="number" min={0} value={r.applyWindowDays} disabled={dis} onChange={(e) => setR({ ...r, applyWindowDays: e.target.value })} />
      </div>
      <div className="row mt-8"><input className="input grow" placeholder="근거(예: ○○ 운영기준 제○조, 확인일)" value={r.note} disabled={dis} onChange={(e) => setR({ ...r, note: e.target.value })} />{!dis && <button className="btn" onClick={save}>저장</button>}</div>
    </div>
  );
}

// 3단계 기능별 AI 사용 한도(무료 등급 보호). 한도 초과 시 대기하며 유료로 전환하지 않음
function Limits3() {
  const store = useStore();
  const D = { aiDaily: 30, docDaily: 20, pptDaily: 10, imageDaily: 0, aiMonthly: 0, maxInputChars: 12000, autoAnalyze: true, warnPercent: 80, confirmLarge: true };
  const [l, setL] = useState({ ...D, ...(store.settings.limits3 || {}) });
  const save = async () => { try { await api.put('/api/settings', { limits3: l }); await store.reload(); store.toast('저장되었습니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  const num = (k, lbl) => <label className="small col" style={{ gap: 2 }}>{lbl}<input className="input" style={{ width: 110 }} type="number" min={0} value={l[k]} onChange={(e) => setL({ ...l, [k]: Number(e.target.value) })} /></label>;
  return (
    <div className="card card-b"><b>AI 기능별 사용 한도 (관리자)</b>
      <div className="help mb-8">무료 등급 보호용 일일 한도입니다. 한도에 도달하면 다음 날까지 대기하며 유료 모델로 전환하지 않습니다. 외부 이미지 생성은 기본 0(사용 안 함)입니다.</div>
      <div className="row" style={{ gap: 12, alignItems: 'flex-end' }}>
        {num('aiDaily', '일반 AI 분석/일')}{num('docDaily', '문서 분석/일')}{num('pptDaily', 'PPT 생성/일')}{num('imageDaily', '이미지 생성/일')}{num('aiMonthly', '월간 AI 호출 한도(0=미설정)')}{num('maxInputChars', '1회 최대 입력(자)')}{num('warnPercent', '경고 기준(%)')}
      </div>
      <div className="row mt-8">
        <label className="check small"><input type="checkbox" checked={!!l.autoAnalyze} onChange={(e) => setL({ ...l, autoAnalyze: e.target.checked })} /> 자동 분석 허용</label>
        <label className="check small"><input type="checkbox" checked={!!l.confirmLarge} onChange={(e) => setL({ ...l, confirmLarge: e.target.checked })} /> 대용량 분석 전 확인</label>
        <button className="btn" onClick={save}>저장</button>
      </div>
    </div>
  );
}
export function ThemeSwitch() {
  const [t, setT] = useState(localStorage.getItem('si:theme') || 'system');
  const apply = (v) => { setT(v); localStorage.setItem('si:theme', v); window.dispatchEvent(new Event('si:theme')); };
  return <div className="btn-group">{[['system', '시스템 설정'], ['light', '라이트'], ['dark', '다크']].map(([k, l]) => <button key={k} className={`btn sm ${t === k ? 'on' : ''}`} onClick={() => apply(k)}>{l}</button>)}</div>;
}

function Alerts() {
  const store = useStore();
  const [days, setDays] = useState((store.settings.alertDays || []).join(', '));
  const [un, setUn] = useState(store.settings.unreviewedDays);
  const [rd, setRd] = useState(store.settings.reportDay);
  const [col, setCol] = useState(store.settings.collectorEnabled);
  const [bc, setBc] = useState(store.settings.bootCache !== false);
  async function save() {
    const arr = days.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 365);
    try { await api.put('/api/settings', { alertDays: [...new Set(arr)].sort((a, b) => b - a), unreviewedDays: Number(un) || 3, reportDay: Math.min(28, Math.max(1, Number(rd) || 5)), collectorEnabled: !!col, bootCache: !!bc }); await store.reload(); store.toast('알림 기준이 저장되었습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div className="col gap-16" style={{ maxWidth: 720 }}>
      <div><label className="label">일정 임박 알림 기준 (며칠 전, 쉼표로 구분)</label><input className="input" value={days} onChange={(e) => setDays(e.target.value)} disabled={!store.isAdmin} /><div className="help">예: 30, 14, 7, 1 → 법령 시행일·심사 예정일·유효기간 만료·콘텐츠 완료 예정일 기준으로 각 시점에 1회씩 알림</div></div>
      <div><label className="label">검토 미완료 알림 (등록 후 경과 일수)</label><input type="number" className="input" value={un} onChange={(e) => setUn(e.target.value)} disabled={!store.isAdmin} /></div>
      <div><label className="label">월간 보고서 작성 기준일 (매월)</label><input type="number" min="1" max="28" className="input" value={rd} onChange={(e) => setRd(e.target.value)} disabled={!store.isAdmin} /></div>
      <label className="check"><input type="checkbox" checked={!!col} onChange={(e) => setCol(e.target.checked)} disabled={!store.isAdmin} /> RSS/Atom 자동 수집 사용</label>
      <div>
        <label className="check"><input type="checkbox" data-testid="set-bootcache" checked={bc} onChange={(e) => setBc(e.target.checked)} disabled={!store.isAdmin} /> 재접속 속도: 공개 수집자료를 각 사용자 브라우저에 보관</label>
        <div className="help">자동 정보 수집함 자료(공개 게시판·기관 누리집에서 모은 자료)만 보관하고, 다시 접속하면 바뀐 것만 받습니다. 검토 메모와 업무·사업장·점검·사진·회원 자료는 보관하지 않습니다. 로그아웃하면 지워지고 14일이 지나면 쓰지 않습니다. 끄면 다음 접속 때 각 브라우저의 보관본을 지웁니다.</div>
      </div>
      <div className="notice info">알림은 시스템 내 알림센터에만 표시됩니다. 이메일·문자 등 외부 발송 기능은 사용하지 않습니다.</div>
      {store.isAdmin && <div><button className="btn primary" onClick={save}>저장</button> <button className="btn" onClick={async () => { const r = await api.post('/api/notifications/refresh'); store.loadNotifications(); store.toast(`알림 점검 완료 (신규 ${r.created}건)`); }}>지금 알림 점검</button></div>}
    </div>
  );
}

function Taxonomy() {
  const store = useStore();
  const [tax, setTax] = useState(store.taxonomy);
  const [inputs, setInputs] = useState({});
  const save = async (next) => { try { await api.put('/api/settings', { taxonomy: next }); setTax(next); await store.reload(); store.toast('분류가 저장되었습니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  return (
    <div>
      <p className="muted small" style={{ marginTop: 0 }}>업종별 세부 공정·설비 분류는 정보 등록의 '세부 분류', 재해사례의 '관련 설비' 선택지로 사용됩니다. 이미 등록된 자료의 값은 분류를 삭제해도 유지됩니다.</p>
      <div className="grid g2">
        {OPT.industries.map((ind) => (
          <div key={ind} className="card">
            <div className="card-h"><h3>{ind}</h3></div>
            <div className="card-b">
              <div className="row" style={{ gap: 6 }}>{(tax[ind] || []).map((t) => <span key={t} className="chip">{t}{store.isAdmin && <button onClick={() => save({ ...tax, [ind]: tax[ind].filter((x) => x !== t) })} aria-label="삭제">×</button>}</span>)}</div>
              {store.isAdmin && <div className="row mt-8"><input className="input sm grow" placeholder="공정·설비명" value={inputs[ind] || ''} onChange={(e) => setInputs({ ...inputs, [ind]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && inputs[ind]?.trim()) { save({ ...tax, [ind]: [...new Set([...(tax[ind] || []), inputs[ind].trim()])] }); setInputs({ ...inputs, [ind]: '' }); } }} />
                <button className="btn sm" onClick={() => { if (inputs[ind]?.trim()) { save({ ...tax, [ind]: [...new Set([...(tax[ind] || []), inputs[ind].trim()])] }); setInputs({ ...inputs, [ind]: '' }); } }}>추가</button></div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// 5.5-Q 권한 변경 이력: 펼칠 때만 읽는다
function UserLog() {
  const [rows, setRows] = useState(null); const [err, setErr] = useState('');
  const load = (e) => { if (e.target.open) api.get('/api/users/log').then((r) => { setRows(r.log); setErr(''); }).catch((x) => setErr(x.message)); };
  return (
    <details className="mt" onToggle={load}>
      <summary>계정 권한 변경 이력</summary>
      {err ? <p className="muted">{err}</p> : !rows ? <p className="muted">불러오는 중…</p> : !rows.length ? <p className="muted">기록이 없습니다.</p> : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>일시</th><th>대상</th><th>조치</th><th>내용</th><th>처리자</th></tr></thead>
          <tbody>{rows.map((l, i) => <tr key={i}><td className="nowrap">{new Date(l.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</td><td>{l.name}</td><td>{l.action}</td><td>{l.detail}</td><td>{l.byName}</td></tr>)}</tbody></table></div>
      )}
    </details>
  );
}

function Users() {
  const store = useStore();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(null);
  const [reqs, setReqs] = useState([]);
  const [reqRole, setReqRole] = useState({});
  const load = () => {
    api.get('/api/users').then((r) => setUsers(r.users)).catch((e) => store.toast(e.message, 'error'));
    api.get('/api/users/requests').then((r) => setReqs(r.requests)).catch(() => {});
  };
  useEffect(() => { load(); }, []); // eslint-disable-line
  async function approve(r) {
    try { const x = await api.post(`/api/users/requests/${r.id}/approve`, { role: reqRole[r.id] || 'user' }); setUsers(x.users); setReqs(x.requests); store.reload(); store.toast(`${r.email} 사용을 승인했습니다.`); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function reject(r) {
    if (!(await store.confirm(`${r.email}의 가입 요청을 거절할까요?\n이 Google 계정의 로그인 정보도 Firebase에서 삭제됩니다.`, { ok: '거절' }))) return;
    try { const x = await api.del(`/api/users/requests/${r.id}`); setReqs(x.requests); store.toast('거절했습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  const ROLE = ROLE_LABEL;
  const sites = store.list('site').filter((s) => !s.demo);
  const SitePick = ({ value = [], onChange }) => sites.length ? <div className="multi">{sites.map((s) => { const on = value.includes(s.id); return <span key={s.id} role="checkbox" aria-checked={on} tabIndex={0} className={`opt ${on ? 'on' : ''}`} onClick={() => onChange(on ? value.filter((x) => x !== s.id) : [...value, s.id])}>{s.data.name}</span>; })}</div> : <div className="small muted">등록된 사업장이 없습니다 — 기준정보 &gt; 사업장 관리에서 먼저 등록하세요.</div>;
  const [scopeEdit, setScopeEdit] = useState(null);
  async function patch(id, data) { try { const r = await api.patch(`/api/users/${id}`, data); setUsers(r.users); store.reload(); store.toast('변경되었습니다.'); } catch (e) { store.toast(e.message, 'error'); } }
  async function create() { try { const r = await api.post('/api/users', form); setUsers(r.users); setForm(null); store.reload(); store.toast('사용자가 추가되었습니다.'); } catch (e) { store.toast(e.message, 'error'); } }
  return (
    <div>
      <div className="notice info mb-16">최고관리자: 전체 기능 + 환경설정·사용자·백업·최종 승인 취소 / 본사 안전보건 담당자: 자료 등록·수정, 업무 배정·조치결과 확인·보완 요청 / 사업장 담당자: 허용된 사업장의 정보·배정 업무만 조회하고 조치결과·증빙 제출 / 일반 열람자: 열람만 가능 (권한은 서버에서도 검증)</div>
      {reqs.length > 0 && (
        <div className="card card-b mb-16">
          <h3>Google 로그인 가입 요청 <Badge cls="orange">{reqs.length}</Badge></h3>
          <p className="small muted">등록되지 않은 Google 계정으로 로그인을 시도한 사용자입니다. 승인하기 전에는 어떤 자료도 볼 수 없습니다.</p>
          <table className="tbl compact"><thead><tr><th>이메일</th><th>이름</th><th className="hide-sm">요청 일시</th><th>권한</th><th /></tr></thead>
            <tbody>{reqs.map((r) => (
              <tr key={r.id}><td>{r.email}</td><td>{r.name}</td><td className="hide-sm small">{fmtDateTime(r.requestedAt)}</td>
                <td><select className="input sm" style={{ width: 'auto' }} value={reqRole[r.id] || 'user'} onChange={(e) => setReqRole({ ...reqRole, [r.id]: e.target.value })}>{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                <td className="nowrap"><button className="btn xs primary" onClick={() => approve(r)}>승인</button> <button className="btn xs danger" onClick={() => reject(r)}>거절</button></td></tr>))}</tbody></table>
        </div>
      )}
      <button className="btn primary mb-16" onClick={() => setForm({ email: '', name: '', password: '', role: 'user' })}>+ 사용자 추가</button>
      <div className="help mb-16">Gmail 주소로 등록한 사용자는 같은 주소의 Google 계정으로도 로그인할 수 있습니다. 회사 도메인 등 다른 주소는 비밀번호로 로그인한 뒤 '내 계정'에서 Google 계정을 연결하세요.</div>
      <table className="tbl"><thead><tr><th>이메일(로그인 ID)</th><th>이름</th><th>권한</th><th>상태</th><th className="hide-sm">최근 로그인</th><th /></tr></thead>
        <tbody>{users.map((u) => (
          <tr key={u.id}><td>{u.username}</td><td>{u.name}</td>
            <td><select className="input sm" style={{ width: 'auto' }} value={u.role} disabled={u.id === store.user.id} onChange={(e) => patch(u.id, { role: e.target.value })}>{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              {u.role === 'site' && <div className="small mt-8">담당 사업장: {(u.siteIds || []).map((id) => sites.find((s) => s.id === id)?.data.name).filter(Boolean).join(', ') || <span className="muted">미지정(아무 사업장도 볼 수 없음)</span>} <button className="btn xs" onClick={() => setScopeEdit({ id: u.id, name: u.name, siteIds: u.siteIds || [] })}>지정</button></div>}</td>
            <td>{u.active ? <Badge cls="green">사용</Badge> : <Badge cls="gray">중지</Badge>}</td><td className="hide-sm small">{fmtDateTime(u.lastLogin)}</td>
            <td className="nowrap">{u.id !== store.user.id && <button className="btn xs" onClick={() => patch(u.id, { active: !u.active })}>{u.active ? '사용 중지' : '사용 재개'}</button>} <button className="btn xs" onClick={() => { const p = window.prompt(`${u.name}의 새 비밀번호 (영문+숫자 8자 이상)`); if (p) patch(u.id, { password: p }); }}>비밀번호 초기화</button></td></tr>))}</tbody></table>
      {form && (
        <Modal title="사용자 추가" size="sm" onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>취소</button><button className="btn primary" onClick={create}>추가</button></>}>
          {[['email', '이메일 (로그인 ID)'], ['name', '이름'], ['password', '초기 비밀번호 (영문+숫자 8자 이상)']].map(([k, l]) => <div key={k} className="mb-16"><label className="label">{l}</label><input className="input" type={k === 'password' ? 'password' : k === 'email' ? 'email' : 'text'} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} autoComplete="new-password" /></div>)}
          <label className="label">권한</label><select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {form.role === 'site' && <div className="mt-16"><label className="label">담당 사업장 (이 사업장의 정보·업무만 볼 수 있음)</label><SitePick value={form.siteIds || []} onChange={(v) => setForm({ ...form, siteIds: v })} /></div>}
        </Modal>
      )}
      {scopeEdit && (
        <Modal title={`${scopeEdit.name} — 담당 사업장`} size="sm" onClose={() => setScopeEdit(null)} footer={<><button className="btn" onClick={() => setScopeEdit(null)}>취소</button><button className="btn primary" onClick={async () => { await patch(scopeEdit.id, { siteIds: scopeEdit.siteIds }); setScopeEdit(null); }}>저장</button></>}>
          <SitePick value={scopeEdit.siteIds} onChange={(v) => setScopeEdit({ ...scopeEdit, siteIds: v })} />
        </Modal>
      )}
      <UserLog />
    </div>
  );
}

// 4.5-Q 백업 대상·제외 안내, 보관 중인 백업 목록, 마지막 복원 결과
function BackupInfo({ busy }) {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.get('/api/admin/backups').then(setD).catch((e) => setErr(e.message)); }, [busy]);
  if (err) return <div className="card card-b"><p className="small muted">백업 목록을 불러오지 못했습니다: {err}</p></div>;
  if (!d) return null;
  const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
  return (
    <div className="card card-b" data-testid="backup-info"><h3>백업 범위와 보관 중인 백업</h3>
      <div className="row" style={{ gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 260 }}><b className="small">포함</b><ul className="small">{d.scope.included.map((x) => <li key={x}>{x}</li>)}</ul></div>
        <div style={{ flex: 1, minWidth: 260 }}><b className="small">제외</b><ul className="small">{d.scope.excluded.map((x) => <li key={x}>{x}</li>)}</ul></div>
      </div>
      <ul className="small muted">{d.scope.notes.map((x) => <li key={x}>{x}</li>)}</ul>
      <p className="small">마지막 백업: {d.lastBackupAt ? fmtDateTime(d.lastBackupAt) : '기록 없음'}{d.lastRestore && <> · 마지막 복원: {fmtDateTime(d.lastRestore.at)} (백업 생성 {String(d.lastRestore.exportedAt || '').slice(0, 10) || '알 수 없음'}, 반영 {Object.values(d.lastRestore.written || {}).reduce((a, b) => a + b, 0)}건, 정리 {d.lastRestore.deleted?.total ?? 0}건)</>}</p>
      {d.list.length ? <div className="table-wrap"><table className="tbl"><thead><tr><th>생성 일시</th><th>크기</th><th>첨부</th></tr></thead>
        <tbody>{d.list.slice(0, 10).map((f) => <tr key={f.path}><td className="nowrap">{f.createdAt ? fmtDateTime(f.createdAt) : '-'}</td><td>{kb(f.size)}</td><td>{f.withFiles ? '포함' : '-'}</td></tr>)}</tbody></table></div>
        : <Empty>보관 중인 백업 파일이 없습니다.</Empty>}
    </div>
  );
}

function DataMgmt() {
  const store = useStore();
  const demoCount = store.records.filter((r) => r.demo).length;
  const [busy, setBusy] = useState(false);
  async function delDemo() {
    if (!(await store.confirm(`예시(DEMO) 데이터 ${demoCount}건을 영구 삭제합니다. 실제 데이터는 삭제되지 않습니다. 계속할까요?`, { danger: true, ok: '예시 데이터 삭제' }))) return;
    try { const r = await api.del('/api/admin/demo'); await store.reload(); store.toast(`예시 데이터 ${r.deleted}건을 삭제했습니다.`); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function addDemo() { try { const r = await api.post('/api/admin/demo'); await store.reload(); store.toast(`예시 데이터를 다시 생성했습니다. (현재 ${r.created}건)`); } catch (e) { store.toast(e.message, 'error'); } }
  // 백업: 서버가 Firebase Storage(backups/)에 백업 파일을 만들고, 관리자 브라우저가 내려받는다.
  async function backup(files) {
    setBusy(true);
    try {
      const r = await api.post('/api/admin/backup', { withFiles: !!files });
      const url = r.url || (await storageUrl(r.path));
      const a = document.createElement('a'); a.href = url; a.download = r.path.split('/').pop(); document.body.appendChild(a); a.click(); a.remove();
      store.toast('백업 파일을 만들었습니다. (Firebase Storage backups/ 폴더에도 보관됩니다)');
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  async function restore(file) {
    if (!file) return;
    if (!(await store.confirm('백업 파일로 복원하면 현재의 모든 업무 데이터·설정이 백업 시점으로 교체됩니다. (로그인 계정은 그대로 유지) 계속할까요?', { danger: true, ok: '복원' }))) return;
    setBusy(true);
    try {
      const path = `backups/restore-${Date.now()}.json`;
      await uploadTo(path, new File([file], 'restore.json', { type: 'application/json' }));
      const p=await api.post('/api/admin/restore',{path,preview:true});
      const d=p.diff||{};const cl=Object.entries(d.collections||{}).filter(([,c])=>c.added||c.removed||c.changed).map(([k,c])=>`${k}: 추가 ${c.added}·삭제 ${c.removed}·변경 ${c.changed}`).join(' / ');
      const extra=`${d.exportedAt?`백업 생성 ${d.exportedAt.slice(0,16).replace('T',' ')}(UTC, ${d.ageDays}일 전). `:''}${cl?`컬렉션별 변화: ${cl}. `:''}${d.conflicts?`⚠ 백업 이후 수정된 문서 ${d.conflicts}건은 백업 시점 내용으로 되돌아갑니다. `:''}${d.settingsChanged?.length?`설정 변경 항목 ${d.settingsChanged.length}개(${d.settingsChanged.slice(0,6).join(', ')}${d.settingsChanged.length>6?' 등':''}). `:''}${p.policies==null?'이 백업에는 약관 버전이 없어 현재 약관은 유지됩니다. ':''}${(()=>{const i=Object.values(p.inspect||{});const r=i.reduce((a,x)=>a+x.restore,0),k=i.reduce((a,x)=>a+x.kept,0);return i.length?`현장점검·개선 기록·목표: 지금 없는 ${r}건만 되살리고 이미 있는 ${k}건은 그대로 둡니다(사진 파일은 백업에 없음). `:''})()}`;
      if(!(await store.confirm(`${extra}백업 v${p.version} · 자료 ${p.records}건 · 번호 일치 ${p.overlap}건 · 현재 활성 자료 중 백업에 없는 ${p.removed}건 삭제 · 첨부 본문 ${p.bodies}/${p.files}개. ${p.version===2?'이전 버전은 손상 검증이 제한됩니다. ':''}직전 전체 백업을 확보했습니까? 부분 실패 시 사용을 중단하고 직전 백업으로 복구하세요.`,{danger:true,ok:'교체 실행'})))return;
      const r = await api.post('/api/admin/restore', { path,checksum:p.checksum });
      await store.confirm(r.message); location.href = '/';
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  async function exportAll() {
    setBusy(true);
    try { for (const t of ['info', 'law_change', 'law', 'incident', 'task', 'content', 'ra', 'cert', 'checklist', 'doc', 'source', 'event', 'site']) { if (store.list(t).length) download(await api.blob('POST', '/api/export', { type: t, format: 'xlsx' }), `${ENTITIES[t].label}_${kstToday()}.xlsx`); } } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  return (
    <div className="col gap-16" style={{ maxWidth: 820 }}>
      <div className="card card-b"><h3>예시(DEMO) 데이터</h3><p className="small muted">사용법 안내용 가상 자료 {demoCount}건이 있습니다. 실제 데이터와 별도로 표시·집계되며 일괄 삭제할 수 있습니다.</p>
        <div className="row"><button className="btn danger" disabled={!demoCount} onClick={delDemo}>예시 데이터만 일괄 삭제</button>{!demoCount && <button className="btn" onClick={addDemo}>예시 데이터 다시 만들기</button>}</div></div>
      <div className="card card-b"><h3>백업 및 복원</h3><p className="small muted">전체 업무 데이터(자료·연결·이력·보고서·수집 기록·설정·사용자 식별자와 이름, 로그인 자격·권한 및 별도 보관한 추출문·생성물 원본 제외)를 JSON 파일로 백업합니다. 백업 파일은 Firebase Storage에도 보관됩니다. '첨부파일 포함'은 파일 본문까지 포함하므로 용량이 커질 수 있습니다.</p>
        <div className="row"><button className="btn" disabled={busy} onClick={() => backup(false)}>백업 다운로드</button><button className="btn" disabled={busy} onClick={() => backup(true)}>백업 다운로드(첨부파일 포함)</button>
          <label className="btn danger">백업 파일로 복원<input type="file" accept=".json" hidden onChange={(e) => restore(e.target.files[0])} /></label></div></div>
      <BackupInfo busy={busy} />
      <Reclassify />
      <div className="card card-b"><h3>전체 데이터 내보내기</h3><p className="small muted">자료 유형별 엑셀 파일로 모두 내보냅니다.</p><button className="btn" disabled={busy} onClick={exportAll}>전체 엑셀 내보내기</button></div>
    </div>
  );
}

// 재해사례 업종 재분류: 미리보기(변경 없음) → 관리자가 확인·선택한 자료만 적용
function Reclassify() {
  const store = useStore();
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [busy, setBusy] = useState(false);
  async function preview() {
    setBusy(true);
    try { const r = await api.post('/api/admin/reclassify-industries', {}); setRes(r); setSel(new Set(r.candidates.map((c) => c.id))); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  async function apply() {
    if (!sel.size) return;
    if (!(await store.confirm(`선택한 재해사례 ${sel.size}건의 발생 업종을 미리보기 내용대로 바꿉니다. 변경 이력이 남으며 각 자료에서 다시 수정할 수 있습니다. 계속할까요?`, { ok: '업종 재분류 적용' }))) return;
    setBusy(true);
    try { const r = await api.post('/api/admin/reclassify-industries', { apply: true, ids: [...sel] }); await store.reload(); store.toast(`${r.applied}건을 재분류했습니다.${r.skipped.length ? ` (${r.skipped.length}건 제외)` : ''}`); setRes(null); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const row = (c, skip) => (
    <tr key={c.id}>
      <td>{!skip && <input type="checkbox" checked={sel.has(c.id)} onChange={() => toggle(c.id)} />}</td>
      <td><a href={`/${ENTITIES.incident.path}/${c.id}`} onClick={(e) => { e.preventDefault(); navigate(`/${ENTITIES.incident.path}/${c.id}`); }} className="clamp2">{c.title}</a><div className="small muted">{c.code}</div></td>
      <td className="small nowrap">{c.from.join(', ')} → <b>{c.to.join(', ')}</b>{c.priorityTo !== c.priorityFrom && <div>중요도 {c.priorityFrom} → {c.priorityTo}</div>}</td>
      <td className="small">{skip ? c.skipReason : c.reason}</td>
    </tr>
  );
  return (
    <div className="card card-b"><h3>재해사례 업종 재분류</h3>
      <p className="small muted">예전 키워드 규칙이 '콘크리트·골재·발파·아스팔트' 같은 일반 단어만 보고 건설공사 사고를 레미콘·석산·아스콘으로 분류한 자료를 찾습니다. 미리보기는 아무것도 바꾸지 않으며, 확인 후 선택한 자료만 적용됩니다. 담당자가 확인(정식 등록)했거나 직접 수정한 자료는 대상에서 제외됩니다.</p>
      <div className="row"><button className="btn" disabled={busy} onClick={preview}>대상 미리보기</button>{res && <button className="btn primary" disabled={busy || !sel.size} onClick={apply}>선택 {sel.size}건 적용</button>}</div>
      {res && (
        <div className="mt-16">
          <div className="small mb-8">재해사례 {res.total}건 중 재분류 대상 {res.candidates.length}건 · 제외 {res.skipped.length}건</div>
          {(res.candidates.length + res.skipped.length) > 0 && (
            <div className="table-wrap"><table className="tbl"><thead><tr><th /><th>재해사례</th><th>발생 업종 변경</th><th>사유</th></tr></thead>
              <tbody>{res.candidates.map((c) => row(c, false))}{res.skipped.map((c) => row(c, true))}</tbody></table></div>
          )}
        </div>
      )}
    </div>
  );
}

function Trash() {
  const store = useStore();
  const [rows, setRows] = useState(null);
  const load = () => api.get('/api/trash').then((r) => setRows(r.records));
  useEffect(() => { load(); }, [store.records.length]); // eslint-disable-line
  async function restore(r) { try { await api.post(`/api/trash/${r.id}/restore`); await store.sync([r.id]); load(); store.toast('복구되었습니다.'); } catch (e) { store.toast(e.message, 'error'); } }
  async function purge(r) { if (!(await store.confirm(`'${titleOf(r)}'을(를) 영구 삭제합니다. 첨부파일·이력도 함께 삭제되며 되돌릴 수 없습니다.`, { danger: true, ok: '영구 삭제' }))) return; try { await api.del(`/api/trash/${r.id}`); load(); } catch (e) { store.toast(e.message, 'error'); } }
  async function purgeAll() { if (!(await store.confirm('휴지통을 비웁니다. 되돌릴 수 없습니다.', { danger: true, ok: '휴지통 비우기' }))) return; try { await api.del('/api/trash'); load(); } catch (e) { store.toast(e.message, 'error'); } }
  if (!rows) return null;
  return (
    <div>
      {store.isAdmin && rows.length > 0 && <button className="btn danger mb-16" onClick={purgeAll}>휴지통 비우기</button>}
      {!rows.length ? <Empty icon="🗑️">휴지통이 비어 있습니다.</Empty> : (
        <table className="tbl"><thead><tr><th>구분</th><th>제목</th><th>삭제일시</th><th>삭제자</th><th /></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td><span className="badge outline">{ENTITIES[r.type]?.label}</span></td><td><DemoBadge rec={r} /> {titleOf(r)}<div className="small muted">{r.code}</div></td><td className="small nowrap">{fmtDateTime(r.deletedAt)}</td><td>{store.userName(r.deletedBy)}</td>
            <td className="nowrap">{store.canEdit && <button className="btn xs primary" onClick={() => restore(r)}>복구</button>} {store.isAdmin && <button className="btn xs danger" onClick={() => purge(r)}>영구 삭제</button>}</td></tr>)}</tbody></table>
      )}
    </div>
  );
}

function Integrations() {
  const store = useStore();
  const ai = store.boot.ai;
  const feeds = store.list('source').filter((s) => s.data.method === 'RSS/Atom 자동' && s.data.feedUrl);
  const [health, setHealth] = useState(null);
  const [rules, setRules] = useState(null);
  const [authSt, setAuthSt] = useState(null);
  useEffect(() => { api.get('/api/health').then(setHealth).catch((e) => setHealth({ error: e.message })); api.get('/api/auth/state').then(setAuthSt).catch(() => {}); }, []);
  async function deployRules() {
    try { setRules({ busy: true }); setRules(await api.post('/api/admin/deploy-rules')); } catch (e) { setRules({ error: e.message }); }
  }
  const ok = (v) => (v === 'ok' ? <Badge cls="green">정상</Badge> : v ? <Badge cls="red">{v}</Badge> : <Badge cls="gray">확인 안 됨</Badge>);
  const env = health?.envNames || {};
  const ENV_LABEL = { serviceAccountJson: '서비스 계정(JSON)', adminProjectId: '서버 프로젝트 ID', adminClientEmail: '서버 서비스 계정 이메일', adminPrivateKey: '서버 비공개 키', webConfigJson: '웹 설정(JSON)', apiKey: '웹 API 키', authDomain: '인증 도메인', projectId: '프로젝트 ID', storageBucket: 'Storage 버킷', messagingSenderId: '메시징 발신자 ID', appId: '앱 ID', measurementId: '측정 ID', geminiKey: 'Gemini API 키', lawOc: '국가법령정보센터 OC', dataGoKrKey: '공공데이터포털 인증키', naverClientId: '네이버 검색 Client ID', naverClientSecret: '네이버 검색 Client Secret', geminiModel: 'Gemini 모델', openaiKey: 'OpenAI API 키(대체)', openaiModel: 'OpenAI 모델', openaiBaseUrl: 'OpenAI 주소', cronSecret: '정기 작업 비밀값' };
  return (
    <div className="col gap-16" style={{ maxWidth: 820 }}>
      <div className="card card-b">
        <div className="row between"><h3>Firebase (데이터·로그인·첨부파일)</h3>{health ? (health.ok ? <Badge cls="green">연결됨</Badge> : <Badge cls="red">점검 필요</Badge>) : <Badge cls="gray">확인 중</Badge>}</div>
        {health?.error && <div className="notice danger">{health.error}</div>}
        {health && !health.error && <table className="tbl mt-8"><tbody>
          <tr><td>프로젝트</td><td>{health.firebase.projectId || '-'}{health.firebase.emulator ? ' (로컬 에뮬레이터)' : ''}</td></tr>
          <tr><td>Cloud Firestore (업무 데이터)</td><td>{ok(health.checks.firestore)}</td></tr>
          <tr><td>Google 로그인</td><td>{!authSt ? '확인 중' : authSt.googleSignIn ? <Badge cls="green">사용 중</Badge> : <><Badge cls="gray">꺼짐</Badge> <span className="small muted">Firebase 콘솔 → Authentication → 로그인 방법 → Google → 사용 설정</span></>}</td></tr>
          <tr><td>Storage (첨부파일·백업)</td><td>{ok(health.checks.storage)} <span className="small muted">{health.firebase.bucket}</span></td></tr>
          <tr><td>Authentication (로그인)</td><td>{health.firebase.webConfigComplete ? <Badge cls="green">웹 설정 확인</Badge> : <Badge cls="red">웹 설정 누락</Badge>}</td></tr>
          <tr><td>정기 작업 (Vercel Cron)</td><td>{health.cron.secretConfigured ? <Badge cls="green">CRON_SECRET 설정됨 · 수집 06:10 · 분석 07:30, 11:30, 16:30(KST)</Badge> : <Badge cls="orange">CRON_SECRET 미설정 — 정기 AI 분석 불가</Badge>}</td></tr>
        </tbody></table>}
        {store.isAdmin && <div className="mt-8"><button className="btn sm" onClick={deployRules} disabled={rules?.busy}>보안 규칙 다시 배포</button> {rules && !rules.busy && <span className="small">{rules.error || `Firestore: ${rules.firestore || rules.skipped || '-'} / Storage: ${rules.storage || rules.skipped || '-'}`}</span>}
          <div className="help">사용자별 접근 권한(Firestore·Storage 보안 규칙)을 서버의 서비스 계정으로 배포합니다. 최초 설정 시 자동으로 한 번 실행됩니다.</div></div>}
      </div>
      {store.isAdmin && health?.envNames && <div className="card card-b">
        <h3>서버가 사용 중인 환경변수 이름</h3>
        <p className="small muted">값은 표시하지 않으며 서버에서만 사용됩니다.</p>
        <table className="tbl"><tbody>{Object.entries(ENV_LABEL).map(([k, l]) => <tr key={k}><td>{l}</td><td>{env[k]?.length ? env[k].map((n) => <code key={n} style={{ marginRight: 6 }}>{n}</code>) : <span className="muted small">미설정</span>}</td></tr>)}</tbody></table>
      </div>}
      <div className="card card-b">
        <div className="row between"><h3>AI 분석 ({ai.provider || 'Google Gemini'})</h3>{ai.enabled ? <Badge cls="green">연동됨 · {ai.model}</Badge> : <Badge cls="gray">미연동</Badge>}</div>
        <p className="small">{ai.enabled ? 'AI 분석 결과는 공식 정보와 구분된 "AI 생성" 표시와 근거 자료 목록이 함께 저장되며, 담당자가 검토·확정해야 본문에 반영됩니다.' : 'AI 기능은 Vercel 환경변수 GEMINI_API_KEY(필요 시 GEMINI_MODEL)가 설정되면 활성화됩니다. API 키는 서버에서만 사용되며 브라우저로 전달되지 않습니다. 미연동 상태에서는 어떤 AI 결과도 생성·표시하지 않습니다.'}</p>
      </div>
      <div className="card card-b">
        <div className="row between"><h3>자동 정보 모니터링 (수집 API 인증값)</h3>{store.settings.collectorEnabled ? <Badge cls="green">정기 수집 사용</Badge> : <Badge cls="gray">정기 수집 사용 안 함</Badge>}</div>
        <p className="small">한국 시간 06:10에 정보를 수집합니다. 분석은 07:30, 11:30, 16:30에 따로 실행하며 신규 중요자료와 누적 자료를 함께 처리합니다. 실행 시각은 지연될 수 있습니다. 하루 자동 한도(최대 15회)와 전체 AI 월간 한도는 모든 시간대가 공유합니다. 기관 사이트의 로그인·접근 제한은 우회하지 않습니다.</p>
        <CollectEnv />
      </div>
      <div className="card card-b"><h3>외부 발송·게시</h3><p className="small">이 시스템은 이메일·문자 발송, 외부 홈페이지 게시, 외부 시스템 데이터 변경을 수행하지 않습니다. 콘텐츠의 '게시 URL'은 사용자가 직접 게시한 결과를 기록하는 용도입니다.</p></div>
    </div>
  );
}

function CollectEnv() {
  const [st] = useCollectStatus();
  return <EnvStatus st={st} />;
}

function Account() {
  const store = useStore();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [providers, setProviders] = useState(signInProviders());
  const [google, setGoogle] = useState(false);
  useEffect(() => { api.get('/api/auth/state').then((r) => setGoogle(!!r.googleSignIn)).catch(() => {}); }, []);
  const hasPassword = providers.includes('password');
  const hasGoogle = providers.includes('google.com');
  async function save() {
    if (f.next !== f.confirm) return store.toast('새 비밀번호 확인이 일치하지 않습니다.', 'error');
    if (!/[A-Za-z]/.test(f.next) || !/[0-9]/.test(f.next) || f.next.length < 8) return store.toast('비밀번호는 영문과 숫자를 포함해 8자 이상이어야 합니다.', 'error');
    try { await changePassword(f.current, f.next); setF({ current: '', next: '', confirm: '' }); store.toast('비밀번호가 변경되었습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function link() {
    try { await linkGoogle(); setProviders(signInProviders()); store.toast('Google 계정이 연결되었습니다. 이제 Google로도 로그인할 수 있습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div style={{ maxWidth: 420 }}>
      <p>{store.user.name} ({store.user.username}) · {ROLE_LABEL[store.user.role] || store.user.role}</p>
      <h3>로그인 방법</h3>
      <div className="row mb-16" style={{ gap: 6 }}>
        {hasPassword && <Badge cls="blue">이메일·비밀번호</Badge>}
        {hasGoogle && <Badge cls="green">Google 계정</Badge>}
        {google && !hasGoogle && <button className="btn sm" onClick={link}>Google 계정 연결</button>}
      </div>
      {hasPassword ? <>
        <h3>비밀번호 변경</h3>
        {[['current', '현재 비밀번호'], ['next', '새 비밀번호 (영문+숫자 8자 이상)'], ['confirm', '새 비밀번호 확인']].map(([k, l]) => <div key={k} className="mb-16"><label className="label">{l}</label><input type="password" className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} autoComplete={k === 'current' ? 'current-password' : 'new-password'} /></div>)}
        <button className="btn primary" onClick={save}>비밀번호 변경</button>
      </> : <p className="small muted">Google 계정으로만 로그인하는 사용자입니다. 비밀번호 로그인이 필요하면 관리자에게 '비밀번호 초기화'를 요청하세요.</p>}
    </div>
  );
}

export default function SettingsPage() {
  const store = useStore();
  const { query } = useRoute();
  const asked = query.tab || 'general';
  const tabs = [
    { key: 'general', label: '일반' }, { key: 'alerts', label: '알림·자동화' }, { key: 'monitor', label: '자동 모니터링(키워드·AI)' }, { key: 'taxonomy', label: '업종 공정·설비 분류' }, { key: 'sites', label: '사업장' },
    ...(store.isAdmin ? [{ key: 'users', label: '사용자·권한' }, { key: 'usage', label: '사용량·비용(추정)' }, { key: 'data', label: '데이터·백업' }] : []),
    { key: 'trash', label: '휴지통' }, { key: 'integrations', label: '외부 연동 상태' }, { key: 'account', label: '내 계정' },
  ].filter((t) => settingsTabVisible(t.key, store.user.role)); // 5.5-B 사업장 계정은 휴지통 탭 숨김(서버 403)
  // 5.5-B 권한 밖 탭 주소를 직접 열면 빈 화면 대신 안내 후 일반 탭
  const tab = tabs.some((t) => t.key === asked) ? asked : 'general';
  return (
    <div>
      <PageHead crumb="13" title="환경설정" />
      <div className="card">
        <Tabs tabs={tabs} value={tab} onChange={(t) => setQuery({ tab: t })} />
        <div className="card-b">
          {asked !== tab && <div className="notice warn mb-12" role="alert">요청한 설정 화면은 관리자 전용이거나 이 계정으로 볼 수 없습니다. 일반 설정을 표시합니다.</div>}
          {tab === 'general' && <General />}
          {tab === 'alerts' && <Alerts />}
          {tab === 'monitor' && <MonitorSettings />}
          {tab === 'taxonomy' && <Taxonomy />}
          {tab === 'sites' && <RecordList type="site" allowImport={false} columns={['name', 'industry', 'address']} />}
          {tab === 'users' && store.isAdmin && <Users />}
          {tab === 'usage' && store.isAdmin && <UsagePanel />}
          {tab === 'data' && store.isAdmin && <DataMgmt />}
          {tab === 'trash' && settingsTabVisible('trash', store.user.role) && <Trash />}
          {tab === 'integrations' && <Integrations />}
          {tab === 'account' && <Account />}
        </div>
      </div>
    </div>
  );
}
