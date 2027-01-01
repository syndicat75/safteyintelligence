// 5.5-N 사용성 공통: 저장하지 않은 변경 안내, 목록 복귀 위치·검색조건, 최근 작업자료(이 브라우저에만 저장)
import { useEffect } from 'react';
import { setNavGuard } from './store.jsx';

// 화면 편집기에 저장하지 않은 변경이 있으면 새로고침·닫기·다른 화면 이동 전에 묻는다
export function useUnsaved(dirty) {
  useEffect(() => {
    if (!dirty) return undefined;
    const before = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', before);
    const off = setNavGuard(() => window.confirm('저장하지 않은 변경 내용이 있습니다. 저장하지 않고 이동할까요?'));
    return () => { window.removeEventListener('beforeunload', before); off(); };
  }, [dirty]);
}

const RECENT = (uid) => `si:recentDocs:${uid}`;
export const recentDocs = (uid) => { try { return JSON.parse(localStorage.getItem(RECENT(uid)) || '[]'); } catch { return []; } };
export function rememberDoc(uid, id) { try { localStorage.setItem(RECENT(uid), JSON.stringify([id, ...recentDocs(uid).filter((x) => x !== id)].slice(0, 8))); } catch { /* 저장 불가(사생활 보호 모드 등) */ } }

export const rememberList = (path, search) => { try { sessionStorage.setItem(`si:list:${path}`, search || ''); } catch { /* 무시 */ } };
export const listUrl = (path) => { try { return path + (sessionStorage.getItem(`si:list:${path}`) || ''); } catch { return path; } };

// 키보드로도 누를 수 있게(span·li 같은 요소용)
export const onKey = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fn(e); } };
