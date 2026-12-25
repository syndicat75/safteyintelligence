// 5.5-M 업무별 통합 자료함: 업무와 연결된 자료·첨부를 한곳에서 보고 ZIP으로 받는다.
// 자료를 복사해 저장하지 않으며, 보는 사람의 원래 접근권한(canSee)으로 자료마다 다시 거른다.
import ExcelJS from 'exceljs';
import { zipSync } from 'fflate';
import { titleOf, ENTITIES } from '../shared/schema.js';
import { ZIP_MAX, BUNDLE_SECTIONS, sectionOf, stageOf, withVersions } from '../shared/bundle.js';
import { fbucket } from './firebase.js';
import { getRecord, allRecords, allFilesMeta, historyOf, cachedUsers } from './store.js';
import { canSee, redactHistory } from './access.js';
import { linkedIdsOf } from './followup.js';

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

export function collectBundle(task, user) {
  const alive = (r) => r && !r.deletedAt && r.type !== 'ai' && !!r.demo === !!task.demo && canSee(user, r);
  const via = new Map([[task.id, '이 업무']]);
  const add = (id, why) => { if (!via.has(id) && alive(getRecord(id))) via.set(id, why); };
  const children = allRecords().filter((r) => r.type === 'task' && Number(r.data.parentTask) === task.id);
  for (const c of children) add(c.id, '하위 업무');
  if (task.data.parentTask) add(Number(task.data.parentTask), '상위 업무');
  for (const id of linkedIdsOf(task.id)) add(id, '연결');
  for (const c of children) if (via.has(c.id)) for (const id of linkedIdsOf(c.id)) add(id, `하위 업무 ${c.code}의 연결`);
  const items = [...via].map(([id, why]) => { const r = getRecord(id); return { id, type: r.type, typeLabel: ENTITIES[r.type]?.label || r.type, section: sectionOf(r.type), code: r.code, title: titleOf(r), status: r.data.status || '', stage: stageOf(r.type, r.data.status), createdAt: r.createdAt, updatedAt: r.updatedAt, via: why }; });
  const files = withVersions(allFilesMeta().filter((f) => !f.deleted && via.has(Number(f.record_id))).map((f) => ({ id: f.id, record_id: Number(f.record_id), original_name: f.original_name, size: f.size, uploaded_at: f.uploaded_at })));
  return { items, files };
}

async function bundleHistory(items, user) {
  const names = new Map(cachedUsers().map((u) => [u.uid, u.name]));
  const rows = [];
  for (const it of items.slice(0, 30)) for (const h of redactHistory(user, await historyOf(it.id))) rows.push({ ...h, recordId: it.id, code: it.code, user_name: names.get(h.user_id) || '' });
  return rows.sort((a, b) => String(b.at || b.created_at).localeCompare(String(a.at || a.created_at))).slice(0, 80);
}

const safe = (v) => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? `'${s}` : s; };
async function indexXlsx(task, items, files, included) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('자료목록');
  ws.columns = [['구분', 18], ['관리번호', 18], ['자료 유형', 16], ['제목', 46], ['상태', 14], ['초안·확정', 10], ['작성일', 12], ['수정일', 12], ['연결', 22], ['첨부 파일', 46], ['ZIP 포함', 24]].map(([header, width]) => ({ header, width }));
  ws.getRow(1).font = { bold: true };
  const day = (v) => (v ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(v)) : '');
  for (const i of items) {
    const fs = files.filter((f) => f.record_id === i.id);
    ws.addRow([BUNDLE_SECTIONS.find((s) => s[0] === i.section)[1], i.code, i.typeLabel, safe(i.title), safe(i.status), i.stage, day(i.createdAt), day(i.updatedAt), i.via, safe(fs.map((f) => f.original_name).join('\n')), safe(fs.filter((f) => included.has(f.id)).map((f) => f.original_name).join('\n'))]);
  }
  ws.eachRow((r) => { r.alignment = { wrapText: true, vertical: 'top' }; });
  ws.addRow([]); ws.addRow([`업무: ${task.code} ${titleOf(task)}`]); ws.addRow(['화면에서 만들어 내려받는 출력물(PPT·PDF·보고서 등)은 첨부되어 있지 않으면 이 묶음에 들어가지 않습니다.']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const entryName = (s) => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '_').slice(0, 120) || 'file';

export function registerBundleRoutes(app, { wrap }) {
  const getTask = (req, res) => { const t = getRecord(req.params.id); if (!t || t.type !== 'task' || t.deletedAt || !canSee(req.user, t)) { bad(res, '업무를 찾을 수 없습니다.', 404); return null; } return t; };
  app.get('/api/tasks/:id/bundle', wrap(async (req, res) => {
    const t = getTask(req, res); if (!t) return;
    const b = collectBundle(t, req.user);
    res.json({ ...b, history: await bundleHistory(b.items, req.user), zipMax: ZIP_MAX });
  }));
  app.post('/api/tasks/:id/bundle/zip', wrap(async (req, res) => {
    const t = getTask(req, res); if (!t) return;
    const b = collectBundle(t, req.user);
    const want = [...new Set((Array.isArray(req.body?.fileIds) ? req.body.fileIds : []).map(Number))];
    const byId = new Map(b.files.map((f) => [f.id, f]));
    if (want.some((id) => !byId.has(id))) return bad(res, '이 업무 자료함에서 볼 수 없는 파일이 포함되어 있습니다.', 403);
    const total = want.reduce((n, id) => n + (byId.get(id).size || 0), 0);
    if (total > ZIP_MAX) return bad(res, `선택한 파일이 한 번에 묶을 수 있는 크기(${Math.round(ZIP_MAX / 1e6)}MB)를 넘습니다. 나눠 받거나 개별로 내려받으세요.`, 413);
    const entries = {}; const meta = new Map(allFilesMeta().map((f) => [f.id, f]));
    for (const id of want) {
      const f = byId.get(id); const code = getRecord(f.record_id).code;
      const [buf] = await fbucket().file(meta.get(id).storage_path).download();
      let name = `${code}/${entryName(f.original_name)}`;
      if (entries[name]) name = `${code}/${id}_${entryName(f.original_name)}`;
      entries[name] = new Uint8Array(buf);
    }
    if (req.body?.index !== false) entries['자료목록.xlsx'] = new Uint8Array(await indexXlsx(t, b.items, b.files, new Set(want)));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${entryName(t.code)}_자료.zip`)}`);
    res.send(Buffer.from(zipSync(entries, { level: 1 })));
  }));
}
