// 5.5-R 장애·실패 작업 정리(순수 함수). 저장된 실행 기록만 사용한다.
export const REPEAT_WARN = 3; // 같은 대상이 연속으로 이만큼 실패하면 반복 오류

// events: [{ target, at, ok, message, link }] → 대상별 실패 묶음(처음·마지막 실패, 횟수, 복구 시각)
export function failureStreaks(events) {
  const by = new Map(); const out = [];
  for (const e of [...events].filter((x) => x.at).sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    const open = by.get(e.target);
    if (!e.ok) {
      if (open) { open.lastAt = e.at; open.count += 1; open.message = e.message || open.message; }
      else { const s = { kind: e.kind, target: e.target, link: e.link || '', firstAt: e.at, lastAt: e.at, count: 1, message: e.message || '원인 기록 없음', recoveredAt: null }; by.set(e.target, s); out.push(s); }
    } else if (open) { open.recoveredAt = e.at; by.delete(e.target); }
  }
  return out.map((s) => ({ ...s, repeated: !s.recoveredAt && s.count >= REPEAT_WARN }))
    .sort((a, b) => Number(!!a.recoveredAt) - Number(!!b.recoveredAt) || String(b.lastAt).localeCompare(String(a.lastAt)));
}
