// 3.5-L 시스템 상태 진단 · 3.5-M 관리자 초기 설정 도우미 (관리자 전용)
// 서버 /api/system/diag: 저장된 상태와 환경변수 '설정 여부'만 사용. 외부 API 호출·유료 호출 없음.
import React, { useEffect, useState } from 'react';
import { useStore, useRoute, setQuery } from '../store.jsx';
import { api } from '../api.js';
import { Badge, PageHead, Link, Spinner } from '../components/ui.jsx';
import { DIAG_STATES, SETUP_LEVELS, kst } from '@shared/sysDiag.js';

export function SystemPage() {
  const store = useStore();
  const { query } = useRoute();
  const tab = query.tab === 'setup' ? 'setup' : 'diag';
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = async () => { setErr(''); try { setD(await api.get('/api/system/diag')); } catch (e) { setErr(e.message); } };
  useEffect(() => { if (store.isAdmin) load(); }, [store.isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!store.isAdmin) return <div className="card"><div className="card-b">관리자 전용 화면입니다.</div></div>;
  return (
    <div>
      <PageHead crumb="17. 환경설정" title={tab === 'setup' ? '관리자 초기 설정 도우미' : '시스템 상태 진단'} desc="저장된 실행 기록과 환경변수 설정 여부만으로 판단합니다(외부 API를 호출하지 않으며 유료 호출 없음). '설정됨'과 '실제 연결 확인'은 구분해 표시합니다.">
        <button className="btn" onClick={load} data-testid="diag-reload">새로 고침</button>
      </PageHead>
      <div className="row mb-16" style={{ gap: 6 }}>
        <button className={`btn sm ${tab === 'diag' ? 'primary' : ''}`} onClick={() => setQuery({ tab: undefined })}>시스템 상태 진단</button>
        <button className={`btn sm ${tab === 'setup' ? 'primary' : ''}`} onClick={() => setQuery({ tab: 'setup' })}>초기 설정 도우미</button>
      </div>
      {err && <div className="notice warn mb-8">진단 정보를 불러오지 못했습니다: {err}</div>}
      {!d && !err && <Spinner />}
      {d && tab === 'diag' && <Diag d={d.diag} at={d.facts.at} />}
      {d && tab === 'setup' && <Setup s={d.setup} />}
    </div>
  );
}

function Diag({ d, at }) {
  const groups = [...new Set(d.items.map((x) => x.group))];
  return (
    <div data-testid="diag">
      <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}>
        {Object.entries(DIAG_STATES).map(([k, v]) => <Badge key={k} cls={v.cls}>{v.label} {d.counts[k]}</Badge>)}
        <span className="small muted">진단 시각 {kst(at)}</span>
      </div>
      {groups.map((g) => (
        <div key={g} className="card mb-16"><div className="card-h"><h2>{g}</h2></div>
          <div className="card-b tight"><div className="table-wrap"><table className="tbl compact"><thead><tr><th>항목</th><th>상태</th><th>내용</th><th className="hide-sm">조치 방법</th></tr></thead>
            <tbody>{d.items.filter((x) => x.group === g).map((x) => (
              <tr key={x.key} data-testid={`diag-${x.key}`} data-state={x.state}>
                <td className="nowrap"><b>{x.label}</b></td>
                <td className="nowrap"><Badge cls={DIAG_STATES[x.state].cls}>{DIAG_STATES[x.state].label}</Badge></td>
                <td className="small">{x.detail}</td>
                <td className="small hide-sm">{x.fix || (x.link ? null : <span className="muted">-</span>)}{x.link ? <> <Link to={x.link}>이동 →</Link></> : null}</td>
              </tr>))}</tbody></table></div></div></div>
      ))}
    </div>
  );
}

function Setup({ s }) {
  return (
    <div data-testid="setup">
      <div className="card mb-16"><div className="card-b">
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          <b data-testid="setup-progress">필수 설정 {s.requiredDone}/{s.required} ({s.percent}%)</b>
          <div className="grow" style={{ height: 10, background: 'var(--surface-2)', borderRadius: 4, overflow: 'hidden' }}><div style={{ width: `${s.percent}%`, height: '100%', background: s.percent === 100 ? 'var(--green)' : 'var(--series-1)' }} /></div>
        </div>
        <div className="small muted mt-8">진행률은 '필수' 항목만으로 계산합니다. 권장·선택·외부 승인 항목은 진행률에 넣지 않습니다. 환경변수 값은 이 화면에 표시되지 않습니다.</div>
      </div></div>
      {Object.entries(SETUP_LEVELS).map(([lv, label]) => (
        <div key={lv} className="card mb-16"><div className="card-h"><h2>{label}</h2><span className="small muted">{s.items.filter((x) => x.level === lv && x.done).length}/{s.items.filter((x) => x.level === lv).length} 완료</span></div>
          <div className="card-b tight"><div className="table-wrap"><table className="tbl compact"><thead><tr><th>상태</th><th>작업</th><th className="hide-sm">이유</th><th>위치·방법</th><th className="hide-sm">완료 확인</th><th className="hide-sm">미설정 시</th><th className="hide-sm">비용</th></tr></thead>
            <tbody>{s.items.filter((x) => x.level === lv).map((x) => (
              <tr key={x.key} data-testid={`setup-${x.key}`} data-done={x.done ? '1' : '0'}>
                <td className="nowrap">{x.done ? <Badge cls="green">완료</Badge> : <Badge cls={lv === 'required' ? 'red' : 'gray'}>미완료</Badge>}</td>
                <td><b>{x.title}</b></td><td className="small hide-sm">{x.why}</td>
                <td className="small">{x.where}<div className="muted">{x.how}</div></td>
                <td className="small hide-sm">{x.verify}</td><td className="small hide-sm">{x.ifNot}</td><td className="small hide-sm">{x.cost}</td>
              </tr>))}</tbody></table></div></div></div>
      ))}
    </div>
  );
}
