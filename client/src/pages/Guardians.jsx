// 3-3 세이프티 가디언스 연동 화면(관리 메뉴 11종)
// 원칙: 기본 꺼짐 · 관리자 승인 자료만 전송 · 수신 자료는 자동 반영 없이 검토 · 실제 연결 시험 성공 전에는 "연결 확인됨"을 표시하지 않음
import React, { useEffect, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api } from '../api.js';
import { fmtDateTime, kstToday, download, ENTITIES } from '../util.js';
import { PageHead, Badge, Link, Empty, Modal } from '../components/ui.jsx';
import { GX_MENUS, GX_SEND, GX_RECV, GX_OUT_STATUS, GX_IN_STATUS } from '@shared/guardians.js';

const CRUMB = '14. 세이프티 가디언스 연동';
const LEVEL_CLS = { none: 'gray', off: 'gray', untested: 'orange', fail: 'red', ok: 'green' };
const OUT_CLS = { '승인 대기': 'orange', 승인됨: 'blue', '전송 완료': 'green', '전송 실패': 'red', 반려: 'gray', 취소: 'gray', '파일로 전달': 'blue' };
const IN_CLS = { '검토 대기': 'orange', '충돌 검토': 'red', '반영 완료': 'green', '참고 보관': 'blue', '반영 안 함': 'gray', 오류: 'red' };

export function GxNav() {
  const { path, search } = useRoute();
  const store = useStore();
  const cur = decodeURIComponent(path + (search || ''));
  // 5.5-B 관리자 전용 화면(연동 설정·파일·기록)은 관리자에게만 표시
  return <div className="row mb-16" style={{ gap: 6, flexWrap: 'wrap' }}>{GX_MENUS.filter((m) => !m.adminOnly || store.isAdmin).map((m) => <button key={m.key} className={`btn xs ${cur === decodeURIComponent(m.path) ? 'primary' : ''}`} onClick={() => navigate(m.path)}>{m.label}</button>)}</div>;
}

// 3.5-B: 가디언스 API는 편집 권한(담당자 이상) 전용 — 열람자·사업장 계정은 호출하지 않고 권한 안내만 표시(오류 알림 방지)
const GX_DENIED = '세이프티 가디언스 연동 화면은 편집 권한(담당자 이상)이 필요합니다.';
function useGx(url, deps = [], skip = false) {
  const store = useStore();
  const [data, setData] = useState(null);
  const denied = !store.canEdit;
  const load = () => (skip ? Promise.resolve() : denied ? Promise.resolve(setData({ error: GX_DENIED, denied: true })) : api.get(url).then(setData).catch((e) => { store.toast(e.message, 'error'); setData({ error: e.message }); }));
  useEffect(() => { setData(null); load(); }, [...deps, skip, denied]); // eslint-disable-line react-hooks/exhaustive-deps
  return [data, load];
}

function StateBox({ state }) {
  const store = useStore();
  if (!state) return null;
  return (
    <div className="card card-b mb-16">
      <div className="row between"><b>연결 상태</b><Badge cls={LEVEL_CLS[state.level]}>{state.label}</Badge></div>
      <div className="small muted mt-8">상대 시스템 주소 {state.urlSet ? '설정됨' : '미설정'} · 공유 비밀키 {state.secretSet ? '설정됨' : '미설정'} (값은 서버에만 보관하며 화면에 표시하지 않습니다) · 연동 스위치 {state.enabled ? '켜짐' : '꺼짐'}</div>
      {state.level !== 'ok' && <div className="small mt-8">연동이 확인되지 않은 동안에도 {store.isAdmin ? <Link to="/guardians/files">파일 내보내기·가져오기</Link> : '관리자의 파일 내보내기·가져오기'}로 자료를 주고받을 수 있습니다.</div>}
    </div>
  );
}

export function GxHubPage() {
  const [d] = useGx('/api/guardians/status');
  return (
    <div>
      <PageHead crumb={CRUMB} title="세이프티 가디언스 연동 현황" desc="세이프티 인텔리전스와 세이프티 가디언스는 각각 독립 운영되며(Firebase 통합 없음), 관리자가 승인한 자료만 서버 간 서명 인증으로 주고받습니다. 받은 자료는 자동 반영하지 않고 검토 후 반영합니다." />
      <GxNav />
      {!d ? <div className="muted">불러오는 중…</div> : d.error ? <Empty>{d.error}</Empty> : <>
        <StateBox state={d.state} />
        <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
          {[['전송 승인 대기', d.out['승인 대기'], '/guardians/outbox?status=' + encodeURIComponent('승인 대기')], ['승인됨(전송 전)', d.out['승인됨'], '/guardians/outbox?status=' + encodeURIComponent('승인됨')], ['전송 실패', d.out['전송 실패'], '/guardians/outbox?status=' + encodeURIComponent('전송 실패')], ['전송 완료', d.out['전송 완료'], '/guardians/outbox?status=' + encodeURIComponent('전송 완료')],
            ['수신 검토 대기', d.in['검토 대기'], '/guardians/inbox?status=' + encodeURIComponent('검토 대기')], ['충돌 검토', d.in['충돌 검토'], '/guardians/inbox?status=' + encodeURIComponent('충돌 검토')], ['반영 완료', d.in['반영 완료'], '/guardians/inbox?status=' + encodeURIComponent('반영 완료')]]
            .map(([l, v, to]) => <button key={l} className="kpi" onClick={() => navigate(to)}><div className="k">{l}</div><div className="v">{v ?? '-'}<small>건</small></div></button>)}
        </div>
        <div className="grid2">
          <div className="card card-b"><h3 className="mb-8">보내는 자료 {d.sendTypes.length}종</h3><table className="tbl compact"><tbody>{d.sendTypes.map((t) => <tr key={t.type}><td>{t.label}</td><td className="small muted">{t.type}</td><td>{d.state.send[t.type] ? <Badge cls="blue">허용</Badge> : <Badge cls="gray">꺼짐</Badge>}</td></tr>)}</tbody></table></div>
          <div className="card card-b"><h3 className="mb-8">받는 자료 {d.recvTypes.length}종</h3><table className="tbl compact"><tbody>{d.recvTypes.map((t) => <tr key={t.type}><td>{t.label}</td><td className="small muted">{t.apply ? `반영 대상: ${{ site: '사업장', task: '업무', event: '일정' }[t.apply]}` : '참고 보관'}</td><td>{d.state.recv[t.type] ? <Badge cls="blue">허용</Badge> : <Badge cls="gray">꺼짐</Badge>}</td></tr>)}</tbody></table></div>
        </div>
      </>}
    </div>
  );
}

export function GxSettingsPage() {
  const store = useStore();
  const [d, reload] = useGx('/api/guardians/status');
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (d?.state) setF({ enabled: d.state.enabled, send: { ...d.state.send }, recv: { ...d.state.recv } }); }, [d]);
  if (!store.isAdmin) return <div><PageHead crumb={CRUMB} title="연동 설정" /><GxNav /><Empty>관리자만 변경할 수 있습니다.</Empty></div>;
  const save = async () => {
    if (f.enabled && !(await store.confirm('연동을 켭니다. 켠 뒤에도 관리자가 승인한 자료만, 허용한 유형만 전송됩니다. 계속할까요?'))) return;
    setBusy(true); try { await api.put('/api/guardians/settings', f); store.toast('연동 설정을 저장했습니다.'); reload(); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const test = async () => { setBusy(true); try { const r = await api.post('/api/guardians/test'); store.toast(r.result.ok ? '연결 시험 성공(상대 서명 확인)' : `연결 시험 실패: ${r.result.message}`, r.result.ok ? '' : 'error'); reload(); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  const tog = (grp, k) => setF({ ...f, [grp]: { ...f[grp], [k]: !f[grp][k] } });
  return (
    <div>
      <PageHead crumb={CRUMB} title="연동 설정·연결 시험" desc="기본값은 꺼짐입니다. 상대 시스템 주소(GUARDIANS_API_URL)와 공유 비밀키(GUARDIANS_SHARED_SECRET)는 Vercel 서버 환경변수로만 등록합니다." />
      <GxNav />
      {!d || !f ? <div className="muted">불러오는 중…</div> : <>
        <StateBox state={d.state} />
        <div className="card card-b mb-16">
          <label className="check"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> <b>서버 간 연동 사용</b> <span className="small muted">(끄면 전송·수신 API가 모두 차단되고 파일 방식만 사용)</span></label>
          <div className="grid2 mt-16">
            <div><div className="label">전송 허용 유형</div>{Object.entries(GX_SEND).map(([k, v]) => <label key={k} className="check small" style={{ display: 'block' }}><input type="checkbox" checked={!!f.send[k]} onChange={() => tog('send', k)} /> {v.label}</label>)}</div>
            <div><div className="label">수신 허용 유형</div>{Object.entries(GX_RECV).map(([k, v]) => <label key={k} className="check small" style={{ display: 'block' }}><input type="checkbox" checked={!!f.recv[k]} onChange={() => tog('recv', k)} /> {v.label}</label>)}</div>
          </div>
          <div className="row mt-16" style={{ gap: 8 }}><button className="btn primary" disabled={busy} onClick={save}>설정 저장</button><button className="btn" disabled={busy || !d.state.configured} onClick={test}>연결 시험</button>{!d.state.configured && <span className="small muted">연동 정보가 없어 연결 시험을 할 수 없습니다.</span>}</div>
        </div>
      </>}
    </div>
  );
}

export function GxSitesPage() {
  const store = useStore();
  const [d, reload] = useGx('/api/guardians/sites');
  const [edit, setEdit] = useState({});
  const save = async (s) => { try { await api.put(`/api/guardians/sites/${s.siteId}`, edit[s.siteId] || { sgId: '' }); store.toast('저장했습니다.'); setEdit({ ...edit, [s.siteId]: undefined }); reload(); } catch (e) { store.toast(e.message, 'error'); } };
  return (
    <div>
      <PageHead crumb={CRUMB} title="사업장 매핑" desc="세이프티 인텔리전스 사업장과 세이프티 가디언스 사업장(workplaces 문서 ID)을 1:1로 연결합니다. 매핑을 지워도 양쪽 사업장 자료는 바뀌지 않습니다." />
      <GxNav />
      {!d ? <div className="muted">불러오는 중…</div> : d.error ? <Empty>{d.error}</Empty> : !d.sites?.length ? <Empty>등록된 사업장이 없습니다.</Empty> : (
        <div className="card table-wrap"><table className="tbl"><thead><tr><th>사업장</th><th>업종</th><th>가디언스 사업장 ID</th><th>가디언스 사업장명</th><th>최근 동기화</th>{store.isAdmin && <th />}</tr></thead>
          <tbody>{d.sites.map((s) => { const e = edit[s.siteId]; return (
            <tr key={s.siteId}><td><Link to={`/sites/${s.siteId}`}>{s.demo && <span className="badge demo">DEMO</span>} {s.name}</Link><div className="small muted">{s.code}</div></td><td>{s.industry || '-'}</td>
              <td>{e ? <input className="input sm" value={e.sgId} onChange={(ev) => setEdit({ ...edit, [s.siteId]: { ...e, sgId: ev.target.value } })} /> : s.sgId || <span className="muted small">미매핑</span>}</td>
              <td>{e ? <input className="input sm" value={e.sgName} onChange={(ev) => setEdit({ ...edit, [s.siteId]: { ...e, sgName: ev.target.value } })} /> : s.sgName || '-'}</td>
              <td className="small">{s.lastSyncedAt ? fmtDateTime(s.lastSyncedAt) : '-'}</td>
              {store.isAdmin && <td>{e ? <><button className="btn xs primary" onClick={() => save(s)}>저장</button> <button className="btn xs" onClick={() => setEdit({ ...edit, [s.siteId]: undefined })}>취소</button></> : <button className="btn xs" onClick={() => setEdit({ ...edit, [s.siteId]: { sgId: s.sgId, sgName: s.sgName } })}>수정</button>}</td>}
            </tr>); })}</tbody></table></div>
      )}
    </div>
  );
}

export function GxMapPage() {
  const store = useStore();
  const [d, reload] = useGx('/api/guardians/map');
  const del = async (m) => { if (!(await store.confirm('이 ID 매핑을 해제합니다. 양쪽 자료는 바뀌지 않으며, 이후 수신 자료는 연결 대상을 찾지 못해 "참고 보관"만 가능합니다. 계속할까요?'))) return; try { await api.del(`/api/guardians/map/${m.id}`); reload(); } catch (e) { store.toast(e.message, 'error'); } };
  return (
    <div>
      <PageHead crumb={CRUMB} title="자료 ID 매핑" desc="전송이 완료되면 상대 시스템이 돌려준 ID(sgId)를 원본 자료와 연결합니다. 이후 가디언스의 개선조치·일정 이행 보고가 이 연결로 해당 업무·일정에 반영됩니다." />
      <GxNav />
      {!d ? <div className="muted">불러오는 중…</div> : d.error ? <Empty>{d.error}</Empty> : !d.items?.length ? <Empty>아직 매핑된 자료가 없습니다(전송 완료된 자료가 없음).</Empty> : (
        <div className="card table-wrap"><table className="tbl"><thead><tr><th>원본 자료</th><th>유형</th><th>가디언스 ID</th><th>최근 동기화</th>{store.isAdmin && <th />}</tr></thead>
          <tbody>{d.items.map((m) => <tr key={m.id}><td><Link to={`/${pathOf(store, m.siId)}`}>{m.siCode}</Link> {m.title}</td><td>{GX_SEND[m.sgType]?.label || m.sgType}</td><td>{m.sgId}</td><td className="small">{m.lastSyncedAt ? fmtDateTime(m.lastSyncedAt) : '-'}</td>{store.isAdmin && <td><button className="btn xs" onClick={() => del(m)}>매핑 해제</button></td>}</tr>)}</tbody></table></div>
      )}
    </div>
  );
}
function pathOf(store, id) { const r = store.get(id); return r ? `${ENTITIES[r.type]?.path || r.type}/${r.id}` : ''; }

export function GxOutboxPage() {
  const store = useStore();
  const { query } = useRoute();
  const status = query.status || '';
  const [d, reload] = useGx(`/api/guardians/outbox${status ? `?status=${encodeURIComponent(status)}` : ''}`, [status]);
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const act = async (it, a, body) => {
    if (a === 'send' && !(await store.confirm(`"${it.title}"을(를) 세이프티 가디언스로 전송합니다. 계속할까요?`))) return;
    setBusy(true);
    try {
      const r = await api.post(`/api/guardians/outbox/${it.id}/${a}`, body);
      if (r.results) { const x = r.results[0]; store.toast(x.result === 'sent' ? '전송 완료(상대 서명 확인)' : x.result === 'skip' ? `전송 안 함: ${x.reason}` : `전송 실패: ${x.reason}`, x.result === 'sent' ? '' : 'error'); } else store.toast('처리했습니다.');
      setView(null); reload();
    } catch (e) {
      if (/변경되었습니다/.test(e.message) && a === 'approve' && (await store.confirm(`${e.message}\n변경된 사실을 확인했고 요청 당시 내용으로 승인할까요?`))) { await act(it, 'approve', { confirmChanged: true }); return; }
      store.toast(e.message, 'error');
    } finally { setBusy(false); }
  };
  const sendAll = async () => { if (!(await store.confirm('승인된 자료(최대 20건)를 전송합니다. 계속할까요?'))) return; setBusy(true); try { const r = await api.post('/api/guardians/send-approved'); const ok = r.results.filter((x) => x.result === 'sent').length; store.toast(`전송 완료 ${ok}건 / 실패·보류 ${r.results.length - ok}건`); reload(); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  return (
    <div>
      <PageHead crumb={CRUMB} title={status ? `전송 — ${status}` : '전송 이력'} desc="담당자가 자료 화면에서 '가디언스로 보내기'를 요청하면 승인 대기로 등록됩니다. 관리자가 내용을 확인·승인한 자료만 전송됩니다." />
      <GxNav />
      <div className="row mb-16" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className={`btn xs ${!status ? 'primary' : ''}`} onClick={() => navigate('/guardians/outbox')}>전체</button>
        {GX_OUT_STATUS.map((s) => <button key={s} className={`btn xs ${status === s ? 'primary' : ''}`} onClick={() => navigate('/guardians/outbox?status=' + encodeURIComponent(s))}>{s}</button>)}
        <div className="grow" />{store.isAdmin && <button className="btn sm" disabled={busy} onClick={sendAll}>승인된 자료 전송</button>}
      </div>
      {!d ? <div className="muted">불러오는 중…</div> : d.error ? <Empty>{d.error}</Empty> : !d.items?.length ? <Empty>해당하는 전송 요청이 없습니다.</Empty> : (
        <div className="card table-wrap"><table className="tbl"><thead><tr><th>자료</th><th>유형</th><th>대상 사업장</th><th>상태</th><th>요청</th><th>승인</th><th>전송</th><th /></tr></thead>
          <tbody>{d.items.map((it) => (
            <tr key={it.id}><td><Link to={`/${pathOf(store, it.recordId)}`}>{it.recordCode}</Link><div className="small">{it.title}</div></td><td className="small">{it.label}</td>
              <td className="small">{(it.targets || []).length ? it.targets.map((t) => <div key={t.siteId}>{t.siteName} {t.sgId ? `→ ${t.sgId}` : <Badge cls="orange">미매핑</Badge>}</div>) : '전체(사업장 지정 없음)'}</td>
              <td><Badge cls={OUT_CLS[it.status]}>{it.status}</Badge>{it.lastError && <div className="small" style={{ color: 'var(--red, #c00)' }}>{it.lastError}</div>}</td>
              <td className="small">{store.userName(it.requestedBy)}<div className="muted">{fmtDateTime(it.requestedAt)}</div></td>
              <td className="small">{it.approvedAt ? <>{store.userName(it.approvedBy)}<div className="muted">{fmtDateTime(it.approvedAt)}</div></> : '-'}</td>
              <td className="small">{it.sentAt ? fmtDateTime(it.sentAt) : it.attempts ? `시도 ${it.attempts}회` : '-'}</td>
              <td><button className="btn xs" onClick={() => setView(it)}>내용</button></td>
            </tr>))}</tbody></table></div>
      )}
      {view && <Modal title={`전송 내용 — ${view.label}`} onClose={() => setView(null)} size="lg" footer={<>
        {store.isAdmin && view.status === '승인 대기' && <button className="btn primary" disabled={busy} onClick={() => act(view, 'approve')}>승인</button>}
        {store.isAdmin && ['승인됨', '전송 실패'].includes(view.status) && <button className="btn primary" disabled={busy} onClick={() => act(view, 'send')}>{view.status === '전송 실패' ? '재전송' : '전송'}</button>}
        {store.isAdmin && ['승인 대기', '승인됨', '전송 실패'].includes(view.status) && <button className="btn" disabled={busy} onClick={async () => { const reason = window.prompt('반려 사유'); if (reason !== null) act(view, 'reject', { reason }); }}>반려</button>}
        {view.status === '승인 대기' && <button className="btn" disabled={busy} onClick={() => act(view, 'cancel')}>요청 취소</button>}
        <button className="btn" onClick={() => setView(null)}>닫기</button></>}>
        <p className="small muted">아래 내용만 전송됩니다. 비공개 필드·메모·담당자 개인정보는 제외되며, 전화번호·이메일 형태는 가려집니다.</p>
        <PayloadTable payload={view.payload} />
        {view.rejectReason && <p className="small">반려 사유: {view.rejectReason}</p>}
        <p className="small muted">중복 방지키: {view.idempotencyKey}{view.sgId ? ` · 가디언스 ID ${view.sgId}` : ''}</p>
      </Modal>}
    </div>
  );
}

function PayloadTable({ payload }) {
  return <table className="tbl compact"><tbody>{Object.entries(payload || {}).map(([k, v]) => <tr key={k}><th style={{ width: 160 }}>{k}</th><td style={{ whiteSpace: 'pre-wrap' }}>{Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? [x.category, x.text].filter(Boolean).join(' · ') : x)).join('\n') : String(v)}</td></tr>)}</tbody></table>;
}

export function GxInboxPage() {
  const store = useStore();
  const { query } = useRoute();
  const status = query.status || '';
  const [d, reload] = useGx(`/api/guardians/inbox${status ? `?status=${encodeURIComponent(status)}` : ''}`, [status]);
  const [view, setView] = useState(null);
  const [choice, setChoice] = useState({});
  const [siteId, setSiteId] = useState('');
  const [busy, setBusy] = useState(false);
  const sites = store.list('site');
  const decide = async (action, extra = {}) => {
    setBusy(true);
    try { const r = await api.post(`/api/guardians/inbox/${view.id}/decide`, { action, fields: choice, ...extra }); await store.sync(); store.toast(`처리했습니다(${r.status}).`); setView(null); reload(); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const open = (it) => { setView(it); setChoice({}); setSiteId(''); };
  return (
    <div>
      <PageHead crumb={CRUMB} title={status ? `수신 자료 — ${status}` : '수신 자료 검토'} desc="세이프티 가디언스에서 받은 자료입니다. 자동으로 반영하지 않으며, 관리자가 반영·참고 보관·반영 안 함을 선택합니다. 기존 자료와 값이 다르면 항목별로 유지 또는 수신값을 고릅니다." />
      <GxNav />
      <div className="row mb-16" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className={`btn xs ${!status ? 'primary' : ''}`} onClick={() => navigate('/guardians/inbox')}>전체</button>
        {GX_IN_STATUS.map((s) => <button key={s} className={`btn xs ${status === s ? 'primary' : ''}`} onClick={() => navigate('/guardians/inbox?status=' + encodeURIComponent(s))}>{s}</button>)}
      </div>
      {!d ? <div className="muted">불러오는 중…</div> : d.error ? <Empty>{d.error}</Empty> : !d.items?.length ? <Empty>해당하는 수신 자료가 없습니다.</Empty> : (
        <div className="card table-wrap"><table className="tbl"><thead><tr><th>유형</th><th>가디언스 사업장</th><th>연결 사업장</th><th>상태</th><th>수신</th><th>경로</th><th /></tr></thead>
          <tbody>{d.items.map((it) => (
            <tr key={it.id}><td>{it.label}<div className="small muted">외부 ID {it.externalId}</div></td><td className="small">{it.sgWorkplaceId || '-'}</td><td className="small">{it.siteId ? store.get(it.siteId)?.data?.name || it.siteId : <span className="muted">미매핑</span>}</td>
              <td><Badge cls={IN_CLS[it.status]}>{it.status}</Badge></td><td className="small">{fmtDateTime(it.receivedAt)}</td><td className="small">{it.via === 'file' ? '파일' : '서버 연동'}</td>
              <td><button className="btn xs" onClick={() => open(it)}>검토</button></td></tr>))}</tbody></table></div>
      )}
      {view && <Modal title={`수신 자료 — ${view.label}`} onClose={() => setView(null)} size="lg" footer={<>
        {store.isAdmin && ['검토 대기', '충돌 검토', '오류'].includes(view.status) && <>
          {GX_RECV[view.type]?.apply && <button className="btn primary" disabled={busy} onClick={() => decide('apply', GX_RECV[view.type].apply === 'site' && !view.siteId ? (siteId === 'new' ? { create: true } : { siteId: Number(siteId) || undefined }) : {})}>반영</button>}
          <button className="btn" disabled={busy} onClick={() => decide('keep')}>참고 보관</button>
          <button className="btn" disabled={busy} onClick={() => decide('ignore')}>반영 안 함</button></>}
        <button className="btn" onClick={() => setView(null)}>닫기</button></>}>
        <PayloadTable payload={view.data} />
        {view.dropped?.length > 0 && <p className="small muted">제외된 항목(허용 목록 밖·개인정보): {view.dropped.join(', ')}</p>}
        {view.conflict && <div className="card card-b mt-8"><b>충돌 항목 — 항목별로 선택하세요</b>
          <table className="tbl compact mt-8"><thead><tr><th>항목</th><th>현재 값(인텔리전스)</th><th>수신 값(가디언스)</th></tr></thead>
            <tbody>{view.conflict.diffs.map((x) => <tr key={x.key}><td>{x.label}</td>
              <td><label className="check small"><input type="radio" name={`c-${x.key}`} checked={choice[x.key] === 'si'} onChange={() => setChoice({ ...choice, [x.key]: 'si' })} /> {x.si || '(비어 있음)'}</label></td>
              <td><label className="check small"><input type="radio" name={`c-${x.key}`} checked={choice[x.key] === 'sg'} onChange={() => setChoice({ ...choice, [x.key]: 'sg' })} /> {x.sg}</label></td></tr>)}</tbody></table></div>}
        {GX_RECV[view.type]?.apply === 'site' && !view.siteId && ['검토 대기', '오류'].includes(view.status) && <div className="mt-8"><div className="label">연결할 사업장(매핑 없음)</div>
          <select className="input" value={siteId} onChange={(e) => setSiteId(e.target.value)}><option value="">선택</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.demo ? '[DEMO] ' : ''}{s.data.name}</option>)}<option value="new">새 사업장으로 등록</option></select></div>}
        {!GX_RECV[view.type]?.apply && <p className="small muted mt-8">이 유형은 인텔리전스 자료를 바꾸지 않고 참고 자료로만 보관합니다.</p>}
        {view.applied && <p className="small mt-8">반영 결과: 자료 #{view.applied.recordId} — 변경 항목 {view.applied.changed?.join(', ') || '없음'}</p>}
      </Modal>}
    </div>
  );
}

export function GxFilesPage() {
  const store = useStore();
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!store.isAdmin) return <div><PageHead crumb={CRUMB} title="파일 내보내기·가져오기" /><GxNav /><Empty>관리자만 사용할 수 있습니다.</Empty></div>;
  const exp = async (format, mark) => {
    if (mark && !(await store.confirm('승인된 자료를 내보내고 상태를 "파일로 전달"로 바꿉니다. 파일을 가디언스 담당자에게 전달한 경우에만 사용하세요. 계속할까요?'))) return;
    try { download(await api.blob('GET', `/api/guardians/export?format=${format}${mark ? '&mark=1' : ''}`), `가디언스_전송자료_${kstToday()}.${format}`); } catch (e) { store.toast(e.message, 'error'); }
  };
  const imp = async (file) => {
    if (!file) return; setBusy(true);
    try {
      let body;
      if (/\.xlsx$/i.test(file.name)) { const b = new Uint8Array(await file.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); body = { xlsxBase64: btoa(s) }; } else { const j = JSON.parse(await file.text()); body = { items: Array.isArray(j) ? j : j.items }; }
      const r = await api.post('/api/guardians/import', body); setRes(r.results);
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHead crumb={CRUMB} title="파일 내보내기·가져오기" desc="서버 연동이 준비되지 않았거나 꺼져 있을 때 사용하는 대체 방식입니다. 내보내는 파일에는 승인된 자료만 들어가며, 가져온 자료는 수신 검토함으로만 들어갑니다." />
      <GxNav />
      <div className="grid2">
        <div className="card card-b"><h3 className="mb-8">내보내기(인텔리전스 → 가디언스)</h3>
          <p className="small muted">상태가 "승인됨" 또는 "전송 실패"인 자료</p>
          <div className="row" style={{ gap: 8 }}><button className="btn" onClick={() => exp('json')}>JSON 내려받기</button><button className="btn" onClick={() => exp('xlsx')}>Excel 내려받기</button><button className="btn" onClick={() => exp('json', true)}>내려받고 "파일로 전달" 처리</button></div></div>
        <div className="card card-b"><h3 className="mb-8">가져오기(가디언스 → 인텔리전스)</h3>
          <p className="small muted">표준 봉투(JSON) 또는 Excel 양식. 개인정보 항목은 가져올 때 제거됩니다.</p>
          <div className="row" style={{ gap: 8 }}><input type="file" accept=".json,.xlsx" disabled={busy} onChange={(e) => imp(e.target.files[0])} /><button className="btn xs" onClick={async () => { try { download(await api.blob('GET', '/api/guardians/import-template'), '가디언스_수신자료_양식.xlsx'); } catch (e) { store.toast(e.message, 'error'); } }}>Excel 양식</button></div>
          {res && <table className="tbl compact mt-8"><thead><tr><th>중복방지키</th><th>결과</th><th>사유</th></tr></thead><tbody>{res.map((x, i) => <tr key={i}><td className="small">{x.idempotencyKey || '-'}</td><td>{{ accepted: '검토함 등록', duplicate: '이미 받은 자료', rejected: '거부' }[x.result]}</td><td className="small">{x.reason || (x.dropped?.length ? `제외: ${x.dropped.join(', ')}` : '')}</td></tr>)}</tbody></table>}
        </div>
      </div>
    </div>
  );
}

export function GxLogPage() {
  const store = useStore();
  // 연동 기록 API는 관리자 전용 — 다른 권한은 호출하지 않고 안내만(3.5-B: 오류 알림이 뜨던 문제)
  const [d] = useGx('/api/guardians/log', [], !store.isAdmin);
  const [s] = useGx('/api/guardians/status');
  const ACT = { settings: '설정 변경', test: '연결 시험', request: '전송 요청', approve: '승인', reject: '반려', 'send-ok': '전송 완료', 'send-fail': '전송 실패', receive: '수신', 'inbound-reject': '수신 거부(인증)', 'inbox-apply': '수신 반영', 'inbox-keep': '참고 보관', 'inbox-ignore': '반영 안 함', 'site-map': '사업장 매핑', 'site-unmap': '사업장 매핑 해제', 'record-unmap': 'ID 매핑 해제', 'export-mark': '파일로 전달' };
  return (
    <div>
      <PageHead crumb={CRUMB} title="연동 기록·상대측 준비사항" desc="설정 변경·승인·전송·수신·반영 기록입니다(최근 200건)." />
      <GxNav />
      {s?.todo && <div className="card card-b mb-16"><h3 className="mb-8">세이프티 가디언스 쪽에서 필요한 작업</h3>
        <p className="small muted">확인 결과: 세이프티 가디언스는 브라우저가 Firestore에 직접 저장하는 구조이며, 다른 시스템이 호출할 서버 간 연동 API가 아직 없습니다. 아래 작업이 상대 시스템에 구현되어야 서버 연동이 동작합니다(그 전까지는 파일 방식 사용).</p>
        <ol className="small">{s.todo.map((t) => <li key={t}>{t}</li>)}</ol><p className="small muted">표준 규격: {s.schema}</p></div>}
      {!store.isAdmin ? <Empty>연동 기록은 관리자만 볼 수 있습니다.</Empty> : !d ? <div className="muted">불러오는 중…</div> : d.error ? <Empty>{d.error}</Empty> : !d.items?.length ? <Empty>기록이 없습니다.</Empty> : (
        <div className="card table-wrap"><table className="tbl compact"><thead><tr><th>일시</th><th>작업</th><th>처리자</th><th>내용</th></tr></thead>
          <tbody>{d.items.map((x) => <tr key={x.id}><td className="small">{fmtDateTime(x.at)}</td><td>{ACT[x.action] || x.action}</td><td className="small">{x.by === 'guardians' ? '가디언스(서버)' : store.userName(x.by) || x.by}</td><td className="small" style={{ wordBreak: 'break-all' }}>{Object.entries(x.detail || {}).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('/') : typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

// 자료 상세 화면: "가디언스로 보내기" 요청
export function GxSendPanel({ rec }) {
  const store = useStore();
  const types = Object.entries(GX_SEND).filter(([, d]) => d.entity === rec.type && (!d.when || d.when(rec)));
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(types[0]?.[0] || '');
  const [pv, setPv] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open || !type) return; setPv(null); api.get(`/api/guardians/preview/${rec.id}?type=${type}`).then(setPv).catch((e) => store.toast(e.message, 'error')); }, [open, type, rec.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!types.length || !store.canEdit || rec.demo) return null;
  const req = async () => { setBusy(true); try { await api.post('/api/guardians/outbox', { recordId: rec.id, type }); store.toast('전송 요청을 등록했습니다. 관리자 승인 후 전송됩니다.'); setOpen(false); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  return <div className="card card-b mb-16 row between">
    <span className="small muted">세이프티 가디언스 연동 — 관리자 승인 후에만 전송됩니다.</span>
    <button className="btn sm" onClick={() => setOpen(true)}>세이프티 가디언스로 보내기</button>
    {open && <Modal title="세이프티 가디언스로 보내기(전송 요청)" onClose={() => setOpen(false)} size="lg" footer={<><button className="btn primary" disabled={busy || !pv?.preview || !Object.keys(pv.preview.payload).length} onClick={req}>전송 요청 등록</button><button className="btn" onClick={() => setOpen(false)}>닫기</button></>}>
      {types.length > 1 && <select className="input mb-8" value={type} onChange={(e) => setType(e.target.value)}>{types.map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</select>}
      {!pv ? <div className="muted">미리보기를 만드는 중…</div> : <>
        <div className="small mb-8">연결 상태: <Badge cls={LEVEL_CLS[pv.state.level]}>{pv.state.label}</Badge></div>
        <p className="small muted">요청만 등록되며, 관리자가 내용을 확인·승인해야 전송됩니다. {pv.preview?.excluded}</p>
        {pv.preview?.warnings?.map((w) => <div key={w} className="small" style={{ color: 'var(--orange, #b60)' }}>⚠ {w}</div>)}
        {pv.preview && <PayloadTable payload={pv.preview.payload} />}
        {pv.preview?.targets?.length > 0 && <p className="small">대상 사업장: {pv.preview.targets.map((t) => `${t.siteName}${t.sgId ? `(${t.sgId})` : '(미매핑)'}`).join(', ')}</p>}
      </>}
    </Modal>}
  </div>;
}
