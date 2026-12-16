/** @jest-environment node */
import { GET } from "@/app/api/calendar/google/route";
import { fetchCalendarGoogleSnapshot } from "@/app/actions/calendar-queries";

jest.mock("@/app/actions/calendar-queries", () => ({ fetchCalendarGoogleSnapshot: jest.fn() }));
const snapshot = fetchCalendarGoogleSnapshot as jest.Mock;
const request = (query = "month=12&year=2026") => new Request("https://example.org/api/calendar/google?" + query);

test("rejects invalid dates before fetching", async () => {
  expect((await GET(request("month=13&year=2026"))).status).toBe(400);
  expect(snapshot).not.toHaveBeenCalled();
});

test("only sends authorized private data", async () => {
  snapshot.mockResolvedValueOnce({ success: false, error: "private" });
  const denied = await GET(request());
  expect(denied.status).toBe(403);
  expect(await denied.text()).toBe("");
  snapshot.mockResolvedValueOnce({ success: true, data: { events: [] } });
  const response = await GET(request());
  expect(snapshot).toHaveBeenCalledWith(12, 2026, "month");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ events: [] });
});
