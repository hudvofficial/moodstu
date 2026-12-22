"use client";

import { useEffect, useState } from "react";
import { UnifiedModal } from "@/components/ui/unified-modal";
import Link from "next/link";
import { receiptDocument } from "../vouchers/cash-document";
import { Loader2, Printer } from "lucide-react";
import { getReceiptDetail } from "@/app/actions/finance-operations-queries";
import { getStudioInfo } from "@/app/actions/settings-queries";
import type { ReceiptPrintData } from "@/components/finance/receipts/print-receipt-client";
import type { StudioInfo } from "@/types/settings";

interface ReceiptDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  receiptId: string | null;
}

export function ReceiptDetailModal({ isOpen, onClose, receiptId }: ReceiptDetailModalProps) {
  const [data, setData] = useState<{ requestedId: string; receipt: ReceiptPrintData; studio: StudioInfo | null } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Reset data if modal transitions to closed
    if (!isOpen) {
      const timer = setTimeout(() => {
        setData(null);
        setError(null);
      }, 300);
      return () => clearTimeout(timer);
    }

    if (!receiptId) return;

    let isMounted = true;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [receiptRes, studioRes] = await Promise.all([
          getReceiptDetail(receiptId),
          getStudioInfo()
        ]);

        if (!isMounted) return;

        if (!receiptRes.success) {
          setError(typeof receiptRes.error === 'string' ? receiptRes.error : "Không tìm thấy phiếu thu. Vui lòng thử lại.");
          return;
        }
        if (!receiptRes.data) {
          setError("Dữ liệu phiếu thu trống. Vui lòng thử lại.");
          return;
        }

        setData({
          requestedId: receiptId,
          receipt: receiptRes.data,
          studio: studioRes.success ? studioRes.data : null
        });
      } catch (err: unknown) {
        if (isMounted) setError("Đã xảy ra lỗi hệ thống: " + (err as Error).message);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    load();
    return () => {
      isMounted = false;
    };
  }, [isOpen, receiptId]);

  const current = data?.requestedId === receiptId ? data : null;
  let content;

  if (isLoading) {
    content = (
      <div className="flex flex-col items-center justify-center py-20 w-full min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-primary mb-4" />
        <p className="text-text-secondary text-sm">Đang tải phiếu thu...</p>
      </div>
    );
  } else if (error) {
    content = (
      <div className="flex flex-col items-center justify-center py-20 w-full min-h-[400px]">
        <div className="w-12 h-12 rounded-full bg-error/10 flex items-center justify-center mb-4">
          <span className="text-error font-bold">!</span>
        </div>
        <p className="text-error text-center font-medium px-6">{error}</p>
      </div>
    );
  } else if (current) {
    content = receiptDocument(current.receipt, current.studio).sheet;
  }

  return (
    <UnifiedModal
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      title="Chi tiết phiếu thu"
      footer={current && !isLoading && !error ? (
        <Link
          href={`/finance/receipts/${current.receipt.id}/print`}
          target="_blank"
          rel="noopener noreferrer"
          prefetch={false}
          className="btn btn-primary gap-2"
        >
          <Printer className="h-4 w-4" />
          In phiếu thu
        </Link>
      ) : null}
    >
      {content}
    </UnifiedModal>
  );
}
