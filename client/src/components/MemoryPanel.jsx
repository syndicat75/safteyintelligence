// 5.5-F 계정별 AI 업무 기억 관리(사내·일반회원 공통). 본인 기억만 보고 바꾼다(서버가 계정별로 분리 저장).
// 등록·조회·수정·삭제·전체 초기화·사용 안 함·기억별 사용 중지. 비밀번호·API 키·인증정보·개인정보는 서버가 저장을 거절한다.
import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { MEMORY_KINDS, MEMORY_LABEL, MEMORY_TEXT_MAX, memoryReject } from '@shared/workMemory.js';

const fmt = (v) => (v ? String(v).slice(0, 16).replace('T', ' ') : '');

export function MemoryPanel({ notify = () => {}, confirm = async (m) => window.confirm(m), readOnly = false }) {
  const [st, setSt] = useState(null); const [err, setErr] = useState('');
  const [kind, setKind] = useState('duty'); const [text, setText] = useState('');
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.get('/api/me/memory').then((r) => { setSt(r); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const run = async (fn, ok) => {
    setBusy(true); setErr('');
    try { await fn(); if (ok) notify(ok); await load(); return true; } catch (e) { setErr(e.message); return false; } finally { setBusy(false); }
  };
  const add = () => run(async () => { await api.post('/api/me/memory', { kind, text }); setText(''); }, '기억을 저장했습니다.');
  const save = () => run(async () => { await api.patch(`/api/me/memory/${edit.id}`, { kind: edit.kind, text: edit.text }); setEdit(null); }, '기억을 고쳤습니다.');
  const del = async (m) => { if (await confirm(`'${m.text.slice(0, 40)}' 기억을 지웁니다.`)) run(() => api.del(`/api/me/memory/${m.id}`), '기억을 지웠습니다.'); };
  const toggle = (m) => run(() => api.patch(`/api/me/memory/${m.id}`, { active: m.active === false }), m.active === false ? '이 기억을 다시 답변에 씁니다.' : '이 기억을 답변에 쓰지 않습니다(목록에는 남음).');
  const reset = async () => { if (await confirm(`저장된 기억 ${st.items.length}개를 모두 지웁니다. 되돌릴 수 없습니다.`)) run(() => api.post('/api/me/memory/reset', {}), '기억을 모두 지웠습니다.'); };
  const setEnabled = (v) => run(() => api.post('/api/me/memory/settings', { enabled: v }), v ? '업무 기억을 사용합니다.' : '업무 기억을 쓰지 않습니다(저장된 기억은 그대로 두며 답변에 쓰지 않음).');

  if (!st) return <div data-testid="memory-panel">{err ? <div className="notice danger" role="alert">{err}</div> : <p className="small muted">불러오는 중…</p>}</div>;
  const warnNew = memoryReject(text); const warnEdit = edit ? memoryReject(edit.text) : [];
  const groups = MEMORY_KINDS.map((k) => ({ ...k, items: st.items.filter((m) => m.kind === k.key) })).filter((g) => g.items.length);
  const ex = MEMORY_KINDS.find((k) => k.key === kind)?.ex || '';
  return (
    <div data-testid="memory-panel">
      <p className="small muted">AI 업무비서가 같은 설명을 반복해서 묻지 않도록 내가 직접 등록한 내용만 기억합니다. 내 계정에만 저장되고 다른 사용자와 공유되지 않습니다. 기억은 근거 자료가 아니며 답변 범위·형식을 정하는 데만 씁니다. 비밀번호·API 키·인증정보·주민등록번호·연락처는 저장하지 않습니다.</p>
      <div className="row mb-8" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="chip"><input type="checkbox" data-testid="memory-enabled" checked={st.enabled} disabled={busy || readOnly} onChange={(e) => setEnabled(e.target.checked)} /> 업무 기억 사용</label>
        <span className="small muted">저장 {st.items.length}/{st.max}개{st.enabled ? '' : ' · 지금은 답변에 쓰지 않음'}</span>
        {st.items.length > 0 && !readOnly && <button className="btn xs danger" data-testid="memory-reset" disabled={busy} onClick={reset}>전체 초기화</button>}
      </div>
      {err && <div className="notice danger mb-8" role="alert">{err}</div>}
      {!readOnly && <div className="card mb-8" style={{ padding: 10 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <select className="input sm" aria-label="기억 종류" data-testid="memory-kind" value={kind} onChange={(e) => setKind(e.target.value)}>{MEMORY_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
          <input className="input grow" aria-label="기억할 내용" data-testid="memory-text" maxLength={MEMORY_TEXT_MAX} placeholder={`예: ${ex}`} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim() && !warnNew.length) add(); }} />
          <button className="btn sm primary" data-testid="memory-add" disabled={busy || !text.trim() || warnNew.length > 0} onClick={add}>기억하기</button>
        </div>
        {warnNew.length > 0 && <div className="small mt-4" style={{ color: '#b91c1c' }} role="alert">{warnNew.join('·')}로 보이는 내용은 저장하지 않습니다. 해당 부분을 지워 주세요.</div>}
      </div>}
      {!groups.length ? <p className="small muted" data-testid="memory-empty">저장된 기억이 없습니다.{readOnly ? '' : ' 위에서 종류를 고르고 내용을 입력하세요.'}</p>
        : <div data-testid="memory-list">{groups.map((g) => <div key={g.key} className="mb-8">
          <div className="small" style={{ fontWeight: 600 }}>{g.label}</div>
          <ul className="plain">{g.items.map((m) => <li key={m.id} className="row" data-testid="memory-item" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap', padding: '3px 0', opacity: m.active === false ? 0.55 : 1 }}>
            {edit?.id === m.id ? <>
              <select className="input sm" aria-label="기억 종류 수정" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>{MEMORY_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
              <input className="input grow" aria-label="기억 내용 수정" data-testid="memory-edit-text" maxLength={MEMORY_TEXT_MAX} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
              <button className="btn xs primary" data-testid="memory-save" disabled={busy || !edit.text.trim() || warnEdit.length > 0} onClick={save}>저장</button>
              <button className="btn xs ghost" onClick={() => setEdit(null)}>취소</button>
              {warnEdit.length > 0 && <span className="small" style={{ color: '#b91c1c' }}>{warnEdit.join('·')}로 보이는 내용은 저장하지 않습니다.</span>}
            </> : <>
              <span className="grow">{m.text}</span>
              {m.active === false && <span className="badge">사용 안 함</span>}
              <span className="small muted" title="답변에 쓰인 횟수·마지막 사용">{m.useCount ? `사용 ${m.useCount}회 · ${fmt(m.usedAt)}` : '아직 사용 안 됨'}</span>
              {!readOnly && <>
                <button className="btn xs ghost" data-testid="memory-edit" disabled={busy} onClick={() => setEdit({ id: m.id, kind: m.kind, text: m.text })}>수정</button>
                <button className="btn xs ghost" data-testid="memory-toggle" disabled={busy} onClick={() => toggle(m)}>{m.active === false ? '다시 사용' : '사용 중지'}</button>
                <button className="btn xs ghost" data-testid="memory-del" disabled={busy} onClick={() => del(m)}>삭제</button>
              </>}
            </>}
          </li>)}</ul>
        </div>)}</div>}
    </div>
  );
}

// 답변에 쓰인 기억(서버가 질문과 맞는 것만 골라 보냄)
export function UsedMemory({ memory }) {
  if (!memory) return null;
  if (!memory.enabled) return <p className="small muted" data-testid="memory-used-off">업무 기억 사용 안 함 — 이 답변에는 기억을 쓰지 않았습니다.</p>;
  if (!memory.used?.length) return <p className="small muted" data-testid="memory-used-none">이 답변에 쓰인 업무 기억 없음{memory.count ? ` (저장 ${memory.count}개 중 질문과 맞는 것 없음)` : ''}</p>;
  return (
    <div className="notice mb-8" data-testid="memory-used" style={{ fontSize: 13 }}>
      <b>활용된 기억 {memory.used.length}개</b> <span className="small muted">— 내가 등록한 기억입니다. 근거 자료가 아니며 답변 범위·형식에만 썼습니다.</span>
      <ul className="plain mt-4">{memory.used.map((m) => <li key={m.id}>· [{MEMORY_LABEL[m.kind] || m.label}] {m.text} <span className="small muted">({m.why}{m.sentToAi === true ? ', AI에 전달' : m.sentToAi === false ? ', AI에 보내지 않음' : ''})</span></li>)}</ul>
    </div>
  );
}

// 업무 이어가기 결과(지난번 결과물·검토사항·업무보고 계획·사고사례 추가 정보)
export function ContinuityCard({ data, onGo }) {
  const go = (to) => (e) => { if (!onGo || e.metaKey || e.ctrlKey) return; e.preventDefault(); onGo(to); };
  if (!data) return null;
  return (
    <div className="card mb-8" data-testid="continuity" style={{ borderLeft: '4px solid #2563eb' }}>
      <div className="row" style={{ gap: 6, alignItems: 'center' }}><b>업무 이어가기 — {data.label}</b></div>
      <p className="small muted mt-4">{data.note}</p>
      {data.items?.length > 0 && <ul className="plain mt-4" data-testid="continuity-items">{data.items.map((x, i) => <li key={`${x.id || 'n'}-${i}`} className="small" style={{ padding: '2px 0' }}>
        {x.role && <span className="badge mr-4">{x.role}</span>}
        {x.to ? <a href={x.to} onClick={go(x.to)}>{x.code ? `${x.code} ` : ''}{x.title}</a> : <span>{x.title}</span>}
        {x.kind && <span className="muted"> · {x.kind}</span>}{x.date && <span className="muted"> · 예정 {x.date}</span>}
        {x.was !== undefined && <span className="muted"> · 보고 당시 {x.was || '-'} → 현재 {x.now || '자료 없음'}{x.done === true ? '(완료)' : x.done === false ? '(미완료)' : ''}</span>}
        {x.status && <span className="muted"> · {x.status}</span>}{x.dueAt && <span className="muted"> · 기한 {x.dueAt}</span>}
        {x.format && <span className="muted"> · {Object.entries(x.format).filter(([, v]) => v).map(([k, v]) => `${{ ratio: '비율', design: '디자인', target: '대상', audience: '수강자', durationMin: '분', kind: '종류', contentType: '유형' }[k] || k} ${v}`).join(', ')}</span>}
      </li>)}</ul>}
      {data.actions?.length > 0 && <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>{data.actions.map((a) => <a key={a.to} className="btn sm" data-testid="continuity-action" href={a.to} onClick={go(a.to)}>{a.label}</a>)}</div>}
    </div>
  );
}
