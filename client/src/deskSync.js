// 4.5-N 사내 사용자 화면설정 계정 동기화: 메뉴 즐겨찾기·대시보드 위젯 구성.
// 기기별 저장(localStorage)을 그대로 쓰되, 로그인 때 계정 값을 내려받고 바뀔 때 계정에 올린다(실패해도 기기 저장은 유지).
import { api } from './api.js';
const K = (uid) => ({ fav: `si:navFav:${uid}`, pc: `si:dash:${uid}:pc`, m: `si:dash:${uid}:m` });
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
export async function loadDesk(uid) {
  try {
    const me = await api.get('/api/me'); const d = me?.desk; if (!d) { if (me && me.desk === null) saveDesk(uid); return false; } // 계정에 없으면 이 기기 구성을 처음 한 번 올림
    const k = K(uid);
    if (Array.isArray(d.navFav)) localStorage.setItem(k.fav, JSON.stringify(d.navFav));
    if (d.dashPc) localStorage.setItem(k.pc, JSON.stringify(d.dashPc));
    if (d.dashM) localStorage.setItem(k.m, JSON.stringify(d.dashM));
    window.dispatchEvent(new Event('si:desk'));
    return true;
  } catch { return false; }
}
let timer = null;
export function saveDesk(uid) {
  clearTimeout(timer);
  timer = setTimeout(() => { const k = K(uid); api.put('/api/me/prefs', { desk: { navFav: read(k.fav, []), dashPc: read(k.pc, null), dashM: read(k.m, null) } }).catch(() => {}); }, 800);
}
