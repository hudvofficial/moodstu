"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import useSWR from "swr";
import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectForm } from "@/components/ui/select/SelectForm";
import { TabsFilter } from "@/components/ui/tabs-filter";
import { TableWrapper, THead, TBody, TH, TD, TR } from "@/components/ui/table";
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
      <LabMoneyField autoFocus={!!row} label="Giá Lab thu" value={cost} onChange={setCost} disabled={saving} />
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

function ServiceRow({ row, editor, onEdit, onDelete, disabled, onSaving, onSaved }: {
  row: LabProductPrice; editor?: "cost" | "sku"; onEdit: (mode?: "cost" | "sku") => void; onDelete: () => void;
  disabled: boolean; onSaving: (saving: boolean) => void; onSaved: () => Promise<void>;
}) {
  const cost = row.costPrice === null ? "Chưa có giá Lab" : `${formatVnd(row.costPrice)}${row.unit ? ` / ${row.unit}` : ""}`;
  const sale = `${labSaleLabel(row)}${row.effectiveSellingPrice !== null && row.unit ? ` / ${row.unit}` : ""}`;
  const service = (
    <>
      <h3 className="text-body-sm font-semibold wrap-anywhere">{row.itemName}</h3>
      <p className="text-body-sm text-text-secondary wrap-anywhere">{row.sku ? [...new Set([row.sku !== row.itemName && row.sku, row.specification, row.unit].filter(Boolean))].join(" · ") : "Chưa gắn SKU"}</p>
    </>
  );
  const form = editor === "cost" ? <ServiceForm row={row} labId={row.labId} onCancel={() => onEdit()} onSaved={onSaved} onSaving={onSaving} />
    : editor === "sku" ? <LabSkuLinkEditor row={row} onCancel={() => onEdit()} onSaved={onSaved} onSaving={onSaving} /> : null;
  const editTrigger = useRef<HTMLButtonElement>(null);
  const skuTrigger = useRef<HTMLButtonElement>(null);
  const previousEditor = useRef<typeof editor>(undefined);
  useEffect(() => {
    if (editor) previousEditor.current = editor;
    else if (!disabled && previousEditor.current) {
      const target = previousEditor.current === "sku" ? skuTrigger.current ?? editTrigger.current : editTrigger.current;
      if (document.activeElement === document.body) target?.focus({ preventScroll: true });
      previousEditor.current = undefined;
    }
  }, [disabled, editor]);
  const actions = !editor && (
    <div className="flex flex-wrap gap-2 lg:grid lg:grid-cols-[5.25rem_4.5rem_2.75rem] lg:justify-end lg:gap-1">
      <Button ref={editTrigger} variant="outline" size="sm" className="max-lg:min-h-11 lg:col-start-1 lg:row-start-1 lg:px-0 lg:whitespace-nowrap" onClick={() => onEdit("cost")} disabled={disabled}>Sửa giá Lab</Button>
      {catalogEnabled && !row.productId && row.sellingPriceOverride === null && <Button ref={skuTrigger} variant="outline" size="sm" className="max-lg:min-h-11 lg:col-start-2 lg:row-start-1 lg:px-0 lg:whitespace-nowrap" onClick={() => onEdit("sku")} disabled={disabled}>Gắn SKU</Button>}
      <Button variant="ghost" size="sm" className="max-lg:min-h-11 lg:col-start-3 lg:row-start-1 lg:px-0" aria-label={`Xóa dịch vụ ${row.itemName}`} onClick={onDelete} disabled={disabled || row.sellingPriceOverride !== null}>Xóa</Button>
    </div>
  );
  return (
    <TBody className="max-lg:block max-lg:overflow-hidden max-lg:rounded-xl max-lg:border max-lg:border-border max-lg:bg-bg-card lg:[&:nth-of-type(even)]:bg-bg-base/40">
      <TR className="max-lg:grid max-lg:h-auto max-lg:grid-cols-2 max-lg:gap-3 max-lg:p-3 lg:scroll-mt-10 lg:border-b lg:border-border" data-testid="lab-service-row">
        <TD className="whitespace-normal py-1.5 max-lg:col-span-2 max-lg:block max-lg:p-0">{service}</TD>
        <TD className="whitespace-normal wrap-anywhere lg:text-right max-lg:block max-lg:p-0">
          <span className="block lg:hidden">Giá Lab thu</span>
          <strong className="tabular-nums">{cost}</strong>
        </TD>
        <TD className="whitespace-normal wrap-anywhere lg:text-right max-lg:block max-lg:p-0">
          <span className="block lg:hidden">Giá Studio bán khách</span>
          <strong className="tabular-nums">{sale}</strong>
        </TD>
        <TD className={actions ? "max-lg:col-span-2 max-lg:block max-lg:p-0" : "max-lg:hidden"}>{actions}</TD>
      </TR>
      {form && <TR className="h-auto max-lg:block"><TD colSpan={4} className="whitespace-normal p-3 max-lg:block max-lg:pt-0">{form}</TD></TR>}
    </TBody>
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
  const [deleteRow, setDeleteRow] = useState<LabProductPrice>();
  const deleteTrigger = useRef<HTMLElement | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const tableScroll = useRef<HTMLDivElement>(null);
  const scrollAfterSave = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!editor && tableScroll.current && scrollAfterSave.current !== undefined) {
      tableScroll.current.scrollTop = scrollAfterSave.current;
      scrollAfterSave.current = undefined;
    }
  }, [editor]);
  const removal = useRowSave(setSaving);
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
    if (editor?.id) scrollAfterSave.current = tableScroll.current?.scrollTop;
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

  useEffect(() => {
    if (!deleteRow) return;
    const cancel = document.querySelector<HTMLButtonElement>('[role="dialog"][aria-label="Xóa dịch vụ Lab"] [data-testid="confirm-dialog-cancel"]');
    cancel?.focus();
  }, [deleteRow]);

  const serviceRows = rows.map((row) => (
    <ServiceRow key={row.labServiceId} row={row}
      editor={editor?.id === row.labServiceId ? editor.mode : undefined}
      onEdit={(mode) => setEditor(mode ? { id: row.labServiceId, mode } : undefined)}
      onDelete={() => {
        deleteTrigger.current = document.activeElement as HTMLElement | null;
        setDeleteRow(row);
      }} disabled={saving} onSaving={setSaving} onSaved={savedService} />
  ));

  return (
    <>
      <Drawer centeredOnDesktop isOpen={isOpen} suspended={!!deleteRow}
        onClose={() => { if (!saving && !deleteRow) onClose(); }} title={tab === "catalog" ? "Danh mục SKU" : "Bảng giá dịch vụ"} size="lg">
        <div className="space-y-3 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:space-y-2">
          <div className="space-y-3 lg:shrink-0 lg:space-y-2">
            {catalogEnabled && <TabsFilter tabs={[{ value: "lookup", label: "Dịch vụ Lab" }, { value: "catalog", label: "Danh mục SKU" }]} activeTab={tab} onChange={(value) => { if (!saving) { setEditor(undefined); setTab(value); } }} />}
            {tab === "lookup" && (
              <>
                <div className="space-y-3 lg:grid lg:grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)_auto] lg:items-end lg:gap-3 lg:space-y-0">
                  <SelectForm label="Chọn Lab" disabled={saving} value={labId} onChange={(id) => { setEditor(undefined); setLabId(id); }} options={labs.map((lab) => ({ value: lab.id, label: lab.lab_name }))} />
                  <div className="flex items-center gap-2 lg:contents">
                    <Input ref={searchInput} type="search" aria-label="Tìm SKU hoặc dịch vụ" placeholder="Tìm kích thước, SKU…" value={search} disabled={saving} onChange={(event) => {
                      setEditor(undefined);
                      setSearch(event.target.value);
                      if (tableScroll.current) tableScroll.current.scrollTop = 0;
                    }} />
                    <Button className="shrink-0" disabled={!labId || saving} onClick={() => setEditor({ mode: "cost" })}>Thêm dịch vụ</Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-body-sm text-text-secondary">
                  <p>Giá Studio bán khách được sửa trong Danh mục SKU.</p>
                  {data && !error && <p role="status">{search.trim() ? `${rows.length}/${data.length} dịch vụ` : `${data.length} dịch vụ`}</p>}
                </div>
                {removal.error && <p role="alert" className="text-body-sm text-error">{removal.error}</p>}
                {editor && !editor.id && <ServiceForm labId={labId} onCancel={() => setEditor(undefined)} onSaved={async () => { setSearch(""); await savedService(); }} onSaving={setSaving} />}
              </>
            )}
          </div>
          {tab === "lookup" ? (
            !labId ? <p>Chọn Lab để xem bảng giá.</p>
              : error ? <EmptyState icon={PackageSearch} title="Không tải được bảng giá" description="Hãy thử tải lại." actionLabel="Thử lại" onAction={() => void loadPrices()} compact />
              : !data ? <p role="status">Đang tải bảng giá…</p>
              : !rows.length ? <p className="text-body-sm text-text-secondary">{search ? "Không tìm thấy dịch vụ phù hợp." : "Lab chưa có dịch vụ."}</p>
              : (
                <TableWrapper scrollRef={tableScroll} containerClassName="lg:flex-1 max-lg:contents" className="table-fixed max-lg:block max-lg:space-y-3" showScrollbar>
                  <THead className="max-lg:hidden"><TR className="h-auto hover:bg-transparent">
                    <TH className="w-[35%] py-2">Dịch vụ / SKU</TH>
                    <TH className="w-[16%] py-2 text-right">Giá Lab thu</TH>
                    <TH className="w-[23%] py-2 text-right">Giá Studio bán khách</TH>
                    <TH className="w-[26%] py-2 text-right">Thao tác</TH>
                  </TR></THead>
                  {serviceRows}
                </TableWrapper>
              )
          ) : catalog.error && !catalog.data ? (
            <EmptyState icon={PackageSearch} title="Không tải được danh mục SKU" description="Hãy thử tải lại." actionLabel="Thử lại" onAction={() => void catalog.mutate().catch(() => {})} compact />
          ) : !catalog.data ? <p role="status">Đang tải SKU…</p> : (
            <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              <CatalogTab products={catalog.data} onSaving={setSaving} onSaved={async () => {
                toast("Đã lưu giá Studio bán khách", "success");
                setPriceRevision((revision) => revision + 1);
                await catalog.mutate().catch(() => {});
              }} />
            </div>
          )}
        </div>
      </Drawer>
      <ConfirmDialog isOpen={!!deleteRow} onClose={() => {
        if (saving) return;
        setDeleteRow(undefined);
        requestAnimationFrame(() => {
          if (deleteTrigger.current?.isConnected) deleteTrigger.current.focus({ preventScroll: true });
          else searchInput.current?.focus({ preventScroll: true });
        });
      }} onConfirm={async () => {
        if (!deleteRow || saving) return false;
        await removal.save(() => deleteLabService({ id: deleteRow.labServiceId, lab_id: deleteRow.labId, expected_updated_at: deleteRow.updatedAt }), savedService);
      }} title="Xóa dịch vụ Lab" message={`Xóa ${deleteRow?.itemName ?? ""} khỏi bảng Lab? Không xóa SKU hay đơn đã tạo.`} confirmLabel="Xóa dịch vụ" />
    </>
  );
}

export default LabPriceLookup;
