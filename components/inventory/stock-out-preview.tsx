"use client";

import { VoucherPreview } from "@/components/finance/vouchers/voucher-preview";
import { VoucherField, VoucherSheet } from "@/components/finance/vouchers/voucher-sheet";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { formatVnd } from "@/components/finance/finance-format";
import { getStudioInfo } from "@/app/actions/settings-queries";
import { cacheKeys, useSWR } from "@/lib/swr";
import type { StudioInfo } from "@/types/settings";
import { documentDate, createdAt } from "@/components/finance/vouchers/voucher-date";
import { INVENTORY_SOURCE_TYPE_MAP } from "@/types/inventory-constants";
import type { InventoryTransaction } from "@/types/inventory";

export default function StockOutPreview({ txn, onClose }: { txn: InventoryTransaction; onClose: () => void }) {
  const { data: studio, isLoading } = useSWR<StudioInfo | null>(cacheKeys.settings(), async () => {
    const result = await getStudioInfo();
    return result.success ? result.data : null;
  });
  if (txn.transaction_type !== "stock_out") return null;
  const code = `PXK-${txn.id.slice(0, 8).toUpperCase()}`;
  const source = txn.source_type && INVENTORY_SOURCE_TYPE_MAP[txn.source_type]?.label;
  return (
    <UnifiedModal isOpen size="3xl" title="Phiếu xuất kho" onClose={onClose}>
      {isLoading && !studio ? <p role="status">Đang tải thông tin studio…</p> : <VoucherPreview kind="inventory" id={txn.id} code={code} secondCopy="Giao người nhận" onClose={onClose}>
        <VoucherSheet
          title="Phiếu xuất kho"
          date={documentDate(txn.created_at).date}
          createdAt={createdAt(txn.created_at)}
          code={code}
          studio={studio}
          reference={txn.id}
          amount={txn.sale_total}
          amountLabel="Thành tiền theo giá bán"
          signatures={[
            { role: "Người lập phiếu", name: txn.performer_name },
            { role: "Thủ kho" },
            { role: "Người nhận", name: txn.customer_name },
          ]}
        >
          <VoucherField label="Người nhận">{txn.customer_name || "—"}</VoucherField>
          {txn.customer_address && <VoucherField label="Địa chỉ">{txn.customer_address}</VoucherField>}
          {txn.contract_code && <VoucherField label="Hợp đồng">{txn.contract_code}</VoucherField>}
          {(source || txn.reason) && <VoucherField label="Lý do xuất">{source || txn.reason}</VoucherField>}
          <VoucherField label="Vật tư">{txn.item_name || txn.item_id}</VoucherField>
          {txn.item_code && <VoucherField label="Mã vật tư">{txn.item_code}</VoucherField>}
          <VoucherField label="Số lượng xuất">{txn.quantity}</VoucherField>
          {txn.sale_unit_price != null && <VoucherField label="Đơn giá bán">{formatVnd(txn.sale_unit_price)}</VoucherField>}
        </VoucherSheet>
      </VoucherPreview>}
    </UnifiedModal>
  );
}
