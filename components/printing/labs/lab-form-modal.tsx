"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { SelectForm } from "@/components/ui/select/SelectForm";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { createLab, deleteLab, updateLab } from "@/app/actions/lab-mutations";
import { toast } from "@/lib/toast-utils";
import type { Lab } from "@/types/printing";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  lab: Lab | null;
  onSaved: () => Promise<void> | void;
}

interface LabFormState {
  lab_name: string;
  contact_person: string;
  phone: string;
  address: string;
  status: "active" | "inactive";
}

const STATUS_OPTIONS = [
  { value: "active", label: "Đang hoạt động" },
  { value: "inactive", label: "Tạm dừng" },
];



function getInitialForm(lab: Lab | null): LabFormState {
  return {
    lab_name: lab?.lab_name || "",
    contact_person: lab?.contact_person || "",
    phone: lab?.phone || "",
    address: lab?.address || "",
    status: lab?.status || "active",
  };
}



export default function LabFormModal({
  isOpen,
  onClose,
  lab,
  onSaved,
}: Props) {
  const [form, setForm] = useState<LabFormState>(() => getInitialForm(lab));
  const [loading, setLoading] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(getInitialForm(lab));
    setConfirmDeleteOpen(false);
  }, [isOpen, lab]);

  const handleSubmit = async () => {
    if (!form.lab_name.trim()) {
      toast("Tên lab là bắt buộc", "warning");
      return;
    }

    const labPayload = {
      ...form,
      lab_name: form.lab_name.trim(),
      contact_person: form.contact_person.trim() || null,
      phone: form.phone.trim() || null,
      address: form.address.trim() || null,
    };
    setLoading(true);
    try {
      const result = lab ? await updateLab(lab.id, labPayload) : await createLab(labPayload);
      if (!result.success) throw new Error(result.error);
      toast(lab ? "Đã cập nhật Lab" : "Đã tạo Lab. Mở Bảng giá dịch vụ để thêm giá Lab thu.", "success");
      onClose();
      void Promise.resolve(onSaved()).catch(() => {});
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Không thể lưu lab",
        "error",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!lab) return;

    setLoading(true);
    try {
      const result = await deleteLab(lab.id);
      if (!result.success) {
        throw new Error(result.error);
      }

      toast("Đã xóa lab", "success");
      await Promise.resolve(onSaved());
      onClose();
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Không thể xóa lab",
        "error",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <UnifiedModal
        isOpen={isOpen}
        onClose={() => { if (!loading) onClose(); }}
        title={lab ? `Sửa lab: ${lab.lab_name}` : "Tạo lab mới"}
        size="2xl"
        footer={
          <div className="form-actions">
            {lab ? (
              <Button
                onClick={() => setConfirmDeleteOpen(true)}
                variant="danger"
                disabled={loading}
              >
                Xóa
              </Button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-2">
              <Button onClick={onClose} variant="ghost" disabled={loading}>
                Đóng
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={loading}
              >
                {loading ? "Đang xử lý..." : lab ? "Cập nhật" : "Tạo lab"}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="form-grid-2col">
            <div>
              <label className="label-base">Tên lab</label>
              <Input
                value={form.lab_name}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, lab_name: event.target.value }))
                }
                placeholder="Ví dụ: Lab Album Cao Cấp"
                className="w-full"
              />
            </div>

            <SelectForm
              label="Trạng thái"
              value={form.status}
              onChange={(value) =>
                setForm((prev) => ({
                  ...prev,
                  status: value as "active" | "inactive",
                }))
              }
              options={STATUS_OPTIONS}
            />
          </div>

          <div className="form-grid-2col">
            <div>
              <label className="label-base">Người liên hệ</label>
              <Input
                value={form.contact_person}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    contact_person: event.target.value,
                  }))
                }
                placeholder="Tên người liên hệ"
                className="w-full"
              />
            </div>

            <div>
              <label className="label-base">Số điện thoại</label>
              <Input
                value={form.phone}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, phone: event.target.value }))
                }
                placeholder="090..."
                className="w-full"
              />
            </div>
          </div>

          <div>
            <label className="label-base">Địa chỉ</label>
            <Textarea
              value={form.address}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, address: event.target.value }))
              }
              rows={2}
              placeholder="Địa chỉ xưởng"
              className="w-full resize-none"
            />
          </div>

          <p className="text-body-sm text-text-secondary">Thêm hoặc sửa Giá Lab thu tại Bảng giá dịch vụ.</p>
        </div>
      </UnifiedModal>

      <ConfirmDialog
        isOpen={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Xóa lab"
        message={`Bạn chắc chắn muốn xóa "${lab?.lab_name}"?`}
        confirmLabel="Xóa"
      />
    </>
  );
}
