"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { format } from "date-fns";
import { CircleMinus, Search, X } from "lucide-react";
import { findInventoryCreditCustomers, writeInventoryCredit } from "@/app/actions/inventory-credit-actions";
import { createCustomer } from "@/app/actions/customer-actions";
import { normalizePhone } from "@/lib/phone";
import { creditEnabled, parseCreditVnd, type CreditCustomer } from "@/lib/inventory-credit";
import { getTodayInTimeZone } from "@/lib/studio-date";
import { toast } from "sonner";
import { createInventoryContractAddonSale, createInventoryRetailSale, stockOut } from "@/app/actions/inventory-mutations";
import {
  fetchInventoryContractOptions,
  fetchInventoryPickerItems,
} from "@/app/actions/inventory-queries";
import { ComboboxSearch } from "@/components/ui/combobox-search";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import DatePicker from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Textarea } from "@/components/ui/textarea";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { useDebounce } from "@/hooks/use-debounce";
import { invalidateFinanceAfterWrite, invalidateInventoryAfterWrite } from "@/lib/cache-invalidation";
import { cn, formatVnd } from "@/lib/utils";
import { PAYMENT_METHOD_OPTIONS } from "@/types/contract-constants";
import type { InventoryContractOption, InventoryItem } from "@/types/inventory";

interface StockOutModalProps {
  isOpen: boolean;
  onClose: () => void;
  item?: InventoryItem | null;
  items?: InventoryItem[];
  /** M3b: mở sẵn ở chế độ này (trang HĐ dùng "contract_addon_sale") */
  initialMode?: OperationMode;
  /** M3b: hợp đồng chọn sẵn (trang HĐ) */
  initialContract?: InventoryContractOption | null;
  /** M3b: gọi sau khi ghi thành công (trang HĐ revalidate cache react-query của nó) */
  onSuccess?: () => void;
}

type OperationMode = "retail_sale" | "contract_fulfillment" | "contract_addon_sale" | "internal_use";
type PaymentMethod = "tien_mat" | "chuyen_khoan";

const modes: Array<{
  value: OperationMode;
  label: string;
}> = [
  { value: "retail_sale", label: "Bán lẻ" },
  { value: "contract_fulfillment", label: "Xuất HĐ" },
  { value: "contract_addon_sale", label: "Bán thêm HĐ" },
  { value: "internal_use", label: "Nội bộ" },
];

const today = () => format(new Date(), "yyyy-MM-dd");
const quantityFormatter = new Intl.NumberFormat("vi-VN");
// M3b: so SĐT theo chữ số (bỏ khoảng trắng/dấu, +84 → 0) — cùng luật normalizePhone của CRM
const normalizePhoneDigits = (value: string) => value.replace(/\D/g, "").replace(/^84/, "0");


function contractLabel(contract: InventoryContractOption) {
  return `${contract.contract_code} - ${contract.customer_name}`;
}

function stockLabel(item: InventoryItem) {
  return `${quantityFormatter.format(item.current_stock)}${item.unit ? ` ${item.unit}` : ""}`;
}

export function StockOutModal({ isOpen, onClose, item, items, initialMode, initialContract, onSuccess }: StockOutModalProps) {
  const [isPending, startTransition] = useTransition();
  const contractDropdownRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<OperationMode>(initialMode ?? "retail_sale");
  const [pickedItem, setPickedItem] = useState<InventoryItem | null>(null);
  const activeItem = item || pickedItem;

  const [contractQuery, setContractQuery] = useState(initialContract ? contractLabel(initialContract) : "");
  const [selectedContract, setSelectedContract] = useState<InventoryContractOption | null>(initialContract ?? null);
  const [showContractDropdown, setShowContractDropdown] = useState(false);
  const [contractOptions, setContractOptions] = useState<InventoryContractOption[]>([]);
  const [isLoadingContracts, setIsLoadingContracts] = useState(false);
  const [contractError, setContractError] = useState("");
  const debouncedContractQuery = useDebounce(contractQuery, 250);

  const [quantityInput, setQuantityInput] = useState("");
  const [saleUnitPrice, setSaleUnitPrice] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("tien_mat");
  const [receiptDate, setReceiptDate] = useState(today());
  const [credit, setCredit] = useState(false);
  const [creditSearch, setCreditSearch] = useState("");
  const [creditCustomers, setCreditCustomers] = useState<CreditCustomer[]>([]);
  const [creditCustomer, setCreditCustomer] = useState<CreditCustomer | null>(null);
  const [creditLookupError, setCreditLookupError] = useState(false);
  const [newPartner, setNewPartner] = useState(false);
  const [partnerName, setPartnerName] = useState("");
  const [partnerPhone, setPartnerPhone] = useState("");
  const [soldOn, setSoldOn] = useState(getTodayInTimeZone);
  const [dueOn, setDueOn] = useState("");
  const [received, setReceived] = useState("");
  const creditAttempt = useRef<{ id: string; payload: string } | null>(null);
  const creditWriting = useRef(false);
  const isCredit = creditEnabled && mode === "retail_sale" && credit;
  const creditQuery = useDebounce(creditSearch, 250);

  useEffect(() => {
    if (!isOpen || !isCredit || creditCustomer || newPartner) return;
    let cancelled = false;
    void findInventoryCreditCustomers(creditQuery).then(result => {
      if (cancelled) return;
      setCreditLookupError(!result.success);
      setCreditCustomers(result.success ? result.data : []);
    }).catch(() => { if (!cancelled) setCreditLookupError(true); });
    return () => { cancelled = true; };
  }, [isOpen, isCredit, creditQuery, creditCustomer, newPartner]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  // M3b: SĐT khách lẻ trùng khách HĐ → gợi ý chuyển "Bán thêm HĐ" (doanh thu + giá vốn gắn HĐ)
  const [phoneMatch, setPhoneMatch] = useState<InventoryContractOption | null>(null);
  const [phoneHintDismissed, setPhoneHintDismissed] = useState(false);
  const debouncedPhone = useDebounce(customerPhone, 400);
  const [customerAddress, setCustomerAddress] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const [pickerItems, setPickerItems] = useState<InventoryItem[]>(items || []);
  const [pickerSearch, setPickerSearch] = useState("");
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const debouncedPickerSearch = useDebounce(pickerSearch, 250);

  const quantity = Number(quantityInput);
  const hasValidQuantity = quantityInput.trim() !== "" && Number.isInteger(quantity) && quantity >= 1;
  const quantityExceedsStock = Boolean(activeItem && hasValidQuantity && quantity > activeItem.current_stock);
  const retailTotal = hasValidQuantity ? quantity * saleUnitPrice : 0;
  const receivedValue = received === "" ? 0 : parseCreditVnd(received);
  const validCreditSale = Boolean(creditCustomer && soldOn && soldOn <= getTodayInTimeZone() && (!dueOn || dueOn >= soldOn)
    && Number.isSafeInteger(retailTotal) && retailTotal > 0 && retailTotal <= 1_000_000_000_000
    && receivedValue !== undefined && receivedValue < retailTotal);
  const canSell = mode === "retail_sale" && saleUnitPrice > 0 && (isCredit ? validCreditSale : Boolean(receiptDate));
  const canFulfillContract = mode === "contract_fulfillment" && Boolean(selectedContract);
  const canSellContractAddon = mode === "contract_addon_sale" && Boolean(selectedContract) && saleUnitPrice > 0 && Boolean(receiptDate);
  const canUseInternal = mode === "internal_use" && reason.trim().length >= 3;
  const canSubmit = Boolean(
    activeItem &&
      hasValidQuantity &&
      !quantityExceedsStock &&
      (canSell || canFulfillContract || canSellContractAddon || canUseInternal),
  );

  // Gợi ý chỉ còn hiệu lực khi SĐT đang gõ vẫn là SĐT đã khớp (đổi số → tự ẩn, không cần effect)
  const phoneDigits = normalizePhoneDigits(customerPhone);
  const phoneHint =
    mode === "retail_sale" && !phoneHintDismissed && phoneMatch && normalizePhoneDigits(phoneMatch.customer_phone || "") === phoneDigits
      ? phoneMatch
      : null;

  const resetForm = () => {
    setMode(initialMode ?? "retail_sale");
    setPickedItem(null);
    setContractQuery(initialContract ? contractLabel(initialContract) : "");
    setSelectedContract(initialContract ?? null);
    setPhoneMatch(null);
    setPhoneHintDismissed(false);
    setShowContractDropdown(false);
    setContractError("");
    setQuantityInput("");
    setSaleUnitPrice(0);
    setPaymentMethod("tien_mat");
    setReceiptDate(today());
    setCredit(false);
    setCreditSearch("");
    setCreditCustomer(null);
    setCreditCustomers([]);
    setCreditLookupError(false);
    setNewPartner(false);
    setPartnerName("");
    setPartnerPhone("");
    setSoldOn(getTodayInTimeZone());
    setDueOn("");
    setReceived("");
    creditAttempt.current = null;
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    setReason("");
    setNotes("");
    setError("");
    setPickerSearch("");
  };

  const handleClose = () => {
    if (isPending || creditWriting.current) return;
    resetForm();
    onClose();
  };

  const selectItem = (selected: InventoryItem | null) => {
    setPickedItem(selected);
    setQuantityInput("");
    setSaleUnitPrice(selected?.sale_price || 0);
    setError("");
  };

  const selectContract = (contract: InventoryContractOption) => {
    setSelectedContract(contract);
    setContractQuery(contractLabel(contract));
    setCustomerName(contract.customer_name);
    setCustomerPhone(contract.customer_phone || "");
    setShowContractDropdown(false);
    setContractError("");
    setError("");
  };

  const clearContract = () => {
    setSelectedContract(null);
    setContractQuery("");
    setCustomerName("");
    setCustomerPhone("");
    setShowContractDropdown(true);
  };

  const switchMode = (nextMode: OperationMode) => {
    setMode(nextMode);
    setError("");
    if (nextMode !== "contract_fulfillment" && nextMode !== "contract_addon_sale") {
      setSelectedContract(null);
      setContractQuery("");
      setShowContractDropdown(false);
    }
    if (nextMode !== "internal_use") {
      setReason("");
    }
  };

  const contractReason = () => {
    if (!selectedContract) return "";
    return `Xuất cho HĐ ${selectedContract.contract_code} - ${selectedContract.customer_name}`;
  };

  const internalReason = () => reason.trim();

  // Sync sale price when the active item changes. Adjust state during render
  // instead of in an effect to avoid a cascading render.
  const [prevActiveItem, setPrevActiveItem] = useState(activeItem);
  if (activeItem !== prevActiveItem) {
    setPrevActiveItem(activeItem);
    setSaleUnitPrice(activeItem?.sale_price || 0);
  }

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (
        contractDropdownRef.current &&
        !contractDropdownRef.current.contains(event.target as Node)
      ) {
        setShowContractDropdown(false);
      }
    }

    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // M3b: gõ đủ SĐT ở chế độ Bán lẻ → tìm HĐ của khách (khớp chính xác chữ số, không ilike lỏng)
  useEffect(() => {
    if (!isOpen || mode !== "retail_sale") return;
    const digits = normalizePhoneDigits(debouncedPhone);
    if (digits.length < 9) return;
    let cancelled = false;
    fetchInventoryContractOptions(digits)
      .then((options) => {
        if (cancelled) return;
        setPhoneMatch(options.find((option) => normalizePhoneDigits(option.customer_phone || "") === digits) ?? null);
      })
      .catch(() => {
        if (!cancelled) setPhoneMatch(null);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedPhone, isOpen, mode]);

  useEffect(() => {
    if (!isOpen || (mode !== "contract_fulfillment" && mode !== "contract_addon_sale") || selectedContract) return;
    let cancelled = false;

    async function loadContracts() {
      setIsLoadingContracts(true);
      setContractError("");

      try {
        const data = await fetchInventoryContractOptions(debouncedContractQuery);
        if (!cancelled) setContractOptions(data);
      } catch (err) {
        if (!cancelled) {
          setContractOptions([]);
          setContractError(err instanceof Error ? err.message : "Không thể tải hợp đồng");
        }
      } finally {
        if (!cancelled) setIsLoadingContracts(false);
      }
    }

    void loadContracts();

    return () => {
      cancelled = true;
    };
  }, [debouncedContractQuery, isOpen, mode, selectedContract]);

  useEffect(() => {
    if (!isOpen || item || pickedItem) return;
    let cancelled = false;

    async function loadItems() {
      setIsLoadingItems(true);

      try {
        const data = await fetchInventoryPickerItems({
          search: debouncedPickerSearch,
          limit: 30,
          activeOnly: true,
        });
        if (!cancelled) setPickerItems(data.items);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không thể tải vật tư");
      } finally {
        if (!cancelled) setIsLoadingItems(false);
      }
    }

    void loadItems();

    return () => {
      cancelled = true;
    };
  }, [debouncedPickerSearch, isOpen, item, pickedItem]);

  const validateBase = () => {
    if (!activeItem) return "Chọn vật tư trước khi xử lý";
    if (activeItem.status !== "active") return "Vật tư đã ngưng, không thể xử lý";
    if (!hasValidQuantity) return "Số lượng phải >= 1";
    if (quantity > activeItem.current_stock) return `Không đủ tồn kho. Hiện có: ${activeItem.current_stock}`;
    return "";
  };

  const handleSubmit = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (isPending || creditWriting.current) return;
    if (isCredit && !validCreditSale) {
      setError("Chọn đối tác, ngày giao, ngày hẹn hợp lệ và số thu nhỏ hơn tổng bán");
      return;
    }

    const baseError = validateBase();
    if (baseError) {
      setError(baseError);
      return;
    }

    if (!activeItem) return;

    if (mode === "retail_sale" && saleUnitPrice <= 0) {
      setError("Bán lẻ bắt buộc nhập giá bán");
      return;
    }
    if ((mode === "contract_fulfillment" || mode === "contract_addon_sale") && !selectedContract) {
      setError("Luồng hợp đồng bắt buộc chọn hợp đồng");
      return;
    }
    if (mode === "contract_addon_sale" && saleUnitPrice <= 0) {
      setError("Bán thêm hợp đồng bắt buộc nhập giá bán");
      return;
    }
    if (mode === "internal_use" && reason.trim().length < 3) {
      setError("Xuất nội bộ/hao hụt bắt buộc nhập lý do");
      return;
    }

    setError("");
    startTransition(async () => {
      const result =
        isCredit && creditCustomer
          ? await (async () => {
              const input = { kind: "sale", item: activeItem.id, customer: creditCustomer.id, quantity, price: saleUnitPrice,
                amount: receivedValue ?? 0, date: soldOn, due: dueOn || null, method: paymentMethod, note: notes.trim() };
              const payload = JSON.stringify(input);
              if (creditAttempt.current?.payload !== payload) creditAttempt.current = { id: crypto.randomUUID(), payload };
              creditWriting.current = true;
              try {
                return await writeInventoryCredit(creditAttempt.current.id, input);
              } catch {
                return { success: false as const, error: "Chưa xác nhận được kết quả. Thử lại cùng dữ liệu hoặc kiểm tra Công nợ bán thiệp trước khi tạo đơn khác." };
              } finally {
                creditWriting.current = false;
              }
            })()
          : mode === "retail_sale"
          ? await createInventoryRetailSale({
              itemId: activeItem.id,
              itemName: activeItem.name,
              quantity,
              saleUnitPrice,
              paymentMethod,
              receiptDate,
              customerName: customerName.trim() || undefined,
              customerPhone: customerPhone.trim() || undefined,
              customerAddress: customerAddress.trim() || undefined,
              notes: notes.trim() || undefined,
            })
          : mode === "contract_addon_sale" && selectedContract
            ? await createInventoryContractAddonSale({
                contractId: selectedContract.id,
                itemId: activeItem.id,
                itemName: activeItem.name,
                quantity,
                saleUnitPrice,
                paymentMethod,
                receiptDate,
                notes: notes.trim() || undefined,
              })
            : await stockOut({
              itemId: activeItem.id,
              quantity,
              contractId: selectedContract?.id,
              reason: mode === "contract_fulfillment" ? contractReason() : internalReason(),
              customerName: selectedContract?.customer_name,
              customerPhone: selectedContract?.customer_phone || undefined,
              notes: notes.trim() || undefined,
            });

      if (result && "success" in result && result.success) {
        if (mode === "retail_sale" || mode === "contract_addon_sale") {
          toast.success(mode === "contract_addon_sale" ? `Đã bán thêm ${quantity} ${activeItem.name}` : `Đã bán ${quantity} ${activeItem.name}`);
          await Promise.all([
            invalidateInventoryAfterWrite(activeItem.id),
            invalidateFinanceAfterWrite(),
          ]);
        } else {
          toast.success(`Đã xuất ${quantity} ${activeItem.name}`);
          const stockResult = result.data as { warning?: string | null } | undefined;
          if (stockResult?.warning) toast.warning(stockResult.warning);
          await invalidateInventoryAfterWrite(activeItem.id);
        }
        onSuccess?.();
        resetForm();
        onClose();
      } else {
        setError(
          result && "error" in result && typeof result.error === "string"
            ? result.error
            : "Không thể xử lý giao dịch kho",
        );
      }
    });
  };

  if (!isOpen) return null;

  const itemOptions = pickerItems.map((option) => ({
    value: option.id,
    label: `${option.item_code} - ${option.name}`,
    meta: `Tồn: ${stockLabel(option)}`,
  }));
  const modeOptions = modes.map((option) => ({
    value: option.value,
    label: option.label,
  }));

  const submitLabel =
    mode === "retail_sale"
      ? (isCredit ? "Xuất ghi nợ" : "Bán lẻ")
      : mode === "contract_fulfillment"
        ? "Xuất HĐ"
        : mode === "contract_addon_sale"
          ? "Bán thêm HĐ"
        : "Xuất nội bộ";

  return (
    <UnifiedModal
      isOpen={isOpen}
      onClose={handleClose}
      title="Xuất kho"
      description={activeItem ? `${activeItem.name} (${activeItem.item_code}) - Tồn: ${activeItem.current_stock}` : undefined}
      size="lg"
      footer={
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={handleClose} disabled={isPending}>
            Hủy
          </Button>
          <Button
            type="button"
            variant={mode === "retail_sale" ? "primary" : "danger"}
            onClick={handleSubmit}
            disabled={isPending || !canSubmit}
          >
            <CircleMinus className="h-4 w-4" />
            {isPending ? "Đang xử lý..." : submitLabel}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <p className="error-text">{error}</p>}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SimpleSelect
            label="Loại xuất kho"
            value={mode}
            onChange={(value) => switchMode(value as OperationMode)}
            options={modeOptions}
          />

          <div>
            <label className="label-base">Vật tư *</label>
            {activeItem ? (
              <div className="flex min-h-11 items-center justify-between gap-3 rounded-sm border border-border bg-bg-card px-3 py-2">
                <p className="min-w-0 flex-1 truncate text-body-sm font-semibold text-text-primary">
                  {activeItem.item_code} - {activeItem.name}
                </p>
                {!item && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => selectItem(null)}
                  >
                    Đổi
                  </Button>
                )}
              </div>
            ) : (
              <ComboboxSearch
                onChange={(id) => selectItem(pickerItems.find((option) => option.id === id) || null)}
                onSearchChange={setPickerSearch}
                isLoading={isLoadingItems}
                options={itemOptions}
                placeholder="Tìm và chọn vật tư..."
              />
            )}
            {activeItem && (
              <p className="mt-1 ml-1 text-caption font-medium text-text-muted">
                Tồn kho hiện tại: {stockLabel(activeItem)}
              </p>
            )}
          </div>
        </div>

        {activeItem && activeItem.min_stock > 0 && activeItem.current_stock <= activeItem.min_stock && (
          <div className="rounded-lg bg-warning/10 px-4 py-2.5 text-body-sm font-medium text-warning">
            Tồn kho thấp. Hiện có {activeItem.current_stock}, tối thiểu {activeItem.min_stock}.
          </div>
        )}

        {(mode === "contract_fulfillment" || mode === "contract_addon_sale") && (
          <div ref={contractDropdownRef} className="relative">
            <label className="label-base">Hợp đồng *</label>

            {selectedContract ? (
              <div className="flex items-center gap-2 rounded-lg border border-primary bg-primary/5 px-3 py-2.5">
                <span className="badge badge-primary shrink-0">{selectedContract.contract_code}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-sm font-semibold text-text-primary">
                    {selectedContract.customer_name}
                  </p>
                  {selectedContract.customer_phone && (
                    <p className="text-caption text-text-secondary">{selectedContract.customer_phone}</p>
                  )}
                </div>
                <Button
                  unstyled
                  type="button"
                  onClick={clearContract}
                  className="rounded-full p-1 text-text-muted transition-colors hover:bg-primary/10 hover:text-primary"
                  aria-label="Bỏ chọn hợp đồng"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <Input
                  value={contractQuery}
                  onChange={(event) => {
                    setContractQuery(event.target.value);
                    setShowContractDropdown(true);
                    setError("");
                  }}
                  onFocus={() => setShowContractDropdown(true)}
                  placeholder="Gõ mã HĐ hoặc tên khách..."
                  className="pl-10"
                  autoComplete="off"
                />
              </div>
            )}

            {showContractDropdown && !selectedContract && (
              <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-bg-card shadow-lg">
                <div className="dropdown-section-label">
                  {debouncedContractQuery.trim() ? "Hợp đồng khớp" : "Hợp đồng gần đây"}
                </div>

                {isLoadingContracts ? (
                  <p className="px-4 py-3 text-body-sm text-text-muted">Đang tải hợp đồng...</p>
                ) : contractError ? (
                  <p className="px-4 py-3 text-body-sm text-warning">{contractError}</p>
                ) : contractOptions.length === 0 ? (
                  <p className="px-4 py-3 text-body-sm text-text-muted">Không tìm thấy hợp đồng</p>
                ) : (
                  contractOptions.map((contract) => (
                    <Button
                      unstyled
                      key={contract.id}
                      type="button"
                      onClick={() => selectContract(contract)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-bg-hover"
                    >
                      <span className="badge badge-primary shrink-0">{contract.contract_code}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-body-sm font-medium text-text-primary">
                          {contract.customer_name}
                        </p>
                        {contract.customer_phone && (
                          <p className="text-caption text-text-secondary">{contract.customer_phone}</p>
                        )}
                      </div>
                    </Button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {creditEnabled && mode === "retail_sale" && (
          <SimpleSelect label="Cách thu" value={credit ? "credit" : "now"}
            onChange={value => { setCredit(value === "credit"); setError(""); }}
            options={[{ value: "now", label: "Thu ngay" }, { value: "credit", label: "Ghi nợ" }]} />
        )}
        {isCredit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {creditCustomer ? <div className="flex items-center justify-between gap-2">
                <strong>{creditCustomer.full_name} · {creditCustomer.phone || creditCustomer.customer_code}</strong>
                <Button type="button" variant="ghost" onClick={() => { setCreditCustomer(null); setCreditSearch(""); }}>Đổi đối tác</Button>
              </div> : <>
                <ComboboxSearch label="Đối tác đứng nợ *" placeholder="Tên, mã khách hoặc SĐT"
                  options={creditCustomers.map(c => ({ value: c.id, label: `${c.full_name} · ${c.customer_code}${c.phone ? ` · ${c.phone}` : ""}` }))}
                  onSearchChange={setCreditSearch} onChange={id => setCreditCustomer(creditCustomers.find(c => c.id === id) ?? null)} />
                {creditLookupError && <p role="alert" className="error-text">Không tải được đối tác. Hãy thử tìm lại.</p>}
                {newPartner ? <div className="mt-2 grid gap-2">
                  <p>Tạo hồ sơ CRM cho đối tác. Thao tác này chưa xuất kho.</p>
                  <Input aria-label="Tên đối tác mới" placeholder="Tên đối tác" value={partnerName} maxLength={160} onChange={e => setPartnerName(e.target.value)} />
                  <Input aria-label="SĐT đối tác mới" placeholder="SĐT đối tác" type="tel" value={partnerPhone} maxLength={25} onChange={e => setPartnerPhone(e.target.value)} />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" disabled={isPending} onClick={() => setNewPartner(false)}>Quay lại tìm</Button>
                    <Button type="button" disabled={isPending || !partnerName.trim() || !/^0\d{9}$/.test(normalizePhone(partnerPhone) ?? "")} onClick={() => {
                      const name = partnerName.trim();
                      const phone = normalizePhone(partnerPhone) ?? "";
                      startTransition(async () => {
                        setError("");
                        try {
                          const result = await createCustomer({ full_name: name, phone });
                          if (!result.success) { setError(result.error); return; }
                          setNewPartner(false);
                          if (result.data.duplicate) {
                            setCreditSearch(phone);
                            setError("SĐT đã có hồ sơ CRM. Hãy tìm và chọn đối tác; không tự ghép.");
                          } else {
                            setCreditCustomer({ id: result.data.customer_id, full_name: name, phone, customer_code: "" });
                          }
                        } catch { setError("Chưa xác nhận được hồ sơ. Hãy tìm theo SĐT trước khi tạo lại."); }
                      });
                    }}>Tạo hồ sơ CRM</Button>
                  </div>
                </div> : <Button type="button" variant="ghost" onClick={() => setNewPartner(true)}>Tạo đối tác mới</Button>}
              </>}
            </div>
            <Input label="Ngày giao / xuất" type="date" value={soldOn} max={getTodayInTimeZone()} onChange={e => setSoldOn(e.target.value)} />
            <Input label="Ngày hẹn thu (không bắt buộc)" type="date" min={soldOn} value={dueOn} onChange={e => setDueOn(e.target.value)} />
            <CurrencyInput label="Thu lúc giao" value={received} parseInput={parseCreditVnd} onChange={setReceived} />
            {receivedValue !== undefined && receivedValue > 0 && <SimpleSelect label="Phương thức nhận tiền" value={paymentMethod}
              onChange={value => setPaymentMethod(value === "chuyen_khoan" ? value : "tien_mat")} options={PAYMENT_METHOD_OPTIONS} />}
          </div>
        )}
        {mode === "retail_sale" && !isCredit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base">Tên khách</label>
              <Input
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Khách lẻ"
              />
            </div>
            <div>
              <label className="label-base">SĐT</label>
              <Input
                value={customerPhone}
                onChange={(event) => {
                  setCustomerPhone(event.target.value);
                  setPhoneHintDismissed(false);
                }}
                placeholder="0901234567"
              />
            </div>
            {phoneHint && (
              <div className="flex items-start justify-between gap-3 rounded-md border border-warning/20 bg-warning/5 px-3 py-2 sm:col-span-2">
                <p className="text-caption text-text-secondary">
                  SĐT này là khách của <span className="font-semibold text-text-main">{phoneHint.contract_code}</span> — {phoneHint.customer_name}.
                  Bán thêm cho hợp đồng để doanh thu và giá vốn gắn vào HĐ?
                </p>
                <div className="flex shrink-0 gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      switchMode("contract_addon_sale");
                      setSelectedContract(phoneHint);
                      setContractQuery(contractLabel(phoneHint));
                      setShowContractDropdown(false);
                    }}
                  >
                    Bán thêm HĐ
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPhoneHintDismissed(true)}>
                    Bỏ qua
                  </Button>
                </div>
              </div>
            )}
            <div>
              <label className="label-base">Ngày thu</label>
              <DatePicker
                value={receiptDate}
                onChange={setReceiptDate}
              />
            </div>
            <div>
              <label className="label-base">Thanh toán</label>
              <SimpleSelect
                value={paymentMethod}
                onChange={(value) => setPaymentMethod(value as PaymentMethod)}
                options={PAYMENT_METHOD_OPTIONS}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label-base">Địa chỉ</label>
              <Input
                value={customerAddress}
                onChange={(event) => setCustomerAddress(event.target.value)}
                placeholder="Quận, thành phố"
              />
            </div>
          </div>
        )}

        {mode === "contract_addon_sale" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base">Ngày thu</label>
              <DatePicker
                value={receiptDate}
                onChange={setReceiptDate}
              />
            </div>
            <div>
              <label className="label-base">Thanh toán</label>
              <SimpleSelect
                value={paymentMethod}
                onChange={(value) => setPaymentMethod(value as PaymentMethod)}
                options={PAYMENT_METHOD_OPTIONS}
              />
            </div>
          </div>
        )}

        {mode === "internal_use" && (
          <div>
            <label className="label-base">Lý do xuất *</label>
            <Input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="VD: hao hụt, dùng nội bộ, mẫu tặng..."
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label-base">Số lượng *</label>
            <Input
              type="number"
              min={1}
              max={activeItem?.current_stock}
              step={1}
              value={quantityInput}
              onChange={(event) => setQuantityInput(event.target.value)}
              placeholder="0"
            />
            {activeItem && (
              <p className={cn("mt-1 text-caption", quantityExceedsStock ? "text-error" : "text-text-muted")}>
                {quantityExceedsStock ? `Vượt tồn kho. Tối đa: ${activeItem.current_stock}` : `Tối đa: ${activeItem.current_stock}`}
              </p>
            )}
          </div>

          {mode === "retail_sale" || mode === "contract_addon_sale" ? (
            <CurrencyInput
              label="Giá bán"
              value={saleUnitPrice}
              onChange={setSaleUnitPrice}
              emptyWhenZero
            />
          ) : (
            <div>
              <label className="label-base">Giá vốn TB</label>
              <Input
                value={formatVnd(activeItem?.average_unit_price || 0)}
                readOnly
                className="text-right font-semibold"
              />
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border bg-bg-base px-3 py-2.5">
          <p className="text-caption font-semibold uppercase text-text-muted">Ảnh hưởng báo cáo</p>
          {isCredit ? (
            <p className="mt-1 text-body-sm text-text-secondary">
              Bán {formatVnd(retailTotal)} · Thu lúc giao {formatVnd(receivedValue ?? 0)} · <strong>Còn nợ {formatVnd(Math.max(0, retailTotal - (receivedValue ?? 0)))}</strong>.
              {receivedValue === 0 && " Không tạo phiếu thu."}
            </p>
          ) : mode === "retail_sale" ? (
            <p className="mt-1 text-body-sm text-text-secondary">
              Ghi phiếu thu {formatVnd(retailTotal)} và xuất tồn theo giá vốn.
            </p>
          ) : mode === "contract_addon_sale" ? (
            <p className="mt-1 text-body-sm text-text-secondary">
              Tăng phát sinh HĐ {formatVnd(retailTotal)}, ghi phiếu thu HĐ và xuất tồn theo giá vốn.
            </p>
          ) : mode === "contract_fulfillment" ? (
            <p className="mt-1 text-body-sm text-text-secondary">
              Chỉ ghi xuất tồn/giá vốn cho hợp đồng, không tạo doanh thu mới.
            </p>
          ) : (
            <p className="mt-1 text-body-sm text-text-secondary">
              Chỉ ghi xuất tồn nội bộ/hao hụt, không tạo doanh thu.
            </p>
          )}
        </div>

        <div>
          <label className="label-base">Ghi chú</label>
          <Textarea
            className="min-h-16"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Ghi chú thêm..."
          />
        </div>
      </form>
    </UnifiedModal>
  );
}
