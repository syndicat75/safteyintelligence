import { KIND_OF_CONTENT_TYPE } from '@shared/creative.js';
import React, { useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api } from '../api.js';
import { nextEffective, OPT, titleOf, fmtDate, fmtDateTime, kstToday, checklistRate, taskProgress, dday } from '../util.js';
import { SourcesMonitor } from './Monitor.jsx';
import RecordList from '../components/RecordList.jsx';
import { PageHead, Badge, Progress, Link, Empty, DemoBadge } from '../components/ui.jsx';

export function InfoPage() {
  const { query } = useRoute();
  const store = useStore();
  const t = query.infoTypes;
  const inbox = store.list('inbox').filter((r) => r.data.status === '검토 대기').length;
  return (
    <div>
      <PageHead crumb="02. 산업안전보건 정보 모니터링" title={t === '위험성평가' ? '위험성평가 관련 정보' : t || '전체 정보'} desc="자동 수집 자료는 정보 유형별로 자동 분류되어 '자동 반영(검토 전 초안)'으로 표시되며, 하나의 자료가 관련된 여러 메뉴에 함께 나타납니다. 담당자가 확인하면 '정식 등록'으로 바뀝니다. 수동 등록·URL 등록·엑셀 일괄 등록도 지원합니다.">
        {store.canGo('/inbox') && <Link className="btn" to="/inbox">수집 임시보관함 {inbox > 0 && <Badge cls="orange">{inbox}</Badge>}</Link>}
        <Link className="btn" to="/incidents">재해사례 DB</Link>
      </PageHead>
      <DraftStrip type="info" filter={(r) => !t || (r.data.infoTypes || []).includes(t)} />
      <RecordList type="info" newDefaults={t ? { infoTypes: [t] } : undefined} columns={['title', 'draftState', 'priority', 'infoTypes', 'industries', 'sourceOrg', 'reviewStatus', 'postedAt']} />
      {(!t || t === '위험성평가') && <RelatedIncidents ra={t === '위험성평가'} />}
    </div>
  );
}

// 자동 반영 초안·정식 등록 건수 요약
function DraftStrip({ type, filter = () => true }) {
  const store = useStore();
  const rows = store.list(type).filter(filter);
  const draft = rows.filter((r) => r.data.draftState === '자동 반영(검토 전 초안)').length;
  const stale = rows.filter((r) => r.data.sourceStale).length;
  return (
    <div className="card card-b mb-16 stat-strip">
      <span>전체<b>{rows.length}</b></span>
      <span>자동 반영(검토 전 초안)<b>{draft}</b></span>
      <span>정식 등록(담당자 확인)<b>{rows.length - draft}</b></span>
      {stale > 0 && <span>원문 변경 — 재확인 필요<b>{stale}</b></span>}
      <span className="small muted" style={{ alignSelf: 'center' }}>목록의 '등록 구분' 필터로 초안만 골라 검토할 수 있습니다.</span>
    </div>
  );
}

// 재해사례는 재해사례 DB(incident)에 1건만 저장하고, 전체 정보·위험성평가 관련 정보 화면에서 함께 조회
function RelatedIncidents({ ra }) {
  const store = useStore();
  const rows = store.list('incident').filter((r) => !ra || ['반영 필요', '검토 필요'].includes(r.data.raReview) || r.data.raNeeded)
    .sort((a, b) => String(b.data.disclosedAt || b.data.occurredAt || b.createdAt).localeCompare(String(a.data.disclosedAt || a.data.occurredAt || a.createdAt))).slice(0, 15);
  if (!rows.length) return null;
  return (
    <div className="card mt-16">
      <div className="card-h"><h2>{ra ? '위험성평가 반영 검토가 필요한 재해사례' : '중대재해 및 산업재해 사례'} <span className="small muted">(재해사례 DB의 같은 자료 — 중복 등록 없음)</span></h2><Link className="btn sm" to="/incidents">재해사례 전체 보기</Link></div>
      <div className="card-b tight"><table className="tbl compact"><thead><tr><th>사고명</th><th>등록 구분</th><th>재해 유형</th><th>발생일</th><th>공개일</th><th>위험성평가 반영 검토</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.id}><td><Link to={`/incidents/${r.id}`}>{r.data.title}</Link></td><td><Badge cls={r.data.draftState === '자동 반영(검토 전 초안)' ? 'orange' : 'green'}>{r.data.draftState === '자동 반영(검토 전 초안)' ? '초안' : '정식'}</Badge></td><td>{r.data.accidentType || '-'}</td><td>{fmtDate(r.data.occurredAt) || '미확인'}</td><td>{fmtDate(r.data.disclosedAt) || '-'}</td><td>{r.data.raReview || '-'}</td></tr>)}
      </tbody></table></div>
    </div>
  );
}

// 재해사례 정리할 일: 발생 시점 없음·날짜 없음·유형 후보만 있음 → 목록 필터로 이동
function IncidentGaps() {
  const store = useStore(); const rows = store.list('incident');
  const hasTime = (d) => d.occurredAt || /^\d{4}-\d{2}$/.test(d.occurredMonth || '');
  const notime = rows.filter((r) => !hasTime(r.data)).length;
  const nodate = rows.filter((r) => !hasTime(r.data) && !r.data.disclosedAt).length;
  const hint = rows.filter((r) => r.data.accidentTypeHint && (!r.data.accidentType || r.data.accidentType === '미확인')).length;
  if (!notime && !hint) return null;
  const go = (k) => (e) => { e.preventDefault(); navigate(`/incidents?${k}=1`); };
  return <div className="card card-b mb-16 stat-strip" data-testid="incident-gaps">
    <span>정리할 사례</span>
    <span><a href="/incidents?notime=1" onClick={go('notime')}>발생 시점 없음</a><b>{notime}</b></span>
    <span><a href="/incidents?nodate=1" onClick={go('nodate')}>그중 게시일도 없음(동향 집계 제외)</a><b>{nodate}</b></span>
    <span><a href="/incidents?typehint=1" onClick={go('typehint')}>유형 후보만 있음</a><b>{hint}</b></span>
    <span className="small muted" style={{ alignSelf: 'center' }}>원문에 있는 날짜·유형만 입력하세요(추정 금지). 연·월만 있으면 '발생 연·월'에 2021-03 형식.</span>
  </div>;
}

export function IncidentsPage() {
  return (
    <div>
      <PageHead crumb="02. 산업안전보건 정보 모니터링" title="중대재해 및 산업재해 사례" desc="자동 수집된 재해 자료는 발생일·업종·공정·설비·재해 유형·원인·예방대책 등으로 자동 구조화되어 초안으로 등록됩니다. 원문에 없는 항목은 추정하지 않고 '미확인'으로 표시하며, 원인이 공식 확정되지 않은 사례는 '추정'·'조사 중'·'미확인'으로 표시합니다." />
      <DraftStrip type="incident" />
      <IncidentGaps />
      <RecordList type="incident" columns={['title', 'draftState', 'accidentType', 'industries', 'occurredAt', 'occurredMonth', 'disclosedAt', 'causeStatus', 'raReview']} defaultSort="occurredAt" />
    </div>
  );
}

const CHANGE_VIEWS = {
  upcoming: { title: '시행 예정 사항', desc: '시행일(조문별 시행일 포함)이 오늘 이후인 변경사항 (가까운 순)', filter: (r, today) => !!nextEffective(r, today), sort: 'effectiveAt', dir: 'asc',
    // 조문별 시행일이 여러 개인 개정은 '다음 시행일'(오늘 이후 가장 가까운 날)을 표시·정렬 기준으로 사용
    map: (r, today) => ({ ...r, data: { ...r.data, effectiveAt: nextEffective(r, today) } }), labels: { effectiveAt: '다음 시행일' } },
  review: { title: '사내 적용 검토', desc: '검토가 완료되지 않았거나 적용 여부 판단이 필요한 변경사항', filter: (r) => r.data.reviewStatus !== '검토 완료' || r.data.applicability === '추가 검토 필요' },
  response: { title: '대응 필요 사항', desc: '대응이 필요하지만 아직 완료되지 않은 변경사항', filter: (r) => r.data.responseNeeded && !r.data.responseDone },
};
export function ChangesPage() {
  const { query } = useRoute();
  const today = kstToday();
  const v = CHANGE_VIEWS[query.view];
  return (
    <div>
      <PageHead crumb="05. 법령·제도 변경사항 분석" title={v?.title || '변경사항 목록'} desc={v?.desc || '공포일·시행일·사내 적용일을 구분하여 관리합니다. 상세 화면에서 개정 전후 비교와 후속조치·콘텐츠 등록이 가능합니다.'}>
        <Link className="btn" to="/changes/compare">개정 전후 비교</Link><Link className="btn" to="/laws">법령·지침 마스터</Link>
      </PageHead>
      <div className="btn-group mb-16">
        {[['', '전체'], ['upcoming', '시행 예정'], ['review', '사내 적용 검토'], ['response', '대응 필요']].map(([k, l]) => <button key={k} className={`btn sm ${(query.view || '') === k ? 'on' : ''}`} onClick={() => navigate(k ? `/changes?view=${k}` : '/changes')}>{l}</button>)}
      </div>
      <RecordList key={query.view || 'all'} type="law_change" preFilter={v ? (r) => v.filter(r, today) : undefined} defaultSort={v?.sort || 'updatedAt'} defaultDir={v?.dir || 'desc'} mapRecord={v?.map ? (r) => v.map(r, today) : undefined} colLabels={v?.labels} columns={['title', 'lawId', 'changeType', 'promulgatedAt', 'effectiveAt', 'applicability']} />
    </div>
  );
}

export function LawsPage() {
  const store = useStore();
  return (
    <div>
      <PageHead crumb="05. 법령·제도 변경사항 분석" title="법령·지침 마스터" desc="법령·고시·지침별로 개정 이력을 버전별로 축적합니다. 자동 추적 대상은 국가법령정보센터 Open API로 최근 1년 제·개정 이력을 소급 수집하고 직전 버전과 조문을 비교합니다. 직전 버전을 확보하지 못하면 '비교 불가'로 표시합니다.">
        {store.canEdit && <LawBackfillButton />}
      </PageHead>
      <RecordList type="law" columns={['name', 'kind', 'ministry']} cardExtra={(r) => <span className="small muted">개정 이력 {store.list('law_change').filter((c) => c.data.lawId === r.id).length}건</span>} />
    </div>
  );
}

function LawBackfillButton() {
  const store = useStore();
  const [busy, setBusy] = useState(false);
  async function run() {
    if (!(await store.confirm('자동 추적 대상 법령의 최근 1년 제·개정 이력을 국가법령정보센터에서 소급 수집합니다.\n이미 수집한 버전은 건너뜁니다. 계속할까요?', { ok: '소급 수집' }))) return;
    setBusy(true);
    try {
      const r = await api.post('/api/laws/backfill', {});
      await store.sync();
      const err = r.results.find((x) => x.error);
      const made = r.results.reduce((a, x) => a + (x.created || 0), 0);
      store.toast(err ? `소급 수집 실패: ${err.name} — ${err.error}` : `소급 수집 완료: 법령 ${r.results.length}건 확인, 변경사항 ${made}건 등록${r.pending.length ? ` · 남은 ${r.pending.length}건은 다시 실행하세요` : ''}`, err ? 'error' : 'ok');
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy(false);
  }
  return <button className="btn primary" disabled={busy} onClick={run}>{busy ? '소급 수집 중…' : '최근 1년 제·개정 이력 소급 수집'}</button>;
}

export function TasksPage() {
  const { query } = useRoute();
  const store = useStore();
  // 5.5-B 안내는 권한에 맞게: 카드 끌기 상태 변경은 편집 권한(관리자·담당자)만 가능
  const desc = `완료 예정일이 지난 미완료 업무는 자동으로 '기한 초과'로 표시됩니다. ${store.canEdit ? '칸반 보기에서 카드를 끌어 상태를 변경할 수 있습니다.' : store.isSiteUser ? '배정된 업무는 상세 화면의 진행 단계에서 접수·조치결과를 등록합니다.' : '조회 전용 계정은 상태를 바꿀 수 없습니다.'}`;
  return (
    <div>
      <PageHead crumb="07" title="업무 및 후속조치 관리" desc={desc}>
        <div className="btn-group">
          <button className={`btn sm ${!query.open && !query.overdue ? 'on' : ''}`} onClick={() => navigate('/tasks')}>전체</button>
          <button className={`btn sm ${query.open ? 'on' : ''}`} onClick={() => navigate('/tasks?open=1')}>미완료</button>
          <button className={`btn sm ${query.overdue ? 'on' : ''}`} onClick={() => navigate('/tasks?overdue=1')}>기한 초과</button>
        </div>
        <Link className="btn sm" to="/tasks/followup">후속관리</Link>
      </PageHead>
      <RecordList type="task" kanbanField="status" defaultSort="dueAt" columns={['title', 'taskType', 'priority', 'assignee', 'status', 'progress', 'dueAt']}
        cardExtra={(r) => <Progress value={taskProgress(r.data)} cls={r.data.status === '완료' ? 'green' : ''} />} />
    </div>
  );
}

export function ContentsPage() {
  const { query } = useRoute();
  const t = query.contentType;
  return (
    <div>
      <PageHead crumb="06. 안전보건 콘텐츠 제작" title={t || (query.status === '주제 발굴' ? '콘텐츠 제작 주제' : '전체 콘텐츠 제작 과제')} desc="수집 정보·재해사례·법령 변경사항 상세화면에서 콘텐츠 제작 과제를 바로 등록할 수 있습니다.">
        <Link className="btn" to="/contents/plan">정기교육 연간계획</Link>
        {KIND_OF_CONTENT_TYPE[t] && store.canGo('/creative/new') && <Link className="btn" to={`/creative/new?kind=${encodeURIComponent(KIND_OF_CONTENT_TYPE[t])}`}>{KIND_OF_CONTENT_TYPE[t]} 만들기</Link>}
      </PageHead>
      <RecordList type="content" kanbanField="status" newDefaults={t ? { contentType: t } : query.status ? { status: query.status } : undefined} defaultSort="dueAt" columns={['title', 'contentType', 'status', 'priority', 'dueAt']} />
    </div>
  );
}

export function EduPlanPage() {
  const store = useStore();
  const [year, setYear] = useState(Number(kstToday().slice(0, 4)));
  const list = store.list('content').filter((c) => c.data.contentType === '정기 안전보건교육' && Number(c.data.eduYear) === year);
  const total = list.reduce((a, c) => a + (Number(c.data.eduHours) || 0), 0);
  return (
    <div>
      <PageHead crumb="06. 안전보건 콘텐츠 제작" title={`${year}년 정기 안전보건교육 연간계획`} desc="정기 안전보건교육 콘텐츠의 교육 월·대상·시간을 관리합니다. 교육시간 기준은 관련 법령 원문을 확인하여 계획하세요.">
        <button className="btn sm" onClick={() => setYear(year - 1)}>‹ {year - 1}</button><button className="btn sm" onClick={() => setYear(year + 1)}>{year + 1} ›</button>
        {store.canEdit && <button className="btn primary" onClick={() => store.openForm({ type: 'content', defaults: { contentType: '정기 안전보건교육', eduYear: year, status: '제작 예정' } })}>+ 교육 계획 추가</button>}
      </PageHead>
      <div className="card card-b mb-16 stat-strip"><span>계획 건수<b>{list.length}</b></span><span>총 교육시간<b>{total}시간</b></span><span>배포 완료<b>{list.filter((c) => c.data.status === '배포 완료').length}</b></span></div>
      <div className="grid g4">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
          const items = list.filter((c) => Number(c.data.eduMonth) === m);
          return (
            <div key={m} className="card">
              <div className="card-h"><h3>{m}월</h3><span className="small muted">{items.reduce((a, c) => a + (Number(c.data.eduHours) || 0), 0)}시간</span></div>
              <div className="card-b">
                {items.length ? items.map((c) => <div key={c.id} className="mb-8"><Link to={`/contents/${c.id}`}><DemoBadge rec={c} /> {c.data.title}</Link><div className="row small" style={{ gap: 4 }}><Badge v={c.data.status} /><span className="muted">{c.data.audience} · {c.data.eduHours || 0}h</span></div></div>) : <span className="small muted">계획 없음</span>}
                {store.canEdit && <button className="btn xs ghost mt-8" onClick={() => store.openForm({ type: 'content', defaults: { contentType: '정기 안전보건교육', eduYear: year, eduMonth: m, status: '제작 예정' } })}>+ 추가</button>}
              </div>
            </div>
          );
        })}
      </div>
      {list.filter((c) => !c.data.eduMonth).length > 0 && <div className="notice warn mt-16">교육 월이 지정되지 않은 계획 {list.filter((c) => !c.data.eduMonth).length}건이 있습니다.</div>}
    </div>
  );
}

export function RaPage() {
  const { query } = useRoute();
  const store = useStore();
  const section = query.section;
  const ra = store.list('ra');
  return (
    <div>
      <PageHead crumb="03. 위험성평가" title={section || '위험성평가 업무 지원'} desc="위험성평가 관련 정보·지침·참고자료·후속조치·심사 대비 업무를 통합 관리합니다.">
        <Link className="btn" to="/certs/hub">인정·재인정심사 관리</Link>
        <Link className="btn" to={`/checklists?ctype=${encodeURIComponent('우수사업장 재인정심사 대비')}`}>재인정 대비 체크리스트</Link>
      </PageHead>
      {!section && (
        <div className="grid g3 mb-16">
          {OPT.raSections.map((s) => {
            const items = ra.filter((r) => r.data.section === s);
            return <button key={s} className="kpi" onClick={() => navigate(`/ra?section=${encodeURIComponent(s)}`)}><div className="k">{s}</div><div className="v">{items.length}<small>건</small></div><div className="s">{items.filter((r) => r.data.reviewFlag).length ? `검토 필요 ${items.filter((r) => r.data.reviewFlag).length}건` : '세부 항목: ' + OPT.raTopics[s].slice(0, 3).join(', ') + '…'}</div></button>;
          })}
          <button className="kpi" onClick={() => navigate('/certs/hub')}><div className="k">인정·재인정심사</div><div className="v">{store.list('cert').length}<small>건</small></div><div className="s">사업장별 심사 대비 현황</div></button>
        </div>
      )}
      {section && (
        <div className="card card-b mb-16"><div className="small muted mb-8">세부 항목</div><div className="row" style={{ gap: 6 }}>{OPT.raTopics[section]?.map((t) => <button key={t} className={`btn xs ${query.topic === t ? 'on primary' : ''}`} onClick={() => navigate(`/ra?section=${encodeURIComponent(section)}${query.topic === t ? '' : `&topic=${encodeURIComponent(t)}`}`)}>{t} ({ra.filter((r) => r.data.section === section && r.data.topic === t).length})</button>)}</div></div>
      )}
      <RecordList type="ra" newDefaults={section ? { section, topic: query.topic || '' } : undefined} columns={['title', 'section', 'topic', 'year', 'dueAt']} hideFilters={section ? ['section'] : []}
        cardExtra={(r) => r.data.reviewFlag && <Badge cls="orange">검토 필요</Badge>} />
    </div>
  );
}

export function ChecklistsPage() {
  const { query } = useRoute();
  const store = useStore();
  const tpl = query.tpl === '1';
  const templates = store.list('checklist').filter((c) => c.data.isTemplate);
  return (
    <div>
      <PageHead crumb="09" title={query.ctype ? query.ctype : '체크리스트'} desc="템플릿을 저장·복제하여 반복 사용합니다. 완료율은 '해당 없음' 항목을 제외하고 자동 계산됩니다.">
        <div className="btn-group"><button className={`btn sm ${!tpl ? 'on' : ''}`} onClick={() => navigate('/checklists')}>체크리스트</button><button className={`btn sm ${tpl ? 'on' : ''}`} onClick={() => navigate('/checklists?tpl=1')}>템플릿 ({templates.length})</button></div>
      </PageHead>
      {!tpl && store.canEdit && templates.length > 0 && (
        <div className="card card-b mb-16"><div className="small muted mb-8">템플릿으로 새 체크리스트 만들기</div><div className="row" style={{ gap: 6 }}>{templates.filter((t) => !query.ctype || t.data.ctype === query.ctype).map((t) => <button key={t.id} className="btn xs" onClick={async () => { const r = await api.post(`/api/records/${t.id}/duplicate`, { fromTemplate: true }); await store.sync(); navigate(`/checklists/${r.record.id}`); }}>{t.data.ctype}</button>)}</div></div>
      )}
      <RecordList key={tpl ? 't' : 'c'} type="checklist" preFilter={(r) => !!r.data.isTemplate === tpl} hideFilters={['isTemplate']} newDefaults={{ isTemplate: tpl, ctype: query.ctype || '' }} columns={['title', 'ctype', 'site', 'dueAt']} allowImport={false}
        cardExtra={(r) => <Progress value={checklistRate(r.data.items) ?? 0} cls={checklistRate(r.data.items) === 100 ? 'green' : ''} />} />
    </div>
  );
}

export function LibraryPage() {
  const store = useStore();
  const { query } = useRoute();
  return (
    <div>
      <PageHead crumb="11" title={query.category || '자료실'} desc="PDF·PPTX·DOCX·XLSX·HWP·이미지 파일을 등록합니다. PDF·이미지는 미리보기, 그 외 형식은 다운로드를 제공합니다. 자료 등록 후 상세화면의 첨부자료 탭에서 파일을 올리세요." />
      <div className="row mb-16" style={{ gap: 6 }}>{OPT.docCategories.map((c) => <button key={c} className={`btn xs ${query.category === c ? 'primary' : ''}`} onClick={() => navigate(query.category === c ? '/library' : `/library?category=${encodeURIComponent(c)}`)}>{c} ({store.list('doc').filter((d) => d.data.category === c).length})</button>)}</div>
      <RecordList type="doc" newDefaults={query.category ? { category: query.category } : undefined} columns={['title', 'category', 'version', 'isLatest', 'inUse']}
        cardExtra={(r) => <span className="small muted">첨부 {store.filesOf(r.id).length}개 · 연결 {store.linkedIds(r.id).length}건</span>} />
    </div>
  );
}

export function SourcesPage() {
  const store = useStore();
  const [logs, setLogs] = useState(null);
  return (
    <div>
      <PageHead crumb="12" title="정보 수집처 관리" desc="수집 기관별 수집 방식(공식 RSS·Open API·공개 조회·파일·수동)과 연결 상태를 관리합니다. 수집 자료는 자동 정보 수집함에 쌓이며 담당자 검토 후 정식 등록됩니다.">
        <button className="btn" onClick={async () => setLogs((await api.get('/api/collect/logs')).logs)}>전체 수집 기록</button>
        <Link className="btn" to="/inbox">자동 정보 수집함</Link>
      </PageHead>
      <div className="notice info mb-16"><div><b>자동 수집 안내</b> — 매일 06:10(KST) 정기 작업이 '사용' 상태의 자동 수집처를 수집 주기에 맞춰 확인합니다(수집 하루 1회, AI 분석은 별도 예약). 마지막 성공 이후 자료만 가져오고, 처음에는 '최초 수집 대상 기간'만큼 과거 자료를 확인합니다. 시간이 부족하면 남은 작업을 다음 실행에서 이어서 처리합니다. 공식 RSS·Open API를 우선 사용하며, 로그인·접근제한이 있는 사이트는 수집하지 않습니다. 자동 수집 자료는 검토 없이 확정 정보로 처리되지 않습니다.</div></div>
      <SourcesMonitor />
      <RecordList type="source" columns={['name', 'category', 'method', 'automation', 'active']} allowImport
        cardExtra={(r) => { const c = store.collect.find((x) => x.id === r.id) || {}; return <span className="small muted">마지막 성공: {c.lastSuccessAt ? fmtDateTime(c.lastSuccessAt) : '없음'}{c.lastOk === false && <> · <Badge cls="red">최근 실패</Badge></>}</span>; }} />
      {logs && (
        <div className="card mt-16"><div className="card-h"><h2>수집 기록 (최근 200건)</h2><button className="btn sm ghost" onClick={() => setLogs(null)}>닫기</button></div>
          {logs.length ? <div className="table-wrap"><table className="tbl compact"><thead><tr><th>일시</th><th>수집처</th><th>결과</th><th>신규</th><th>변경</th><th>메시지</th></tr></thead><tbody>{logs.map((l) => <tr key={l.id}><td className="small nowrap">{fmtDateTime(l.at)}</td><td>{store.get(l.source_id)?.data.name || '-'}</td><td>{l.ok ? <Badge cls="green">성공</Badge> : <Badge cls="red">실패</Badge>}</td><td>{l.new_count}</td><td>{l.changed_count}</td><td className="small">{l.message}</td></tr>)}</tbody></table></div> : <Empty>수집 기록이 없습니다.</Empty>}
        </div>
      )}
    </div>
  );
}

export function InboxPage() {
  const store = useStore();
  const { query } = useRoute();
  const status = query.status ?? '검토 대기';
  const items = store.list('inbox').filter((r) => !status || r.data.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [sel, setSel] = useState(new Set());
  async function accept(r) { try { const x = await api.post(`/api/inbox/${r.id}/accept`, {}); await store.sync(); store.toast('정식 등록되었습니다.'); return x; } catch (e) { store.toast(e.message, 'error'); } }
  async function exclude(ids) { try { await api.post('/api/records/bulk-update', { ids, patch: { status: '제외' } }); await store.sync(ids); setSel(new Set()); } catch (e) { store.toast(e.message, 'error'); } }
  return (
    <div>
      <PageHead crumb="02. 산업안전보건 정보 모니터링" title="수집 임시보관함" desc="자동 수집된 자료입니다. 관리자가 원문을 확인한 뒤 정식 정보로 등록하세요. 등록 전에는 대시보드·보고서 집계에 포함되지 않습니다.">
        <Link className="btn" to="/sources">수집처 관리</Link>
      </PageHead>
      <div className="card">
        <div className="toolbar">
          <div className="btn-group">{['검토 대기', '정식 등록', '제외', ''].map((s) => <button key={s} className={`btn sm ${status === s ? 'on' : ''}`} onClick={() => navigate(`/inbox?status=${encodeURIComponent(s)}`)}>{s || '전체'} ({store.list('inbox').filter((r) => !s || r.data.status === s).length})</button>)}</div>
          <div className="grow" />
          {sel.size > 0 && store.canEdit && <><button className="btn sm" onClick={async () => { for (const id of sel) await accept(store.get(id)); setSel(new Set()); }}>선택 {sel.size}건 정식 등록</button><button className="btn sm" onClick={() => exclude([...sel])}>선택 제외</button></>}
        </div>
        {!items.length ? <Empty>{status === '검토 대기' ? '검토 대기 중인 수집 자료가 없습니다. 자동 수집은 정보 수집처에 RSS/Atom 피드를 설정해야 동작합니다.' : '자료가 없습니다.'}</Empty> : (
          <table className="tbl"><thead><tr><th className="chk" /><th>제목</th><th className="hide-sm">수집처</th><th className="hide-sm">게시일</th><th>상태</th><th /></tr></thead>
            <tbody>{items.map((r) => (
              <tr key={r.id}>
                <td className="chk"><input type="checkbox" checked={sel.has(r.id)} onChange={() => setSel((s) => { const n = new Set(s); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n; })} aria-label="선택" /></td>
                <td><div className="t-title" onClick={() => navigate(`/inbox/${r.id}`)}><DemoBadge rec={r} /> {r.data.title}</div><div className="row small" style={{ gap: 4 }}>{r.data.important && <Badge cls="orange">중요 키워드</Badge>}{r.data.changed && <Badge cls="indigo">변경 감지</Badge>}<span className="muted">수집 {fmtDateTime(r.createdAt)}</span></div></td>
                <td className="hide-sm">{store.get(r.data.sourceId)?.data.name || '-'}</td><td className="hide-sm nowrap">{fmtDate(r.data.publishedAt)}</td><td><Badge v={r.data.status} /></td>
                <td className="nowrap" style={{ textAlign: 'right' }}>{r.data.url && <a className="btn xs" href={r.data.url} target="_blank" rel="noopener noreferrer">원문</a>} {store.canEdit && r.data.status === '검토 대기' && <><button className="btn xs primary" onClick={async () => { const x = await accept(r); if (x) navigate(`/info/${x.record.id}`); }}>정식 등록</button> <button className="btn xs" onClick={() => exclude([r.id])}>제외</button></>}{r.data.infoId && <Link className="btn xs" to={`/info/${r.data.infoId}`}>등록 정보</Link>}</td>
              </tr>))}</tbody></table>
        )}
      </div>
    </div>
  );
}

export function EventsPage() {
  return (
    <div>
      <PageHead crumb="08. 안전보건 캘린더" title="직접 등록 일정" desc="법령 시행일·업무 완료 예정일 등은 각 자료에서 자동으로 캘린더에 표시되므로, 여기에는 그 외 일정만 등록하세요."><Link className="btn" to="/calendar">캘린더 보기</Link></PageHead>
      <RecordList type="event" columns={['title', 'kind', 'date']} defaultSort="date" />
    </div>
  );
}

export function AiListPage() {
  return (
    <div>
      <PageHead title="AI 분석 결과" desc="AI가 생성한 분석 초안 목록입니다. 공식 정보가 아니며 담당자 검토 후 확정해야 합니다." />
      <RecordList type="ai" allowImport={false} columns={['title', 'task', 'status']} />
    </div>
  );
}

export { dday };
