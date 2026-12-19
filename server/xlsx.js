// 엑셀/CSV 가져오기·내보내기
import ExcelJS from 'exceljs';
import { ENTITIES, titleOf } from '../shared/schema.js';
import { getRecord, cachedUsers } from './store.js';

const EXCLUDE = new Set(['subtasks', 'checkitems']);

function cellValue(rec, f) {
  const v = rec.data[f.key];
  if (v === undefined || v === null) return '';
  if (f.type === 'bool') return v ? 'Y' : 'N';
  if (f.type === 'sites') return (v || []).map((id) => getRecord(id)?.data?.name).filter(Boolean).join(', ');
  if (f.type === 'users') return (v || []).map((id) => cachedUsers().find((x) => x.uid === id)?.name).filter(Boolean).join(', ');
  if (Array.isArray(v)) return v.join(', ');
  if (f.type === 'ref') { const r = getRecord(v); return r ? `${r.code} ${titleOf(r)}` : ''; }
  if (f.type === 'user') { const u = cachedUsers().find((x) => x.uid === v); return u?.name || ''; }
  return v;
}

export function columnsFor(type) {
  return [
    { header: '관리번호', key: '_code', width: 20 },
    ...ENTITIES[type].fields.filter((f) => !EXCLUDE.has(f.type)).map((f) => ({ header: f.label, key: f.key, width: f.type === 'textarea' ? 50 : 18 })),
    { header: '예시자료', key: '_demo', width: 10 },
    { header: '등록일시', key: '_created', width: 20 },
    { header: '수정일시', key: '_updated', width: 20 },
  ];
}

function rowFor(type, rec) {
  const row = { _code: rec.code, _demo: rec.demo ? 'DEMO' : '', _created: kst(rec.createdAt), _updated: kst(rec.updatedAt) };
  for (const f of ENTITIES[type].fields) if (!EXCLUDE.has(f.type)) row[f.key] = cellValue(rec, f);
  return row;
}
const kst = (iso) => (iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }) : '');

export async function exportRecords(type, recs, format) {
  const cols = columnsFor(type);
  if (format === 'csv') {
    const esc = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [cols.map((c) => esc(c.header)).join(',')];
    for (const r of recs) { const row = rowFor(type, r); lines.push(cols.map((c) => esc(row[c.key])).join(',')); }
    return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Safety Intelligence';
  const ws = wb.addWorksheet(ENTITIES[type].label.slice(0, 31));
  ws.columns = cols;
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  for (const r of recs) ws.addRow(rowFor(type, r));
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.eachRow((row) => { row.alignment = { vertical: 'top', wrapText: true }; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function templateFor(type) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('등록양식');
  const fields = ENTITIES[type].fields.filter((f) => !EXCLUDE.has(f.type) && !f.hidden);
  ws.columns = [{ header: '관리번호', key: '_code', width: 18 }, ...fields.map((f) => ({ header: f.label + (f.required ? ' *' : ''), key: f.key, width: f.type === 'textarea' ? 40 : 18 }))];
  ws.getRow(1).font = { bold: true };
  const guide = wb.addWorksheet('작성안내');
  guide.columns = [{ header: '항목', width: 24 }, { header: '작성 방법', width: 80 }];
  guide.addRow(['관리번호', '비워 두면 신규 등록. 기존 관리번호(예: SITE-2026-0001)를 넣으면 해당 자료를 수정합니다.']);
  for (const f of fields) {
    let how = { date: 'YYYY-MM-DD 형식', multi: '여러 값은 쉼표(,)로 구분', tags: '쉼표(,)로 구분', bool: 'Y 또는 N', url: 'https:// 로 시작하는 주소', number: '숫자', mref: '기준정보에 등록된 이름을 쉼표(,)로 구분', sites: '등록된 사업장명을 쉼표(,)로 구분', users: '사용자 이름 또는 이메일을 쉼표(,)로 구분' }[f.type] || '자유 입력';
    if (f.options && typeof f.options === 'string') how += ` / 허용값: ${(await import('../shared/schema.js')).OPT[f.options].join(', ')}`;
    guide.addRow([f.label, how]);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = ''; rows.push(row); row = [];
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}

function decodeText(buffer) {
  // 공공데이터 CSV는 EUC-KR(CP949)인 경우가 많다: UTF-8로 읽어 깨진 문자가 많으면 EUC-KR로 다시 읽는다
  const u = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const bad = (u.slice(0, 5000).match(/\uFFFD/g) || []).length;
  if (bad > 3) { try { return new TextDecoder('euc-kr').decode(buffer); } catch { /* ignore */ } }
  return u;
}
async function readTable(buffer, filename) {
  let table;
  if (/\.csv$/i.test(filename) || !(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    table = parseCsv(decodeText(buffer));
  } else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.worksheets[0];
    table = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = [];
      for (let c = 1; c <= ws.columnCount; c++) {
        let v = row.getCell(c).value;
        if (v && typeof v === 'object') {
          if (v instanceof Date) v = v.toISOString().slice(0, 10);
          else if (v.text) v = v.text; else if (v.result !== undefined) v = v.result; else if (v.richText) v = v.richText.map((t) => t.text).join('');
          else if (v.hyperlink) v = v.hyperlink;
        }
        vals.push(v ?? '');
      }
      table.push(vals);
    });
  }
  return table;
}
// 공개 데이터 파일(CSV/XLSX) → [{열이름: 값}] (자동 수집용)
export async function parseTable(buffer, filename = '') {
  const table = await readTable(buffer, filename);
  if (!table.length) return [];
  const header = table[0].map((h, i) => String(h || `열${i + 1}`).trim());
  return table.slice(1).filter((l) => l.some((v) => v !== '' && v != null)).map((l) => Object.fromEntries(header.map((h, i) => [h, l[i] ?? ''])));
}

// 업로드 파일을 해석하여 스키마 필드 키로 매핑된 행 배열을 반환
export async function parseImport(type, buffer, filename) {
  const table = await readTable(buffer, filename);
  if (!table.length) return { rows: [], unknown: [], codes: [] };
  const header = table[0].map((h) => String(h).replace(/\s*\*$/, '').trim());
  const byLabel = new Map(ENTITIES[type].fields.map((f) => [f.label, f]));
  const map = header.map((h) => byLabel.get(h) || ENTITIES[type].fields.find((f) => f.key === h) || null);
  const unknown = header.filter((h, i) => h && !map[i] && h !== '관리번호' && h !== '예시자료' && h !== '등록일시' && h !== '수정일시');
  const codeCol = header.indexOf('관리번호');
  const rows = []; const codes = [];
  for (const line of table.slice(1)) {
    const d = {};
    map.forEach((f, i) => { if (f && line[i] !== '' && line[i] != null) d[f.key] = typeof line[i] === 'string' ? line[i].trim() : line[i]; });
    if (Object.keys(d).length) { rows.push(d); codes.push(codeCol >= 0 ? String(line[codeCol] ?? '').trim() : ''); }
  }
  return { rows, unknown, codes };
}
