import { renderToStaticMarkup } from "react-dom/server";
import { expenseDocument, receiptDocument } from "@/components/finance/vouchers/cash-document";
import { buildReceiptCode } from "@/components/finance/vouchers/receipt-code";
import { documentDate } from "@/components/finance/vouchers/voucher-date";

jest.mock("@/components/finance/vouchers/voucher.css", () => ({}));

const receipt = {
  id: "payment%3Aabcdef99", receipt_date: "2026-12-01", contract_code: null, receipt_type: "contract_payment",
  customer_name: "An", payment_type: "cash", receipt_amount: 1200000, category_name: null,
  status: "pending", notes: "<ghi chú>", created_at: null,
};

test("QR and receipt use the same payment reference and prefer saved codes", () => {
  const { sheet, code } = receiptDocument(receipt, null);
  expect(code).toBe("PT-2612-ABCDEF");
  expect(buildReceiptCode({ ...receipt, id: "payment:abcdef99" })).toBe(code);
  expect(buildReceiptCode({ ...receipt, contract_code: "HD1", receipt_code: "PT002" })).toBe("PT002");
  const html = renderToStaticMarkup(sheet);
  for (const text of [code, "Chờ duyệt", "1.200.000", "Bằng chữ", "&lt;ghi chú&gt;", "REC-ABCDEF99"]) expect(html).toContain(text);
  expect(html).not.toContain("ĐÃ THU");
});

test("approval never means disbursement", () => {
  for (const approved_by of [null, "person"]) {
    const { sheet } = expenseDocument({ id: "eab123", amount: 0, expense_date: "2026-12-01", created_at: null,
      recipient: "Minh", category_name: null, description: "Mực in", approved_by }, { name: "Studio A" });
    const html = renderToStaticMarkup(sheet);
    expect(html).toContain(approved_by ? "Đã duyệt" : "Chờ duyệt");
    expect(html).not.toContain("ĐÃ CHI");
    expect(html).toContain("Studio A");
    expect(html.toLowerCase()).toContain("không đồng");
  }
});

test("date-only and timestamps both follow the studio day", () => {
  expect(documentDate("2026-12-01")).toEqual(documentDate("2026-11-30T18:15:00Z"));
  expect(documentDate("2026-12-01").date).toBe("Ngày 01 tháng 12 năm 2026");
});
