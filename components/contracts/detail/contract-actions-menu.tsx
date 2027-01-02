"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Menu } from "@/components/dashboard/desktop/toolbar";
import { Ban, Trash2, AlertTriangle, Ellipsis } from "lucide-react";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cancelContract, deleteContract } from "@/app/actions/contract-lifecycle";
import {
  invalidateDressAfterWrite,
  invalidateFinanceAfterWrite,
  invalidatePrintingAfterWrite,
} from "@/lib/cache-invalidation";
import { revalidateContractCaches } from "@/lib/hooks/use-contract-queries";
import { toast } from "@/lib/toast-utils";

// ═══════════════════════════════════════════
// Contract Actions Menu — Cancel + Delete
// Phase 01A: V1 ContractCancelDeleteActions → V2
// Uses: UnifiedModal (shared), server actions, SWR invalidate
// ═══════════════════════════════════════════

interface Props {
  desktop?: boolean;
  contractId: string;
  contractCode: string;
  customerName: string;
  hasReceipts: boolean;
  isCancelled: boolean;
}

export default function ContractActionsMenu({
  desktop = false,
  contractId,
  contractCode,
  customerName,
  hasReceipts,
  isCancelled,
}: Props) {
  const router = useRouter();

  // ── Modal state ──
  const [showCancel, setShowCancel] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [confirmCode, setConfirmCode] = useState("");
  const [loading, setLoading] = useState(false);

  // ── Cancel handler ──
  const handleCancel = useCallback(async () => {
    if (!cancelReason.trim()) return;
    setLoading(true);
    try {
      const result = await cancelContract(contractId, cancelReason.trim());
      if (result.success) {
        toast("Đã hủy hợp đồng thành công", "success");
        await Promise.all([
          revalidateContractCaches(contractId),
          invalidateFinanceAfterWrite(),
          invalidateDressAfterWrite(),
          invalidatePrintingAfterWrite(),
        ]);
        setShowCancel(false);
        setCancelReason("");
      } else {
        toast(result.error || "Lỗi hủy hợp đồng", "error");
      }
    } catch {
      toast("Có lỗi xảy ra", "error");
    } finally {
      setLoading(false);
    }
  }, [contractId, cancelReason]);

  // ── Delete handler ──
  const handleDelete = useCallback(async () => {
    if (confirmCode !== contractCode) return;
    setLoading(true);
    try {
      const result = await deleteContract(contractId);
      if (result.success) {
        toast("Đã xóa hợp đồng", "success");
        await Promise.all([
          revalidateContractCaches(contractId),
          invalidateFinanceAfterWrite(),
          invalidateDressAfterWrite(),
          invalidatePrintingAfterWrite(),
        ]);
        router.push("/contracts");
      } else {
        toast(result.error || "Lỗi xóa hợp đồng", "error");
      }
    } catch {
      toast("Có lỗi xảy ra", "error");
    } finally {
      setLoading(false);
    }
  }, [contractId, contractCode, confirmCode, router]);

  if (isCancelled) return null;

  return (
    <>
      {/* ── Trigger Buttons (rendered by parent) ── */}
      {desktop ? (
        <Menu label="Thao tác khác" trigger={<Ellipsis size={19} />}>
          <Button unstyled onClick={() => setShowCancel(true)} className="ct-red"><Ban size={15} />Hủy hợp đồng</Button>
          {!hasReceipts && (
            <Button unstyled onClick={() => setShowDelete(true)} className="ct-red"><Trash2 size={15} />Xóa hợp đồng</Button>
          )}
        </Menu>
      ) : (
        <div className="flex items-center gap-1">
          {/* Cancel */}
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowCancel(true)}
            className="text-warning hover:text-warning"
          >
            <Ban size={14} />
            <span className="max-lg:hidden">Huỷ HĐ</span>
          </Button>

          {/* Delete — only if no receipts */}
          {!hasReceipts && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowDelete(true)}
              className="text-error hover:text-error"
            >
              <Trash2 size={14} />
              <span className="max-lg:hidden">Xoá</span>
            </Button>
          )}
        </div>
      )}

      {/* ══════════ CANCEL MODAL ══════════ */}
      <UnifiedModal
        isOpen={showCancel}
        onClose={() => { setShowCancel(false); setCancelReason(""); }}
        title="Huỷ hợp đồng"
        description={`${contractCode} — ${customerName}`}
      >
        {/* Warning */}
        <div className="flex items-start gap-3 p-4 rounded-md bg-warning/10 mb-4">
          <AlertTriangle size={20} className="text-warning shrink-0 mt-0.5" />
          <p className="text-body-sm text-text-secondary">
            Công việc chưa hoàn thành, đơn in, lịch thanh toán sẽ <strong>tự động hủy</strong> theo.
          </p>
        </div>

        {/* Reason */}
        <label className="label-base mb-2 block">Lý do hủy *</label>
        <Textarea
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          placeholder="VD: Khách huỷ do thay đổi kế hoạch..."
          rows={3}
          className="w-full resize-none"
          autoFocus
        />

        {/* Actions */}
        <div className="flex gap-3 mt-6">
          <Button
            type="button"
            variant="outline"
            onClick={() => { setShowCancel(false); setCancelReason(""); }}
            className="flex-1"
          >
            Đóng
          </Button>
          <Button
            type="button"
            onClick={handleCancel}
            disabled={!cancelReason.trim() || loading}
            className="flex-1 bg-warning! hover:bg-warning/90!
                       disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Đang xử lý..." : "Xác nhận huỷ"}
          </Button>
        </div>
      </UnifiedModal>

      {/* ══════════ DELETE MODAL ══════════ */}
      <UnifiedModal
        isOpen={showDelete}
        onClose={() => { setShowDelete(false); setConfirmCode(""); }}
        title="Xoá hợp đồng"
        description={`${contractCode} — ${customerName}`}
      >
        {/* Danger warning */}
        <div className="flex items-start gap-3 p-4 rounded-md bg-error/10 mb-4">
          <AlertTriangle size={20} className="text-error shrink-0 mt-0.5" />
          <div className="text-body-sm text-text-secondary">
            <strong className="text-error">Không thể hoàn tác</strong> — toàn bộ dữ liệu hợp đồng,
            sự kiện, công việc sẽ bị xoá vĩnh viễn.
          </div>
        </div>

        {/* Confirm code input */}
        <label className="label-base mb-2 block">
          Nhập mã <strong>{contractCode}</strong> để xác nhận
        </label>
        <Input
          type="text"
          value={confirmCode}
          onChange={(e) => setConfirmCode(e.target.value)}
          placeholder={contractCode}
          className="w-full"
          autoFocus
        />

        {/* Actions */}
        <div className="flex gap-3 mt-6">
          <Button
            type="button"
            variant="outline"
            onClick={() => { setShowDelete(false); setConfirmCode(""); }}
            className="flex-1"
          >
            Đóng
          </Button>
          <Button
            type="button"
            onClick={handleDelete}
            disabled={confirmCode !== contractCode || loading}
            className="flex-1 bg-error! hover:bg-error/90!
                       disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Đang xử lý..." : "Xoá vĩnh viễn"}
          </Button>
        </div>
      </UnifiedModal>
    </>
  );
}
