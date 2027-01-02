import { renderToStaticMarkup } from "react-dom/server";
import { isContractWorkspace } from "@/lib/app-shell-route-mode";
import { getContractWorkspaceAccess } from "@/lib/contracts/workspace-access";
import { getDiscountPercent, getPaymentSchedule, getPlanPaidAmount, getPlanState } from "@/components/contracts/detail/payment-schedule";
import { BalanceCard, PaymentSection } from "@/components/contracts/desktop/payment";
import { ContractSummary } from "@/components/contracts/desktop/summary";
import PaymentReceiptsCard from "@/components/contracts/detail/payment-receipts-card";
import type { Contract, ContractStats, Payment, PaymentPlan } from "@/types/contract";

const stats: ContractStats = {
  total: 8, active: 4, pending: 1, completed: 3,
  revenue: 42_000_000, outstanding: 16_250_000,
  growth: { total: 0, active: 0, pending: 0, completed: 0 },
};
const record = {
  id: "c", paid_amount: 1_500_000, remaining_amount: 4_500_000,
  total_amount: 6_000_000, payment_status: "da_coc",
} as Contract;
const plan = (id: string, sort_order: number, values: Partial<PaymentPlan> = {}): PaymentPlan => ({
  id, sort_order, stage_name: id, stage_key: null, amount: 2_000_000,
  due_date: null, status: "pending", created_at: null, receipt_id: null,
  contract_id: "c", ...values,
});
const plans = [
  plan("Bàn giao", 3, { amount: 0 }),
  plan("Hủy", 2, { status: "da_huy" }),
  plan("Cọc", 1, { allocations: [{ amount: 1_500_000 }] as PaymentPlan["allocations"] }),
  plan("Đã đóng", 4, { status: "closed" }),
];

describe("Contract workspace boundaries", () => {
  it("owns the desktop toolbar only on the list and individual records", () => {
    for (const path of ["/contracts", "/contracts/abc-123"]) expect(isContractWorkspace(path)).toBe(true);
    for (const path of [
      "/contracts/create", "/contracts/id/edit", "/contracts/id/print", "/contracts/id/gallery",
      "/contracts/id/gallery/a", "/finance/dashboard", "/contracts-old", "/dashboard",
    ]) expect(isContractWorkspace(path)).toBe(false);
  });

  it.each(["admin", "manager"] as const)("permits the existing finance and lifecycle controls for %s", role => {
    expect(getContractWorkspaceAccess(role)).toEqual({
      canManageLifecycle: true, canViewFinance: true, canViewCrm: true,
      canManagePrinting: true, canSellInventory: true,
    });
  });

  it.each(["sale", "media", "viewer", undefined] as const)("fails closed for %s", role => {
    expect(getContractWorkspaceAccess(role)).toEqual({
      canManageLifecycle: false, canViewFinance: false, canViewCrm: false,
      canManagePrinting: false, canSellInventory: false,
    });
  });
});

describe("Desktop contract totals", () => {
  const render = (finance: boolean, data?: ContractStats) => renderToStaticMarkup(
    <ContractSummary stats={data} canViewFinance={finance} loading={!data} onStatus={jest.fn()} />,
  );

  it("uses the full non-cancelled aggregate for receipts and completion", () => {
    const html = render(true, stats);
    expect(html).toContain("25.750.000");
    expect(html).toContain("16.250.000");
    expect(html).toContain("8 hợp đồng chưa hủy");
    expect(html).toContain("38%");
    expect(html).not.toContain("quá hạn");
  });

  it("does not claim zero receipts during loading or a percentage for an empty period", () => {
    expect(render(true)).not.toContain("0 hợp đồng");
    const empty = render(true, { ...stats, total: 0, active: 0, completed: 0, revenue: 0, outstanding: 0 });
    expect(empty).not.toMatch(/Infinity|NaN|[0-9]+%<\/strong>/);
  });

  it("keeps counts but never presents a counts-only fallback as measured money", () => {
    const html = render(true, { ...stats, countsOnly: true, revenue: 0, outstanding: 0 });
    expect(html).toContain("8 hợp đồng chưa hủy");
    expect(html).toContain("Chưa có dữ liệu thu");
    expect(html).toContain("Chưa có dữ liệu công nợ");
    expect(html).not.toContain("VND");
    expect(render(true, { ...stats, revenue: 0, outstanding: 0 })).toContain("VND");
  });

  it("keeps the previous sales metrics without finance aggregates or restricted receipt links", () => {
    const html = render(false, stats);
    expect(html).toContain("42.000.000");
    expect(html).not.toMatch(/25\.750\.000|16\.250\.000/);
    const receipts = [{ id: "r", payment_date: "2026-12-04", payment_stage: "deposit", amount: 550_000 }] as Payment[];
    const renderReceipts = (allowed: boolean) => renderToStaticMarkup(
      <PaymentReceiptsCard embedded payments={receipts} canViewFinance={allowed} />,
    );
    expect(renderReceipts(true)).toContain("/finance/receipts/payment:r");
    expect(renderReceipts(false)).not.toContain("/finance/");
    expect(renderReceipts(false)).toContain("550.000");
  });
});

describe("Desktop and mobile share the existing plan policy", () => {
  const render = (contract = record, canViewFinance = true) => renderToStaticMarkup(
    <PaymentSection contract={contract} paymentPlans={plans} onCollectPlan={jest.fn()} payments={[]}
      canViewFinance={canViewFinance} hrCost={0} printingCost={0} estimatedProfit={null} />,
  );

  it("keeps the discount percentage consistent for invoice and payment details", () => {
    expect(getDiscountPercent(125_000, 1_000_000)).toBe(13);
    expect(getDiscountPercent(0, 1_000_000)).toBe(0);
    expect(getDiscountPercent(85_000, 0)).toBe(0);
    expect(getDiscountPercent(85_000)).toBe(0);
  });

  it("preserves order and partial allocations, skips closed or cancelled plans, and keeps the original array intact", () => {
    const schedule = getPaymentSchedule(plans, record.remaining_amount);
    expect(getPlanPaidAmount(plans[2])).toBe(1_500_000);
    expect(getPlanState(plans[2])).toBe("partial");
    expect(schedule.sortedPlans.map(item => item.sort_order)).toEqual([1, 2, 3, 4]);
    expect(plans.map(item => item.sort_order)).toEqual([3, 2, 1, 4]);
    expect(schedule.activePlans).toHaveLength(3);
    expect(schedule.paidPlanCount).toBe(1);
    expect(schedule.nextPlan?.id).toBe("Bàn giao");
    const html = render();
    expect(html.match(/<button[^>]+aria-label="Thu /g)).toHaveLength(2);
    expect(html).toContain("Nhập khi thu");
    expect(html).toContain("1.500.000");
    expect(html).toContain("Chưa xác định");
    expect(html).not.toContain("100%");
  });

  it("keeps collection available to sales without displaying the profit panel", () => {
    expect(render(record, false)).toMatch(/<button[^>]+aria-label="Thu /);
    expect(render(record, false)).not.toContain("Lợi nhuận");
    expect(renderToStaticMarkup(<BalanceCard contract={record} onCollect={jest.fn()} />)).toContain("Thu tiền");
  });

  it("does not offer to collect a plan after payoff, and provides the existing supplemental receipt action", () => {
    const paid = { ...record, remaining_amount: 0, paid_amount: record.total_amount };
    expect(getPaymentSchedule(plans, 0).nextPlan).toBeNull();
    expect(render(paid)).not.toMatch(/<button[^>]+aria-label="Thu /);
    const html = renderToStaticMarkup(<BalanceCard contract={paid} onCollect={jest.fn()} />);
    expect(html).toContain("Đã thu đủ");
    expect(html).toContain("Thu phát sinh");
  });
});
