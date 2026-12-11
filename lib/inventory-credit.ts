export const creditFilters = ["active", "all", "alerts", "overdue", "today", "soon", "unscheduled", "closed"] as const;
export type CreditFilter = (typeof creditFilters)[number];
export type CreditDue = "open" | "unscheduled" | "soon" | "today" | "overdue" | "closed";
export type CreditCustomer = { id: string; full_name: string; phone: string | null; customer_code: string };
export type CreditGroup = { id: string; name: string; phone: string | null; remaining: number; to_refund: number; overdue: number };
export type CreditReceipt = { id: string; date: string; amount: number; voided: boolean };
export type CreditSale = {
  id: string; code: number; item_name: string; quantity: number; price: number; sold_on: string; due_on: string | null;
  due_status: CreditDue; net_sale: number; collected: number; refunded: number; remaining: number; to_refund: number; note: string | null;
  collections: CreditReceipt[];
  adjustments: { date: string; amount: number; reason: string; returned: number; restocked: number }[];
  refunds: { id: string; date: string; amount: number; reason: string }[];
};
export type CreditView = {
  today: string; totals: { remaining: number; overdue: number; to_refund: number; alerts: number };
  groups: CreditGroup[]; sales: CreditSale[];
  period: { opening: number; sold: number; reduction: number; collected: number; refund: number; closing: number; opening_refund: number; closing_refund: number } | null;
};

export const creditFilterLabels: Record<CreditFilter, string> = {
  active: "Còn nợ / cần hoàn", all: "Tất cả", alerts: "Cần nhắc", overdue: "Quá hạn", today: "Đến hạn hôm nay",
  soon: "Sắp đến hạn", unscheduled: "Chưa hẹn", closed: "Đã tất toán / hết phải thu",
};

export function parseCreditVnd(value: string): number | undefined {
  const text = value.trim();
  if (!/^\d{1,13}$|^\d{1,3}(?:\.\d{3}){1,4}$/.test(text)) return undefined;
  const amount = Number(text.replaceAll(".", ""));
  return amount <= 1_000_000_000_000 ? amount : undefined;
}

export const creditPath = "/inventory/credit-sales";
export const creditFinancePath = "/finance/debts/credit-sales";
export const creditEnabled = process.env.NEXT_PUBLIC_INVENTORY_CREDIT === "1";
export const creditVisible = creditEnabled || process.env.NEXT_PUBLIC_INVENTORY_CREDIT_READ === "1";
