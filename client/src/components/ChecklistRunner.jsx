import React, { useEffect, useRef, useState } from 'react';
import { OPT, checklistRate, kstToday, statusClass } from '../util.js';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { Progress, Empty } from './ui.jsx';

const newItem = () => ({ id: Math.random().toString(36).slice(2, 10), name: '', criteria: '', basis: '', refs: '', result: '미확인', evidence: '', fix: '', done: false, checkedAt: '', memo: '', reviewFlag: false });

// 체크리스트 항목 점검 화면 (자동 저장)
export default function ChecklistRunner({ rec }) {
  const store = useStore();
  const [items, setItems] = useState(rec.data.items || []);
  const [open, setOpen] = useState(() => new Set());
  const [saving, setSaving] = useState('');
  const timer = useRef(null);
  const first = useRef(true);
  useEffect(() => { setItems(rec.data.items || []); }, [rec.id]); // eslint-disable-line

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSaving('저장 대기…');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try { const r = await api.patch(`/api/records/${rec.id}`, { data: { items } }); store.patchRecord(r.record); setSaving('자동 저장됨'); } catch (e) { setSaving('저장 실패: ' + e.message); }
    }, 700);
    return () => clearTimeout(timer.current);
  }, [items]); // eslint-disable-line

  const upd = (id, patch) => setItems((arr) => arr.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const rate = checklistRate(items);
  const counts = OPT.checkResult.map((r) => [r, items.filter((i) => i.result === r).length]);
  const ro = !store.canEdit;

  return (
    <div>
      <div className="card card-b mb-16">
        <div className="row between">
          <div className="grow" style={{ minWidth: 220 }}>
            <div className="small muted">완료율 (해당 없음 {items.filter((i) => i.result === '해당 없음').length}건은 산정 제외)</div>
            <Progress value={rate ?? 0} cls={rate === 100 ? 'green' : ''} />
          </div>
          <div className="row small">{counts.map(([r, n]) => <span key={r} className={`badge ${statusClass(r)}`}>{r} {n}</span>)}</div>
        </div>
        {items.some((i) => i.reviewFlag) && <div className="notice warn mt-8">법령 또는 심사기준 변경으로 '검토 필요' 표시된 항목이 {items.filter((i) => i.reviewFlag).length}건 있습니다.</div>}
        <div className="small muted mt-8">{saving}</div>
      </div>
      {!items.length && <Empty>점검 항목이 없습니다. 아래에서 항목을 추가하세요.</Empty>}
      {items.map((it, idx) => {
        const isOpen = open.has(it.id);
        return (
          <div key={it.id} className={`ck-item ${it.done ? 'done' : ''} ${it.reviewFlag ? 'flag' : ''}`}>
            <div className="ck-head">
              <input type="checkbox" style={{ width: 20, height: 20, marginTop: 2 }} checked={it.done} disabled={ro || it.result === '해당 없음'} aria-label="완료"
                onChange={(e) => upd(it.id, { done: e.target.checked, checkedAt: e.target.checked ? (it.checkedAt || kstToday()) : it.checkedAt })} />
              <div className="name">
                {ro ? <span>{idx + 1}. {it.name}</span> : <input className="input sm" value={it.name} placeholder="항목명" onChange={(e) => upd(it.id, { name: e.target.value })} />}
                {it.criteria && !isOpen && <div className="small muted mt-8">기준: {it.criteria}</div>}
              </div>
              <button className="btn xs ghost" onClick={() => setOpen((s) => { const n = new Set(s); n.has(it.id) ? n.delete(it.id) : n.add(it.id); return n; })}>{isOpen ? '접기' : '상세'}</button>
            </div>
            <div className="ck-result mt-8">
              {OPT.checkResult.map((r) => <button key={r} disabled={ro} className={`${it.result === r ? 'on ' + statusClass(r) : ''}`} onClick={() => upd(it.id, { result: r, done: r === '해당 없음' ? false : it.done })}>{r}</button>)}
              {it.reviewFlag && <span className="badge orange">검토 필요</span>}
              {it.checkedAt && <span className="small muted">확인일 {it.checkedAt}</span>}
            </div>
            {isOpen && (
              <div className="ck-body">
                {[['criteria', '세부 확인 기준'], ['basis', '법적 근거'], ['refs', '관련 자료'], ['evidence', '증빙자료'], ['fix', '보완사항'], ['memo', '메모']].map(([k, l]) => (
                  <div key={k}><label className="label">{l}</label><textarea className="input" rows={2} readOnly={ro} value={it[k] || ''} onChange={(e) => upd(it.id, { [k]: e.target.value })} /></div>
                ))}
                <div><label className="label">확인일</label><input type="date" className="input" readOnly={ro} value={it.checkedAt || ''} onChange={(e) => upd(it.id, { checkedAt: e.target.value })} /></div>
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  <label className="check"><input type="checkbox" disabled={ro} checked={it.reviewFlag} onChange={(e) => upd(it.id, { reviewFlag: e.target.checked })} /> 기준 변경 — 검토 필요</label>
                  {!ro && <>
                    <button className="btn xs" disabled={idx === 0} onClick={() => setItems((a) => { const b = [...a]; [b[idx - 1], b[idx]] = [b[idx], b[idx - 1]]; return b; })}>▲</button>
                    <button className="btn xs" disabled={idx === items.length - 1} onClick={() => setItems((a) => { const b = [...a]; [b[idx + 1], b[idx]] = [b[idx], b[idx + 1]]; return b; })}>▼</button>
                    <button className="btn xs danger" onClick={async () => { if (await store.confirm('이 항목을 삭제하시겠습니까?', { danger: true })) setItems((a) => a.filter((x) => x.id !== it.id)); }}>항목 삭제</button>
                  </>}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {!ro && <div className="row mt-8"><button className="btn" onClick={() => { const n = newItem(); setItems((a) => [...a, n]); setOpen((s) => new Set(s).add(n.id)); }}>+ 항목 추가</button>
        {items.some((i) => i.reviewFlag) && <button className="btn ghost" onClick={() => setItems((a) => a.map((i) => ({ ...i, reviewFlag: false })))}>검토 필요 표시 모두 해제</button>}</div>}
    </div>
  );
}
