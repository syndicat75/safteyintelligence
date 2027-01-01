// 5.5-T 통합 시험 보강: 보고서 16종 생성(주간·일일·경영진 1페이지 포함), 기간 안 자료 반영·기한 초과 구분·DEMO 제외
// 에뮬레이터 demo-safety 전용(실행 시 에뮬레이터 자료를 지운다. 운영 금지). AI 호출 없음(집계는 규칙).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { REPORT_KINDS } from '../shared/execreport.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !AUTH || !FS;
const PORT = 3365, BASE = `http://127.0.0.1:${PORT}`;

test('5.5-T 보고서 16종: 주간·일일·경영진 1페이지 요약 생성, 기간 안 업무 반영, 기한 초과 구분, 통계 근거', { skip, timeout: 240000 }, async (t) => {
  await fetch(`http://${FS}/emulator/v1/projects/demo-safety/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/demo-safety/accounts`, { method: 'DELETE' });
  const proc = spawn(process.execPath, ['server/dev.js'], {
    cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, PORT: String(PORT), GCLOUD_PROJECT: 'demo-safety', VITE_FIREBASE_API_KEY: 'fake-api-key', VITE_FIREBASE_PROJECT_ID: 'demo-safety', VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_STORAGE_BUCKET: 'demo-safety.appspot.com', GEMINI_API_KEY: '', OPENAI_API_KEY: '' },
  });
  t.after(() => proc.kill());
  for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  let token = '';
  const call = async (method, url, body) => {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  assert.equal((await call('POST', '/api/auth/setup', { email: 'admin@example.com', name: '관리자', password: 'admin1234', withDemo: true })).status, 200);
  token = (await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', password: 'admin1234', returnSecureToken: true }) })).json()).idToken;

  const kst = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(d);
  const today = kst(new Date()); const weekAgo = kst(new Date(Date.now() - 6 * 864e5)); const past = kst(new Date(Date.now() - 3 * 864e5));
  const mk = async (type, data) => (await call('POST', '/api/records', { type, force: true, data })).body.record;
  const open = await mk('task', { title: '[시험T] 기한 지난 미처리 업무', dueAt: past, status: '진행 중' });
  const soon = await mk('task', { title: '[시험T] 이번 주 처리 업무', dueAt: kst(new Date(Date.now() + 3 * 864e5)), status: '진행 중' });
  assert.ok(open?.code && soon?.code);

  // 16종 모두 생성되고 정해진 항목 구성을 따른다(AI 없이 집계)
  const made = {};
  for (const [kind, def] of Object.entries(REPORT_KINDS)) {
    const from = def.period === 'day' ? today : weekAgo;
    const r = await call('POST', '/api/execreports', { kind, from, to: today, title: `[시험T] ${kind}` });
    assert.equal(r.status, 200, `${kind}: ${JSON.stringify(r.body).slice(0, 200)}`);
    const keys = r.body.content.items.map((i) => i.key);
    if (Array.isArray(def.items)) assert.deepEqual([...keys].sort(), [...def.items].sort(), kind);
    for (const s of Object.values(r.body.content.stats || {})) assert.ok(s.source && s.basis, `${kind} 통계 근거 ${s.key}`);
    made[kind] = r.body.content;
  }
  assert.equal(Object.keys(made).length, 21); // 8-M 보고 5종 추가(모두 위 확인을 통과해야 함)

  // 주간: 기한 지난 업무는 '기한 초과'에, 앞으로 남은 업무는 기한 초과에 넣지 않음
  const rows = (c, key) => JSON.stringify(c.items.find((i) => i.key === key)?.list?.rows || []);
  const w = made['주간 업무보고'];
  assert.ok(rows(w, 'overdue').includes(open.code), '주간 기한 초과에 지난 업무');
  assert.ok(!rows(w, 'overdue').includes(soon.code), '남은 업무는 기한 초과 아님');
  // 일일: 같은 업무가 기한 초과로 보인다
  assert.ok(rows(made['일일 업무보고'], 'overdue').includes(open.code));
  // DEMO 자료는 어떤 보고에도 나오지 않는다
  const demo = (await call('GET', '/api/bootstrap')).body.records.filter((x) => x.demo).map((x) => x.code);
  assert.ok(demo.length > 0);
  for (const [kind, c] of Object.entries(made)) {
    const all = JSON.stringify(c.items.map((i) => i.list?.rows || []));
    assert.ok(demo.every((code) => !all.includes(`"${code}"`)), `${kind} DEMO 제외`);
  }
  // 경영진 1페이지 요약: A4 1쪽 PDF
  const id = (await call('GET', '/api/bootstrap')).body.records.find((x) => x.type === 'execreport' && x.data.title === '[시험T] 경영진 1페이지 요약').id;
  const pdf = await fetch(`${BASE}/api/execreports/${id}/out?format=pdf&mode=a4`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(pdf.status, 200); assert.match(decodeURIComponent(pdf.headers.get('x-render-check') || ''), /PDF 1쪽/);
});
