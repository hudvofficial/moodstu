"use client";

import { useState } from "react";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reason: string, checked?: boolean) => void;
  checkboxLabel?: string;
  checkboxHint?: string;
}

export function StatusReasonModal({
  isOpen,
  onClose,
  onConfirm,
  checkboxLabel,
  checkboxHint,
}: Props) {
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);

  const handleConfirm = () => {
    const trimmed = reason.trim();
    if (!trimmed) return;
    onConfirm(trimmed, checkboxLabel ? checked : undefined);
    setReason("");
    setChecked(false);
  };

  const handleClose = () => {
    setReason("");
    setChecked(false);
    onClose();
  };

  return (
    <UnifiedModal
      isOpen={isOpen}
      onClose={handleClose}
      title="Nhập lý do thay đổi trạng thái"
      description="Bắt buộc khi báo sự cố, hủy đơn, hoặc chuyển lùi quy trình."
      size="md"
      footer={(
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={handleClose}>Hủy</Button>
          <Button type="button" onClick={handleConfirm} disabled={!reason.trim()}>Xác nhận</Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <Textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="VD: In sai màu, khách đổi yêu cầu, thao tác nhầm cần quay lại..."
          rows={4}
          autoFocus
        />

        {checkboxLabel && (
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-3">
            <label className="flex cursor-pointer items-start gap-2.5">
              <Checkbox
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="min-w-0 flex-1 text-body-sm">
                <span className="block font-semibold text-text-primary">{checkboxLabel}</span>
                {checkboxHint && (
                  <span className="mt-0.5 block text-caption text-text-secondary">{checkboxHint}</span>
                )}
              </span>
            </label>
          </div>
        )}
      </div>
    </UnifiedModal>
  );
}
