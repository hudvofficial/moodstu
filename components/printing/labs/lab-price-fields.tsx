"use client";

import { useId } from "react";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { parseVndInput } from "@/lib/printing/lab-pricing";

export function LabMoneyField({ label, value, onChange, disabled, autoFocus }: {
  label: string; value: string; onChange: (value: string) => void; disabled?: boolean; autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <CurrencyInput id={id} label={`${label} (VND)`} suffix="" className="pr-3" required autoFocus={autoFocus} value={value} onChange={onChange} parseInput={parseVndInput} placeholder="Nhập số tiền" disabled={disabled} />
      {parseVndInput(value) === 0 && <label className="flex min-h-11 items-center gap-2 text-body-sm"><Checkbox required className="focus-visible:ring-2 checked:bg-primary!" disabled={disabled} /> Xác nhận lưu {label.toLowerCase()} 0 đồng</label>}
    </div>
  );
}

export const emptySkuDraft = { sku: "", name: "", specification: "", unit: "", price: "" };

export function SkuFields({ draft, onChange, disabled }: {
  draft: typeof emptySkuDraft; onChange: (draft: typeof emptySkuDraft) => void; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {([["sku", "Mã SKU", "LUA-13X18", 64], ["name", "Tên sản phẩm", "Ảnh lụa", 255], ["specification", "Quy cách", "13 × 18 cm", 128], ["unit", "Đơn vị bán", "tấm", 128]] as const).map(([field, label, placeholder, maxLength]) => (
        <div key={field} className="min-w-0">
          <label htmlFor={`${id}-${field}`} className="label-base">{label}</label>
          <Input id={`${id}-${field}`} required maxLength={maxLength} placeholder={placeholder} value={draft[field]} disabled={disabled} onChange={(event) => onChange({ ...draft, [field]: event.target.value })} />
        </div>
      ))}
      <LabMoneyField label="Giá Studio bán khách" value={draft.price} disabled={disabled} onChange={(price) => onChange({ ...draft, price })} />
    </div>
  );
}
