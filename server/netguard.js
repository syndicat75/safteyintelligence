// 외부 URL 조회 보호: 내부망(사설 IP) 접근 차단, 응답 크기·시간 제한, 리다이렉트 재검사
import dns from 'node:dns/promises';
import net from 'node:net';

function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivate(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

async function assertPublic(urlStr) {
  let u;
  try { u = new URL(urlStr); } catch { throw new Error('올바른 URL이 아닙니다.'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('http/https 주소만 허용됩니다.');
  if (process.env.ALLOW_PRIVATE_FETCH === '1') return u;
  // 테스트용: 지정한 host:port만 예외 허용(그 외 내부 주소는 계속 차단)
  if (process.env.ALLOW_PRIVATE_FETCH_HOSTS && process.env.ALLOW_PRIVATE_FETCH_HOSTS.split(',').includes(u.host)) return u;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.some((a) => isPrivate(a.address))) throw new Error('내부망 주소는 조회할 수 없습니다.');
  return u;
}

export async function safeFetch(urlStr, { timeoutMs = 10000, maxBytes = 2 * 1024 * 1024, binary = false, headers = {}, method = 'GET', body } = {}) {
  let url = urlStr;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        redirect: 'manual', signal: ctrl.signal, method, body,
        headers: { 'User-Agent': 'SafetyIntelligence/1.0 (+information monitoring)', Accept: 'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml,application/json;q=0.9,*/*;q=0.5', ...headers },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        url = new URL(res.headers.get('location'), url).toString();
        continue;
      }
      const reader = res.body?.getReader();
      const chunks = []; let size = 0;
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > maxBytes) { ctrl.abort(); throw new Error('응답 크기가 너무 큽니다.'); }
          chunks.push(value);
        }
      }
      const buf = Buffer.concat(chunks);
      const ctype = res.headers.get('content-type') || '';
      if (binary && !/(text|json|xml)/i.test(ctype)) return { ok: res.ok, status: res.status, url, contentType: ctype, buffer: buf, text: '', headers: Object.fromEntries(res.headers) };
      let charset = (/charset=([\w-]+)/i.exec(ctype) || [])[1];
      if (!charset) charset = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.toString('latin1').slice(0, 4000)) || [])[1] || (/encoding=["']([\w-]+)/i.exec(buf.toString('latin1').slice(0, 300)) || [])[1] || 'utf-8';
      let text;
      try { text = new TextDecoder(charset.toLowerCase()).decode(buf); } catch { text = buf.toString('utf8'); }
      return { ok: res.ok, status: res.status, url, contentType: ctype, text, buffer: binary ? buf : undefined, headers: Object.fromEntries(res.headers) };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('리다이렉트가 너무 많습니다.');
}

// HTML에서 제목·설명 메타데이터 추출 (URL 등록 시 사용)
export function extractMeta(html) {
  const pick = (re) => { const m = re.exec(html); return m ? decodeEntities(m[1]).trim() : ''; };
  const title = pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)/i) || pick(/<title[^>]*>([^<]*)<\/title>/i);
  const description = pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)/i) || pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i);
  const site = pick(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']*)/i);
  return { title: title.slice(0, 300), description: description.slice(0, 1000), site };
}
function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
}
