import React, { useState } from 'react';
import { api } from '../api.js';
import { memberEmail } from '@shared/member.js';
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
  const [f, setF] = useState({ username: '', name: '', password: '', confirm: '', withDemo: true });
  const [joining, setJoining] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr('');
    if (needsSetup && f.password !== f.confirm) return setErr('비밀번호 확인이 일치하지 않습니다.');
    setBusy(true);
    try {
      const name = f.username.trim();
      if (joining) {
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
                onClick={() => { if (joining !== !!i) { setJoining(!!i); setErr(''); setF({...f, password:''}); } }}>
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
          {joining && <div className="help">영문·숫자로 시작하는 3~30자입니다. _ 와 - 도 사용 가능하며 대소문자를 구분하지 않습니다.</div>}
        </div>
        {needsSetup && <div className="mb-16"><label className="label">이름</label><input className="input" value={f.name} onChange={set('name')} autoComplete="name" /></div>}
        <div className="mb-16"><label className="label" htmlFor="account-password">비밀번호{(needsSetup || joining) && ' (영문+숫자 8자 이상)'}</label><input id="account-password" type="password" className="input" value={f.password} onChange={set('password')} autoComplete={needsSetup || joining ? 'new-password' : 'current-password'} required /></div>
        {needsSetup && <>
          <div className="mb-16"><label className="label">비밀번호 확인</label><input type="password" className="input" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required /></div>
          <label className="check mb-16"><input type="checkbox" checked={f.withDemo} onChange={set('withDemo')} /> 사용법 확인용 예시(DEMO) 데이터 함께 만들기</label>
          <div className="help mb-16">예시 데이터는 모두 [DEMO]로 표시되는 가상 자료이며 실제 법령·재해사례가 아닙니다. 환경설정에서 한 번에 삭제할 수 있습니다.</div>
        </>}
        {signInError && <div className="notice warn mb-16" role="status">Firebase 로그인 설정 확인 필요: {signInError} — Firebase 콘솔 → Authentication → 로그인 방법에서 '이메일/비밀번호'를 사용 설정하세요.</div>}
        {!joining && blocked && !err && <div className="notice danger mb-16" role="alert">{blocked}</div>}
        {err && <div className="notice danger mb-16" role="alert">{err}</div>}
        <button className="btn primary" style={{ width: '100%', height: 42 }} disabled={busy}>{busy ? '처리 중…' : needsSetup ? '관리자 계정 만들고 시작하기' : joining ? '가입하고 바로 시작하기' : '로그인'}</button>
        {!needsSetup && !joining && googleSignIn && <>
          <div className="auth-or"><span>또는</span></div>
          <button type="button" className="btn google-btn" style={{ width: '100%', height: 42 }} disabled={busy} onClick={google}>
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Google 계정으로 로그인
          </button>
          <div className="help mt-8">처음 Google로 로그인하면 관리자 승인 후 사용할 수 있습니다.</div>
        </>}
        <div className="mt-16"><InstallButton variant="full" /></div>
      </form>
    </div>
  );
}
