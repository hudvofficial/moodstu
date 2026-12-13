"use client";

import { useCallback, useEffect, useState } from "react";
import { PlusCircle, X } from "lucide-react";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyInput } from "@/components/ui/currency-input";
import { SimpleSelect } from "@/components/ui/simple-select";
import DatePicker from "@/components/ui/date-picker";
import { ADDON_CATEGORY_OPTIONS, type AddonCategory } from "@/types/addon-history";
import type { PrintProduct } from "@/types/printing";
import { getPrintProducts } from "@/app/actions/lab-queries";
import { searchAddonHistory, type AddonHistoryItem } from "@/app/actions/addon-actions";
import { addContractAddons } from "@/app/actions/contract-addon-actions";
import {
  invalidateContractAfterWrite,
  invalidateFinanceAfterWrite,
} from "@/lib/cache-invalidation";
import { getTodayInTimeZone } from "@/lib/studio-date";
import { formatCurrency } from "@/lib/utils";
import { toastManager as toast } from "@/lib/toast-utils";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  contractId: string;
  contractCode: string;
  onSuccess?: () => void;
}

interface AddonRow {
  category: AddonCategory;
  name: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  notes: string;
}

const PAYMENT_METHOD_OPTIONS = [
  { value: "chuyen_khoan", label: "Chuyển khoản" },
  { value: "tien_mat", label: "Tiền mặt" },
];

const emptyRow = (): AddonRow => ({
  category: "in_an",
  name: "",
  quantity: 1,
  unitPrice: 0,
  discount: 0,
  notes: "",
});

export default function ContractAddonModal({
  isOpen,
  onClose,
  contractId,
  contractCode,
  onSuccess,
}: Props) {
  const [rows, setRows] = useState<AddonRow[]>([emptyRow()]);
  const [printProducts, setPrintProducts] = useState<PrintProduct[]>([]);
  const [historySuggestions, setHistorySuggestions] = useState<AddonHistoryItem[]>([]);
  const [paymentMode, setPaymentMode] = useState<"credit" | "pay_now">("credit");
  const [paidNow, setPaidNow] = useState(0);
  const [paidNowTouched, setPaidNowTouched] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"tien_mat" | "chuyen_khoan">("chuyen_khoan");
  const [paymentDate, setPaymentDate] = useState(() => getTodayInTimeZone());
  const [paymentNotes, setPaymentNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    getPrintProducts({ pageSize: 100 }).then((res) => {
      if (res.success && res.data?.items) {
        setPrintProducts(res.data.items);
      }
    });
    searchAddonHistory("")
      .then((list) => setHistorySuggestions(list || []))
      .catch(() => {});
  }, [isOpen]);

  const totalAddon = rows.reduce(
    (sum, r) => sum + Math.max(0, r.quantity * r.unitPrice - r.discount),
    0,
  );

  const effectivePaidNow =
    paymentMode === "pay_now" ? (paidNowTouched ? paidNow : totalAddon) : 0;

  const updateRow = useCallback(
    (index: number, patch: Partial<AddonRow>) => {
      setRows((prev) => {
        const next = [...prev];
        const updated = { ...next[index], ...patch };

        if (patch.name !== undefined) {
          if (updated.category === "in_an") {
            const matchedSku = printProducts.find(
              (p) => p.name === patch.name || p.sku === patch.name,
            );
            if (matchedSku) {
              updated.name = matchedSku.name;
              updated.unitPrice = matchedSku.default_selling_price;
            }
          } else {
            const matchedHist = historySuggestions.find((h) => h.addon_name === patch.name);
            if (matchedHist && matchedHist.last_price) {
              updated.unitPrice = matchedHist.last_price;
            }
          }
        }

        next[index] = updated;
        return next;
      });
    },
    [printProducts, historySuggestions],
  );

  const resetForm = useCallback(() => {
    setRows([emptyRow()]);
    setPaymentMode("credit");
    setPaidNow(0);
    setPaidNowTouched(false);
    setPaymentMethod("chuyen_khoan");
    setPaymentDate(getTodayInTimeZone());
    setPaymentNotes("");
  }, []);

  const handleSubmit = useCallback(async () => {
    const validRows = rows
      .filter((r) => r.name.trim())
      .map((r) => ({
        item_name: r.name.trim(),
        addon_category: r.category,
        quantity: Math.max(1, r.quantity),
        unit_price: r.unitPrice,
        discount_amount: r.discount,
        notes: r.notes.trim() || null,
      }));

    if (validRows.length === 0) {
      toast.warning("Vui lòng nhập ít nhất 1 mục phát sinh");
      return;
    }

    const total = validRows.reduce(
      (sum, r) => sum + Math.max(0, r.quantity * r.unit_price - r.discount_amount),
      0,
    );
    if (total <= 0) {
      toast.warning("Tổng tiền phát sinh phải lớn hơn 0");
      return;
    }

    if (paymentMode === "pay_now") {
      if (effectivePaidNow <= 0) {
        toast.warning("Số tiền thu ngay phải lớn hơn 0");
        return;
      }
      if (effectivePaidNow > total) {
        toast.warning("Số tiền thu ngay không được vượt tổng phát sinh");
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = await addContractAddons({
        contractId,
        items: validRows,
        paidNow: paymentMode === "pay_now" ? effectivePaidNow : 0,
        paymentMethod: paymentMode === "pay_now" ? paymentMethod : null,
        paymentDate: paymentMode === "pay_now" ? paymentDate : null,
        paymentNotes: paymentMode === "pay_now" ? paymentNotes.trim() || null : null,
      });

      if (result.success) {
        toast.success(
          paymentMode === "pay_now"
            ? "Đã thêm phát sinh & tạo phiếu thu"
            : "Đã thêm phát sinh vào công nợ hợp đồng",
        );
        await Promise.all([
          invalidateContractAfterWrite(contractId),
          invalidateFinanceAfterWrite(),
        ]);
        onSuccess?.();
        resetForm();
        onClose();
      } else {
        toast.error(result.error || "Không thể thêm phát sinh");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Có lỗi xảy ra");
    } finally {
      setSubmitting(false);
    }
  }, [
    contractId,
    effectivePaidNow,
    onClose,
    onSuccess,
    paymentDate,
    paymentMethod,
    paymentMode,
    paymentNotes,
    resetForm,
    rows,
  ]);

  return (
    <UnifiedModal
      isOpen={isOpen}
      onClose={() => {
        if (submitting) return;
        resetForm();
        onClose();
      }}
      title="Thêm phát sinh hợp đồng"
      description={contractCode}
      size="xl"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-caption text-text-secondary">
            Cộng trực tiếp vào bảng kê & công nợ hợp đồng (cả khi còn nợ lẫn đã tất toán).
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setRows((prev) => [...prev, emptyRow()])}
            className="shrink-0 text-caption font-semibold text-primary"
          >
            <PlusCircle size={15} className="mr-1" />
            Thêm dòng
          </Button>
        </div>

        <div className="space-y-3">
          {rows.map((row, idx) => {
            const lineTotal = Math.max(0, row.quantity * row.unitPrice - row.discount);
            const listId = `addon-suggest-${idx}`;
            return (
              <div
                key={idx}
                className="space-y-2.5 rounded-lg border border-border bg-bg-hover/25 p-3"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <SimpleSelect
                      value={row.category}
                      onChange={(val) => updateRow(idx, { category: val as AddonCategory })}
                      options={ADDON_CATEGORY_OPTIONS}
                      label="Danh mục"
                    />
                  </div>
                  <div className="sm:col-span-7">
                    <label className="label-base mb-1 block">Tên mục phát sinh *</label>
                    <Input
                      unstyled
                      withBaseStyles={false}
                      value={row.name}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      placeholder={
                        row.category === "in_an"
                          ? "VD: 15x21 Mika, Album 20x30..."
                          : "VD: Chụp thêm 1 máy, Makeup thêm..."
                      }
                      className="input-base h-10 w-full text-sm"
                      list={listId}
                    />
                    <datalist id={listId}>
                      {row.category === "in_an"
                        ? printProducts.map((p) => (
                            <option key={p.id} value={p.name}>
                              {`${formatCurrency(p.default_selling_price)}đ`}
                            </option>
                          ))
                        : historySuggestions
                            .filter((h) => !row.category || h.addon_category === row.category)
                            .map((h) => (
                              <option key={h.id} value={h.addon_name}>
                                {`${formatCurrency(h.last_price || 0)}đ`}
                              </option>
                            ))}
                    </datalist>
                  </div>
                  <div className="flex items-end justify-end sm:col-span-1">
                    <Button
                      type="button"
                      unstyled
                      disabled={rows.length === 1}
                      onClick={() =>
                        setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                      }
                      className="btn-icon h-10 w-10 text-text-muted hover:bg-error/10 hover:text-error disabled:opacity-30"
                      aria-label="Xóa dòng"
                    >
                      <X size={16} />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-micro font-medium text-text-muted">SL</label>
                    <Input
                      unstyled
                      withBaseStyles={false}
                      type="number"
                      min={1}
                      value={String(row.quantity)}
                      onChange={(e) =>
                        updateRow(idx, { quantity: Math.max(1, parseInt(e.target.value, 10) || 1) })
                      }
                      className="input-base h-9 w-full text-center text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-micro font-medium text-text-muted">Đơn giá *</label>
                    <CurrencyInput
                      value={row.unitPrice}
                      onChange={(val) => updateRow(idx, { unitPrice: val })}
                      className="h-9 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-micro font-medium text-text-muted">Giảm giá</label>
                    <CurrencyInput
                      value={row.discount}
                      onChange={(val) => updateRow(idx, { discount: val })}
                      className="h-9 text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-caption">
                  <Input
                    unstyled
                    withBaseStyles={false}
                    value={row.notes}
                    onChange={(e) => updateRow(idx, { notes: e.target.value })}
                    placeholder="Ghi chú dòng (không bắt buộc)"
                    className="input-base h-8 flex-1 text-xs"
                  />
                  <span className="ml-3 shrink-0 font-bold text-primary tabular-nums">
                    {formatCurrency(lineTotal)}đ
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-3 rounded-lg border border-border bg-bg-card p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-body-sm font-semibold text-text-secondary">Tổng phát sinh</span>
            <span className="text-h3 font-bold text-primary tabular-nums">
              +{formatCurrency(totalAddon)}đ
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              unstyled
              onClick={() => setPaymentMode("credit")}
              className={`min-h-10 rounded-lg border px-3 py-2 text-caption font-semibold transition-colors ${
                paymentMode === "credit"
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-bg-card text-text-secondary hover:bg-bg-hover"
              }`}
            >
              Ghi vào công nợ HĐ (thu sau)
            </Button>
            <Button
              type="button"
              unstyled
              onClick={() => {
                setPaymentMode("pay_now");
                if (!paidNowTouched) setPaidNow(totalAddon);
              }}
              className={`min-h-10 rounded-lg border px-3 py-2 text-caption font-semibold transition-colors ${
                paymentMode === "pay_now"
                  ? "border-success bg-success/10 text-success"
                  : "border-border bg-bg-card text-text-secondary hover:bg-bg-hover"
              }`}
            >
              Khách trả ngay
            </Button>
          </div>

          {paymentMode === "pay_now" && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="label-base mb-1 block">Số tiền thu ngay *</label>
                  <CurrencyInput
                    value={effectivePaidNow}
                    onChange={(val) => {
                      setPaidNowTouched(true);
                      setPaidNow(val);
                    }}
                    className="h-10 text-sm"
                  />
                </div>
                <SimpleSelect
                  value={paymentMethod}
                  onChange={(v) => setPaymentMethod(v as "tien_mat" | "chuyen_khoan")}
                  options={PAYMENT_METHOD_OPTIONS}
                  label="Hình thức"
                />
                <DatePicker
                  value={paymentDate}
                  onChange={(d) => setPaymentDate(d)}
                  label="Ngày thu"
                />
              </div>
              <Textarea
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="Ghi chú phiếu thu (không bắt buộc)"
                rows={2}
                className="w-full resize-none"
              />
            </div>
          )}
        </div>

        <div className="form-actions">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              resetForm();
              onClose();
            }}
            disabled={submitting}
          >
            Hủy
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={submitting || totalAddon <= 0}>
            {submitting
              ? "Đang lưu..."
              : paymentMode === "pay_now"
                ? "Thêm phát sinh & Thu tiền"
                : "Thêm vào hợp đồng"}
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
