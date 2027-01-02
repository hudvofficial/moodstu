import type { ComponentProps } from "react";
import Link from "next/link";
import { ArrowRight, Bell, HandCoins, Plus, Target, TrendingDown } from "lucide-react";
import { Menu } from "@/components/dashboard/desktop/toolbar";
import { CURRENCY_SYMBOL, formatCurrency, formatVnd } from "@/lib/utils";
import type { BudgetVsActualItem, CashflowForecastResult, ReceivableAgingResult } from "@/types/finance-intelligence";
import { FinanceMetrics } from "./metrics";
import { FinanceForecast } from "./forecast";
import { ExpenseBreakdown } from "./expenses";
import { Insight } from "./insight";
import { percentage, summarizeAging, summarizeBudget } from "./model";
import { Amount } from "./amount";

type Receivables = ReturnType<typeof summarizeAging>;

interface Readings {
  aging: ReceivableAgingResult | null;
  forecast: CashflowForecastResult | null;
}

export function FinanceAlerts({ aging, forecast }: Readings) {
  const late = aging && summarizeAging(aging).over30;
  const shortage = forecast?.forecast30Days.find(day => day.balance < 0);
  return (
    <Menu label="Thông báo" trigger={<><Bell size={17} />{Boolean(late || shortage) && <i className="da-indicator" />}</>}>
      {shortage && <a href="#fd-forecast"><TrendingDown size={16} />Dự báo quỹ âm từ {shortage.date.split("-").reverse().join("/")}</a>}
      {late ? <Link href="/finance/debts" prefetch={false}><HandCoins size={16} />{late} khoản phải thu trên 30 ngày</Link> : null}
      {!shortage && !late && <p>{aging && forecast ? "Chưa có cảnh báo tài chính." : "Chưa đủ dữ liệu cảnh báo."}</p>}
    </Menu>
  );
}

function Aging({ debt }: { debt: Receivables | null }) {
  return (
    <section className="da-card fd-aging" id="fd-aging">
      <div className="da-heading">
        <h2>Tuổi nợ phải thu{debt && <span className="da-count">{debt.count}</span>}</h2>
        <Link href="/finance/debts" data-da-search="Công nợ phải thu" prefetch={false}>Công nợ<ArrowRight size={15} /></Link>
      </div>
      {!debt || !debt.rows.length
        ? <p className="da-empty">{debt ? "Không có khoản công nợ phải thu." : "Chưa tải được công nợ."}</p>
        : <>
          <div className="fd-owed">
            <Amount value={debt.total} />
            {debt.waiting > 0 && debt.waitingShare && <span>{debt.waitingShare} chờ giao</span>}
          </div>
          <div className="fd-track fd-buckets" aria-hidden>
            {debt.rows.map(row => <i key={row.key} data-bucket={row.key} style={{ flexGrow: row.value }} />)}
          </div>
          <div className="fd-ages">
            {debt.rows.map(row => (
              <Insight key={row.key} className="fd-age" title={row.name} trigger={<>
                <i className="fd-dot" data-bucket={row.key} />
                <span>{row.name} <small>({row.count})</small></span>
                <strong>{formatVnd(row.value)}</strong>
              </>}>
                <strong className="fd-total">{formatVnd(row.value)}</strong>
                <dl>
                  <div><dt>Số khoản phải thu</dt><dd>{row.count}</dd></div>
                  <div><dt>Tỷ trọng phải thu</dt><dd>{percentage(row.value, debt.total) ?? "—"}</dd></div>
                </dl>
                <Link href="/finance/debts" prefetch={false}>Xem công nợ →</Link>
              </Insight>
            ))}
          </div>
        </>}
    </section>
  );
}

function SpendingRow({ label, budget, actual }: { label: string; budget: number; actual: number }) {
  const ratio = percentage(actual, budget);
  const level = !ratio ? "none" : actual > budget ? "over" : actual >= budget * .9 ? "near" : "normal";
  return (
    <tr data-limit={level}>
      <th scope="row">{label}</th>
      <td>{formatCurrency(actual)}</td>
      <td>{budget > 0 ? formatCurrency(budget) : "—"}</td>
      <td><div>
        {ratio && <span className="fd-track"><i style={{ width: `${Math.max(0, Math.min(100, actual * 100 / budget))}%` }} /></span>}
        <span>{ratio ?? "Chưa đặt"}</span>
      </div></td>
    </tr>
  );
}

function Budget({ data }: { data: BudgetVsActualItem[] | null }) {
  const { rows, budget, actual } = summarizeBudget(data ?? []);
  return (
    <section className="da-card fd-budget" id="fd-budget">
      <div className="da-heading">
        <h2>Ngân sách &amp; thực chi <small>{CURRENCY_SYMBOL}</small></h2>
        <Link href="/finance/budget" prefetch={false} data-da-search="Ngân sách và thực chi">Chi tiết<ArrowRight size={15} /></Link>
      </div>
      {rows.length ? (
        <table aria-label="Ngân sách và thực chi theo hạng mục, đơn vị đồng">
          <thead><tr><th>Hạng mục</th><th>Thực chi</th><th>Ngân sách</th><th>Đã dùng</th></tr></thead>
          <tbody>{rows.map(row => <SpendingRow key={row.category} label={row.category} {...row} />)}</tbody>
          <tfoot><SpendingRow label="Tổng cộng" budget={budget} actual={actual} /></tfoot>
        </table>
      ) : data ? (
        <div className="da-empty fd-empty">
          <i><Target size={22} /></i><strong>Chưa thiết lập ngân sách tháng này</strong>
          <span>Đặt hạn mức để so sánh với chi phí thực tế.</span>
          <Link href="/finance/budget" prefetch={false}><Plus size={14} />Thiết lập hạn mức</Link>
        </div>
      ) : <p className="da-empty">Chưa tải được ngân sách.</p>}
    </section>
  );
}

type PanelProps = Omit<ComponentProps<typeof FinanceMetrics>, "debt"> & Pick<Readings, "aging"> & {
  budget: BudgetVsActualItem[] | null;
};

export function FinancePanels({ aging, budget, ...metrics }: PanelProps) {
  const debt = aging && summarizeAging(aging);
  return (
    <>
      <FinanceMetrics {...metrics} debt={debt} />
      <div className="da-panels fd-panels">
        <FinanceForecast days={metrics.forecast?.forecast30Days.map(({ date, balance, projectedIncome, projectedExpense }) =>
          ({ date, balance, projectedIncome, projectedExpense })) ?? []} />
        <Aging debt={debt} />
        <Budget data={budget} />
        <ExpenseBreakdown expenses={metrics.expenses} />
      </div>
    </>
  );
}
