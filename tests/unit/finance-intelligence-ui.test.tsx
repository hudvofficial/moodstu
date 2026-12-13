import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CashflowRunwayCard } from "@/components/finance/dashboard/cashflow-runway-card";
import { AgingBarsChart } from "@/components/finance/dashboard/aging-bars-chart";
import { ExpenseDonutChart } from "@/components/finance/dashboard/expense-donut-chart";
import { BudgetVsActualList } from "@/components/finance/dashboard/budget-vs-actual-list";

jest.mock("next/link", () => {
  return function MockLink({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
    return <a href={href} {...props}>{children}</a>;
  };
});

describe("Finance Intelligence Dashboard UI polish", () => {
  it("shows infinity symbol & neutral burn-rate color when burnRate is 0", () => {
    const html = renderToStaticMarkup(
      <CashflowRunwayCard
        data={{
          healthScore: 100,
          profitability: { revenue: 0, expense: 0, profit: 0, margin: 0 },
          cashflow: { currentCash: 263348600, burnRate: 0, runwayMonths: 99, lowCashWarning: false },
          breakEven: { fixedCosts: 0, avgContractValue: 0, contractsNeeded: 0, currentContracts: 0, progress: 0 },
        }}
      />,
    );
    expect(html).toContain("Sức chịu tải dòng tiền");
    expect(html).toContain("∞");
    expect(html).not.toContain("text-error");
    expect(html).not.toContain("Burn Rate");
  });

  it("renders BudgetVsActualList & ExpenseDonutChart with full card headers when empty", () => {
    const budgetHtml = renderToStaticMarkup(<BudgetVsActualList data={[]} />);
    expect(budgetHtml).toContain("Thực tế vs Ngân sách");
    expect(budgetHtml).toContain("Thiết lập hạn mức");

    const expenseHtml = renderToStaticMarkup(<ExpenseDonutChart data={[]} />);
    expect(expenseHtml).toContain("Cơ cấu chi phí");
    expect(expenseHtml).toContain("Ghi nhận chi phí");
  });

  it("renders AgingBarsChart with risk colors and missing-delivery-date bucket", () => {
    const html = renderToStaticMarkup(
      <AgingBarsChart
        data={{
          not_delivered: { total: 30000000, count: 5 },
          delivered_no_date: { total: 2000000, count: 1 },
          "0_30": { total: 0, count: 0 },
          "31_60": { total: 0, count: 0 },
          "61_90": { total: 0, count: 0 },
          "90_plus": { total: 3500000, count: 2 },
        }}
      />,
    );
    expect(html).toContain("Tuổi nợ phải thu");
    expect(html).toContain("Chờ giao");
    expect(html).toContain("Giao thiếu ngày");
    expect(html).toContain("&gt;90 ngày");
    expect(html).toContain("bg-error");
  });
});
