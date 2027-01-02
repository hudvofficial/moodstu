"use client";

import { memo, useEffect, useRef } from "react";
import Link from "next/link";
import { ClientAvatar } from "./desktop/workspace";
import { ChevronRight, FileText, Eye, CheckCircle, Calendar } from "lucide-react";
import { TableWrapper, THead, TBody, TH, TD, TR } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/ux-states";
import { ContractsTabletTable } from "./contracts-tablet-table";
import { TierSwitch } from "@/components/ui/tier-switch";
import { formatCurrency, formatDate, getInitials, CURRENCY_SYMBOL } from "@/lib/utils";
import { getServiceColor, getServiceBadgeColor } from "@/constants/service-colors";
import { Pagination } from "@/components/ui/pagination";
import {
  CONTRACT_STATUS_MAP,
  getServiceLabel,
  getStatusLabel,
} from "@/types/contract-constants";
import type { ContractChecklistSummary, ContractStatus, Contract } from "@/types/contract";
import MissingInfoBadge from "@/components/contracts/missing-info-badge";
import type { ContractChecklistForBadge } from "@/components/contracts/missing-info-badge";
import ProgressBadge from "@/components/contracts/progress-badge";
import { ContractMilestones } from "@/components/contracts/contract-milestones";

// ─── HELPERS ─────────────────────────────────────

function fmt(amount: number): string {
  return formatCurrency(amount) + " " + CURRENCY_SYMBOL;
}

function fmtDate(dateStr: string | null): string {
  if (!dateStr) return "---";
  return formatDate(dateStr);
}

function getAvatarColor(serviceType: string | null): string {
  const c = getServiceColor(serviceType);
  return `${c.bg} ${c.text}`;
}

function getStatusVariant(status: ContractStatus): "info" | "warning" | "success" | "error" {
  return CONTRACT_STATUS_MAP[status]?.variant || "info";
}

// Field lợi nhuận chỉ có mặt trong payload khi role đang xem có quyền "finance" (server
// xóa hẳn key nếu không đủ quyền — xem contract-queries.ts). Dùng sự có mặt của field
// để quyết định render cột, không cần truyền role riêng qua nhiều lớp component.
function hasFinancials(contracts: Contract[]): boolean {
  return contracts.length > 0 && contracts[0].profit !== undefined;
}

// ─── PROPS ────────────────────────────────────────

interface ContractsTableProps {
  contracts: Contract[];
  canViewFinance?: boolean;
  resultsKey?: string;
  onView: (contract: Contract) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onHover?: (id: string) => void;
  onViewProfit?: (id: string) => void;
  // Pagination props
  page?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  total?: number;
  visibleStart?: number;
  visibleEnd?: number;
}

type ProgressTask = {
  id: string;
  work_type: string;
  status: string;
  deadline: string | null;
};

// ─── TYPE HELPERS (safe accessors for Record) ────

function getStr(obj: any, key: string): string {
  return (obj[key] as string) || "";
}

function getNum(obj: any, key: string): number {
  return Number(obj[key]) || 0;
}

function getArr(obj: any, key: string): any[] {
  const val = obj[key];
  return Array.isArray(val) ? val : [];
}

function getChecklistSummary(
  obj: any,
): ContractChecklistSummary | null {
  const value = obj.checklist_summary;
  if (!value || typeof value !== "object") return null;

  const summary = value as Record<string, unknown>;
  const total = Math.max(0, Number(summary.total) || 0);
  const done = Math.min(total, Math.max(0, Number(summary.done) || 0));
  return {
    total,
    done,
    missing: Math.max(0, total - done), // Force canonical missing instead of trusting RPC missing
  };
}

// ─── DESKTOP TABLE ───────────────────────────────

// The table keeps all permitted columns. Narrow layouts put the currency in the header.
const NO_COST_TITLE = "Chưa ghi chi phí — lợi nhuận chưa xác định (bấm để xem/ghi chi phí)";

function TableAmount({ value }: { value: number }) {
  return <>{formatCurrency(value)}<span className="ct-unit"> {CURRENCY_SYMBOL}</span></>;
}

const DesktopTableRow = memo(function DesktopTableRow({
  c, onView, onHover, onViewProfit, showFinancials,
}: Pick<ContractsTableProps, "onView" | "onHover" | "onViewProfit"> & { c: Contract; showFinancials: boolean }) {
  const { id, status, contract_code: code, service_type: service, work_date: workDate } = c;
  const name = c.customers?.full_name || "Khách vãng lai";
  const cancelled = status === "da_huy";
  const closed = status === "hoan_thanh" || cancelled;
  const events = (c.contract_events ?? []).filter(event => event.status !== "da_huy");
  const done = events.filter(event => event.status === "hoan_thanh").length;
  const checklist = getChecklistSummary(c);
  const remaining = Number(c.remaining_amount);
  const cost = Number(c.total_cost);
  const profit = Number(c.profit);
  const hasCost = cost > 0 && c.profit != null && Number.isFinite(profit);
  const href = `/contracts/${id}`;
  return (
    <TR onClick={() => onView(c)} onMouseEnter={() => onHover?.(id)} onPointerDown={() => onHover?.(id)}
      data-cancelled={cancelled}>
      <TD>
        <div className="ct-person">
          <ClientAvatar name={name} service={service} />
          <div className="min-w-0">
            <Link prefetch={false} href={href} className="ct-person-name" title={name}
              onClick={event => event.stopPropagation()}>{name}</Link>
            <div className="ct-code">
              <small title={code ?? undefined}>{code}</small>
              {checklist && checklist.missing > 0 && (
                <MissingInfoBadge summary={checklist}
                  items={(c.contract_checklists ?? []) as ContractChecklistForBadge[]} />
              )}
            </div>
          </div>
        </div>
      </TD>
      <TD>
        <span className="ct-line" title={getServiceLabel(service)}>{getServiceLabel(service)}</span>
        <small className="ct-date">
          {workDate ? <Calendar size={12} /> : c.contract_date ? "Ký " : null}
          {fmtDate(workDate || c.contract_date)}
        </small>
      </TD>
      <TD><span className="ct-state" data-state={status}>{getStatusLabel(status)}</span></TD>
      <TD>
        {closed ? (
          <span className="ct-line">
            {!events.length ? "Chưa có sự kiện" : done === events.length ? "Hoàn tất" : `Còn ${events.length - done} mốc`}
            {events.length > 0 && <small>{done}/{events.length} mốc</small>}
          </span>
        ) : <ContractMilestones contract={c} compact desktop />}
      </TD>
      <TD className="ct-work-cell"><ProgressBadge tasks={c.work_tasks ?? []} desktop /></TD>
      <TD className="ct-amount">
        {remaining > 0 ? <strong><TableAmount value={remaining} /></strong> :
          <strong className="ct-green">{remaining < 0 ? `Thu dư ${fmt(-remaining)}` : "Đã thu đủ"}</strong>}
        <small>Tổng <TableAmount value={c.total_amount} /></small>
      </TD>
      {showFinancials && (
        <TD className="ct-amount">
          <Button unstyled className="ct-profit" aria-label={`Chi tiết lợi nhuận ${code}`}
            title={hasCost ? `Chi phí ${fmt(cost)}` : NO_COST_TITLE}
            onClick={event => {
              event.stopPropagation();
              onViewProfit?.(id);
            }}>
            {hasCost ? (
              <>
                <strong className={profit >= 0 ? "ct-green" : "ct-red"}>{profit >= 0 && "+"}<TableAmount value={profit} /></strong>
                <small>Chi <TableAmount value={cost} /></small>
              </>
            ) : <small>Chưa xác định</small>}
          </Button>
        </TD>
      )}
      <TD>
        <div className="ct-row-actions">
          <Button unstyled className="ct-icon" title="Xem nhanh" aria-label={`Xem nhanh ${code}`}
            onClick={event => { event.stopPropagation(); onView(c); }}><Eye size={16} /></Button>
          <Link prefetch={false} href={href} className="ct-icon" title="Xem chi tiết"
            aria-label={`Chi tiết hợp đồng ${code}`} onClick={event => event.stopPropagation()}>
            <ChevronRight size={16} />
          </Link>
        </div>
      </TD>
    </TR>
  );
});

const DesktopTable = memo(function DesktopTable({
  contracts, onView, onHover, onViewProfit, page, totalPages, onPageChange,
  total, visibleStart, visibleEnd, canViewFinance, resultsKey,
}: ContractsTableProps) {
  const showFinancials = !!canViewFinance && hasFinancials(contracts);
  const useHeaderUnit = contracts.some(row =>
    [row.total_amount, row.remaining_amount, row.total_cost, row.profit].some(value => Math.abs(value ?? 0) >= 1_000_000_000),
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [page, resultsKey]);
  return (
    <TableWrapper containerClassName="ct-grid" className={useHeaderUnit ? "ct-table ct-wide-amounts" : "ct-table"} containerQuery showScrollbar scrollRef={scrollRef}
      footer={
        <div className="ct-footer">
          <span>Hiển thị <strong>{visibleStart}–{visibleEnd}</strong> trong <strong>{total}</strong> hợp đồng</span>
          {page && totalPages && totalPages > 1 && onPageChange && (
            <Pagination page={page} totalPages={totalPages} onChange={onPageChange} compact variant="footer" />
          )}
        </div>
      }>
      <colgroup>
        <col /><col className="ct-service-col" /><col className="ct-state-col" /><col className="ct-event-col" />
        <col className="ct-progress-col" /><col className="ct-money-col" />
        {showFinancials && <col className="ct-profit-col" />}
        <col className="ct-open-col" />
      </colgroup>
      <THead>
        <TR>
          <TH>Khách hàng</TH>
          <TH>Dịch vụ / Ngày chụp</TH>
          <TH>Trạng thái</TH>
          <TH>Sự kiện</TH>
          <TH>Công việc</TH>
          <TH className="ct-amount">Còn phải thu<span className="ct-column-unit"> ({CURRENCY_SYMBOL})</span></TH>
          {showFinancials && <TH className="ct-amount">Lợi nhuận<span className="ct-column-unit"> ({CURRENCY_SYMBOL})</span></TH>}
          <TH><span className="sr-only">Thao tác</span></TH>
        </TR>
      </THead>
      <TBody>
        {contracts.map(c => (
          <DesktopTableRow key={c.id} c={c} onView={onView} onHover={onHover}
            onViewProfit={onViewProfit} showFinancials={showFinancials} />
        ))}
      </TBody>
    </TableWrapper>
  );
});

// ─── MOBILE CARD LIST ────────────────────────────

const MobileCardRow = memo(function MobileCardRow({
  c,
  index: i,
  onView,
  onHover,
  onViewProfit,
}: {
  c: Contract;
  index: number;
  onView: (contract: Contract) => void;
  onHover?: (id: string) => void;
  onViewProfit?: (id: string) => void;
}) {
  const id = getStr(c, "id");
  const status = getStr(c, "status") as ContractStatus;
  const isCancelled = status === "da_huy";
  const total = getNum(c, "total_amount");
  const paid = getNum(c, "paid_amount");
  const debt = getNum(c, "remaining_amount");
  const paidPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
  const isFullyPaid = debt === 0 && total > 0;
  const customer = c.customers as any;
  const customerName = customer?.full_name || "Khách vãng lai";
  const serviceType = getStr(c, "service_type");
  const svc = getServiceBadgeColor(serviceType);
  const showProfit = c.profit !== undefined;
  const profit = getNum(c, "profit");

  return (
    <Button unstyled
      onClick={() => onView(c)}
      onPointerEnter={() => onHover?.(id)}
      onPointerDown={() => onHover?.(id)}
      onFocus={() => onHover?.(id)}
      className={`card-base p-4 text-left transition-all active:scale-[0.99] entrance entrance-${Math.min(i + 1, 5)} ${isCancelled ? "opacity-50" : ""}`}
    >
      {/* Row 1: Mã HĐ + Status badge */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-text-muted">
          {getStr(c, "contract_code")}
        </span>
        <Badge variant={getStatusVariant(status)} className="text-tiny">
          {getStatusLabel(status)}
        </Badge>
      </div>

      {/* Row 2: Tên khách hàng */}
      <h3 className={`text-sm font-bold text-text-main mb-1.5 truncate ${isCancelled ? "line-through" : ""}`}>
        {customerName}
      </h3>

      {/* Row 3: Service badge + Date */}
      <div className="flex items-center gap-2 mb-3">
        <span className={`text-tiny px-2 py-0.5 rounded-md ${svc.bg} ${svc.text}`}>
          {getServiceLabel(serviceType as import("@/types/contract").ServiceType)}
        </span>
        <span className="flex items-center gap-1 text-xs text-text-muted">
          <Calendar className="w-3 h-3" />
          {fmtDate(getStr(c, "work_date") || getStr(c, "contract_date") || null)}
        </span>
      </div>

      {/* Row 3.5: Operational milestones */}
      <ContractMilestones contract={c} className="mb-3 rounded-lg bg-bg-subtle/70 p-2.5" />

      {/* Row 3.75: Task Progress */}
      <div className="mb-3">
        <ProgressBadge tasks={getArr(c, "work_tasks") as ProgressTask[]} />
      </div>

      {/* Row 4: Tổng tiền + Payment info */}
      <div className="flex items-baseline justify-between mb-2">
        <p className="text-sm font-semibold text-text-main">{fmt(total)}</p>
        {isFullyPaid ? (
          <span className="flex items-center gap-1 text-tiny text-success font-medium">
            <CheckCircle className="w-3 h-3" />
            Đã thanh toán
          </span>
        ) : paid > 0 ? (
          <span className="text-tiny text-text-secondary">
            Đã thu: {fmt(paid)}
          </span>
        ) : (
          <span className="text-tiny text-text-muted">Chưa thu</span>
        )}
      </div>

      {/* Row 4.5: Lợi nhuận (chỉ role có quyền finance) — bấm mở breakdown chi phí.
          Dùng div (không phải <button>) vì card cha đã là <button> — HTML không cho
          lồng button trong button. */}
      {showProfit && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            onViewProfit?.(id);
          }}
          className="mb-2 flex cursor-pointer items-center justify-between text-tiny"
        >
          <span className="text-text-muted">Lợi nhuận</span>
          {getNum(c, "total_cost") === 0 ? (
            <span className="text-text-muted" title={NO_COST_TITLE}>— chưa ghi chi phí</span>
          ) : (
            <span className={`font-semibold ${profit >= 0 ? "text-success" : "text-error"}`}>
              {profit >= 0 ? "+" : ""}
              {fmt(profit)}
            </span>
          )}
        </div>
      )}

      {/* Row 5: Payment progress bar */}
      <div className="h-1 rounded-full bg-border/30 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${isFullyPaid ? "bg-success" : "bg-primary"}`}
          style={{ width: `${paidPct}%` }}
        />
      </div>
    </Button>
  );
}, (prev, next) =>
  prev.c.id === next.c.id &&
  prev.c.status === next.c.status &&
  prev.c.total_amount === next.c.total_amount &&
  prev.c.remaining_amount === next.c.remaining_amount &&
  prev.c.paid_amount === next.c.paid_amount &&
  prev.c.contract_code === next.c.contract_code &&
  prev.c.contract_date === next.c.contract_date &&
  prev.c.service_type === next.c.service_type &&
  prev.c.customers?.full_name === next.c.customers?.full_name &&
  prev.c.profit === next.c.profit &&
  JSON.stringify(prev.c.checklist_summary) === JSON.stringify(next.c.checklist_summary) &&
  JSON.stringify(prev.c.contract_checklists) === JSON.stringify(next.c.contract_checklists) &&
  JSON.stringify(prev.c.contract_events) === JSON.stringify(next.c.contract_events) &&
  prev.c.work_date === next.c.work_date &&
  (prev.c.customers as { wedding_date?: string | null } | null)?.wedding_date === (next.c.customers as { wedding_date?: string | null } | null)?.wedding_date
);

const MobileCardList = memo(function MobileCardList({ contracts, onView, onHover, onViewProfit }: ContractsTableProps) {
  return (
    <div className="flex flex-col gap-3 pt-1">
      {contracts.map((c, i) => (
        <MobileCardRow key={getStr(c, "id")} c={c} index={i} onView={onView} onHover={onHover} onViewProfit={onViewProfit} />
      ))}
    </div>
  );
});

// ─── MAIN EXPORT ─────────────────────────────────

export const ContractsTable = memo(function ContractsTable(props: ContractsTableProps) {
  if (props.contracts.length === 0) return (
    <EmptyState
      icon={FileText}
      title="Chưa có hợp đồng"
      description="Chưa ghi nhận hợp đồng nào phù hợp với bộ lọc hiện tại."
    />
  );
  return (
    <TierSwitch
      ssrPhone
      fallback={<div className="h-[480px] rounded-xl bg-bg-card/60 shadow-xs" aria-hidden="true" />}
      phone={<MobileCardList {...props} />}
      tablet={<ContractsTabletTable {...props} />}
      desktop={<DesktopTable {...props} />}
    />
  );
});
