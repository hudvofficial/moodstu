import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight, CircleCheck } from "lucide-react";
import { getDesktopModules } from "@/lib/navigation";
import {
  getDashboardCritical,
  getDashboardRevenueChartSection,
  getDashboardServiceBreakdownSection,
} from "@/lib/api/dashboard";
import { chartSeries, periodKey } from "@/lib/dashboard-period";
import type { DashboardAccess, DashboardCriticalData, DashboardPeriod } from "@/types/dashboard";
import { Toolbar } from "./toolbar";
import { Metrics, Trend } from "./metrics";
import { CollectionIndicator, Collections, Schedule, type CreditAlerts } from "./activity";
import { Services } from "./services";
import { IncomeChart } from "./income-chart";
import { MetricsSkeleton, PanelSkeleton } from "./dashboard-skeleton";
import "./desktop.css";

type SectionProps = {
  critical: Promise<DashboardCriticalData>;
  selected?: DashboardPeriod;
};

async function Income({ critical, selected }: SectionProps) {
  const [{ kpis, access }, { data, errors }] = await Promise.all([
    critical,
    selected ? getDashboardRevenueChartSection(selected) : getDashboardRevenueChartSection(),
  ]);
  return (
    <section className="da-card da-income">
      {access.visibility.canViewFinancials ? (
        <>
          {errors.length > 0 && <p role="status" className="da-notice">Chưa tải được đầy đủ tiền thu.</p>}
          <IncomeChart data={chartSeries(data, kpis.ledger)} />
        </>
      ) : (
        <>
          <div className="da-heading"><h2>Doanh thu &amp; thực thu</h2></div>
          <p className="da-empty">Vai trò hiện tại không có quyền xem dữ liệu tài chính.</p>
        </>
      )}
    </section>
  );
}

async function Breakdown({ critical, selected }: SectionProps) {
  const [{ kpis, access, period }, { data, errors }] = await Promise.all([
    critical,
    selected ? getDashboardServiceBreakdownSection(selected) : getDashboardServiceBreakdownSection(),
  ]);
  const { canViewContracts, canViewFinancials } = access.visibility;
  return (
    <section className="da-card da-services">
      <div className="da-heading">
        <h2>Cơ cấu dịch vụ</h2>
        {canViewContracts && (
          <Link prefetch={false} className="da-completed" data-da-search="Hợp đồng hoàn thành" href="/contracts?status=hoan_thanh">
            <span><CircleCheck size={15} /> {kpis.aggregatesUnavailable ? "—" : kpis.completedContracts} hoàn thành</span>
            <Trend month={period.month} value={kpis.completedChange} />
          </Link>
        )}
      </div>
      {(errors.length > 0 || kpis.aggregatesUnavailable) && (
        <p role="status" className="da-notice">Chưa tải được đầy đủ thống kê hợp đồng.</p>
      )}
      {canViewContracts ? (
        <Services data={data} showRevenue={canViewFinancials}>
          <Link href="/contracts" prefetch={false} className="da-new" data-da-search="Hợp đồng mới">
            <strong>{kpis.aggregatesUnavailable ? "—" : kpis.newContracts}</strong>
            <span>Hợp đồng mới</span>
            <Trend month={period.month} value={kpis.contractsChange} />
          </Link>
        </Services>
      ) : <p className="da-empty">Vai trò hiện tại không có quyền xem hợp đồng.</p>}
    </section>
  );
}

type DesktopProps = Pick<DashboardAccess, "role" | "visibility"> & {
  now: Date; current: DashboardPeriod; period: DashboardPeriod; credit: CreditAlerts;
};

export function DesktopDashboard({ role, visibility, now, current, period, credit }: DesktopProps) {
  // No-argument calls also serve the classic view through the request-scoped React cache.
  const selected = periodKey(current) === periodKey(period) ? undefined : period;
  const { canViewFinancials, canViewCalendar, canViewContracts } = visibility;
  const critical = canViewContracts || canViewFinancials
    ? (selected ? getDashboardCritical(selected) : getDashboardCritical())
    : null;
  const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "full" }).format(now);
  return (
    <div className="da-board">
      <Toolbar role={role} date={date} period={period} current={current}>
        {canViewFinancials && (
          <Suspense fallback={null}><CollectionIndicator credit={credit} /></Suspense>
        )}
      </Toolbar>
      {canViewFinancials && critical ? (
        <Suspense fallback={<MetricsSkeleton />}>
          <Metrics critical={critical} />
        </Suspense>
      ) : (
        <nav className="da-shortcuts" aria-label="Truy cập nhanh">
          {getDesktopModules(role).map(({ id, href, label, description, icon: Icon }) => (
            <Link key={id} href={href} prefetch={false} className="da-card">
              <span><Icon size={20} /><ArrowUpRight size={17} /></span>
              <h2>{label}</h2>
              <small>{description}</small>
            </Link>
          ))}
        </nav>
      )}
      <div className={canViewFinancials ? "da-panels" : "da-panels da-work"}>
        {canViewFinancials && critical && (
          <>
            <Suspense fallback={<PanelSkeleton />}><Income critical={critical} selected={selected} /></Suspense>
            <Suspense fallback={<PanelSkeleton />}><Collections credit={credit} /></Suspense>
          </>
        )}
        {(canViewCalendar || canViewContracts) && (
          <Suspense fallback={<PanelSkeleton />}><Schedule now={now} /></Suspense>
        )}
        {canViewContracts && critical && (
          <Suspense fallback={<PanelSkeleton />}><Breakdown critical={critical} selected={selected} /></Suspense>
        )}
      </div>
    </div>
  );
}
