"use client";

import { useEffect, useState } from "react";
import { UnifiedModal } from "@/components/ui/unified-modal";
import Link from "next/link";
import { expenseDocument } from "../vouchers/cash-document";
import { Loader2, Printer } from "lucide-react";
import { getExpenseDetail } from "@/app/actions/finance-operations-queries";
import { getStudioInfo } from "@/app/actions/settings-queries";
import type { ExpensePrintData } from "@/components/finance/expenses/print-expense-client";
import type { StudioInfo } from "@/types/settings";

interface ExpenseDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  expenseId: string | null;
}

export function ExpenseDetailModal({ isOpen, onClose, expenseId }: ExpenseDetailModalProps) {
  const [data, setData] = useState<{ expense: ExpensePrintData; studio: StudioInfo | null } | null>(null);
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

    if (!expenseId) return;

    let isMounted = true;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [expenseRes, studioRes] = await Promise.all([
          getExpenseDetail(expenseId),
          getStudioInfo()
        ]);

        if (!isMounted) return;

        if (!expenseRes.success) {
          setError(typeof expenseRes.error === 'string' ? expenseRes.error : "Không tìm thấy phiếu chi hoặc phiếu chi đã bị xóa.");
          return;
        }
        if (!expenseRes.data) {
          setError("Không tìm thấy phiếu chi hoặc phiếu chi đã bị xóa.");
          return;
        }

        setData({
          expense: expenseRes.data as ExpensePrintData,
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
  }, [isOpen, expenseId]);

  const current = data?.expense.id === expenseId ? data : null;
  let content;

  if (isLoading) {
    content = (
      <div className="flex flex-col items-center justify-center py-20 w-full min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-primary mb-4" />
        <p className="text-text-secondary text-sm">Đang tải phiếu chi...</p>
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
    content = expenseDocument(current.expense, current.studio).sheet;
  }

  return (
    <UnifiedModal
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      title="Chi tiết phiếu chi"
      footer={current && !isLoading && !error ? (
        <Link
          href={`/finance/expenses/${current.expense.id}/print`}
          target="_blank"
          rel="noopener noreferrer"
          prefetch={false}
          className="btn btn-primary gap-2"
        >
          <Printer className="h-4 w-4" />
          In phiếu chi
        </Link>
      ) : null}
    >
      {content}
    </UnifiedModal>
  );
}
