import { calendarStyle, eventColor, eventTime, GOOGLE_COLORS, scheduleAllDay, scheduleColor } from "@/lib/utils/calendar-event-presentation";
import type { UnifiedCalendarEvent } from "@/types/calendar.types";

const base = { source: "schedule", start: "2026-12-20T09:00:00+00:00", googleEventId: "abc" } as UnifiedCalendarEvent;
const snapshot = { linkedColors: { abc: "#dbadff" }, primaryColor: "#fad165" };

test("schedule colors preserve selection, then linked Google color, then primary", () => {
  expect(scheduleColor({ ...base, backgroundColor: eventColor("9") }, snapshot)).toBe("#5484ed");
  expect(scheduleColor(base, snapshot)).toBe("#dbadff");
  expect(scheduleColor({ ...base, googleEventId: null }, snapshot)).toBe("#fad165");
  expect(eventColor("blue")).toBeUndefined();
  expect(eventColor("constructor")).toBeUndefined();
  expect(Object.keys(GOOGLE_COLORS)).toHaveLength(11);
});

test.each(Object.values(GOOGLE_COLORS))("keeps %s and achieves 4.5:1 contrast", background => {
  const style = calendarStyle(background);
  expect(style.backgroundColor).toBe(background);
  const luminance = [1,3,5].reduce((total, i, index) => {
    const v = Number.parseInt(background.slice(i,i+2),16)/255;
    return total + [0.2126,0.7152,0.0722][index]*(v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
  }, 0);
  expect(style.color === "#000" ? (luminance+0.05)/0.05 : 1.05/(luminance+0.05)).toBeGreaterThanOrEqual(4.5);
});

test("local wall time matches Google instant and all-day labels omit time", () => {
  expect(eventTime(base)).toBe("09:00");
  expect(eventTime({ ...base, source: "google", start: "2026-12-20T02:00:00Z" })).toBe("09:00");
  expect(eventTime({ ...base, allDay: true })).toBe("");
});

test("RPC and REST representations agree for legacy date-only schedules", () => {
  expect(scheduleAllDay("2026-12-20T00:00:00+00", null)).toBe(true);
  expect(scheduleAllDay("2026-12-20T00:00:00+00:00", null)).toBe(true);
  expect(scheduleAllDay("2026-12-20T00:00:00+00", "2026-12-20T01:00:00+00")).toBe(false);
});
