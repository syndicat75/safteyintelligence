import { ENTITIES, OPT, kstToday, kstDateOf, daysBetween, titleOf, isOverdue, taskProgress, checklistRate, taskStats, ROLE_LABEL, FLOW_CLOSED } from '@shared/schema.js';

export { kstToday, daysBetween, titleOf, isOverdue, taskProgress, checklistRate, taskStats, ROLE_LABEL, FLOW_CLOSED };

const KST = 'Asia/Seoul';
// 9단계: 날짜 형식기는 한 번만 만든다. 호출마다 새로 만들면 자료 1만 건 화면에서 1초 이상 걸렸다(메인 대시보드 월별 그래프).
const KST_DT = new Intl.DateTimeFormat('ko-KR', { timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const kstDay = kstDateOf; // shared/schema.js: UTC+9 바로 계산
export function fmtDate(v) {
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.replace(/-/g, '.');
  return kstDay(v).replace(/-/g, '.');
}
export function fmtDateTime(v) {
  if (!v) return '';
  return KST_DT.format(new Date(v));
}
export function kstDate(iso) {
  return iso ? kstDay(iso) : '';
}
export function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function weekStart(ymd) {
  const d = new Date(ymd + 'T00:00:00Z');
  const dow = (d.getUTCDay() + 6) % 7; // 월요일 시작
  return addDays(ymd, -dow);
}
export function ymOf(ymd) { return ymd.slice(0, 7); }
export function prevYm(ym) { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; }
export function nextYm(ym) { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; }
export function dday(ymd, today = kstToday()) {
  if (!ymd) return '';
  const n = daysBetween(today, ymd);
  return n === 0 ? 'D-Day' : n > 0 ? `D-${n}` : `D+${-n}`;
}

export const PRIORITY_CLASS = { 긴급: 'red', 중요: 'orange', 일반: 'blue', 참고: 'gray' };
const STATUS_CLASS = {
  '신규 등록': 'blue', '검토 예정': 'indigo', '검토 중': 'orange', '검토 완료': 'green', '추가 확인 필요': 'red', '지속 모니터링': 'gray',
  '적용 대상': 'red', '일부 적용': 'orange', '적용 대상 아님': 'gray', '추가 검토 필요': 'indigo',
  미착수: 'gray', '진행 중': 'blue', 완료: 'green', 보류: 'gray', '해당 없음': 'gray',
  '주제 발굴': 'gray', '제작 예정': 'indigo', '자료 수집 중': 'indigo', '기획 중': 'blue', '제작 중': 'blue', '수정 중': 'orange', '제작 완료': 'green', '배포 완료': 'green',
  '준비 중': 'blue', '심사 신청': 'indigo', '심사 완료': 'green', 인정: 'green', 미인정: 'red', '인정 준비': 'blue', '인정 유지': 'green', '재인정 준비': 'blue', '신청 완료': 'indigo', '심사 예정': 'indigo', '심사 진행': 'orange', '보완 진행': 'orange', '결과 대기': 'gray', '인정 완료': 'green', '유효기간 만료': 'red', '공식 확인 필요': 'orange', '공식 확인 완료': 'green', '충족 근거 확인': 'green', '일부 충족': 'orange', '미흡 가능성': 'red', '증빙 부족': 'red', '확인 불가': 'gray', '등록 완료': 'blue', '검토 완료': 'green', '미등록': 'gray', '내용 보완 필요': 'orange', '최신성 확인 필요': 'orange', '기준 확인 필요': 'orange', 충족: 'green', 미충족: 'red', 미평가: 'gray',
  적합: 'green', '일부 적합': 'orange', 부적합: 'red', 미확인: 'gray',
  확정: 'green', 추정: 'orange', '조사 중': 'orange', '검토 대기': 'orange', '정식 등록': 'green', 제외: 'gray',
  '제작 필요': 'orange', '제작 과제 등록': 'blue', '법적 의무사항': 'red', 행정지침: 'orange', 권고사항: 'blue', '기술적 참고사항': 'gray', '확인 필요': 'indigo',
};
export const statusClass = (v) => PRIORITY_CLASS[v] || STATUS_CLASS[v] || 'gray';

export function entityPath(rec) { return `/${ENTITIES[rec.type].path}/${rec.id}`; }
export function entityLabel(type) { return ENTITIES[type]?.label || type; }

export function qs(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== '' && v !== undefined && v !== null) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}

// 레코드 전체 텍스트 (통합검색용)
export function recordText(rec, extra = '') {
  const parts = [rec.code, titleOf(rec), extra];
  for (const [k, v] of Object.entries(rec.data)) {
    if (k === 'hash' || k === 'sig') continue;
    if (Array.isArray(v)) parts.push(v.map((x) => (typeof x === 'object' ? Object.values(x).join(' ') : x)).join(' '));
    else if (v !== null && v !== undefined && typeof v !== 'boolean') parts.push(String(v));
  }
  return parts.join(' ').toLowerCase();
}

export function matchQuery(text, q) {
  if (!q) return true;
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return terms.every((t) => text.includes(t));
}

export function highlight(text, q) {
  if (!q || !text) return text;
  const terms = q.split(/\s+/).filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!terms.length) return text;
  const re = new RegExp(`(${terms.join('|')})`, 'gi');
  return String(text).split(re).map((p, i) => (i % 2 ? { mark: p, key: i } : p));
}

export function snippet(text, q, len = 140) {
  const s = String(text || '').replace(/\s+/g, ' ');
  if (!q) return s.slice(0, len);
  const t = q.split(/\s+/)[0]?.toLowerCase();
  const i = t ? s.toLowerCase().indexOf(t) : -1;
  if (i < 0) return s.slice(0, len);
  const start = Math.max(0, i - 40);
  return (start ? '…' : '') + s.slice(start, start + len);
}

// ───────── 텍스트 비교 (개정 전후) ─────────
function lcsTable(a, b) {
  const n = a.length; const m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  return t;
}
function diffSeq(a, b) {
  const t = lcsTable(a, b);
  const ops = []; let i = 0; let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { ops.push(['=', a[i]]); i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) { ops.push(['-', a[i]]); i++; } else { ops.push(['+', b[j]]); j++; }
  }
  while (i < a.length) ops.push(['-', a[i++]]);
  while (j < b.length) ops.push(['+', b[j++]]);
  return ops;
}
function inlineDiff(x, y) {
  // 문자 단위(긴 문장은 어절 단위) 비교 → 좌/우 조각
  const unit = x.length * y.length > 400000 ? 'word' : 'char';
  const sa = unit === 'char' ? [...x] : x.split(/(\s+)/);
  const sb = unit === 'char' ? [...y] : y.split(/(\s+)/);
  const ops = diffSeq(sa, sb);
  const left = []; const right = [];
  const push = (arr, kind, s) => { const last = arr[arr.length - 1]; if (last && last.kind === kind) last.text += s; else arr.push({ kind, text: s }); };
  for (const [op, s] of ops) {
    if (op === '=') { push(left, 'same', s); push(right, 'same', s); } else if (op === '-') push(left, 'del', s); else push(right, 'add', s);
  }
  return { left, right };
}
export function diffTexts(before = '', after = '') {
  const a = String(before).replace(/\r/g, '').split('\n');
  const b = String(after).replace(/\r/g, '').split('\n');
  if (!before) a.length = 0;
  if (!after) b.length = 0;
  const ops = diffSeq(a, b);
  const rows = [];
  let k = 0;
  while (k < ops.length) {
    if (ops[k][0] === '=') { rows.push({ kind: 'same', left: ops[k][1], right: ops[k][1] }); k++; continue; }
    const dels = []; const adds = [];
    while (k < ops.length && ops[k][0] !== '=') { (ops[k][0] === '-' ? dels : adds).push(ops[k][1]); k++; }
    const pairs = Math.min(dels.length, adds.length);
    for (let p = 0; p < pairs; p++) {
      const sim = similarity(dels[p], adds[p]);
      if (sim > 0.3) { const { left, right } = inlineDiff(dels[p], adds[p]); rows.push({ kind: 'mod', left: dels[p], right: adds[p], leftParts: left, rightParts: right }); } else {
        rows.push({ kind: 'del', left: dels[p], right: null });
        rows.push({ kind: 'add', left: null, right: adds[p] });
      }
    }
    for (let p = pairs; p < dels.length; p++) rows.push({ kind: 'del', left: dels[p], right: null });
    for (let p = pairs; p < adds.length; p++) rows.push({ kind: 'add', left: null, right: adds[p] });
  }
  const stats = { same: 0, del: 0, add: 0, mod: 0 };
  for (const r of rows) stats[r.kind]++;
  return { rows, stats };
}
function similarity(x, y) {
  const A = new Set([...x]); const B = new Set([...y]);
  let inter = 0; for (const c of A) if (B.has(c)) inter++;
  return inter / Math.max(1, A.size + B.size - inter);
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function bytes(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export { OPT, ENTITIES };

// 다음 시행일: 조문별 시행일(effectiveDates) 중 오늘 이후 가장 가까운 날짜
// 조문별 시행일 전체(공식 API의 시행일 목록 + 대표 시행일), 중복 제거·정렬
export const effectiveDatesOf = (r) => [...new Set([...(r.data.effectiveDates || []), r.data.effectiveAt].filter(Boolean))].sort();
export const nextEffective = (r, today) => [...(r.data.effectiveDates || []), r.data.effectiveAt].filter((d) => d && d >= today).sort()[0] || '';
