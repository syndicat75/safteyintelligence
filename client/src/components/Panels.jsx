import React, { useEffect, useMemo, useState } from 'react';
import { ENTITIES, titleOf, fmtDate, fmtDateTime, bytes, recordText, matchQuery, diffTexts, entityPath } from '../util.js';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { uploadTo, storageUrl } from '../firebase.js';
import { Badge, DemoBadge, Empty, Modal, Spinner } from './ui.jsx';
import { Markdown, markdownToPlain } from './Markdown.jsx';
import { relatedBundle, BUNDLE_GROUPS } from '@shared/knowledge.js';
import { TRACK_STATUS, trackOf, followThread } from '@shared/infoTrack.js';

// ───────── 첨부파일 ─────────
async function sha256(file) {
  try { if (!crypto?.subtle || file.size > 50 * 1024 * 1024) return null; const b = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); } catch { return null; }
}
const PREVIEW = /^(application\/pdf|image\/(png|jpeg|gif|webp|bmp)|text\/plain)$/;
export function Attachments({ rec }) {
  const store = useStore();
  const files = store.filesOf(rec.id);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState('');
  // 1) 서버가 저장 경로 발급 → 2) 브라우저가 Firebase Storage에 직접 업로드 → 3) 서버가 업로드 확인 후 등록
  async function upload(list) {
    if (!list?.length) return;
    setBusy(true);
    const arr = [...list];
    try {
      // 중복 확인용 SHA-256(브라우저에서 계산, 파일 내용은 서버로 보내지 않음)
      const hashes = [];
      for (let i = 0; i < arr.length; i++) { setProgress(`${i + 1}/${arr.length} 중복 확인 중`); hashes.push(await sha256(arr[i])); }
      const prep = await api.post('/api/files/prepare', { recordId: rec.id, files: arr.map((f, i) => ({ name: f.name, size: f.size, mime: f.type, hash: hashes[i] })) });
      const ok = []; const rejected = []; const failed = []; let failMsg = '';
      const dups = prep.files.filter((p) => p.duplicate && !p.rejected);
      const skipDup = dups.length > 0 && !(await store.confirm(`같은 내용의 파일이 이미 등록되어 있습니다.\n${dups.map((p) => `· ${p.name} → ${p.duplicate.sameRecord ? '이 자료' : p.duplicate.code || '다른 자료'}의 '${p.duplicate.name}'`).join('\n')}\n\n그래도 업로드할까요? (취소하면 중복 파일만 건너뜁니다)`, { ok: '그래도 업로드', cancel: '중복 건너뛰기' }));
      for (let i = 0; i < prep.files.length; i++) {
        const p = prep.files[i]; const file = arr[i];
        if (p.rejected) { rejected.push(`${p.name}(${p.rejected})`); continue; }
        if (p.duplicate && skipDup) { rejected.push(`${p.name}(중복 건너뜀)`); continue; }
        // 5.5-R 한 파일이 실패해도 앞서 올라간 파일은 등록하고, 실패한 파일만 다시 올리도록 알린다
        try { await uploadTo(p.path, file, (x) => setProgress(`${i + 1}/${arr.length} 업로드 중 ${Math.round(x * 100)}%`)); }
        catch (e) { failed.push(p.name); failMsg = e.message; continue; }
        ok.push({ id: p.id, path: p.path, name: file.name, mime: file.type, hash: hashes[i] });
      }
      const r = ok.length ? await api.post('/api/files/commit', { recordId: rec.id, files: ok }) : { ids: [] };
      for (const x of r.rejected || []) rejected.push(`${x.name}(${x.reason})`);
      if (failed.length) store.toast(`업로드 실패 ${failed.length}개(${failed.join(', ')}): ${failMsg}${r.ids.length ? ` 다른 ${r.ids.length}개는 등록되었습니다.` : ''}`, 'error');
      else store.toast(`${r.ids.length}개 파일이 업로드되었습니다.${rejected.length ? ` (제외: ${rejected.join(', ')})` : ''}`, rejected.length ? 'warn' : 'ok');
      await store.sync();
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); setProgress(''); }
  }
  async function open(f, inline) {
    try {
      const r = await api.get(`/api/files/${f.id}/url${inline ? '?inline=1' : ''}`);
      return r.url || (await storageUrl(r.path));
    } catch (e) { store.toast(e.message, 'error'); return null; }
  }
  async function download(f) { const u = await open(f, false); if (u) { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = f.original_name; document.body.appendChild(a); a.click(); a.remove(); } }
  async function showPreview(f) { const u = await open(f, true); if (u) setPreview({ ...f, url: u }); }
  async function remove(f) {
    if (!(await store.confirm(`'${f.original_name}' 파일을 삭제하시겠습니까?`, { danger: true, ok: '삭제' }))) return;
    try { await api.del(`/api/files/${f.id}`); await store.sync(); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div>
      {(store.canEdit || (store.isSiteUser && rec.type === 'task' && rec.data.parentTask)) && (
        <label className="card" style={{ display: 'block', padding: 18, textAlign: 'center', borderStyle: 'dashed', cursor: 'pointer', background: drag ? 'var(--primary-soft)' : undefined }}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
          <input type="file" multiple hidden onChange={(e) => upload(e.target.files)} accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.csv,.hwp,.hwpx,.png,.jpg,.jpeg,.gif,.webp,.bmp,.txt,.zip" />
          {busy ? <><Spinner /><div className="small muted">{progress}</div></> : <><b>파일을 끌어다 놓거나 클릭하여 업로드</b><div className="small muted">PDF, PPTX, DOCX, XLSX, HWP, 이미지 등 (파일당 최대 50MB)</div></>}
        </label>
      )}
      {files.length === 0 ? <Empty icon="📎">첨부파일이 없습니다.</Empty> : (
        <table className="tbl mt-16"><thead><tr><th>파일명</th><th className="hide-sm">크기</th><th className="hide-sm">등록일</th><th /></tr></thead>
          <tbody>{files.map((f) => (
            <tr key={f.id}>
              <td>{f.original_name}</td><td className="hide-sm nowrap">{bytes(f.size)}</td><td className="hide-sm nowrap">{fmtDateTime(f.uploaded_at)}</td>
              <td className="nowrap" style={{ textAlign: 'right' }}>
                {PREVIEW.test(f.mime || '') ? <button className="btn xs" onClick={() => showPreview(f)}>미리보기</button> : <span className="small muted" title="이 형식은 브라우저 미리보기를 지원하지 않습니다">미리보기 미지원</span>}{' '}
                <button className="btn xs" onClick={() => download(f)}>다운로드</button>{' '}
                {store.canEdit && <button className="btn xs danger" onClick={() => remove(f)}>삭제</button>}
              </td>
            </tr>))}</tbody></table>
      )}
      {preview && (
        <Modal title={preview.original_name} onClose={() => setPreview(null)} size="lg" footer={<button className="btn" onClick={() => download(preview)}>다운로드</button>}>
          {/^image\//.test(preview.mime) ? <img src={preview.url} alt={preview.original_name} style={{ maxWidth: '100%' }} />
            : <iframe title="미리보기" src={preview.url} style={{ width: '100%', height: '70vh', border: 0 }} />}
        </Modal>
      )}
    </div>
  );
}

// ───────── 변경 이력 ─────────
const ACTION = { create: '등록', update: '수정', delete: '삭제', restore: '복구', 'bulk-update': '일괄 변경', link: '자료 연결', file: '파일 첨부', 'file-delete': '파일 삭제' };
export function HistoryPanel({ rec }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get(`/api/records/${rec.id}/history`).then((r) => setRows(r.history)).catch(() => setRows([])); }, [rec.id, rec.updatedAt]);
  if (!rows) return <Spinner />;
  if (!rows.length) return <Empty>변경 이력이 없습니다.</Empty>;
  const label = (k) => (k === '_link' ? '연결 자료' : k === '_file' ? '첨부파일' : ENTITIES[rec.type].fields.find((f) => f.key === k)?.label || k);
  return (
    <table className="tbl"><thead><tr><th>일시</th><th>작업</th><th>사용자</th><th>변경 내용</th></tr></thead>
      <tbody>{rows.map((h) => (
        <tr key={h.id}><td className="nowrap small">{fmtDateTime(h.at)}</td><td><Badge cls={h.action === 'delete' ? 'red' : h.action === 'create' ? 'green' : 'blue'}>{ACTION[h.action] || h.action}</Badge></td><td className="nowrap">{h.user_name || '시스템'}</td>
          <td>{h.changes?.map((c, i) => <div key={i} className="small"><b>{label(c.field)}</b>: <span className="muted" style={{ textDecoration: c.from ? 'line-through' : 'none' }}>{String(c.from).slice(0, 120)}</span>{c.from ? ' → ' : ''}{String(c.to).slice(0, 200)}</div>)}</td></tr>))}</tbody></table>
  );
}

// ───────── 연결 자료 ─────────
export function LinkPicker({ rec, onClose, types }) {
  const store = useStore();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const linked = new Set(store.linkedIds(rec.id));
  const cand = useMemo(() => store.records.filter((r) => r.id !== rec.id && !['site', 'inbox', 'ai', 'industry'].includes(r.type) && (!type || r.type === type) && (!types || types.includes(r.type)) && matchQuery(recordText(r), q)).slice(0, 60), [store.records, q, type, rec.id, types]);
  async function toggle(r) {
    try {
      if (linked.has(r.id)) await api.del('/api/links', { a: rec.id, b: r.id }); else await api.post('/api/links', { a: rec.id, b: r.id });
      await store.sync([rec.id, r.id]);
    } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <Modal title="관련 자료 연결" onClose={onClose} size="lg" footer={<button className="btn primary" onClick={onClose}>완료</button>}>
      <div className="row mb-16"><input className="input grow" autoFocus placeholder="제목·내용으로 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 200 }} value={type} onChange={(e) => setType(e.target.value)}><option value="">전체 유형</option>{Object.entries(ENTITIES).filter(([k, v]) => !v.hiddenType && k !== 'site' && (!types || types.includes(k))).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
      <table className="tbl compact"><tbody>{cand.map((r) => (
        <tr key={r.id}><td style={{ width: 120 }}><span className="badge outline">{ENTITIES[r.type].label}</span></td><td><DemoBadge rec={r} /> {titleOf(r)} <span className="small muted">{r.code}</span></td>
          <td style={{ width: 90 }}><button className={`btn xs ${linked.has(r.id) ? 'danger' : 'primary'}`} onClick={() => toggle(r)}>{linked.has(r.id) ? '연결 해제' : '연결'}</button></td></tr>))}</tbody></table>
      {!cand.length && <Empty>검색 결과가 없습니다.</Empty>}
    </Modal>
  );
}

// 5-E 모니터링 추적: 상태(담당자 변경), 원문 변경 부분만, 같은 주제 후속 정보
export function TrackPanel({ rec }) {
  const store = useStore(); const t = trackOf(rec); const [busy, setBusy] = useState(false);
  const thread = useMemo(() => followThread(rec, [...store.scoped('inbox'), ...store.scoped('info')]), [rec, store.records]); // eslint-disable-line react-hooks/exhaustive-deps
  const setTrack = async (v) => { setBusy(true); try { const r = await api.patch(`/api/records/${rec.id}`, { data: { track: v } }); store.patchRecord(r.record); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  const diff = rec.data.lastDiff;
  return <div className="card card-b mb-12" data-testid="track-panel">
    <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><b>모니터링 추적</b>
      <Badge cls={t.status === '대응 필요' ? 'red' : ['종결', '관련 없음'].includes(t.status) ? '' : 'blue'}>{t.status}</Badge>
      {t.derived && <span className="small muted">(검토 상태 기준 표시 — 아직 지정 안 함)</span>}
      {store.canEdit && <select className="input sm" aria-label="모니터링 상태" disabled={busy} value={rec.data.track || ''} onChange={(e) => setTrack(e.target.value)}>
        <option value="">상태 지정…</option>{TRACK_STATUS.map((x) => <option key={x}>{x}</option>)}</select>}
    </div>
    <RelationNote rec={rec} />
    {rec.data.changeCount > 0 && <div className="mt-8 small" data-testid="track-diff"><b>원문 변경 {rec.data.changeCount}회</b>{rec.data.lastChangedAt && ` · 마지막 ${fmtDateTime(rec.data.lastChangedAt)}`}
      {rec.data.changeImportant && <span className="ml-4"><Badge cls="red">중요 변경</Badge></span>}{rec.data.changeNote && <div className="mt-4">{rec.data.changeNote}</div>}
      {rec.data.lastAttAdded?.length > 0 && <div className="mt-4">신규 첨부: {rec.data.lastAttAdded.join(', ')}</div>}
      {diff && (diff.added?.length || diff.removed?.length) ? <ul className="plain mt-4">{(diff.added || []).map((x, i) => <li key={`a${i}`} style={{ color: 'var(--ok, #157347)' }}>+ {x}</li>)}{(diff.removed || []).map((x, i) => <li key={`r${i}`} className="muted" style={{ textDecoration: 'line-through' }}>− {x}</li>)}</ul>
        : <div className="muted">요약 문장 차이는 기록되지 않았습니다(첨부·수정일 등 다른 부분 변경이거나 5단계 이전 변경). 전체 내역은 변경이력 탭에서 확인하세요.</div>}</div>}
    <div className="mt-8 small"><b>같은 주제 정보 흐름</b> <span className="muted">(제목 공통어 기준, 날짜순)</span>
      {thread.length ? <ul className="plain mt-4">{thread.map((x) => <li key={x.rec.id}>{x.date} <a href={entityPath(x.rec)} onClick={(e) => { e.preventDefault(); navigate(entityPath(x.rec)); }}>{x.rec.code} {titleOf(x.rec)}</a>{x.after && <Badge cls="orange">후속</Badge>} <span className="muted">공통어 {x.common.join(', ')}</span></li>)}</ul>
        : <div className="muted">같은 주제로 보이는 다른 수집 정보가 없습니다.</div>}</div>
  </div>;
}

// 5.5-E 수집 시 정정·후속·다른 수집처 중복 후보(제목 규칙 판정 — 후보일 뿐 원래 자료는 바꾸지 않음)
const REL_TEXT = { correction: ['red', '정정 보도', '이전 보도를 바로잡는 자료로 보입니다. 원래 자료'], followup: ['blue', '후속 보도', '같은 사안의 후속 자료로 보입니다. 선행 자료'], duplicate: ['orange', '중복 후보', '다른 수집처의 같은 내용 자료로 보입니다. 먼저 수집된 자료'] };
export function RelationNote({ rec }) {
  const store = useStore(); const d = rec.data;
  const go = (id) => (e) => { e.preventDefault(); const r = store.get(id); navigate(r ? entityPath(r) : `/inbox/${id}`); };
  const rel = d.relKind && REL_TEXT[d.relKind];
  const fixed = d.correctedBy ? store.get(d.correctedBy) : null;
  if (!rel && !d.correctedBy) return null;
  return <div className="mt-8 small" data-testid="relation-note">
    {rel && <div><Badge cls={rel[0]}>{rel[1]}</Badge> {rel[2]}{d.relTo ? <>: <a href={`/inbox/${d.relTo}`} onClick={go(d.relTo)}>{store.get(d.relTo) ? `${store.get(d.relTo).code} ${titleOf(store.get(d.relTo))}` : `#${d.relTo}`}</a></> : ' — 대상 자료를 찾지 못했습니다(원문 확인).'} <span className="muted">(제목 비교 규칙 판정)</span></div>}
    {d.correctedBy && <div className="mt-4"><Badge cls="red">정정 보도 있음</Badge> 이 자료를 바로잡는 정정 자료가 수집됐습니다: <a href={`/inbox/${d.correctedBy}`} onClick={go(d.correctedBy)}>{fixed ? `${fixed.code} ${titleOf(fixed)}` : `#${d.correctedBy}`}</a></div>}
  </div>;
}

// 5-D 관련 자료 제안(규칙 기반, 이유 표시). 연결은 담당자가 눌러야 하고, 관리자는 제안을 숨길 수 있다.
export function RelatedSuggest({ rec }) {
  const store = useStore(); const [busy, setBusy] = useState(false);
  const linked = new Set(store.linked(rec.id).map((r) => r.id));
  const pool = useMemo(() => BUNDLE_GROUPS.flatMap(([, , ts]) => ts).flatMap((t) => store.scoped(t)), [store.records]); // eslint-disable-line react-hooks/exhaustive-deps
  const b = useMemo(() => relatedBundle(rec, pool, linked), [rec, pool, linked.size]); // eslint-disable-line react-hooks/exhaustive-deps
  const doLink = async (r) => { setBusy(true); try { await api.post('/api/links', { a: rec.id, b: r.id }); await store.sync([rec.id, r.id]); store.toast('연결했습니다.'); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  const hide = async (r, show = false) => { setBusy(true); try { await api.post(`/api/records/${rec.id}/related-hide`, { targetId: r.id, show }); await store.sync([rec.id]); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  return <div className="mt-16" data-testid="related-suggest">
    <div className="row" style={{ gap: 6, alignItems: 'center' }}><b>관련 자료 제안</b><Badge>{b.total}</Badge><span className="small muted">같은 법령·제목 공통어·같은 공정/설비·같은 사업장 규칙으로 찾은 후보입니다(자동 연결 안 함, AI 호출 없음).</span></div>
    {!b.total ? <p className="small muted">제안할 자료가 없습니다.</p> : b.groups.map((g) => <div key={g.key} className="mt-8"><div className="small"><b>{g.label}</b></div>
      <ul className="plain">{g.items.map(({ rec: r, reasons }) => <li key={r.id} className="small mb-4">
        <a href={entityPath(r)} onClick={(e) => { e.preventDefault(); navigate(entityPath(r)); }}>{r.code} {titleOf(r)}</a> <span className="muted">— {reasons.join(' · ')}</span>
        {store.canEdit && <button className="btn xs ml-4" disabled={busy} onClick={() => doLink(r)}>연결</button>}
        {store.isAdmin && <button className="btn xs ghost ml-4" disabled={busy} onClick={() => hide(r)} title="이 자료에서 이 제안을 다시 보이지 않게 합니다(관리자, 이력 기록)">제안 숨김</button>}
      </li>)}</ul></div>)}
    {store.isAdmin && b.hiddenCount > 0 && <p className="small muted">숨긴 제안 {b.hiddenCount}건 — <button className="btn xs ghost" disabled={busy} onClick={async () => { for (const id of rec.data.relatedHidden || []) { const r = store.get(id); if (r) await hide(r, true); } }}>모두 다시 표시</button></p>}
  </div>;
}

export function LinkedList({ rec, type, emptyText, compact }) {
  const store = useStore();
  const items = store.linked(rec.id, type).filter((r) => r.type !== 'ai');
  async function unlinkOne(r) {
    if (!(await store.confirm(`'${titleOf(r)}'과(와)의 연결을 해제하시겠습니까? (자료 자체는 삭제되지 않습니다)`))) return;
    try { await api.del('/api/links', { a: rec.id, b: r.id }); await store.sync([rec.id, r.id]); } catch (e) { store.toast(e.message, 'error'); }
  }
  if (!items.length) return <Empty icon="🔗">{emptyText || '연결된 자료가 없습니다.'}</Empty>;
  return (
    <table className="tbl"><tbody>{items.sort((a, b) => a.type.localeCompare(b.type)).map((r) => (
      <tr key={r.id}>
        {!type && <td style={{ width: 130 }}><span className="badge outline">{ENTITIES[r.type].label}</span></td>}
        <td><a href={entityPath(r)} onClick={(e) => { e.preventDefault(); navigate(entityPath(r)); }}><DemoBadge rec={r} /> {titleOf(r)}</a><div className="small muted">{r.code}</div></td>
        <td className="nowrap">{(r.data.status || r.data.reviewStatus) && <Badge v={r.data.status || r.data.reviewStatus} />} {r.data.dueAt && <span className="small muted">~{fmtDate(r.data.dueAt)}</span>}</td>
        {!compact && store.canEdit && <td style={{ width: 80 }}><button className="btn xs ghost" onClick={() => unlinkOne(r)}>연결 해제</button></td>}
      </tr>))}</tbody></table>
  );
}

// ───────── 개정 전후 비교 ─────────
export function DiffView({ before, after, labels = ['개정 전', '개정 후'] }) {
  const [onlyChanged, setOnlyChanged] = useState(false);
  const { rows, stats } = useMemo(() => diffTexts(before, after), [before, after]);
  const Parts = ({ parts, side }) => parts.map((p, i) => (p.kind === 'same' ? <span key={i}>{p.text}</span> : side === 'l' ? <del key={i}>{p.text}</del> : <ins key={i}>{p.text}</ins>));
  const shown = [];
  let skipped = 0;
  rows.forEach((r, i) => {
    if (onlyChanged && r.kind === 'same') { skipped++; return; }
    if (skipped) { shown.push(<div key={`s${i}`} className="diff-skip">… 동일 내용 {skipped}줄 생략 …</div>); skipped = 0; }
    const L = r.kind === 'add' ? 'empty' : r.kind === 'same' ? '' : r.kind;
    const R = r.kind === 'del' ? 'empty' : r.kind === 'same' ? '' : r.kind;
    shown.push(<div key={`l${i}`} className={`diff-c ${L}`}>{r.kind === 'mod' ? <Parts parts={r.leftParts} side="l" /> : r.left}</div>);
    shown.push(<div key={`r${i}`} className={`diff-c r ${R}`}>{r.kind === 'mod' ? <Parts parts={r.rightParts} side="r" /> : r.right}</div>);
  });
  if (skipped) shown.push(<div key="send" className="diff-skip">… 동일 내용 {skipped}줄 생략 …</div>);
  return (
    <div>
      <div className="row between mb-8">
        <div className="diff-legend"><span><i style={{ background: 'var(--red-soft)' }} />삭제</span><span><i style={{ background: 'var(--green-soft)' }} />추가</span><span><i style={{ background: 'var(--yellow-soft)' }} />변경</span><span><i />동일</span></div>
        <div className="row"><span className="small muted">변경 {stats.mod} · 삭제 {stats.del} · 추가 {stats.add} · 동일 {stats.same}</span>
          <div className="btn-group"><button className={`btn xs ${!onlyChanged ? 'on' : ''}`} onClick={() => setOnlyChanged(false)}>전체 내용</button><button className={`btn xs ${onlyChanged ? 'on' : ''}`} onClick={() => setOnlyChanged(true)}>변경 부분만</button></div></div>
      </div>
      {!before && !after ? <Empty>개정 전·후 내용이 입력되지 않았습니다.</Empty> : (
        <div className="diff"><div className="diff-h">{labels[0]}</div><div className="diff-h">{labels[1]}</div>{shown}</div>
      )}
    </div>
  );
}

// ───────── AI 분석 ─────────
export function AiPanel({ rec, tasks }) {
  const store = useStore();
  const ai = store.boot.ai;
  const [task, setTask] = useState(tasks[0]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const results = store.linked(rec.id, 'ai').sort((a, b) => b.id - a.id);
  async function run() {
    setBusy(true);
    try {
      const r = await api.post('/api/ai/run', { task, recordId: rec.id, question });
      store.patchRecord(r.record); await store.sync([rec.id, r.record.id]);
      store.toast(r.truncated ? 'AI 분석 초안이 생성되었습니다(길이 제한으로 일부 잘림).' : 'AI 분석 초안이 생성되었습니다. 검토 후 확정하세요.', r.truncated ? 'warn' : 'ok');
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }
  return (
    <div className="col gap-16">
      {!ai.enabled ? (
        <div className="notice warn"><div><b>AI 분석 기능이 연동되지 않았습니다.</b><br />관리자가 Vercel 환경변수 <span className="mono">GEMINI_API_KEY</span>를 설정하면 요약·법적 의무 추출·적용성 분석 등 AI 보조 분석을 사용할 수 있습니다. 현재 화면의 어떤 내용도 AI가 생성한 것이 아닙니다.</div></div>
      ) : (
        <div className="ai-box">
          <div className="row"><span className="badge ai">AI 보조 분석</span><span className="small muted">모델: {ai.model} · 결과는 초안이며 담당자 검토 후 확정해야 합니다. 등록된 자료 내용만 근거로 사용합니다.</span></div>
          <div className="row mt-8">
            <select className="input" style={{ maxWidth: 260 }} value={task} onChange={(e) => setTask(e.target.value)}>{tasks.map((t) => <option key={t} value={t}>{store.boot.aiTasks[t]}</option>)}</select>
            <input className="input grow" placeholder="추가 요청사항(선택)" value={question} onChange={(e) => setQuestion(e.target.value)} />
            <button className="btn primary" disabled={busy || !store.canEdit} onClick={run}>{busy ? 'AI 분석 중…' : '분석 실행'}</button>
          </div>
        </div>
      )}
      {results.map((r) => <AiResult key={r.id} rec={r} target={rec} />)}
      {ai.enabled && !results.length && <Empty icon="🤖">아직 실행한 AI 분석이 없습니다.</Empty>}
    </div>
  );
}

export function AiResult({ rec, target }) {
  const store = useStore();
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(rec.data.output);
  const [applyField, setApplyField] = useState('');
  const textFields = target ? ENTITIES[target.type].fields.filter((f) => f.type === 'textarea') : [];
  // 근거 관리번호 클릭 → 해당 자료로 이동 (삭제되었거나 없는 번호는 안내)
  const openCite = (code) => {
    const r = store.records.find((x) => x.code === code);
    if (r) navigate(entityPath(r)); else store.toast(`${code} 자료를 찾을 수 없습니다. (삭제되었거나 등록되지 않은 번호)`, 'warn');
  };
  async function save(status) {
    try {
      const r = await api.patch(`/api/records/${rec.id}`, { data: { output: text, status } });
      store.patchRecord(r.record);
      if (status === '확정' && applyField && target) {
        const cur = target.data[applyField] || '';
        const r2 = await api.patch(`/api/records/${target.id}`, { data: { [applyField]: (cur ? cur + '\n\n' : '') + `[AI 보조 분석 검토 반영 ${fmtDate(new Date().toISOString())}]\n` + markdownToPlain(text) } });
        store.patchRecord(r2.record);
      }
      store.toast(status === '확정' ? '검토 완료로 확정되었습니다.' : status === '폐기' ? '폐기 처리되었습니다.' : '저장되었습니다.');
      setEdit(false);
    } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div className="ai-box" style={{ opacity: rec.data.status === '폐기' ? 0.6 : 1 }}>
      <div className="row between">
        <div className="row"><span className="badge ai">AI 생성</span><Badge v={rec.data.status} /><b>{rec.data.title}</b></div>
        <span className="small muted">{fmtDateTime(rec.createdAt)} · {rec.data.model}</span>
      </div>
      {rec.data.basis && <div className="small muted mt-8">근거 자료: {rec.data.basis}</div>}
      {edit ? <textarea className="input mt-8" rows={14} value={text} onChange={(e) => setText(e.target.value)} /> : <div className="out"><Markdown text={rec.data.output} onCite={openCite} /></div>}
      {store.canEdit && rec.data.status !== '폐기' && (
        <div className="row mt-8">
          {edit ? <button className="btn sm" onClick={() => save(rec.data.status)}>편집 저장</button> : <button className="btn sm" onClick={() => setEdit(true)}>편집</button>}
          {rec.data.status === '검토 대기' && <>
            {textFields.length > 0 && <select className="input sm" style={{ width: 200 }} value={applyField} onChange={(e) => setApplyField(e.target.value)}><option value="">확정 시 본문 반영 안 함</option>{textFields.map((f) => <option key={f.key} value={f.key}>'{f.label}'에 추가</option>)}</select>}
            <button className="btn sm primary" onClick={() => save('확정')}>검토 완료·확정</button>
            <button className="btn sm danger" onClick={() => save('폐기')}>폐기</button>
          </>}
        </div>
      )}
    </div>
  );
}
