import { calendarPeriod, calendarReader } from "@/lib/utils/calendar-initial";

const fresh = { success: true as const, data: [] };
const seed = () => ({ month: 12, year: 2026, startedAt: Date.now(), events: Promise.resolve(fresh) });

test("calendar month uses query or Vietnam date at year boundary", () => {
  expect(calendarPeriod(undefined, new Date("2026-12-31T17:00Z"))).toEqual({ month: 1, year: 2027 });
  expect(calendarPeriod(["2026-12-17"])).toEqual({ month: 12, year: 2026 });
});

test("only first read uses streamed events, writes always refetch", async () => {
  const read = jest.fn().mockResolvedValue(fresh);
  const load = calendarReader(seed(), read);
  await load(12, 2026);
  expect(read).not.toHaveBeenCalled();
  await load(12, 2026);
  expect(read).toHaveBeenCalledWith(12, 2026, "month");
});

test("discard mismatched, expired or failed reads", async () => {
  const read = jest.fn().mockResolvedValue(fresh);
  const load = calendarReader(seed(), read);
  await load(1, 2027);
  await load(12, 2026);
  await calendarReader({ ...seed(), startedAt: 0 }, read)(12, 2026);
  await calendarReader({ ...seed(), events: Promise.reject(new Error()) }, read)(12, 2026);
  expect(read).toHaveBeenCalledTimes(4);
});
