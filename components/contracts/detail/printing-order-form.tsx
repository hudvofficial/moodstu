"use client";

import { type CSSProperties, useCallback, useEffect, useState } from "react";
import { ChevronDown, PlusCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { CurrencyInput } from "@/components/ui/currency-input";
import { SimpleSelect } from "@/components/ui/simple-select";
import DatePicker from "@/components/ui/date-picker";
import {
  createPrintingOrder,
  createPrintingOrderWithAddon,
  fetchLabServices,
  getLabs,
} from "@/app/actions/printing-actions";
import {
  invalidateContractAfterWrite,
  invalidateFinanceAfterWrite,
  invalidatePrintingAfterWrite,
} from "@/lib/cache-invalidation";
import { getTodayInTimeZone } from "@/lib/studio-date";
import { toastManager as toast } from "@/lib/toast-utils";
import type { LabService } from "@/types/printing";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  contractId: string;
  contractCode: string;
  onSuccess?: () => void;
}

type OrderMode = "package" | "addon";
type PaymentMode = "credit" | "pay_now";

interface PrintItem {
  name: string;
  quantity: number | "";
  unitPrice: number;
  sellingPrice: number;
  hasSkuPrice: boolean;
}

interface LabOption {
  id: string;
  lab_name: string;
}

const PAYMENT_METHOD_OPTIONS = [
  { value: "chuyen_khoan", label: "Chuyển khoản" },
  { value: "tien_mat", label: "Tiền mặt" },
];

const emptyItem = (): PrintItem => ({
  name: "",
  quantity: 1,
  unitPrice: 0,
  sellingPrice: 0,
  hasSkuPrice: false,
});

const printingItemTableStyle = {
  "--printing-order-action-col": "var(--space-xl)",
  "--printing-order-money-col": "calc(var(--space-xl) * 3)",
  "--printing-order-qty-col": "calc(var(--space-xl) * 2)",
} as CSSProperties;

const printingItemGridStyle = {
  display: "grid",
  gridTemplateColumns:
    "minmax(0, 1fr) var(--printing-order-qty-col) var(--printing-order-money-col) var(--printing-order-action-col)",
} as CSSProperties;

function formatCurrency(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value);
}

export default function PrintingOrderForm({
  isOpen,
  onClose,
  contractId,
  contractCode,
  onSuccess,
}: Props) {
  const [orderMode, setOrderMode] = useState<OrderMode>("package");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("credit");
  const [labId, setLabId] = useState<string | null>(null);
  const [labs, setLabs] = useState<LabOption[]>([]);
  const [labServices, setLabServices] = useState<LabService[]>([]);
  const [items, setItems] = useState<PrintItem[]>([emptyItem()]);
  const [notes, setNotes] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [paidNow, setPaidNow] = useState(0);
  const [paidNowTouched, setPaidNowTouched] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"tien_mat" | "chuyen_khoan">("chuyen_khoan");
  const [paymentDate, setPaymentDate] = useState(() => getTodayInTimeZone());
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    getLabs().then((result) => {
      if (result.success && result.data) {
        setLabs(result.data as LabOption[]);
      }
    });
  }, [isOpen]);

  useEffect(() => {
    if (!labId) {
      setLabServices([]);
      return;
    }

    fetchLabServices(labId).then((result) => {
      if (result.success && result.data) {
        setLabServices(result.data as LabService[]);
      }
    });
  }, [labId]);

  const handleLabChange = useCallback((nextLabId: string) => {
    const resolved = nextLabId || null;
    setLabId(resolved);
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        unitPrice: 0,
        hasSkuPrice: false,
      })),
    );
  }, []);

  const updateItem = useCallback(
    (index: number, field: keyof PrintItem, value: string | number | boolean) => {
      setItems((prev) => {
        const next = [...prev];
        const current = { ...next[index], [field]: value };

        if (field === "name" && typeof value === "string") {
          const matchedService = labServices.find((service) => service.item_name === value);
          if (matchedService) {
            current.unitPrice = matchedService.cost_price;
            if (matchedService.default_selling_price != null && matchedService.default_selling_price > 0) {
              current.sellingPrice = matchedService.default_selling_price;
              current.hasSkuPrice = true;
            } else {
              current.hasSkuPrice = false;
            }
          } else {
            current.unitPrice = 0;
            current.hasSkuPrice = false;
          }
        }

        next[index] = current;
        return next;
      });
    },
    [labServices],
  );

  const addItem = useCallback(() => {
    setItems((prev) => [...prev, emptyItem()]);
  }, []);

  const removeItem = useCallback((index: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }, []);

  const costTotal = items.reduce(
    (sum, item) => sum + (item.quantity || 0) * item.unitPrice,
    0,
  );
  const sellingTotal = items.reduce(
    (sum, item) => sum + (item.quantity || 0) * item.sellingPrice,
    0,
  );
  const estimatedMargin = sellingTotal - costTotal;

  const effectivePaidNow =
    orderMode === "addon" && paymentMode === "pay_now"
      ? paidNowTouched
        ? paidNow
        : sellingTotal
      : 0;

  const resetForm = useCallback(() => {
    setOrderMode("package");
    setPaymentMode("credit");
    setLabId(null);
    setItems([emptyItem()]);
    setNotes("");
    setExpectedDate("");
    setPaidNow(0);
    setPaidNowTouched(false);
    setPaymentMethod("chuyen_khoan");
    setPaymentDate(getTodayInTimeZone());
  }, []);

  const handleSubmit = useCallback(async () => {
    const validItems = items
      .filter((item) => item.name.trim())
      .map((item) => ({
        name: item.name.trim(),
        quantity: item.quantity === "" ? 1 : item.quantity,
        unitPrice: item.unitPrice,
        sellingPrice: item.sellingPrice,
      }));

    if (validItems.length === 0) {
      toast.warning("Vui lòng nhập ít nhất 1 sản phẩm");
      return;
    }
    if (!labId) {
      toast.warning("Vui lòng chọn xưởng in");
      return;
    }

    if (orderMode === "package") {
      const payload = {
        contractId,
        labId,
        items: validItems.map(({ name, quantity, unitPrice }) => ({ name, quantity, unitPrice })),
        notes: notes.trim() || null,
        expectedDate: expectedDate || null,
      };
      const toastId = "create-print-order";
      toast.loading("Đang tạo đơn in...", { id: toastId });
      resetForm();
      onClose();
      try {
        const result = await createPrintingOrder(payload);
        if (result.success) {
          toast.success("Đã tạo đơn in thành công", { id: toastId });
          onSuccess?.();
          void invalidatePrintingAfterWrite();
        } else {
          toast.error(result.error || "Lỗi tạo đơn in", { id: toastId });
        }
      } catch {
        toast.error("Có lỗi xảy ra", { id: toastId });
      }
      return;
    }

    const addonTotal = validItems.reduce((sum, item) => sum + item.quantity * item.sellingPrice, 0);
    if (addonTotal <= 0) {
      toast.warning("Vui lòng nhập giá bán thu khách lớn hơn 0");
      return;
    }
    if (paymentMode === "pay_now") {
      if (effectivePaidNow <= 0) {
        toast.warning("Số tiền thu ngay phải lớn hơn 0");
        return;
      }
      if (effectivePaidNow > addonTotal) {
        toast.warning("Số tiền thu ngay không được vượt tổng tiền thu khách");
        return;
      }
      if (!paymentDate) {
        toast.warning("Vui lòng chọn ngày thu tiền");
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = await createPrintingOrderWithAddon({
        contractId,
        labId,
        items: validItems.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          sellingPrice: item.sellingPrice,
          discountAmount: 0,
        })),
        notes: notes.trim() || null,
        expectedDate: expectedDate || null,
        paidNow: paymentMode === "pay_now" ? effectivePaidNow : 0,
        paymentMethod: paymentMode === "pay_now" ? paymentMethod : null,
        paymentDate: paymentMode === "pay_now" ? paymentDate : null,
      });

      if (result.success) {
        toast.success(
          paymentMode === "pay_now"
            ? "Đã tạo đơn in thêm, cộng hợp đồng & tạo phiếu thu"
            : "Đã tạo đơn in thêm & cộng vào công nợ hợp đồng",
        );
        await Promise.all([
          invalidatePrintingAfterWrite(),
          invalidateContractAfterWrite(contractId),
          invalidateFinanceAfterWrite(),
        ]);
        onSuccess?.();
        resetForm();
        onClose();
      } else {
        toast.error(result.error || "Không thể tạo đơn in thêm");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Có lỗi xảy ra");
    } finally {
      setSubmitting(false);
    }
  }, [
    contractId,
    effectivePaidNow,
    expectedDate,
    items,
    labId,
    notes,
    onClose,
    onSuccess,
    orderMode,
    paymentDate,
    paymentMethod,
    paymentMode,
    resetForm,
  ]);

  return (
    <UnifiedModal
      isOpen={isOpen}
      onClose={() => {
        if (submitting) return;
        resetForm();
        onClose();
      }}
      title={orderMode === "addon" ? "Tạo đơn in thêm (Phát sinh)" : "Tạo đơn in ảnh"}
      description={contractCode}
      size={orderMode === "addon" ? "xl" : "lg"}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-bg-hover/70 p-1">
          <Button
            type="button"
            unstyled
            onClick={() => setOrderMode("package")}
            className={`min-h-10 rounded-md px-3 py-2 text-body-sm font-semibold transition-colors ${
              orderMode === "package"
                ? "bg-bg-card text-text-primary shadow-sm"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            In trong gói
          </Button>
          <Button
            type="button"
            unstyled
            onClick={() => setOrderMode("addon")}
            className={`min-h-10 rounded-md px-3 py-2 text-body-sm font-semibold transition-colors ${
              orderMode === "addon"
                ? "bg-primary text-white shadow-sm"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            Khách in thêm (+HĐ)
          </Button>
        </div>

        <div className="form-grid-2col">
          <SimpleSelect
            value={labId || ""}
            onChange={handleLabChange}
            options={labs.map((lab) => ({ value: lab.id, label: lab.lab_name }))}
            label="Xưởng in"
            placeholder="Chọn lab"
          />

          <DatePicker
            value={expectedDate}
            onChange={(date) => setExpectedDate(date)}
            label="Ngày dự kiến nhận"
            placeholder="Chọn ngày"
          />
        </div>

        {orderMode === "package" ? (
          <div
            className="overflow-hidden rounded-lg border border-border bg-bg-card"
            style={printingItemTableStyle}
          >
            <div
              className="items-center gap-2 border-b border-border bg-bg-hover/50 px-3 py-2.5 text-caption font-bold uppercase tracking-widest text-text-muted"
              style={printingItemGridStyle}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span>Sản phẩm</span>
                  <Button
                    type="button"
                    onClick={addItem}
                    unstyled
                    className="btn-icon h-6 w-6 min-w-6 rounded-full bg-primary/10 text-primary hover:bg-primary/15"
                    aria-label="Thêm sản phẩm"
                  >
                    <PlusCircle size={16} />
                  </Button>
                </div>
              </div>
              <span className="text-center">SL</span>
              <span className="text-right">Vốn Lab</span>
              <span />
            </div>

            <div>
              {items.map((item, index) => {
                const lineTotal = (item.quantity || 0) * item.unitPrice;
                return (
                  <div
                    key={index}
                    className="items-center gap-2 border-b border-border/40 px-3 py-2 last:border-b-0"
                    style={printingItemGridStyle}
                  >
                    <div className="relative min-w-0">
                      <Input
                        unstyled
                        withBaseStyles={false}
                        value={item.name}
                        onChange={(event) => updateItem(index, "name", event.target.value)}
                        placeholder={labId ? "Tên sp..." : "Chọn lab trước"}
                        disabled={!labId}
                        className="input-base h-9 w-full pr-7 text-sm font-medium"
                        list={`lab-services-${index}`}
                      />
                      <ChevronDown
                        size={14}
                        className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-text-muted"
                      />
                      <datalist id={`lab-services-${index}`}>
                        {labServices.map((service) => (
                          <option key={service.id} value={service.item_name}>
                            {`Vốn ${formatCurrency(service.cost_price)}đ${
                              service.default_selling_price
                                ? ` • Bán ${formatCurrency(service.default_selling_price)}đ`
                                : ""
                            }`}
                          </option>
                        ))}
                      </datalist>
                    </div>

                    <Input
                      unstyled
                      withBaseStyles={false}
                      type="number"
                      value={item.quantity === "" ? "" : String(item.quantity)}
                      onChange={(event) => {
                        const raw = event.target.value;
                        if (raw === "") {
                          updateItem(index, "quantity", "");
                        } else {
                          const parsed = parseInt(raw, 10);
                          if (!isNaN(parsed) && parsed >= 1) {
                            updateItem(index, "quantity", parsed);
                          }
                        }
                      }}
                      onBlur={(event) => {
                        if (event.target.value === "") {
                          updateItem(index, "quantity", 1);
                        }
                      }}
                      min={1}
                      placeholder="SL"
                      className="input-base h-9 w-full text-center text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />

                    <div className="min-w-0 text-right text-body-sm font-semibold text-primary tabular-nums">
                      {lineTotal > 0 ? formatCurrency(lineTotal) : "0"}
                    </div>

                    <Button
                      type="button"
                      onClick={() => removeItem(index)}
                      disabled={items.length === 1}
                      unstyled
                      className="btn-icon h-8 w-8 min-w-8 text-text-muted hover:bg-error/10 hover:text-error disabled:opacity-30"
                      aria-label="Xóa sản phẩm"
                    >
                      <X size={18} />
                    </Button>
                  </div>
                );
              })}
            </div>

            {costTotal > 0 && (
              <div className="border-t border-border bg-bg-hover/40 px-3 py-2 text-right text-sm font-semibold text-text-primary">
                Tổng vốn Lab: {formatCurrency(costTotal)}đ
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 rounded-lg border border-border bg-bg-card p-3">
            <div className="flex items-center justify-between">
              <span className="text-caption font-bold uppercase tracking-wider text-text-muted">
                Danh sách ảnh/album in thêm
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={addItem}
                className="h-8 px-2.5 text-caption font-semibold text-primary"
              >
                <PlusCircle size={15} className="mr-1" />
                Thêm dòng
              </Button>
            </div>

            <div className="space-y-2.5">
              {items.map((item, index) => {
                const qty = item.quantity === "" ? 0 : item.quantity;
                const lineSell = qty * item.sellingPrice;
                const lineCost = qty * item.unitPrice;

                return (
                  <div
                    key={index}
                    className="space-y-2 rounded-lg border border-border/70 bg-bg-hover/25 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <div className="relative min-w-0 flex-1">
                        <Input
                          unstyled
                          withBaseStyles={false}
                          value={item.name}
                          onChange={(event) => updateItem(index, "name", event.target.value)}
                          placeholder={labId ? "Chọn hoặc nhập sản phẩm in..." : "Chọn xưởng in trước"}
                          disabled={!labId}
                          className="input-base h-9 w-full pr-7 text-sm font-medium"
                          list={`lab-addon-services-${index}`}
                        />
                        <ChevronDown
                          size={14}
                          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-text-muted"
                        />
                        <datalist id={`lab-addon-services-${index}`}>
                          {labServices.map((service) => (
                            <option key={service.id} value={service.item_name}>
                              {`Vốn ${formatCurrency(service.cost_price)}đ${
                                service.default_selling_price
                                  ? ` • Bán ${formatCurrency(service.default_selling_price)}đ`
                                  : " • Chưa có giá bán SKU"
                              }`}
                            </option>
                          ))}
                        </datalist>
                      </div>
                      <Button
                        type="button"
                        onClick={() => removeItem(index)}
                        disabled={items.length === 1}
                        unstyled
                        className="btn-icon h-9 w-9 shrink-0 text-text-muted hover:bg-error/10 hover:text-error disabled:opacity-30"
                        aria-label="Xóa dòng"
                      >
                        <X size={16} />
                      </Button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="mb-1 block text-micro font-medium text-text-muted">SL</label>
                        <Input
                          unstyled
                          withBaseStyles={false}
                          type="number"
                          min={1}
                          value={item.quantity === "" ? "" : String(item.quantity)}
                          onChange={(event) => {
                            const raw = event.target.value;
                            if (raw === "") updateItem(index, "quantity", "");
                            else {
                              const parsed = parseInt(raw, 10);
                              if (!isNaN(parsed) && parsed >= 1) updateItem(index, "quantity", parsed);
                            }
                          }}
                          onBlur={(event) => {
                            if (event.target.value === "") updateItem(index, "quantity", 1);
                          }}
                          className="input-base h-9 w-full text-center text-sm"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-micro font-medium text-text-muted">
                          Vốn Lab / cái
                        </label>
                        <CurrencyInput
                          value={item.unitPrice}
                          onChange={(val) => updateItem(index, "unitPrice", val)}
                          className="h-9 text-sm"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-micro font-medium text-primary">
                          Bán khách / cái *
                        </label>
                        <CurrencyInput
                          value={item.sellingPrice}
                          onChange={(val) => updateItem(index, "sellingPrice", val)}
                          placeholder="Giá bán"
                          className="h-9 text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-text-muted">
                      <span>
                        {item.name && !item.hasSkuPrice && item.sellingPrice === 0
                          ? "Chưa cài giá SKU — nhập giá bán khách"
                          : `Vốn: ${formatCurrency(lineCost)}đ`}
                      </span>
                      <span className="font-semibold text-primary tabular-nums">
                        Thu khách: {formatCurrency(lineSell)}đ
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-bg-hover/50 p-3 text-center">
              <div>
                <p className="text-micro text-text-muted">Thu khách (+HĐ)</p>
                <p className="text-body-sm font-bold text-primary tabular-nums">
                  {formatCurrency(sellingTotal)}đ
                </p>
              </div>
              <div>
                <p className="text-micro text-text-muted">Vốn Lab</p>
                <p className="text-body-sm font-semibold text-text-primary tabular-nums">
                  {formatCurrency(costTotal)}đ
                </p>
              </div>
              <div>
                <p className="text-micro text-text-muted">Lãi ước tính</p>
                <p
                  className={`text-body-sm font-bold tabular-nums ${
                    estimatedMargin >= 0 ? "text-success" : "text-error"
                  }`}
                >
                  {formatCurrency(estimatedMargin)}đ
                </p>
              </div>
            </div>

            <div className="space-y-3 border-t border-border/60 pt-3">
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
                    if (!paidNowTouched) setPaidNow(sellingTotal);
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
                    onChange={(date) => setPaymentDate(date)}
                    label="Ngày thu"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <label className="label-base mb-1 block">Ghi chú</label>
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={
              orderMode === "addon"
                ? "VD: Khách chọn in thêm 5 tấm để bàn..."
                : "Ghi chú thêm..."
            }
            rows={2}
            className="w-full resize-none"
          />
        </div>

        <div className="form-actions">
          <Button
            onClick={() => {
              resetForm();
              onClose();
            }}
            variant="outline"
            disabled={submitting}
          >
            Đóng
          </Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting
              ? "Đang lưu..."
              : orderMode === "addon"
                ? paymentMode === "pay_now"
                  ? "Tạo đơn in & Thu tiền"
                  : "Tạo đơn in & Cộng HĐ"
                : "Tạo đơn in"}
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
