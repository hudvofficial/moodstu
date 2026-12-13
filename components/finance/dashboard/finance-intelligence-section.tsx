"use client";

import { useSWR, cacheKeys } from "@/lib/swr";
import {
  getFinanceIntelligence,
  getCashflowForecast,
  getExpenseBreakdown,
  getReceivableAging,
  getBudgetVsActual,
} from "@/app/actions/finance-intelligence-queries";
// #18 / C8 (10/09): HealthScoreCard + BreakEvenCard gỡ khỏi màn cho tới khi get_finance_intelligence đọc đúng sổ kỳ (#29).
// File component vẫn giữ (./health-score-card, ./break-even-card) để mở lại.
import { CashflowRunwayCard } from "./cashflow-runway-card";
import { ForecastChart } from "./forecast-chart";
import { ExpenseDonutChart } from "./expense-donut-chart";
import { AgingBarsChart } from "./aging-bars-chart";
import { BudgetVsActualList } from "./budget-vs-actual-list";
import { SkeletonCard } from "@/components/ui/skeleton";

import type { ActionResult } from "@/types/action-result";

async function requireData<T>(promise: Promise<ActionResult<T>>): Promise<T> {
  const result = await promise;
  if (!result.success) throw new Error(result.error);
  return result.data;
}

interface FinanceIntelligenceSectionProps {
  month: number;
  year: number;
}

export function FinanceIntelligenceSection({ month, year }: FinanceIntelligenceSectionProps) {
  // Global / Current Date dependent metrics (no month/year dependency)
  const { data: healthData, isLoading: isLoadingHealth } = useSWR(
    cacheKeys.financeIntelligence(),
    () => requireData(getFinanceIntelligence()),
  );

  const { data: forecastData, isLoading: isLoadingForecast } = useSWR(
    cacheKeys.financeCashflowForecast(30),
    () => requireData(getCashflowForecast(30)),
  );

  const { data: agingData, isLoading: isLoadingAging } = useSWR(
    cacheKeys.financeReceivableAging(),
    () => requireData(getReceivableAging()),
  );

  // Time-specific metrics (depend on month/year)
  const { data: expenseData, isLoading: isLoadingExpense } = useSWR(
    cacheKeys.financeExpenseBreakdown(month, year),
    () => requireData(getExpenseBreakdown(month, year)),
  );

  const { data: budgetData, isLoading: isLoadingBudget } = useSWR(
    cacheKeys.financeBudgetVsActual(month, year),
    () => requireData(getBudgetVsActual(month, year)),
  );

  return (
    <div className="space-y-4">
      {/* Row 1: Cashflow Runway (4) + 30-Day Cash Forecast (8) — 1 col on mobile/tablet, 12-col split on lg+ */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4">
          {isLoadingHealth ? (
            <SkeletonCard className="h-64 lg:h-80" />
          ) : healthData ? (
            <CashflowRunwayCard data={healthData} />
          ) : (
            <div className="card-base flex h-full min-h-40 flex-col items-center justify-center p-6 text-center">
              <h3 className="text-h3">Chưa có dữ liệu dòng tiền</h3>
              <p className="mt-1.5 max-w-xs text-body-sm text-text-secondary">
                Sức chịu tải dòng tiền sẽ xuất hiện sau khi có giao dịch thực tế.
              </p>
            </div>
          )}
        </div>
        <div className="lg:col-span-8">
          {isLoadingForecast ? (
            <SkeletonCard className="h-72 lg:h-80" />
          ) : (
            <ForecastChart data={forecastData || null} />
          )}
        </div>
      </section>

      {/* Row 2: Receivable Aging + Expense Breakdown + Budget vs Actual
          - Mobile (<md): 1 col stacked
          - Tablet / Laptop (md..lg): Aging full-width (2 cols), Expense + Budget 2 equal cols below
          - Desktop wide (xl+): 5 + 3 + 4 single balanced row */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        <div className="md:col-span-2 xl:col-span-5">
          {isLoadingAging ? <SkeletonCard className="h-72" /> : <AgingBarsChart data={agingData || null} />}
        </div>
        <div className="xl:col-span-3">
          {isLoadingExpense ? <SkeletonCard className="h-64 md:h-72" /> : <ExpenseDonutChart data={expenseData || null} />}
        </div>
        <div className="xl:col-span-4">
          {isLoadingBudget ? <SkeletonCard className="h-64 md:h-72" /> : <BudgetVsActualList data={budgetData || null} />}
        </div>
      </section>
    </div>
  );
}
