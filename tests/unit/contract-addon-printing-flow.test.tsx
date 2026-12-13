import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { addContractAddonsSchema } from "@/lib/validations/contract.schema";
import { createPrintingOrderWithAddonSchema } from "@/lib/validations/printing.schema";
import ServiceDetailsBlock from "@/components/contracts/detail/service-details-block";
import PrintOrdersBlock from "@/components/contracts/detail/print-orders-block";
import type { ContractItem, PrintingOrder } from "@/types/contract";

jest.mock("@/app/actions/contract-addon-actions", () => ({
  deleteContractAddonItem: jest.fn(),
}));
jest.mock("@/app/actions/printing-actions", () => ({
  updatePrintOrderStatus: jest.fn(),
  updatePrintOrderFileUrl: jest.fn(),
  removePrintingOrderAddons: jest.fn(),
}));

const CONTRACT_ID = "11111111-1111-4111-8111-111111111111";
const LAB_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";

describe("Contract addon & printing extra-order flow (T-20261213)", () => {
  it("validates addContractAddonsSchema for credit and pay-now modes", () => {
    const creditOk = addContractAddonsSchema.safeParse({
      contractId: CONTRACT_ID,
      items: [
        { item_name: "15x21 Mika", addon_category: "in_an", quantity: 5, unit_price: 100000, discount_amount: 0 },
      ],
      paidNow: 0,
    });
    expect(creditOk.success).toBe(true);

    const payNowOk = addContractAddonsSchema.safeParse({
      contractId: CONTRACT_ID,
      items: [
        { item_name: "Chụp thêm 1 máy", addon_category: "khac", quantity: 1, unit_price: 700000, discount_amount: 0 },
      ],
      paidNow: 500000,
      paymentMethod: "chuyen_khoan",
      paymentDate: "2026-12-13",
    });
    expect(payNowOk.success).toBe(true);

    const overPay = addContractAddonsSchema.safeParse({
      contractId: CONTRACT_ID,
      items: [
        { item_name: "15x21 Mika", addon_category: "in_an", quantity: 2, unit_price: 100000, discount_amount: 0 },
      ],
      paidNow: 250000,
      paymentMethod: "tien_mat",
      paymentDate: "2026-12-13",
    });
    expect(overPay.success).toBe(false);

    const missingMethod = addContractAddonsSchema.safeParse({
      contractId: CONTRACT_ID,
      items: [
        { item_name: "15x21 Mika", addon_category: "in_an", quantity: 2, unit_price: 100000, discount_amount: 0 },
      ],
      paidNow: 100000,
      paymentDate: "2026-12-13",
    });
    expect(missingMethod.success).toBe(false);
  });

  it("validates createPrintingOrderWithAddonSchema selling price and paidNow bounds", () => {
    const ok = createPrintingOrderWithAddonSchema.safeParse({
      contractId: CONTRACT_ID,
      labId: LAB_ID,
      items: [
        { name: "15x21 Mika", quantity: 5, unitPrice: 20000, sellingPrice: 100000, discountAmount: 0 },
        { name: "50x75 Mika", quantity: 1, unitPrice: 155000, sellingPrice: 350000, discountAmount: 0 },
      ],
      paidNow: 400000,
      paymentMethod: "chuyen_khoan",
      paymentDate: "2026-12-13",
    });
    expect(ok.success).toBe(true);

    const zeroSell = createPrintingOrderWithAddonSchema.safeParse({
      contractId: CONTRACT_ID,
      labId: LAB_ID,
      items: [
        { name: "15x21 Mika", quantity: 5, unitPrice: 20000, sellingPrice: 0, discountAmount: 0 },
      ],
      paidNow: 0,
    });
    expect(zeroSell.success).toBe(false);
  });

  it("renders addon badges, linked print order code, and add/delete controls on ServiceDetailsBlock", () => {
    const items: ContractItem[] = [
      {
        id: "item-pkg",
        contract_id: CONTRACT_ID,
        type: "dich_vu",
        is_addon: false,
        addon_category: null,
        service_id: null,
        item_name: "GÓI BABY 03",
        export_type: null,
        quantity: 1,
        unit_price: 1200000,
        original_price: 1200000,
        discount_amount: 0,
        total_amount: 1200000,
        dress_id: null,
        printing_order_id: null,
        notes: null,
        added_by: null,
        created_at: "2026-12-13T00:00:00Z",
        updated_at: "2026-12-13T00:00:00Z",
      },
      {
        id: "item-addon",
        contract_id: CONTRACT_ID,
        type: "phat_sinh",
        is_addon: true,
        addon_category: "in_an",
        service_id: null,
        item_name: "15x21 Mika",
        export_type: null,
        quantity: 5,
        unit_price: 100000,
        original_price: 100000,
        discount_amount: 0,
        total_amount: 500000,
        dress_id: null,
        printing_order_id: ORDER_ID,
        notes: "Đơn in thêm IN-261213-00465",
        added_by: null,
        created_at: "2026-12-13T00:00:00Z",
        updated_at: "2026-12-13T00:00:00Z",
      },
    ];

    const html = renderToStaticMarkup(
      <ServiceDetailsBlock
        items={items}
        totalAmount={1700000}
        discountAmount={0}
        contractId={CONTRACT_ID}
        printOrderCodeById={{ [ORDER_ID]: "IN-261213-00465" }}
        onAddAddon={() => {}}
      />,
    );

    expect(html).toContain("Phát sinh");
    expect(html).toContain("PS · In ảnh");
    expect(html).toContain("IN-261213-00465");
    expect(html).toContain("Trong đó phát sinh");
    expect(html).toContain("Xóa phát sinh 15x21 Mika");
    expect(html).not.toContain("Xóa phát sinh GÓI BABY 03");

    const cancelledHtml = renderToStaticMarkup(
      <ServiceDetailsBlock
        items={items}
        totalAmount={1700000}
        discountAmount={0}
        contractId={CONTRACT_ID}
        isCancelled
        onAddAddon={() => {}}
      />,
    );
    expect(cancelledHtml).not.toContain("Xóa phát sinh 15x21 Mika");
  });

  it("renders addon badge on PrintOrdersBlock only for linked extra print orders", () => {
    const orders: PrintingOrder[] = [
      {
        id: ORDER_ID,
        order_code: "IN-261213-00999",
        status: "cho_xu_ly",
        payment_status: "chua_thanh_toan",
        total_amount: 100000,
        items: [{ name: "15x21 Mika", quantity: 5, unitPrice: 20000 }],
      },
      {
        id: "44444444-4444-4444-8444-444444444444",
        order_code: "IN-261213-00465",
        status: "hoan_thanh",
        payment_status: "chua_thanh_toan",
        total_amount: 315000,
        items: [{ name: "50x75 Mika", quantity: 1, unitPrice: 155000 }],
      },
    ];

    const html = renderToStaticMarkup(
      <PrintOrdersBlock
        orders={orders}
        contractId={CONTRACT_ID}
        addonSummaryByOrderId={{ [ORDER_ID]: { count: 1, total: 500000 } }}
      />,
    );

    expect(html).toContain("In thêm (+500.000đ)");
    expect(html).toContain("IN-261213-00465");
  });
});
