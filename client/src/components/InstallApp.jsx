// 앱 설치(PWA): 휴대폰 홈 화면·PC 바탕화면/시작 메뉴에 앱으로 설치
// - Chrome·Edge·삼성 인터넷(안드로이드·PC): 브라우저의 설치 창을 바로 띄운다
// - iPhone·iPad(Safari): 설치 창을 띄울 수 없어 "공유 → 홈 화면에 추가" 방법을 안내한다
import React, { useEffect, useState } from 'react';
import { Icon, Modal } from './ui.jsx';

const ua = () => navigator.userAgent || '';
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: window-controls-overlay)').matches || window.navigator.standalone === true;
const platform = () => {
  const u = ua();
  if (/iPhone|iPad|iPod/i.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return /CriOS|FxiOS|EdgiOS/.test(u) ? 'ios-other' : 'ios';
  if (/Android/i.test(u)) return /SamsungBrowser/i.test(u) ? 'samsung' : 'android';
  if (/Firefox/i.test(u)) return 'firefox';
  if (/Safari/i.test(u) && !/Chrome|Chromium|Edg/i.test(u)) return 'mac-safari';
  return 'desktop';
};

export function useInstall() {
  const [prompt, setPrompt] = useState(() => window.__siInstallPrompt || null);
  const [installed, setInstalled] = useState(isStandalone);
  useEffect(() => {
    const a = () => setPrompt(window.__siInstallPrompt || null);
    const b = () => { setPrompt(null); setInstalled(true); };
    window.addEventListener('si:installable', a); window.addEventListener('si:installed', b);
    return () => { window.removeEventListener('si:installable', a); window.removeEventListener('si:installed', b); };
  }, []);
  async function install() {
    const p = window.__siInstallPrompt;
    if (!p) return 'guide';
    p.prompt();
    const { outcome } = await p.userChoice.catch(() => ({ outcome: 'dismissed' }));
    window.__siInstallPrompt = null; setPrompt(null);
    if (outcome === 'accepted') setInstalled(true);
    return outcome;
  }
  return { canPrompt: !!prompt, installed, install };
}

const GUIDE = {
  ios: ['Safari 아래쪽(또는 위쪽)의 공유 버튼(□↑)을 누릅니다.', "목록에서 '홈 화면에 추가'를 누릅니다.", "오른쪽 위 '추가'를 누르면 홈 화면에 Safety Intel 아이콘이 생깁니다."],
  'ios-other': ['iPhone·iPad에서는 Safari에서만 홈 화면에 추가할 수 있습니다.', '이 주소를 Safari로 연 뒤 공유 버튼(□↑) → \'홈 화면에 추가\'를 누르세요.'],
  android: ["Chrome 오른쪽 위 ⋮ 메뉴를 누릅니다.", "'앱 설치' 또는 '홈 화면에 추가'를 누릅니다.", "'설치'를 누르면 앱 목록과 홈 화면에 추가됩니다."],
  samsung: ['삼성 인터넷 아래쪽 ≡ 메뉴를 누릅니다.', "'현재 페이지 추가' → '홈 화면'을 누릅니다."],
  desktop: ['Chrome·Edge 주소창 오른쪽의 설치 아이콘(모니터 모양 ⊕)을 누릅니다.', "또는 브라우저 메뉴(⋮ 또는 …)에서 '앱 설치' / '앱 → 이 사이트를 앱으로 설치'를 누릅니다.", '설치 후 바탕화면·시작 메뉴(작업 표시줄 고정 가능)에서 바로 실행됩니다.'],
  'mac-safari': ["Safari 메뉴의 '파일 → Dock에 추가'를 누릅니다(macOS Sonoma 이상).", 'Chrome·Edge에서는 주소창의 설치 아이콘으로 설치할 수 있습니다.'],
  firefox: ['PC용 Firefox는 앱 설치를 지원하지 않습니다.', 'Chrome 또는 Edge에서 이 사이트를 열고 주소창의 설치 아이콘을 누르세요.'],
};

export function InstallGuide({ onClose }) {
  const pf = platform();
  return (
    <Modal title="앱으로 설치하기" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>확인</button>}>
      <p className="small muted">설치하면 브라우저 주소창 없이 별도 앱 창으로 열리고, 홈 화면·바탕화면 아이콘으로 바로 실행할 수 있습니다. 앱 스토어 설치가 아니라 이 웹사이트를 앱으로 추가하는 방식이며, 자료는 항상 서버의 최신 자료를 사용합니다(인터넷 연결 필요).</p>
      <ol style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.8 }}>{(GUIDE[pf] || GUIDE.desktop).map((x, i) => <li key={i}>{x}</li>)}</ol>
      {pf !== 'desktop' && <details className="small mt-8"><summary>다른 기기에서 설치하는 방법</summary>
        {[['iPhone·iPad (Safari)', 'ios'], ['안드로이드 (Chrome)', 'android'], ['안드로이드 (삼성 인터넷)', 'samsung'], ['PC (Chrome·Edge)', 'desktop']].filter(([, k]) => k !== pf).map(([l, k]) => <div key={k} className="mt-4"><b>{l}</b><ol style={{ margin: '2px 0 0', paddingLeft: 20 }}>{GUIDE[k].map((x, i) => <li key={i}>{x}</li>)}</ol></div>)}
      </details>}
    </Modal>
  );
}

// 상단 바 버튼(설치된 앱 안에서는 숨김)
export function InstallButton({ variant = 'icon' }) {
  const { installed, install } = useInstall();
  const [guide, setGuide] = useState(false);
  if (installed) return null;
  const click = async () => { const r = await install(); if (r === 'guide') setGuide(true); };
  return (
    <>
      {variant === 'icon'
        ? <button className="icon-btn" onClick={click} aria-label="앱 설치" title="앱 설치 (휴대폰·PC)"><Icon name="install" size={18} /></button>
        : <button type="button" className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={click}><Icon name="install" /> 앱으로 설치 (휴대폰·PC)</button>}
      {guide && <InstallGuide onClose={() => setGuide(false)} />}
    </>
  );
}
