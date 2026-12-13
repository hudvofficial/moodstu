"use client";

import { Building2, CalendarPlus, ChevronRight, FilterX, Mail, Phone, User } from "lucide-react";
import { TableWrapper, THead, TBody, TH, TD, TR } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/ux-states";
import { Button } from "@/components/ui/button";
import { formatDate, getInitials } from "@/lib/utils";
import type { Customer } from "@/types/crm";
import { SOURCE_MAP, TAG_PRESETS } from "@/types/crm";

interface CustomersTableProps {
  customers: Customer[];
  onView: (customer: Customer) => void;
  onEdit?: (customer: Customer) => void;
  onDelete?: (id: string) => void;
}

function fmtDate(dateStr: string | null): string {
  return dateStr ? formatDate(dateStr) : "---";
}

function getSourceInfo(source: string | null) {
  if (!source) return { label: "Chưa rõ", color: "text-text-muted", bg: "bg-bg-muted" };
  return SOURCE_MAP[source] || { label: source, color: "text-text-secondary", bg: "bg-bg-subtle" };
}

function getTagStyle(tagLabel: string) {
  const preset = TAG_PRESETS.find((p) => p.label === tagLabel);
  return preset ? preset.color : "bg-bg-muted text-text-secondary border-border";
}

/**
 * Single semantic tree styled as cards (<768px) or table rows (md+).
 * SSR and hydrated markup stay identical across viewports -> zero TierSwitch mount shift.
 */
function CustomerRow({ customer: c, onView }: { customer: Customer; onView: (customer: Customer) => void }) {
  const source = getSourceInfo(c.source);
  const openCustomer = () => onView(c);

  return (
    <TR
      onClick={openCustomer}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openCustomer();
        }
      }}
      className="block h-auto rounded-xl border border-border bg-bg-card p-3 shadow-xs md:table-row md:h-12 md:rounded-none md:border-0 md:p-0 md:shadow-none"
    >
      <TD className="hidden md:table-cell">
        <span className="font-semibold text-text-main">{c.customer_code}</span>
      </TD>
      <TD className="block px-1 py-1 whitespace-normal md:table-cell md:px-4 md:whitespace-nowrap">
        <div className="flex items-center gap-3">
          <div className="size-8 shrink-0 rounded-full flex items-center justify-center bg-primary/10 text-primary text-xs font-bold">
            {getInitials(c.full_name)}
          </div>
          <div className="min-w-0">
            <div className="font-medium text-text-main group-hover:underline underline-offset-4 decoration-primary/30">
              {c.full_name}
            </div>
            <div className="text-xs text-text-muted mt-0.5 flex items-center gap-1">
              <Phone className="size-3 shrink-0 md:hidden" />
              <span>{c.phone || "Chưa có SĐT"}</span>
            </div>
          </div>
        </div>
        <div className="mt-2 space-y-1 text-xs text-text-secondary md:hidden">
          <span className="inline-flex rounded-md bg-bg-muted px-2 py-0.5 font-semibold text-text-muted">
            {c.customer_code}
          </span>
          {c.email && (
            <div className="flex items-center gap-2">
              <Mail className="size-3.5 shrink-0" />
              <span className="truncate">{c.email}</span>
            </div>
          )}
          {c.wedding_date && (
            <div className="flex items-center gap-2">
              <CalendarPlus className="size-3.5 shrink-0" />
              <span>Cưới: {formatDate(c.wedding_date)}</span>
            </div>
          )}
          {(c.bride_name || c.groom_name) && (
            <div className="flex items-center gap-2">
              <User className="size-3.5 shrink-0" />
              <span>
                {c.bride_name} {c.bride_name && c.groom_name ? "& " : ""}
                {c.groom_name}
              </span>
            </div>
          )}
        </div>
      </TD>
      <TD className="hidden md:table-cell text-text-secondary">{fmtDate(c.created_at)}</TD>
      <TD className="block px-1 py-1 whitespace-normal md:table-cell md:px-4 md:whitespace-nowrap">
        <div className="flex flex-wrap gap-1 max-w-[200px]">
          {c.tags?.length ? (
            c.tags.map((tag) => (
              <span key={tag} className={`text-tiny px-1.5 py-0.5 rounded-md border ${getTagStyle(tag)}`}>
                {tag}
              </span>
            ))
          ) : (
            <span className="text-text-muted text-xs">—</span>
          )}
        </div>
      </TD>
      <TD className="block px-1 py-1 md:table-cell md:px-4">
        <div className="flex items-center gap-2 md:block">
          <Building2 className="size-3.5 shrink-0 text-text-muted md:hidden" />
          {c.source ? (
            <span
              className={`text-xs px-2 py-0.5 rounded-md ${source.bg} ${source.color}`}
              style={{
                backgroundColor: source.bg?.startsWith("#") ? source.bg : undefined,
                color: source.color?.startsWith("#") ? source.color : undefined,
              }}
            >
              {source.label}
            </span>
          ) : (
            <span className="text-text-muted text-xs">—</span>
          )}
        </div>
      </TD>
      <TD className="block px-1 py-1 text-right md:table-cell md:px-4">
        <Button
          unstyled
          type="button"
          aria-label="Mở hồ sơ khách hàng"
          onClick={(event) => {
            event.stopPropagation();
            openCustomer();
          }}
          className="inline-flex items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-xs font-medium text-text-secondary hover:bg-primary hover:text-white md:size-8 md:border-0 md:p-0 md:shadow-xs"
        >
          <span className="md:hidden">Hồ sơ Khách Hàng</span>
          <ChevronRight className="size-4" />
        </Button>
      </TD>
    </TR>
  );
}

export function CustomersTable({ customers, onView }: CustomersTableProps) {
  if (customers.length === 0) {
    return (
      <EmptyState
        icon={FilterX}
        title="Không có dữ liệu"
        description="Không tìm thấy khách hàng nào phù hợp."
      />
    );
  }

  return (
    <div data-responsive-customers="single-tree">
      <TableWrapper
        className="block w-full md:table"
        containerClassName="border-0 bg-transparent shadow-none md:border md:bg-bg-card md:shadow-xs"
      >
        <THead className="hidden md:table-header-group">
          <tr>
            <TH>Mã KH</TH>
            <TH>Khách hàng</TH>
            <TH>Ngày tạo</TH>
            <TH>Phân loại/Tags</TH>
            <TH>Nguồn</TH>
            <TH className="text-right">Thao tác</TH>
          </tr>
        </THead>
        <TBody className="block space-y-3 md:table-row-group md:space-y-0">
          {customers.map((customer) => (
            <CustomerRow key={customer.id} customer={customer} onView={onView} />
          ))}
        </TBody>
      </TableWrapper>
    </div>
  );
}
