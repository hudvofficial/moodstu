"use client";

import { receiptDocument } from "@/components/finance/vouchers/cash-document";
import { VoucherPreview } from "@/components/finance/vouchers/voucher-preview";
import type { StudioInfo } from "@/types/settings";

export interface ReceiptPrintData {
  id: string;
  source_table?: string | null;
  source_id?: string | null;
  receipt_code?: string | null;
  receipt_date: string;
  receipt_type: string;
  payment_type: string;
  contract_code: string | null;
  customer_name: string | null;
  receipt_amount: number;
  category_name: string | null;
  status: string | null;
  notes: string | null;
  created_at: string | null;
  creator?: { full_name?: string | null } | null;
}

interface PrintReceiptClientProps {
  receipt: ReceiptPrintData;
  studioInfo: StudioInfo | null;
  detail?: boolean;
}

export function PrintReceiptClient({ receipt, studioInfo, detail }: PrintReceiptClientProps) {
  const { code, sheet } = receiptDocument(receipt, studioInfo);
  return (
    <VoucherPreview detail={detail} kind="receipts" id={receipt.id} code={code} secondCopy="Giao người nộp">
      {sheet}
    </VoucherPreview>
  );
}
