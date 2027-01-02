import type { PaymentPlan } from "@/types/contract";
import { getPaymentStageLabel } from "@/types/contract-constants";
import { hasCollectableBalance } from "@/lib/contracts/payment-plans";
import { CURRENCY_SYMBOL, formatCurrency } from "@/lib/utils";

type PlanState = "paid" | "partial" | "pending" | "cancelled";

export function getDiscountPercent(discount: number, subtotal?: number) {
  return discount > 0 && subtotal && subtotal > 0 ? Math.round((discount / subtotal) * 100) : 0;
}

function normalizeStatus(status: string | null | undefined): string {
  return String(status || "pending").trim().toLowerCase();
}

export function getPlanPaidAmount(plan: PaymentPlan) {
  if (typeof plan.paid_amount === "number") return Math.max(0, plan.paid_amount);
  return (plan.allocations || []).reduce((sum, allocation) => sum + Number(allocation.amount || 0), 0);
}

export function getPlanState(plan: PaymentPlan): PlanState {
  const status = normalizeStatus(plan.status);
  const planned = Number(plan.amount || 0);
  const paid = getPlanPaidAmount(plan);

  if (status === "cancelled" || status === "da_huy" || status === "huy") return "cancelled";
  if (status === "paid" || status === "closed" || status === "da_thanh_toan") return "paid";
  if (planned > 0 && paid + 0.01 >= planned) return "paid";
  if (paid > 0) return "partial";
  return "pending";
}

export function getPlanLabel(plan: PaymentPlan) {
  return getPaymentStageLabel(plan.stage_key || plan.stage_name, plan.stage_name || "Đợt thanh toán");
}

export function getPlanAmountLabel(plan: PaymentPlan, state: PlanState) {
  const planned = Number(plan.amount || 0);
  const paid = getPlanPaidAmount(plan);
  if (state === "paid" && paid > 0) return `${formatCurrency(paid)} ${CURRENCY_SYMBOL}`;
  if (planned > 0) return `${formatCurrency(planned)} ${CURRENCY_SYMBOL}`;
  return "Nhập khi thu";
}

export function getPaymentSchedule(paymentPlans: PaymentPlan[], remainingAmount: number) {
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

  return { sortedPlans, activePlans, paidPlanCount, canCollect, nextPlan };
}
