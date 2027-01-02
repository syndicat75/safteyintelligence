// 11단계 1차 — 사진 보내기 대기열 화면 부품: 상단 표시(보내지 않은 사진이 있을 때만), 목록 창, 자동 보내기.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { idToken } from './firebase.js';
import { ApiError } from './api.js';
import { navigate } from './store.jsx';
import { outboxList, outboxFlush, outboxRemove, outboxRetry, OUTBOX_EVENT, OUTBOX_TTL, OUTBOX_WARN } from './outbox.js';

// 대기열 전송: 로그인 토큰을 붙여 그대로 보낸다(서버 검증은 화면에서 바로 올릴 때와 같음)
export async function outboxSend(url, fd) {
  let res;
  try {
    const tok = await idToken().catch(() => null);
    res = await fetch(url, { method: 'POST', body: fd, headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
  } catch { throw new ApiError('네트워크 오류로 보내지 못했습니다.', 0); }
  let body = {}; try { body = await res.json(); } catch { /* 빈 응답 */ }
  if (!res.ok) throw new ApiError(body.error || `보내지 못했습니다(HTTP ${res.status})`, res.status, body);
  return body;
}

// 이 계정의 대기열(변경 알림을 받아 다시 읽음)
export function useOutbox(uid) {
  const [items, setItems] = useState([]);
  const reload = useCallback(() => { outboxList(uid).then(setItems).catch(() => setItems([])); }, [uid]);
  useEffect(() => { reload(); const on = () => reload(); window.addEventListener(OUTBOX_EVENT, on); return () => window.removeEventListener(OUTBOX_EVENT, on); }, [reload]);
  return [items, reload];
}

// 자동 보내기: 시작할 때·연결될 때·화면으로 돌아올 때·기다리는 사진이 있으면 1분마다
export function useOutboxAuto(uid, items) {
  const waiting = items.some((x) => x.state === 'wait');
  const [last, setLast] = useState(null);
  const go = useCallback(async () => { if (!uid) return; const r = await outboxFlush(uid, outboxSend); if (r && !r.skipped && (r.sent || r.dup || r.failed || r.held)) setLast({ ...r, at: Date.now() }); }, [uid]);
  useEffect(() => {
    if (!uid) return undefined;
    const vis = () => { if (document.visibilityState === 'visible') go(); };
    window.addEventListener('online', go); document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener('online', go); document.removeEventListener('visibilitychange', vis); };
  }, [uid, go]);
  useEffect(() => { if (waiting) go(); }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!waiting) return undefined; const t = setInterval(go, 60000); return () => clearInterval(t); }, [waiting, go]);
  return [go, last];
}

const KIND = { inspect: '현장점검 사진', improve: '개선 후 사진' };
const link = (r) => (r.kind === 'inspect' ? `/inspect/${r.target}` : `/inspect/improve/${r.target}`);
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`; };
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

// 상단 표시 + 창. 보내지 않은 사진이 없으면 아무것도 그리지 않는다(메뉴를 늘리지 않음).
export function OutboxButton({ uid }) {
  const [items] = useOutbox(uid);
  const [go, last] = useOutboxAuto(uid, items);
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => { const a = () => setOnline(true); const b = () => setOnline(false); window.addEventListener('online', a); window.addEventListener('offline', b); return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); }; }, []);
  const boxRef = useRef(null);
  useEffect(() => { if (!open) return undefined; const k = (e) => { if (e.key === 'Escape') setOpen(false); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [open]);
  if (!items.length && !open) return null;
  const wait = items.filter((x) => x.state === 'wait'); const bad = items.filter((x) => x.state === 'error');
  const send = async () => { setBusy(true); await go(); setBusy(false); };
  return (
    <div className="outbox" ref={boxRef}>
      <button className={`btn sm outbox-btn ${bad.length ? 'warn' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} data-testid="outbox-btn" title="이 기기에 보관 중인, 아직 서버로 보내지 않은 사진">
        ⤴<span className="hide-sm"> 보낼 사진</span> <b data-testid="outbox-count">{items.length}</b>{bad.length ? <span className="outbox-bad"> · 확인 {bad.length}</span> : null}
      </button>
      {open && <div className="outbox-pop card" role="dialog" aria-label="보내지 않은 사진" data-testid="outbox-pop">
        <div className="card-b">
          <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <b>보내지 않은 사진 {items.length}장</b>
            <span className={`small ${online ? 'muted' : 'warn-text'}`} data-testid="outbox-net">{online ? '연결됨' : '연결 끊김 — 연결되면 자동으로 보냅니다'}</span>
            <div className="grow" />
            <button className="btn xs primary" disabled={busy || !wait.length} onClick={send} data-testid="outbox-send">{busy ? '보내는 중…' : '지금 보내기'}</button>
            <button className="btn xs ghost" onClick={() => setOpen(false)}>닫기</button>
          </div>
          <p className="small muted" style={{ margin: '6px 0' }}>가림·축소가 끝난 사진만 이 기기 브라우저에 보관합니다(최대 30일). 다른 계정으로 로그인하면 보이지 않고 보내지도 않습니다.</p>
          {last && <div className="small" data-testid="outbox-last">{ago(last.at)}: 보냄 {last.sent}{last.dup ? ` · 이미 등록됨 ${last.dup}` : ''}{last.failed ? ` · 확인 필요 ${last.failed}` : ''}{last.held ? ' · 연결 문제로 잠시 멈춤' : ''}</div>}
          <ul className="outbox-list">
            {items.map((r) => {
              const old = Date.now() - r.at > OUTBOX_WARN;
              return <li key={r.key} className={r.state} data-testid="outbox-item" data-state={r.state}>
                <div><a href={link(r)} onClick={(e) => { e.preventDefault(); setOpen(false); navigate(link(r)); }}>{r.label || KIND[r.kind]}</a> <span className="small muted">{KIND[r.kind]} · {r.fields?.name || ''} · {kb(r.bytes || 0)} · {ago(r.at)}</span></div>
                {r.state === 'error' && <div className="small warn-text" data-testid="outbox-err">보내지 못함: {r.lastError}</div>}
                {r.state === 'wait' && r.tries > 0 && <div className="small muted">다시 시도 {r.tries}회 · {r.lastError}</div>}
                {old && <div className="small warn-text">{Math.max(1, Math.ceil((r.at + OUTBOX_TTL - Date.now()) / 86400000))}일 뒤 이 기기에서 자동으로 지웁니다.</div>}
                <div className="row" style={{ gap: 4 }}>
                  {r.state === 'error' && <button className="btn xs" onClick={() => outboxRetry([r.key]).then(send)} data-testid="outbox-retry">다시 보내기</button>}
                  <button className="btn xs ghost" onClick={() => { if (confirm('이 사진을 대기열에서 지울까요? 서버로 보내지 않은 사진은 되살릴 수 없습니다.')) outboxRemove([r.key]); }} data-testid="outbox-del">지우기</button>
                </div>
              </li>;
            })}
          </ul>
        </div>
      </div>}
    </div>
  );
}
