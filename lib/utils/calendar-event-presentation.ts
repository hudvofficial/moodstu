import type { UnifiedCalendarEvent } from "@/types/calendar.types";

// Google Calendar colors.get, event palette (not calendar IDs).
export const GOOGLE_COLORS: Record<string, string> = {
  "1": "#a4bdfc",
  "2": "#7ae7bf",
  "3": "#dbadff",
  "4": "#ff887c",
  "5": "#fbd75b",
  "6": "#ffb878",
  "7": "#46d6db",
  "8": "#e1e1e1",
  "9": "#5484ed",
  "10": "#51b749",
  "11": "#dc2127"
};
export const DEFAULT_CALENDAR_COLOR = "#039be5";

export function eventColor(id?: string | null) {
  return id && Object.hasOwn(GOOGLE_COLORS, id) ? GOOGLE_COLORS[id] : undefined;
}

export function calendarStyle(background?: string | null) {
  const backgroundColor = background && /^#[a-f0-9]{6}$/i.test(background) ? background : DEFAULT_CALENDAR_COLOR;
  const [r, g, b] = [1, 3, 5].map(i => {
    const x = parseInt(backgroundColor.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return { backgroundColor, color: 0.2126*r + 0.7152*g + 0.0722*b > 0.179 ? "#000" : "#fff" };
}

// Local schedules store wall-clock time, Google returns instants with offsets.
const time = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function eventTime(event: UnifiedCalendarEvent, range = false) {
  if (event.allDay || !event.start.includes("T")) return "";
  const display = (value: string) => event.source === "schedule" ? value.slice(11, 16) : time.format(new Date(value));
  const start = display(event.start);
  return range && event.end?.includes("T") && event.end !== event.start ? start + " – " + display(event.end) : start;
}

export function scheduleColor(event: UnifiedCalendarEvent, snapshot: {
  linkedColors: Record<string, string>;
  primaryColor: string | null;
}) {
  const linked = event.googleEventId ? snapshot.linkedColors[event.googleEventId] : null;
  return event.backgroundColor || linked || snapshot.primaryColor;
}

// Postgres RPC emits +00, REST emits +00:00. Preserve an explicit timed end.
export function scheduleAllDay(start: string, end: string | null) {
  const midnight = /T00:00:00(?:\.0+)?(?:Z|\+00(?::?00)?)?$/;
  return !start.includes("T") || (midnight.test(start) && (!end || midnight.test(end)));
}
