// A six-row month grid can extend 14 days beyond February.
// Also cover the previous week, including Vietnam's UTC+7 day boundary.
export function googleGridWindow(month: number, year: number) {
  const normalized = Math.min(12, Math.max(1, Math.trunc(month)));
  const iso = (day: number) => new Date(Date.UTC(year, normalized - 1, day)).toISOString();
  const next = new Date(Date.UTC(year, normalized, 1));
  next.setUTCDate(next.getUTCDate() + 14);
  return { timeMin: iso(1 - 7), timeMax: next.toISOString() };
}
