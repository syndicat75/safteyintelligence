// 4.5-M 일정 보강: 반복 일정 전개, 기한 상태, iCalendar(.ics) 내보내기. 외부 발송 없음.
const addDays = (ymd, n) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const addMonths = (ymd, n) => {
  const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
};
export const REPEATS = ['반복 안 함', '매주', '매월', '분기', '매년'];
// 반복 일정을 [from, to] 구간 안의 날짜로 전개(최대 400회, 종료일 또는 구간 끝까지)
export function expandRepeat(date, repeat, until, from, to) {
  if (!date) return [];
  if (!repeat || repeat === '반복 안 함') return date >= from && date <= to ? [date] : [];
  const step = { 매주: (d, i) => addDays(date, 7 * i), 매월: (d, i) => addMonths(date, i), 분기: (d, i) => addMonths(date, 3 * i), 매년: (d, i) => addMonths(date, 12 * i) }[repeat];
  if (!step) return [date];
  const end = until && until < to ? until : to; const out = [];
  for (let i = 0; i < 400; i++) { const d = step(date, i); if (d > end) break; if (d >= from) out.push(d); }
  return out;
}
// 기한 상태: 완료 / 초과 / 임박(오늘 포함 n일 이내) / 예정
export function dueState(date, today, done, soonDays = 7) {
  if (done) return '완료';
  if (!date) return '';
  if (date < today) return '기한 초과';
  return date <= addDays(today, soonDays) ? '기한 임박' : '예정';
}
const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// 종일 일정 iCalendar. uid는 일정 키(자료 번호·종류·날짜) 기반으로 같은 일정을 다시 내보내도 중복되지 않게 한다.
export function toICS(events, { stamp = '20260101T000000Z', host = 'safety-intelligence' } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Safety Intelligence//KO', 'CALSCALE:GREGORIAN', 'X-WR-TIMEZONE:Asia/Seoul'];
  for (const e of events) {
    const d = e.date.replace(/-/g, ''); const n = addDays(e.date, 1).replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${esc(String(e.key).replace(/[^\w:.-]/g, '_'))}@${host}`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${n}`,
      `SUMMARY:${esc(`[${e.kind}] ${e.title}`)}`, ...(e.url ? [`URL:${esc(e.url)}`] : []), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
// RFC 5545: 한 줄 75바이트(UTF-8) 이하로 접기 — 한글이 중간에서 잘리지 않게 글자 단위로 자른다
function fold(line) {
  const out = []; let cur = ''; let bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

// 5-M 연간 보기: 월별 건수(유형별·기한 초과). 일정 자체는 기존 buildEvents 결과를 쓴다.
export function yearSummary(events, year) {
  const months = Array.from({ length: 12 }, (_, i) => ({ ym: `${year}-${String(i + 1).padStart(2, '0')}`, total: 0, over: 0, kinds: {} }));
  for (const e of events) {
    if (!String(e.date || '').startsWith(`${year}-`)) continue;
    const m = months[Number(e.date.slice(5, 7)) - 1]; if (!m) continue;
    m.total++; if (e.state === '기한 초과') m.over++; m.kinds[e.kind] = (m.kinds[e.kind] || 0) + 1;
  }
  return months;
}

// 5-M 일정 겹침 확인: 같은 날·같은 사업장에 주요 일정이 2건 이상이면 확인 대상으로 표시(자동 조정 없음)
export const MAJOR_KINDS = ['인정·재인정심사', '법정 기한', '특별점검', '교육 준비', '정기위험성평가', '수시위험성평가', '법령 시행일', '안전검사', '사업장 점검', '법규 이행 기한'];
export function scheduleConflicts(events, { from = '', to = '9999-12-31', siteOf = (e) => e.rec?.data?.site || '' } = {}) {
  const m = new Map();
  for (const e of events) {
    if (!MAJOR_KINDS.includes(e.kind) || e.state === '완료' || e.date < from || e.date > to) continue;
    const site = siteOf(e); const k = `${e.date}|${site}`;
    if (!m.has(k)) m.set(k, []); m.get(k).push(e);
  }
  return [...m.entries()].filter(([, list]) => new Set(list.map((x) => x.rec?.id ?? x.key)).size >= 2)
    .map(([k, list]) => ({ date: k.split('|')[0], site: k.split('|')[1], items: list }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
