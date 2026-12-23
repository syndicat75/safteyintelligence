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
