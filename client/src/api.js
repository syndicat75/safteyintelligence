// 서버 API 호출 래퍼: Firebase 로그인 토큰을 Authorization 헤더로 보내고, 오류 메시지를 한국어로 일관되게 전달한다.
import { idToken } from './firebase.js';

export class ApiError extends Error {
  constructor(message, status, body) { super(message); this.status = status; this.body = body; }
}

async function request(method, url, body, { raw = false, retried = false } = {}) {
  const opt = { method, headers: {} };
  const token = await idToken().catch(() => null);
  if (token) opt.headers.Authorization = `Bearer ${token}`;
  if (body instanceof FormData) opt.body = body;
  else if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(url, opt); } catch {
    throw new ApiError('서버에 연결할 수 없습니다. 네트워크 상태를 확인하세요.', 0);
  }
  // 토큰 만료 등: 한 번 새 토큰으로 재시도
  if (res.status === 401 && token && !retried) {
    await idToken(true).catch(() => null);
    return request(method, url, body, { raw, retried: true });
  }
  if (raw && res.ok) return res;
  const ctype = res.headers.get('content-type') || '';
  const data = ctype.includes('json') ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth')) window.dispatchEvent(new CustomEvent('si:unauthorized'));
    throw new ApiError(data.error || `요청 처리 중 오류가 발생했습니다. (HTTP ${res.status})`, res.status, data);
  }
  return data;
}

export const api = {
  get: (u) => request('GET', u),
  post: (u, b) => request('POST', u, b ?? {}),
  put: (u, b) => request('PUT', u, b ?? {}),
  patch: (u, b) => request('PATCH', u, b ?? {}),
  del: (u, b) => request('DELETE', u, b),
  blob: async (method, u, b) => {
    const res = await request(method, u, b, { raw: true });
    return res.blob();
  },
};
