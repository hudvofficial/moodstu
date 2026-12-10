"use client";

import { useId, useState, type FormEvent } from "react";
import useSWR from "swr";
import { linkLabServiceSku } from "@/app/actions/lab-mutations";
import { getPrintProducts } from "@/app/actions/lab-queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { filterPrintProducts } from "@/lib/printing/lab-pricing";
import { formatVnd } from "@/lib/utils";
import type { LabProductPrice } from "@/types/printing";

export function useSkuCatalog(enabled: boolean) {
  return useSWR(enabled ? "lab-sku-catalog" : null, async () => {
    const items = [];
    // ponytail: danh mục nhỏ, tìm tại chỗ; chuyển sang tìm server khi catalog lớn.
    for (let page = 1; ; page++) {
      const result = await getPrintProducts({ page, pageSize: 200 });
      if (!result.success) throw new Error(result.error);
      items.push(...result.data.items);
      if (items.length >= result.data.total || result.data.items.length < result.data.pageSize) return items;
    }
  }, { shouldRetryOnError: false });
}

export default function LabSkuLinkEditor({ row, onCancel, onSaved, onSaving }: {
  row: LabProductPrice;
  onCancel: () => void;
  onSaved: () => Promise<void>;
  onSaving: (saving: boolean) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [selection, setSelection] = useState<{ id: string; version: string | null }>();
  const [draft, setDraft] = useState({ sku: "", name: row.itemName, specification: "", unit: "", price: "" });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const { data, error, mutate } = useSkuCatalog(true);
  const products = filterPrintProducts(data ?? [], query);
  const selected = products.find((product) => product.id === selection?.id && (product.updated_at ?? null) === selection.version);
  const product = mode === "new"
    ? { mode, sku: draft.sku, name: draft.name, specification: draft.specification, unit: draft.unit, default_selling_price: Number(draft.price) }
    : selected && { mode, id: selected.id, updated_at: selected.updated_at ?? null };
  const canSave = mode === "new"
    ? draft.sku.trim() && draft.name.trim() && draft.specification.trim() && draft.unit.trim() && /^\d{1,13}$/.test(draft.price)
    : selected && !error;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave || !product || saving) return;
    setSaving(true);
    onSaving(true);
    setSaveError("");
    try {
      const result = await linkLabServiceSku({ lab_id: row.labId, service_id: row.labServiceId, expected_updated_at: row.updatedAt, product });
      if (!result.success) {
        setSaveError(result.error);
        if (result.error.includes("SKU")) {
          setSelection(undefined);
          void mutate().catch(() => {});
        }
        return;
      }
      void mutate().catch(() => {});
      await onSaved();
    } catch {
      setSaveError("Chưa xác nhận được kết quả lưu. Hãy tải lại bảng giá trước khi thử lại.");
    } finally {
      setSaving(false);
      onSaving(false);
    }
  };

  return (
    <form onSubmit={save} aria-label={`Gắn SKU cho ${row.itemName}`} className="mt-3 space-y-3 border-t border-border pt-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" aria-pressed={mode === "existing"} disabled={saving} variant={mode === "existing" ? "primary" : "outline"} onClick={() => { setMode("existing"); setSaveError(""); }}>Chọn SKU có sẵn</Button>
        <Button type="button" size="sm" aria-pressed={mode === "new"} disabled={saving} variant={mode === "new" ? "primary" : "outline"} onClick={() => { setMode("new"); setSaveError(""); }}>Tạo SKU mới</Button>
      </div>
      {mode === "existing" ? (
        <div className="space-y-2">
          <Input autoFocus aria-label="Tìm SKU, tên hoặc quy cách" placeholder="Tìm SKU, tên hoặc quy cách" type="search" value={query} disabled={saving} onChange={(event) => { setQuery(event.target.value); setSelection(undefined); }} />
          {error ? (
            <div role="alert"><p>Không tải được danh mục SKU.</p><Button type="button" size="sm" variant="ghost" onClick={() => void mutate().catch(() => {})}>Tải lại danh mục</Button></div>
          ) : !data ? <p role="status">Đang tải SKU…</p>
            : products.length === 0 ? <p role="status">Không có SKU phù hợp.</p>
            : <div role="group" aria-label="Chọn SKU" className="max-h-52 space-y-1 overflow-y-auto">
              {products.map((sku) => (
                <Button key={sku.id} unstyled type="button" aria-pressed={selected?.id === sku.id} disabled={saving} onClick={() => setSelection({ id: sku.id, version: sku.updated_at ?? null })} className="block min-h-11 w-full rounded-lg border border-border p-2 text-left hover:bg-surface aria-pressed:border-primary aria-pressed:bg-surface">
                  <span className="block font-semibold wrap-anywhere">{sku.sku} · {sku.name}</span>
                  <span className="block text-body-sm text-text-secondary wrap-anywhere">{[sku.specification, sku.unit].filter(Boolean).join(" · ")}</span>
                </Button>
              ))}
            </div>}
          {selected && <p role="status" className="text-body-sm">Giá mặc định: <strong>{formatVnd(selected.default_selling_price)}{selected.unit ? ` / ${selected.unit}` : ""}</strong></p>}
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {([ ["sku", "Mã SKU", "LUA-13X18", 64], ["name", "Tên sản phẩm", "Ảnh lụa", 255], ["specification", "Quy cách", "13 × 18 cm", 128], ["unit", "Đơn vị bán", "tấm", 128], ["price", "Giá bán mặc định (VND)", "Nhập giá đã duyệt", 13] ] as const).map(([field, label, placeholder, maxLength]) => (
            <div key={field} className="min-w-0">
              <label htmlFor={`${id}-${field}`} className="label-base">{label}</label>
              <Input id={`${id}-${field}`} required maxLength={maxLength} inputMode={field === "price" ? "numeric" : undefined} pattern={field === "price" ? "[0-9]+" : undefined} placeholder={placeholder} value={draft[field]} onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} disabled={saving} />
            </div>
          ))}
          {draft.price === "0" && <p className="text-body-sm text-text-secondary">Giá bán sẽ là 0 đồng, không phải để trống.</p>}
        </div>
      )}
      {saveError && <p role="alert" className="text-body-sm text-error">{saveError}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={!canSave || saving}>{saving ? "Đang lưu…" : "Lưu"}</Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>Hủy</Button>
      </div>
    </form>
  );
}
