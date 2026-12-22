import { documentDate } from "./voucher-date";
import type { ReceiptListItem } from "@/types/finance-operations";

type ReceiptIdentity = Pick<ReceiptListItem, "id" | "source_id" | "receipt_date" | "contract_code" | "receipt_code">;

export function receiptReference(receipt: ReceiptIdentity) {
  return (receipt.source_id || receipt.id).replace(/^payment(:|%3a)/i, "");
}

export function buildReceiptCode(receipt: ReceiptIdentity) {
  if (receipt.receipt_code?.trim()) return receipt.receipt_code;
  if (receipt.contract_code) return `PT-${receipt.contract_code}`;
  const { month: prefix } = documentDate(receipt.receipt_date);
  return `PT-${prefix}-${receiptReference(receipt).slice(0, 6).toUpperCase()}`;
}
