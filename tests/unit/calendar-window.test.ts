import { googleGridWindow } from "@/lib/utils/calendar-window";

test("Google range covers six rows including every cross-month week in Vietnam", () => {
  for (let year = 2025; year <= 2032; year++) {
    for (let month = 1; month <= 12; month++) {
      const { timeMin, timeMax } = googleGridWindow(month, year);
      const first = new Date(Date.UTC(year, month - 1, 1));
      const gridStart = first.getTime() - ((first.getUTCDay() + 6) % 7 * 24 + 7) * 3600000;
      expect(Date.parse(timeMin)).toBeLessThanOrEqual(gridStart);
      expect(Date.parse(timeMax)).toBeGreaterThanOrEqual(gridStart + 42 * 86400000);
      expect(Date.parse(timeMax) - Date.parse(timeMin)).toBeLessThanOrEqual(52 * 86400000);
    }
  }
});
