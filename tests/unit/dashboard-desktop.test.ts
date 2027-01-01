import { chartSeries, dashboardPeriod, periodKey, recentPeriods, selectedPeriod } from "@/lib/dashboard-period";
import {
  getDashboardCritical,
  getDashboardPaymentRemindersSection,
  getDashboardRevenueChartSection,
  getDashboardServiceBreakdownSection,
  getDashboardUpcomingEventsSection,
} from "@/lib/api/dashboard";
import type { Role } from "@/types/roles";

const rpc = jest.fn();
const from = jest.fn();
let role: Role = "admin";
let missingPreviousYear = false;
let missingLedger = false;

jest.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
jest.mock("@sentry/nextjs", () => ({ captureException: jest.fn() }));
jest.mock("@/lib/supabase/server", () => ({ createAdminClient: async () => ({ rpc, from }) }));
jest.mock("@/lib/auth_utils", () => ({
  getAuthenticatedUserContext: async () => ({ user: { id: "test" }, employee: { id: "employee" }, shellRole: role }),
}));

const jan = dashboardPeriod(new Date(2027, 0, 10));
const dec = dashboardPeriod(new Date(2026, 11, 15));
const months = (year: number) => Array.from({ length: 12 }, (_, i) => ({
  raw_month: i + 1,
  revenue: year === 2026 ? 10 : 30,
  cash_in: 20,
  profit: year === 2026 ? -5 : 2,
}));

beforeEach(() => {
  role = "admin";
  from.mockReset();
  missingPreviousYear = false;
  missingLedger = false;
  rpc.mockReset().mockImplementation((name: string, args: Record<string, number>) => {
    switch (name) {
      case "dashboard_critical_kpis":
        return { single: async () => ({ data: {
          total_debt: 140, current_contracts: 8, previous_contracts: 4,
          current_completed: 6, previous_completed: 3,
        } }) };
      case "finance_pnl_by_month":
        if (missingLedger || (missingPreviousYear && args.p_year === 2026)) {
          return { error: { message: "Unavailable" } };
        }
        return { data: months(args.p_year) };
      case "dashboard_revenue_chart":
        return { data: [{ month_label: "T12", revenue: 15 }, { month_label: "T1", revenue: 20 }] };
      case "dashboard_service_breakdown":
        return { data: [{ service_type: "baby", contract_count: 8, revenue: 950 }] };
      case "finance_pending_collections":
        return { data: [{ id: "one", remaining_amount: 22, delivered_at: "2027-01-01" },
          { id: "two", remaining_amount: 14, work_date: "2026-12-10" }] };
      default:
        throw new Error("Unexpected RPC " + name);
    }
  });
});

test("six selectable periods cross the year boundary and reject invalid or multiple values", () => {
  expect(recentPeriods(jan).map(periodKey)).toEqual([
    "2027-01", "2026-12", "2026-11", "2026-10", "2026-09", "2026-08",
  ]);
  expect(selectedPeriod(jan, "2026-12")).toEqual(dec);
  for (const invalid of ["2027-02", "2026-07", "2026-13", "2026-8", ["2026-10", "2027-01"], undefined]) {
    expect(selectedPeriod(jan, invalid)).toEqual(jan);
  }
});

test("a selected period reaches each aggregate without a second ledger year when unnecessary", async () => {
  const { kpis, period } = await getDashboardCritical(dec);
  await getDashboardRevenueChartSection(dec);
  await getDashboardServiceBreakdownSection(dec);
  expect(period).toEqual(dec);
  expect(kpis.ledger?.map(periodKey)).toEqual(recentPeriods(dec).reverse().map(periodKey));
  expect(rpc).toHaveBeenCalledWith("dashboard_critical_kpis", { p_month: 12, p_year: 2026 });
  expect(rpc).toHaveBeenCalledWith("dashboard_revenue_chart", { p_month: 12, p_year: 2026, p_months: 6 });
  expect(rpc).toHaveBeenCalledWith("dashboard_service_breakdown", { p_month: 12, p_year: 2026, p_can_view_financials: true });
  expect(rpc.mock.calls.filter(([name]) => name === "finance_pnl_by_month")).toHaveLength(1);
});

test("revenue, receipts and signed profit stay distinct and align across years", async () => {
  const { kpis, errors } = await getDashboardCritical(jan);
  const { data } = await getDashboardRevenueChartSection(jan);
  expect(errors).toEqual([]);
  expect(kpis).toMatchObject({
    totalRevenue: 30, cashIn: 20, profit: 2, totalDebt: 140, newContracts: 8, completedContracts: 6,
    revenueChange: 200, cashInChange: 0, profitChange: 140,
  });
  expect(kpis.ledger?.map(periodKey)).toEqual(recentPeriods(jan).reverse().map(periodKey));
  expect(chartSeries(data, kpis.ledger)).toEqual([
    { month: "T12", earned: 10, cashIn: 15 },
    { month: "T1", earned: 30, cashIn: 20 },
  ]);
});

test("missing historical data leaves a gap and cannot create fake growth", async () => {
  missingPreviousYear = true;
  const { kpis } = await getDashboardCritical(jan);
  expect(kpis).toMatchObject({ totalRevenue: 30, cashIn: 20, profit: 2,
    revenueChange: null, cashInChange: null, profitChange: null });
  expect(chartSeries([{ month: "T12", revenue: 12 }], kpis.ledger)[0]).toEqual({ month: "T12", earned: null, cashIn: 12 });
});

test("a rejected request for last year's ledger does not hide this month's figures", async () => {
  const normal = rpc.getMockImplementation()!;
  rpc.mockImplementation((name, args) => name === "finance_pnl_by_month" && args.p_year === 2026
    ? Promise.reject(new Error("network")) : normal(name, args));
  const { kpis } = await getDashboardCritical(jan);
  expect(kpis).toMatchObject({ totalRevenue: 30, revenueChange: null, profit: 2, cashIn: 20 });
  expect(kpis.ledger?.map(periodKey)).toEqual(["2027-01"]);
});

test("missing contract aggregates are marked as unavailable while the ledger stays usable", async () => {
  rpc.mockImplementationOnce(() => { throw new Error("aggregate offline"); });
  const { kpis, errors } = await getDashboardCritical(jan);
  expect(errors).toContain("KPI: aggregate offline");
  expect(kpis).toMatchObject({ aggregatesUnavailable: true, totalRevenue: 30, profit: 2, cashIn: 20 });
});

test("failure of the current ledger keeps contract and debt information and reports the error", async () => {
  missingLedger = true;
  const { kpis, errors } = await getDashboardCritical(jan);
  expect(errors.length).toBeGreaterThan(0);
  expect(kpis).toMatchObject({ totalDebt: 140, newContracts: 8, completedContracts: 6 });
  expect(kpis.ledger).toBeUndefined();
});

test.each(["sale", "media", "viewer"] as const)("no financial query or revenue exposure for %s", async r => {
  role = r;
  const { kpis } = await getDashboardCritical(jan);
  const services = await getDashboardServiceBreakdownSection(jan);
  const chart = await getDashboardRevenueChartSection(jan);
  const payments = await getDashboardPaymentRemindersSection();
  expect(kpis.ledger).toBeUndefined();
  expect(kpis.totalDebt).toBe(0);
  expect(kpis.newContracts).toBe(r === "sale" ? 8 : 0);
  expect(services.data.map(item => item.revenue)).toEqual(r === "sale" ? [0] : []);
  expect(chart.data).toEqual([]);
  expect(payments.data).toEqual([]);
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(r === "sale"
    ? ["dashboard_critical_kpis", "dashboard_service_breakdown"] : []);
});

test("delivery determines collection priority even if the appointment date is past", async () => {
  const { data } = await getDashboardPaymentRemindersSection();
  expect(data.map(item => [item.href, item.isOverdue, item.stageName])).toEqual([
    ["/contracts/one", true, "Đã giao chưa thu"],
    ["/contracts/two", false, "Chờ giao"],
  ]);
});

test("the calendar retains wall-clock times, omits midnight on all-day events and groups a contract's dates", async () => {
  const contract = { id: "h1", contract_code: "HD-T", customers: { full_name: "Test" } };
  const rows: Record<string, object[]> = {
    contract_events: [
      { id: "photo", event_date: "2027-01-03", event_type: "ngay_chup", title: "Chụp ảnh",
        start_time: "08:30:00", end_time: "10:00:00", location: "Studio", contracts: contract },
      { id: "delivery", event_date: "2027-01-04", event_type: "giao_san_pham", contracts: contract },
    ],
    schedules: [
      { id: "all-day", event_date: "2027-01-01T00:00:00+00:00", event_type: "Cả ngày" },
      { id: "meeting", event_date: "2027-01-02T14:15:00+00:00", end_date: "2027-01-02T15:00:00+00:00",
        event_type: "Họp", color_id: "6", location: "Phòng họp" },
    ],
    work_tasks: [{ id: "film", deadline: "2027-01-05", work_type: "dung_phim", start_time: "09:15:00" }],
  };
  from.mockImplementation((name: string) => {
    const chain: Record<string, unknown> = { data: rows[name] };
    for (const method of ["select", "is", "neq", "not", "gte", "lt", "or", "order", "limit", "eq"]) {
      chain[method] = () => chain;
    }
    return chain;
  });
  const { data, errors } = await getDashboardUpcomingEventsSection();
  expect(errors).toEqual([]);
  expect(data).toHaveLength(4);
  expect(data[0]).toMatchObject({ id: "all-day", startTime: "", endTime: "" });
  expect(data[1]).toMatchObject({ id: "meeting", startTime: "14:15", endTime: "15:00", colorId: "6" });
  expect(data[2]).toMatchObject({ href: "/contracts/h1", eventCount: 2, title: "Chụp ảnh",
    location: "Studio", startTime: "08:30", endTime: "10:00" });
  expect(data[2].milestones?.map(item => item.eventDate)).toEqual(["2027-01-03", "2027-01-04"]);
  expect(data[3]).toMatchObject({ title: "Dựng phim", startTime: "09:15", endTime: "" });
});
