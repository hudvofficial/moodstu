import { ArrowUpRight, CircleAlert, HandCoins, Hourglass, ReceiptText, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Sparkline, Thread, Trend } from "@/components/dashboard/desktop/metrics";
import { formatCurrency, formatVnd, CURRENCY_SYMBOL } from "@/lib/utils";
import { periodKey } from "@/lib/dashboard-period";
import type { DashboardPeriod } from "@/types/dashboard";
import type { RevenueByMonthItem } from "@/types/finance-dashboard";
import type { CashflowForecastResult, ExpenseBreakdownItem, FinanceIntelligenceResult } from "@/types/finance-intelligence";
import { type summarizeAging, compactAmount } from "./model";
import { Insight } from "./insight";

type MetricProps = {
  id: string; label: string; icon: LucideIcon; amount: number | null; unit?: string;
  empty?: string; caption: ReactNode; children: ReactNode;
};

function Metric({ id, label, icon: Icon, amount, unit = CURRENCY_SYMBOL, empty, caption, children }: MetricProps) {
  const value = amount === null ? null : formatCurrency(amount);
  return (
    <Insight title={label} className="da-card da-metric" metric={id} trigger={<>
      {id === "earned" && <Thread />}
      <span className="da-metric-title"><i><Icon size={17} /></i>{label}</span>
      <ArrowUpRight className="da-go" size={16} />
      {value !== null
        ? <strong className="da-value" style={{ fontSize: `min(2rem, ${Math.min(12, 149 / (value.length + 3))}cqi)` }}>
            {value} <small>{unit}</small>
          </strong>
        : <strong className="fd-unavailable">{empty ?? "—"}</strong>}
      <span className="da-detail">{caption}</span>
    </>}>
      {value !== null && <strong className="fd-total">{value} {unit}</strong>}
      {children}
    </Insight>
  );
}

interface MetricsProps {
  period: DashboardPeriod;
  current: DashboardPeriod;
  intelligence: FinanceIntelligenceResult | null;
  forecast: CashflowForecastResult | null;
  debt: ReturnType<typeof summarizeAging> | null;
  expenses: ExpenseBreakdownItem[] | null;
  revenue: RevenueByMonthItem[];
}

export function FinanceMetrics({ period, current, intelligence, forecast, debt, expenses, revenue }: MetricsProps) {
  const flow = intelligence?.cashflow;
  const cash = flow?.currentCash ?? forecast?.currentBalance ?? null;
  const validBurn = flow && flow.burnRate > 0;
  const runway = validBurn ? Math.max(0, flow.runwayMonths) : null;
  const burn = validBurn ? compactAmount(flow.burnRate) : null;
  const isCurrent = periodKey(period) === periodKey(current);
  const spent = expenses?.reduce((n, row) => n + row.total, 0) ?? null;
  const history = revenue.filter(row => row.rawMonth <= period.month).slice(-6);
  const prev = isCurrent ? intelligence?.stats.prevExpense : undefined;
  const trend = spent !== null && prev && prev > 0 ? 100 * (spent - prev) / prev : null;
  const delta = forecast?.summary.netChange ?? 0;
  const movement = delta ? compactAmount(delta) : null;
  const missing = "Chưa có dữ liệu";
  return (
    <div className="da-metrics">
      <Metric id="earned" label="Tiền mặt hiện tại" icon={Wallet} amount={cash}
        caption={movement ? `Dự kiến ${delta > 0 ? "+" : ""}${movement.value} ${movement.unit} / 30 ngày`
          : forecast?.forecast30Days.length ? "Không đổi sau 30 ngày" : cash === null ? missing : "Số dư quỹ"}>
        {forecast?.forecast30Days.length ? <>
          <p>Dự báo 30 ngày</p>
          <dl>
            <div><dt>Dự thu</dt><dd>{formatVnd(forecast.summary.projectedInflow)}</dd></div>
            <div><dt>Dự chi</dt><dd>{formatVnd(forecast.summary.projectedOutflow)}</dd></div>
            <div><dt>Số dư cuối kỳ</dt><dd>{formatVnd(forecast.forecast30Days.at(-1)?.balance)}</dd></div>
          </dl>
        </> : <p>Chưa có dự báo dòng tiền.</p>}
        <Link href="/finance/cashflow" prefetch={false}>Xem dòng tiền →</Link>
      </Metric>
      <Metric id="debt" label="Tổng phải thu" icon={HandCoins} amount={debt?.total ?? null}
        caption={!debt ? missing : debt.over30 ? <span className="fd-warning"><CircleAlert size={14} />
          {debt.over30} khoản trên 30 ngày</span> : `${debt.count} khoản · ${debt.waiting} chờ giao`}>
        {debt ? <>
          <p>{debt.count} khoản phải thu · {debt.waiting} chờ giao</p>
          <dl>{debt.rows.map(row => <div key={row.key}><dt>{row.name} ({row.count})</dt><dd>{formatVnd(row.value)}</dd></div>)}</dl>
        </> : <p>{missing}</p>}
        <Link href="/finance/debts" prefetch={false}>Xem công nợ →</Link>
      </Metric>
      <Metric id="profit" label={isCurrent ? "Chi phí tháng" : `Chi phí T${period.month}/${period.year}`} icon={ReceiptText} amount={spent}
        caption={spent === null ? missing : !spent ? "Chưa phát sinh chi phí" : <>
          {trend === null ? `${expenses?.length} hạng mục` : <Trend value={trend} month={period.month} />}
          {history.length > 1 && history.at(-1)?.cashOut === spent &&
            <Sparkline id="fd-spending" values={history.map(row => row.cashOut)} />}
        </>}>
        <p>{period.label}</p>
        {expenses?.length ? <dl>{expenses.map((row, i) =>
          <div key={i}><dt>{row.category_name} ({row.count})</dt><dd>{formatVnd(row.total)}</dd></div>
        )}</dl> : <p>{expenses ? "Chưa phát sinh chi phí" : missing}</p>}
        <Link href="/finance/expenses" prefetch={false}>Xem phiếu chi →</Link>
      </Metric>
      <Metric id="cash" label="Duy trì quỹ" icon={Hourglass} amount={runway} unit="tháng"
        empty={flow ? "Chưa đủ dữ liệu" : "—"}
        caption={!flow ? missing : burn ? <span className={flow.lowCashWarning ? "fd-warning" : undefined}>
          {flow.lowCashWarning && <CircleAlert size={14} />}Chi bình quân {burn.value} {burn.unit}/tháng</span>
          : "Chưa có chi phí bình quân"}>
        <p>{!flow ? missing : validBurn
          ? "Ước tính theo số tiền hiện có và mức chi bình quân gần nhất."
          : "Chưa có mức chi bình quân để ước tính thời gian duy trì quỹ."}</p>
        {flow && <dl>
          <div><dt>Tiền mặt hiện tại</dt><dd>{formatVnd(flow.currentCash)}</dd></div>
          <div><dt>Chi bình quân / tháng</dt><dd>{formatVnd(flow.burnRate)}</dd></div>
          {validBurn && <div><dt>Sức chịu tải dòng tiền</dt><dd>{flow.lowCashWarning ? "Cần chú ý" : "An toàn"}</dd></div>}
        </dl>}
      </Metric>
    </div>
  );
}
