import { buildReceiptCode, receiptReference } from "./receipt-code";
import type { ComponentProps } from "react";
import { documentDate, createdAt } from "./voucher-date";
import { financeMethodLabel, financeReceiptTypeLabel, financeStatusLabel } from "../finance-format";
import type { ReceiptPrintData } from "../receipts/print-receipt-client";
import type { ExpensePrintData } from "../expenses/print-expense-client";
import { VoucherField, VoucherSheet } from "./voucher-sheet";

type Studio = ComponentProps<typeof VoucherSheet>["studio"];

export function receiptDocument(receipt: ReceiptPrintData, studio: Studio) {
  const { date } = documentDate(receipt.receipt_date);
  const rawId = receiptReference(receipt);
  const code = buildReceiptCode(receipt);
  const sheet = (
    <VoucherSheet
      title="Phiếu thu"
      formNumber="01-TT"
      code={code}
      date={date}
      studio={studio}
      status={receipt.status ? financeStatusLabel(receipt.status) : undefined}
      reference={`REC-${rawId.slice(0, 8).toUpperCase()}`}
      createdAt={createdAt(receipt.created_at)}
      amount={receipt.receipt_amount}
      signatures={[
        { role: "Người nộp", name: receipt.customer_name },
        { role: "Người lập", name: receipt.creator?.full_name },
        { role: "Kế toán" },
        { role: "Thủ quỹ" },
      ]}
      afterAmount={receipt.notes ? <VoucherField label="Ghi chú">{receipt.notes}</VoucherField> : null}
    >
      <VoucherField label="Người nộp tiền">{receipt.customer_name || "Khách vãng lai"}</VoucherField>
      <VoucherField label="Nội dung thu">
        {receipt.category_name || financeReceiptTypeLabel(receipt.receipt_type)}
      </VoucherField>
      {receipt.contract_code && <VoucherField label="Hợp đồng">{receipt.contract_code}</VoucherField>}
      <VoucherField label="Phương thức">{financeMethodLabel(receipt.payment_type)}</VoucherField>
    </VoucherSheet>
  );
  return { code, sheet };
}

export function expenseDocument(expense: ExpensePrintData, studio: Studio) {
  const { date, month } = documentDate(expense.expense_date);
  const code = expense.contract_code
    ? `PC-${expense.contract_code}`
    : `PC-${month}-${expense.id.slice(0, 3).toUpperCase()}`;
  const sheet = (
    <VoucherSheet
      title="Phiếu chi"
      formNumber="02-TT"
      code={code}
      date={date}
      studio={studio}
      status={financeStatusLabel(expense.approved_by ? "approved" : "pending")}
      reference={`EXP-${expense.id.slice(0, 8).toUpperCase()}`}
      createdAt={createdAt(expense.created_at)}
      amount={expense.amount}
      signatures={[
        { role: "Ban giám đốc" },
        { role: "Kế toán" },
        { role: "Thủ quỹ" },
        { role: "Người nhận", name: expense.recipient },
      ]}
    >
      <VoucherField label="Người nhận tiền">{expense.recipient || "Không xác định"}</VoucherField>
      <VoucherField label="Nội dung chi">
        {expense.category_name || "Chi khác"}
        {expense.description && <span className="block">{expense.description}</span>}
      </VoucherField>
      {expense.contract_code && <VoucherField label="Hợp đồng">{expense.contract_code}</VoucherField>}
      {expense.payment_method && (
        <VoucherField label="Phương thức">{financeMethodLabel(expense.payment_method)}</VoucherField>
      )}
    </VoucherSheet>
  );
  return { code, sheet };
}
