import type { DashboardLedgerMonth, DashboardPeriod, RevenueChartData } from "@/types/dashboard";

export const DASHBOARD_MONTHS = 6;

export function dashboardPeriod(date = new Date()): DashboardPeriod {
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  return { month, year, label: `Tháng ${month}/${year}` };
}

export function recentPeriods(period: DashboardPeriod) {
  return Array.from({ length: DASHBOARD_MONTHS }, (_, offset) =>
    dashboardPeriod(new Date(period.year, period.month - 1 - offset, 1)),
  );
}

export function periodKey({ year, month }: Pick<DashboardPeriod, "year" | "month">) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

// Only allow a bounded set of server periods to enter the cache.
export function selectedPeriod(current: DashboardPeriod, value?: string | string[]) {
  return recentPeriods(current).find((period) => periodKey(period) === value) ?? current;
}

export function recentLedger(rows: DashboardLedgerMonth[], period: DashboardPeriod) {
  const keys = recentPeriods(period).map(periodKey);
  return rows.filter((row) => keys.includes(periodKey(row)))
    .sort((a, b) => a.year - b.year || a.month - b.month);
}

// The historical RPC field named "revenue" represents actual receipts, not earned revenue.
export function chartSeries(cash: RevenueChartData[], ledger: DashboardLedgerMonth[] = []) {
  return cash.map(({ month, revenue }) => ({
    month,
    cashIn: revenue,
    earned: ledger.find((row) => `T${row.month}` === month)?.revenue ?? null,
  }));
}
