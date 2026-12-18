// Vercel 서버리스 함수 진입점: /api/* 요청은 vercel.json rewrite로 이 함수에 전달된다.
// 모듈 초기화 오류가 있어도 함수가 비정상 종료되지 않고 원인을 JSON으로 알려주도록 감싼다.
let appPromise = null;
const loadApp = () => (appPromise ||= import('../server/app.js').then((m) => m.default));

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  let app;
  try { app = await loadApp(); } catch (e) {
    appPromise = null;
    console.error('app init failed', e);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: `서버 초기화 오류: ${e.message}`, stage: 'init', stack: String(e.stack || '').split('\n').slice(0, 6) }));
    return;
  }
  return new Promise((resolve) => {
    res.on('finish', resolve); res.on('close', resolve);
    try { app(req, res, (err) => { if (!res.headersSent) { res.statusCode = err ? 500 : 404; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify({ error: err ? `서버 오류: ${err.message}` : '요청한 기능을 찾을 수 없습니다.' })); } resolve(); }); } catch (e) {
      console.error('handler failed', e);
      if (!res.headersSent) { res.statusCode = 500; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify({ error: `서버 오류: ${e.message}`, stage: 'handler', stack: String(e.stack || '').split('\n').slice(0, 6) })); }
      resolve();
    }
  });
}
