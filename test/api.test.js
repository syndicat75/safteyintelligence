// 서버 API 통합 테스트: 임시 데이터 폴더로 서버를 띄워 핵심 흐름을 확인한다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(path.join(tmpdir(), 'si-test-'));
let proc; let cookie = '';

async function call(method, url, body, { raw = false } = {}) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: BASE }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  if (raw) return res;
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

before(async () => {
  proc = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, ANTHROPIC_API_KEY: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/api/auth/state`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error('server did not start');
});
after(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

test('최초 설정 → 로그인 상태', async () => {
  assert.equal((await call('GET', '/api/auth/state')).body.needsSetup, true);
  const r = await call('POST', '/api/auth/setup', { username: 'admin', name: '관리자', password: 'admin1234', withDemo: true });
  assert.equal(r.status, 200);
  const s = await call('GET', '/api/auth/state');
  assert.equal(s.body.user.username, 'admin');
});

test('약한 비밀번호와 비로그인 접근 거부', async () => {
  const saved = cookie; cookie = '';
  assert.equal((await call('GET', '/api/bootstrap')).status, 401);
  cookie = saved;
  assert.equal((await call('POST', '/api/users', { username: 'u1', name: 'u', password: 'short' })).status, 400);
});

test('예시 데이터는 DEMO로 표시되고 일괄 삭제 가능', async () => {
  const b = (await call('GET', '/api/bootstrap')).body;
  const demo = b.records.filter((r) => r.demo);
  assert.ok(demo.length > 10);
  for (const r of demo.filter((x) => ['info', 'incident', 'law_change'].includes(x.type))) assert.match(r.data.title, /DEMO/);
  assert.equal(b.ai.enabled, false);
});

test('정보 등록·중복 감지·수정 이력·연결', async () => {
  const data = { title: '테스트 정보 컨베이어 방호장치', priority: '중요', infoTypes: ['기관 공지사항'], url: 'https://example.com/a' };
  const c = await call('POST', '/api/records', { type: 'info', data });
  assert.equal(c.status, 200);
  const id = c.body.record.id;
  assert.match(c.body.record.code, /^INF-\d{4}-\d{4}$/);
  const dup = await call('POST', '/api/records', { type: 'info', data });
  assert.equal(dup.status, 409);
  const u = await call('PATCH', `/api/records/${id}`, { data: { reviewStatus: '검토 완료' } });
  assert.equal(u.status, 200);
  const h = await call('GET', `/api/records/${id}/history`);
  assert.ok(h.body.history.some((x) => x.action === 'update'));
  const t = await call('POST', '/api/records', { type: 'task', data: { title: '후속조치', status: '미착수' }, links: [id] });
  assert.equal(t.status, 200);
  const b = (await call('GET', '/api/bootstrap')).body;
  assert.ok(b.links.some(([a, z]) => [a, z].includes(id) && [a, z].includes(t.body.record.id)));
});

test('삭제 → 휴지통 → 복구', async () => {
  const c = await call('POST', '/api/records', { type: 'doc', data: { title: '휴지통 테스트 문서' } });
  const id = c.body.record.id;
  await call('DELETE', `/api/records/${id}`);
  assert.ok((await call('GET', '/api/trash')).body.records.some((r) => r.id === id));
  await call('POST', `/api/trash/${id}/restore`);
  assert.ok(!(await call('GET', '/api/trash')).body.records.some((r) => r.id === id));
});

test('엑셀 내보내기와 가져오기 양식', async () => {
  const x = await call('POST', '/api/export', { type: 'info', format: 'xlsx' }, { raw: true });
  assert.equal(x.status, 200);
  const buf = Buffer.from(await x.arrayBuffer());
  assert.equal(buf.subarray(0, 2).toString(), 'PK');
  const fd = new FormData(); fd.append('type', 'info'); fd.append('file', new Blob([buf]), 'info.xlsx');
  const p = await fetch(`${BASE}/api/import/parse`, { method: 'POST', body: fd, headers: { Cookie: cookie, Origin: BASE } });
  const pj = await p.json();
  assert.equal(p.status, 200, JSON.stringify(pj));
  assert.ok(pj.rows.length >= 1);
});

test('월간 보고서 확정 후 수정 불가', async () => {
  const c = await call('POST', '/api/reports', { ym: '2026-11', sections: [{ key: 's1', title: '총괄', text: 'x' }] });
  const id = c.body.id;
  assert.equal((await call('POST', `/api/reports/${id}/finalize`)).status, 200);
  assert.equal((await call('PUT', `/api/reports/${id}`, { title: 'changed' })).status, 400);
  const r = (await call('GET', `/api/reports/${id}`)).body.report;
  assert.equal(r.status, 'final');
  assert.ok(r.snapshot);
});

test('SSRF 방지: 내부 주소 가져오기 거부', async () => {
  const r = await call('POST', '/api/fetch-url', { url: 'http://127.0.0.1:22/' });
  assert.equal(r.body.ok, false);
});

test('AI 미연동 시 실행 거부', async () => {
  const r = await call('POST', '/api/ai/run', { task: 'summarize', recordId: 1 });
  assert.notEqual(r.status, 200);
});

test('예시 데이터 일괄 삭제는 실제 데이터를 남긴다', async () => {
  const before = (await call('GET', '/api/bootstrap')).body.records.filter((r) => !r.demo).length;
  const d = await call('DELETE', '/api/admin/demo');
  assert.ok(d.body.deleted > 0);
  const recs = (await call('GET', '/api/bootstrap')).body.records;
  assert.equal(recs.filter((r) => r.demo).length, 0);
  assert.equal(recs.filter((r) => !r.demo).length, before);
});
