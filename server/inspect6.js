// 7단계 6차 — 실행 전 예상 사용량, 월 비용 추정(7-R), 보존기간 정리(7-S)
// 원칙: 모델명·무료 한도·단가를 코드에 넣지 않는다(단가는 관리자 입력값만). 실제 청구 금액으로 표시하지 않는다.
//       관리자도 다른 사용자의 비공개 사진 내용을 보지 않는다 — 비용·정리 화면은 건수·용량만 다룬다.
//       보존기간 정리는 사용자가 삭제 표시한 지 보존기간이 지난 자료만, 미리보기 건수를 확인한 뒤에만 실행한다.
import { fdb, fbucket } from './firebase.js';
import { now } from './store.js';
import { aiGate, limits3 } from './ai3.js';
import { kstToday } from '../shared/schema.js';
import { costScenarios, costScenario, estimateRun, retentionDue, OPS_PER_PHOTO, PRICE_KEYS, DEFAULT_FRAMES_PER_VIDEO, ASSUMED_PER_INSPECTION } from '../shared/inspect6.js';
import { inspectSettings } from './inspect.js';
import { loadPhoto, INS, PH, err } from './inspect.js';
import { usageLeft, readUsage } from './inspectQuota.js';

const FINDS = () => fdb().collection('inspect_finds');

export function registerInspect6Routes(app, { wrap, requireAdmin }) {
  // 실행 전 예상: 선택한 사진 수·전송 용량·남은 한도로 이번에 분석될 장수와 대기로 남을 장수
  app.get('/api/inspect/estimate', wrap(async (req, res) => {
    const ids = [...new Set(String(req.query.ids || '').split(',').filter((x) => /^[\w-]{1,64}$/.test(x)))].slice(0, 100);
    if (!ids.length) throw err(400, '예상할 사진을 고르세요.');
    const photos = [];
    for (const id of ids) { try { photos.push((await loadPhoto(req.user, id, { edit: true })).ph); } catch { /* 볼 수 없거나 없는 사진은 제외 */ } }
    if (!photos.length) throw err(404, '예상할 수 있는 사진이 없습니다(작성자만 분석할 수 있습니다).');
    const s = inspectSettings(); const gate = await aiGate('inspect'); const mine = await usageLeft(req.user.uid);
    const featureLeft = gate.max ? Math.max(0, gate.max - (gate.used || 0)) : gate.ok ? null : 0;
    // 이미 분석된 사진을 같은 조건으로 다시 보내면 저장된 결과를 쓰므로 호출하지 않는다
    const reusable = photos.filter((p) => p.aiOriginal && p.analysis?.source === 'ai').length;
    const bytes = photos.reduce((a, p) => a + (p.bytes || 0), 0);
    const est = estimateRun({ targets: photos.length, reusable, featureLeft, userLeft: mine.userLeft, monthLeft: mine.monthLeft });
    res.json({
      ...est, skipped: ids.length - photos.length, bytes, sendBytes: Math.round(bytes * 4 / 3),
      limits: { featureLeft, featureMax: gate.max ?? null, userLeft: mine.userLeft, userMax: mine.userMax, monthLeft: mine.monthLeft },
      blocked: !s.aiEnabled ? '관리자 설정에서 현장 사진 AI 분석이 꺼져 있습니다.' : !gate.ok ? gate.reason : mine.reason,
      note: '예상 장수는 오늘 남은 한도 기준입니다. 상대 서버 혼잡·무료 사용량 초과로 일부가 실패하면 결과를 만들지 않고 분석 실패로 남깁니다. 토큰 수와 금액은 계산하지 않습니다.',
    });
  }));

  // 비용·사용량(관리자): 실제 기록과 규모별 추정. 사진 내용·작성자 이름은 읽지 않는다
  app.get('/api/inspect/cost', requireAdmin, wrap(async (req, res) => {
    const s = inspectSettings(); const usage = await readUsage(); const ym = kstToday().slice(0, 7);
    const photos = (await PH().select('bytes', 'thumbBytes', 'createdAt', 'deletedAt', 'inspectionId').get()).docs.map((d) => d.data());
    const live = photos.filter((p) => !p.deletedAt);
    const withBytes = live.filter((p) => p.bytes > 0); const withThumb = live.filter((p) => p.thumbBytes > 0);
    const avgBytes = withBytes.length ? Math.round(withBytes.reduce((a, p) => a + p.bytes, 0) / withBytes.length) : null;
    const avgThumb = withThumb.length ? Math.round(withThumb.reduce((a, p) => a + p.thumbBytes, 0) / withThumb.length) : null;
    const insCount = new Set(live.map((p) => p.inspectionId)).size;
    const perInspection = insCount ? Math.max(1, Math.round(live.length / insCount)) : ASSUMED_PER_INSPECTION;
    const framesPerVideo = Math.max(1, Math.min(60, Number(req.query.frames) || DEFAULT_FRAMES_PER_VIDEO));
    const base = { avgBytes, avgThumb, perInspection, framesPerVideo, prices: s.prices || {} };
    const month = usage.months?.[ym] || {};
    const monthPhotos = live.filter((p) => kstMonth(p.createdAt) === ym).length;
    // 이번 달 실제와 같은 장수로 계산한 추정을 나란히 보여 준다(실제 호출은 meta/inspect_usage 기록)
    const actual = { photos: monthPhotos, aiCalls: month.calls || 0, cached: month.cached || 0, sentBytes: month.bytes || 0 };
    const est = costScenario({ ...base, photos: monthPhotos });
    res.json({
      basis: { avgBytes, avgThumb, perInspection, framesPerVideo, assumed: { bytes: avgBytes === null, thumb: avgThumb === null, perInspection: !insCount }, photos: live.length, storedBytes: live.reduce((a, p) => a + (p.bytes || 0) + (p.thumbBytes || 0), 0) },
      ops: OPS_PER_PHOTO, priceKeys: PRICE_KEYS, prices: s.prices || {},
      limits: { userDaily: s.userDaily, monthlyMax: s.monthlyMax, autoReserve: s.autoReserve, inspectDaily: limits3().inspectDaily, aiMonthly: limits3().aiMonthly || 0 },
      today: { total: usage.days?.[kstToday()]?.total || 0, users: Object.keys(usage.days?.[kstToday()]?.users || {}).length },
      actual, estimate: { aiCalls: est.aiCalls, transferBytes: est.transferBytes, cost: est.cost },
      scenarios: costScenarios(base),
      notes: [
        '모델명·무료 한도·단가는 코드에 넣지 않았습니다. 단가는 관리자가 공식 요금표를 확인해 입력한 값으로만 계산하며, 무료 사용량 차감은 반영하지 않습니다.',
        'Firestore 쓰기·읽기와 서버 요청 횟수는 현재 코드의 기본 흐름(등록→분석→검토)을 센 대략값입니다. 보고서·사진 내려받기, 화면 새로고침은 포함하지 않습니다.',
        '영상은 서버·AI로 보내지 않고 브라우저에서 뽑은 장면만 사진처럼 처리합니다(영상 저장 비용 없음).',
        '같은 사진·같은 조건의 재분석은 저장된 결과를 다시 써서 AI를 호출하지 않습니다.',
      ],
    });
  }));

  // 보존기간 정리 미리보기(관리자): 건수·용량만
  app.get('/api/inspect/retention', requireAdmin, wrap(async (req, res) => { res.json(await retentionPlan()); }));
  // 실행: 미리보기의 건수를 그대로 보내야 실행(그 사이 바뀌면 409). 시험은 에뮬레이터에서만 한다.
  app.post('/api/inspect/retention/run', requireAdmin, wrap(async (req, res) => {
    const plan = await retentionPlan(true);
    if (!plan.days) throw err(409, '보존기간이 설정되지 않아 정리할 수 없습니다(0일 = 정리 안 함).');
    const c = req.body?.confirm || {};
    if (Number(c.inspections) !== plan.inspections || Number(c.photos) !== plan.photos) throw err(409, '미리보기 이후 대상이 바뀌었습니다. 다시 미리보기 후 실행하세요.');
    let files = 0; let failed = 0;
    for (const p of plan._photos) {
      for (const path of [p.workPath, p.thumbPath, p.originalPath].filter(Boolean)) {
        try { await fbucket().file(path).delete({ ignoreNotFound: true }); files++; } catch { failed++; }
      }
    }
    if (failed) throw err(500, `파일 ${failed}건을 지우지 못해 기록은 남겨 두었습니다. 잠시 후 다시 시도하세요.`);
    const w = fdb().bulkWriter();
    for (const p of plan._photos) w.delete(PH().doc(p.id));
    for (const f of plan._finds) w.delete(FINDS().doc(f));
    for (const i of plan._ins) w.delete(INS().doc(i));
    await w.close();
    const report = { at: now(), by: req.user.uid, days: plan.days, inspections: plan.inspections, photos: plan.photos, files, bytes: plan.bytes };
    await fdb().doc('meta/inspect_usage').set({ lastPurge: report }, { merge: true });
    res.json(report);
  }));
}

const kstMonth = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 7) : ''; };

async function retentionPlan(withItems = false) {
  const days = Number(inspectSettings().retentionDays) || 0; const at = now();
  const insAll = (await INS().select('deletedAt').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const dueIns = new Set(insAll.filter((x) => retentionDue(x.deletedAt, days, at)).map((x) => x.id));
  const photos = (await PH().select('deletedAt', 'inspectionId', 'workPath', 'thumbPath', 'originalPath', 'bytes', 'thumbBytes').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  // 정리 대상: 보존기간이 지난 삭제 점검의 모든 사진 + 삭제 표시 후 보존기간이 지난 사진
  const due = photos.filter((p) => dueIns.has(p.inspectionId) || retentionDue(p.deletedAt, days, at));
  const dueIds = new Set(due.map((p) => p.id));
  const finds = dueIds.size ? (await FINDS().select('photoId').get()).docs.filter((d) => dueIds.has(d.data().photoId)).map((d) => d.id) : [];
  const out = { days, inspections: dueIns.size, photos: due.length, finds: finds.length, bytes: due.reduce((a, p) => a + (p.bytes || 0) + (p.thumbBytes || 0), 0),
    deletedWaiting: insAll.filter((x) => x.deletedAt && !dueIns.has(x.id)).length + photos.filter((p) => p.deletedAt && !dueIds.has(p.id) && !dueIns.has(p.inspectionId)).length,
    note: days ? `사용자가 삭제한 지 ${days}일이 지난 점검·사진만 대상입니다. 삭제하지 않은 자료는 정리하지 않습니다.` : '보존기간이 0일(정리 안 함)입니다. 삭제한 자료도 그대로 보관합니다.' };
  if (withItems) Object.assign(out, { _photos: due, _finds: finds, _ins: [...dueIns] });
  return out;
}
