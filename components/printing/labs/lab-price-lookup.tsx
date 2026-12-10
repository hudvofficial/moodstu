"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import useSWR from "swr";
import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectForm } from "@/components/ui/select/SelectForm";
import { TabsFilter } from "@/components/ui/tabs-filter";
import { EmptyState } from "@/components/ui/ux-states";
import { getLabProductPrices } from "@/app/actions/lab-queries";
import { createLabService, deleteLabService, updateLabService, updatePrintProductPrice, upsertPrintProduct } from "@/app/actions/lab-mutations";
import { filterLabPrices, filterPrintProducts, labSaleLabel, parseVndInput } from "@/lib/printing/lab-pricing";
import { toast } from "@/lib/toast-utils";
import { formatVnd } from "@/lib/utils";
import type { LabOption, LabProductPrice, PrintProduct } from "@/types/printing";
import { emptySkuDraft, LabMoneyField, SkuFields } from "./lab-price-fields";
import LabSkuLinkEditor, { useSkuCatalog } from "./lab-sku-link-editor";

const catalogEnabled = process.env.NEXT_PUBLIC_LAB_CATALOG !== "0";

type Result = { success: true } | { success: false; error: string };
type Save = (write: () => Promise<Result>, done: () => Promise<void>) => Promise<void>;

function useRowSave(onSaving: (saving: boolean) => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const save: Save = async (write, done) => {
    if (saving) return;
    setSaving(true);
    onSaving(true);
    setError("");
    try {
      const result = await write();
      if (!result.success) { setError(result.error); return; }
      await done();
    } catch {
      setError("Không xác nhận được kết quả. Hãy tải lại trước khi thử lại.");
    } finally {
      setSaving(false);
      onSaving(false);
    }
  };
  return { save, error, saving };
}

function ServiceForm({ row, labId, onCancel, onSaved, onSaving }: {
  row?: LabProductPrice; labId: string; onCancel: () => void; onSaved: () => Promise<void>; onSaving: (saving: boolean) => void;
}) {
  const id = useId();
  const [version] = useState(row?.updatedAt ?? null);
  const [name, setName] = useState(row?.itemName ?? "");
  const [cost, setCost] = useState(String(row?.costPrice ?? ""));
  const [sku, setSku] = useState("keep");
  const catalog = useSkuCatalog(catalogEnabled && !!row?.productId && row.sellingPriceOverride === null);
  const { save, saving, error } = useRowSave(onSaving);
  const amount = parseVndInput(cost);
  const chosen = catalog.data?.find((entry) => entry.id === sku);
  const validMapping = sku === "keep" || sku === "unlink" || (!catalog.error && !!chosen?.active && !!chosen.unit?.trim() && !!chosen.specification?.trim());

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (amount === undefined || !name.trim() || !validMapping) return;
    const values = { lab_id: labId, item_name: name, cost_price: amount };
    void save(() => row ? updateLabService({ ...values, id: row.labServiceId, expected_updated_at: version,
      ...(sku === "keep" ? {} : { product_id: sku === "unlink" ? null : sku }),
    }) : createLabService(values), onSaved);
  }

  return (
    <form aria-label={row ? `Sửa dịch vụ ${row.itemName}` : "Thêm dịch vụ Lab"} onSubmit={submit} className="space-y-2 rounded-lg border border-border p-3">
      <label htmlFor={id} className="label-base">Tên dịch vụ theo Lab</label>
      <Input id={id} value={name} disabled={saving} required maxLength={255} onChange={(event) => setName(event.target.value)} />
      <LabMoneyField label="Giá Lab thu" value={cost} onChange={setCost} disabled={saving} />
      {catalogEnabled && row?.productId && row.sellingPriceOverride === null && (
        <>
          <SelectForm label="SKU liên kết" value={sku} onChange={setSku} disabled={saving} options={[
            { value: "keep", label: `Giữ ${row.sku ?? "SKU hiện tại"}` },
            { value: "unlink", label: "Bỏ liên kết SKU" },
            ...(catalog.error ? [] : (catalog.data ?? []).filter((p) => p.active && p.id !== row.productId && p.unit?.trim() && p.specification?.trim()).map((p) => ({ value: p.id, label: `${p.sku} · ${p.name} · ${p.specification} / ${p.unit}` }))),
          ]} />
          {catalog.error && <p className="text-body-sm">Không tải được SKU thay thế.</p>}
          {chosen && <label key={`${sku}-${chosen.updated_at}`} className="flex min-h-11 items-center gap-2 text-body-sm"><Checkbox required className="focus-visible:ring-2 checked:bg-primary!" disabled={saving} /> Dịch vụ khớp quy cách, vật liệu, hoàn thiện; giá Lab thu tính theo {chosen.unit}.</label>}
          {sku === "unlink" && <p className="text-body-sm">Dịch vụ sẽ không có giá bán cho đến khi gắn lại SKU.</p>}
        </>
      )}
      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || amount === undefined || !name.trim() || !validMapping}>{saving ? "Đang lưu…" : "Lưu dịch vụ"}</Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>Hủy</Button>
      </div>
    </form>
  );
}

function ServiceRow({ row, editor, onEdit, disabled, onSaving, onSaved }: {
  row: LabProductPrice; editor?: "cost" | "sku"; onEdit: (mode?: "cost" | "sku") => void;
  disabled: boolean; onSaving: (saving: boolean) => void; onSaved: () => Promise<void>;
}) {
  const [deleteRow, setDeleteRow] = useState<LabProductPrice>();
  const { save, saving, error } = useRowSave(onSaving);
  return (
    <article className="space-y-3 rounded-xl border border-border bg-bg-card p-3">
      <div>
        <h3 className="text-body-sm font-semibold wrap-anywhere">{row.itemName}</h3>
        <p className="text-body-sm text-text-secondary wrap-anywhere">{row.sku ? [row.sku, row.specification, row.unit].filter(Boolean).join(" · ") : "Chưa gắn SKU"}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 text-body-sm wrap-anywhere">
        <p>Giá Lab thu <strong className="block tabular-nums">{row.costPrice === null ? "Chưa có giá Lab" : `${formatVnd(row.costPrice)}${row.unit ? ` / ${row.unit}` : ""}`}</strong></p>
        <p>Giá Studio bán khách <strong className="block tabular-nums">{labSaleLabel(row)}{row.effectiveSellingPrice !== null && row.unit ? ` / ${row.unit}` : ""}</strong></p>
      </div>
      {editor === "cost" ? <ServiceForm row={row} labId={row.labId} onCancel={() => onEdit()} onSaved={onSaved} onSaving={onSaving} />
        : editor === "sku" ? <LabSkuLinkEditor row={row} onCancel={() => onEdit()} onSaved={onSaved} onSaving={onSaving} />
        : <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => onEdit("cost")} disabled={disabled}>Sửa dịch vụ</Button>
            {catalogEnabled && !row.productId && row.sellingPriceOverride === null && <Button variant="outline" size="sm" onClick={() => onEdit("sku")} disabled={disabled}>Gắn SKU</Button>}
            <Button variant="ghost" size="sm" onClick={() => setDeleteRow(row)} disabled={disabled || row.sellingPriceOverride !== null}>Xóa dịch vụ</Button>
          </div>}
      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
      <ConfirmDialog isOpen={!!deleteRow} onClose={() => { if (!saving) setDeleteRow(undefined); }} onConfirm={() => {
        if (!deleteRow) return;
        void save(() => deleteLabService({ id: deleteRow.labServiceId, lab_id: deleteRow.labId, expected_updated_at: deleteRow.updatedAt }), onSaved);
        setDeleteRow(undefined);
      }} title="Xóa dịch vụ Lab" message={`Xóa ${deleteRow?.itemName ?? ""} khỏi bảng Lab? Không xóa SKU hay đơn đã tạo.`} confirmLabel="Xóa dịch vụ" />
    </article>
  );
}

function CatalogTab({ products, onSaved, onSaving }: { products: PrintProduct[]; onSaved: () => Promise<void>; onSaving: (saving: boolean) => void }) {
  const [draft, setDraft] = useState(emptySkuDraft);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<PrintProduct>();
  const [price, setPrice] = useState("");
  const { save, saving, error } = useRowSave(onSaving);
  const amount = parseVndInput(creating ? draft.price : price);
  const complete = !!(draft.sku.trim() && draft.name.trim() && draft.specification.trim() && draft.unit.trim());
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (amount === undefined || (creating && !complete) || (!creating && !editing)) return;
    const { sku, name, specification, unit } = draft;
    const target = editing;
    void save(() => target ? updatePrintProductPrice({ id: target.id, expected_updated_at: target.updated_at ?? null, default_selling_price: amount })
      : upsertPrintProduct({ sku, name, specification, unit, default_selling_price: amount }), async () => {
      setCreating(false); setEditing(undefined); setDraft(emptySkuDraft);
      await onSaved();
    });
  };

  const form = (
    <form aria-label={creating ? "Thêm SKU" : "Sửa giá bán SKU"} onSubmit={submit} className="space-y-2 rounded-lg border border-border p-3">
      {creating ? <SkuFields draft={draft} onChange={setDraft} disabled={saving} />
        : <LabMoneyField autoFocus label="Giá mới" value={price} onChange={setPrice} disabled={saving} />}
      {editing && <p className="text-body-sm text-text-secondary">Giá mới tính theo {editing.unit}, áp dụng tại mọi Lab dùng SKU này. Không đổi đơn đã tạo.</p>}
      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || amount === undefined || (creating && !complete)}>{saving ? "Đang lưu…" : creating ? "Lưu SKU" : "Lưu giá bán"}</Button>
        <Button type="button" variant="ghost" onClick={() => { setCreating(false); setEditing(undefined); }} disabled={saving}>Hủy</Button>
      </div>
    </form>
  );

  return (
    <div className="space-y-3">
      <p className="text-body-sm text-text-secondary">Một giá Studio bán khách cho mỗi SKU, dùng chung ở mọi Lab.</p>
      <div className="flex items-center gap-2">
        <Input type="search" aria-label="Tìm SKU" placeholder="Tìm mã, tên, quy cách" value={search} disabled={saving || !!editing} onChange={(event) => setSearch(event.target.value)} />
        <Button variant="outline" className="shrink-0" onClick={() => { setCreating(true); setEditing(undefined); }} disabled={saving}>Thêm SKU</Button>
      </div>
      {creating && form}
      {products.length === 0 && <p className="text-body-sm text-text-secondary">Chưa có SKU.</p>}
      {filterPrintProducts(products, search).map((product) => (
        <article key={product.id} className="space-y-2 rounded-xl border border-border bg-bg-card p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 wrap-anywhere">
              <h3 className="text-body-sm font-semibold">{product.sku} · {product.name}</h3>
              <p className="text-body-sm text-text-secondary">{product.specification || "Thiếu quy cách"}</p>
              <p className="text-body-sm">{!product.active ? "Ngừng bán" : !product.unit?.trim() || !product.specification?.trim() ? "Chưa có giá bán" : `Giá hiện tại: ${formatVnd(product.default_selling_price)} / ${product.unit}`}</p>
            </div>
            {editing?.id !== product.id && product.active && product.unit?.trim() && product.specification?.trim() && (
              <Button size="sm" variant="outline" disabled={saving} onClick={() => {
                setCreating(false); setEditing(product); setPrice(String(product.default_selling_price));
              }}>Sửa giá bán</Button>
            )}
          </div>
          {editing?.id === product.id && form}
        </article>
      ))}
    </div>
  );
}

export function LabPriceLookup({ isOpen, onClose, labs, initialLabId, onServicesSaved }: {
  isOpen: boolean; onClose: () => void; labs: LabOption[]; initialLabId?: string; onServicesSaved: () => Promise<void>;
}) {
  const [tab, setTab] = useState(initialLabId || !catalogEnabled ? "lookup" : "catalog");
  const [labId, setLabId] = useState(initialLabId ?? labs[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<{ id?: string; mode: "cost" | "sku" }>();
  const [saving, setSaving] = useState(false);
  const catalog = useSkuCatalog(isOpen && tab === "catalog");
  const [priceRevision, setPriceRevision] = useState(0);
  const { data, error, mutate } = useSWR(isOpen && labId && tab === "lookup" ? ["lab-manage-prices", labId, priceRevision] as const : null, async ([, id]) => {
    const result = await getLabProductPrices({ labId: id });
    if (!result.success) throw new Error(result.error);
    return result.data;
  }, { keepPreviousData: false, shouldRetryOnError: false });
  const rows = error ? [] : filterLabPrices(data ?? [], search);
  const loadPrices = () => mutate().catch(() => {});
  const savedService = async () => {
    toast("Đã lưu bảng giá dịch vụ", "success");
    setEditor(undefined);
    await Promise.all([loadPrices(), onServicesSaved().catch(() => {})]);
  };

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialLabId || !catalogEnabled ? "lookup" : "catalog");
    setLabId(initialLabId ?? labs[0]?.id ?? "");
    setSearch("");
    setEditor(undefined);
    // Không reset bộ lọc khi danh sách Lab được làm mới sau lưu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialLabId]);

  return (
    <Drawer isOpen={isOpen} onClose={() => { if (!saving) onClose(); }} title={tab === "catalog" ? "Danh mục SKU" : "Bảng giá dịch vụ"} size="lg">
      <div className="space-y-3">
        {catalogEnabled && <TabsFilter tabs={[{ value: "lookup", label: "Dịch vụ Lab" }, { value: "catalog", label: "Danh mục SKU" }]} activeTab={tab} onChange={(value) => { if (!saving) { setEditor(undefined); setTab(value); } }} />}
        {tab === "lookup" ? (
          <>
            <SelectForm label="Chọn Lab" disabled={saving} value={labId} onChange={(id) => { setEditor(undefined); setLabId(id); }} options={labs.map((lab) => ({ value: lab.id, label: lab.lab_name }))} />
            <p className="text-body-sm text-text-secondary">Giá Lab thu là chi phí Studio trả Lab. Đổi giá bán trong Danh mục SKU.</p>
            <div className="flex items-center gap-2">
              <Input type="search" aria-label="Tìm SKU hoặc dịch vụ" placeholder="Tìm SKU, kích thước hoặc dịch vụ" value={search} disabled={saving} onChange={(event) => { setEditor(undefined); setSearch(event.target.value); }} />
              <Button className="shrink-0" disabled={!labId || saving} onClick={() => setEditor({ mode: "cost" })}>Thêm dịch vụ</Button>
            </div>
            {editor && !editor.id && <ServiceForm labId={labId} onCancel={() => setEditor(undefined)} onSaved={async () => { setSearch(""); await savedService(); }} onSaving={setSaving} />}
            {!labId ? <p>Chọn Lab để xem bảng giá.</p>
              : error ? <EmptyState icon={PackageSearch} title="Không tải được bảng giá" description="Hãy thử tải lại." actionLabel="Thử lại" onAction={() => void loadPrices()} compact />
              : !data && <p role="status">Đang tải bảng giá…</p>}
            {data && !error && !rows.length && <p className="text-body-sm text-text-secondary">{search ? "Không tìm thấy dịch vụ phù hợp." : "Lab chưa có dịch vụ."}</p>}
            {rows.map((row) => <ServiceRow key={row.labServiceId} row={row} editor={editor?.id === row.labServiceId ? editor.mode : undefined}
              onEdit={(mode) => setEditor(mode ? { id: row.labServiceId, mode } : undefined)} disabled={saving} onSaving={setSaving} onSaved={savedService} />)}
          </>
        ) : catalog.error && !catalog.data ? (
          <EmptyState icon={PackageSearch} title="Không tải được danh mục SKU" description="Hãy thử tải lại." actionLabel="Thử lại" onAction={() => void catalog.mutate().catch(() => {})} compact />
        ) : !catalog.data ? <p role="status">Đang tải SKU…</p> : (
          <CatalogTab products={catalog.data} onSaving={setSaving} onSaved={async () => {
            toast("Đã lưu giá Studio bán khách", "success");
            setPriceRevision((revision) => revision + 1);
            await catalog.mutate().catch(() => {});
          }} />
        )}
      </div>
    </Drawer>
  );
}

export default LabPriceLookup;
