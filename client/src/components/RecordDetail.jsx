import { SiteHoldings, SiteLegal, SiteRelated, SiteReview, SiteImpacts, MasterRelations } from '../pages/Base.jsx';
import React, { useEffect, useState } from 'react';
import ImpactPanel from './ImpactPanel.jsx';
import { LawReviewPanel, IncidentUsePanel } from './ReviewPanels.jsx';
import TaskFlow from './TaskFlow.jsx';
import TaskFollowPanel from './TaskFollowPanel.jsx';
import { ENTITIES, OPT, titleOf, fmtDate, fmtDateTime, isOverdue, taskProgress, checklistRate, kstToday, dday, entityPath } from '../util.js';
import { useStore, navigate, useRoute, setQuery } from '../store.jsx';
import { api } from '../api.js';
import { Badge, DemoBadge, Empty, Modal, Progress, Star, Tabs, Link } from './ui.jsx';
import { CellValue } from './RecordList.jsx';
import { Attachments, HistoryPanel, LinkPicker, LinkedList, RelatedSuggest, TrackPanel, DiffView, AiPanel, AiResult } from './Panels.jsx';
import { ObligationPanel, LawToObligation } from '../pages/Obligations.jsx';
import { RaSheetPanel } from '../pages/RaSheet.jsx';
import ChecklistRunner from './ChecklistRunner.jsx';
import { Markdown } from './Markdown.jsx';
import { SubtaskEditor } from './RecordForm.jsx';
import { methodType, AutomationBadge } from './sourceMeta.jsx';
import { sourceHealth } from '@shared/sourceHealth.js';
import { CertPanel, CriteriaPanel, MockPanel, CertDocPanel } from '../pages/Cert.jsx';
import { RegdocPanel, DocImpactPanel, DocDraftPanel, LawDocLink } from '../pages/DocImpact.jsx';
import { GxSendPanel } from '../pages/Guardians.jsx';
import { PptPanel } from '../pages/Ppt.jsx';
import { DocReviewPanel } from '../pages/DocReview.jsx';
import { listUrl, rememberDoc } from '../ux.js';
import { TaskBundle } from '../pages/TaskBundle.jsx';
import { CreativePanel } from '../pages/Creative.jsx';
import { ExecPanel } from '../pages/ExecReport.jsx';
import { KIND_OF_CONTENT_TYPE } from '@shared/creative.js';
import { statusBadges, STATUS_CLS, STATUS_HELP } from '@shared/status.js';
import { ReportNoteModal } from '../pages/Assistant.jsx';
import { incidentFlow, FLOW_STATE, FLOW_TASKS } from '@shared/incidentFlow.js';

const AI_TASKS_BY_TYPE = {
  info: ['summarize', 'legal', 'applicability', 'tasks', 'ra', 'edu', 'creative', 'similar'],
  law_change: ['diff', 'legal', 'applicability', 'tasks', 'ra', 'edu'],
  incident: ['prevention', 'similar', 'ra', 'edu', 'creative', 'tasks'],
  ra: ['summarize', 'ra', 'tasks'],
  cert: ['tasks', 'summarize'],
  content: ['creative', 'edu'],
  task: ['tasks', 'summarize'],
  doc: ['summarize', 'legal'],
  law: ['summarize'],
};
const QUICK_STATUS = { info: ['reviewStatus', 'applicability', 'followupStatus', 'contentStatus'], law_change: ['reviewStatus', 'applicability'], task: ['status'], content: ['status'], cert: ['status'], incident: ['causeStatus'], inbox: ['status'], ai: ['status'] };
const FOLLOWUP_FROM = ['info', 'law_change', 'incident', 'ra', 'cert', 'law', 'content', 'checklist'];
const CONTENT_FROM = ['info', 'law_change', 'incident', 'ra'];

function QuickMemo({ rec, onClose }) {
  const store = useStore();
  const [t, setT] = useState('');
  const field = ENTITIES[rec.type].fields.find((f) => f.key === 'memo') ? 'memo' : null;
  async function save() {
    if (!t.trim() || !field) return;
    const stamp = `[${fmtDateTime(new Date().toISOString())} ${store.user.name}]`;
    const cur = rec.data[field] || '';
    try { const r = await api.patch(`/api/records/${rec.id}`, { data: { [field]: `${cur}${cur ? '\n' : ''}${stamp} ${t.trim()}` } }); store.patchRecord(r.record); store.toast('메모가 추가되었습니다.'); onClose(); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <Modal title="메모 추가" onClose={onClose} size="sm" footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" onClick={save}>추가</button></>}>
      <textarea className="input" rows={5} autoFocus value={t} onChange={(e) => setT(e.target.value)} placeholder="작성 일시와 작성자가 자동 기록됩니다." />
    </Modal>
  );
}

function FlagChecklistModal({ rec, onClose }) {
  const store = useStore();
  const linked = new Set(store.linkedIds(rec.id));
  const lists = store.list('checklist').filter((c) => !c.data.isTemplate).sort((a, b) => (linked.has(b.id) ? 1 : 0) - (linked.has(a.id) ? 1 : 0));
  const [sel, setSel] = useState({});
  async function apply() {
    const byList = {};
    for (const k of Object.keys(sel)) if (sel[k]) { const [cid, iid] = k.split(':'); (byList[cid] ||= new Set()).add(iid); }
    try {
      for (const [cid, iids] of Object.entries(byList)) {
        const c = store.get(Number(cid));
        const items = c.data.items.map((i) => (iids.has(i.id) ? { ...i, reviewFlag: true, memo: `${i.memo ? i.memo + '\n' : ''}[검토 필요] ${rec.code} ${titleOf(rec)} 변경 반영 검토` } : i));
        const r = await api.patch(`/api/records/${cid}`, { data: { items } }); store.patchRecord(r.record);
        if (!linked.has(Number(cid))) await api.post('/api/links', { a: rec.id, b: Number(cid) });
      }
      await store.sync([rec.id]);
      store.toast('선택한 체크리스트 항목에 검토 필요 표시를 했습니다.'); onClose();
    } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <Modal title="관련 체크리스트에 '검토 필요' 표시" onClose={onClose} size="lg" footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" onClick={apply}>표시</button></>}>
      <p className="small muted" style={{ marginTop: 0 }}>법령·심사기준 변경으로 다시 확인해야 할 항목을 선택하세요. 선택한 체크리스트는 이 자료와 자동 연결됩니다.</p>
      {!lists.length && <Empty>체크리스트가 없습니다.</Empty>}
      {lists.map((c) => (
        <div key={c.id} className="card card-b mb-8">
          <div className="row between"><b><DemoBadge rec={c} /> {c.data.title}</b>{linked.has(c.id) && <Badge cls="blue">연결됨</Badge>}</div>
          {(c.data.items || []).map((i) => <label key={i.id} className="check small" style={{ display: 'flex', margin: '4px 0' }}><input type="checkbox" checked={!!sel[`${c.id}:${i.id}`]} onChange={(e) => setSel((s) => ({ ...s, [`${c.id}:${i.id}`]: e.target.checked }))} />{i.name} {i.reviewFlag && <Badge cls="orange">이미 표시</Badge>}</label>)}
        </div>
      ))}
    </Modal>
  );
}

function SourcePanel({ rec }) {
  const store = useStore();
  const [logs, setLogs] = useState([]);
  const [busy, setBusy] = useState(false);
  const st = store.collect.find((c) => c.id === rec.id) || {};
  const load = () => api.get(`/api/collect/logs?sourceId=${rec.id}`).then((r) => setLogs(r.logs)).catch(() => {});
  useEffect(() => { load(); }, [rec.id]); // eslint-disable-line
  async function run() {
    setBusy(true);
    const r = await api.post(`/api/sources/${rec.id}/collect`).catch((e) => ({ ok: false, error: e.message }));
    setBusy(false); load(); store.sync();
    store.toast(r.ok ? `수집 완료: ${r.total}건 확인, 신규 ${r.added}건, 변경 ${r.changed}건 → 임시보관함` : `수집 실패: ${r.error}`, r.ok ? 'ok' : 'error');
  }
  const auto = !!st.auto && (!!rec.data.feedUrl || rec.data.method === '공식 Open API(국가법령정보센터)');
  return (
    <div className="card mb-16">
      <div className="card-h"><h2>수집 상태</h2>{store.canEdit && <button className="btn sm primary" disabled={busy || !rec.data.feedUrl} onClick={run}>{busy ? '수집 중…' : '지금 수집'}</button>}</div>
      <div className="card-b">
        {(() => { const h = sourceHealth(rec, st, { collectorEnabled: store.settings?.collectorEnabled }); return <div className={`notice ${['ok', 'empty', 'manual'].includes(h.code) ? 'info' : ['waiting', 'running', 'off'].includes(h.code) ? 'info' : 'warn'} mb-8`} data-testid="src-health-detail"><div><b>현재 상태: {h.label}</b>{h.cause ? <> — {String(h.cause).slice(0, 300)}</> : null}<div className="small">해결 방법: {h.fix}</div></div></div>; })()}
        <div className="row mb-8" style={{ gap: 8, flexWrap: 'wrap' }}><Badge cls={methodType(rec.data.method).cls}>{methodType(rec.data.method).label}</Badge><AutomationBadge src={rec} />{st.structureAlert && <Badge cls="red">구조 변경 의심</Badge>}</div>
        {!auto && <div className="notice warn mb-8">자동 수집이 실행되지 않는 수집처입니다{rec.data.automationNote ? '' : '. 기관이 공식 제공하는 RSS·Open API 또는 수집이 허용된 공개 게시판이 확인되면 수집 방식과 수집 주소를 설정하세요'}. 기관 홈페이지에서 직접 확인한 후 [정보 등록]으로 수동 등록하세요.</div>}
        {rec.data.automationNote && <div className="notice info mb-8"><div><b>자동화 검증 내용</b> — {rec.data.automationNote}</div></div>}
        {st.structureAlert && <div className="notice danger mb-8">사이트 구조 변경 의심: {st.structureAlert}{st.structureAlertAt ? ` (${fmtDateTime(st.structureAlertAt)})` : ''}</div>}
        <div className="stat-strip"><span>마지막 수집 성공<b>{st.lastSuccessAt ? fmtDateTime(st.lastSuccessAt) : '없음'}</b></span><span>마지막 시도<b>{st.lastAttemptAt ? fmtDateTime(st.lastAttemptAt) : '없음'}</b></span><span>결과<b>{st.lastOk == null ? '-' : st.lastOk ? '성공' : '실패'}</b></span><span>최근 신규·변경<b>{st.lastOk ? `${st.lastNew ?? 0} · ${st.lastChanged ?? 0}` : '-'}</b></span><span>중복 제외<b>{st.lastOk && st.lastSkipped != null ? st.lastSkipped : '-'}</b></span><span>연속 실패<b>{st.failCount || 0}회</b></span><span>다음 실행 예정<b>{st.nextRunAt ? fmtDateTime(st.nextRunAt) : '-'}</b></span>{st.lastTotal != null && <span>출처 전체 건수<b>{st.lastTotal}</b></span>}</div>
        {st.lastOk === false && st.lastMessage && <div className="notice danger mt-8">최근 오류: {st.lastMessage}</div>}
        {logs.length > 0 && <table className="tbl compact mt-16"><thead><tr><th>일시</th><th>결과</th><th>신규</th><th>변경</th><th>중복 제외</th><th>메시지</th></tr></thead><tbody>{logs.slice(0, 20).map((l) => <tr key={l.id}><td className="nowrap small">{fmtDateTime(l.at)}</td><td>{l.ok ? <Badge cls="green">성공</Badge> : <Badge cls="red">실패</Badge>}</td><td>{l.new_count}</td><td>{l.changed_count}</td><td>{l.skip_count ?? '-'}</td><td className="small">{l.message}</td></tr>)}</tbody></table>}
      </div>
    </div>
  );
}

const AUTO_DRAFT = '자동 반영(검토 전 초안)';
const SUG_LABEL = { task: '후속조치 업무', content: '콘텐츠 제작 과제', ra: '위험성평가 반영 검토', event: '캘린더 일정' };

// 자동 반영 초안 안내 + 담당자 확인(정식 등록) + 원문 변경 재확인
function DraftPanel({ rec }) {
  const store = useStore();
  const draft = rec.data.draftState === AUTO_DRAFT;
  if (!draft && !rec.data.sourceStale) return null;
  async function confirm() {
    try { const r = await api.post(`/api/records/${rec.id}/confirm-draft`, {}); store.patchRecord(r.record); await store.sync(); store.toast('정식 등록(담당자 확인)으로 변경했습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function clearStale() {
    try { const r = await api.patch(`/api/records/${rec.id}`, { data: { sourceStale: false } }); store.patchRecord(r.record); store.toast('재확인 완료로 표시했습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <>
      {draft && <div className="notice warn mb-16 row" style={{ gap: 12 }}>
        <div className="grow"><b>자동 반영(검토 전 초안)</b> — 자동 수집 자료를 분류해 이 메뉴에 반영한 초안입니다. AI 요약·분석과 재해사례 항목은 원문과 대조해 확인한 후 정식 등록하세요. "미확인"은 원문에 해당 내용이 없다는 뜻입니다.{rec.data.autoFrom ? <> 수집 원본: <Link to={`/inbox/${rec.data.autoFrom}`}>자동 정보 수집함 자료</Link></> : null}</div>
        {store.canEdit && <button className="btn sm primary" onClick={confirm}>검토 완료 — 정식 등록</button>}
      </div>}
      {rec.data.sourceStale && <div className="notice danger mb-16 row" style={{ gap: 12 }}>
        <div className="grow"><b>원문 변경 — 재확인 필요</b> — 이 자료를 등록·수정한 뒤 원문이 바뀌었습니다. 담당자가 수정한 내용은 덮어쓰지 않았습니다.{rec.data.autoFrom && store.canGo('/inbox') ? <> 변경 내용: <Link to={`/inbox/${rec.data.autoFrom}?tab=history`}>수집 자료 변경이력</Link></> : null}</div>
        {store.canEdit && <button className="btn sm" onClick={clearStale}>재확인 완료</button>}
      </div>}
    </>
  );
}

// AI 추천 과제: 담당자가 확정해야 실제 업무·콘텐츠·위험성평가 자료로 등록된다
function SuggestionsPanel({ rec }) {
  const store = useStore();
  const list = (rec.data.aiSuggestions || []).map((x, i) => ({ ...x, i })).filter((x) => !x.dismissedAt);
  if (!list.length) return null;
  async function accept(x) {
    try { const r = await api.post(`/api/records/${rec.id}/suggestions/${x.i}/accept`, {}); await store.sync(); store.toast(`${SUG_LABEL[x.kind] || '과제'}로 확정 등록했습니다: ${r.record.code}`); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function dismiss(x) {
    try { await api.post(`/api/records/${rec.id}/suggestions/${x.i}/dismiss`, {}); await store.sync([rec.id]); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div className="card mb-16">
      <div className="card-h"><h2>AI 추천 과제 <span className="small muted">(담당자 확인 후 확정 — 확정 전에는 업무·콘텐츠 목록에 등록되지 않음)</span></h2></div>
      <div className="card-b tight"><table className="tbl compact"><tbody>{list.map((x) => {
        const done = x.acceptedId ? store.get(x.acceptedId) : null;
        return <tr key={x.i}><td className="nowrap"><Badge cls="indigo">AI 추천</Badge> <span className="badge outline">{SUG_LABEL[x.kind] || x.kind}</span></td><td>{x.title}{x.taskType ? <span className="small muted"> · {x.taskType}</span> : ''}{x.reason ? <div className="small muted">{x.reason}</div> : null}</td>
          <td className="nowrap">{done ? <Link to={`/${ENTITIES[done.type].path}/${done.id}`}>확정됨 {done.code}</Link> : store.canEdit && <><button className="btn xs primary" onClick={() => accept(x)}>확정</button> <button className="btn xs ghost" onClick={() => dismiss(x)}>제외</button></>}</td></tr>;
      })}</tbody></table></div>
    </div>
  );
}

function LawChangeAiBar({ rec }) {
  const store = useStore();
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try { const r = await api.post(`/api/law-changes/${rec.id}/analyze`, {}); store.patchRecord(r.record); await store.sync([rec.id]); store.toast('AI 법령 개정 분석 초안을 반영했습니다(검토 전).'); } catch (e) { store.toast(e.message, 'error'); }
    setBusy(false);
  }
  const cs = rec.data.compareState;
  return (
    <div className="card card-b mb-16 row" style={{ gap: 10, flexWrap: 'wrap' }}>
      <b>조문 비교</b>{cs ? <Badge cls={cs === '비교 완료' ? 'green' : 'orange'}>{cs}</Badge> : <span className="small muted">수동 등록</span>}
      <b>AI 분석</b><Badge cls={rec.data.aiStatus === '완료' ? 'green' : rec.data.aiStatus === '실패' ? 'red' : 'gray'}>{rec.data.aiStatus === '완료' ? `완료(검토 전 초안)${rec.data.lawAi?.at ? ` ${fmtDate(rec.data.lawAi.at)}` : ''}` : rec.data.aiStatus || '미대상'}</Badge>
      {rec.data.aiError && rec.data.aiStatus !== '완료' && <span className="small muted">최근 오류: {rec.data.aiError}</span>}
      <div className="grow" />
      {/* 5.5-B AI 미연동이면 누르면 실패하는 버튼 대신 사유를 표시 */}
      {store.canEdit && (store.boot?.ai?.enabled
        ? <button className="btn sm" disabled={busy} onClick={run}>{busy ? '분석 중…' : rec.data.aiStatus === '완료' ? 'AI 분석 다시 실행' : 'AI 분석 실행'}</button>
        : <span className="small muted" title="GEMINI_API_KEY가 설정되지 않아 AI 분석을 실행할 수 없습니다.">AI 미연동 — 분석 실행 불가</span>)}
    </div>
  );
}

function InboxReflect({ rec }) {
  const store = useStore();
  const r = rec.data.reflect;
  const target = rec.data.incidentId ? store.get(rec.data.incidentId) : rec.data.infoId ? store.get(rec.data.infoId) : null;
  async function reflect() {
    try { const x = await api.post(`/api/inbox/${rec.id}/reflect`, {}); await store.sync(); store.toast(x.action === 'skipped' ? `반영하지 않음: ${x.reason}` : '메뉴 반영을 갱신했습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div className="card card-b mb-16 row" style={{ gap: 10, flexWrap: 'wrap' }}>
      <b>메뉴 반영</b>
      {target ? <><Badge cls={target.data.draftState === AUTO_DRAFT ? 'orange' : 'green'}>{target.data.draftState === AUTO_DRAFT ? '초안 반영' : '정식 등록'}</Badge><Link to={`/${ENTITIES[target.type].path}/${target.id}`}>{target.code} {titleOf(target)}</Link>{(target.data.infoTypes || (target.type === 'incident' ? ['중대재해 및 산업재해 사례'] : [])).map((t) => <span key={t} className="badge outline">{t}</span>)}{r?.state === '기존 자료 연결' && <span className="small muted">(기존 등록 자료에 연결)</span>}</>
        : <span className="small muted">{r?.state === '미반영' ? `미반영 — ${r.reason}` : '아직 반영되지 않음'}</span>}
      <div className="grow" />
      {store.canEdit && <button className="btn xs" onClick={reflect}>다시 분류·반영</button>}
    </div>
  );
}

function LawVersions({ rec }) {
  const store = useStore();
  const lawId = rec.type === 'law' ? rec.id : rec.data.lawId;
  const versions = store.list('law_change').filter((c) => lawId && c.data.lawId === lawId).sort((a, b) => (b.data.promulgatedAt || b.createdAt).localeCompare(a.data.promulgatedAt || a.createdAt));
  if (!lawId) return <Empty>대상 법령·지침이 지정되지 않아 버전 이력을 표시할 수 없습니다.</Empty>;
  return (
    <table className="tbl"><thead><tr><th>개정사항</th><th>개정 유형</th><th>공포일</th><th>시행일</th><th>사내 적용일</th><th /></tr></thead>
      <tbody>{versions.map((v) => (
        <tr key={v.id} className={v.id === rec.id ? 'sel' : ''}><td><Link to={`/changes/${v.id}`}><DemoBadge rec={v} /> {v.data.title}</Link><div className="small muted">{v.data.promulgationNo} {v.data.articles}</div></td><td><Badge v={v.data.changeType} cls="outline" /></td><td>{fmtDate(v.data.promulgatedAt)}</td><td>{fmtDate(v.data.effectiveAt)}</td><td>{fmtDate(v.data.companyApplyAt)}</td>
          <td><Link className="btn xs" to={`/changes/compare?a=${v.id}`}>비교</Link></td></tr>))}</tbody></table>
  );
}

function TaskSubtasks({ rec }) {
  const store = useStore();
  const [v, setV] = useState(rec.data.subtasks || []);
  const [state, setState] = useState('');
  const first = React.useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setState('저장 대기…');
    const t = setTimeout(async () => {
      try { const r = await api.patch(`/api/records/${rec.id}`, { data: { subtasks: v } }); store.patchRecord(r.record); setState('자동 저장됨'); } catch (e) { setState('저장 실패: ' + e.message); }
    }, 700);
    return () => clearTimeout(t);
  }, [v]); // eslint-disable-line
  return <><SubtaskEditor value={v} onChange={setV} /><div className="small muted mt-8">{state}</div></>;
}

function InfoBlock({ rec, fields }) {
  const short = fields.filter((f) => f.type !== 'textarea' && f.type !== 'subtasks' && f.type !== 'checkitems');
  const long = fields.filter((f) => f.type === 'textarea');
  return (
    <div>
      {short.length > 0 && (
        <div className="kv mb-16">
          {short.map((f) => <React.Fragment key={f.key}><div className="k">{f.label}</div><div>{f.type === 'url' && rec.data[f.key] ? <a href={rec.data[f.key]} target="_blank" rel="noopener noreferrer">{rec.data[f.key]} ↗</a> : <CellValue rec={rec} f={f} />}</div></React.Fragment>)}
        </div>
      )}
      {long.map((f) => <div key={f.key} className="field-block"><div className="k">{f.label}</div><div className={rec.type === 'ai' && f.key === 'output' ? 'v md-v' : 'v'}>{!rec.data[f.key] ? <span className="muted">입력되지 않음</span> : rec.type === 'ai' && f.key === 'output' ? <Markdown text={rec.data[f.key]} /> : rec.data[f.key]}</div></div>)}
    </div>
  );
}

export default function RecordDetail({ id }) {
  const store = useStore();
  const { query } = useRoute();
  const rec = store.get(id);
  const [modal, setModal] = useState(null);
  const askedTab = query.tab || 'basic';
  const setTab = (t) => setQuery({ tab: t === 'basic' ? '' : t });
  // 5.5-B 다른 사용자(사업장 담당자 등)가 방금 바꾼 자료: 상세를 열 때 직전 동기화가 5초 넘었으면 서버와 한 번 맞춘다
  // (30초 주기 동기화를 기다리지 않음). 화면에 아직 없는 자료는 App 라우터의 MissingRecord가 먼저 확인한다.
  useEffect(() => { store.freshen?.(5000)?.catch?.(() => {}); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (rec) rememberDoc(store.user.id, rec.id); }, [rec?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rec) return <div className="card"><Empty icon="🔍">자료를 찾을 수 없습니다. 삭제되었거나 권한이 없을 수 있습니다. <div className="mt-8"><button className="btn" onClick={() => history.back()}>뒤로</button></div></Empty></div>;
  const ent = ENTITIES[rec.type];
  // 5.5-B 목록 화면이 없는 숨은 종류(회사·업종·영향 분석)는 실제로 열리는 상위 화면으로 연결(없는 경로 방지)
  const impTarget = rec.type === 'impact' && rec.data.targetId ? store.get(rec.data.targetId) : null;
  const listPath = rec.type === 'company' ? '/base/company'
    : rec.type === 'industry' ? (rec.data.industry ? `/industry/${encodeURIComponent(rec.data.industry)}` : '/base')
      : rec.type === 'impact' ? (impTarget ? `/${ENTITIES[impTarget.type].path}/${impTarget.id}` : '/recs')
        : `/${ent.path}`;
  const fields = ent.fields.filter((f) => !f.hidden && (!f.showIf || Object.entries(f.showIf).every(([k, v]) => rec.data[k] === v)));
  const basicFields = fields.filter((f) => f.tab !== 'analysis');
  const analysisFields = fields.filter((f) => f.tab === 'analysis');
  const tasks = store.linked(rec.id, 'task');
  const contents = store.linked(rec.id, 'content');
  const all = store.linked(rec.id).filter((r) => r.type !== 'ai');
  const files = store.filesOf(rec.id);
  const aiTasks = AI_TASKS_BY_TYPE[rec.type];
  const hasAnalysis = analysisFields.length > 0 || rec.type === 'law_change';

  const tabs = [
    { key: 'basic', label: rec.type === 'checklist' ? '점검 항목' : '기본정보' },
    ...(rec.type === 'checklist' ? [{ key: 'info', label: '기본정보' }] : []),
    ...(hasAnalysis ? [{ key: 'analysis', label: rec.type === 'law_change' ? '개정 비교·분석' : '분석내용' }] : []),
    // 5.5-B 당사 영향 분석은 본사 내부 자료(사업장 계정 API 403) — 사업장 계정에는 탭을 두지 않는다
    ...(['info', 'law_change', 'incident'].includes(rec.type) && !store.isSiteUser ? [{ key: 'impact', label: '당사 영향 분석' }] : []),
    ...(rec.type === 'law_change' ? [{ key: 'apply', label: '당사 적용 검토' }] : []),
    ...(rec.type === 'incident' ? [{ key: 'use', label: '유사사고·활용' }] : []),
    ...(['law_change', 'law'].includes(rec.type) ? [{ key: 'versions', label: '버전 이력' }] : []),
    ...(rec.type === 'site' ? [{ key: 'holdings', label: '보유설비·공정' }, { key: 'legal', label: '법정관리 대상' }, { key: 'laws', label: '관련 법령' }, { key: 'incidents', label: '관련 사고사례' }, { key: 'review', label: '검토 필요사항' }, { key: 'impacts', label: '영향 분석 이력' }] : []),
    ...(rec.type !== 'task' ? [{ key: 'tasks', label: '관련 업무', count: tasks.length }] : []),
    ...(rec.type !== 'content' ? [{ key: 'contents', label: '콘텐츠', count: contents.length }] : []),
    ...(rec.type === 'task' ? [{ key: 'bundle', label: '자료함' }] : []),
    { key: 'links', label: '연결 자료', count: all.length },
    { key: 'files', label: '첨부자료', count: files.length },
    { key: 'history', label: '변경이력' },
    ...(aiTasks ? [{ key: 'ai', label: 'AI 분석', count: store.linked(rec.id, 'ai').length || undefined }] : []),
  ];
  // 5.5-B 주소의 탭이 이 자료·권한에 없으면 빈 본문 대신 기본정보
  const tab = tabs.some((t) => t.key === askedTab) ? askedTab : 'basic';

  async function patch(data, msg = '변경되었습니다.') {
    try { const r = await api.patch(`/api/records/${rec.id}`, { data }); store.patchRecord(r.record); store.toast(msg); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function remove() {
    if (!(await store.confirm(`'${titleOf(rec)}'을(를) 삭제하시겠습니까?\n삭제된 자료는 환경설정 > 휴지통에서 복구할 수 있습니다.`, { danger: true, ok: '삭제' }))) return;
    try { await api.del(`/api/records/${rec.id}`); store.toast('삭제되었습니다.'); await store.sync([rec.id]); navigate(listPath); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function duplicate() {
    try { const r = await api.post(`/api/records/${rec.id}/duplicate`, {}); store.patchRecord(r.record); await store.sync([r.record.id, rec.id]); store.toast('복제되었습니다.'); navigate(`/${ent.path}/${r.record.id}`); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function fromTemplate() {
    try { const r = await api.post(`/api/records/${rec.id}/duplicate`, { fromTemplate: true }); await store.sync(); store.toast('템플릿으로 새 체크리스트를 만들었습니다.'); navigate(`/checklists/${r.record.id}`); } catch (e) { store.toast(e.message, 'error'); }
  }
  async function acceptInbox() {
    try { const r = await api.post(`/api/inbox/${rec.id}/accept`, {}); await store.sync(); store.toast('정식 등록(담당자 확인)으로 처리했습니다.'); navigate(`/${ENTITIES[r.record.type].path}/${r.record.id}`); } catch (e) { store.toast(e.message, 'error'); }
  }
  const newTask = () => store.openForm({ type: 'task', links: [rec.id], defaults: { title: `[후속조치] ${titleOf(rec)}`.slice(0, 200), priority: rec.data.priority || '일반', industries: rec.data.industries || [], relatedLaw: rec.type === 'law_change' ? `${store.get(rec.data.lawId)?.data.name || ''} ${rec.data.articles || ''}`.trim() : rec.type === 'law' ? rec.data.name : '', taskType: rec.type === 'law_change' ? '법령 적용 검토' : rec.type === 'cert' ? '재인정심사 준비' : rec.type === 'incident' ? '현장 적용 검토' : '추가 정보 조사', status: '미착수', startAt: kstToday(), memo: `근거: ${rec.code} ${titleOf(rec)}` } });
  const newContent = () => store.openForm({ type: 'content', links: [rec.id], defaults: { title: titleOf(rec).replace(/^\[DEMO\]\s*/, ''), industries: rec.data.industries || [], status: '주제 발굴', priority: rec.data.priority || '일반', laws: rec.type === 'law_change' ? rec.data.articles || '' : rec.data.laws || '', purpose: rec.type === 'incident' ? `유사 재해 예방: ${rec.data.accidentType || ''}` : rec.type === 'law_change' ? '법령 변경사항 안내·교육' : '' } });

  const overdue = isOverdue(rec);
  return (
    <div>
      <div className="page-head">
        <div className="grow">
          <div className="crumb"><Link to={listUrl(listPath)}>{ent.label}</Link> › {rec.code}</div>
          <h1 className="row" style={{ gap: 8 }}><DemoBadge rec={rec} />{titleOf(rec)}</h1>
          <div className="row mt-8" style={{ gap: 6 }}>
            {rec.data.priority && <Badge v={rec.data.priority} />}
            {(rec.data.infoTypes || []).map((t) => <span key={t} className="badge outline">{t}</span>)}
            {rec.data.contentType && <span className="badge outline">{rec.data.contentType}</span>}
            {rec.data.taskType && <span className="badge outline">{rec.data.taskType}</span>}
            {overdue && <Badge cls="red">기한 초과</Badge>}
            {rec.data.isTemplate && <Badge cls="indigo">템플릿</Badge>}
            {statusBadges(rec).map((b) => <span key={b} title={STATUS_HELP[b]} data-status={b}><Badge cls={STATUS_CLS[b]}>{b}</Badge></span>)}
            <span className="small muted">등록 {fmtDateTime(rec.createdAt)} {store.userName(rec.createdBy)} · 수정 {fmtDateTime(rec.updatedAt)} {store.userName(rec.updatedBy)}</span>
          </div>
        </div>
        <div className="row">
          {ent.fields.some((f) => f.key === 'favorite') && <Star on={rec.data.favorite} onClick={() => patch({ favorite: !rec.data.favorite }, rec.data.favorite ? '즐겨찾기 해제' : '즐겨찾기에 추가했습니다.')} />}
          {rec.data.url && <a className="btn" href={rec.data.url} target="_blank" rel="noopener noreferrer">원문 바로가기 ↗</a>}
          {store.canEdit && <>
            {rec.type === 'inbox' && rec.data.status !== '정식 등록' && <><button className="btn primary" onClick={acceptInbox}>{rec.data.infoId || rec.data.incidentId ? '검토 완료 — 정식 등록' : '검토 후 정식 등록'}</button><button className="btn" onClick={() => patch({ status: '제외' }, '제외 처리했습니다.')}>제외</button></>}
            {rec.type === 'checklist' && rec.data.isTemplate && <button className="btn primary" onClick={fromTemplate}>이 템플릿으로 새 체크리스트</button>}
            {ent.fields.some((f) => f.key === 'memo') && <button className="btn" onClick={() => setModal('memo')}>메모 추가</button>}
            {rec.type !== 'ai' && <button className="btn" onClick={() => store.openForm({ type: rec.type, record: rec })}>수정</button>}
            {rec.type !== 'ai' && rec.type !== 'inbox' && <button className="btn" onClick={duplicate}>복제</button>}
            <button className="btn danger" onClick={remove}>삭제</button>
          </>}
        </div>
      </div>

      {rec.demo && <div className="notice demo mb-16">이 자료는 시스템 사용법 안내용 <b>예시(DEMO) 데이터</b>로, 실제 법령·재해사례·정책 정보가 아닙니다. 환경설정에서 일괄 삭제할 수 있습니다.</div>}
      {rec.type === 'incident' && rec.data.causeStatus && rec.data.causeStatus !== '확정' && <div className="notice warn mb-16">사고 원인이 공식적으로 확정되지 않았습니다 (<b>{rec.data.causeStatus}</b>). 원인·대책 내용은 추정 또는 조사 중 정보입니다.</div>}

      {store.canEdit && (QUICK_STATUS[rec.type] || FOLLOWUP_FROM.includes(rec.type)) && (
        <div className="card card-b mb-16 row" style={{ gap: 12 }}>
          {(QUICK_STATUS[rec.type] || []).filter((k) => !(rec.type === 'task' && k === 'status' && rec.data.flow)).map((k) => {
            const f = ent.fields.find((x) => x.key === k);
            return <label key={k} className="row small" style={{ gap: 6 }}><b>{f.label}</b><select className="input sm" style={{ width: 'auto' }} value={rec.data[k] || ''} onChange={(e) => patch({ [k]: e.target.value, ...(k === 'reviewStatus' && e.target.value === '검토 완료' && !rec.data.reviewedAt ? { reviewedAt: kstToday() } : {}), ...(rec.type === 'task' && e.target.value === '완료' && !rec.data.doneAt ? { doneAt: kstToday() } : {}) })}><option value="">-</option>{OPT[f.options].map((o) => <option key={o}>{o}</option>)}</select></label>;
          })}
          <div className="grow" />
          {FOLLOWUP_FROM.includes(rec.type) && <button className="btn sm" onClick={newTask}>+ 후속조치 업무 등록</button>}
          {CONTENT_FROM.includes(rec.type) && <button className="btn sm" onClick={newContent}>+ 콘텐츠 제작 과제 등록</button>}
          {['law_change', 'ra', 'info'].includes(rec.type) && <button className="btn sm" onClick={() => setModal('flag')}>체크리스트 검토 필요 표시</button>}
          <button className="btn sm" onClick={() => setModal('link')}>관련 자료 연결</button>
        </div>
      )}

      {store.canEdit && rec.type === 'law_change' && <div className="card card-b mb-16" data-testid="quick-actions"><div className="small muted mb-8">바로 처리</div><div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" onClick={() => setTab('analysis')}>신구조문 비교</button>
        <button className="btn sm" onClick={() => setTab('impact')}>당사 영향 분석</button>
        <button className="btn sm" onClick={() => navigate(`/docs/run?lc=${rec.id}`)}>사내 문서 대조</button>
        <button className="btn sm" onClick={() => setTab('apply')}>관련 사업장 확인</button>
        <button className="btn sm" onClick={newTask}>후속조치 등록</button>
        <button className="btn sm" onClick={() => navigate(`/ppt/new?sources=${rec.id}`)}>교육자료 제작</button>
        <button className="btn sm" onClick={() => setModal('to-report')}>보고서 반영</button>
      </div></div>}
      {store.canEdit && rec.type === 'incident' && <div className="card card-b mb-16" data-testid="quick-actions"><div className="small muted mb-8">바로 처리</div><div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" onClick={() => setTab('use')}>유사설비 확인</button>
        <button className="btn sm" onClick={() => store.openForm({ type: 'task', links: [rec.id], defaults: { title: `[위험성평가 검토] ${titleOf(rec)}`.slice(0, 200), taskType: '위험성평가 반영', industries: rec.data.industries || [], status: '미착수', startAt: kstToday(), memo: `유사 재해 위험요인이 위험성평가에 반영되어 있는지 검토\n근거: ${rec.code} ${titleOf(rec)}` } })}>위험성평가 검토</button>
        <button className="btn sm" onClick={() => store.openForm({ type: 'task', links: [rec.id], defaults: { title: `[특별점검] ${titleOf(rec)}`.slice(0, 200), taskType: '현장 적용 검토', industries: rec.data.industries || [], status: '미착수', startAt: kstToday(), memo: `유사 설비·작업 특별점검\n근거: ${rec.code} ${titleOf(rec)}` } })}>특별점검 등록</button>
        <button className="btn sm" onClick={() => navigate(`/creative/new?kind=${encodeURIComponent('TBM 자료')}&sources=${rec.id}`)}>TBM 자료 제작</button>
        <button className="btn sm" onClick={() => navigate(`/creative/new?kind=${encodeURIComponent('웹툰')}&sources=${rec.id}`)}>웹툰 제작</button>
        <button className="btn sm" onClick={() => navigate(`/creative/new?kind=${encodeURIComponent('포스터')}&sources=${rec.id}`)}>포스터 제작</button>
        <button className="btn sm" onClick={() => navigate(`/ppt/new?sources=${rec.id}`)}>교육 PPT 제작</button>
        <button className="btn sm" onClick={() => navigate(`/creative/new?kind=${encodeURIComponent('포스터')}&posterType=${encodeURIComponent('재해사례 경고')}&title=${encodeURIComponent(`[사고사례 전파] ${titleOf(rec).replace(/^\[DEMO\]\s*/, '')}`.slice(0, 80))}&sources=${rec.id}`)}>사고사례 전파자료 작성</button>
      </div><div className="small muted mt-8">만든 자료는 모두 '초안(검토 전)'으로 저장되며 담당자 검토 후 사용합니다. 업무 등록은 입력 화면에서 확인 후 저장됩니다(자동 배정 없음).</div></div>}
      {rec.type === 'incident' && <IncidentFlowPanel rec={rec} />}
      <DraftPanel rec={rec} />
      {(rec.type === 'inbox' || rec.type === 'info') && <TrackPanel rec={rec} />}
      {rec.type === 'inbox' && <InboxReflect rec={rec} />}
      {rec.type === 'law_change' && <LawChangeAiBar rec={rec} />}
      {rec.type === 'law_change' && <div className="row mb-12"><LawToObligation rec={rec} /></div>}
      {rec.type === 'obligation' && <ObligationPanel rec={rec} />}
      {rec.type === 'ra' && <RaSheetPanel rec={rec} />}
      <SuggestionsPanel rec={rec} />
      {rec.type === 'cert' && <CertPanel rec={rec} />}
      {rec.type === 'criteria' && <CriteriaPanel key={rec.updatedAt} rec={rec} />}
      {rec.type === 'mock' && <MockPanel rec={rec} />}
      {rec.type === 'certdoc' && <CertDocPanel rec={rec} />}
      {rec.type === 'regdoc' && <RegdocPanel rec={rec} />}
      {rec.type === 'docimpact' && <DocImpactPanel rec={rec} />}
      {rec.type === 'docdraft' && <DocDraftPanel rec={rec} />}
      {rec.type === 'law_change' && <LawDocLink rec={rec} />}
      {rec.type === 'docreview' && <DocReviewPanel key={rec.id} rec={rec} />}
      {rec.type === 'ppt' && <PptPanel key={rec.id} rec={rec} />}
      {rec.type === 'execreport' && <ExecPanel key={`${rec.id}-${rec.data.status}`} rec={rec} />}
      {rec.type === 'creative' && <CreativePanel key={rec.id} rec={rec} />}
      {rec.type === 'content' && KIND_OF_CONTENT_TYPE[rec.data.contentType] && store.canEdit && <div className="card card-b mb-16 row between"><span className="small">이 과제와 연결 자료로 {KIND_OF_CONTENT_TYPE[rec.data.contentType]} 초안을 만들 수 있습니다(과제 상태는 자동으로 바뀌지 않음).</span><button className="btn sm" onClick={() => navigate(`/creative/new?contentId=${rec.id}&kind=${encodeURIComponent(KIND_OF_CONTENT_TYPE[rec.data.contentType])}`)}>{KIND_OF_CONTENT_TYPE[rec.data.contentType]} 만들기</button></div>}
      <GxSendPanel rec={rec} />
      {rec.type === 'source' && <SourcePanel rec={rec} />}
      {['process', 'equipment', 'hazard', 'chemical'].includes(rec.type) && <MasterRelations rec={rec} />}
      {rec.type === 'task' && (
        <div className="card card-b mb-16">
          <div className="row between"><b>진행률</b>{rec.data.dueAt && <span className="small">완료 예정 {fmtDate(rec.data.dueAt)} <Badge cls={overdue ? 'red' : 'gray'}>{dday(rec.data.dueAt)}</Badge></span>}</div>
          <div className="mt-8"><Progress value={taskProgress(rec.data)} cls={rec.data.status === '완료' ? 'green' : overdue ? 'orange' : ''} /></div>
          <div className="mt-16"><div className="label">세부 업무 체크리스트 {rec.data.subtasks?.length ? '(완료 비율로 진행률 자동 계산)' : ''}</div>
            {store.canEdit ? <TaskSubtasks rec={rec} /> : (rec.data.subtasks || []).map((s, i) => <div key={i}>{s.done ? '☑' : '☐'} {s.text}</div>)}</div>
        </div>
      )}
      {rec.type === 'task' && <TaskFlow rec={rec} />}
      {rec.type === 'task' && <TaskFollowPanel rec={rec} />}
      {rec.type === 'ai' && <AiResult rec={rec} target={store.get(rec.data.targetId)} />}

      <div className="card">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        <div className="card-b">
          {tab === 'basic' && (rec.type === 'checklist' ? <ChecklistRunner rec={rec} /> : <InfoBlock rec={rec} fields={rec.type === 'task' ? basicFields.filter((f) => f.type !== 'subtasks') : basicFields} />)}
          {tab === 'info' && <InfoBlock rec={rec} fields={basicFields} />}
          {tab === 'analysis' && <>
            {rec.type === 'law_change' && <div className="mb-16"><h3 className="mb-8">공식 원문 — 개정 전후 조문</h3>
              {rec.data.before || rec.data.after ? <DiffView before={rec.data.before} after={rec.data.after} /> : <div className="notice warn">개정 전후 원문 비교 불가 — {rec.data.compareNote || (rec.data.compareState && rec.data.compareState !== '비교 완료' ? rec.data.compareState : '개정 전·후 조문 원문이 등록되지 않았습니다')}. 국가법령정보센터 신구법 비교에서 확인하세요.</div>}</div>}
            {rec.type === 'law_change' && <h3 className="mb-8">해설·분석 <span className="small muted">(AI 표시가 있는 내용은 검토 전 초안 — 원문과 대조 필요)</span></h3>}
            <InfoBlock rec={rec} fields={analysisFields} />
          </>}
          {tab === 'versions' && <LawVersions rec={rec} />}
          {tab === 'impact' && <ImpactPanel rec={rec} />}
          {tab === 'apply' && <LawReviewPanel rec={rec} />}
          {tab === 'use' && <IncidentUsePanel rec={rec} onImpactTab={() => setTab('impact')} />}
          {tab === 'holdings' && <SiteHoldings site={rec} />}
          {tab === 'legal' && <SiteLegal site={rec} />}
          {tab === 'laws' && <SiteRelated site={rec} types={['law_change']} title="관련 법령 변경사항" empty="등록된 공정·설비·위험요인과 일치하는 법령 변경사항이 없습니다." />}
          {tab === 'incidents' && <SiteRelated site={rec} types={['incident']} title="유사 사고사례" />}
          {tab === 'review' && <SiteReview site={rec} />}
          {tab === 'impacts' && <SiteImpacts site={rec} />}
          {tab === 'tasks' && <>{store.canEdit && <div className="row mb-8"><button className="btn sm primary" onClick={newTask}>+ 후속조치 업무 등록</button><button className="btn sm" onClick={() => setModal('link-task')}>기존 업무 연결</button></div>}<LinkedList rec={rec} type="task" emptyText="연결된 업무·후속조치가 없습니다." /></>}
          {tab === 'contents' && <>{store.canEdit && <div className="row mb-8"><button className="btn sm primary" onClick={newContent}>+ 콘텐츠 제작 과제 등록</button><button className="btn sm" onClick={() => setModal('link-content')}>기존 콘텐츠 연결</button></div>}<LinkedList rec={rec} type="content" emptyText="연결된 콘텐츠 제작 과제가 없습니다. 하나의 정보로 교육자료·포스터·웹툰·TBM 등 여러 콘텐츠를 만들 수 있습니다." /></>}
          {tab === 'links' && <>{store.canEdit && <div className="row mb-8"><button className="btn sm" onClick={() => setModal('link')}>+ 관련 자료 연결</button></div>}<LinkedList rec={rec} /><RelatedSuggest rec={rec} /></>}
          {tab === 'files' && <Attachments rec={rec} />}
          {tab === 'bundle' && <TaskBundle rec={rec} onLink={() => setModal('link')} />}
          {tab === 'history' && <HistoryPanel rec={rec} />}
          {tab === 'ai' && <AiPanel rec={rec} tasks={aiTasks} />}
        </div>
      </div>
      {modal === 'memo' && <QuickMemo rec={rec} onClose={() => setModal(null)} />}
      {modal === 'to-report' && <ReportNoteModal rec={rec} onClose={() => setModal(null)} />}
      {modal === 'flag' && <FlagChecklistModal rec={rec} onClose={() => setModal(null)} />}
      {modal === 'link' && <LinkPicker rec={rec} onClose={() => setModal(null)} />}
      {modal === 'link-task' && <LinkPicker rec={rec} types={['task']} onClose={() => setModal(null)} />}
      {modal === 'link-content' && <LinkPicker rec={rec} types={['content']} onClose={() => setModal(null)} />}
    </div>
  );
}

export { entityPath };

// 4.5-H 사고사례 업무 흐름: 15단계별 원문·추정·생성 자료 구분, 필요한 업무만 골라 한 번에 등록(규칙 기반, AI 호출 없음)
function IncidentFlowPanel({ rec }) {
  const store = useStore();
  const steps = incidentFlow(rec, { linked: (id) => store.linked(id), list: (t) => store.list(t) });
  const [pick, setPick] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const state = Object.fromEntries(steps.map((s) => [s.key, s.state]));
  const make = async () => {
    const chosen = FLOW_TASKS.filter((t) => pick.has(t.key) && state[t.key] !== 'made');
    if (!chosen.length) return;
    if (!(await store.confirm(`선택한 업무 ${chosen.length}건을 '미착수'로 등록하고 이 사고사례와 연결합니다. 담당자는 등록 후 지정합니다. 계속할까요?`, { ok: '등록' }))) return;
    setBusy(true);
    try {
      const base = titleOf(rec).replace(/^\[DEMO\]\s*/, '');
      let made = 0; let dup = 0; // 5.5-G 같은 업무가 처리 중이면(409) 건너뛰고 나머지는 계속 등록
      for (const t of chosen) {
        try { await api.post('/api/records', { type: 'task', links: [rec.id], data: { title: `${t.title} ${base}`.slice(0, 200), taskType: t.taskType, industries: rec.data.industries || [], status: '미착수', startAt: kstToday(), priority: rec.data.priority || '일반', memo: `${t.memo}\n근거: ${rec.code} ${base}` } }); made++; } catch (e) { if (e.status === 409) { dup++; continue; } throw e; }
      }
      await store.sync(); setPick(new Set()); store.toast(`업무 ${made}건을 등록했습니다.${dup ? ` 같은 업무가 처리 중인 ${dup}건은 건너뛰었습니다.` : ''}`);
    } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  // 5.5-C 시나리오 2: 수시위험성평가·특별점검표를 이 화면에서 바로 작성(목록으로 이동해 새로 만들고 다시 연결하던 이동 제거)
  // 빈도·강도·점검 결과는 담당자가 입력한다(사고 자료로 점수를 만들지 않음).
  const base0 = titleOf(rec).replace(/^\[DEMO\]\s*/, '');
  const openStep = {
    ra: () => store.openForm({ type: 'ra', links: [rec.id], defaults: { title: `[수시위험성평가] ${base0}`.slice(0, 200), section: '수시위험성평가', industries: rec.data.industries || [], reviewFlag: true } }),
    checklist: () => store.openForm({ type: 'checklist', links: [rec.id], defaults: { title: `[특별점검] ${base0}`.slice(0, 200) } }),
  };
  return (
    <div className="card card-b mb-16" data-testid="incident-flow">
      <h3>사고사례 대응 흐름</h3>
      <p className="small muted">원문·공식 값, 추정(검토 전), 생성된 자료를 구분합니다. 이미 만든 자료는 다시 만들지 않고 연결된 자료를 보여 줍니다. 각 결과물은 기존 제작 기능(PPT·홍보물·보고서)이 같은 근거 자료를 재사용합니다.</p>
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>#</th><th>단계</th><th>상태</th><th>내용·자료</th></tr></thead><tbody>
        {steps.map((s) => { const [lbl, cls] = FLOW_STATE[s.state]; return (
          <tr key={s.key} data-testid={`flow-${s.key}`}><td>{s.no}</td><td>{s.label}</td><td><Badge cls={cls}>{lbl}</Badge></td>
            <td className="small">{s.note}{s.items.map((x) => <div key={x.id}><Link to={entityPath(x)}>{x.code} {titleOf(x)}</Link> <span className="muted">{x.data.status || ''}</span></div>)}
              {store.canEdit && s.go && s.state !== 'made' && <button className="btn xs ml-8" onClick={() => navigate(s.go)}>만들기</button>}
              {store.canEdit && openStep[s.key] && s.state !== 'made' && <button className="btn xs ml-8" onClick={openStep[s.key]} data-testid={`flow-form-${s.key}`}>바로 작성</button>}
              {store.canEdit && FLOW_TASKS.some((t) => t.key === s.key) && s.state !== 'made' && <label className="check small ml-8"><input type="checkbox" checked={pick.has(s.key)} onChange={(e) => setPick((p) => { const n = new Set(p); e.target.checked ? n.add(s.key) : n.delete(s.key); return n; })} /> 업무로 등록</label>}
            </td></tr>); })}
      </tbody></table></div>
      {store.canEdit && <button className="btn primary sm mt-8" disabled={busy || !pick.size} onClick={make} data-testid="flow-make">선택한 업무 등록({pick.size})</button>}
    </div>
  );
}
