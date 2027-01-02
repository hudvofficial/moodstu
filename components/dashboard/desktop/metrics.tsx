import { Suspense } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChartNoAxesCombined, CircleAlert, HandCoins, Minus, TrendingUp, Wallet } from "lucide-react";
import { getDashboardPaymentRemindersSection } from "@/lib/api/dashboard";
import { CURRENCY_SYMBOL, formatCurrency, formatVnd } from "@/lib/utils";
import type { DashboardCriticalData } from "@/types/dashboard";

export function Trend({ value, month }: { value: number | null; month: number }) {
  if (value === null) return null;
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  const label = value > 0 ? "Tăng" : value < 0 ? "Giảm" : "Không đổi";
  return (
    <span className="da-trend" data-direction={Math.sign(value)}>
      <strong><Icon size={14} aria-hidden /><span className="sr-only">{label} </span>
        {Math.abs(value).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
      </strong>
      <span>so với T{month === 1 ? 12 : month - 1}</span>
    </span>
  );
}

// Decorative thread on the primary card. The other cards plot real ledger values.
export function Thread() {
  return (
    <svg className="da-thread" viewBox="0 0 360 165" preserveAspectRatio="none" aria-hidden>
      {Array.from({ length: 33 }, (_, i) => (
        <path key={i} d={`M${105 + i * .8} ${155 + i * 2.1} C${238 + i * 3} ${80 + i * 3.7}, ${295 + i * .1} ${235 - i * 5.9}, ${376 + i * .7} ${10 - i * .8}`} />
      ))}
    </svg>
  );
}

export function Sparkline({ values, id }: { values: number[]; id: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const step = 96 / (values.length - 1);
  const ys = values.map(value => range ? 27 - 23 * (value - min) / range : 16);
  const line = ys.reduce((path, y, i) => {
    if (!i) return `M0 ${y}`;
    const mid = (i - 0.5) * step;
    return `${path} C${mid} ${ys[i - 1]}, ${mid} ${y}, ${step * i} ${y}`;
  }, "");
  return (
    <svg className="da-spark" viewBox="0 0 96 36" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".18" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L96 36 H0 Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

async function DebtStatus() {
  const { data } = await getDashboardPaymentRemindersSection();
  // The reminders query is capped. Only indicate whether a delivered order needs payment.
  return data.some(item => item.isOverdue)
    ? <span className="da-trend" data-direction="-1"><strong><CircleAlert size={14} />Đã giao chưa thu</strong></span>
    : "Công nợ hiện tại";
}

export async function Metrics({ critical }: { critical: Promise<DashboardCriticalData> }) {
  const { access, kpis, period, errors } = await critical;
  const { canViewFinancials } = access.visibility;
  const cards = [
    { id: "earned", label: "Doanh thu", icon: ChartNoAxesCombined, amount: kpis.totalRevenue,
      change: kpis.revenueChange, href: "/finance/dashboard" },
    { id: "cash", label: "Đã thu (két)", icon: Wallet, amount: kpis.cashIn,
      change: kpis.cashInChange, href: "/finance/receipts", series: kpis.ledger?.map(row => row.cashIn) },
    { id: "profit", label: "Lợi nhuận", icon: TrendingUp, amount: kpis.profit,
      change: kpis.profitChange, href: "/finance/dashboard", series: kpis.ledger?.map(row => row.profit) },
    { id: "debt", label: "Tổng công nợ", icon: HandCoins, amount: kpis.totalDebt,
      change: kpis.debtChange, href: "/finance" },
  ];
  return (
    <div className="da-metrics">
      {errors.length > 0 && <p role="status" className="da-notice">Một số chỉ số chưa tải được. Vui lòng thử lại sau.</p>}
      {cards.map(({ id, label, icon: Icon, amount, change, href, series }) => {
        const attrs = { className: "da-card da-metric", "data-metric": id };
        const title = <span className="da-metric-title"><i><Icon size={17} /></i>{label}</span>;
        if (!canViewFinancials) return (
          <div key={id} {...attrs}>{title}<strong className="da-value">Ẩn</strong>
            <span className="da-detail">Không có quyền xem</span></div>
        );
        const formatted = formatCurrency(amount);
        const unavailable = id === "debt" ? kpis.aggregatesUnavailable : errors.length > 0 && !kpis.ledger?.length;
        return (
          <Link key={id} {...attrs} href={href} prefetch={false} data-da-search={label}
            title={unavailable ? label : `${label} · ${formatVnd(amount)}`}>
            {id === "earned" && <Thread />}
            {title}<ArrowUpRight className="da-go" size={16} />
            <strong className="da-value" style={{ fontSize: `min(2rem, ${Math.min(12, 148 / (formatted.length + 3))}cqi)` }}>
              {unavailable ? "—" : <>{formatted} <small>{CURRENCY_SYMBOL}</small></>}
            </strong>
            <span className="da-detail">
              {unavailable ? "Chưa tải được" : change !== null ? (
                <Trend value={change} month={period.month} />
              ) : id === "debt" ? (
                <Suspense fallback="Công nợ hiện tại"><DebtStatus /></Suspense>
              ) : "Chưa có kỳ so sánh"}
              {series && <Sparkline id={`da-spark-${id}`} values={series} />}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
