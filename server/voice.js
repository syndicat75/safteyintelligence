// 11단계 2차: 음성 메모 공통 처리 — 녹음 파일 확인·저장·내려주기.
// 녹음은 글자로 바꾸지 않고(음성 인식 없음) 외부 AI·서비스로 보내지 않는다. 회사 Storage(voice11/)에만 보관하고,
// 문서에는 작은 정보(번호·경로·형식·크기·길이·녹음한 사람·시각·해시)만 둔다.
import crypto from 'node:crypto';
import multer from 'multer';
import { fbucket } from './firebase.js';

export const VOICE_MAX_BYTES = 3 * 1024 * 1024; // 약 2분(opus 기준 1분 ≈ 0.5MB, m4a·wav 여유)
export const VOICE_MAX_SEC = 120;
export const voiceUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: VOICE_MAX_BYTES, files: 1 } });
const err = (status, msg, extra = {}) => Object.assign(new Error(msg), { status, expose: true, ...extra });

// 파일 머리(매직 바이트)로 형식을 정한다 — 브라우저가 보낸 형식 이름은 믿지 않는다
export function sniffAudio(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 64) return null;
  if (buf.readUInt32BE(0) === 0x1a45dfa3) return { type: 'audio/webm', ext: 'webm' }; // EBML(webm)
  if (buf.toString('latin1', 0, 4) === 'OggS') return { type: 'audio/ogg', ext: 'ogg' };
  if (buf.toString('latin1', 4, 8) === 'ftyp') return { type: 'audio/mp4', ext: 'm4a' };
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WAVE') return { type: 'audio/wav', ext: 'wav' };
  return null;
}

// 녹음 파일 확인 → Storage 저장 → 문서에 넣을 정보. list는 같은 대상의 기존 메모(중복·개수 확인)
export async function saveVoice(file, { dir, list = [], max, by, sec, at }) {
  if (!file?.buffer?.length) throw err(400, '녹음 파일이 없습니다.');
  const kind = sniffAudio(file.buffer);
  if (!kind) throw err(415, '지원하지 않는 녹음 형식입니다(webm·ogg·m4a·wav).');
  const live = list.filter((v) => !v.deletedAt);
  const hash = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const dup = live.find((v) => v.hash === hash);
  if (dup) throw err(409, '같은 녹음이 이미 있습니다.', { duplicate: true, duplicateOf: dup.id });
  if (live.length >= max) throw err(409, `음성 메모는 ${max}개까지입니다.`);
  const s = Number(sec);
  const id = `${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
  const path = `voice11/${dir}/${id}.${kind.ext}`;
  await fbucket().file(path).save(file.buffer, { contentType: kind.type, resumable: false });
  // 길이는 화면이 잰 값(0~120초로 맞춤). 재생 시간은 실제 파일이 정한다
  return { id, path, type: kind.type, bytes: file.buffer.length, sec: Number.isFinite(s) ? Math.max(0, Math.min(VOICE_MAX_SEC, Math.round(s))) : null, hash, by, at };
}

export async function sendVoice(res, v) {
  const [buf] = await fbucket().file(v.path).download().catch((e) => { if (e?.code === 404) throw err(404, '녹음 파일이 없습니다.'); throw e; });
  res.set({ 'Content-Type': v.type || 'application/octet-stream', 'Cache-Control': 'private, max-age=300', 'Content-Disposition': 'inline' });
  res.send(buf);
}

// 지우면 파일도 지운다(녹음에는 사람 목소리가 담기므로 남기지 않음). 문서에서는 빼고 기록만 남긴다
export async function dropVoiceFile(v) { await fbucket().file(v.path).delete().catch((e) => { if (e?.code !== 404) throw e; }); }

// 화면에 내보낼 정보(경로·해시 제외)
export const voiceOut = (v, userName) => ({ id: v.id, type: v.type, bytes: v.bytes, sec: v.sec, at: v.at, by: userName ? userName(v.by) : '', mine: false });
