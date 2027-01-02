"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { Menu } from "@/components/dashboard/desktop/toolbar";
import { Button } from "@/components/ui/button";
import DatePicker from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import type { useContractFilters } from "@/hooks/useContractFilters";
import type { ContractStats } from "@/types/contract";
import { formatDate } from "@/lib/utils";
import { ContractsDropdownFilters, TIME_OPTIONS } from "../contracts-dropdown-filters";
import { ContractSummary } from "./summary";
import { ContractTools, ContractWorkspace } from "./workspace";
import "./list.css";

type Controller = ReturnType<typeof useContractFilters>;

function ContractSearch({ value, onChange }: { value: string; onChange: (search: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.select();
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("keydown", shortcut);
    };
  }, []);
  useEffect(() => {
    if (input.current && !timer.current) input.current.value = value;
  }, [value]);
  function search(text: string, immediate = false) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (immediate || !text) onChange(text);
    else timer.current = setTimeout(() => {
      timer.current = null;
      onChange(text);
    }, 300);
  }
  return (
    <div className="da-search">
      <Search size={17} />
      <Input unstyled withBaseStyles={false} type="search" ref={input} aria-label="Tìm trong hợp đồng"
        placeholder="Tìm kiếm..." autoComplete="off" defaultValue={value}
        onChange={event => search(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) search(event.currentTarget.value, true);
          if (event.key === "Escape") {
            event.currentTarget.value = "";
            search("");
          }
        }} />
      <kbd>Ctrl K</kbd>
    </div>
  );
}

function RangeFilter({ controller }: { controller: Controller }) {
  const { filters, applyDateRange, toggleAdvanced } = controller;
  const [start, setStart] = useState(filters.startDate);
  const [end, setEnd] = useState(filters.endDate);
  if (!filters.advanced) return null;
  const invalid = !!(start && end && end < start);
  return (
    <div className="ct-range">
      <DatePicker label="Từ ngày" value={start} onChange={setStart} />
      <DatePicker label="Đến ngày" value={end} onChange={setEnd} />
      <Button unstyled className="btn btn-primary" disabled={invalid}
        onClick={() => applyDateRange(start, end)}>Áp dụng bộ lọc</Button>
      <Button unstyled className="ct-link" onClick={() => {
        applyDateRange("", "");
        setStart("");
        setEnd("");
      }}>Xóa khoảng ngày</Button>
      {invalid && <span role="alert" className="ct-red">Ngày kết thúc phải từ ngày bắt đầu trở đi.</span>}
      <Button unstyled className="ct-icon" aria-label="Thu gọn bộ lọc" onClick={toggleAdvanced}><X size={16} /></Button>
    </div>
  );
}

interface ListProps {
  controller: Controller;
  tabs: Array<{ label: string; value: string; count?: number }>;
  stats: ContractStats | null;
  statsLoading: boolean;
  canViewFinance: boolean;
  fetching: boolean;
  stale: boolean;
  error?: string;
  empty: boolean;
  children: ReactNode;
}

export function DesktopContractList({
  controller, tabs, stats, statsLoading, canViewFinance, fetching, stale, error, empty, children,
}: ListProps) {
  const { filters, setSearch, setStatus, setTime, applyDateRange, resetFilters } = controller;
  const router = useRouter();
  // Keep the default status first in the desktop workspace without reordering mobile tabs.
  const desktopTabs = ["all", "dang_thuc_hien", "cho_xu_ly", "hoan_thanh", "da_huy"];
  const sortedTabs = [...tabs].sort((a, b) => desktopTabs.indexOf(a.value) - desktopTabs.indexOf(b.value));
  const hasRange = !!(filters.startDate || filters.endDate);
  const time = hasRange ? "Tùy chọn" : TIME_OPTIONS.find(option => option.value === filters.time)?.label;
  const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "full", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  return (
    <ContractWorkspace view="list">
      <header className="da-bar">
        <div className="da-title"><h1>Hợp đồng</h1><span suppressHydrationWarning>{date}</span></div>
        <div className="da-actions">
          <ContractSearch value={filters.search} onChange={setSearch} />
          <ContractTools />
          <Menu className="da-period" label={`Thời gian · ${time}`}
            trigger={<><CalendarDays size={16} />{time}<ChevronDown size={14} /></>}>
            {TIME_OPTIONS.map(item => (
              <Button unstyled key={item.value} aria-pressed={!hasRange && filters.time === item.value}
                onClick={() => item.value === "all" ? applyDateRange("", "") : setTime(item.value)}>
                {item.label}{!hasRange && item.value === filters.time && <Check size={15} />}
              </Button>
            ))}
            <p>Lọc theo ngày ký hợp đồng. Thống kê phía trên luôn tính trên toàn bộ hợp đồng chưa hủy.</p>
          </Menu>
          <span className="da-create">
            <Link prefetch={false} href="/contracts/create" className="da-control"
              onPointerEnter={() => router.prefetch("/contracts/create")} onFocus={() => router.prefetch("/contracts/create")}>
              <Plus size={16} />Tạo hợp đồng
            </Link>
          </span>
        </div>
      </header>
      <ContractSummary stats={stats ?? undefined} loading={statsLoading} canViewFinance={canViewFinance}
        onStatus={status => resetFilters(status)} />
      <section className="da-card ct-results" aria-label="Danh sách hợp đồng">
        <div className="ct-filters">
          <div className="ct-statuses" role="group" aria-label="Trạng thái hợp đồng">
            {sortedTabs.map(tab => (
              <Button unstyled key={tab.value} aria-pressed={filters.status === tab.value}
                onClick={() => setStatus(tab.value)} title={tab.value === "all" ? "Tất cả hợp đồng chưa hủy" : undefined}>
                {tab.label}{stats && tab.count != null && <small>{tab.count}</small>}
              </Button>
            ))}
          </div>
          <ContractsDropdownFilters service={filters.service} sort={filters.sort}
            onServiceChange={controller.setService} onSortChange={controller.setSort}
            onToggleAdvanced={controller.toggleAdvanced} isAdvancedOpen={filters.advanced} />
        </div>
        <RangeFilter key={`${filters.startDate}/${filters.endDate}/${filters.time}`} controller={controller} />
        {!filters.advanced && hasRange && (
          <Button unstyled className="ct-link ct-range-summary" onClick={() => applyDateRange("", "")}>
            {filters.startDate ? `Từ ${formatDate(filters.startDate)} ` : ""}
            {filters.endDate ? `đến ${formatDate(filters.endDate)}` : ""}<X size={14} />
          </Button>
        )}
        <div className="ct-output" aria-busy={fetching || stale} inert={stale}>
          {error ? <p role="alert" className="error-text py-8 text-center">Lỗi tải dữ liệu: {error}</p> : children}
          {!error && empty && <Button unstyled className="ct-link mx-auto mb-6" onClick={() => resetFilters()}>
            Xem tất cả hợp đồng chưa hủy
          </Button>}
        </div>
      </section>
    </ContractWorkspace>
  );
}
