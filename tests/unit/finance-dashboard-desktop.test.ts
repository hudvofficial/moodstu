import {
  compactAmount, forecastWindow, percentage, summarizeAging, summarizeBudget,
} from "@/components/finance/dashboard/desktop/model";
import { dashboardPeriod, selectedPeriod } from "@/lib/dashboard-period";
import type { BudgetVsActualItem } from "@/types/finance-intelligence";

describe("Finance dashboard desktop", () => {
  const bucket = (count: number, total: number) => ({ count, total });
  const ages = {
    "0_30": bucket(1, 100),
    "31_60": bucket(2, 150),
    "61_90": bucket(1, 50),
    "90_plus": bucket(1, 35),
  };

  it("keeps undated deliveries and card sales separate from aged debt", () => {
    const result = summarizeAging({
      ...ages,
      not_delivered: bucket(8, 600),
      delivered_no_date: bucket(2, 70),
      credit_no_due: bucket(1, 22),
      credit_not_overdue: bucket(3, 33),
    });
    expect(result).toMatchObject({ count: 19, total: 1060, over30: 4, waiting: 8, waitingShare: "56,6%" });
    expect(result.rows.map(row => row.key)).toEqual([
      "not_delivered", "delivered_no_date", "credit_no_due", "credit_not_overdue",
      "0_30", "31_60", "61_90", "90_plus",
    ]);
  });

  it("allows the older RPC shape and omits only empty buckets", () => {
    const result = summarizeAging({ ...ages, "61_90": bucket(0, 0) });
    expect(result.rows).toHaveLength(3);
    expect(result).toMatchObject({ total: 285, over30: 3, waiting: 0 });
  });

  const days = Array.from({ length: 30 }, (_, i) => ({
    date: `2027-01-${String(i + 1).padStart(2, "0")}`,
    projectedIncome: i === 3 ? 20 : 0,
    projectedExpense: i === 7 ? 40 : i === 14 ? 10 : 0,
    balance: i < 3 ? 5 : i < 7 ? 25 : i < 14 ? -15 : -25,
  }));

  it.each([
    [7, 0, 25, 5, "2027-01-01"],
    [14, 40, -15, -15, "2027-01-08"],
    [30, 50, -25, -25, "2027-01-15"],
  ] as const)("uses only the first %i days and preserves negative balances", (n, outgoing, closing, balance, date) => {
    const result = forecastWindow(days, n);
    expect(result).toMatchObject({ incoming: 20, outgoing, closing, lowest: { balance, date }, quiet: false });
    expect(result?.points).toHaveLength(n);
  });

  it("distinguishes missing, quiet and offsetting cash flows", () => {
    expect(forecastWindow([], 30)).toBeNull();
    expect(forecastWindow(days.slice(0, 2), 30)?.quiet).toBe(true);
    expect(forecastWindow([{ ...days[0], projectedIncome: 5, projectedExpense: 5 }], 7)?.quiet).toBe(false);
  });

  it("includes actual spending without a limit, without fabricating a percentage", () => {
    const row = (category: string, actual: number, budget: number): BudgetVsActualItem =>
      ({ category, budget, actual, variance: budget - actual, variance_pct: 0 });
    const data = [row("A", 100, 0), row("B", 150, 125), row("C", 0, 0), row("D", 0, 50)];
    const result = summarizeBudget(data);
    expect(result).toMatchObject({ budget: 175, actual: 250 });
    expect(result.rows.map(r => r.category)).toEqual(["B", "D", "A"]);
    expect(data[0].category).toBe("A");
    expect(percentage(100, 0)).toBeNull();
    expect(percentage(150, 125)).toBe("120%");
    expect(percentage(1, 10000)).toBe("<0,1%");
  });

  it("labels the entire amount, including the hundreds digit and negative sign", () => {
    expect(compactAmount(100_000_000)).toEqual({ value: "100", unit: "tr" });
    expect(compactAmount(-1_250_000_000)).toEqual({ value: "-1,25", unit: "tỷ" });
  });

  it("selects only the allowed months across the year boundary", () => {
    const now = dashboardPeriod(new Date(2027, 0, 2));
    expect(selectedPeriod(now, "2026-12")).toMatchObject({ month: 12, year: 2026 });
    for (const invalid of ["2026-07", "2027-13", ["2026-12", "2026-09"]]) {
      expect(selectedPeriod(now, invalid)).toEqual(now);
    }
  });
});
