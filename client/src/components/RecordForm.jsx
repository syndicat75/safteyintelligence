import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ENTITIES, OPT, titleOf, kstToday } from '../util.js';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { Modal, MultiPick, TagInput, Badge } from './ui.jsx';

// 스키마 기반 등록·수정 폼 (임시 저장, 중복 감지, 관련 자료 자동 연결 지원)
export function FormHost() {
  const { form, closeForm } = useStore();
  if (!form) return null;
  return <RecordForm key={(form.record?.id || 'new') + form.type} {...form} onClose={closeForm} />;
}

function defaultsFor(type) {
  const d = {};
  for (const f of ENTITIES[type].fields) {
    if (f.default !== undefined) d[f.key] = f.default === '@today' ? kstToday() : f.default;
    else if (['multi', 'tags', 'taxonomy', 'subtasks', 'checkitems', 'mref', 'sites', 'users'].includes(f.type)) d[f.key] = [];
    else if (f.type === 'bool') d[f.key] = false;
    else d[f.key] = '';
  }
  return d;
}

export function FieldInput({ f, value, onChange, data, store }) {
  const opts = typeof f.options === 'string' ? OPT[f.options] : f.options;
  switch (f.type) {
    case 'textarea': return <textarea className="input" rows={f.rows || 4} value={value || ''} onChange={(e) => onChange(e.target.value)} />;
    case 'select': {
      const list = f.optionsBy ? (OPT[f.optionsMap][data[f.optionsBy]] || []) : opts;
      return <select className="input" value={value || ''} onChange={(e) => onChange(e.target.value)}><option value="">선택</option>{list.map((o) => <option key={o}>{o}</option>)}{value && !list.includes(value) && <option>{value}</option>}</select>;
    }
    case 'multi': return <MultiPick options={opts} value={value || []} onChange={onChange} />;
    case 'tags': return <TagInput value={value || []} onChange={onChange} />;
    case 'taxonomy': {
      const inds = (data.industries?.length ? data.industries : Object.keys(store.taxonomy));
      const list = [...new Set(inds.flatMap((i) => store.taxonomy[i] || []))];
      return <div><MultiPick options={list} value={value || []} onChange={onChange} />{(value || []).filter((v) => !list.includes(v)).length > 0 && <div className="help">기타: {(value || []).filter((v) => !list.includes(v)).join(', ')}</div>}<div className="help">업종을 선택하면 해당 업종의 공정·설비 분류가 표시됩니다. 분류는 환경설정에서 관리합니다.</div></div>;
    }
    case 'date': return <input type="date" className="input" value={value || ''} onChange={(e) => onChange(e.target.value)} />;
    case 'number': return <input type="number" className="input" value={value ?? ''} min={f.min} max={f.max} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />;
    case 'url': return <input type="url" className="input" placeholder="https://" value={value || ''} onChange={(e) => onChange(e.target.value)} />;
    case 'bool': return <label className="check" style={{ minHeight: 36 }}><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> 예</label>;
    case 'user': return <select className="input" value={value || ''} onChange={(e) => onChange(e.target.value || '')}><option value="">선택</option>{store.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>;
    case 'site': return <select className="input" value={value || ''} onChange={(e) => onChange(e.target.value)}><option value="">선택 안 함</option>{store.sites.map((s) => <option key={s.id} value={s.id}>{s.data.name}</option>)}</select>;
    case 'source': return <><input className="input" list="dl-sources" value={value || ''} onChange={(e) => onChange(e.target.value)} /><datalist id="dl-sources">{store.list('source').map((s) => <option key={s.id} value={s.data.name} />)}</datalist></>;
    case 'ref': return <select className="input" value={value || ''} onChange={(e) => onChange(e.target.value || '')}><option value="">선택 안 함</option>{store.list(f.refType).filter((r) => !(r.type === 'checklist' && r.data.isTemplate)).map((r) => <option key={r.id} value={r.id}>{r.demo ? '[DEMO] ' : ''}{titleOf(r)}</option>)}</select>;
    case 'subtasks': return <SubtaskEditor value={value || []} onChange={onChange} />;
    case 'mref': {
      const list = store.list(f.refType).filter((r) => r.data.active !== false).map((r) => r.data.name).sort((a, b) => a.localeCompare(b, 'ko'));
      const missing = (value || []).filter((v) => !list.includes(v));
      return <div>{list.length ? <MultiPick options={[...list, ...missing]} value={value || []} onChange={onChange} /> : <div className="help">등록된 {ENTITIES[f.refType].label} 기준정보가 없습니다. 먼저 '당사 안전보건 기준정보'에서 등록하세요.</div>}</div>;
    }
    case 'sites': {
      const sites = store.list('site');
      const byId = new Map(sites.map((s) => [String(s.id), s.data.name]));
      return sites.length ? <MultiPick options={sites.map((s) => s.data.name)} value={(value || []).map((id) => byId.get(String(id))).filter(Boolean)} onChange={(names) => onChange(names.map((n) => sites.find((s) => s.data.name === n)?.id).filter(Boolean))} /> : <div className="help">등록된 사업장이 없습니다.</div>;
    }
    case 'users': {
      const us = store.users.filter((u) => u.active);
      return us.length ? <MultiPick options={us.map((u) => u.name)} value={(value || []).map((id) => us.find((u) => u.id === id)?.name || id)} onChange={(names) => onChange(names.map((n) => us.find((u) => u.name === n)?.id || n))} /> : <div className="help">선택할 수 있는 사용자가 없습니다(관리자만 사용자 목록을 볼 수 있습니다).</div>;
    }
    default: return <input className="input" value={value || ''} onChange={(e) => onChange(e.target.value)} />;
  }
}

export function SubtaskEditor({ value, onChange }) {
  const [t, setT] = useState('');
  return (
    <div className="col" style={{ gap: 6 }}>
      {value.map((s, i) => (
        <div className="row nowrap" key={i}>
          <input type="checkbox" checked={s.done} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} aria-label="완료" />
          <input className="input sm grow" value={s.text} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
          <button type="button" className="btn xs ghost" onClick={() => onChange(value.filter((_, j) => j !== i))}>삭제</button>
        </div>
      ))}
      <div className="row nowrap"><input className="input sm grow" placeholder="세부 업무 입력 후 Enter" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (t.trim()) { onChange([...value, { text: t.trim(), done: false }]); setT(''); } } }} />
        <button type="button" className="btn sm" onClick={() => { if (t.trim()) { onChange([...value, { text: t.trim(), done: false }]); setT(''); } }}>추가</button></div>
    </div>
  );
}

function RecordForm({ type, record, defaults = {}, links = [], onClose, onSaved, title, goAfter = true }) {
  const store = useStore();
  const ent = ENTITIES[type];
  const draftKey = `si:draft:${type}:${record?.id || 'new'}`;
  const initial = useMemo(() => ({ ...defaultsFor(type), ...(record ? record.data : defaults) }), []); // eslint-disable-line
  const [data, setData] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dups, setDups] = useState(null);
  const [draft, setDraft] = useState(() => { try { return JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch { return null; } });
  const [urlInfo, setUrlInfo] = useState('');
  const dirty = useRef(false);

  // 자동 임시 저장 (3초 간격, 브라우저 저장소)
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => localStorage.setItem(draftKey, JSON.stringify({ data, at: new Date().toISOString() })), 1500);
    return () => clearTimeout(t);
  }, [data, draftKey]);

  // 5.5-R 저장 전에 브라우저를 닫아도 마지막 입력까지 임시 저장한다
  useEffect(() => {
    const flush = () => { if (dirty.current) localStorage.setItem(draftKey, JSON.stringify({ data, at: new Date().toISOString() })); };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [data, draftKey]);

  const set = (k, v) => { dirty.current = true; setData((d) => ({ ...d, [k]: v })); };

  const groups = useMemo(() => {
    const g = new Map();
    for (const f of ent.fields) {
      if (f.hidden) continue;
      if (f.showIf && !Object.entries(f.showIf).every(([k, v]) => data[k] === v)) continue;
      const name = f.group || '기본정보';
      if (!g.has(name)) g.set(name, []);
      g.get(name).push(f);
    }
    return [...g.entries()];
  }, [ent, data]);

  async function fetchUrl() {
    if (!data.url) return;
    setUrlInfo('원문 정보를 가져오는 중…');
    try {
      const r = await api.post('/api/fetch-url', { url: data.url });
      if (!r.ok) { setUrlInfo(`가져오기 실패: ${r.error} — 제목과 내용을 직접 입력하세요.`); return; }
      dirty.current = true;
      setData((d) => ({ ...d, title: d.title || r.title, content: d.content || r.description, sourceOrg: d.sourceOrg || r.site }));
      setUrlInfo(`원문 메타정보를 불러왔습니다: ${r.title || '(제목 없음)'} — 내용은 반드시 원문과 대조해 확인하세요.`);
    } catch (e) { setUrlInfo(e.message); }
  }

  async function save(force = false) {
    setSaving(true); setError('');
    try {
      let rec;
      if (record) rec = (await api.patch(`/api/records/${record.id}`, { data })).record;
      else rec = (await api.post('/api/records', { type, data, links, force })).record;
      store.patchRecord(rec);
      localStorage.removeItem(draftKey);
      store.toast(record ? '수정되었습니다.' : '등록되었습니다.');
      onClose();
      onSaved?.(rec);
      if (!record && goAfter && !ent.hiddenType) navigate(`/${ent.path}/${rec.id}`);
    } catch (e) {
      if (e.status === 409 && e.body?.duplicates) setDups(e.body.duplicates);
      else setError(e.message);
    } finally { setSaving(false); }
  }

  const close = async () => {
    if (dirty.current && !(await store.confirm('저장하지 않은 내용이 있습니다. 닫으시겠습니까?\n(입력 내용은 임시 저장되어 다음에 복원할 수 있습니다.)', { ok: '닫기' }))) return;
    onClose();
  };

  return (
    <Modal title={title || `${ent.label} ${record ? '수정' : '신규 등록'}`} onClose={close} size="lg"
      footer={<>
        {dirty.current && <span className="small muted" style={{ marginRight: 'auto' }}>입력 내용이 브라우저에 임시 저장됩니다.</span>}
        <button className="btn" onClick={close}>취소</button>
        <button className="btn primary" disabled={saving} onClick={() => save(false)}>{saving ? '저장 중…' : '저장'}</button>
      </>}>
      {draft && (
        <div className="notice warn mb-16"><div className="grow">임시 저장된 입력 내용이 있습니다 ({new Date(draft.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}).</div>
          <button className="btn sm" onClick={() => { dirty.current = true; setData({ ...data, ...draft.data }); setDraft(null); }}>복원</button>
          <button className="btn sm ghost" onClick={() => { localStorage.removeItem(draftKey); setDraft(null); }}>삭제</button></div>
      )}
      {links.length > 0 && <div className="notice info mb-16">저장 시 다음 자료와 자동 연결됩니다: {links.map((id) => store.get(id)).filter(Boolean).map((r) => titleOf(r)).join(', ')}</div>}
      {error && <div className="notice danger mb-16">{error}</div>}
      {dups && (
        <div className="notice warn mb-16" style={{ display: 'block' }}>
          <b>중복 가능성이 있는 자료가 이미 등록되어 있습니다.</b>
          <ul style={{ margin: '6px 0', paddingLeft: 18 }}>{dups.map((d) => <li key={d.id}><a href={`/${ent.path}/${d.id}`} target="_blank" rel="noreferrer">{d.code} {d.title}</a> <Badge v={d.reason} cls="orange" /></li>)}</ul>
          <div className="row"><button className="btn sm primary" onClick={() => save(true)}>중복이 아님 — 그대로 등록</button><button className="btn sm" onClick={() => setDups(null)}>입력 계속</button></div>
        </div>
      )}
      {groups.map(([g, fields]) => (
        <div className="form-section" key={g}>
          <h3>{g}</h3>
          <div className="form-grid">
            {fields.map((f) => (
              <div key={f.key} className={f.wide || ['multi', 'taxonomy', 'tags', 'textarea', 'subtasks'].includes(f.type) ? 'wide' : ''}>
                <label className="label">{f.label}{f.required && <span className="req">*</span>}</label>
                {f.key === 'url' && type === 'info' ? (
                  <div className="row nowrap"><div className="grow"><FieldInput f={f} value={data[f.key]} data={data} store={store} onChange={(v) => set(f.key, v)} /></div><button type="button" className="btn" onClick={fetchUrl} disabled={!data.url}>URL 정보 가져오기</button></div>
                ) : <FieldInput f={f} value={data[f.key]} data={data} store={store} onChange={(v) => set(f.key, v)} />}
                {f.key === 'url' && urlInfo && <div className="help">{urlInfo}</div>}
                {f.help && <div className="help">{f.help}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </Modal>
  );
}
