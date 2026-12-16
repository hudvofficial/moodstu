import { fetchCalendarGoogleSnapshot } from "@/app/actions/calendar-queries";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const month = Number(params.get("month"));
  const year = Number(params.get("year"));
  if (!Number.isInteger(month) || month < 1 || month > 12 ||
      !Number.isInteger(year) || year < 1000 || year > 9999) {
    return new Response(null, { status: 400, headers });
  }
  // Reuse the action's authentication, calendar permissions and filtering.
  try {
    const result = await fetchCalendarGoogleSnapshot(month, year, "month");
    if (result.success) return Response.json(result.data, { headers });
    return new Response(null, { status: 403, headers });
  } catch {
    return new Response(null, { status: 502, headers });
  }
}
