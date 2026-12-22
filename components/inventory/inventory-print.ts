import type { InventoryTransaction } from "@/types/inventory";

type PrintSource = Pick<InventoryTransaction, "id" | "source_type" | "source_id" | "receipt_id" | "parent_transaction_id" | "contract_id">;

export function inventoryReceiptHref(txn: PrintSource) {
  const receipt = txn.receipt_id?.trim();
  if (receipt) return `/finance/receipts/${encodeURIComponent(receipt)}/print`;

  // Only contract add-ons store a payment ID here. Other sources can point to the parent or a credit sale.
  const payment = txn.source_id?.trim();
  if (txn.source_type !== "contract_addon_sale" || !payment || payment === txn.id ||
      payment === txn.parent_transaction_id || payment === txn.contract_id) return null;
  return `/finance/receipts/payment:${encodeURIComponent(payment)}/print`;
}
