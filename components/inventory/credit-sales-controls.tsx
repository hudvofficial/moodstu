"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BellRing,
  Calendar,
  ChevronRight,
  Phone,
  ReceiptText,
  RotateCcw,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { StatsBar, type StatItem } from "@/components/ui/stats-bar";
import { TableWrapper, THead, TBody, TH, TD, TR } from "@/components/ui/table";
import { TabsFilter } from "@/components/ui/tabs-filter";
import {
  creditFilterLabels,
  creditFilters,
  type CreditFilter,
  type CreditGroup,
  type CreditView,
} from "@/lib/inventory-credit";
import { formatVnd } from "@/lib/utils";

const QUICK_TABS: { value: CreditFilter; label: string }[] = [
  { value: "active", label: "Còn nợ / cần hoàn" },
  { value: "alerts", label: "Cần nhắc" },
  { value: "overdue", label: "Quá hạn" },
  { value: "all", label: "Tất cả" },
];

function buildCreditHref(
  path: string,
  params: {
    customer?: string | null;
    filter: CreditFilter;
    search?: string;
    from?: string | null;
    to?: string | null;
    receipt?: string | null;
  },
) {
  const qs = new URLSearchParams();
  if (params.customer) qs.set("customer", params.customer);
  qs.set("filter", params.filter);
  if (params.search?.trim()) qs.set("q", params.search.trim());
  if (params.from && params.to) {
    qs.set("from", params.from);
    qs.set("to", params.to);
  }
  if (params.receipt) qs.set("receipt", params.receipt);
  return `${path}?${qs.toString()}`;
}

export function CreditStatsBar({
  totals,
  activeFilter,
  path,
  customer,
  search,
}: {
  totals: CreditView["totals"];
  activeFilter: CreditFilter;
  path: string;
  customer: string | null;
  search: string;
}) {
  const router = useRouter();
  const goFilter = (next: CreditFilter) => {
    router.push(buildCreditHref(path, { customer, filter: next, search }));
  };

  const items: StatItem[] = [
    {
      icon: Wallet,
      label: "phải thu",
      value: formatVnd(totals.remaining),
      tone: "primary",
      active: activeFilter === "active",
      onClick: () => goFilter("active"),
    },
    {
      icon: AlertTriangle,
      label: "quá hạn",
      value: formatVnd(totals.overdue),
      tone: totals.overdue > 0 ? "error" : "neutral",
      active: activeFilter === "overdue",
      onClick: () => goFilter("overdue"),
    },
    {
      icon: RotateCcw,
      label: "cần hoàn",
      value: formatVnd(totals.to_refund),
      tone: totals.to_refund > 0 ? "info" : "neutral",
    },
    {
      icon: BellRing,
      label: "đơn cần nhắc",
      value: String(totals.alerts),
      tone: totals.alerts > 0 ? "warning" : "neutral",
      active: activeFilter === "alerts",
      onClick: () => goFilter("alerts"),
    },
  ];

  return <StatsBar items={items} />;
}

export function CreditFilterBar({
  path,
  customer,
  filter,
  search,
  from,
  to,
  today,
  receipt,
}: {
  path: string;
  customer: string | null;
  filter: CreditFilter;
  search: string;
  from: string | null;
  to: string | null;
  today: string;
  receipt: string | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(search);
  const [fromDate, setFromDate] = useState(from ?? "");
  const [toDate, setToDate] = useState(to ?? "");

  const navigate = (overrides: Partial<{ filter: CreditFilter; search: string; from: string | null; to: string | null }>) => {
    const nextFilter = overrides.filter ?? filter;
    const nextSearch = overrides.search !== undefined ? overrides.search : query;
    const nextFrom = overrides.from !== undefined ? overrides.from : (fromDate || null);
    const nextTo = overrides.to !== undefined ? overrides.to : (toDate || null);
    router.push(
      buildCreditHref(path, {
        customer,
        filter: nextFilter,
        search: customer ? "" : nextSearch,
        from: customer ? nextFrom : null,
        to: customer ? nextTo : null,
        receipt,
      }),
    );
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigate({ search: query });
  };

  const handleDateSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigate({ from: fromDate || null, to: toDate || null });
  };

  const isQuickTab = QUICK_TABS.some((t) => t.value === filter);

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      {/* Left: Quick tabs + full status selector */}
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <TabsFilter
          tabs={QUICK_TABS}
          activeTab={isQuickTab ? filter : ""}
          onChange={(val) => navigate({ filter: val as CreditFilter })}
        />
        <div className="w-44 shrink-0">
          <SimpleSelect
            value={filter}
            onChange={(val) => navigate({ filter: val as CreditFilter })}
            options={creditFilters.map((key) => ({ value: key, label: creditFilterLabels[key] }))}
            aria-label="Trạng thái công nợ"
          />
        </div>
      </div>

      {/* Right: Compact search (list mode) OR Statement date range (customer mode) */}
      {!customer ? (
        <form onSubmit={handleSearchSubmit} className="relative flex w-full items-center gap-2 lg:w-72 shrink-0">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <Input
              unstyled
              type="search"
              name="q"
              value={query}
              maxLength={100}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm đối tác hoặc mã đơn..."
              aria-label="Tìm đối tác hoặc mã đơn"
              className="input-base h-10 w-full pl-9 pr-8 text-sm"
            />
            {query && (
              <Button
                unstyled
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => {
                  setQuery("");
                  navigate({ search: "" });
                }}
                className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-text-muted hover:bg-bg-hover hover:text-text-primary"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
          {query !== search && (
            <Button type="submit" size="sm" className="h-10 shrink-0 px-3">
              Tìm
            </Button>
          )}
        </form>
      ) : (
        <form onSubmit={handleDateSubmit} className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg-card px-2.5 h-10">
            <Calendar className="h-3.5 w-3.5 text-text-muted shrink-0" />
            <Input
              unstyled
              type="date"
              name="from"
              aria-label="Bảng kê từ ngày"
              value={fromDate}
              max={today}
              onChange={(e) => setFromDate(e.target.value)}
              className="bg-transparent text-xs font-medium text-text-primary outline-none"
            />
            <span className="text-text-muted text-xs">–</span>
            <Input
              unstyled
              type="date"
              name="to"
              aria-label="Đến ngày"
              value={toDate}
              max={today}
              onChange={(e) => setToDate(e.target.value)}
              className="bg-transparent text-xs font-medium text-text-primary outline-none"
            />
          </div>
          <Button type="submit" size="sm" variant="outline" className="h-10 whitespace-nowrap">
            Xem bảng kê
          </Button>
          {(from || to) && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-10 px-2.5 text-text-muted"
              onClick={() => {
                setFromDate("");
                setToDate("");
                navigate({ from: null, to: null });
              }}
            >
              Bỏ kỳ
            </Button>
          )}
        </form>
      )}
    </div>
  );
}

export function CreditGroupsTable({
  groups,
  path,
  hasActiveFilter,
  backHref,
}: {
  groups: CreditGroup[];
  path: string;
  hasActiveFilter: boolean;
  backHref: string;
}) {
  const router = useRouter();

  if (!groups.length) {
    return (
      <div className="card-base flex flex-col items-center justify-center px-6 py-14 text-center">
        <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ReceiptText className="h-6 w-6" />
        </div>
        <h3 className="text-body font-semibold text-text-primary">
          {hasActiveFilter ? "Không có đối tác khớp bộ lọc" : "Chưa có công nợ bán thiệp"}
        </h3>
        <p className="mt-1 max-w-md text-body-sm text-text-secondary">
          {hasActiveFilter
            ? "Thử đổi trạng thái lọc hoặc xóa từ khóa tìm kiếm để xem toàn bộ đối tác."
            : "Đơn xuất bán thiệp ghi nợ từ Kho vật tư sẽ tự động tổng hợp theo đối tác tại đây."}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {hasActiveFilter ? (
            <Link
              href={path}
              className="btn-secondary inline-flex h-10 items-center gap-2 px-4 text-sm font-medium"
            >
              Xóa bộ lọc
            </Link>
          ) : (
            <Link
              href={backHref}
              className="btn btn-primary inline-flex h-10 items-center gap-2 px-4 text-sm font-medium"
            >
              Về Kho vật tư
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Desktop Table */}
      <div className="hidden md:block">
        <TableWrapper>
          <THead>
            <tr>
              <TH>Đối tác đặt thiệp</TH>
              <TH className="text-right">Còn phải thu</TH>
              <TH className="text-right">Quá hạn</TH>
              <TH className="text-right">Cần hoàn</TH>
              <TH className="text-right w-28">Chi tiết</TH>
            </tr>
          </THead>
          <TBody>
            {groups.map((group) => {
              const target = `${path}?customer=${group.id}&filter=all`;
              return (
                <TR key={group.id} onClick={() => router.push(target)}>
                  <TD>
                    <div className="flex flex-col py-1.5">
                      <span className="font-semibold text-text-primary group-hover:text-primary transition-colors">
                        {group.name}
                      </span>
                      {group.phone && (
                        <span className="inline-flex items-center gap-1 text-caption text-text-muted">
                          <Phone className="h-3 w-3" />
                          {group.phone}
                        </span>
                      )}
                    </div>
                  </TD>
                  <TD className="text-right font-semibold tabular-nums text-text-primary">
                    {formatVnd(group.remaining)}
                  </TD>
                  <TD className="text-right tabular-nums">
                    {group.overdue > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-error/10 px-2.5 py-0.5 text-xs font-semibold text-error">
                        {formatVnd(group.overdue)}
                      </span>
                    ) : (
                      <span className="text-text-muted">—</span>
                    )}
                  </TD>
                  <TD className="text-right tabular-nums">
                    {group.to_refund > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-info/10 px-2.5 py-0.5 text-xs font-semibold text-info">
                        {formatVnd(group.to_refund)}
                      </span>
                    ) : (
                      <span className="text-text-muted">—</span>
                    )}
                  </TD>
                  <TD className="text-right">
                    <Link
                      href={target}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <span>Mở sổ</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </TableWrapper>
      </div>

      {/* Mobile Cards */}
      <div className="grid gap-2.5 md:hidden">
        {groups.map((group) => {
          const target = `${path}?customer=${group.id}&filter=all`;
          return (
            <Link
              key={group.id}
              href={target}
              className="card-base flex items-center justify-between gap-3 p-4 transition-colors active:bg-bg-hover"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="truncate font-semibold text-text-primary">{group.name}</div>
                {group.phone && (
                  <div className="flex items-center gap-1 text-caption text-text-muted">
                    <Phone className="h-3 w-3 shrink-0" />
                    <span>{group.phone}</span>
                  </div>
                )}
                {(group.overdue > 0 || group.to_refund > 0) && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {group.overdue > 0 && (
                      <span className="rounded-full bg-error/10 px-2 py-0.5 text-caption font-semibold text-error">
                        Quá hạn {formatVnd(group.overdue)}
                      </span>
                    )}
                    {group.to_refund > 0 && (
                      <span className="rounded-full bg-info/10 px-2 py-0.5 text-caption font-semibold text-info">
                        Cần hoàn {formatVnd(group.to_refund)}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0 text-right">
                <div>
                  <div className="text-caption text-text-muted">Còn nợ</div>
                  <div className="font-bold tabular-nums text-text-primary">{formatVnd(group.remaining)}</div>
                </div>
                <ChevronRight className="h-4 w-4 text-text-muted" />
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
