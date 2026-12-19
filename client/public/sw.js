// Safety Intelligence 서비스 워커 — 앱 설치(PWA)와 화면 파일 캐시만 담당한다.
// - /api 요청, 다른 도메인(Firebase 로그인·저장소 등) 요청은 가로채지 않는다(업무 데이터·로그인 정보는 캐시하지 않음).
// - 화면(index.html)은 항상 네트워크 우선: 새 배포가 바로 반영되고, 오프라인일 때만 마지막 화면을 보여준다.
// - /assets/*(빌드 해시 파일)은 내용이 바뀌지 않으므로 캐시 우선.
const VERSION = 'si-v1';
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const PRECACHE = ['/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const OFFLINE = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>오프라인</title>
<body style="font-family:sans-serif;background:#16325c;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center">
<div><h2>인터넷에 연결되어 있지 않습니다</h2><p>Safety Intelligence는 서버의 최신 자료를 사용하므로 연결 후 다시 시도하세요.</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:8px;border:0;font-size:15px">다시 시도</button></div></body></html>`;

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // 외부 도메인(Firebase 등): 관여하지 않음
  if (url.pathname.startsWith('/api')) return;                // 업무 데이터: 항상 네트워크
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put('/index.html', copy)); }
      return res;
    }).catch(async () => (await caches.match('/index.html')) || new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(ASSETS).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
  }
});
