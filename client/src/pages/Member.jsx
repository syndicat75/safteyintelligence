import React, { useState } from 'react';

export default function MemberPage({ member, onLogout }) {
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(20);
  const items = member.articles.filter(item =>
    (item.title + ' ' + item.agency).toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <main style={{maxWidth:850, margin:'0 auto', padding:'24px 16px'}}>
      <header className="row mb-16" style={{justifyContent:'space-between', flexWrap:'wrap'}}>
        <strong style={{fontSize:19}}>Safety Intelligence</strong>
        <div className="row"><span className="small">{member.id} 님</span>
          <button className="btn" onClick={onLogout}>로그아웃</button></div>
      </header>
      <section className="card card-b">
        <h1 style={{fontSize:22}}>공개 안전보건 정보</h1>
        <p className="small muted">공공기관에서 수집한 최신 자료를 최대 300건까지 표시합니다. 사내 업무는 회사 계정으로 로그인하세요.</p>
        <input type="search" className="input" aria-label="제목 또는 기관 검색" placeholder="제목 또는 기관 검색"
          value={query} onChange={e => { setQuery(e.target.value); setCount(20); }} />
        <p className="small muted" role="status">{items.length ? items.length + '건' :
          member.articles.length ? '검색 결과가 없습니다.' : '아직 수집된 공개 자료가 없습니다. 아래 기관에서 원문을 확인하세요.'}</p>
        {items.slice(0,count).map(item => (
          <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer"
            style={{display:'block', borderTop:'1px solid #8795aa40', padding:'15px 0', overflowWrap:'anywhere'}}>
            <div className="small muted">{item.agency} · {item.date}</div>
            <strong>{item.title} ↗</strong>
          </a>
        ))}
        {items.length > count && <button className="btn" onClick={() => setCount(count+20)}>더 보기</button>}
        <nav className="row mt-16" style={{flexWrap:'wrap', gap:14}} aria-label="공공기관 바로가기">
          <a href="https://www.law.go.kr/" target="_blank" rel="noreferrer">국가법령정보센터 ↗</a>
          <a href="https://www.moel.go.kr/" target="_blank" rel="noreferrer">고용노동부 ↗</a>
          <a href="https://www.kosha.or.kr/" target="_blank" rel="noreferrer">안전보건공단 ↗</a>
        </nav>
      </section>
    </main>
  );
}
