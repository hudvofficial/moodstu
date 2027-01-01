import { cache } from "react";
import { unstable_cache } from "next/cache";
import * as Sentry from "@sentry/nextjs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, subMonths } from "date-fns";
import {
  DASHBOARD_MONTHS as DASHBOARD_CHART_MONTHS,
  dashboardPeriod as currentPeriod,
  recentLedger,
} from "@/lib/dashboard-period";
import { getAuthenticatedUserContext } from "@/lib/auth_utils";
import { scheduleAllDay } from "@/lib/utils/calendar-event-presentation";
import { getEventTypeLabel, getWorkTypeLabel } from "@/types/contract-constants";
import type { EventType, WorkType } from "@/types/contract";
import {
  asNumber,
  asString,
  isMissingRpcError,
  monthWindow,
  readLedgerNumber,
  relationText,
} from "@/lib/finance-utils";
import { createAdminClient } from "@/lib/supabase/server";
import { canAccess, type Role } from "@/types/roles";
import type {
  DashboardAccess,
  DashboardBootstrapData,
  DashboardCriticalData,
  DashboardKPIs,
  DashboardPeriod,
  DashboardSectionResult,
  DashboardVisibility,
  PaymentReminderData,
  RevenueChartData,
  ServiceBreakdownData,
  ServiceTypeEnum,
  UpcomingEventData,
} from "@/types/dashboard";

type QueryError = { message?: string } | null;
type QueryRow = Record<string, unknown>;
// current_revenue/previous_revenue của RPC vẫn tồn tại trên DB nhưng không đọc nữa (bước #8, gỡ cột ở #29)
type DashboardCriticalKpiRpcRow = {
  total_debt?: unknown;
  current_contracts?: unknown;
  previous_contracts?: unknown;
  current_completed?: unknown;
  previous_completed?: unknown;
};
type DashboardRevenueChartRpcRow = {
  month_index?: unknown;
  month_label?: unknown;
  revenue?: unknown;
};
type DashboardServiceBreakdownRpcRow = {
  service_type?: unknown;
  contract_count?: unknown;
  revenue?: unknown;
};

const UPCOMING_DAYS = 14;
const LIST_LIMIT = 6;
const UPCOMING_SOURCE_LIMIT = LIST_LIMIT * 4;
// Granular cache tags for selective invalidation
export const DASHBOARD_CRITICAL_CACHE_TAG = "dashboard-critical";
export const DASHBOARD_REVENUE_CACHE_TAG = "dashboard-revenue";
export const DASHBOARD_SERVICES_CACHE_TAG = "dashboard-services";
export const DASHBOARD_EVENTS_CACHE_TAG = "dashboard-events";
export const DASHBOARD_PAYMENTS_CACHE_TAG = "dashboard-payments";

const DASHBOARD_CRITICAL_CACHE_SECONDS = 120; // 2 min — KPIs don't change sub-minute; 30s caused frequent cache-misses on mobile (each miss = full RPC ~200-400ms)
const DASHBOARD_SECTION_CACHE_SECONDS = 300; // 5 minutes for less critical sections
const DASHBOARD_LOCAL_UTC_OFFSET = "+07:00";
const DEFAULT_DASHBOARD_PROFILE_SLOW_MS = 500;

const SERVICE_LABELS: Record<string, string> = {
  studio: "Studio",
  ngay_cuoi: "Ngày cưới",
  combo: "Combo",
  baby: "Baby",
  gia_dinh: "Gia đình",
  sinh_nhat: "Sinh nhật",
  bau: "Bầu",
  concept: "Concept",
  couple: "Couple",
  ky_yeu: "Kỷ yếu",
  media: "Media",
  khac: "Khác",
};

const SERVICE_COLORS = [
  "#2563eb",
  "#059669",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#be123c",
  "#4f46e5",
];

function assertQueryOk(label: string, error: QueryError) {
  if (error) {
    throw new Error(`${label}: ${error.message || "Unknown database error"}`);
  }
}

function getDashboardProfileSlowMs() {
  const configured = Number(process.env.DASHBOARD_PROFILE_SLOW_MS);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_DASHBOARD_PROFILE_SLOW_MS;
}

function shouldLogDashboardTiming(durationMs: number) {
  if (process.env.DASHBOARD_PROFILE === "1") return true;
  if (process.env.DASHBOARD_PROFILE === "0") return false;
  return durationMs >= getDashboardProfileSlowMs();
}

async function profileDashboardSection<T>(
  label: string,
  loader: () => Promise<T>,
): Promise<T> {
  const startedAt = performance.now();

  try {
    return await loader();
  } finally {
    const durationMs = Math.round(performance.now() - startedAt);
    if (shouldLogDashboardTiming(durationMs)) {
      console.warn(`[dashboard-profile] ${label}=${durationMs}ms`);
    }
  }
}

function toDateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

function vietnamDateBoundaryToUtcIso(dateOnly: string) {
  const date = new Date(`${dateOnly}T00:00:00${DASHBOARD_LOCAL_UTC_OFFSET}`);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid dashboard date boundary: ${dateOnly}`);
  }
  return date.toISOString();
}

function vietnamTimestamptzWindow(window: { start: string; end: string }) {
  return {
    start: vietnamDateBoundaryToUtcIso(window.start),
    end: vietnamDateBoundaryToUtcIso(window.end),
  };
}

function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

// Lãi/lỗ có thể âm: chia cho |kỳ trước| để "lỗ 5tr → lãi 2tr" ra +140% chứ không phải −140%
function signedPercentChange(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : current < 0 ? -100 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

function emptyKpis(): DashboardKPIs {
  return {
    totalRevenue: 0,
    revenueChange: null,
    cashIn: 0,
    cashInChange: null,
    profit: 0,
    profitChange: null,
    newContracts: 0,
    contractsChange: null,
    totalDebt: 0,
    debtChange: null,
    completedContracts: 0,
    completedChange: null,
  };
}

function serviceLabel(value: unknown) {
  const key = asString(value, "khac") || "khac";
  return SERVICE_LABELS[key] || key;
}

function relationObject(value: unknown): QueryRow | null {
  const item = Array.isArray(value) ? value[0] : value;
  return item && typeof item === "object" ? (item as QueryRow) : null;
}

function isCancelledStatus(value: unknown) {
  const status = asString(value).toLowerCase();
  return status === "da_huy" || status === "cancelled" || status === "canceled";
}

function dateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return toDateOnly(date);
}

function compareDateAsc(left: string | null, right: string | null) {
  const leftTime = left ? new Date(left).getTime() : Number.POSITIVE_INFINITY;
  const rightTime = right ? new Date(right).getTime() : Number.POSITIVE_INFINITY;
  return leftTime - rightTime;
}

function visibilityForRole(role: Role): DashboardVisibility {
  return {
    canViewFinancials: role === "admin" || role === "manager",
    canViewContracts: role === "admin" || role === "manager" || role === "sale",
    canViewCalendar:
      role === "admin" ||
      role === "manager" ||
      role === "sale" ||
      role === "media",
  };
}

export type DashboardAccessWithUser = DashboardAccess & {
  userId: string;
};

export async function requireDashboardAccess(): Promise<DashboardAccessWithUser> {
  const context = await getAuthenticatedUserContext();

  if (!context) {
    throw new Error("Chưa đăng nhập.");
  }

  if (!canAccess(context.shellRole, "dashboard")) {
    throw new Error("Bạn không có quyền truy cập Dashboard.");
  }

  return {
    userId: context.user.id,
    employeeId: context.employee?.id ?? null,
    role: context.shellRole,
    visibility: visibilityForRole(context.shellRole),
  };
}

async function safeSection<T>(
  label: string,
  errors: string[],
  fallback: T,
  loader: () => Promise<T>,
): Promise<T> {
  try {
    return await loader();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown dashboard error";
    Sentry.captureException(error, {
      tags: { area: "dashboard-section" },
      extra: { label },
    });
    errors.push(`${label}: ${message}`);
    return fallback;
  }
}

// ADR-016 M2 / bước #8: doanh thu, két, lãi/lỗ đọc một sổ kỳ (finance_period_ledger) qua
// finance_pnl_by_month — KHÔNG còn cộng payments + receipts rồi gọi là "doanh thu".
// dashboard_critical_kpis.current_revenue/previous_revenue vẫn tồn tại trên DB nhưng không đọc nữa.
type LedgerKpis = Pick<
  DashboardKPIs,
  "totalRevenue" | "revenueChange" | "cashIn" | "cashInChange" | "profit" | "profitChange" | "ledger"
>;

async function queryLedgerKpis(
  supabase: SupabaseClient,
  month: number,
  year: number,
): Promise<LedgerKpis> {
  // Khi kỳ sáu tháng qua giao năm, dùng cùng sổ kỳ cho cả hai năm.
  const years = month < DASHBOARD_CHART_MONTHS ? [year, year - 1] : [year];
  const results = await Promise.allSettled(
    years.map(async (p_year) => supabase.rpc("finance_pnl_by_month", { p_year })),
  );
  const rows = results.flatMap((response, index) => {
    if (response.status === "rejected" || response.value.error) {
      const error = response.status === "rejected" ? response.reason : response.value.error;
      // Không để lỗi lịch sử kéo KPI hiện tại về 0.
      if (index > 0) {
        Sentry.captureException(error, { tags: { area: "dashboard-ledger-history" } });
        return [];
      }
      throw new Error(`Lỗi tải sổ kỳ ${years[index]}: ${error?.message ?? "Không có phản hồi"}`);
    }
    return ((response.value.data || []) as QueryRow[]).map((row) => ({
      year: years[index],
      month: asNumber(row.raw_month),
      revenue: readLedgerNumber(row.revenue),
      cashIn: readLedgerNumber(row.cash_in),
      profit: readLedgerNumber(row.profit),
    }));
  });

  const previousMonth = month === 1 ? 12 : month - 1;
  const previousYear = month === 1 ? year - 1 : year;
  const current = rows.find((row) => row.year === year && row.month === month);
  const previous = rows.find(
    (row) => row.year === previousYear && row.month === previousMonth,
  );

  return {
    ledger: recentLedger(rows, currentPeriod(new Date(year, month - 1, 1))),
    totalRevenue: current?.revenue ?? 0,
    revenueChange: previous ? percentChange(current?.revenue ?? 0, previous.revenue) : null,
    cashIn: current?.cashIn ?? 0,
    cashInChange: previous ? percentChange(current?.cashIn ?? 0, previous.cashIn) : null,
    profit: current?.profit ?? 0,
    profitChange: previous ? signedPercentChange(current?.profit ?? 0, previous.profit) : null,
  };
}

function mapDashboardKpisFromAggregate(
  row: DashboardCriticalKpiRpcRow | null,
  visibility: DashboardVisibility,
): DashboardKPIs {
  const kpis = emptyKpis();

  if (visibility.canViewFinancials) {
    kpis.totalDebt = asNumber(row?.total_debt);
  }

  if (visibility.canViewContracts) {
    const currentContracts = asNumber(row?.current_contracts);
    const previousContracts = asNumber(row?.previous_contracts);
    const currentCompleted = asNumber(row?.current_completed);
    const previousCompleted = asNumber(row?.previous_completed);

    kpis.newContracts = currentContracts;
    kpis.contractsChange = percentChange(currentContracts, previousContracts);
    kpis.completedContracts = currentCompleted;
    kpis.completedChange = percentChange(currentCompleted, previousCompleted);
  }

  return kpis;
}

async function queryKpisFallback(
  supabase: SupabaseClient,
  visibility: DashboardVisibility,
  now: DashboardPeriod,
): Promise<DashboardKPIs> {
  const current = monthWindow(now.month, now.year);
  const previousDate = subMonths(new Date(now.year, now.month - 1, 1), 1);
  const previous = monthWindow(previousDate.getMonth() + 1, previousDate.getFullYear());
  const currentUpdatedAt = vietnamTimestamptzWindow(current);
  const previousUpdatedAt = vietnamTimestamptzWindow(previous);

  const kpis = emptyKpis();

  if (visibility.canViewFinancials) {
    const debtRows = await supabase
      .from("contracts")
      .select("remaining_amount")
      .is("deleted_at", null)
      .neq("status", "da_huy")
      .gt("remaining_amount", 0);

    assertQueryOk("Lỗi tải công nợ", debtRows.error);

    kpis.totalDebt = (debtRows.data || []).reduce(
      (sum, row) => sum + asNumber(row.remaining_amount),
      0,
    );
  }

  if (visibility.canViewContracts) {
    const [currentContracts, previousContracts, currentCompleted, previousCompleted] =
      await Promise.all([
        supabase
          .from("contracts")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null)
          .neq("status", "da_huy")
          .gte("contract_date", current.start)
          .lt("contract_date", current.end),
        supabase
          .from("contracts")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null)
          .neq("status", "da_huy")
          .gte("contract_date", previous.start)
          .lt("contract_date", previous.end),
        supabase
          .from("contracts")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null)
          .eq("status", "hoan_thanh")
          .gte("updated_at", currentUpdatedAt.start)
          .lt("updated_at", currentUpdatedAt.end),
        supabase
          .from("contracts")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null)
          .eq("status", "hoan_thanh")
          .gte("updated_at", previousUpdatedAt.start)
          .lt("updated_at", previousUpdatedAt.end),
      ]);

    assertQueryOk("Lỗi tải hợp đồng mới", currentContracts.error);
    assertQueryOk("Lỗi tải hợp đồng mới kỳ trước", previousContracts.error);
    assertQueryOk("Lỗi tải hợp đồng hoàn thành", currentCompleted.error);
    assertQueryOk("Lỗi tải hợp đồng hoàn thành kỳ trước", previousCompleted.error);

    kpis.newContracts = currentContracts.count || 0;
    kpis.contractsChange = percentChange(
      currentContracts.count || 0,
      previousContracts.count || 0,
    );
    kpis.completedContracts = currentCompleted.count || 0;
    kpis.completedChange = percentChange(
      currentCompleted.count || 0,
      previousCompleted.count || 0,
    );
  }

  return kpis;
}

async function queryCriticalKpis(
  supabase: SupabaseClient,
  visibility: DashboardVisibility,
  month: number,
  year: number,
): Promise<DashboardKPIs> {
  const { data, error } = await supabase
    .rpc("dashboard_critical_kpis", {
      p_month: month,
      p_year: year,
    })
    .single();

  if (error) {
    console.warn("[RPC Fallback] dashboard_kpis error:", error);
    return queryKpisFallback(supabase, visibility, currentPeriod(new Date(year, month - 1, 1)));
  }

  return mapDashboardKpisFromAggregate(
    (data || null) as DashboardCriticalKpiRpcRow | null,
    visibility,
  );
}

async function queryKpis(
  supabase: SupabaseClient,
  visibility: DashboardVisibility,
  errors: string[],
  now = currentPeriod(),
): Promise<DashboardKPIs> {
  if (!visibility.canViewFinancials && !visibility.canViewContracts) {
    return emptyKpis();
  }

  const [critical, ledger] = await Promise.all([
    safeSection<DashboardKPIs>("KPI", errors, { ...emptyKpis(), aggregatesUnavailable: true }, () =>
      queryCriticalKpis(supabase, visibility, now.month, now.year),
    ),
    // Sổ kỳ không có fallback két-gọi-là-doanh-thu (ADR-016 M2): lỗi → 3 số tiền = 0 + thông báo,
    // KHÔNG kéo hợp đồng/công nợ về 0 theo.
    visibility.canViewFinancials
      ? queryLedgerKpis(supabase, now.month, now.year).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : "Unknown ledger error";
          Sentry.captureException(error, {
            tags: { area: "dashboard-section" },
            extra: { label: "KPI.ledger" },
          });
          errors.push(`KPI sổ kỳ: ${message}`);
          return null;
        })
      : null,
  ]);

  return ledger ? { ...critical, ...ledger } : critical;
}

async function queryRevenueChartFallback(
  supabase: SupabaseClient,
  visibility: DashboardVisibility,
  now: DashboardPeriod,
): Promise<RevenueChartData[]> {
  if (!visibility.canViewFinancials) return [];

  const startDate = new Date(now.year, now.month - DASHBOARD_CHART_MONTHS, 1);
  const start = monthWindow(startDate.getMonth() + 1, startDate.getFullYear()).start;
  const end = monthWindow(now.month, now.year).end;

  const [paymentsResult, receiptsResult] = await Promise.all([
    supabase
      .from("payments")
      .select("payment_date, amount")
      .is("deleted_at", null)
      .gte("payment_date", start)
      .lt("payment_date", end),
    supabase
      .from("receipts")
      .select("receipt_date, receipt_amount")
      .is("deleted_at", null)
      .is("contract_id", null)
      .gte("receipt_date", start)
      .lt("receipt_date", end),
  ]);

  assertQueryOk("Lỗi tải biểu đồ doanh thu", paymentsResult.error);
  assertQueryOk("Lỗi tải biểu đồ phiếu thu", receiptsResult.error);

  const buckets = new Map<string, RevenueChartData>();
  for (let i = DASHBOARD_CHART_MONTHS - 1; i >= 0; i--) {
    const date = subMonths(new Date(now.year, now.month - 1, 1), i);
    const key = `${date.getFullYear()}-${date.getMonth() + 1}`;
    buckets.set(key, {
      month: `T${date.getMonth() + 1}`,
      revenue: 0,
    });
  }

  for (const row of paymentsResult.data || []) {
    const date = new Date(row.payment_date);
    const key = `${date.getFullYear()}-${date.getMonth() + 1}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.revenue += asNumber(row.amount);
  }

  for (const row of receiptsResult.data || []) {
    const date = new Date(row.receipt_date);
    const key = `${date.getFullYear()}-${date.getMonth() + 1}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.revenue += asNumber(row.receipt_amount);
  }

  return Array.from(buckets.values());
}

function mapDashboardRevenueChartFromAggregate(
  rows: DashboardRevenueChartRpcRow[] | null,
): RevenueChartData[] {
  return (rows || []).map((row) => ({
    month:
      asString(row.month_label, "") ||
      `T${asNumber(row.month_index) || ""}`.trim(),
    revenue: readLedgerNumber(row.revenue),
  }));
}

async function queryRevenueChart(
  supabase: SupabaseClient,
  visibility: DashboardVisibility,
  now = currentPeriod(),
): Promise<RevenueChartData[]> {
  if (!visibility.canViewFinancials) return [];

  const { data, error } = await supabase.rpc("dashboard_revenue_chart", {
    p_month: now.month,
    p_year: now.year,
    p_months: DASHBOARD_CHART_MONTHS,
  });

  if (error) {
    console.warn("[RPC Fallback] dashboard_revenue_chart error:", error);
    return queryRevenueChartFallback(supabase, visibility, now);
  }
  return mapDashboardRevenueChartFromAggregate(
    (data || []) as DashboardRevenueChartRpcRow[],
  );
}

async function queryServiceBreakdownFallback(
  supabase: SupabaseClient,
  visibility: DashboardVisibility,
  now: DashboardPeriod,
): Promise<ServiceBreakdownData[]> {
  if (!visibility.canViewContracts) return [];

  const window = monthWindow(now.month, now.year);
  const { data, error } = await supabase
    .from("contracts")
    .select("service_type, total_amount")
    .is("deleted_at", null)
    .neq("status", "da_huy")
    .gte("contract_date", window.start)
    .lt("contract_date", window.end);

  assertQueryOk("Lỗi tải phân bổ dịch vụ", error);

  const grouped = new Map<string, { count: number; revenue: number }>();
  for (const row of data || []) {
    const serviceType = asString(row.service_type, "khac") || "khac";
    const current = grouped.get(serviceType) || { count: 0, revenue: 0 };
    current.count += 1;
    current.revenue += visibility.canViewFinancials ? asNumber(row.total_amount) : 0;
    grouped.set(serviceType, current);
  }

  const total = Array.from(grouped.values()).reduce((sum, item) => sum + item.count, 0);
  if (total === 0) return [];

  const sorted = Array.from(grouped.entries()).sort(([leftType, left], [rightType, right]) =>
    right.count - left.count ||
    (visibility.canViewFinancials ? right.revenue - left.revenue : 0) ||
    serviceLabel(leftType).localeCompare(serviceLabel(rightType), "vi"),
  );

  return sorted
    .map(([serviceType, item], index) => ({
      name: serviceLabel(serviceType),
      serviceType: serviceType as ServiceTypeEnum | "khac",
      value: Math.round((item.count / total) * 1000) / 10,
      count: item.count,
      revenue: item.revenue,
      fill: SERVICE_COLORS[index % SERVICE_COLORS.length],
    }));
}

function mapDashboardServiceBreakdownFromAggregate(
  rows: DashboardServiceBreakdownRpcRow[] | null,
  visibility: DashboardVisibility,
): ServiceBreakdownData[] {
  const total = (rows || []).reduce(
    (sum, row) => sum + asNumber(row.contract_count),
    0,
  );
  if (total === 0) return [];

  const sorted = (rows || [])
    .map((row) => {
      const serviceType = asString(row.service_type, "khac") || "khac";
      const count = asNumber(row.contract_count);

      return {
        name: serviceLabel(serviceType),
        serviceType: serviceType as ServiceTypeEnum | "khac",
        value: Math.round((count / total) * 1000) / 10,
        count,
        revenue: visibility.canViewFinancials ? asNumber(row.revenue) : 0,
      };
    })
    .sort((a, b) =>
      b.count - a.count ||
      (visibility.canViewFinancials ? b.revenue - a.revenue : 0) ||
      a.name.localeCompare(b.name, "vi"),
    );

  return sorted.map((row, index) => ({
    ...row,
    fill: SERVICE_COLORS[index % SERVICE_COLORS.length],
  }));
}

async function queryServiceBreakdown(
  supabase: SupabaseClient,
  visibility: DashboardVisibility,
  now = currentPeriod(),
): Promise<ServiceBreakdownData[]> {
  if (!visibility.canViewContracts) return [];

  const { data, error } = await supabase.rpc("dashboard_service_breakdown", {
    p_month: now.month,
    p_year: now.year,
    p_can_view_financials: visibility.canViewFinancials,
  });

  if (error) {
    console.warn("[RPC Fallback] dashboard_service_breakdown error:", error);
    return queryServiceBreakdownFallback(supabase, visibility, now);
  }
  return mapDashboardServiceBreakdownFromAggregate(
    (data || []) as DashboardServiceBreakdownRpcRow[],
    visibility,
  );
}

async function queryContractEvents(
  supabase: SupabaseClient,
): Promise<UpcomingEventData[]> {
  const start = toDateOnly(new Date());
  const end = toDateOnly(addDays(new Date(), UPCOMING_DAYS));

  const { data, error } = await supabase
    .from("contract_events")
    .select(
      "id, event_date, event_type, title, start_time, end_time, location, status, contracts!inner(id, contract_code, service_type, status, deleted_at, customers(full_name))",
    )
    .is("deleted_at", null)
    .is("contracts.deleted_at", null)
    .neq("contracts.status", "da_huy")
    .not("event_date", "is", null)
    .gte("event_date", start)
    .lt("event_date", end)
    .order("event_date", { ascending: true })
    .limit(UPCOMING_SOURCE_LIMIT);

  assertQueryOk("Lỗi tải lịch hợp đồng sắp tới", error);

  return ((data || []) as QueryRow[]).map((row) => {
    const contract = relationObject(row.contracts);
    return {
      id: asString(row.id),
      contractId: asString(contract?.id, "") || null,
      contractCode: asString(contract?.contract_code, "") || null,
      customerName:
        relationText(contract?.customers, "full_name") ||
        asString(row.title, "") ||
        "Khách hàng",
      eventDate: asString(row.event_date),
      serviceType: (asString(contract?.service_type, "khac") || "khac") as
        | ServiceTypeEnum
        | "khac",
      source: "contract_events" as const,
      sourceLabel: "Mốc hợp đồng",
      title: asString(row.title).trim() || getEventTypeLabel(asString(row.event_type) as EventType),
      startTime: asString(row.start_time).slice(0, 5),
      endTime: asString(row.end_time).slice(0, 5),
      location: asString(row.location).trim(),
      status: asString(row.status),
      href: contract?.id ? `/contracts/${asString(contract.id)}` : "/calendar",
    };
  });
}

async function queryPersonalSchedules(
  supabase: SupabaseClient,
  access: DashboardAccess,
): Promise<UpcomingEventData[]> {
  const canSeeAll = access.role === "admin" || access.role === "manager";
  if (!canSeeAll && !access.employeeId) return [];

  const start = toDateOnly(new Date());
  const end = toDateOnly(addDays(new Date(), UPCOMING_DAYS));

  let query = supabase
    .from("schedules")
    .select("id, event_date, end_date, event_type, status, location, color_id, contract_id, contracts(id, contract_code, service_type, status, deleted_at, customers(full_name))")
    .gte("event_date", start)
    .lt("event_date", end)
    .order("event_date", { ascending: true })
    .limit(UPCOMING_SOURCE_LIMIT);

  if (!canSeeAll) {
    query = query.eq("employee_id", access.employeeId);
  }

  const { data, error } = await query;

  assertQueryOk("Lỗi tải lịch cá nhân", error);

  return ((data || []) as QueryRow[])
    .filter((row) => {
      if (isCancelledStatus(row.status)) return false;
      const contract = relationObject(row.contracts);
      if (!contract) return true;
      return !contract.deleted_at && !isCancelledStatus(contract.status);
    })
    .map((row) => {
      const contract = relationObject(row.contracts);
      const contractId = asString(contract?.id, "") || asString(row.contract_id, "") || null;
      const start = asString(row.event_date);
      const end = asString(row.end_date);
      const timed = !scheduleAllDay(start, end || null);

      return {
        id: asString(row.id),
        contractId,
        contractCode: asString(contract?.contract_code, "") || null,
        customerName:
          relationText(contract?.customers, "full_name") ||
          asString(row.event_type, "Lịch làm việc"),
        eventDate: asString(row.event_date),
        serviceType: (asString(contract?.service_type, "khac") || "khac") as
          | ServiceTypeEnum
          | "khac",
        source: "schedules" as const,
        sourceLabel: "Lịch làm việc",
        title: asString(row.event_type).trim(),
        startTime: timed ? start.slice(11, 16) : "",
        endTime: timed && end.slice(0, 10) === start.slice(0, 10) ? end.slice(11, 16) : "",
        location: asString(row.location).trim(),
        status: asString(row.status),
        colorId: asString(row.color_id),
        href: contractId ? `/contracts/${contractId}` : "/calendar",
      };
    });
}

async function queryWorkTasks(
  supabase: SupabaseClient,
  access: DashboardAccess,
): Promise<UpcomingEventData[]> {
  const canSeeAll = access.role === "admin" || access.role === "manager";
  if (!canSeeAll && !access.employeeId) return [];

  const start = toDateOnly(new Date());
  const end = toDateOnly(addDays(new Date(), UPCOMING_DAYS));
  let query = supabase
    .from("work_tasks")
    .select("id, deadline, start_date, start_time, end_time, work_type, status, contract_id, contracts(id, contract_code, service_type, status, deleted_at, customers(full_name))")
    .or(`and(deadline.gte.${start},deadline.lt.${end}),and(deadline.is.null,start_date.gte.${start},start_date.lt.${end})`)
    .order("deadline", { ascending: true, nullsFirst: false })
    .limit(UPCOMING_SOURCE_LIMIT);

  if (!canSeeAll) {
    query = query.eq("assigned_to", access.employeeId);
  }

  const { data, error } = await query;

  assertQueryOk("Lỗi tải nhiệm vụ sắp tới", error);

  return ((data || []) as QueryRow[])
    .filter((row) => {
      if (isCancelledStatus(row.status)) return false;
      const contract = relationObject(row.contracts);
      if (!contract) return true;
      return !contract.deleted_at && !isCancelledStatus(contract.status);
    })
    .map((row) => {
      const contract = relationObject(row.contracts);
      const contractId = asString(contract?.id, "") || asString(row.contract_id, "") || null;

      return {
        id: asString(row.id),
        contractId,
        contractCode: asString(contract?.contract_code, "") || null,
        customerName:
          relationText(contract?.customers, "full_name") ||
          serviceLabel(row.work_type) ||
          "Nhiệm vụ",
        eventDate: asString(row.deadline, "") || asString(row.start_date, ""),
        serviceType: (asString(contract?.service_type, "khac") || "khac") as
          | ServiceTypeEnum
          | "khac",
        source: "work_tasks" as const,
        sourceLabel: "Nhiệm vụ",
        title: getWorkTypeLabel(asString(row.work_type, "khac") as WorkType),
        startTime: asString(row.start_time).slice(0, 5),
        endTime: asString(row.end_time).slice(0, 5),
        status: asString(row.status),
        href: contractId ? `/contracts/${contractId}` : "/calendar",
      };
    })
    .filter((row) => !!row.eventDate);
}

async function queryUpcomingEvents(
  supabase: SupabaseClient,
  access: DashboardAccess,
): Promise<UpcomingEventData[]> {
  if (!access.visibility.canViewCalendar && !access.visibility.canViewContracts) {
    return [];
  }

  const [contractEvents, schedules, tasks] = await Promise.all([
    access.visibility.canViewContracts ? queryContractEvents(supabase) : Promise.resolve([]),
    access.visibility.canViewCalendar ? queryPersonalSchedules(supabase, access) : Promise.resolve([]),
    access.visibility.canViewCalendar ? queryWorkTasks(supabase, access) : Promise.resolve([]),
  ]);

  const deduped = new Map<string, UpcomingEventData>();
  for (const item of [...contractEvents, ...schedules, ...tasks]) {
    const key =
      item.contractId
        ? `calendar:${item.contractId}:${dateKey(item.eventDate)}`
        : `${item.source}:${item.id}`;
    if (!deduped.has(key)) deduped.set(key, item);
  }

  const grouped = new Map<string, UpcomingEventData>();
  for (const item of Array.from(deduped.values()).sort((left, right) =>
    compareDateAsc(left.eventDate, right.eventDate),
  )) {
    const groupKey = item.contractId ? `contract:${item.contractId}` : `${item.source}:${item.id}`;
    const milestone = {
      id: item.id,
      eventDate: item.eventDate,
      source: item.source,
      sourceLabel: item.sourceLabel,
    };
    const existing = grouped.get(groupKey);

    if (!existing) {
      grouped.set(groupKey, {
        ...item,
        milestones: [milestone],
        eventCount: 1,
      });
      continue;
    }

    existing.milestones = [...(existing.milestones || []), milestone];
    existing.eventCount = existing.milestones.length;
  }

  return Array.from(grouped.values())
    .sort((left, right) => compareDateAsc(left.eventDate, right.eventDate))
    .slice(0, LIST_LIMIT);
}

async function queryPaymentReminders(
  supabase: SupabaseClient,
  visibility: DashboardVisibility,
): Promise<PaymentReminderData[]> {
  if (!visibility.canViewFinancials) return [];

  // ADR-016 M4 (T-20260827-tien-vao-payment-plans): một luật với /finance — phải thu ĐẾN HẠN khi đã giao sản phẩm
  // (mốc giao_san_pham hoàn thành), chưa giao = chờ giao. Trước đây đọc payment_plans.due_date (ngày chụp) → "quá hạn"
  // cho 20 HĐ trong khi chỉ 1 HĐ đã giao. RPC finance_pending_collections đã xếp: đã giao trước (ngày giao), rồi chờ giao (ngày chụp).
  const { data, error } = await supabase.rpc("finance_pending_collections", { p_limit: LIST_LIMIT });
  assertQueryOk("Lỗi tải danh sách cần thu", error);

  return ((data || []) as QueryRow[]).map((row) => {
    const contractId = asString(row.id);
    const deliveredAt = asString(row.delivered_at, "") || null;
    const workDateRaw = asString(row.work_date, "");
    const workDate = workDateRaw ? toDateOnly(new Date(workDateRaw)) : null;
    const isOverdue = Boolean(deliveredAt);
    const milestone = {
      id: `contract:${contractId}`,
      stageName: isOverdue ? "Đã giao chưa thu" : "Chờ giao",
      amount: asNumber(row.remaining_amount),
      dueDate: deliveredAt ?? workDate,
      source: "contracts" as const,
      isOverdue,
    };

    return {
      id: milestone.id,
      contractId,
      contractCode: asString(row.contract_code),
      customerName: asString(row.customer_name, "Khách hàng"),
      stageName: milestone.stageName,
      remainingAmount: asNumber(row.remaining_amount),
      dueDate: milestone.dueDate,
      source: "contracts" as const,
      isOverdue,
      href: `/contracts/${contractId}`,
      milestones: [milestone],
      installmentCount: 1,
      overdueCount: isOverdue ? 1 : 0,
    };
  });
}

const getDashboardAccess = cache(async () =>
  profileDashboardSection("dashboard.access", requireDashboardAccess),
);

function dashboardAccessFromArgs(employeeId: string, role: Role): DashboardAccess {
  return {
    employeeId: employeeId || null,
    role,
    visibility: visibilityForRole(role),
  };
}

async function loadDashboardSection<T>(
  label: string,
  profileLabel: string,
  fallback: T,
  loader: (errors: string[]) => Promise<T>,
): Promise<DashboardSectionResult<T>> {
  const errors: string[] = [];
  const data = await safeSection(label, errors, fallback, () =>
    profileDashboardSection(profileLabel, () => loader(errors)),
  );

  return { data, errors };
}

const getCachedDashboardCritical = unstable_cache(
  async (
    userId: string,
    employeeId: string,
    role: Role,
    period: DashboardPeriod,
  ): Promise<DashboardCriticalData> => {
    // userId is part of the unstable_cache key; keep it in the signature.
    void userId;

    return profileDashboardSection("dashboard.critical", async () => {
      const supabase = await createAdminClient();
      const access = dashboardAccessFromArgs(employeeId, role);
      const { data: kpis, errors } = await loadDashboardSection<DashboardKPIs>(
        "KPI",
        "dashboard.kpis",
        { ...emptyKpis(), aggregatesUnavailable: true },
        (sectionErrors) => queryKpis(supabase, access.visibility, sectionErrors, period),
      );

      return {
        access,
        period,
        kpis,
        errors,
      };
    });
  },
  ["dashboard-critical-v2"],
  {
    revalidate: DASHBOARD_CRITICAL_CACHE_SECONDS,
    tags: [DASHBOARD_CRITICAL_CACHE_TAG],
  },
);

export const getDashboardCritical = cache(async (period = currentPeriod()): Promise<DashboardCriticalData> => {
  const access = await getDashboardAccess();
  return getCachedDashboardCritical(
    access.userId,
    access.employeeId ?? "",
    access.role,
    period,
  );
});

export async function prewarmDashboardCritical() {
  await getDashboardCritical();
}

/**
 * Granular revalidation - only invalidate affected sections
 * Call this from mutation actions for instant dashboard updates
 */
export async function revalidateDashboardAfterMutation(table: string) {
  "use server";

  const { revalidateTag } = await import("next/cache");

  // Granular tag mapping - only revalidate what's actually affected
  const tagMap: Record<string, string[]> = {
    contracts: [
      DASHBOARD_CRITICAL_CACHE_TAG,
      DASHBOARD_SERVICES_CACHE_TAG,
      DASHBOARD_EVENTS_CACHE_TAG,
    ],
    payments: [
      DASHBOARD_CRITICAL_CACHE_TAG,
      DASHBOARD_REVENUE_CACHE_TAG,
      DASHBOARD_PAYMENTS_CACHE_TAG,
    ],
    receipts: [
      DASHBOARD_CRITICAL_CACHE_TAG,
      DASHBOARD_REVENUE_CACHE_TAG,
    ],
    payment_plans: [
      DASHBOARD_CRITICAL_CACHE_TAG,
      DASHBOARD_PAYMENTS_CACHE_TAG,
    ],
    contract_events: [
      DASHBOARD_EVENTS_CACHE_TAG,
    ],
    schedules: [
      DASHBOARD_EVENTS_CACHE_TAG,
    ],
  };

  const tags = tagMap[table] || [];
  tags.forEach((tag) => revalidateTag(tag, { expire: 0 }));
}

const getCachedRevenueChart = unstable_cache(
  async (
    userId: string,
    employeeId: string,
    role: Role,
    period: DashboardPeriod,
  ): Promise<DashboardSectionResult<RevenueChartData[]>> => {
    // userId is part of the unstable_cache key; keep it in the signature.
    void userId;
    const access = dashboardAccessFromArgs(employeeId, role);
    const supabase = await createAdminClient();

    return loadDashboardSection(
      "Bieu do doanh thu",
      "dashboard.revenueChart",
      [],
      () => queryRevenueChart(supabase, access.visibility, period),
    );
  },
  ["dashboard-revenue-v1"],
  {
    revalidate: DASHBOARD_SECTION_CACHE_SECONDS,
    tags: [DASHBOARD_REVENUE_CACHE_TAG],
  },
);

export const getDashboardRevenueChartSection = cache(
  async (period = currentPeriod()): Promise<DashboardSectionResult<RevenueChartData[]>> => {
    const access = await getDashboardAccess();
    return getCachedRevenueChart(
      access.userId,
      access.employeeId ?? "",
      access.role,
      period,
    );
  },
);

const getCachedServiceBreakdown = unstable_cache(
  async (
    userId: string,
    employeeId: string,
    role: Role,
    period: DashboardPeriod,
  ): Promise<DashboardSectionResult<ServiceBreakdownData[]>> => {
    // userId is part of the unstable_cache key; keep it in the signature.
    void userId;
    const access = dashboardAccessFromArgs(employeeId, role);
    const supabase = await createAdminClient();

    return loadDashboardSection(
      "Phan bo dich vu",
      "dashboard.serviceBreakdown",
      [],
      () => queryServiceBreakdown(supabase, access.visibility, period),
    );
  },
  ["dashboard-services-v1"],
  {
    revalidate: DASHBOARD_SECTION_CACHE_SECONDS,
    tags: [DASHBOARD_SERVICES_CACHE_TAG],
  },
);

export const getDashboardServiceBreakdownSection = cache(
  async (period = currentPeriod()): Promise<DashboardSectionResult<ServiceBreakdownData[]>> => {
    const access = await getDashboardAccess();
    return getCachedServiceBreakdown(
      access.userId,
      access.employeeId ?? "",
      access.role,
      period,
    );
  },
);

const getCachedUpcomingEvents = unstable_cache(
  async (
    userId: string,
    employeeId: string,
    role: Role,
  ): Promise<DashboardSectionResult<UpcomingEventData[]>> => {
    // userId is part of the unstable_cache key; keep it in the signature.
    void userId;
    const access = dashboardAccessFromArgs(employeeId, role);
    const supabase = await createAdminClient();

    return loadDashboardSection(
      "Lich sap toi",
      "dashboard.upcomingEvents",
      [],
      () => queryUpcomingEvents(supabase, access),
    );
  },
  ["dashboard-events-v1"],
  {
    revalidate: DASHBOARD_SECTION_CACHE_SECONDS,
    tags: [DASHBOARD_EVENTS_CACHE_TAG],
  },
);

export const getDashboardUpcomingEventsSection = cache(
  async (): Promise<DashboardSectionResult<UpcomingEventData[]>> => {
    const access = await getDashboardAccess();
    return getCachedUpcomingEvents(
      access.userId,
      access.employeeId ?? "",
      access.role,
    );
  },
);

const getCachedPaymentReminders = unstable_cache(
  async (
    userId: string,
    employeeId: string,
    role: Role,
  ): Promise<DashboardSectionResult<PaymentReminderData[]>> => {
    // userId is part of the unstable_cache key; keep it in the signature.
    void userId;
    const access = dashboardAccessFromArgs(employeeId, role);
    const supabase = await createAdminClient();

    return loadDashboardSection(
      "Nhac thu tien",
      "dashboard.paymentReminders",
      [],
      () => queryPaymentReminders(supabase, access.visibility),
    );
  },
  ["dashboard-payments-v1"],
  {
    revalidate: DASHBOARD_SECTION_CACHE_SECONDS,
    tags: [DASHBOARD_PAYMENTS_CACHE_TAG],
  },
);

export const getDashboardPaymentRemindersSection = cache(
  async (): Promise<DashboardSectionResult<PaymentReminderData[]>> => {
    const access = await getDashboardAccess();
    return getCachedPaymentReminders(
      access.userId,
      access.employeeId ?? "",
      access.role,
    );
  },
);

const getCachedDashboardBootstrap = unstable_cache(
  async (
    userId: string,
    employeeId: string,
    role: Role,
  ): Promise<DashboardBootstrapData> => {
    // userId is part of the unstable_cache key; keep it in the signature.
    void userId;

    const supabase = await createAdminClient();
    const access: DashboardAccess = {
      employeeId: employeeId || null,
      role,
      visibility: visibilityForRole(role),
    };
  const period = currentPeriod();
  const errors: string[] = [];

  const [kpis, revenueChart, serviceBreakdown, upcomingEvents, paymentReminders] =
    await Promise.all([
      safeSection("KPI", errors, emptyKpis(), () =>
        queryKpis(supabase, access.visibility, errors),
      ),
      safeSection("Biểu đồ doanh thu", errors, [], () =>
        queryRevenueChart(supabase, access.visibility),
      ),
      safeSection("Phân bổ dịch vụ", errors, [], () =>
        queryServiceBreakdown(supabase, access.visibility),
      ),
      safeSection("Lịch sắp tới", errors, [], () =>
        queryUpcomingEvents(supabase, access),
      ),
      safeSection("Nhắc thu tiền", errors, [], () =>
        queryPaymentReminders(supabase, access.visibility),
      ),
    ]);

  return {
    access,
    period,
    kpis,
    revenueChart,
    serviceBreakdown,
    upcomingEvents,
    paymentReminders,
    errors,
  };
  },
  ["dashboard-bootstrap-v2"],
  {
    revalidate: DASHBOARD_CRITICAL_CACHE_SECONDS,
    tags: [DASHBOARD_CRITICAL_CACHE_TAG],
  },
);

export const getDashboardBootstrap = cache(async (): Promise<DashboardBootstrapData> => {
  const access = await requireDashboardAccess();
  return getCachedDashboardBootstrap(
    access.userId,
    access.employeeId ?? "",
    access.role,
  );
});

export async function prewarmDashboardBootstrap() {
  await getDashboardBootstrap();
}

export async function getDashboardKPIs(): Promise<DashboardKPIs> {
  return (await getDashboardCritical()).kpis;
}

export async function getRevenueChart(): Promise<RevenueChartData[]> {
  return (await getDashboardRevenueChartSection()).data;
}

export async function getServiceBreakdown(): Promise<ServiceBreakdownData[]> {
  return (await getDashboardServiceBreakdownSection()).data;
}

export async function getUpcomingEvents(): Promise<UpcomingEventData[]> {
  return (await getDashboardUpcomingEventsSection()).data;
}

export async function getPaymentReminders(): Promise<PaymentReminderData[]> {
  return (await getDashboardPaymentRemindersSection()).data;
}
