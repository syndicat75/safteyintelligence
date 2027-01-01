// 5.5-I 자막(SRT) 검사·교정: 파일을 올리거나 붙여 넣고 → 검사(규칙) → 규칙 정리/AI 맞춤법·문맥 교정 → 바뀐 자막만 골라 적용 → 내려받기
// 순번·타임코드는 원래 파일 그대로 유지한다(순번 다시 매기기는 사용자가 고른 경우만). AI는 자막 글자만 받는다(타임코드는 보내지 않음).
import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { PageHead, Badge, Empty } from '../components/ui.jsx';
import { PptNav } from './Ppt.jsx';
import { parseSrt, buildSrt, SRT_DEFAULTS } from '@shared/srt.js';

const CRUMB = '07. 교육 및 콘텐츠 · 자막(SRT)';

// 한국 자막 파일은 EUC-KR(CP949)인 경우가 많다: UTF-8로 읽어 보고 깨지면 EUC-KR로 다시 읽는다
async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), enc: 'UTF-8' }; } catch { /* 아래에서 EUC-KR로 */ }
  try { return { text: new TextDecoder('euc-kr').decode(buf), enc: 'EUC-KR' }; } catch { return { text: new TextDecoder('utf-8').decode(buf), enc: 'UTF-8(일부 글자 깨짐)' }; }
}
const saveAs = (text, name) => { const url = URL.createObjectURL(new Blob([text], { type: 'application/x-subrip;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); };

export default function SrtPage() {
  const store = useStore();
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [enc, setEnc] = useState('');
  const [opt, setOpt] = useState({ lineChars: SRT_DEFAULTS.lineChars, maxLines: SRT_DEFAULTS.maxLines, cps: SRT_DEFAULTS.cps });
  const [renumber, setRenumber] = useState(false);
  const [check, setCheck] = useState(null);
  const [res, setRes] = useState(null);
  const [accept, setAccept] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [cfg, setCfg] = useState(null);
  useEffect(() => { if (store.canEdit) api.get('/api/srt/config').then(setCfg).catch(() => setCfg({ ai: { ok: false, reason: '확인 실패' } })); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (f) => { if (!f) return; const r = await readText(f); setText(r.text); setName(f.name); setEnc(r.enc); setCheck(null); setRes(null); };
  const body = () => ({ text, opt });
  const runCheck = async () => { setBusy(true); try { setCheck(await api.post('/api/srt/check', body())); setRes(null); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  const correct = async (ai, from = 1) => {
    if (ai && !(await store.confirm('자막 글자만(개인정보 가림) AI로 보내 맞춤법·문맥을 고칩니다. 순번·타임코드는 보내지 않고 바꾸지 않습니다. 숫자·법령 이름이 바뀐 교정은 받아들이지 않습니다. 진행할까요?'))) return;
    setBusy(true);
    try {
      const r = await api.post('/api/srt/correct', { ...body(), ai, from, renumber });
      if (ai && from > 1 && res) { // 이어서 교정: 앞 결과에 합침
        const prev = new Map(res.changes.map((c) => [c.cue, c])); for (const c of r.changes) prev.set(c.cue, c);
        r.changes = [...prev.values()].sort((a, b) => a.cue - b.cue); r.rejected = [...res.rejected, ...r.rejected.filter((x) => x.by === 'AI')];
      }
      setRes(r); setAccept(new Set(r.changes.map((c) => c.cue))); setCheck(null);
      store.toast(`바뀐 자막 ${r.changes.length}개${r.rejected.length ? ` · 받아들이지 않은 교정 ${r.rejected.length}개` : ''}`);
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  // 고른 변경만 원문에 적용: 원래 파일의 순번·타임코드·줄바꿈 방식·BOM 유지(순번 다시 매기기를 고른 경우만 순번 변경)
  const finalSrt = useMemo(() => {
    if (!res) return '';
    const p = parseSrt(text); const by = new Map(res.changes.filter((c) => accept.has(c.cue)).map((c) => [c.cue, c.to]));
    const cues = p.cues.map((c, j) => ({ ...c, text: by.has(j + 1) ? by.get(j + 1) : c.text, no: res.renumbered ? String(j + 1) : c.no }));
    return buildSrt(cues, { newline: p.newline, bom: p.bom });
  }, [res, accept, text]);
  const outName = `${(name || '자막').replace(/\.srt$/i, '')}_교정.srt`;
  const warnOf = (list, i) => (list || []).filter((x) => x.cue === i);

  if (!store.canEdit) return <div><PageHead crumb={CRUMB} title="자막(SRT) 검사·교정" /><Empty>편집 권한(담당자 이상)이 필요합니다.</Empty></div>;
  return (
    <div>
      <PageHead crumb={CRUMB} title="자막(SRT) 검사·교정" desc="기존 SRT 파일의 맞춤법·띄어쓰기·문맥을 교정합니다. 순번과 타임코드는 그대로 두고 자막 글자만 바꾸며, 바뀐 자막은 하나씩 골라 적용할 수 있습니다." />
      <PptNav />
      <div className="card card-b mb-16" data-testid="srt-input">
        <div className="row mb-8" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="btn sm">SRT 파일 고르기<input type="file" hidden accept=".srt,text/plain" data-testid="srt-file" onChange={(e) => pick(e.target.files?.[0])} /></label>
          {name && <span className="small">{name} · 글자 인코딩 {enc}{enc.startsWith('EUC') ? ' → 교정본은 UTF-8로 저장' : ''}</span>}
        </div>
        <textarea className="input" rows={8} aria-label="SRT 내용" placeholder={'1\n00:00:01,000 --> 00:00:03,500\n자막 글자'} value={text} onChange={(e) => { setText(e.target.value); setCheck(null); setRes(null); }} style={{ fontFamily: 'monospace' }} />
        <div className="row mt-8" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="small">한 줄 글자 수<input className="input sm" style={{ width: 70 }} type="number" min={8} max={40} value={opt.lineChars} onChange={(e) => setOpt({ ...opt, lineChars: Number(e.target.value) })} /></label>
          <label className="small">최대 줄 수<input className="input sm" style={{ width: 60 }} type="number" min={1} max={4} value={opt.maxLines} onChange={(e) => setOpt({ ...opt, maxLines: Number(e.target.value) })} /></label>
          <label className="small">초당 글자 수<input className="input sm" style={{ width: 60 }} type="number" min={3} max={20} value={opt.cps} onChange={(e) => setOpt({ ...opt, cps: Number(e.target.value) })} /></label>
          <span className="small muted">자막 길이·읽기 속도 기준은 사내 권장값(조정 가능)이며 공식 기준이 아닙니다.</span>
        </div>
        <label className="check small mt-8"><input type="checkbox" checked={renumber} onChange={(e) => setRenumber(e.target.checked)} /> 순번을 1부터 다시 매기기(고르지 않으면 원래 순번 유지 · 타임코드는 항상 유지)</label>
        <div className="row mt-8" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn sm" disabled={busy || !text.trim()} data-testid="srt-check" onClick={runCheck}>검사(형식·길이·읽기 속도)</button>
          <button className="btn sm" disabled={busy || !text.trim()} data-testid="srt-rule" onClick={() => correct(false)}>규칙 정리(공백·문장부호)</button>
          <button className="btn sm primary" disabled={busy || !text.trim() || !cfg?.ai?.ok} data-testid="srt-ai" onClick={() => correct(true)}>AI 맞춤법·문맥 교정</button>
        </div>
        {cfg && !cfg.ai?.ok && <div className="small muted mt-8" data-testid="srt-ai-off">AI 교정 사용 불가: {cfg.ai?.reason || 'AI 미연동'} — 규칙 정리·검사는 사용할 수 있습니다.</div>}
      </div>

      {check && <div className="card card-b mb-16" data-testid="srt-check-result">
        <div className="mb-8"><b>검사 결과</b> · 자막 {check.cues.length}개 · 형식 오류 {check.errors.length} · 길이·속도 경고 {check.checks.length} · 표기 확인 후보 {check.hints.length} · 줄바꿈 {check.newline}{check.bom ? ' · BOM 있음' : ''}</div>
        {check.errors.map((x, i) => <div key={`e${i}`} className="small" style={{ color: '#b42318' }}>✕ {x.cue}번째 자막: {x.msg}</div>)}
        <div className="table-wrap mt-8" style={{ maxHeight: 420, overflow: 'auto' }}><table className="tbl compact"><thead><tr><th>순번</th><th>시간</th><th>자막</th><th>경고·확인 후보</th></tr></thead><tbody>
          {check.cues.map((c) => <tr key={c.i}><td>{c.no || '-'}</td><td className="small" style={{ whiteSpace: 'nowrap' }}>{c.time}</td><td style={{ whiteSpace: 'pre-line' }}>{c.text}</td>
            <td className="small">{warnOf(check.checks, c.i).map((x, k) => <div key={k}>⚠ {x.kind}: {x.msg}</div>)}{warnOf(check.hints, c.i).map((x, k) => <div key={`h${k}`}>표기 확인: '{x.from}' → '{x.to}'?</div>)}</td></tr>)}
        </tbody></table></div>
      </div>}

      {res && <div className="card card-b mb-16" data-testid="srt-result">
        <div className="row between mb-8" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div><b>교정 결과</b> · 바뀐 자막 {res.changes.length}개(적용 {accept.size}) · 받아들이지 않은 교정 {res.rejected.length}개 · <Badge cls="green">{res.note}</Badge></div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn xs" onClick={() => setAccept(new Set(res.changes.map((c) => c.cue)))}>모두 적용</button>
            <button className="btn xs" onClick={() => setAccept(new Set())}>모두 빼기</button>
            <button className="btn sm primary" data-testid="srt-download" onClick={() => saveAs(finalSrt, outName)}>교정본 내려받기(.srt)</button>
          </div>
        </div>
        {res.ai?.next && <div className="notice mb-8">AI는 한 번에 {res.ai.from}~{res.ai.to}번 자막까지 교정했습니다(전체 {res.ai.total}개). <button className="btn xs" disabled={busy} onClick={() => correct(true, res.ai.next)}>{res.ai.next}번부터 이어서 AI 교정</button></div>}
        {!res.changes.length ? <Empty>바꿀 자막이 없습니다.</Empty> : <div className="table-wrap" style={{ maxHeight: 460, overflow: 'auto' }}><table className="tbl compact"><thead><tr><th>적용</th><th>순번</th><th>시간(유지)</th><th>원문</th><th>교정</th><th>방식</th></tr></thead><tbody>
          {res.changes.map((c) => { const o = res.original[c.cue - 1]; return <tr key={c.cue} data-testid={`srt-change-${c.cue}`}><td><input type="checkbox" aria-label={`${c.cue}번째 자막 교정 적용`} checked={accept.has(c.cue)} onChange={(e) => { const n = new Set(accept); e.target.checked ? n.add(c.cue) : n.delete(c.cue); setAccept(n); }} /></td>
            <td>{o.no || '-'}</td><td className="small" style={{ whiteSpace: 'nowrap' }}>{o.time}</td><td style={{ whiteSpace: 'pre-line' }}>{c.from}</td><td style={{ whiteSpace: 'pre-line', background: '#eef6ee' }}>{c.to}</td><td className="small">{c.by === '규칙' ? '규칙' : <Badge cls="orange">{c.by}</Badge>}</td></tr>; })}
        </tbody></table></div>}
        {res.rejected.length > 0 && <div className="mt-8 small"><b>받아들이지 않은 교정</b>(원문 유지){res.rejected.map((x, i) => <div key={i}>· {x.cue}번째 자막 — {x.reason}: {x.text}</div>)}</div>}
        {res.checks?.length > 0 && <div className="mt-8 small muted">교정 후에도 남은 길이·속도 경고 {res.checks.length}개(표시 시간·줄 나눔은 직접 조정).</div>}
      </div>}
    </div>
  );
}
