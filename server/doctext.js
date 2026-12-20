// 첨부파일 텍스트 추출 결과 관리
// - 추출 본문은 Storage texts/{fileId}.json 에만 저장(Firestore records·스냅샷 크기 증가 방지)
// - 파일 메타(files 컬렉션)에는 요약(상태·방식·글자 수·해시)만 기록
// - 같은 파일은 다시 추출하지 않음(force 제외), 파일 내용 해시로 중복 파일 표시
import crypto from 'node:crypto';
import { fbucket } from './firebase.js';
import { getFile, putFile, allFilesMeta, now } from './store.js';
import { extractText } from './extract.js';
import { countUsage } from './usage.js';

const textPath = (fileId) => `texts/${Number(fileId)}.json`;

export async function fileText(fileId, { force = false } = {}) {
  const f = getFile(fileId);
  if (!f) { const e = new Error('파일이 없습니다.'); e.status = 404; throw e; }
  if (f.extract && !force) {
    if (!f.extract.chars) return { meta: f, ...f.extract, units: [] };
    try {
      const [buf] = await fbucket().file(textPath(f.id)).download();
      countUsage('storageRead', 1);
      return { meta: f, ...f.extract, units: JSON.parse(buf.toString('utf8')).units || [] };
    } catch { /* 본문이 없으면 다시 추출 */ }
  }
  const [buf] = await fbucket().file(f.storage_path).download();
  countUsage('storageRead', 1);
  const fileHash = crypto.createHash('sha256').update(buf).digest('hex');
  const r = await extractText(buf, f.original_name);
  if (r.units.length) await fbucket().file(textPath(f.id)).save(JSON.stringify({ units: r.units }), { contentType: 'application/json', resumable: false });
  const summary = { status: r.status, method: r.method, chars: r.chars, hash: r.hash, truncated: r.truncated, note: r.note, pages: r.pages || null, slides: r.slides || null, sheets: r.sheets || null, at: now() };
  const dup = allFilesMeta().find((x) => x.id !== f.id && x.fileHash === fileHash);
  putFile({ ...f, fileHash, extract: summary, duplicateOf: dup ? dup.id : null });
  return { meta: getFile(f.id), ...summary, units: r.units };
}

// 레코드에 붙은 파일들의 텍스트(필요 시 추출). 실패·미지원은 상태만 돌려준다.
export async function recordTexts(recordId, { maxFiles = 10 } = {}) {
  const files = allFilesMeta().filter((x) => x.record_id === Number(recordId)).slice(0, maxFiles);
  const out = [];
  for (const f of files) {
    try { out.push({ fileId: f.id, name: f.original_name, ...(await fileText(f.id)) }); } catch (e) { out.push({ fileId: f.id, name: f.original_name, status: '수동 확인 필요', note: e.message, units: [] }); }
  }
  return out;
}

export const unitsToText = (units, max = 8000) => {
  let s = ''; for (const u of units) { const line = `${u.loc ? `[${u.loc}] ` : ''}${u.text}\n`; if (s.length + line.length > max) break; s += line; } return s;
};
