import React from 'react';
import { createRoot } from 'react-dom/client';
// 4.1 글꼴 자체 제공(외부 CDN 미사용, OFL-1.1 Pretendard — 필요한 글자 묶음만 내려받음)
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles.css';
import App from './App.jsx';

// 앱 설치(PWA): 브라우저의 설치 요청 이벤트를 앱이 그려지기 전에 받아 둔다
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__siInstallPrompt = e; window.dispatchEvent(new Event('si:installable')); });
window.addEventListener('appinstalled', () => { window.__siInstallPrompt = null; window.dispatchEvent(new Event('si:installed')); });
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}); });
}

createRoot(document.getElementById('root')).render(<App />);
