export const analysisHours = { morning: 7, midday: 11, afternoon: 16 };

export function nextAnalysisAt(from = new Date()) {
  const local = new Date(from.getTime() + 9 * 3600000);
  for (const hour of Object.values(analysisHours)) {
    local.setUTCHours(hour, 30, 0, 0);
    const candidate = new Date(local.getTime() - 9 * 3600000);
    if (candidate > from) return candidate;
  }
  local.setUTCDate(local.getUTCDate() + 1);
  local.setUTCHours(analysisHours.morning, 30, 0, 0);
  return new Date(local.getTime() - 9 * 3600000);
}
