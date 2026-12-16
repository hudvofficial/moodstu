import { createCalendarEvent, updateCalendarEvent } from "@/app/actions/calendar-mutations";

const mockQueue = jest.fn().mockResolvedValue({ error: null });
const mockInsert = jest.fn().mockReturnValue({
  select: () => ({ single: async () => ({ data: { id: "local" } }) }),
});
const mockUpdate = jest.fn().mockReturnValue({ eq: async () => ({ error: null }) });
const mockDb = {
  from(table: string) {
    if (table === "schedules") return { insert: mockInsert, update: mockUpdate };
    if (table === "google_sync_queue") return { upsert: mockQueue };
    throw new Error(table);
  },
};
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/auth_utils", () => ({
  withAuth: (action: (client: typeof mockDb, user: string) => unknown) => action(mockDb, "tester"),
}));
jest.mock("@/lib/calendar-auth", () => ({
  requireCalendarAccess: async () => ({}),
  requireCalendarTargetEmployee: jest.fn(),
  requireCalendarScheduleEditable: async () => ({ google_event_id: "remote", color_id: "7" }),
}));

const form = { title: "Sample", event_date: "2026-12-20", employee_id: "tester", sync_to_google: true };
beforeEach(() => jest.clearAllMocks());

test.each(["1","2","3","4","5","6","7","8","9","10","11"])("queue Google color %s exactly once", async id => {
  await createCalendarEvent({ ...form, color_id: id });
  expect(mockInsert.mock.calls[0][0].color_id).toBe(id);
  expect(mockQueue).toHaveBeenCalledTimes(1);
  expect(mockQueue.mock.calls[0][0].payload).toMatchObject({ colorId: id, start: { date: "2026-12-20" } });
});

test("local-only creation never enqueues, default uses calendar color", async () => {
  await createCalendarEvent({ ...form, color_id: "1", sync_to_google: false });
  expect(mockQueue).not.toHaveBeenCalled();
  await createCalendarEvent({ ...form, color_id: "blue" });
  expect(mockQueue.mock.calls[0][0].payload).not.toHaveProperty("colorId");
});

test("unchanged, explicit and cleared colors remain distinct for PATCH", async () => {
  for (const color_id of [undefined, "11", "blue"]) {
    await updateCalendarEvent({ ...form, eventId: "local", color_id });
  }
  expect(mockQueue.mock.calls[0][0].payload).not.toHaveProperty("colorId");
  expect(mockQueue.mock.calls[1][0].payload.colorId).toBe("11");
  expect(mockQueue.mock.calls[2][0].payload.colorId).toBeNull();
});
