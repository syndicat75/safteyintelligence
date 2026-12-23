import React, { useEffect, useState } from 'react';
import { navigate, useStore } from '../store.jsx';
import { statusClass, highlight, fmtDate } from '../util.js';

export function Icon({ name, size = 16 }) {
  const p = {
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.3-4.3',
    bell: 'M18 16v-5a6 6 0 1 0-12 0v5l-2 2h16zM10 20a2 2 0 0 0 4 0',
    plus: 'M12 5v14M5 12h14',
    menu: 'M4 6h16M4 12h16M4 18h16',
    moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
    sun: 'M12 4V2m0 20v-2m8-8h2M2 12h2m13.7-5.7 1.4-1.4M4.9 19.1l1.4-1.4m11.4 0 1.4 1.4M4.9 4.9l1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 8a8 8 0 0 1 16 0',
    star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
    link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1m2 5a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
    x: 'M6 6l12 12M18 6 6 18',
    chev: 'M9 6l6 6-6 6',
    ext: 'M14 4h6v6m0-6L10 14M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5',
    side: 'M4 4h16v16H4zM9 4v16',
    install: 'M12 3v12m0 0-4-4m4 4 4-4M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2',
    home: 'M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10',
    info: 'M5 4h11l3 3v13H5zM8 9h8M8 13h8M8 17h5',
    ai: 'M12 3l1.8 4.6L18 9.4l-4.2 1.8L12 16l-1.8-4.8L6 9.4l4.2-1.8zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z',
    task: 'M9 11l2 2 4-4M5 4h14v16H5z',
    site: 'M3 21V9l6-4v4l6-4v4l6-4v16zM7 17h2M12 17h2M17 17h1',
    law: 'M12 4v16M5 20h14M7 8h10M7 8l-3 6a3 3 0 0 0 6 0zM17 8l-3 6a3 3 0 0 0 6 0z',
    edu: 'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5',
    report: 'M4 20h16M7 16V10M12 16V6M17 16v-4',
    admin: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 13a7.6 7.6 0 0 0 0-2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-1.8-1L15 3h-4l-.4 2.4a7 7 0 0 0-1.8 1l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 1.8 1L11 21h4l.4-2.4a7 7 0 0 0 1.8-1l2.3.9 2-3.4z',
    sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
    folder: 'M3 6h6l2 2h10v11H3z',
  }[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'star-fill' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ico">
      <path d={p} />
    </svg>
  );
}

export function Star({ on, onClick }) {
  return (
    <button type="button" className="btn ghost xs" onClick={(e) => { e.stopPropagation(); onClick?.(); }} title={on ? '즐겨찾기 해제' : '즐겨찾기'} aria-label="즐겨찾기" style={{ color: on ? '#e9a800' : 'var(--text-3)' }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" /></svg>
    </button>
  );
}

export function Badge({ v, cls, children, title }) {
  if (!v && !children) return null;
  return <span className={`badge ${cls || statusClass(v)}`} title={title}>{children || v}</span>;
}
export const DemoBadge = ({ rec }) => (rec?.demo ? <span className="badge demo" title="예시 데이터 — 실제 정보가 아닙니다">DEMO</span> : null);

export function Hl({ text, q }) {
  const parts = highlight(text, q);
  if (!Array.isArray(parts)) return <>{parts}</>;
  return <>{parts.map((p, i) => (typeof p === 'string' ? <React.Fragment key={i}>{p}</React.Fragment> : <mark key={i}>{p.mark}</mark>))}</>;
}

export function Modal({ title, onClose, children, footer, size = '', closeOnBg = false }) {
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (closeOnBg && e.target === e.currentTarget) onClose?.(); }}>
      <div className={`modal ${size}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="modal-h"><h2>{title}</h2><button className="btn ghost sm" onClick={onClose} aria-label="닫기"><Icon name="x" /></button></div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmHost() {
  const { confirmState, setConfirmState } = useStore();
  if (!confirmState) return null;
  const done = (v) => { confirmState.resolve(v); setConfirmState(null); };
  return (
    <Modal title={confirmState.title || '확인'} onClose={() => done(false)} size="sm"
      footer={<><button className="btn" onClick={() => done(false)}>{confirmState.cancel || '취소'}</button><button className={`btn ${confirmState.danger ? 'danger' : 'primary'}`} autoFocus onClick={() => done(true)}>{confirmState.ok || '확인'}</button></>}>
      <div className="pre">{confirmState.message}</div>
    </Modal>
  );
}

export function Toasts() {
  const { toasts } = useStore();
  return <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}</div>;
}

export function Empty({ children = '등록된 자료가 없습니다.', icon = '📭' }) {
  return <div className="empty"><div className="big">{icon}</div>{children}</div>;
}
export const Spinner = () => <span className="spinner" role="status" aria-label="로딩 중" />;

export function Progress({ value, cls = '' }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return <div className="row nowrap" style={{ gap: 6 }}><div className={`progress grow ${cls}`}><i style={{ width: `${v}%` }} /></div><span className="small muted nowrap" style={{ width: 34, textAlign: 'right' }}>{v}%</span></div>;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} className={`tab ${value === t.key ? 'on' : ''}`} onClick={() => onChange(t.key)}>
          {t.label}{t.count !== undefined && <span className="cnt">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function PageHead({ title, crumb, desc, children }) {
  return (
    <div className="page-head">
      <div>{crumb && <div className="crumb">{crumb}</div>}<h1>{title}</h1>{desc && <div className="desc">{desc}</div>}</div>
      <div className="row">{children}</div>
    </div>
  );
}

export function Pager({ page, total, size, onPage, onSize }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(page, pages);
  const nums = [];
  for (let i = Math.max(1, p - 2); i <= Math.min(pages, p + 2); i++) nums.push(i);
  return (
    <div className="pager">
      <span>총 {total.toLocaleString()}건 · {pages}페이지 중 {p}</span>
      <div className="row">
        <button className="btn xs" disabled={p <= 1} onClick={() => onPage(1)}>«</button>
        <button className="btn xs" disabled={p <= 1} onClick={() => onPage(p - 1)}>‹</button>
        {nums.map((n) => <button key={n} className={`btn xs ${n === p ? 'primary' : ''}`} onClick={() => onPage(n)}>{n}</button>)}
        <button className="btn xs" disabled={p >= pages} onClick={() => onPage(p + 1)}>›</button>
        <button className="btn xs" disabled={p >= pages} onClick={() => onPage(pages)}>»</button>
        {onSize && <select className="input sm" style={{ width: 92 }} value={size} onChange={(e) => onSize(Number(e.target.value))}>{[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}개씩</option>)}</select>}
      </div>
    </div>
  );
}

export function Link({ to, children, className, title, ...rest }) {
  // data-testid·aria-* 등 나머지 속성도 전달(이전에는 버려져 화면 점검이 바로가기를 찾지 못함)
  return <a {...rest} href={to} className={className} title={title} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); navigate(to); }}>{children}</a>;
}

export function MultiPick({ options, value = [], onChange }) {
  const set = new Set(value);
  return (
    <div className="multi">
      {options.map((o) => (
        <span key={o} role="checkbox" aria-checked={set.has(o)} tabIndex={0} className={`opt ${set.has(o) ? 'on' : ''}`}
          onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onChange(set.has(o) ? value.filter((x) => x !== o) : [...value, o]); } }}
          onClick={() => onChange(set.has(o) ? value.filter((x) => x !== o) : [...value, o])}>{o}</span>
      ))}
    </div>
  );
}

export function TagInput({ value = [], onChange, placeholder = '입력 후 Enter' }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim().replace(/,$/, ''); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  return (
    <div>
      <div className="row" style={{ marginBottom: value.length ? 6 : 0, gap: 4 }}>{value.map((x) => <span className="chip" key={x}>#{x}<button type="button" onClick={() => onChange(value.filter((y) => y !== x))} aria-label="삭제">×</button></span>)}</div>
      <input className="input" value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !t && value.length) onChange(value.slice(0, -1)); }} />
    </div>
  );
}

export function DateCell({ v, warn }) {
  if (!v) return <span className="muted">-</span>;
  return <span className={`nowrap ${warn ? 'sun' : ''}`}>{fmtDate(v)}</span>;
}
