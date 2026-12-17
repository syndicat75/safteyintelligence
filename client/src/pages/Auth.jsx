import React, { useState } from 'react';
import { api } from '../api.js';
import { login } from '../firebase.js';

function Logo() {
  return (
    <div className="row" style={{ gap: 10, marginBottom: 18 }}>
      <svg width="38" height="38" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#12284a" /><path d="M16 6l8 3v6c0 5-3.4 9.2-8 11-4.6-1.8-8-6-8-11V9z" fill="#2f7be6" /><path d="M12 16l3 3 5-6" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <div><div style={{ fontWeight: 800, fontSize: 18 }}>Safety Intelligence</div><div className="small muted">산업안전보건 정보·분석 통합관리 시스템</div></div>
    </div>
  );
}

export default function AuthPage({ needsSetup, onDone, blocked, signInError }) {
  const [f, setF] = useState({ username: '', name: '', password: '', confirm: '', withDemo: true });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr('');
    if (needsSetup && f.password !== f.confirm) return setErr('비밀번호 확인이 일치하지 않습니다.');
    setBusy(true);
    try {
      const email = f.username.trim();
      if (needsSetup) await api.post('/api/auth/setup', { email, name: f.name.trim(), password: f.password, withDemo: f.withDemo });
      await login(email, f.password);
      onDone();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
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
        ) : <h2 style={{ fontSize: 16 }}>로그인</h2>}
        <div className="mb-16"><label className="label">이메일</label><input type="email" className="input" value={f.username} onChange={set('username')} autoComplete="username" autoFocus required /></div>
        {needsSetup && <div className="mb-16"><label className="label">이름</label><input className="input" value={f.name} onChange={set('name')} autoComplete="name" /></div>}
        <div className="mb-16"><label className="label">비밀번호{needsSetup && ' (영문+숫자 8자 이상)'}</label><input type="password" className="input" value={f.password} onChange={set('password')} autoComplete={needsSetup ? 'new-password' : 'current-password'} required /></div>
        {needsSetup && <>
          <div className="mb-16"><label className="label">비밀번호 확인</label><input type="password" className="input" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required /></div>
          <label className="check mb-16"><input type="checkbox" checked={f.withDemo} onChange={set('withDemo')} /> 사용법 확인용 예시(DEMO) 데이터 함께 만들기</label>
          <div className="help mb-16">예시 데이터는 모두 [DEMO]로 표시되는 가상 자료이며 실제 법령·재해사례가 아닙니다. 환경설정에서 한 번에 삭제할 수 있습니다.</div>
        </>}
        {signInError && <div className="notice warn mb-16" role="status">Firebase 로그인 설정 확인 필요: {signInError} — Firebase 콘솔 → Authentication → 로그인 방법에서 '이메일/비밀번호'를 사용 설정하세요.</div>}
        {blocked && !err && <div className="notice danger mb-16" role="alert">{blocked}</div>}
        {err && <div className="notice danger mb-16" role="alert">{err}</div>}
        <button className="btn primary" style={{ width: '100%', height: 42 }} disabled={busy}>{busy ? '처리 중…' : needsSetup ? '관리자 계정 만들고 시작하기' : '로그인'}</button>
      </form>
    </div>
  );
}
