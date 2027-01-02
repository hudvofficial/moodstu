import Link from "next/link";
import { cache, Suspense } from "react";
import { ArrowLeft, Gauge } from "lucide-react";
import { getAuthenticatedUserContext } from "@/lib/auth_utils";
import { dashboardPeriod, selectedPeriod } from "@/lib/dashboard-period";
import { canAccess } from "@/types/roles";
import type { DashboardPeriod } from "@/types/dashboard";
import { DashboardView } from "@/components/dashboard/desktop/dashboard-view";
import { Toolbar } from "@/components/dashboard/desktop/toolbar";
import { FinancePanels, FinanceAlerts } from "@/components/finance/dashboard/desktop/finance-panels";
import { FinancePanelsSkeleton } from "@/components/finance/dashboard/desktop/skeleton";
import {
  getBudgetVsActual,
  getCashflowForecast,
  getExpenseBreakdown,
  getFinanceAdvancedIntelligence,
  getFinanceIntelligence,
  getReceivableAging,
} from "@/app/actions/finance-intelligence-queries";
import {
  getRevenueByMonth,
  getServiceDistribution,
} from "@/app/actions/finance-dashboard-queries";
import { AdvancedKpiGrid } from "@/components/finance/dashboard/advanced-kpi-grid";
// #18 / C8 (10/09): BreakEvenCard + HealthScoreCard gỡ khỏi màn cho tới khi get_finance_intelligence đọc đúng sổ kỳ (#29); file giữ để mở lại.
import { BudgetVsActualList } from "@/components/finance/dashboard/budget-vs-actual-list";
import { CashflowRunwayCard } from "@/components/finance/dashboard/cashflow-runway-card";
import { CustomerMetricsCard } from "@/components/finance/dashboard/customer-metrics-card";
import { DressRoiCard } from "@/components/finance/dashboard/dress-roi-card";
import { InventoryCostsCard } from "@/components/finance/dashboard/inventory-costs-card";
import { RevenueBreakdownCard } from "@/components/finance/dashboard/revenue-breakdown-card";
import { ScenarioPlanningCard } from "@/components/finance/dashboard/scenario-planning-card";
import {
  LazyAgingBarsChart,
  LazyExpenseDonutChart,
  LazyForecastChart,
  LazyRevenueBarChart,
  LazyServiceDonutChart,
} from "@/components/finance/dashboard/lazy-charts";
import { SkeletonCard } from "@/components/ui/skeleton";
import type { ActionResult } from "@/types/action-result";

export const metadata = { title: "Dashboard tài chính" };
export const dynamic = "force-dynamic";

function unwrap<T>(result: ActionResult<T>, fallback: T): T {
  return result.success ? result.data : fallback;
}

const getCachedFinanceIntelligence = cache(getFinanceIntelligence);
const getCachedCashflowForecast = cache(getCashflowForecast);
const getCachedReceivableAging = cache(getReceivableAging);
const getCachedExpenseBreakdown = cache(getExpenseBreakdown);
const getCachedBudgetVsActual = cache(getBudgetVsActual);
const getCachedFinanceAdvancedIntelligence = cache(getFinanceAdvancedIntelligence);
const getCachedRevenueByMonth = cache(getRevenueByMonth);
const getCachedServiceDistribution = cache(getServiceDistribution);

function ZoneSkeleton({ className = "h-44" }: { className?: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <SkeletonCard className={className} />
      <SkeletonCard className={className} />
      <SkeletonCard className={className} />
    </div>
  );
}

async function CriticalIntelligenceZone() {
  const intelligence = unwrap(await getCachedFinanceIntelligence(), null);

  if (!intelligence) {
    return (
      <section className="card-base p-8 text-center">
        <h2 className="text-h3">Chưa có dữ liệu tài chính</h2>
        <p className="mx-auto mt-2 max-w-2xl text-body-sm text-text-secondary">
          Chỉ số runway sẽ xuất hiện sau khi có dữ liệu production như hợp đồng, phiếu thu, chi phí hoặc công nợ.
        </p>
      </section>
    );
  }

  // C8: chỉ còn Runway; Health-score + Hòa vốn mở lại ở #29 khi hàm đọc đúng sổ kỳ.
  // Giữ lưới 3 cột: thẻ vẫn rộng 1/3 như cũ (không kéo trải hết màn 1920) và khớp ZoneSkeleton — #29 chỉ cần thêm lại 2 thẻ.
  return (
    <section className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3">
      <CashflowRunwayCard data={intelligence} />
    </section>
  );
}

async function ForecastZone({ month, year }: DashboardPeriod) {
  const [forecastResult, expenseResult, agingResult] = await Promise.all([
    getCachedCashflowForecast(30),
    getCachedExpenseBreakdown(month, year),
    getCachedReceivableAging(),
  ]);

  const forecast = unwrap(forecastResult, null);
  const expenses = unwrap(expenseResult, null);
  const aging = unwrap(agingResult, null);

  return (
    <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-3">
      <div className="min-w-0 xl:col-span-2">
        <LazyForecastChart data={forecast} />
      </div>
      <LazyExpenseDonutChart data={expenses} />
      <div className="min-w-0 xl:col-span-3">
        <LazyAgingBarsChart data={aging} />
      </div>
    </section>
  );
}

async function DetailIntelligenceZone({ month, year }: DashboardPeriod) {
  const [budgetResult, revenueResult, servicesResult, advancedResult] = await Promise.all([
    getCachedBudgetVsActual(month, year),
    getCachedRevenueByMonth(year),
    getCachedServiceDistribution(month, year),
    getCachedFinanceAdvancedIntelligence(month, year),
  ]);

  const budget = unwrap(budgetResult, null);
  const revenue = unwrap(revenueResult, []);
  const services = unwrap(servicesResult, []);
  const advanced = unwrap(advancedResult, null);

  return (
    <section className="fd-reports grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-5">
      <DashboardView desktop={null}>
        <div className="min-w-0 xl:col-span-2">
          <BudgetVsActualList data={budget} />
        </div>
      </DashboardView>
      <div className="min-w-0 xl:col-span-3">
        <LazyRevenueBarChart data={revenue} selectedMonth={month} />
      </div>
      <div className="col-span-full min-w-0 xl:col-span-2">
        <LazyServiceDonutChart data={services} title="Doanh thu theo dịch vụ" />
      </div>
      {advanced ? (
        <>
          <div className="col-span-full min-w-0">
            <AdvancedKpiGrid data={advanced.advancedKPIs} />
          </div>
          <div className="col-span-full min-w-0">
            <ScenarioPlanningCard data={advanced.scenarios} />
          </div>
          <div className="min-w-0 xl:col-span-2">
            <CustomerMetricsCard data={advanced.customerMetrics} />
          </div>
          <div className="min-w-0 xl:col-span-3">
            <RevenueBreakdownCard data={advanced.revenueBreakdown} />
          </div>
          <div className="min-w-0 xl:col-span-2">
            <DressRoiCard data={advanced.dressROI} />
          </div>
          <div className="min-w-0 xl:col-span-3">
            <InventoryCostsCard data={advanced.inventoryCosts} />
          </div>
        </>
      ) : null}
    </section>
  );
}

// The two viewport trees share the same request-scoped reads, including the reports below.
async function DesktopZone({ period, current }: { period: DashboardPeriod; current: DashboardPeriod }) {
  const { month, year } = period;
  const [intelligence, forecast, aging, expenses, budget, revenue] = await Promise.all([
    getCachedFinanceIntelligence(), getCachedCashflowForecast(30), getCachedReceivableAging(),
    getCachedExpenseBreakdown(month, year), getCachedBudgetVsActual(month, year), getCachedRevenueByMonth(year),
  ]);
  return (
    <FinancePanels
      period={period}
      current={current}
      intelligence={unwrap(intelligence, null)}
      forecast={unwrap(forecast, null)}
      aging={unwrap(aging, null)}
      expenses={unwrap(expenses, null)}
      budget={unwrap(budget, null)}
      revenue={unwrap(revenue, [])}
    />
  );
}

async function Alerts() {
  const [aging, forecast] = await Promise.all([getCachedReceivableAging(), getCachedCashflowForecast(30)]);
  return <FinanceAlerts aging={unwrap(aging, null)} forecast={unwrap(forecast, null)} />;
}

export default async function FinanceSmartDashboardPage({ searchParams }: {
  searchParams: Promise<{ period?: string | string[] }>;
}) {
  const [context, params] = await Promise.all([getAuthenticatedUserContext(), searchParams]);
  // The finance layout owns the denial UI. Never start dashboard reads for a denied role.
  if (!context || !canAccess(context.shellRole, "finance")) return null;
  const now = new Date();
  const current = dashboardPeriod(now);
  const period = selectedPeriod(current, params.period);
  const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "full" }).format(now);

  return (
    <main className="main-container gap-4! da-board fd-page">
      <DashboardView desktop={
        <>
          <Toolbar variant="finance" role={context.shellRole} date={date} current={current} period={period}>
            <Suspense fallback={null}><Alerts /></Suspense>
          </Toolbar>
          <Suspense key={period.label} fallback={<FinancePanelsSkeleton />}>
            <DesktopZone period={period} current={current} />
          </Suspense>
        </>
      }>
        <div className="card-base p-4 entrance entrance-1">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="icon-box bg-primary/10 text-primary">
                <Gauge className="h-5 w-5" />
              </div>
              <div>
                <p className="text-overline text-text-muted">Tháng {period.month}/{period.year}</p>
                <h1 className="text-h1">Dashboard thông minh</h1>
                {/* #18 / C8: bỏ "sức khỏe tài chính, hòa vốn" — 2 thẻ đó đã gỡ, câu này là thứ duy nhất còn hứa chúng (mở lại ở #29) */}
                <p className="mt-1 max-w-2xl text-body-sm text-text-secondary">
                  Runway, dự báo dòng tiền và phân tích chi phí được tính từ dữ liệu production.
                </p>
              </div>
            </div>
            <Link href="/finance" className="btn-secondary w-fit">
              <ArrowLeft className="h-4 w-4" />
              Về tổng quan
            </Link>
          </div>
        </div>

        <div className="entrance entrance-2">
          <Suspense fallback={<ZoneSkeleton />}>
            <CriticalIntelligenceZone />
          </Suspense>
        </div>

        <div className="entrance entrance-3">
          <Suspense fallback={<ZoneSkeleton className="h-80" />}>
            <ForecastZone {...period} />
          </Suspense>
        </div>
      </DashboardView>
      <div className="entrance entrance-4 fd-analysis">
        <Suspense key={period.label} fallback={<ZoneSkeleton className="h-72" />}>
          <DetailIntelligenceZone {...period} />
        </Suspense>
      </div>
    </main>
  );
}
