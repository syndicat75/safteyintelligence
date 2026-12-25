// 5-B 계절 위험 안내(참고): 월별로 일반적으로 주의하는 위험요인 주제와 등록 자료 검색어.
// 법적 의무·공식 지침 문구가 아니라 '자료 찾기' 출발점이다. 실제 근거는 등록된 자료로만 확인한다.
export const SEASON_TOPICS = [
  { key: 'thaw', label: '해빙기 지반·사면 점검', months: [2, 3, 4], words: ['해빙', '사면', '붕괴', '지반'] },
  { key: 'heat', label: '폭염·온열질환', months: [6, 7, 8, 9], words: ['폭염', '온열', '열사병', '더위'] },
  { key: 'rain', label: '장마·집중호우(침수·감전·토사)', months: [6, 7, 8], words: ['호우', '장마', '침수', '토사'] },
  { key: 'typhoon', label: '태풍·강풍', months: [8, 9, 10], words: ['태풍', '강풍'] },
  { key: 'cold', label: '한파·동절기(한랭질환·결빙·질식)', months: [11, 12, 1, 2], words: ['한파', '동절기', '결빙', '한랭', '갈탄'] },
  { key: 'fire', label: '건조기 화재·폭발', months: [3, 4, 11, 12, 1], words: ['화재', '폭발', '건조'] },
];
export function seasonTopics(today) {
  const m = Number(String(today).slice(5, 7));
  return SEASON_TOPICS.filter((t) => t.months.includes(m));
}
// 등록 자료 중 계절 주제 검색어가 들어간 것(제목·요약)
export function seasonMatches(topic, records, limit = 5) {
  const hit = (r) => { const t = `${r.data?.title || ''} ${r.data?.summary || ''}`; return topic.words.some((w) => t.includes(w)); };
  return records.filter(hit).slice(0, limit);
}
// 반복 업무 다음 회차 기한(반복 종료일 넘으면 null)
export function nextRepeatDue(due, repeat, until) {
  if (!due || !repeat || repeat === '반복 안 함') return null;
  const d = new Date(`${String(due).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  if (repeat === '매주') d.setUTCDate(d.getUTCDate() + 7);
  else if (repeat === '매월') d.setUTCMonth(d.getUTCMonth() + 1);
  else if (repeat === '분기') d.setUTCMonth(d.getUTCMonth() + 3);
  else if (repeat === '매년') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else return null;
  const n = d.toISOString().slice(0, 10);
  return until && n > String(until).slice(0, 10) ? null : n;
}
