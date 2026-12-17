import type { fetchCalendarEvents } from "@/app/actions/calendar-queries";

type Events = Awaited<ReturnType<typeof fetchCalendarEvents>>;
export interface InitialCalendar {
  month: number;
  year: number;
  startedAt: number;
  events: Promise<Events | null>;
}

export function calendarPeriod(date: string | string[] | undefined, now = new Date()) {
  const value = Array.isArray(date) ? date[0] : date;
  const parsed = value && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + "T00:00:00Z") : null;
  const day = parsed && Number.isFinite(parsed.getTime())
    ? parsed : new Date(now.getTime() + 7 * 3600000);
  return { month: day.getUTCMonth() + 1, year: day.getUTCFullYear() };
}

// Per mount only. Never replay a prefetched result on a mutation or month change.
export function calendarReader(initial: InitialCalendar | undefined, read: typeof fetchCalendarEvents) {
  let pending = initial;
  return async (month: number, year: number): Promise<Events> => {
    const seed = pending;
    pending = undefined;
    if (seed && seed.month === month && seed.year === year &&
        Math.abs(Date.now() - seed.startedAt) < 15000) {
      const result = await seed.events.catch(() => null);
      if (result?.success) return result;
    }
    return read(month, year, "month");
  };
}
