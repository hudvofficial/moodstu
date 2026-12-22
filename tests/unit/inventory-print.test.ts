import { inventoryReceiptHref } from "@/components/inventory/inventory-print";

const addon = {
  id: "txn", contract_id: "contract", parent_transaction_id: "parent",
  source_type: "contract_addon_sale", source_id: "payment-id",
};

describe("inventory receipt links", () => {
  it("prefers a direct receipt", () => {
    expect(inventoryReceiptHref({ ...addon, receipt_id: "receipt" })).toBe("/finance/receipts/receipt/print");
  });
  it("uses the payment of a contract add-on", () => {
    expect(inventoryReceiptHref(addon)).toBe("/finance/receipts/payment:payment-id/print");
  });
  it.each(["contract_fulfillment", "inventory_credit_sale", "retail_sale", "internal_use", null])(
    "does not treat the source of %s as payment", source_type => {
      expect(inventoryReceiptHref({ ...addon, source_type })).toBeNull();
    });
  it.each([null, "  ", "parent", "txn", "contract"])("rejects unrelated ID %s", source_id => {
    expect(inventoryReceiptHref({ ...addon, source_id })).toBeNull();
  });
});
