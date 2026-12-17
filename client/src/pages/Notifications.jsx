import React, { useEffect, useState } from 'react';
import { useStore, navigate } from '../store.jsx';
import { api } from '../api.js';
import { fmtDateTime } from '../util.js';
import { PageHead, Empty, Badge, Pager } from '../components/ui.jsx';

export const NOTIF_KIND = {
  important: ['중요 정보', 'red'], unreviewed: ['검토 지연', 'orange'], effective: ['일정 임박', 'orange'],
  law: ['법령 변경', 'blue'], overdue: ['기한 초과', 'red'], cert: ['심사·유효기간', 'indigo'], content: ['콘텐츠 일정', 'blue'],
  collect: ['수집 정보', 'blue'], 'collect-fail': ['수집 실패', 'red'], report: ['월간 보고서', 'green'],
};
export const kindOf = (k) => NOTIF_KIND[k] || ['알림', 'gray'];

export async function openNotification(n, store) {
  if (!n.read_at) { try { await api.post(`/api/notifications/${n.id}/read`); store.loadNotifications(); } catch { /* ignore */ } }
  if (n.link) navigate(n.link);
}

export default function NotificationsPage() {
  const store = useStore();
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const load = () => api.get('/api/notifications').then((r) => setRows(r.notifications)).catch((e) => store.toast(e.message, 'error'));
  useEffect(() => { load(); }, [store.unread]); // eslint-disable-line
  if (!rows) return null;
  const list = rows.filter((n) => (filter === 'unread' ? !n.read_at : filter === 'read' ? !!n.read_at : true));
  const shown = list.slice((page - 1) * 30, page * 30);
  const toggle = async (n) => { await api.post(`/api/notifications/${n.id}/${n.read_at ? 'unread' : 'read'}`); store.loadNotifications(); load(); };
  return (
    <div>
      <PageHead title="알림센터" desc="시스템이 등록 자료를 점검해 생성한 내부 알림입니다. 같은 대상·같은 시점의 알림은 한 번만 생성됩니다.">
        <button className="btn" onClick={async () => { const r = await api.post('/api/notifications/refresh'); store.toast(`점검 완료 (신규 ${r.created}건)`); store.loadNotifications(); load(); }}>지금 점검</button>
        <button className="btn" onClick={async () => { await api.post('/api/notifications/read-all'); store.loadNotifications(); load(); }}>모두 읽음 처리</button>
      </PageHead>
      <div className="card">
        <div className="card-h"><div className="btn-group">{[['all', `전체 ${rows.length}`], ['unread', `읽지 않음 ${rows.filter((n) => !n.read_at).length}`], ['read', '읽음']].map(([k, l]) => <button key={k} className={`btn sm ${filter === k ? 'on' : ''}`} onClick={() => { setFilter(k); setPage(1); }}>{l}</button>)}</div></div>
        {!list.length ? <Empty icon="🔔">알림이 없습니다.</Empty> : shown.map((n) => {
          const [kl, kc] = kindOf(n.kind);
          return (
            <div key={n.id} className={`notif-item ${n.read_at ? '' : 'unread'}`} onClick={() => openNotification(n, store).then(load)}>
              <Badge cls={kc}>{kl}</Badge>
              <div className="grow"><div className="ttl">{n.title}</div>{n.body && <div className="small muted">{n.body}</div>}<div className="small muted">{fmtDateTime(n.created_at)}</div></div>
              <button className="btn xs" onClick={(e) => { e.stopPropagation(); toggle(n); }}>{n.read_at ? '읽지 않음으로' : '읽음'}</button>
            </div>
          );
        })}
        {list.length > 30 && <Pager page={page} total={list.length} size={30} onPage={setPage} />}
      </div>
    </div>
  );
}
