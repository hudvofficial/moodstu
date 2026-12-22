import Link from "next/link";
import { creditPath, creditVisible } from "@/lib/inventory-credit";
import { notFound } from "next/navigation";
import { getReceiptDetail } from "@/app/actions/finance-operations-queries";
import { getStudioInfo } from "@/app/actions/settings-queries";
import { PrintReceiptClient } from "@/components/finance/receipts/print-receipt-client";
import type { ReceiptPrintData } from "@/components/finance/receipts/print-receipt-client";

export async function ReceiptVoucherPage(props: {
  detail?: boolean;
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;
  const [receiptResult, studioResult] = await Promise.all([
    getReceiptDetail(params.id),
    getStudioInfo(),
  ]);

  if (!receiptResult.success || !receiptResult.data) notFound();

  return (
    <>
      {props.detail && creditVisible && receiptResult.data.receipt_type === "inventory_credit_collection" && (
        <Link className="inline-block min-h-11 py-2 underline" href={`${creditPath}?receipt=${receiptResult.data.id}`}>Xem các đơn đã cấn</Link>
      )}
      <PrintReceiptClient
        detail={props.detail}
        receipt={receiptResult.data as ReceiptPrintData}
        studioInfo={studioResult.success ? studioResult.data : null}
      />
    </>
  );
}
