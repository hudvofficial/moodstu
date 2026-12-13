import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, FileSpreadsheet } from "lucide-react";
import { z } from "zod";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { fetchInventoryCredit } from "@/app/actions/inventory-credit-actions";
import { creditFilters, creditPath, creditVisible } from "@/lib/inventory-credit";
import { CreditFilterBar, CreditGroupsTable, CreditStatsBar } from "./credit-sales-controls";
import { CreditSalesDetail } from "./credit-sales-detail";

export async function CreditSalesPage({
  searchParams,
  path = creditPath,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  path?: string;
}) {
  if (!creditVisible) notFound();
  const params = await searchParams;
  const str = (key: string) => (typeof params[key] === "string" ? params[key] : undefined);
  const customer = z.uuid().safeParse(str("customer")).data ?? null;
  const saleId = z.uuid().safeParse(str("sale")).data ?? null;
  const receipt = z.uuid().safeParse(str("receipt")).data ?? null;
  const filter =
    z.enum(creditFilters).safeParse(str("filter")).data ?? (customer || saleId || receipt ? "all" : "active");
  const search = str("q")?.trim().slice(0, 100) ?? "";
  const page = z.coerce.number().int().min(1).max(10000).safeParse(str("page")).data ?? 1;
  const from = z.iso.date().safeParse(str("from")).data ?? null;
  const to = z.iso.date().safeParse(str("to")).data ?? null;

  const result = await fetchInventoryCredit({ customer, filter, search, from, to, page, sale: saleId, receipt });
  if (!result.success) {
    return (
      <main className="main-container">
        <div className="card-base p-6 text-center">
          <p role="alert" className="error-text">
            {result.error}
          </p>
        </div>
      </main>
    );
  }

  const { view, canAdjust } = result.data;
  const account = customer || saleId || receipt ? view.groups[0] : null;
  const selectedCustomer = customer ?? account?.id ?? null;
  const isInventoryRoute = path === creditPath;
  const backHref = isInventoryRoute ? "/inventory" : "/finance/debts";

  const href = (extra: Record<string, string>) =>
    `${path}?${new URLSearchParams({
      ...(customer ? { customer } : {}),
      filter,
      ...(search ? { q: search } : {}),
      ...(from && to ? { from, to } : {}),
      ...(receipt ? { receipt } : {}),
      ...extra,
    })}`;

  const count = selectedCustomer ? view.sales.length : view.groups.length;
  const hasActiveFilter = Boolean(search) || filter !== "active";

  const breadcrumbItems = isInventoryRoute
    ? [
        { label: "Vật tư", href: "/inventory" },
        ...(selectedCustomer
          ? [{ label: "Công nợ bán thiệp", href: path }, { label: account?.name ?? "Đối tác đặt thiệp" }]
          : [{ label: "Công nợ bán thiệp" }]),
      ]
    : [
        { label: "Tài chính", href: "/finance" },
        { label: "Công nợ", href: "/finance/debts" },
        ...(selectedCustomer
          ? [{ label: "Công nợ bán thiệp", href: path }, { label: account?.name ?? "Đối tác đặt thiệp" }]
          : [{ label: "Công nợ bán thiệp" }]),
      ];

  return (
    <main className="main-container gap-4!">
      {/* ── Breadcrumb + Context Action ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Breadcrumb items={breadcrumbItems} />
        <p className="hidden sm:block text-caption text-text-muted">
          Theo dõi theo đối tác đặt thiệp · Phiếu thu chỉ ghi tiền thực nhận
        </p>
      </div>

      {/* ── Unified StatsBar + Quick Action (matching /inventory & /finance/debts) ── */}
      <div className="flex items-center justify-between gap-4 rounded-xl bg-bg-card px-5 py-3 shadow-xs">
        <CreditStatsBar
          totals={view.totals}
          activeFilter={filter}
          path={path}
          customer={customer}
          search={search}
        />

        <div className="hidden lg:flex items-center gap-2 shrink-0">
          {selectedCustomer ? (
            <Link
              href={saleId || receipt ? `${path}?customer=${selectedCustomer}&filter=all` : path}
              className="btn-secondary inline-flex h-10 items-center gap-2 whitespace-nowrap px-3.5 text-sm font-medium"
            >
              {saleId || receipt ? (
                <>
                  <FileSpreadsheet className="h-4 w-4 text-primary" />
                  <span>Mở bảng kê đối tác</span>
                </>
              ) : (
                <>
                  <ArrowLeft className="h-4 w-4" />
                  <span>Tất cả đối tác</span>
                </>
              )}
            </Link>
          ) : (
            <Link
              href={backHref}
              className="btn-secondary inline-flex h-10 items-center gap-2 whitespace-nowrap px-3.5 text-sm font-medium"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{isInventoryRoute ? "Về Kho vật tư" : "Về Công nợ"}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Mobile back-to-list / statement shortcut when viewing a customer */}
      {selectedCustomer && (
        <div className="flex lg:hidden">
          <Link
            href={saleId || receipt ? `${path}?customer=${selectedCustomer}&filter=all` : path}
            className="btn-secondary inline-flex h-10 items-center gap-2 px-3.5 text-sm font-medium"
          >
            {saleId || receipt ? (
              <>
                <FileSpreadsheet className="h-4 w-4 text-primary" />
                <span>Mở bảng kê đối tác</span>
              </>
            ) : (
              <>
                <ArrowLeft className="h-4 w-4" />
                <span>Tất cả đối tác</span>
              </>
            )}
          </Link>
        </div>
      )}

      {/* ── Filter Bar (TabsFilter + compact search / statement dates) ── */}
      <CreditFilterBar
        key={`${customer ?? "list"}:${filter}:${search}:${from ?? ""}:${to ?? ""}`}
        path={path}
        customer={customer}
        filter={filter}
        search={search}
        from={from}
        to={to}
        today={view.today}
        receipt={receipt}
      />

      {/* ── Content ── */}
      {selectedCustomer ? (
        <CreditSalesDetail
          key={`${selectedCustomer}:${filter}:${page}:${saleId}`}
          customer={selectedCustomer}
          name={account?.name ?? "Đối tác đặt thiệp"}
          phone={account?.phone ?? null}
          today={view.today}
          canAdjust={canAdjust}
          sales={view.sales.slice(0, 20)}
          period={view.period}
          from={from}
          to={to}
        />
      ) : (
        <CreditGroupsTable
          groups={view.groups.slice(0, 20)}
          path={path}
          hasActiveFilter={hasActiveFilter}
          backHref={backHref}
        />
      )}

      {/* ── Pagination ── */}
      {(page > 1 || count > 20) && (
        <nav aria-label="Trang công nợ" className="flex items-center justify-center gap-3 pt-2">
          {page > 1 ? (
            <Link
              href={href({ page: String(page - 1) })}
              className="btn-secondary inline-flex h-9 items-center gap-1 px-3 text-sm font-medium"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Trang trước</span>
            </Link>
          ) : (
            <span className="inline-flex h-9 items-center gap-1 rounded-lg border border-border/50 px-3 text-sm text-text-muted opacity-50">
              <ChevronLeft className="h-4 w-4" />
              <span>Trang trước</span>
            </span>
          )}
          <span className="text-sm font-medium text-text-secondary tabular-nums">Trang {page}</span>
          {count > 20 && page < 10000 ? (
            <Link
              href={href({ page: String(page + 1) })}
              className="btn-secondary inline-flex h-9 items-center gap-1 px-3 text-sm font-medium"
            >
              <span>Trang sau</span>
              <ChevronRight className="h-4 w-4" />
            </Link>
          ) : (
            <span className="inline-flex h-9 items-center gap-1 rounded-lg border border-border/50 px-3 text-sm text-text-muted opacity-50">
              <span>Trang sau</span>
              <ChevronRight className="h-4 w-4" />
            </span>
          )}
        </nav>
      )}
    </main>
  );
}
