import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { memberEmail, idProblem, passwordProblem } from '@shared/member.js';
import { login, signup, loginWithGoogle } from '../firebase.js';
import { InstallButton } from '../components/InstallApp.jsx';

function Logo() {
  return (
    <div className="row" style={{ gap: 10, marginBottom: 18 }}>
      <svg width="38" height="38" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#12284a" /><path d="M16 6l8 3v6c0 5-3.4 9.2-8 11-4.6-1.8-8-6-8-11V9z" fill="#2f7be6" /><path d="M12 16l3 3 5-6" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <div><div style={{ fontWeight: 800, fontSize: 18 }}>Safety Intelligence</div><div className="small muted">산업안전보건 정보·분석 통합관리 시스템</div></div>
    </div>
  );
}

export default function AuthPage({ needsSetup, onDone, blocked, signInError, googleSignIn }) {
  const [f, setF] = useState({ username: '', name: '', password: '', confirm: '', withDemo: true, agree: false });
  const [joining, setJoining] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [idState, setIdState] = useState({ checked: '', available: null, reason: '' });
  const [meta, setMeta] = useState(null);
  const [mode, setMode] = useState(''); // '' | 'recover' | 'guest'
  useEffect(() => { if (!needsSetup) api.get('/api/pub/meta').then(setMeta).catch(() => {}); }, [needsSetup]);
  // 아이디 중복 확인(입력 멈춘 뒤 0.5초)
  useEffect(() => {
    if (!joining) return undefined;
    const id = f.username.trim().toLowerCase();
    if (!id || idProblem(id)) { setIdState({ checked: '', available: null, reason: '' }); return undefined; }
    const t = setTimeout(() => api.get(`/api/auth/id-check?id=${encodeURIComponent(id)}`).then((r) => setIdState({ checked: id, ...r })).catch(() => {}), 500);
    return () => clearTimeout(t);
  }, [f.username, joining]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr('');
    if (needsSetup && f.password !== f.confirm) return setErr('비밀번호 확인이 일치하지 않습니다.');
    setBusy(true);
    try {
      const name = f.username.trim();
      if (joining) {
        const ip = idProblem(name.toLowerCase()); if (ip) throw new Error(ip);
        const pp = passwordProblem(f.password, name.toLowerCase()); if (pp) throw new Error(pp);
        if (f.password !== f.confirm) throw new Error('비밀번호 확인이 일치하지 않습니다.');
        if (!f.agree) throw new Error('이용 안내와 개인정보 처리 안내를 확인해 주세요.');
        if (idState.checked === name.toLowerCase() && idState.available === false) throw new Error(idState.reason || '사용할 수 없는 아이디입니다.');
        await signup(memberEmail(name), f.password);
        return; // Firebase가 자동 로그인하고 App의 onAuth에서 화면을 전환한다.
      }
      const email = needsSetup || name.includes('@') ? name : memberEmail(name);
      if (needsSetup) await api.post('/api/auth/setup', { email, name: f.name.trim(), password: f.password, withDemo: f.withDemo });
      await login(email, f.password);
      onDone();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  async function google() {
    setErr(''); setBusy(true);
    try { await loginWithGoogle(); onDone(); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <Logo />
        {needsSetup ? (
          <>
            <h2 style={{ fontSize: 16, marginBottom: 4 }}>최초 설정 — 관리자 계정 만들기</h2>
            <p className="small muted" style={{ marginTop: 0 }}>처음 실행되었습니다. 관리자 계정을 만들면 기본 정보 수집처·법령 목록·체크리스트 템플릿이 준비됩니다.</p>
          </>
        ) : (
          <div className="row mb-16" aria-label="계정 메뉴">
            {['로그인', '회원가입'].map((label, i) => (
              <button key={label} type="button" disabled={busy} style={{flex:1, height:42}}
                aria-pressed={joining === !!i} className={joining === !!i ? 'btn primary' : 'btn'}
                onClick={() => { if (joining !== !!i) { setJoining(!!i); setErr(''); setF({...f, password:'', confirm:''}); } }}>
                {label}
              </button>
            ))}
          </div>
        )}
        {joining && <p className="small muted mb-16">가입 즉시 공개 안전보건 정보를 검색하고 원문을 볼 수 있습니다.</p>}
        <div className="mb-16">
          <label className="label" htmlFor="account-id">{needsSetup ? '이메일' : joining ? '아이디' : '아이디 또는 이메일'}</label>
          <input id="account-id" type={needsSetup ? 'email' : 'text'} className="input" value={f.username}
            autoCapitalize="none" spellCheck={false} onChange={set('username')} autoComplete="username" autoFocus required />
          {joining && <div className="help" aria-live="polite">{f.username && idProblem(f.username.trim().toLowerCase()) ? <span style={{ color: 'var(--red)' }}>{idProblem(f.username.trim().toLowerCase())}</span>
            : idState.checked && idState.checked === f.username.trim().toLowerCase() ? (idState.available ? <span style={{ color: 'var(--green)' }}>사용할 수 있는 아이디입니다.</span> : <span style={{ color: 'var(--red)' }}>{idState.reason}</span>)
            : '영문·숫자로 시작하는 3~30자입니다. _ 와 - 도 사용 가능하며 대소문자를 구분하지 않습니다.'}</div>}
        </div>
        {needsSetup && <div className="mb-16"><label className="label">이름</label><input className="input" value={f.name} onChange={set('name')} autoComplete="name" /></div>}
        <div className="mb-16"><label className="label" htmlFor="account-password">비밀번호{(needsSetup || joining) && ' (영문+숫자 8자 이상)'}</label><input id="account-password" type={showPw ? 'text' : 'password'} className="input" value={f.password} onChange={set('password')} autoComplete={needsSetup || joining ? 'new-password' : 'current-password'} required />
          {joining && f.password && <div className="help" aria-live="polite">{passwordProblem(f.password, f.username.trim().toLowerCase()) ? <span style={{ color: 'var(--red)' }}>{passwordProblem(f.password, f.username.trim().toLowerCase())}</span> : <span style={{ color: 'var(--green)' }}>사용할 수 있는 비밀번호입니다.</span>}</div>}
          {!needsSetup && <label className="check mt-8"><input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> 비밀번호 보기</label>}</div>
        {joining && <>
          <div className="mb-16"><label className="label" htmlFor="account-confirm">비밀번호 확인</label><input id="account-confirm" type={showPw ? 'text' : 'password'} className="input" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required />{f.confirm && f.confirm !== f.password && <div className="help" style={{ color: 'var(--red)' }}>비밀번호가 일치하지 않습니다.</div>}</div>
          <div className="notice mb-16 small" style={{ maxHeight: 150, overflow: 'auto' }}>
            {meta?.policies ? Object.entries(meta.policies).map(([k, p]) => <div key={k} className="mb-8"><b>{p.label}</b> <span className="small muted">({p.ver}{p.draft ? ' · 초안(법률 검토 전)' : ' · 확정'}{p.effectiveAt ? ` · 시행 ${p.effectiveAt}` : ''})</span><div style={{ whiteSpace: 'pre-wrap' }}>{p.text}</div></div>)
              : <><b>이용 안내(요약)</b> 공공기관 공개 안전보건 정보 검색과 개인 자료(스크랩·메모·일정) 저장 기능을 제공합니다. 회사 내부 업무자료는 제공하지 않습니다. 정보는 참고용이며 법적 판단은 원문과 전문가 확인이 필요합니다.<br />
            <b>개인정보 처리 안내(요약)</b> 수집 항목: 아이디, 비밀번호(암호화되어 저장), 가입·접속 일시, 본인이 저장한 관심사·스크랩·메모·일정. 이용 목적: 로그인과 개인 기능 제공. 보관: 탈퇴 시 즉시 삭제(통계용 가입·탈퇴 일자만 남고 아이디는 보관하지 않음). 이메일·전화번호는 받지 않습니다.<br />
            <span className="muted">정식 이용약관·개인정보처리방침 문안은 운영자가 확정한 뒤 게시됩니다.</span></>}
          </div>
          <label className="check mb-16"><input type="checkbox" checked={!!f.agree} onChange={set('agree')} /> 위 이용 안내와 개인정보 처리 안내를 확인했습니다.</label>
          {meta && !meta.signupOpen && <div className="notice warn mb-16">현재 신규 회원가입이 중단되어 있습니다.</div>}
        </>}
        {needsSetup && <>
          <div className="mb-16"><label className="label">비밀번호 확인</label><input type="password" className="input" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required /></div>
          <label className="check mb-16"><input type="checkbox" checked={f.withDemo} onChange={set('withDemo')} /> 사용법 확인용 예시(DEMO) 데이터 함께 만들기</label>
          <div className="help mb-16">예시 데이터는 모두 [DEMO]로 표시되는 가상 자료이며 실제 법령·재해사례가 아닙니다. 환경설정에서 한 번에 삭제할 수 있습니다.</div>
        </>}
        {signInError && <div className="notice warn mb-16" role="status">Firebase 로그인 설정 확인 필요: {signInError} — Firebase 콘솔 → Authentication → 로그인 방법에서 '이메일/비밀번호'를 사용 설정하세요.</div>}
        {!joining && blocked && !err && <div className="notice danger mb-16" role="alert">{blocked}</div>}
        {err && <div className="notice danger mb-16" role="alert">{err}</div>}
        <button className="btn primary" style={{ width: '100%', height: 42 }} disabled={busy || (joining && meta && !meta.signupOpen)}>{busy ? '처리 중…' : needsSetup ? '관리자 계정 만들고 시작하기' : joining ? '가입하고 바로 시작하기' : '로그인'}</button>
        {!needsSetup && !joining && googleSignIn && <>
          <div className="auth-or"><span>또는</span></div>
          <button type="button" className="btn google-btn" style={{ width: '100%', height: 42 }} disabled={busy} onClick={google}>
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Google 계정으로 로그인
          </button>
          <div className="help mt-8">처음 Google로 로그인하면 관리자 승인 후 사용할 수 있습니다.</div>
        </>}
        {!needsSetup && <div className="row mt-16" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          {!joining && <button type="button" className="btn" onClick={() => setMode('recover')}>비밀번호를 잊으셨나요?</button>}
          {meta?.guestFeed && <button type="button" className="btn" onClick={() => setMode('guest')}>로그인 없이 공개 정보 보기</button>}
        </div>}
        <div className="mt-16"><InstallButton variant="full" /></div>
      </form>
      {mode === 'recover' && <RecoverDialog onClose={() => setMode('')} />}
      {mode === 'guest' && <GuestFeed onClose={() => setMode('')} />}
    </div>
  );
}

// 복구코드로 비밀번호 재설정(일반회원 아이디 계정). 아이디만으로는 바꿀 수 없다.
function RecoverDialog({ onClose }) {
  const [f, setF] = useState({ id: '', code: '', password: '' }); const [msg, setMsg] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setMsg(''); setBusy(true);
    try { const r = await api.post('/api/auth/recover', f); setDone(true); setMsg(r.message); } catch (x) { setMsg(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="rc-h"><form className="modal" onSubmit={submit} style={{ maxWidth: 440 }}>
      <div className="modal-h"><b id="rc-h">비밀번호 재설정</b><button type="button" className="btn" onClick={onClose} aria-label="닫기">✕</button></div>
      <div className="modal-b">
        {done ? <p className="notice" role="status">{msg}</p> : <>
          <p className="small">가입할 때 발급해 보관한 <b>복구코드</b>와 아이디로 새 비밀번호를 정합니다. 복구코드는 한 번만 쓸 수 있습니다.</p>
          <label className="label" htmlFor="rc-id">아이디</label><input id="rc-id" className="input" autoCapitalize="none" value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} required />
          <label className="label mt-8" htmlFor="rc-code">복구코드</label><input id="rc-code" className="input mono" placeholder="XXXXX-XXXXX" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required />
          <label className="label mt-8" htmlFor="rc-pw">새 비밀번호</label><input id="rc-pw" type="password" className="input" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
          {f.password && <div className="help">{passwordProblem(f.password, f.id.trim().toLowerCase()) || '사용할 수 있는 비밀번호입니다.'}</div>}
          {msg && <p className="notice danger small mt-8" role="alert">{msg}</p>}
          <p className="small muted mt-8">복구코드가 없으면 계정을 되찾을 수 없습니다(이메일 재설정은 관리자 설정 전). 회사 계정은 관리자에게 재설정을 요청하세요.</p>
        </>}
      </div>
      <div className="modal-f">{done ? <button type="button" className="btn primary" onClick={onClose}>로그인하기</button> : <button className="btn primary" disabled={busy}>{busy ? '처리 중…' : '비밀번호 재설정'}</button>}</div>
    </form></div>
  );
}
// 비회원: 관리자가 '비회원 공개'로 지정한 자료만 표시
function GuestFeed({ onClose }) {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.get('/api/pub/feed?size=50').then(setD).catch((e) => setErr(e.message)); }, []);
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="gf-h"><div className="modal" style={{ maxWidth: 720 }}>
      <div className="modal-h"><b id="gf-h">공개 안전보건 정보(비회원)</b><button className="btn" onClick={onClose} aria-label="닫기">✕</button></div>
      <div className="modal-b">
        <p className="small muted">관리자가 비회원 공개로 지정한 자료만 표시합니다. 가입하면 더 많은 공개 자료와 스크랩·메모·맞춤 추천을 사용할 수 있습니다.</p>
        {err && <p className="notice danger">{err}</p>}
        {d && !d.items.length && <p className="small muted">{d.note || '아직 비회원에게 공개된 자료가 없습니다.'}</p>}
        {d?.items.map((a) => <a key={a.pid} href={a.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block', borderTop: '1px solid var(--border)', padding: '12px 0', overflowWrap: 'anywhere' }}><div className="small muted">{a.agency} · {a.date}</div><strong>{a.title} ↗</strong>{a.summary && <div className="small">{a.summary}</div>}</a>)}
      </div>
    </div></div>
  );
}
