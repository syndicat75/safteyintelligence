// 11단계 2차: 음성 메모 — 브라우저 마이크로 녹음(최대 2분) → 들어 보고 저장 → 회사 서버에만 보관.
// 글자로 바꾸지 않으며(음성 인식 없음) 외부 AI·서비스로 보내지 않는다. 마이크를 쓸 수 없는 기기는 이유를 안내한다.
import React, { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

export const VOICE_MAX_SEC = 120;
const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
const pickType = () => (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported ? TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '' : '');
const extOf = (t) => (/mp4/.test(t) ? 'm4a' : /ogg/.test(t) ? 'ogg' : /wav/.test(t) ? 'wav' : 'webm');
const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.round(s || 0) % 60).padStart(2, '0')}`;
export const voiceSupport = () => {
  if (typeof window === 'undefined') return '브라우저에서만 녹음할 수 있습니다.';
  if (!window.isSecureContext) return '보안 연결(https)에서만 녹음할 수 있습니다.';
  if (!navigator.mediaDevices?.getUserMedia) return '이 브라우저는 마이크 녹음을 지원하지 않습니다.';
  if (typeof MediaRecorder === 'undefined') return '이 브라우저는 녹음 기능(MediaRecorder)을 지원하지 않습니다. 최신 Chrome·Safari·삼성 인터넷을 쓰세요.';
  return '';
};
const micError = (e) => (e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? '마이크 사용이 허용되지 않았습니다. 브라우저 주소창의 권한 설정에서 마이크를 허용하세요.'
  : e?.name === 'NotFoundError' ? '마이크를 찾을 수 없습니다.' : `녹음을 시작하지 못했습니다: ${e?.message || e}`);

// 녹음기: idle → rec(녹음 중) → done(들어 보기·저장·다시)
function Recorder({ onSave, disabled, testid }) {
  const [st, setSt] = useState('idle'); const [sec, setSec] = useState(0); const [blob, setBlob] = useState(null); const [url, setUrl] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const rec = useRef(null); const t0 = useRef(0); const timer = useRef(null); const stream = useRef(null);
  const stopAll = () => { clearInterval(timer.current); stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => () => { stopAll(); if (rec.current?.state === 'recording') rec.current.stop(); }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const start = async () => {
    const why = voiceSupport(); if (why) { setMsg(why); return; }
    setMsg('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true }); stream.current = s;
      const type = pickType(); const r = new MediaRecorder(s, type ? { mimeType: type } : undefined); const parts = [];
      r.ondataavailable = (e) => { if (e.data?.size) parts.push(e.data); };
      r.onstop = () => {
        stopAll(); const b = new Blob(parts, { type: r.mimeType || type || 'audio/webm' });
        const took = Math.min(VOICE_MAX_SEC, (Date.now() - t0.current) / 1000); setSec(took);
        if (!b.size) { setSt('idle'); setMsg('녹음된 소리가 없습니다. 다시 녹음하세요.'); return; }
        setBlob(b); setUrl(URL.createObjectURL(b)); setSt('done');
      };
      rec.current = r; t0.current = Date.now(); setSec(0); r.start(1000); setSt('rec');
      timer.current = setInterval(() => { const s2 = (Date.now() - t0.current) / 1000; setSec(s2); if (s2 >= VOICE_MAX_SEC && r.state === 'recording') r.stop(); }, 250);
    } catch (e) { stopAll(); setSt('idle'); setMsg(micError(e)); }
  };
  const stop = () => { if (rec.current?.state === 'recording') rec.current.stop(); };
  const reset = () => { setBlob(null); setUrl(''); setSt('idle'); setSec(0); };
  const save = async () => {
    setBusy(true); setMsg('');
    try { await onSave(blob, Math.round(sec), extOf(blob.type)); reset(); }
    catch (e) { setMsg(e.status === 0 ? '통신이 끊겨 저장하지 못했습니다. 녹음은 이 화면에 남아 있으니 연결된 뒤 다시 저장하세요.' : e.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="voice-rec" data-testid={testid}>
      {st === 'idle' && <button type="button" className="btn xs" disabled={disabled} onClick={start} data-testid="voice-start">🎙 음성 메모 녹음</button>}
      {st === 'rec' && <><span className="voice-dot" aria-hidden="true" /><span className="small" data-testid="voice-timer">녹음 중 {mmss(sec)} / {mmss(VOICE_MAX_SEC)}</span><button type="button" className="btn xs primary" onClick={stop} data-testid="voice-stop">■ 멈춤</button></>}
      {st === 'done' && <><audio controls src={url} preload="metadata" data-testid="voice-preview" /><span className="small muted">{mmss(sec)}</span>
        <button type="button" className="btn xs primary" disabled={busy} onClick={save} data-testid="voice-save">{busy ? '저장 중…' : '저장'}</button>
        <button type="button" className="btn xs" disabled={busy} onClick={reset} data-testid="voice-discard">버리기</button></>}
      {msg && <div className="small red" data-testid="voice-msg">{msg}</div>}
    </div>
  );
}

// 저장된 메모 하나: 누르면 서버에서 받아 재생(미리 받지 않음 — 전송량 절약)
function VoiceItem({ v, url, canDelete, onDelete, i }) {
  const [src, setSrc] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  const load = async () => { setBusy(true); setErr(''); try { setSrc(URL.createObjectURL(await api.blob('GET', url))); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <li className="voice-item" data-testid="voice-item">
      <span className="small">음성 {i + 1} · {v.sec != null ? mmss(v.sec) : '길이 미상'} · {v.by || '—'}</span>
      {src ? <audio controls autoPlay src={src} data-testid="voice-audio" /> : <button type="button" className="btn xs" disabled={busy} onClick={load} data-testid="voice-play">▶ 듣기</button>}
      {canDelete && <button type="button" className="btn xs" onClick={onDelete} data-testid="voice-del">지우기</button>}
      {err && <span className="small red">{err}</span>}
    </li>
  );
}

// 목록 + 녹음기. upload(fd) → 서버 응답, del(id) → 서버 응답, fileUrl(id) → 재생 주소
export function VoiceMemos({ voices = [], max, canEdit, upload, del, fileUrl, onChange, testid = 'voice' }) {
  const [msg, setMsg] = useState('');
  const save = async (blob, sec, ext) => {
    const fd = new FormData(); fd.append('audio', blob, `memo.${ext}`); fd.append('sec', String(sec));
    try { onChange?.(await upload(fd)); setMsg('음성 메모를 저장했습니다.'); }
    catch (e) { if (e.body?.duplicate) { setMsg('같은 녹음이 이미 저장되어 있습니다.'); onChange?.(null); return; } throw e; }
  };
  const remove = async (v) => {
    if (!window.confirm('이 음성 메모를 지울까요? 녹음 파일도 지워져 되살릴 수 없습니다.')) return;
    try { onChange?.(await del(v.id)); setMsg('음성 메모를 지웠습니다.'); } catch (e) { setMsg(e.message); }
  };
  return (
    <div className="voice-box" data-testid={testid}>
      {voices.length > 0 && <ul className="voice-list">{voices.map((v, i) => <VoiceItem key={v.id} v={v} i={i} url={fileUrl(v.id)} canDelete={canEdit} onDelete={() => remove(v)} />)}</ul>}
      {canEdit && (voices.length < max ? <Recorder onSave={save} testid={`${testid}-rec`} /> : <div className="small muted">음성 메모는 {max}개까지입니다.</div>)}
      {canEdit && <div className="small muted">녹음은 글자로 바꾸지 않으며 외부로 보내지 않고 회사 서버에만 보관합니다(최대 {mmss(VOICE_MAX_SEC)}).</div>}
      {msg && <div className="small" data-testid={`${testid}-note`}>{msg}</div>}
    </div>
  );
}
