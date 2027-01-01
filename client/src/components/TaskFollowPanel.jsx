// 5.5-G 업무 상세의 후속관리 패널: 11종 상태(기록 값 기준)·자동 분류·우선순위 점수 근거·관련 문서 후보(연결은 담당자)·
// 완료 후 후속정보·효과 확인 일정. 이 패널은 업무를 완료로 바꾸지 않는다.
import React, { useEffect, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { fmtDate, kstToday, ENTITIES } from '../util.js';
import { Badge, Link } from './ui.jsx';
import { followState, FOLLOW_STATE_HELP, classify, OPEN_CLASSES, priorityScore, foundOf, isOpenTask, baseState, suggestFollowupAt } from '@shared/followup.js';

const CLASS_LABEL = Object.fromEntries(OPEN_CLASSES);
export const STATE_CLS = { '기한 초과': 'red', '보완 필요': 'orange', '재검토': 'orange', '검토 요청': 'indigo', '승인 대기': 'indigo', '완료': 'green', '해당 없음': 'gray', '보류': 'gray', '진행 중': 'blue', '신규': '', '검토 예정': '' };
export const StateBadge = ({ s }) => <span title={FOLLOW_STATE_HELP[s]} data-follow-state={s}><Badge cls={STATE_CLS[s] || ''}>{s}</Badge></span>;
const pathOf = (x) => (ENTITIES[x.type] ? `/${ENTITIES[x.type].path}/${x.id}` : '');

export default function TaskFollowPanel({ rec }) {
  const store = useStore();
  const today = kstToday();
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(0);
  const s = followState(rec, today);
  const open = isOpenTask(rec);
  const cls = open ? classify(rec, today).filter((c) => !['going', 'new'].includes(c)) : [];
  const pri = open ? priorityScore(rec, today, { linkedIncidents: store.linked(rec.id, 'incident').length }) : null;
  useEffect(() => {
    let alive = true;
    api.get(`/api/tasks/${rec.id}/followup`).then((r) => alive && setInfo(r)).catch(() => alive && setInfo({ error: true }));
    return () => { alive = false; };
  }, [rec.id, rec.updatedAt]);
  async function linkTo(x) {
    setBusy(x.id);
    try {
      await api.post('/api/links', { a: rec.id, b: x.id }); await store.sync([rec.id, x.id]);
      setInfo((v) => ({ ...v, related: v.related.filter((y) => y.id !== x.id), linkedCount: (v.linkedCount || 0) + 1 }));
      store.toast('연결했습니다.');
      api.get(`/api/tasks/${rec.id}/followup`).then(setInfo).catch(() => {}); // 연결 수·사유를 서버 값으로 다시 표시
    } catch (e) { store.toast(e.message, 'error'); }
    setBusy(0);
  }
  async function setFollowup() {
    try { const r = await api.patch(`/api/records/${rec.id}`, { data: { followupAt: suggestFollowupAt(rec, today) } }); store.patchRecord(r.record); store.toast('효과 확인일을 지정했습니다. 결과는 확인 후 담당자가 입력합니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  const done = baseState(rec) === '완료';
  return (
    <div className="card card-b mb-16" data-testid="task-follow">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 6 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <b>후속관리</b><StateBadge s={s} />
          {cls.map((c) => <span key={c} data-testid={`task-follow-class-${c}`}><Badge cls={['overdue', 'stale'].includes(c) ? 'red' : 'orange'}>{CLASS_LABEL[c]}</Badge></span>)}
        </div>
        <span className="small muted">최초 발굴일 {fmtDate(foundOf(rec))}{rec.data.carriedTo ? ` · ${rec.data.carriedTo} 이월(${rec.data.carryCount || 1}회)` : ''}</span>
      </div>
      {pri && pri.score > 0 && <div className="small mt-8" data-testid="task-follow-priority">우선순위 점수 <b>{pri.score}</b> <span className="muted">— {pri.why.join(' · ')} (규칙 점수, AI 판단 아님)</span></div>}
      {done && (
        <div className="small mt-8" data-testid="task-follow-effect">
          <b>효과 확인</b>{' '}
          {rec.data.followupAt
            ? <>후속 확인일 {fmtDate(rec.data.followupAt)} {String(rec.data.followupResult || '').trim() ? <Badge cls="green">결과 입력됨</Badge> : <Badge cls={rec.data.followupAt <= today ? 'orange' : ''}>{rec.data.followupAt <= today ? '확인일 도래 — 결과 미입력' : '확인 예정'}</Badge>}</>
            : <>후속 확인일 미지정 {store.canEdit && <button className="btn xs" data-testid="task-follow-set" onClick={setFollowup}>완료일+30일로 지정</button>}</>}
          <span className="muted"> · 효과 확인 결과는 담당자가 '효과 확인 결과' 항목에 입력합니다.</span>
        </div>
      )}
      {info?.error && <div className="small muted mt-8">후속정보를 불러오지 못했습니다.</div>}
      {info && !info.error && (
        <>
          {done && (
            <div className="mt-8" data-testid="task-follow-after">
              <div className="small"><b>완료 후 새로 들어온 관련 정보</b> {info.afterDone.length ? `${info.afterDone.length}건` : '— 없음'}</div>
              {info.afterDone.map((x) => <div key={x.id} className="small">· <Link to={pathOf(x)}>{x.code} {x.title}</Link> <span className="muted">{fmtDate(x.at)} · {x.why}</span></div>)}
            </div>
          )}
          <div className="mt-8" data-testid="task-follow-related">
            <div className="small"><b>관련 문서 후보</b> {info.related.length ? `${info.related.length}건` : '— 없음'} <span className="muted">(이미 연결 {info.linkedCount}건 · 관리번호·관련 사고사례는 자동 연결)</span></div>
            {info.related.map((x) => (
              <div key={x.id} className="small row" style={{ gap: 6, alignItems: 'center' }}>
                <span>· <Link to={pathOf(x)}>{x.code} {x.title}</Link> <span className="muted">{ENTITIES[x.type]?.label} · {x.why}</span></span>
                {store.canEdit && <button className="btn xs" data-testid="task-follow-link" disabled={busy === x.id} onClick={() => linkTo(x)}>연결</button>}
              </div>
            ))}
            {!!info.related.length && <div className="small muted">{info.note}</div>}
          </div>
        </>
      )}
    </div>
  );
}
