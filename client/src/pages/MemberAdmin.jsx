// 4단계 관리자 화면: 회원 관리센터(4.0-E)·공개자료 관리(4.0-D·4.2-H)·회원 화면 미리보기(4.1)
// 비밀번호·복구코드·회원 개인 메모·일정 내용은 서버가 내려주지 않으므로 화면에도 없다.
import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { PageHead, Modal, Empty, Spinner } from '../components/ui.jsx';
import MemberPage from './Member.jsx';
import { uploadTo } from '../firebase.js';

const FMT = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
const fmt = (iso) => (iso ? FMT.format(new Date(iso)) : '-');
const STATE = { active: '정상', suspended: '이용정지', withdrawn: '탈퇴' };
function useLoad(fn, deps) {
  const [s, setS] = useState({ loading: true, data: null, error: '' });
  const reload = useCallback(() => { setS((x) => ({ ...x, loading: true })); fn().then((data) => setS({ loading: false, data, error: '' })).catch((e) => setS({ loading: false, data: null, error: e.message })); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(reload, [reload]);
  return { ...s, reload };
}

// ───────── 회원 관리센터 ─────────
export function MembersAdminPage() {
  const { toast } = useStore();
  const [f, setF] = useState({ q: '', level: '', state: '', sort: 'new' });
  // 기본은 서버 60초 캐시 사용(회원 1,000명이면 화면을 열 때마다 1,000건 읽기 방지). '새로고침'만 최신 상태를 다시 읽는다.
  const [fresh, setFresh] = useState(0);
  // 4.5-O 서버 쪽 페이지 나누기(100명씩)·검색어도 서버에서 걸러 응답 크기를 일정하게 유지
  const [page, setPage] = useState(1); const [qq, setQq] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQq(f.q); setPage(1); }, 400); return () => clearTimeout(t); }, [f.q]);
  const s = useLoad(() => api.get(`/api/admin/members?${new URLSearchParams({ ...f, q: qq, page: String(page), size: '100', ...(fresh ? { fresh: '1' } : {}) })}`), [f.level, f.state, f.sort, fresh, qq, page]);
  const [sel, setSel] = useState(null);
  const [tab, setTab] = useState('list');
  const st = s.data?.stats;
  const list = s.data?.members || [];
  return (
    <div>
      <PageHead title="회원 관리센터" desc="일반회원(아이디 가입) 현황과 관리. 비밀번호·복구코드·개인 메모·일정 내용은 관리자도 볼 수 없습니다." />
      <div className="tabs mb-16">{[['list', '회원 목록·통계'], ['settings', '회원 서비스 설정'], ['policies', '약관·처리방침'], ['log', '관리자 조치 기록']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'settings' ? <MemberSettings data={s.data} reload={s.reload} toast={toast} /> : tab === 'policies' ? <Policies toast={toast} /> : tab === 'log' ? <AdminLog /> : <>
        {s.error && <div className="notice danger">{s.error}</div>}
        {st && <div className="kpis mb-16">
          {[['전체 회원', st.total], ['오늘 가입', st.today], ['최근 7일', st.week], ['이번 달', st.month], ['최근 30일 활동', st.active30], ['90일 미접속', st.dormant90], ['이용정지', st.suspended], ['탈퇴', st.withdrawn], ['일반·우대', `${st.byLevel.basic} · ${st.byLevel.plus}`], ['회원 AI(누적·오늘)', `${st.aiCalls} · ${s.data.stats.aiToday}`], ['자료 다운로드', st.downloads]].map(([l, v]) => (
            <div key={l} className="kpi"><div className="small muted">{l}</div><b style={{ fontSize: 22 }}>{v}</b></div>))}
        </div>}
        <div className="toolbar mb-12" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input className="input" style={{ maxWidth: 220 }} placeholder="아이디 검색" aria-label="아이디 검색" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <select className="input" style={{ width: 'auto' }} aria-label="등급" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}><option value="">전체 등급</option><option value="basic">일반회원</option><option value="plus">우대회원</option></select>
          <select className="input" style={{ width: 'auto' }} aria-label="상태" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}><option value="">전체 상태</option>{Object.entries(STATE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="input" style={{ width: 'auto' }} aria-label="정렬" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })}><option value="new">최근 가입순</option><option value="old">오래된 가입순</option><option value="ai">이번 달 AI 사용 많은 순</option></select>
          <button className="btn" onClick={() => setFresh((n) => n + 1)} title="회원 정보를 지금 다시 읽습니다">새로고침</button>
        </div>
        {s.loading ? <Spinner /> : !list.length ? <Empty>{s.data?.total ? '조건에 맞는 회원이 없습니다.' : '아직 가입한 일반회원이 없습니다.'}</Empty> : (
          <div className="table-wrap"><table className="tbl"><thead><tr><th>아이디</th><th>등급</th><th>상태</th><th>가입일</th><th>최근 로그인</th><th>복구 수단</th><th>AI 사용</th><th>제한</th><th>다운로드</th></tr></thead>
            <tbody>{list.map((m) => <tr key={m.uid} onClick={() => setSel(m.uid)} style={{ cursor: 'pointer' }} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(m.uid)}>
              <td><b>{m.id}</b>{m.converted && <span className="badge" title="회사 권한 부여됨"> 회사:{m.converted}</span>}</td><td>{m.levelLabel}</td>
              <td><span className={`badge ${m.state === 'suspended' ? 'red' : m.state === 'withdrawn' ? 'gray' : 'green'}`}>{STATE[m.state]}</span></td>
              <td className="nowrap">{fmt(m.createdAt)}</td><td className="nowrap">{fmt(m.lastLogin)}</td><td>{m.recovery ? '등록' : '없음'}</td><td>{m.aiUsed}</td>
              <td>{[m.aiRestricted && 'AI', m.downloadRestricted && '다운로드'].filter(Boolean).join('·') || '-'}</td><td>{m.downloads}</td></tr>)}</tbody></table></div>
        )}
        {s.data && s.data.total > (s.data.size || 1000) && <div className="row mt-8" style={{ gap: 8 }} data-testid="member-pager"><button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</button><span className="small">{page} / {Math.ceil(s.data.total / s.data.size)} 쪽 · 전체 {s.data.total}명</span><button className="btn sm" disabled={page >= Math.ceil(s.data.total / s.data.size)} onClick={() => setPage(page + 1)}>다음</button></div>}
      </>}
      {sel && <MemberDetail uid={sel} onClose={() => { setSel(null); s.reload(); }} toast={toast} />}
    </div>
  );
}
function MemberDetail({ uid, onClose, toast }) {
  const s = useLoad(() => api.get(`/api/admin/members/${uid}`), [uid]);
  const [busy, setBusy] = useState(false);
  const act = async (url, body, okMsg) => { setBusy(true); try { await api.post(url, body); toast?.(okMsg); s.reload(); } catch (e) { toast?.(e.message, 'error'); } finally { setBusy(false); } };
  const m = s.data?.member;
  return (
    <Modal title={`회원 상세 ${m ? `— ${m.id}` : ''}`} onClose={onClose} size="lg">
      {!m ? <Spinner /> : <>
        <div className="kv-grid mb-16">
          {[['등급', m.levelLabel], ['상태', STATE[m.state]], ['가입일', fmt(m.createdAt)], ['최근 로그인', fmt(m.lastLogin)], ['복구 수단', m.recovery ? '등록' : '없음'], ['AI 사용(누적·이번 달)', `${m.aiUsed} · ${m.aiMonth}`], ['다운로드', m.downloads], ['저장 자료(건수만)', `스크랩 ${s.data.counts.scrap} · 메모 ${s.data.counts.memo} · 일정 ${s.data.counts.event}`], ...(m.suspendReason ? [['정지 사유', m.suspendReason]] : [])].map(([k, v]) => <div key={k} className="kv"><span className="small muted">{k}</span><div>{v}</div></div>)}
        </div>
        {m.state !== 'withdrawn' && <div className="row mb-16" style={{ gap: 8, flexWrap: 'wrap' }}>
          {m.state === 'active' ? <button className="btn danger" disabled={busy} onClick={() => { const reason = window.prompt('이용정지 사유(회원 관리 기록에 남습니다)'); if (reason !== null) act(`/api/admin/members/${uid}/state`, { state: 'suspended', reason }, '이용정지했습니다. 해당 회원의 로그인이 즉시 차단됩니다.'); }}>이용정지</button>
            : <button className="btn" disabled={busy} onClick={() => act(`/api/admin/members/${uid}/state`, { state: 'active' }, '이용정지를 해제했습니다.')}>이용정지 해제</button>}
          <button className="btn" disabled={busy} onClick={() => act(`/api/admin/members/${uid}/level`, { level: m.level === 'plus' ? 'basic' : 'plus' }, '등급을 바꿨습니다.')}>{m.level === 'plus' ? '일반회원으로 변경' : '우대회원으로 변경'}</button>
          <button className="btn" disabled={busy} onClick={() => act(`/api/admin/members/${uid}/restrict`, { ai: !m.aiRestricted, download: m.downloadRestricted }, '변경했습니다.')}>{m.aiRestricted ? 'AI 제한 해제' : 'AI 사용 제한'}</button>
          <button className="btn" disabled={busy} onClick={() => act(`/api/admin/members/${uid}/restrict`, { ai: m.aiRestricted, download: !m.downloadRestricted }, '변경했습니다.')}>{m.downloadRestricted ? '다운로드 제한 해제' : '다운로드 제한'}</button>
          {!m.converted && m.state === 'active' && <select className="input" style={{ width: 'auto' }} aria-label="회사 권한 부여" defaultValue="" disabled={busy} onChange={(e) => { const role = e.target.value; e.target.value = ''; if (role && window.confirm(`이 회원에게 회사 권한(${role})을 부여할까요? 회사 내부 자료를 볼 수 있게 됩니다.`)) act(`/api/admin/members/${uid}/company-role`, { role }, '회사 권한을 부여했습니다. 사용자 관리에서 세부 권한을 조정하세요.'); }}>
            <option value="">회사 권한 부여…</option><option value="viewer">회사 열람자</option><option value="user">본사 업무담당자</option><option value="site">사업장 담당자(사업장 지정은 사용자 관리에서)</option></select>}
        </div>}
        <p className="small muted">회원 비밀번호는 관리자가 바꿀 수 없습니다. 회원이 복구코드로 직접 재설정합니다. 회원의 메모·일정·스크랩 내용은 표시하지 않습니다.</p>
        <h3 className="mt-16">관리자 조치 기록</h3>
        {s.data.log.length ? <ul className="small">{s.data.log.map((l, i) => <li key={i}>{fmt(l.at)} · {l.action}{l.detail ? ` · ${l.detail}` : ''} · {l.byName || '관리자'}</li>)}</ul> : <p className="small muted">기록 없음</p>}
      </>}
    </Modal>
  );
}
function MemberSettings({ data, reload, toast }) {
  const [v, setV] = useState(data?.settings);
  useEffect(() => { if (data?.settings) setV(data.settings); }, [data]);
  if (!v) return <Spinner />;
  const save = async () => { try { await api.put('/api/admin/member-settings', v); toast?.('저장했습니다.'); reload(); } catch (e) { toast?.(e.message, 'error'); } };
  const n = (k, label, help) => <div className="mb-12"><label className="label">{label}</label><input type="number" min="0" className="input" style={{ maxWidth: 160 }} value={v.ai[k]} onChange={(e) => setV({ ...v, ai: { ...v.ai, [k]: Number(e.target.value) } })} />{help && <div className="help">{help}</div>}</div>;
  return (
    <div className="card card-b" style={{ maxWidth: 720 }}>
      <label className="check mb-12"><input type="checkbox" checked={v.signupOpen} onChange={(e) => setV({ ...v, signupOpen: e.target.checked })} /> 신규 회원가입 허용</label>
      <label className="check mb-12"><input type="checkbox" checked={v.guestFeed} onChange={(e) => setV({ ...v, guestFeed: e.target.checked })} /> 비회원(로그인 없이) 공개 정보 보기 허용 — '비회원 공개'로 지정한 자료만</label>
      <label className="check mb-12"><input type="checkbox" checked={v.showAiSummary} onChange={(e) => setV({ ...v, showAiSummary: e.target.checked })} /> 회원 화면에 자동 분석 AI 요약 표시('AI 요약(검토 전 초안)'으로 구분, 관리자 확인 요약이 있으면 그것을 우선)</label>
      <div className="mb-12"><label className="label">회원 1인 하루 다운로드 한도</label><input type="number" min="0" className="input" style={{ maxWidth: 160 }} value={v.downloadsPerDay} onChange={(e) => setV({ ...v, downloadsPerDay: Number(e.target.value) })} /></div>
      <h3 className="mt-16">가입 남용 제한</h3>
      <div className="row mb-12" style={{ gap: 16, flexWrap: 'wrap' }}>
        <div><label className="label">하루 신규 가입 상한(0=제한 없음)</label><input type="number" min="0" className="input" style={{ maxWidth: 160 }} value={v.signupPerDay ?? 100} onChange={(e) => setV({ ...v, signupPerDay: Number(e.target.value) })} /></div>
        <div><label className="label">같은 접속지 시간당 가입 상한</label><input type="number" min="0" className="input" style={{ maxWidth: 160 }} value={v.signupPerIpHour ?? 10} onChange={(e) => setV({ ...v, signupPerIpHour: Number(e.target.value) })} /></div>
      </div>
      <p className="small muted">상한을 넘은 가입은 서버가 방금 만든 계정을 정리하고 안내 문구를 보여 줍니다. 기존 회원 로그인에는 영향이 없습니다. 접속지 기준 제한은 서버 인스턴스마다 따로 셉니다.</p>
      <h3 className="mt-16">일반회원 AI 생성</h3>
      <div className="notice warn small mb-12">회원 AI 답변은 Gemini 무료 사용량을 사내 기능과 함께 씁니다. 켜기 전 '비용·사용량' 화면에서 남은 사용량을 확인하세요. 한도를 넘으면 유료로 전환하지 않고 차단합니다. 검색·열람은 한도와 관계없이 계속 됩니다.</div>
      <label className="check mb-12"><input type="checkbox" checked={v.ai.enabled} onChange={(e) => setV({ ...v, ai: { ...v.ai, enabled: e.target.checked } })} /> 일반회원 AI 답변 사용</label>
      <label className="check mb-12"><input type="checkbox" checked={v.ai.plusOnly} onChange={(e) => setV({ ...v, ai: { ...v.ai, plusOnly: e.target.checked } })} /> 우대회원만 사용</label>
      {n('perDay', '회원 1인 하루 한도')}{n('perMonth', '회원 1인 월 한도')}{n('totalDay', '전체 회원 하루 합계 한도', '자동 수집 분석이 쓸 무료 사용량을 보호합니다. 사내 AI 한도 설정의 memberDaily(기본 20)도 함께 적용됩니다.')}{n('minIntervalSec', '연속 요청 최소 간격(초)')}
      <p className="small muted">예상: 하루 최대 {Math.min(v.ai.totalDay, 9999)}회 × 1회당 입력 약 2천 자 수준(공개 자료 제목·요약만 전송).</p>
      <button className="btn primary" onClick={save}>저장</button>
    </div>
  );
}
// 4.5-L 약관·개인정보 처리방침 버전 관리. 법률 검토 완료를 표시해야 확정되고, 확정본은 고칠 수 없다(새 버전 작성).
function Policies({ toast }) {
  const s = useLoad(() => api.get('/api/admin/policies'), []);
  const [kind, setKind] = useState('terms');
  const [f, setF] = useState({ ver: '', text: '', effectiveAt: '' });
  const [rev, setRev] = useState({ ver: '', note: '', ok: false });
  if (s.error) return <div className="notice danger">{s.error}</div>;
  if (!s.data) return <Spinner />;
  const d = s.data.policies[kind];
  const add = async () => { try { await api.post(`/api/admin/policies/${kind}`, f); toast?.('초안을 저장했습니다.'); setF({ ver: '', text: '', effectiveAt: '' }); s.reload(); } catch (e) { toast?.(e.message, 'error'); } };
  const confirm = async () => { try { await api.post(`/api/admin/policies/${kind}/${encodeURIComponent(rev.ver)}/confirm`, { legalReviewed: rev.ok, reviewNote: rev.note }); toast?.('확정했습니다.'); setRev({ ver: '', note: '', ok: false }); s.reload(); } catch (e) { toast?.(e.message, 'error'); } };
  return (
    <div className="card card-b" style={{ maxWidth: 900 }}>
      <div className="notice warn small mb-12">법률 검토 전 문안은 가입 화면에 '초안(법률 검토 전)'으로 표시됩니다. 이 화면은 법률 검토를 대신하지 않습니다.</div>
      <div className="tabs mb-12">{Object.entries(s.data.policies).map(([k, x]) => <button key={k} className={`tab ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{x.label}</button>)}</div>
      <div className="table-wrap"><table className="tbl"><thead><tr><th>버전</th><th>상태</th><th>시행일</th><th>작성</th><th>확정·검토 기록</th><th>게시</th></tr></thead>
        <tbody>{[...d.versions].reverse().map((v) => <tr key={v.ver}><td>{v.ver}{v.builtIn && <span className="small muted"> (기본 요약)</span>}</td><td><span className={`badge ${v.status === '확정' ? 'ok' : 'warn'}`}>{v.status}</span></td><td>{v.effectiveAt || '-'}</td><td className="nowrap">{(v.createdAt || '').slice(0, 10) || '-'}</td><td>{v.confirmedAt ? `${v.confirmedAt.slice(0, 10)} · ${v.reviewNote}` : '-'}</td><td>{d.shown === v.ver ? '게시 중' : ''}</td></tr>)}</tbody></table></div>
      <h3 className="mt-16">새 초안</h3>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}><input className="input" style={{ maxWidth: 180 }} placeholder="버전(예: 2027-01)" value={f.ver} onChange={(e) => setF({ ...f, ver: e.target.value })} /><label className="small">시행일 <input type="date" className="input" value={f.effectiveAt} onChange={(e) => setF({ ...f, effectiveAt: e.target.value })} /></label></div>
      <textarea className="input mt-8" rows={8} placeholder="문안 본문" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
      <button className="btn mt-8" onClick={add} disabled={!f.ver || f.text.trim().length < 20}>초안 저장</button>
      <h3 className="mt-16">확정(법률 검토 완료 후)</h3>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <select className="input" style={{ maxWidth: 180 }} value={rev.ver} onChange={(e) => setRev({ ...rev, ver: e.target.value })}><option value="">초안 선택</option>{d.versions.filter((v) => v.status !== '확정' && !v.builtIn).map((v) => <option key={v.ver}>{v.ver}</option>)}</select>
        <input className="input" style={{ maxWidth: 360 }} placeholder="검토 기록(검토 일자·검토 기관 구분 등, 개인정보 제외)" value={rev.note} onChange={(e) => setRev({ ...rev, note: e.target.value })} />
      </div>
      <label className="check mt-8"><input type="checkbox" checked={rev.ok} onChange={(e) => setRev({ ...rev, ok: e.target.checked })} /> 이 문안의 법률 검토가 완료되었음을 확인합니다.</label>
      <button className="btn primary mt-8" onClick={confirm} disabled={!rev.ver || !rev.ok || rev.note.trim().length < 4}>확정</button>
      <h3 className="mt-16">회원 동의 버전 현황</h3>
      <ul className="small">{Object.entries(s.data.agreed).map(([k, n]) => <li key={k}>{k}: {n}명</li>)}{!Object.keys(s.data.agreed).length && <li className="muted">회원이 없습니다.</li>}</ul>
    </div>
  );
}

function AdminLog() {
  const s = useLoad(() => api.get('/api/admin/members-log'), []);
  if (s.loading) return <Spinner />;
  return s.data?.log.length ? <div className="table-wrap"><table className="tbl"><thead><tr><th>일시</th><th>회원</th><th>조치</th><th>내용</th><th>처리자</th></tr></thead><tbody>{s.data.log.map((l, i) => <tr key={i}><td className="nowrap">{fmt(l.at)}</td><td>{l.memberId || '(탈퇴)'}</td><td>{l.action}</td><td>{l.detail}</td><td>{l.byName || '관리자'}</td></tr>)}</tbody></table></div> : <Empty>관리자 조치 기록이 없습니다.</Empty>;
}

// ───────── 공개자료 관리(교육자료·서식·공지 + 수집 자료 공개범위) ─────────
export function PubAdminPage() {
  const store = useStore();
  const [tab, setTab] = useState('items');
  return (
    <div>
      <PageHead title="공개자료 관리" desc="일반회원·비회원에게 공개하는 자료를 관리합니다. 회사 내부 자료는 자동으로 공개되지 않으며, 최고관리자가 확인 항목을 모두 점검해야 게시됩니다." />
      <div className="tabs mb-16">{[['items', '교육자료·서식·공지'], ['articles', '수집 자료 공개범위']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'items' ? <PubItems isAdmin={store.isAdmin} toast={store.toast} /> : store.isAdmin ? <PubArticles toast={store.toast} /> : <div className="notice">수집 자료 공개범위는 최고관리자만 바꿀 수 있습니다.</div>}
    </div>
  );
}
const KIND = { edu: '교육자료', form: '안전보건 서식', post: '공지·안내' };
function PubItems({ isAdmin, toast }) {
  const s = useLoad(() => api.get('/api/pubadmin/items'), []);
  const [ed, setEd] = useState(null);
  const [kind, setKind] = useState('');
  const items = (s.data?.items || []).filter((x) => !kind || x.kind === kind);
  return (<>
    <div className="toolbar mb-12" style={{ gap: 8 }}>
      <select className="input" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="종류"><option value="">전체 종류</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <button className="btn primary" onClick={() => setEd({ kind: 'edu' })}>+ 새 공개자료</button>
    </div>
    {s.loading ? <Spinner /> : !items.length ? <Empty>등록된 공개자료가 없습니다. 실제 기관 자료 또는 자체 제작 자료만 등록하세요(가상 자료 등록 금지).</Empty> : (
      <div className="table-wrap"><table className="tbl"><thead><tr><th>번호</th><th>종류</th><th>자료명</th><th>카테고리</th><th>상태</th><th>대상</th><th>버전</th><th>게시일</th><th>조회·다운로드</th></tr></thead>
        <tbody>{items.map((x) => <tr key={x.id} onClick={() => setEd({ id: x.id })} style={{ cursor: 'pointer' }} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEd({ id: x.id })}><td className="mono">{x.code}</td><td>{KIND[x.kind]}</td><td>{x.title}</td><td>{x.category}</td><td><span className={`badge ${x.state === 'published' ? 'green' : x.state === 'suspended' ? 'red' : ''}`}>{x.stateLabel}</span></td><td>{x.audience === 'public' ? '비회원 공개' : '회원 공개'}</td><td>{x.version}</td><td className="nowrap">{fmt(x.publishedAt)}</td><td>{x.views} · {x.downloads}</td></tr>)}</tbody></table></div>
    )}
    {ed && <PubEditor id={ed.id} kind={ed.kind} meta={s.data} isAdmin={isAdmin} toast={toast} onClose={() => { setEd(null); s.reload(); }} />}
  </>);
}
function PubEditor({ id, kind, meta, isAdmin, toast, onClose }) {
  const [rec, setRec] = useState(null);
  const [d, setD] = useState({ kind, title: '', description: '', category: '', audience: 'members', industries: [], tags: [], formKind: '참고용 자체 제작서식' });
  const [checks, setChecks] = useState({});
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState('');
  const load = useCallback(() => { if (id) api.get(`/api/pubadmin/items/${id}`).then((r) => { setRec(r); setD(r.record.data); setChecks(r.record.data.checklist || {}); }); }, [id]);
  useEffect(load, [load]);
  const live = rec?.live; const state = d.state || 'draft';
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    try {
      if (!id) { const r = await api.post('/api/pubadmin/items', d); toast?.('임시저장했습니다.'); onClose(); return r; }
      const body = { ...d };
      if (live || state === 'suspended') { const note = window.prompt('게시했던 자료입니다. 개정 사유를 입력하세요(버전이 올라가고 다시 검토·승인이 필요합니다).'); if (!note) return null; body.revisionNote = note; body.correction = window.confirm('잘못된 정보를 바로잡는 정정입니까? (정정 이력에 남습니다)'); }
      await api.put(`/api/pubadmin/items/${id}`, body); toast?.('저장했습니다.'); load();
    } catch (e) { toast?.(e.message, 'error'); } finally { setBusy(false); }
    return null;
  };
  const action = async (a, extra = {}) => { setBusy(true); try { await api.post(`/api/pubadmin/items/${id}/state`, { action: a, checklist: checks, ...extra }); toast?.('처리했습니다.'); load(); } catch (e) { toast?.(e.message, 'error'); } finally { setBusy(false); } };
  const upload = async (files) => {
    if (!files.length) return;
    try {
      setUp('준비 중…');
      const prep = await api.post('/api/files/prepare', { recordId: id, files: [...files].map((f) => ({ name: f.name, size: f.size, mime: f.type })) });
      const sent = [];
      for (const [i, p] of prep.files.entries()) { if (p.rejected) continue; setUp(`${files[i].name} 올리는 중…`); await uploadTo(p.path, files[i]); sent.push({ id: p.id, path: p.path, name: files[i].name }); }
      const c = await api.post('/api/files/commit', { recordId: id, files: sent });
      const ids = [...new Set([...(d.fileIds || []), ...c.ids])];
      await api.put(`/api/pubadmin/items/${id}`, { fileIds: ids, ...(live ? { revisionNote: '첨부파일 추가' } : {}) });
      setUp(c.rejected?.length ? `거부된 파일: ${c.rejected.map((x) => `${x.name}(${x.reason})`).join(', ')}` : ''); load();
    } catch (e) { setUp(e.message); }
  };
  const cats = d.kind === 'form' ? meta?.formCategories : d.kind === 'edu' ? meta?.eduCategories : [];
  const t = (k, l, rows) => <div className="mb-12 span2"><label className="label">{l}</label>{rows ? <textarea className="input" rows={rows} value={d[k] || ''} onChange={set(k)} /> : <input className="input" value={d[k] || ''} onChange={set(k)} />}</div>;
  return (
    <Modal title={id ? `공개자료 편집 ${rec?.record.code || ''}` : '새 공개자료'} onClose={onClose} size="lg"
      footer={<div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={busy} onClick={save}>{id ? '저장' : '임시저장'}</button>
        {id && ['draft'].includes(state) && <button className="btn" disabled={busy} onClick={() => action('request')}>검토 요청</button>}
        {id && isAdmin && !live && state !== 'archived' && <button className="btn primary" disabled={busy} onClick={() => action('publish')}>공개 승인·게시</button>}
        {id && isAdmin && !live && state !== 'archived' && <button className="btn" disabled={busy} onClick={() => { const at = window.prompt('예약 게시 시각(예: 2027-01-05T09:00)'); if (at) action('schedule', { publishAt: new Date(at).toISOString() }); }}>예약 게시</button>}
        {id && isAdmin && (live || state === 'scheduled') && <button className="btn danger" disabled={busy} onClick={() => { const note = window.prompt('공개 중지 사유'); if (note !== null) action('suspend', { note }); }}>공개 중지</button>}
        {id && isAdmin && state !== 'archived' && <button className="btn" disabled={busy} onClick={() => window.confirm('폐기(보관) 처리할까요? 회원에게 표시되지 않습니다.') && action('archive')}>폐기·보관</button>}
      </div>}>
      {rec && <p className="small mb-12">상태: <b>{live ? '게시 중' : meta?.states?.[state] || state}</b> · 버전 {d.version || 'v1'}{d.approvedAt ? ` · 승인 ${fmt(d.approvedAt)}` : ''}{d.suspendNote ? ` · 중지 사유: ${d.suspendNote}` : ''}</p>}
      <div className="form-grid">
        <div className="mb-12"><label className="label">종류</label><select className="input" value={d.kind} disabled={!!id} onChange={set('kind')}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="mb-12"><label className="label">공개 대상</label><select className="input" value={d.audience} onChange={set('audience')}><option value="members">일반회원 공개(로그인 필요)</option><option value="public">비회원 공개</option></select></div>
        {t('title', '자료명 *')}
        {cats?.length > 0 && <div className="mb-12"><label className="label">카테고리</label><select className="input" value={d.category || ''} onChange={set('category')}><option value="">선택</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></div>}
        {d.kind === 'form' && <div className="mb-12"><label className="label">서식 구분</label><select className="input" value={d.formKind} onChange={set('formKind')}>{(meta?.formKinds || []).map((c) => <option key={c}>{c}</option>)}</select></div>}
        {d.kind === 'edu' && <>{t('targets', '교육 대상')}{t('duration', '교육 시간')}</>}
        {t('source', '출처(기관·작성자)')}{t('license', '이용 조건·재배포 권한')}{t('url', '원문 링크(https)')}{t('editable', '편집 가능 여부·형식')}
        {t('description', '자료 설명', 2)}{t('purpose', '작성 목적', 2)}{t('howto', '작성 방법', 3)}{t('example', '작성 예시', 2)}{t('laws', '관련 법령(확인된 조문만)', 2)}{t('cautions', '주의사항', 2)}{t('contents', '주요 내용', 3)}{t('body', '본문(공지)', 4)}
      </div>
      {id ? <div className="mb-16"><label className="label">첨부 파일</label>
        <ul className="small">{(rec?.preview.files || []).map((f) => <li key={f.id}>{f.name} ({Math.ceil(f.size / 1024)}KB)</li>)}</ul>
        <input type="file" multiple onChange={(e) => upload(e.target.files)} aria-label="첨부 파일 추가" />{up && <div className="help">{up}</div>}
        <div className="help">PPT·문서의 발표자 노트, 숨김 슬라이드, 문서 속성(작성자·회사명), 메모가 남아 있지 않은지 올리기 전에 확인하세요.</div></div>
        : <p className="small muted">파일은 임시저장 후 첨부할 수 있습니다.</p>}
      {id && <div className="card card-b"><b>공개 전 확인 항목(최고관리자)</b>
        {Object.entries(meta?.checks || {}).map(([k, l]) => <label key={k} className="check mt-4"><input type="checkbox" checked={!!checks[k]} disabled={!isAdmin} onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })} /> {l}</label>)}
        <p className="small muted mt-8">모든 항목을 확인해야 게시할 수 있습니다. 확인 기록은 승인자와 함께 남습니다.</p></div>}
      {rec && (d.versions || []).length > 0 && <><h4 className="mt-16">버전 이력</h4><ul className="small">{d.versions.map((v, i) => <li key={i}>{v.version} · {fmt(v.at)} · {v.note}</li>)}</ul></>}
      {rec && (d.corrections || []).length > 0 && <><h4>정정 이력</h4><ul className="small">{d.corrections.map((v, i) => <li key={i}>{fmt(v.at)} · {v.note}</li>)}</ul></>}
    </Modal>
  );
}
function PubArticles({ toast }) {
  const [q, setQ] = useState(''); const [applied, setApplied] = useState('');
  useEffect(() => { const t = setTimeout(() => setApplied(q), 400); return () => clearTimeout(t); }, [q]);
  const s = useLoad(() => api.get(`/api/pubadmin/articles?q=${encodeURIComponent(applied)}`), [applied]);
  const [ed, setEd] = useState(null);
  const save = async (x, body) => { try { await api.post(`/api/pubadmin/articles/${x.id}`, body); toast?.('변경했습니다.'); s.reload(); } catch (e) { toast?.(e.message, 'error'); } };
  return (<>
    <p className="small muted">공공기관 원문 주소(https)로 자동 수집된 자료는 기본적으로 <b>일반회원 공개</b>입니다(제목·기관·날짜·원문 링크만). 비회원 공개·공개 중지와 회원에게 보일 확인 요약을 정할 수 있습니다. 사내 메모·분석 결과·첨부는 공개되지 않습니다.</p>
    <input className="input mb-12" style={{ maxWidth: 320 }} placeholder="제목 검색" aria-label="제목 검색" value={q} onChange={(e) => setQ(e.target.value)} />
    {s.loading ? <Spinner /> : !s.data?.items.length ? <Empty>수집 자료가 없습니다.</Empty> : (
      <div className="table-wrap"><table className="tbl"><thead><tr><th>번호</th><th>제목</th><th>수집일</th><th>공개 가능</th><th>공개범위</th><th>확인 요약</th></tr></thead>
        <tbody>{s.data.items.map((x) => <tr key={x.id}><td className="mono">{x.code}</td><td><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></td><td className="nowrap">{x.collectedAt}</td><td>{x.eligible ? '가능' : <span className="muted" title="공공기관 https 원문이 아니거나 제외된 자료">불가</span>}</td>
          <td><select className="input" style={{ width: 'auto' }} disabled={!x.eligible} value={x.visibility || 'members'} onChange={(e) => save(x, { visibility: e.target.value })} aria-label="공개범위"><option value="members">일반회원 공개</option><option value="public">비회원 공개</option><option value="suspended">공개 중지</option></select></td>
          <td>{x.summary ? <span className="small">{x.summary.slice(0, 40)}…</span> : <span className="small muted">없음</span>} <button className="btn" disabled={!x.eligible} onClick={() => setEd(x)}>편집</button></td></tr>)}</tbody></table></div>
    )}
    {ed && <Modal title="회원용 확인 요약" onClose={() => setEd(null)} footer={<button className="btn primary" onClick={async () => { await save(ed, { summary: ed.summary }); setEd(null); }}>저장</button>}>
      <p className="small muted">담당자가 원문을 확인하고 작성한 요약만 '관리자 확인 요약'으로 표시됩니다. 제3자 저작물 전문을 옮기지 마세요.</p>
      {ed.aiSummary && <div className="notice small mb-12"><b>참고: AI 분석 요약(검토 전 초안)</b><br />{ed.aiSummary}<br /><button className="btn mt-8" onClick={() => setEd({ ...ed, summary: ed.aiSummary })}>초안으로 가져와 고치기</button></div>}
      <textarea className="input" rows={6} value={ed.summary} onChange={(e) => setEd({ ...ed, summary: e.target.value })} aria-label="확인 요약" />
    </Modal>}
  </>);
}

// ───────── 회원 화면 미리보기(관리자, 회원으로 로그인하지 않음) ─────────
export function MemberPreviewPage() {
  const store = useStore();
  if (!store.isAdmin) return <div className="notice">관리자만 사용할 수 있습니다.</div>;
  return <div className="m-preview-wrap"><MemberPage member={{ id: '(미리보기)' }} preview /></div>;
}
