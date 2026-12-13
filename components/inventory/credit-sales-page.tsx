import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CreditFilterSelect } from "./credit-sales-detail";
import { fetchInventoryCredit } from "@/app/actions/inventory-credit-actions";
import { creditFilters, creditPath, creditVisible } from "@/lib/inventory-credit";
import { formatVnd } from "@/lib/utils";
import { CreditSalesDetail } from "./credit-sales-detail";

export async function CreditSalesPage({ searchParams, path = creditPath }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  path?: string;
}) {
  if (!creditVisible) notFound();
  const params = await searchParams;
  const str = (key: string) => typeof params[key] === "string" ? params[key] : undefined;
  const customer = z.uuid().safeParse(str("customer")).data ?? null;
  const saleId = z.uuid().safeParse(str("sale")).data ?? null;
  const receipt = z.uuid().safeParse(str("receipt")).data ?? null;
  const filter = z.enum(creditFilters).safeParse(str("filter")).data ?? (customer || saleId || receipt ? "all" : "active");
  const search = str("q")?.trim().slice(0, 100) ?? "";
  const page = z.coerce.number().int().min(1).max(10000).safeParse(str("page")).data ?? 1;
  const from = z.iso.date().safeParse(str("from")).data ?? null;
  const to = z.iso.date().safeParse(str("to")).data ?? null;
  const result = await fetchInventoryCredit({ customer, filter, search, from, to, page, sale: saleId, receipt });
  if (!result.success) return <main className="main-container"><p role="alert">{result.error}</p></main>;
  const { view, canAdjust } = result.data;
  const account = customer || saleId || receipt ? view.groups[0] : null;
  const selectedCustomer = customer ?? account?.id ?? null;
  const href = (extra: Record<string, string>) => `${path}?${new URLSearchParams({
    ...(customer ? { customer } : {}), filter, ...(search ? { q: search } : {}),
    ...(from && to ? { from, to } : {}), ...(receipt ? { receipt } : {}), ...extra,
  })}`;
  const count = selectedCustomer ? view.sales.length : view.groups.length;
  return (
    <main className="main-container space-y-4">
      <div>
        <Link href={path === creditPath ? "/inventory" : "/finance/debts"} className="inline-flex min-h-11 items-center underline">Quay lại</Link>
        <h1 className="text-h2">Công nợ bán thiệp</h1>
        <p className="text-text-secondary">Theo đối tác đặt thiệp. Phiếu thu chỉ ghi tiền thực nhận.</p>
      </div>
      <div className="card-base p-4 flex flex-wrap items-center gap-x-7 gap-y-2">
        <span>Phải thu <strong>{formatVnd(view.totals.remaining)}</strong></span>
        <span>Quá hạn <strong>{formatVnd(view.totals.overdue)}</strong></span>
        <span>Cần hoàn <strong>{formatVnd(view.totals.to_refund)}</strong></span>
        <Link className="inline-flex min-h-11 items-center underline" href={`${path}?filter=alerts`}>{view.totals.alerts} đơn cần nhắc</Link>
      </div>
      {selectedCustomer && <Link href={saleId || receipt ? `${path}?customer=${selectedCustomer}&filter=all` : path} className="inline-flex min-h-11 items-center underline">{saleId || receipt ? "Mở bảng kê đối tác" : "Tất cả đối tác"}</Link>}
      <form action={path} className="card-base p-4 flex flex-wrap items-end gap-3">
        {customer ? <Input unstyled type="hidden" name="customer" value={customer} /> : <label className="grid gap-1 min-w-0 w-full sm:w-auto sm:flex-1">
          Tìm đối tác hoặc mã đơn<Input unstyled className="input-base w-full" type="search" name="q" defaultValue={search} maxLength={100} />
        </label>}
        <CreditFilterSelect key={filter} filter={filter} />
        {customer && <>
          <label className="grid gap-1">Bảng kê từ ngày<Input unstyled type="date" name="from" defaultValue={from ?? ""} max={view.today} /></label>
          <label className="grid gap-1">Đến ngày<Input unstyled type="date" name="to" defaultValue={to ?? ""} max={view.today} /></label>
        </>}
        <Button className="min-h-11" type="submit">Áp dụng</Button>
      </form>
      {selectedCustomer ? <CreditSalesDetail key={`${selectedCustomer}:${filter}:${page}:${saleId}`} customer={selectedCustomer} name={account?.name ?? "Đối tác đặt thiệp"}
        phone={account?.phone ?? null} today={view.today} canAdjust={canAdjust} sales={view.sales.slice(0, 20)}
        period={view.period} from={from} to={to} /> : (
        <div className="grid gap-2">
          {view.groups.slice(0, 20).map(group => <Link href={`${path}?customer=${group.id}&filter=all`} key={group.id} className="card-base p-4 flex min-h-11 flex-wrap items-baseline justify-between gap-2">
            <span><strong>{group.name}</strong>{group.phone && ` · ${group.phone}`}</span>
            <span>Còn nợ <strong>{formatVnd(group.remaining)}</strong>{group.overdue > 0 && ` · Quá hạn ${formatVnd(group.overdue)}`}{group.to_refund > 0 && ` · Cần hoàn ${formatVnd(group.to_refund)}`}</span>
          </Link>)}
          {!view.groups.length && <p>Không có đối tác khớp bộ lọc.</p>}
        </div>
      )}
      {(page > 1 || count > 20) && <nav aria-label="Trang công nợ" className="flex items-center gap-4">
        {page > 1 && <Link className="inline-flex min-h-11 items-center underline" href={href({ page: String(page - 1) })}>Trang trước</Link>}
        <span>Trang {page}</span>
        {count > 20 && page < 10000 && <Link className="inline-flex min-h-11 items-center underline" href={href({ page: String(page + 1) })}>Trang sau</Link>}
      </nav>}
    </main>
  );
}
