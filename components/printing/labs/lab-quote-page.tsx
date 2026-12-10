"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import useSWR, { SWRConfig } from "swr";
import { ArrowLeft, Search, X } from "lucide-react";
import { getLabProductPrices } from "@/app/actions/lab-queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectForm } from "@/components/ui/select/SelectForm";
import { useSetHeaderSlots } from "@/contexts/header-slots-context";
import { filterLabPrices, labSaleLabel } from "@/lib/printing/lab-pricing";
import { formatVnd } from "@/lib/utils";
import type { LabOption, LabProductPrice } from "@/types/printing";

const manageHref = "/printing/labs";
// Cache chỉ sống trong một lần mở bảng giá, không mang giá cũ từ màn quản lý.
const quoteCache = { provider: () => new Map() };

function QuoteRow({ row }: { row: LabProductPrice }) {
  const canQuote = row.effectiveSellingPrice !== null;
  const name = row.productName ?? row.itemName;

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] gap-x-3 gap-y-1 px-3 py-3 sm:px-4">
      <div className="min-w-0 wrap-anywhere">
        <h3 className="text-base font-semibold text-text-primary">{row.specification || name}</h3>
        {row.specification && row.specification !== name && (
          <p className="text-body-sm text-text-secondary">{name}</p>
        )}
      </div>
      <div className="max-w-40 text-right wrap-anywhere sm:max-w-56">
        <p className="text-caption text-text-secondary">Giá Studio bán khách</p>
        <p data-testid={canQuote ? "lab-sale-price" : undefined} className="text-base font-bold tabular-nums text-text-primary">
          {labSaleLabel(row)}
        </p>
        {canQuote && row.unit && <p className="text-caption text-text-secondary">/ {row.unit}</p>}
      </div>
      <div className="col-span-2 flex flex-wrap items-baseline justify-between gap-x-3 text-caption text-text-secondary wrap-anywhere">
        <span>Giá Lab thu <strong className="font-semibold tabular-nums text-text-primary">{row.costPrice === null ? "Chưa có giá Lab" : formatVnd(row.costPrice)}</strong>{row.costPrice !== null && row.unit ? ` / ${row.unit}` : ""}</span>
        {canQuote && row.margin !== null && <span>Chênh lệch <strong className="font-semibold tabular-nums text-text-primary">{formatVnd(row.margin)}</strong></span>}
      </div>
    </li>
  );
}

type Props = {
  labs: LabOption[];
  firstPrices?: Awaited<ReturnType<typeof getLabProductPrices>>;
};

export default function LabQuotePage(props: Props) {
  return <SWRConfig value={quoteCache}><LabQuoteContent {...props} /></SWRConfig>;
}

function LabQuoteContent({ labs, firstPrices }: Props) {
  const [selectedLab, setSelectedLab] = useState<string>();
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const setHeaderSlots = useSetHeaderSlots();
  useEffect(() => {
    setHeaderSlots({
      titleOverride: "Tra giá in",
      hideSearch: true,
      leftSlot: (
        <Link href="/printing" className="btn-icon size-11 lg:hidden" aria-label="Quay lại Xưởng in">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
      ),
    });
    return () => setHeaderSlots({});
  }, [setHeaderSlots]);

  const firstLab = labs[0];
  const lab = labs.find((option) => option.id === selectedLab) ?? firstLab;
  const initialRows = lab?.id === firstLab?.id && firstPrices?.success ? firstPrices.data : undefined;
  // ponytail: một danh sách giá/Lab, lọc tại chỗ; phân trang server nếu catalog vượt giới hạn API.
  const { data, error, isValidating, mutate } = useSWR(
    lab ? ["lab-quote-prices", lab.id] as const : null,
    async ([, labId]) => {
      const result = await getLabProductPrices({ labId });
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    {
      fallbackData: initialRows,
      revalidateOnMount: !initialRows,
      keepPreviousData: false,
      shouldRetryOnError: false,
    },
  );
  // Không cho báo giá từ cache nếu lần làm mới gần nhất đã thất bại.
  const failed = error || (!data && firstPrices?.success === false && lab?.id === firstLab?.id);
  const rows = data && !failed ? filterLabPrices(data, search) : [];
  const clearSearch = () => {
    setSearch("");
    searchRef.current?.focus();
  };

  return (
    <section className="main-container mx-auto max-w-4xl gap-3!" aria-label="Tra giá in">
      <h2 className="hidden text-h2 lg:block">Tra giá in</h2>
      <div className="grid items-center gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
          <Input
            ref={searchRef}
            type="search"
            aria-label="Tìm kích thước, sản phẩm hoặc SKU"
            placeholder="Tìm kích thước, ví dụ 13 × 18"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-h-11 border border-border bg-bg-card pl-9 pr-12 text-base placeholder:text-text-secondary [&::-webkit-search-cancel-button]:hidden"
          />
          {search && (
            <Button unstyled className="btn-icon absolute right-0 top-1/2 size-11 -translate-y-1/2" onClick={clearSearch} aria-label="Xóa tìm kiếm">
              <X className="size-4" aria-hidden />
            </Button>
          )}
        </div>
        {labs.length > 1 ? (
          <SelectForm label="Xưởng in" value={lab?.id ?? ""} onChange={setSelectedLab}
            options={labs.map((option) => ({ value: option.id, label: option.lab_name }))} />
        ) : lab ? <p className="min-w-0 wrap-anywhere text-body-sm text-text-secondary">Xưởng in: <strong>{lab.lab_name}</strong></p> : null}
      </div>
      <div className="flex items-center justify-between gap-3 border-b border-border">
        <p role="status" className="text-caption text-text-secondary">
          {data && !failed && `${rows.length} ${search.trim() ? "kết quả" : "dòng giá"}`}
        </p>
        <Link href={manageHref} className="inline-flex min-h-11 shrink-0 items-center text-body-sm font-semibold text-primary underline-offset-4 hover:underline">Quản lý Lab</Link>
      </div>
      {!lab ? (
        <p className="rounded-xl border border-border bg-bg-card p-4 text-body-sm">Chưa có xưởng in đang hoạt động.</p>
      ) : failed ? (
        <div role="alert" className="rounded-xl border border-border bg-bg-card p-4 text-body-sm">
          <p>Không tải được bảng giá của xưởng này.</p>
          <Button variant="outline" className="mt-2" disabled={isValidating} onClick={() => void mutate().catch(() => {})}>
            {isValidating ? "Đang thử lại…" : "Thử lại"}
          </Button>
        </div>
      ) : !data ? (
        <p role="status" className="p-4 text-body-sm text-text-secondary">Đang tải bảng giá…</p>
      ) : rows.length ? (
        <ul aria-label="Bảng giá in" className="divide-y divide-border rounded-xl border border-border bg-bg-card">
          {rows.map((row) => <QuoteRow key={row.labServiceId} row={row} />)}
        </ul>
      ) : (
        <div className="rounded-xl border border-border bg-bg-card p-4 text-body-sm">
          <p>{data.length ? "Không tìm thấy kích thước hoặc sản phẩm phù hợp." : "Xưởng này chưa có bảng giá."}</p>
          {data.length > 0 && <Button variant="ghost" onClick={clearSearch}>Xóa tìm kiếm</Button>}
        </div>
      )}
    </section>
  );
}
