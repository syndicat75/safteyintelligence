// 5-T 생성 파일 렌더링 점검: 에뮬레이터에서 PPT·유인물·포스터·웹툰·경영진 보고(PDF·PPTX·Excel)를 만들어 저장한다.
// 로컬 에뮬레이터 demo-safety 전용 — 실행 시 에뮬레이터 자료를 지운다. 운영 금지. AI 키 없이 규칙 초안으로 만든다.
// 사용: 에뮬레이터 실행 상태에서 node test/render5.mjs <저장 폴더>  → 이후 soffice·pdftoppm 으로 이미지 변환해 눈으로 확인
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.argv[2] || './render5'; mkdirSync(OUT, { recursive: true });
const AUTH = '127.0.0.1:9099', FS = '127.0.0.1:8080', ST = '127.0.0.1:9199', PROJECT = 'demo-safety', PORT = 3342;
await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
const env = { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIRESTORE_EMULATOR_HOST: FS, FIREBASE_STORAGE_EMULATOR_HOST: ST, GCLOUD_PROJECT: PROJECT, VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, CRON_SECRET: 'x', GEMINI_API_KEY: '', OPENAI_API_KEY: '', PORT: String(PORT) };
const proc = spawn(process.execPath, ['server/dev.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] });
const BASE = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const out = []; let token = '';
const api = async (m, u, b) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json().catch(() => ({})); if (r.status >= 300) throw new Error(`${m} ${u} ${r.status} ${JSON.stringify(j).slice(0, 200)}`); return j; };
const save = async (u, name) => { const r = await fetch(BASE + u, { headers: { Authorization: `Bearer ${token}` } }); const buf = Buffer.from(await r.arrayBuffer()); writeFileSync(`${OUT}/${name}`, buf); out.push(`${r.status} ${name} ${buf.length}B`); if (r.status !== 200) throw new Error(`${u} ${r.status}`); };
try {
  await fetch(`${BASE}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: false }) });
  token = (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', password: 'admin1234', returnSecureToken: true }) })).json()).idToken;
  const inc = (await api('POST', '/api/records', { type: 'incident', data: { title: '[예시] 컨베이어 청소 중 끼임', accidentType: '끼임', summary: '[예시] 가동 중 청소하다 손이 끼임', directCause: '정지하지 않고 청소', prevention: '청소 전 운전 정지\n잠금장치·표지 부착\n2인 1조 작업' } })).record;
  const ppt = (await api('POST', '/api/ppts', { title: '[예시] 컨베이어 끼임 예방', target: '근로자 정기교육', sourceIds: [inc.id], blocks: ['cover', 'agenda', 'incident', 'cause', 'rules', 'quiz', 'closing'], durationMin: 30 })).record;
  await save(`/api/ppts/${ppt.id}/pptx`, 'edu.pptx');
  await save(`/api/ppts/${ppt.id}/handout`, 'handout.html');
  const P = (await api('POST', '/api/creatives', { kind: '포스터', title: '[예시] 청소 전 정지', posterType: '보호구 착용', design: '경고(노랑·검정)', size: 'A4', sourceIds: [inc.id] })).record;
  await save(`/api/creatives/${P.id}/out?format=png`, 'poster.png');
  const W = (await api('POST', '/api/creatives', { kind: '웹툰', title: '[예시] 컨베이어 웹툰', sourceIds: [inc.id], cutCount: 8 })).record;
  await save(`/api/creatives/${W.id}/out?format=png`, 'webtoon8.png');
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const E = (await api('POST', '/api/execreports', { kind: '월간 업무보고', from: today.slice(0, 8) + '01', to: today, title: '[예시] 월간 보고' })).record;
  await save(`/api/execreports/${E.id}/out?format=pdf&mode=a4`, 'exec-a4.pdf');
  await save(`/api/execreports/${E.id}/out?format=pptx&mode=detail`, 'exec-detail.pptx');
  await save(`/api/execreports/${E.id}/out?format=xlsx&mode=detail`, 'exec-detail.xlsx');
} catch (e) { out.push(`실패 ${e.message}`); }
finally { proc.kill(); }
console.log(out.join('\n'));
process.exit(out.some((l) => l.startsWith('실패')) ? 1 : 0);
