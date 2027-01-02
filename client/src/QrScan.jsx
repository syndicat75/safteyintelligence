// 11단계 2차: 앱 안 설비 QR 스캔 — 휴대폰 카메라 화면에서 바로 읽거나(실시간), 카메라를 쓸 수 없으면 QR 사진을 골라 읽는다.
// 이 앱이 발급한 설비 QR(주소 /q/<32자리>)만 연다. 다른 주소·글자는 열지 않고 내용만 보여 준다(외부 링크 자동 열기 없음).
// 읽은 뒤에도 서버가 로그인·권한을 다시 확인한다(/api/ims/qr/:token). 카메라 영상은 이 기기 안에서만 읽고 어디에도 보내지 않는다.
import React, { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

export const qrToken = (text) => {
  const t = String(text || '').trim();
  const m = /^(?:https?:\/\/[^/\s]+)?\/q\/([0-9a-f]{32})\/?$/i.exec(t);
  if (!m) return null;
  // 다른 주소의 같은 모양 QR은 열지 않는다(이 앱 주소이거나 주소 없이 경로만일 때)
  if (/^https?:/i.test(t)) { try { if (new URL(t).origin !== window.location.origin) return null; } catch { return null; } }
  return m[1].toLowerCase();
};

let JSQR = null;
const loadJsqr = async () => (JSQR ||= (await import('jsqr')).default);
const detector = () => { try { return typeof window.BarcodeDetector === 'function' ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null; } catch { return null; } };

async function decodeCanvas(cv) {
  const ctx = cv.getContext('2d', { willReadFrequently: true }); const img = ctx.getImageData(0, 0, cv.width, cv.height);
  const jsqr = await loadJsqr(); const r = jsqr(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
  return r?.data || '';
}
async function decodeSource(src, w, h, cv, det) {
  if (det) { try { const r = await det.detect(src); if (r?.[0]?.rawValue) return r[0].rawValue; } catch { /* 아래 jsQR로 */ } }
  const scale = Math.min(1, 960 / Math.max(w, h)); cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
  cv.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, cv.width, cv.height);
  return decodeCanvas(cv);
}

// onFound(equip: {id,no,name}) — 없으면 설비 화면으로 바로 이동(navigate)
export function QrScanButton({ onFound, label = 'QR 스캔', className = 'btn', testid = 'qr-scan' }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)} data-testid={testid}>📷 {label}</button>
    {open && <QrScanDialog onClose={() => setOpen(false)} onFound={onFound ? (e) => { onFound(e); setOpen(false); } : undefined} />}
  </>;
}

export function QrScanDialog({ onClose, onFound }) {
  const video = useRef(null); const canvas = useRef(null); const stream = useRef(null); const stopped = useRef(false); const fileRef = useRef(null);
  const [state, setState] = useState('start'); const [msg, setMsg] = useState(''); const [text, setText] = useState(''); const [found, setFound] = useState(null);
  const stopCam = () => { stopped.current = true; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => () => stopCam(), []);
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  const handle = async (raw) => {
    stopCam(); setText(raw);
    const tok = qrToken(raw);
    if (!tok) { setState('other'); setMsg('이 앱의 설비 QR이 아닙니다. 아래 내용은 열지 않고 보여 주기만 합니다.'); return; }
    setState('lookup'); setMsg('설비를 확인하는 중…');
    try {
      const e = await api.get(`/api/ims/qr/${tok}`); setFound(e); setState('found'); setMsg('');
      if (onFound) onFound(e); else { onClose(); history.pushState(null, '', `/inspect/equip/${e.id}`); dispatchEvent(new PopStateEvent('popstate')); }
    } catch (e) { setState('fail'); setMsg(e.message); }
  };

  const startCam = async () => {
    setMsg(''); setText('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setState('nocam'); setMsg('이 브라우저에서는 카메라를 쓸 수 없습니다. 아래 [QR 사진으로 읽기]를 쓰세요.'); return; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      stream.current = s; stopped.current = false; const v = video.current; v.srcObject = s; v.setAttribute('playsinline', ''); await v.play(); setState('scan');
      const det = detector(); const cv = canvas.current;
      const tick = async () => {
        if (stopped.current) return;
        if (v.readyState >= 2 && v.videoWidth) { const raw = await decodeSource(v, v.videoWidth, v.videoHeight, cv, det).catch(() => ''); if (raw && !stopped.current) { handle(raw); return; } }
        setTimeout(tick, 250);
      };
      tick();
    } catch (e) {
      stopCam(); setState('nocam');
      setMsg(e?.name === 'NotAllowedError' ? '카메라 사용이 허용되지 않았습니다. 브라우저 권한에서 카메라를 허용하거나 [QR 사진으로 읽기]를 쓰세요.' : `카메라를 열지 못했습니다(${e?.message || e}). [QR 사진으로 읽기]를 쓰세요.`);
    }
  };
  useEffect(() => { startCam(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fromFile = async (f) => {
    if (!f) return; stopCam(); setMsg('사진에서 QR을 찾는 중…');
    try {
      const bmp = await createImageBitmap(f); const raw = await decodeSource(bmp, bmp.width, bmp.height, canvas.current, detector()); bmp.close?.();
      if (raw) handle(raw); else { setState('nofind'); setMsg('사진에서 QR을 찾지 못했습니다. QR이 화면 가운데에 크게 나오게 다시 찍어 주세요.'); }
    } catch (e) { setState('nofind'); setMsg(`사진을 읽지 못했습니다: ${e.message}`); }
  };

  return (
    <div className="modal-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal sm qr-modal" role="dialog" aria-modal="true" aria-label="설비 QR 스캔" data-testid="qr-dialog">
        <div className="modal-h"><b>설비 QR 스캔</b><button type="button" className="btn xs" onClick={onClose} data-testid="qr-close">닫기</button></div>
        <div className="modal-b qr-body">
        <div className="qr-view" style={{ display: state === 'scan' ? 'block' : 'none' }}><video ref={video} muted playsInline data-testid="qr-video" /><div className="qr-aim" aria-hidden="true" /></div>
        <canvas ref={canvas} style={{ display: 'none' }} />
        {state === 'scan' && <div className="small muted" data-testid="qr-scanning">설비에 붙은 QR을 네모 안에 맞춰 주세요. 영상은 이 기기 안에서만 읽습니다.</div>}
        {msg && <div className={`small ${['fail', 'nocam', 'nofind', 'other'].includes(state) ? 'red' : ''}`} data-testid="qr-msg">{msg}</div>}
        {state === 'other' && <div className="qr-text small" data-testid="qr-text">{text.slice(0, 300)}</div>}
        {state === 'found' && found && onFound && <div className="small" data-testid="qr-found">설비 {found.no ? `${found.no} · ` : ''}{found.name}</div>}
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn xs" onClick={() => fileRef.current?.click()} data-testid="qr-file-btn">QR 사진으로 읽기</button>
          {state !== 'scan' && state !== 'lookup' && <button type="button" className="btn xs" onClick={startCam} data-testid="qr-retry">카메라로 다시 읽기</button>}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { fromFile(e.target.files?.[0]); e.target.value = ''; }} data-testid="qr-file" />
        </div>
        </div>
      </div>
    </div>
  );
}
