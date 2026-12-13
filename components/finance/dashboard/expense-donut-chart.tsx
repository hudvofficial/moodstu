"use client";

import Link from "next/link";
import { ChevronRight, PieChart as PieChartIcon, Receipt } from "lucide-react";
import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { SafeResponsiveContainer } from "@/components/ui/safe-responsive-container";
import { formatVnd } from "@/components/finance/finance-format";
import type { ExpenseBreakdownItem } from "@/types/finance-intelligence";

const COLORS = [
  "var(--color-primary)",
  "var(--color-interactive)",
  "var(--color-warning)",
  "var(--color-error)",
  "var(--color-info)",
  "var(--color-success)",
];

interface ExpenseDonutChartProps {
  data: ExpenseBreakdownItem[] | null;
}

function ExpenseTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: ExpenseBreakdownItem }>;
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="card-base min-w-36 p-2.5">
      <p className="text-body-sm font-semibold text-text-primary">{item.category_name}</p>
      <p className="mt-1 text-caption font-semibold tabular-nums text-text-secondary">
        {formatVnd(item.total)} ({item.percentage}%)
      </p>
    </div>
  );
}

export function ExpenseDonutChart({ data }: ExpenseDonutChartProps) {
  const hasData = Boolean(data && data.length > 0);
  const totalExpense = data?.reduce((sum, i) => sum + i.total, 0) ?? 0;

  return (
    <div className="card-base flex h-full flex-col p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="icon-box shrink-0 bg-error/10">
            <PieChartIcon className="h-4 w-4 text-error" />
          </div>
          <div className="min-w-0">
            <h3 className="text-h3 truncate">Cơ cấu chi phí</h3>
            <p className="text-caption truncate text-text-muted">
              {hasData ? `Tổng chi: ${formatVnd(totalExpense)}` : "Tỷ trọng chi theo danh mục"}
            </p>
          </div>
        </div>
        <Link
          href="/finance/expenses"
          className="inline-flex shrink-0 items-center gap-0.5 text-caption font-semibold text-primary hover:underline"
        >
          <span>Chi phí</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {!hasData || !data ? (
        <div className="flex min-h-36 flex-1 flex-col items-center justify-center rounded-xl bg-bg-hover/40 px-4 py-6 text-center sm:min-h-52">
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-bg-card text-text-muted shadow-xs">
            <Receipt className="h-4 w-4" />
          </div>
          <p className="text-body-sm font-medium text-text-primary">Chưa có chi phí tháng này</p>
          <Link
            href="/finance/expenses"
            className="mt-2 text-caption font-semibold text-primary hover:underline"
          >
            + Ghi nhận chi phí
          </Link>
        </div>
      ) : (
        <>
          <div className="chart-focus-reset relative h-48 w-full flex-1">
            <SafeResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  innerRadius={52}
                  outerRadius={72}
                  paddingAngle={4}
                  dataKey="total"
                  nameKey="category_name"
                  cx="50%"
                  cy="50%"
                >
                  {data.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<ExpenseTooltip />} />
              </PieChart>
            </SafeResponsiveContainer>
          </div>
          <div className="mt-3 space-y-1.5 border-t border-border pt-3">
            {data.slice(0, 4).map((item, index) => (
              <div key={item.category_name} className="flex items-center justify-between gap-2 text-caption">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: COLORS[index % COLORS.length] }}
                  />
                  <span className="truncate text-text-secondary">{item.category_name}</span>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-text-primary">{item.percentage}%</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
