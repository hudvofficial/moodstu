"use client";

import { expenseDocument } from "@/components/finance/vouchers/cash-document";
import { VoucherPreview } from "@/components/finance/vouchers/voucher-preview";

export interface ExpensePrintData {
  id: string;
  payment_method?: string | null;
  expense_date: string;
  contract_code?: string | null;
  amount: number;
  recipient: string | null;
  category_name: string | null;
  description: string | null;
  approved_by: string | null;
  created_at: string | null;
}

interface PrintExpenseClientProps {
  expense: ExpensePrintData;
  studioInfo: {
    name: string;
    logo_url: string | null;
    address: string | null;
    hotline: string | null;
  } | null;
  detail?: boolean;
}

export function PrintExpenseClient({ expense, studioInfo, detail }: PrintExpenseClientProps) {
  const { code, sheet } = expenseDocument(expense, studioInfo);
  return (
    <VoucherPreview detail={detail} kind="expenses" id={expense.id} code={code} secondCopy="Giao người nhận">
      {sheet}
    </VoucherPreview>
  );
}
