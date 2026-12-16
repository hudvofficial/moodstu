import { createCalendarSyncRunner } from "../../lib/utils/calendar-sync-runner";

const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });

test("mounts share a worker and rapid writes trigger one trailing run", async () => {
  const run = createCalendarSyncRunner();
  const mock = global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ processed: 0 }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ processed: 2 }) });
  const first = run();
  expect(run()).toBe(first);
  expect(run(true)).toBe(first);
  expect(run(true)).toBe(first);
  expect(mock).toHaveBeenCalledTimes(1);
  expect(await first).toBe(true);
  expect(mock).toHaveBeenCalledTimes(2);
});

test("a failed request does not swallow a queued write", async () => {
  const run = createCalendarSyncRunner();
  const mock = global.fetch = jest.fn().mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ ok: true, json: async () => ({ processed: 0 }) });
  const first = run();
  run(true);
  expect(await first).toBe(true);
  expect(mock).toHaveBeenCalledTimes(2);
  expect(await run()).toBe(false);
});
