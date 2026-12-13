import { Hourglass } from "lucide-react";
import { formatVnd } from "@/components/finance/finance-format";
import type { FinanceIntelligenceResult } from "@/types/finance-intelligence";

interface CashflowRunwayCardProps {
  data: FinanceIntelligenceResult | null;
}

export function CashflowRunwayCard({ data }: CashflowRunwayCardProps) {
  if (!data) return null;
  const { runwayMonths, currentCash, burnRate, lowCashWarning } = data.cashflow;
  const hasBurnRate = burnRate > 0;
  const displayRunway = !hasBurnRate
    ? "∞"
    : runwayMonths < 0
      ? "0"
      : runwayMonths > 99
        ? "∞"
        : String(runwayMonths);

  return (
    <div className="card-base flex h-full flex-col justify-between p-4 sm:p-5">
      <div>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="icon-box shrink-0 bg-info/10">
              <Hourglass className="h-4 w-4 text-info" />
            </div>
            <div className="min-w-0">
              <h3 className="text-h3 truncate">Sức chịu tải dòng tiền</h3>
              <p className="text-caption truncate text-text-muted">Thời gian duy trì quỹ tiền mặt</p>
            </div>
          </div>
          {lowCashWarning ? (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-error/10 px-2.5 py-0.5 text-caption font-semibold text-error">
              Cần chú ý
            </span>
          ) : (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-success/10 px-2.5 py-0.5 text-caption font-semibold text-success">
              An toàn
            </span>
          )}
        </div>

        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-h1 font-bold tabular-nums text-text-primary">{displayRunway}</span>
          <span className="text-body-sm font-medium text-text-secondary">tháng</span>
        </div>
        <p className="mt-1 text-caption text-text-muted">
          {hasBurnRate
            ? "Ước tính theo tốc độ chi bình quân gần nhất"
            : "Chưa phát sinh chi phí cố định bình quân"}
        </p>
      </div>

      <div className="mt-5 space-y-2.5 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-3 text-body-sm">
          <span className="text-text-secondary">Tiền mặt hiện tại</span>
          <span className="font-semibold tabular-nums text-text-primary">{formatVnd(currentCash)}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-body-sm">
          <span className="text-text-secondary">Chi bình quân / tháng</span>
          <span className={`font-semibold tabular-nums ${hasBurnRate ? "text-error" : "text-text-muted"}`}>
            {formatVnd(burnRate)}
          </span>
        </div>
      </div>
    </div>
  );
}
