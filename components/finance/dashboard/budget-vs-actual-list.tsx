import Link from "next/link";
import { ChevronRight, Target } from "lucide-react";
import { formatVnd } from "@/components/finance/finance-format";
import type { BudgetVsActualItem } from "@/types/finance-intelligence";

interface BudgetVsActualListProps {
  data: BudgetVsActualItem[] | null;
}

export function BudgetVsActualList({ data }: BudgetVsActualListProps) {
  const itemsWithBudget = (data ?? [])
    .filter((d) => d.budget > 0 || d.actual > 0)
    .sort((a, b) => b.budget - a.budget);

  return (
    <div className="card-base flex h-full flex-col p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="icon-box shrink-0 bg-success/10">
            <Target className="h-4 w-4 text-success" />
          </div>
          <div className="min-w-0">
            <h3 className="text-h3 truncate">Thực tế vs Ngân sách</h3>
            <p className="text-caption truncate text-text-muted">So sánh chi tiêu với hạn mức tháng</p>
          </div>
        </div>
        <Link
          href="/finance/budget"
          className="inline-flex shrink-0 items-center gap-0.5 text-caption font-semibold text-primary hover:underline"
        >
          <span>Ngân sách</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {itemsWithBudget.length === 0 ? (
        <div className="flex min-h-36 flex-1 flex-col items-center justify-center rounded-xl bg-bg-hover/40 px-4 py-6 text-center sm:min-h-52">
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-bg-card text-text-muted shadow-xs">
            <Target className="h-4 w-4" />
          </div>
          <p className="text-body-sm font-medium text-text-primary">Chưa thiết lập ngân sách tháng này</p>
          <Link
            href="/finance/budget"
            className="mt-2 text-caption font-semibold text-primary hover:underline"
          >
            + Thiết lập hạn mức
          </Link>
        </div>
      ) : (
        <div className="flex-1 space-y-3.5">
          {itemsWithBudget.map((item) => {
            const isOverBudget = item.budget > 0 ? item.actual > item.budget : item.actual > 0;
            const percent = item.budget > 0 ? Math.round((item.actual / item.budget) * 100) : 100;

            return (
              <div key={item.category}>
                <div className="mb-1 flex items-center justify-between gap-2 text-body-sm">
                  <span className="min-w-0 truncate font-medium text-text-primary">{item.category}</span>
                  <div className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                    <span className={isOverBudget ? "font-semibold text-error" : "font-semibold text-text-primary"}>
                      {formatVnd(item.actual)}
                    </span>
                    <span className="text-caption text-text-muted">/ {formatVnd(item.budget)}</span>
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-bg-muted">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${isOverBudget ? "bg-error" : "bg-primary"}`}
                    style={{ width: `${Math.min(percent, 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
