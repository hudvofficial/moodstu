import type { BudgetVsActualItem, CashflowForecastDay, ReceivableAgingResult } from "@/types/finance-intelligence";
import { agingRows } from "../aging-rows";

export type ForecastDay = Omit<CashflowForecastDay, "events">;

const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

export function compactAmount(amount: number) {
  const size = Math.abs(amount);
  const [factor, unit] = size >= 1e9 ? [1e9, "tỷ"] : size >= 1e6 ? [1e6, "tr"] : size >= 1e3 ? [1e3, "ng"] : [1, "đ"];
  return { value: decimal.format(amount / factor), unit };
}

export function percentage(amount: number, total: number) {
  if (total <= 0) return null;
  const percent = amount * 100 / total;
  return percent > 0 && percent < 0.1 ? "<0,1%" : percent.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%";
}

export function summarizeAging(data: ReceivableAgingResult) {
  const rows = agingRows(data).filter(row => row.count || row.value);
  const total = rows.reduce((n, row) => n + row.value, 0);
  return {
    rows,
    total,
    count: rows.reduce((n, row) => n + row.count, 0),
    over30: data["31_60"].count + data["61_90"].count + data["90_plus"].count,
    waiting: data.not_delivered?.count ?? 0,
    waitingShare: percentage(data.not_delivered?.total ?? 0, total),
  };
}

export function summarizeBudget(data: BudgetVsActualItem[]) {
  const rows = data.filter(row => row.budget > 0 || row.actual !== 0)
    .sort((a, b) => b.budget - a.budget || b.actual - a.actual);
  return {
    rows,
    actual: rows.reduce((n, row) => n + row.actual, 0),
    budget: rows.reduce((n, row) => n + row.budget, 0),
  };
}

// Only the selected horizon counts. A zero net change can still include payments.
export function forecastWindow(forecast: ForecastDay[], days: number) {
  const points = forecast.slice(0, days);
  if (!points.length) return null;
  const incoming = points.reduce((n, day) => n + day.projectedIncome, 0);
  const outgoing = points.reduce((n, day) => n + day.projectedExpense, 0);
  return {
    points, incoming, outgoing,
    closing: points[points.length - 1].balance,
    lowest: points.reduce((min, day) => day.balance < min.balance ? day : min),
    quiet: points.every(day => day.projectedIncome === 0 && day.projectedExpense === 0),
  };
}
