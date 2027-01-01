"use client";

import { Banknote, CheckCircle2, Circle, Clock, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency, formatDate, CURRENCY_SYMBOL } from "@/lib/utils";
import type { PaymentPlan } from "@/types/contract";
import { getPaymentStageLabel } from "@/types/contract-constants";
import { hasCollectableBalance } from "@/lib/contracts/payment-plans";

interface Props {
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  onPaymentClick?: () => void;
  paymentPlans?: PaymentPlan[];
  onCollectPlan?: (planId: string) => void;
  subtotal?: number;
  discountAmount?: number;
  estimatedProfit?: number | null;
  hrCost?: number;
  printingCost?: number;
}

type PlanState = "paid" | "partial" | "pending" | "cancelled";

function normalizeStatus(status: string | null | undefined): string {
  return String(status || "pending").trim().toLowerCase();
}

function getPlanPaidAmount(plan: PaymentPlan) {
  if (typeof plan.paid_amount === "number") return Math.max(0, plan.paid_amount);
  return (plan.allocations || []).reduce((sum, allocation) => sum + Number(allocation.amount || 0), 0);
}

function getPlanState(plan: PaymentPlan): PlanState {
  const status = normalizeStatus(plan.status);
  const planned = Number(plan.amount || 0);
  const paid = getPlanPaidAmount(plan);

  if (status === "cancelled" || status === "da_huy" || status === "huy") return "cancelled";
  if (status === "paid" || status === "closed" || status === "da_thanh_toan") return "paid";
  if (planned > 0 && paid + 0.01 >= planned) return "paid";
  if (paid > 0) return "partial";
  return "pending";
}

function getPlanLabel(plan: PaymentPlan) {
  return getPaymentStageLabel(plan.stage_key || plan.stage_name, plan.stage_name || "Đợt thanh toán");
}

function getPlanAmountLabel(plan: PaymentPlan, state: PlanState) {
  const planned = Number(plan.amount || 0);
  const paid = getPlanPaidAmount(plan);
  if (state === "paid" && paid > 0) return `${formatCurrency(paid)} ${CURRENCY_SYMBOL}`;
  if (planned > 0) return `${formatCurrency(planned)} ${CURRENCY_SYMBOL}`;
  return "Nhập khi thu";
}

export default function FinancialDashboard({
  totalAmount,
  paidAmount,
  remainingAmount,
  onPaymentClick,
  paymentPlans = [],
  onCollectPlan,
  subtotal,
  discountAmount = 0,
  estimatedProfit = null,
  hrCost,
  printingCost,
}: Props) {
  const progress =
    totalAmount > 0
      ? Math.min(100, Math.round((paidAmount / totalAmount) * 100))
      : remainingAmount <= 0
        ? 100
        : 0;

  const isFullyPaid = remainingAmount <= 0;
  const isUnpaid = !isFullyPaid && progress === 0;
  const discountPct =
    discountAmount > 0 && subtotal && subtotal > 0 ? Math.round((discountAmount / subtotal) * 100) : 0;

  const sortedPlans = [...paymentPlans].sort((a, b) => {
    if ((a.sort_order || 0) !== (b.sort_order || 0)) return (a.sort_order || 0) - (b.sort_order || 0);
    return String(a.created_at || "").localeCompare(String(b.created_at || ""));
  });

  const activePlans = sortedPlans.filter((plan) => getPlanState(plan) !== "cancelled");
  const paidPlanCount = activePlans.filter((plan) => getPlanState(plan) === "paid").length;
  const canCollect = hasCollectableBalance(remainingAmount);
  const nextPlan = canCollect
    ? (() => {
        const open = activePlans.filter((plan) => getPlanState(plan) !== "paid");
        return open.find((plan) => getPlanPaidAmount(plan) <= 0) || open[0] || null;
      })()
    : null;

  return (
    <section className="card-base p-4 sm:p-5">
      {/* ── Unified Header (matching DriveGalleryBlock & PaymentReceiptsCard) ── */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Wallet className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="section-heading truncate text-text-primary">Tài chính</h3>
            <p className="truncate text-caption text-text-secondary">
              {discountAmount > 0 && subtotal != null
                ? `Tạm tính ${formatCurrency(subtotal)} · Giảm −${formatCurrency(discountAmount)}${discountPct >= 1 ? ` (${discountPct}%)` : ""}`
                : "Tổng giá trị hợp đồng"}
            </p>
          </div>
        </div>

        {isFullyPaid ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-success/10 px-2.5 py-1 text-caption font-semibold text-success">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Đã thanh toán đầy đủ</span>
          </span>
        ) : isUnpaid ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-error/10 px-2.5 py-1 text-caption font-semibold text-error">
            <Clock className="h-3.5 w-3.5" />
            <span>Chưa thanh toán</span>
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-interactive/10 px-2.5 py-1 text-caption font-semibold tabular-nums text-interactive">
            Đang thu · {progress}%
          </span>
        )}
      </div>

      {/* ── Total Amount + Single Progress Bar ── */}
      <div className="mt-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-amount font-bold tracking-tight tabular-nums text-text-primary">
            {formatCurrency(totalAmount)} {CURRENCY_SYMBOL}
          </p>
          <span className="shrink-0 text-caption font-bold tabular-nums text-text-secondary">
            {progress}%
          </span>
        </div>
        <div className="progress-track mt-2 h-1.5">
          <div
            className={isFullyPaid ? "progress-fill-interactive bg-success" : "progress-fill-interactive"}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* ── Paid / Remaining Compact Pair ── */}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <div className="inset-success rounded-xl bg-bg-hover/70 px-3 py-2.5">
          <p className="text-tiny font-semibold uppercase tracking-wider text-text-muted">Đã thu</p>
          <p className="mt-0.5 truncate text-body font-bold tabular-nums text-success">
            {formatCurrency(paidAmount)} {CURRENCY_SYMBOL}
          </p>
        </div>
        <div className={cn("rounded-xl bg-bg-hover/70 px-3 py-2.5", !isFullyPaid && "inset-warning")}>
          <p className="text-tiny font-semibold uppercase tracking-wider text-text-muted">Còn nợ</p>
          <p
            className={cn(
              "mt-0.5 truncate text-body font-bold tabular-nums",
              isFullyPaid ? "text-text-muted" : "text-interactive",
            )}
          >
            {formatCurrency(remainingAmount)} {CURRENCY_SYMBOL}
          </p>
        </div>
      </div>

      {/* ── Estimated Profit Breakdown (when costs exist) ── */}
      {estimatedProfit != null && (
        <div className="mt-3.5 space-y-1.5 rounded-xl bg-bg-hover/50 p-3">
          {hrCost && (
            <div className="flex items-center justify-between gap-3 text-body-sm">
              <span className="text-text-secondary">Chi phí nhân sự</span>
              <span className="font-medium tabular-nums text-text-primary">
                −{formatCurrency(hrCost)} {CURRENCY_SYMBOL}
              </span>
            </div>
          )}
          {printingCost && (
            <div className="flex items-center justify-between gap-3 text-body-sm">
              <span className="text-text-secondary">Chi phí in ấn</span>
              <span className="font-medium tabular-nums text-text-primary">
                −{formatCurrency(printingCost)} {CURRENCY_SYMBOL}
              </span>
            </div>
          )}
          {(hrCost || printingCost) && <div className="border-t border-dashed border-border" />}
          <div className="flex items-center justify-between gap-3">
            <span className="text-body-sm font-semibold text-text-secondary">Lợi nhuận ròng</span>
            <span className="text-body font-bold tabular-nums text-success">
              {formatCurrency(estimatedProfit)} {CURRENCY_SYMBOL}
            </span>
          </div>
        </div>
      )}

      {/* ── Integrated Payment Schedule (zero duplicate progress bar) ── */}
      {sortedPlans.length > 0 && (
        <div className="mt-4 border-t border-border/70 pt-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-caption font-semibold uppercase tracking-wider text-text-muted">
              Kế hoạch thanh toán
            </span>
            <span className="text-caption font-medium tabular-nums text-text-secondary">
              {paidPlanCount}/{activePlans.length} đợt
            </span>
          </div>

          <div className="space-y-1.5">
            {sortedPlans.map((plan) => {
              const state = getPlanState(plan);
              const isNext = nextPlan?.id === plan.id;
              const isCollectableRow = Boolean(
                onCollectPlan && canCollect && state !== "paid" && state !== "cancelled",
              );
              const paid = getPlanPaidAmount(plan);
              const planned = Number(plan.amount || 0);

              if (isNext) {
                return (
                  <div
                    key={plan.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-interactive/5 px-3.25 py-2.75 shadow-xs"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-interactive" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-body-sm font-semibold text-text-primary">
                            {getPlanLabel(plan)}
                          </span>
                          <span className="shrink-0 rounded bg-interactive/15 px-1.5 py-0.5 text-tiny font-semibold text-interactive">
                            Tiếp theo
                          </span>
                        </div>
                        <p className="truncate text-caption text-text-secondary">
                          {plan.due_date ? `Hạn ${formatDate(plan.due_date)}` : "Chưa có hạn thu"}
                          {state === "partial" && paid > 0 ? ` · Đã thu ${formatCurrency(paid)}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-body-sm font-semibold tabular-nums text-text-primary">
                        {getPlanAmountLabel(plan, state)}
                      </span>
                      {isCollectableRow && (
                        <Button
                          unstyled
                          type="button"
                          onClick={() => onCollectPlan?.(plan.id)}
                          className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg bg-bg-card px-2.75 shadow-sm text-caption font-semibold text-interactive-hover hover:bg-interactive-hover hover:text-white active:bg-interactive-hover active:text-white"
                        >
                          Thu
                        </Button>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={plan.id}
                  onClick={isCollectableRow ? () => onCollectPlan?.(plan.id) : undefined}
                  role={isCollectableRow ? "button" : undefined}
                  tabIndex={isCollectableRow ? 0 : undefined}
                  onKeyDown={
                    isCollectableRow
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onCollectPlan?.(plan.id);
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 transition-colors",
                    isCollectableRow && "cursor-pointer hover:bg-bg-hover/70",
                    state === "cancelled" && "opacity-50",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {state === "paid" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    ) : (
                      <Circle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                    )}
                    <div className="min-w-0">
                      <span
                        className={cn(
                          "block truncate text-body-sm",
                          state === "paid"
                            ? "font-medium text-text-secondary"
                            : state === "cancelled"
                              ? "line-through text-text-muted"
                              : "font-medium text-text-primary",
                        )}
                      >
                        {getPlanLabel(plan)}
                      </span>
                      {plan.due_date && state !== "paid" && state !== "cancelled" && (
                        <span className="block text-caption text-text-muted">Hạn {formatDate(plan.due_date)}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 text-right">
                    <span
                      className={cn(
                        "text-body-sm tabular-nums",
                        state === "paid" ? "font-medium text-success" : "font-medium text-text-secondary",
                      )}
                    >
                      {planned > 0 || paid > 0 ? getPlanAmountLabel(plan, state) : "Nhập khi thu"}
                    </span>
                    {state === "paid" && (
                      <span className="text-caption font-medium text-success">Đã thu</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Single Primary Collect CTA ── */}
      {remainingAmount > 0 && onPaymentClick && (
        <Button
          unstyled
          type="button"
          onClick={onPaymentClick}
          className="btn btn-primary mt-4 h-11 w-full justify-center gap-2 text-sm font-semibold"
        >
          <Banknote className="h-4 w-4 shrink-0" />
          <span>Thu tiền</span>
        </Button>
      )}
    </section>
  );
}
