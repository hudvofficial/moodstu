"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { ArrowUpRight, ChartNoAxesCombined, CircleCheckBig, FileText, HandCoins, Wallet, Activity } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Thread } from "@/components/dashboard/desktop/thread";
import type { ContractStats } from "@/types/contract";
import { formatCurrency, formatVnd, CURRENCY_CODE } from "@/lib/utils";

const metricNames = {
  revenue: "Doanh thu", paid: "Đã thu", debt: "Còn phải thu", total: "Tổng hợp đồng",
  active: "Đang thực hiện", completed: "Hoàn thành",
};
type MetricKey = keyof typeof metricNames;

function Metric({ metric, icon: Icon, kind, children, note, onOpen }: {
  onOpen?: (metric: MetricKey) => void;
  metric: MetricKey;
  icon: LucideIcon;
  kind: string;
  children: ReactNode;
  note: ReactNode;
}) {
  const detailsId = useId();
  return (
    <Button unstyled className="da-card da-metric" data-metric={kind} disabled={!onOpen}
      onClick={() => onOpen?.(metric)} aria-label={metricNames[metric]} aria-describedby={detailsId} aria-haspopup="dialog">
      {kind === "earned" && <Thread />}
      <span className="da-metric-title"><i><Icon size={17} /></i>{metricNames[metric]}</span>
      {onOpen && <ArrowUpRight className="da-go" size={16} />}
      <span id={detailsId} className="da-value">{children}</span>
      <span className="da-detail">{note}</span>
    </Button>
  );
}

export function ContractValue({ value }: { value?: number }) {
  if (value == null) return <>—</>;
  const text = formatCurrency(value);
  return (
    <span className="ct-value" style={{ "--ct-length": Math.max(11, text.length) } as CSSProperties}>
      {text} <small>{CURRENCY_CODE}</small>
    </span>
  );
}

export function ContractSummary({ stats, canViewFinance, loading, onStatus }: {
  onStatus: (status: string) => void;
  stats?: ContractStats;
  canViewFinance: boolean;
  loading: boolean;
}) {
  const [selected, setSelected] = useState<MetricKey | null>(null);
  const open = stats ? setSelected : undefined;
  const amounts = stats?.countsOnly ? undefined : stats;
  const paid = amounts && amounts.revenue - amounts.outstanding;
  const share = amounts && paid != null && amounts.revenue > 0 ? Math.round((paid / amounts.revenue) * 100) : null;
  const completion = stats && stats.total > 0 ? Math.round(stats.completed * 100 / stats.total) : null;
  return (
    <section className="da-metrics" aria-label="Thống kê toàn bộ hợp đồng chưa hủy" aria-busy={loading}>
      <Metric onOpen={open} metric="revenue" icon={ChartNoAxesCombined} kind="earned"
        note={<><FileText size={13} />{stats ? `${stats.total} hợp đồng chưa hủy` : loading ? "Đang tải…" : "Chưa có dữ liệu"}</>}>
        <ContractValue value={amounts?.revenue} />
      </Metric>
      {canViewFinance ? (
        <>
          <Metric onOpen={open} metric="paid" icon={Wallet} kind="cash" note={share != null ? (
            <><strong className="ct-green">{share}%</strong> doanh thu
              <span className="ct-track"><i style={{ width: `${Math.max(0, Math.min(100, share))}%` }} /></span>
            </>
          ) : stats?.countsOnly ? "Chưa có dữ liệu thu" : "Toàn bộ hợp đồng"}>
            <ContractValue value={paid} />
          </Metric>
          <Metric onOpen={open} metric="debt" icon={HandCoins} kind="debt"
            note={stats?.countsOnly ? "Chưa có dữ liệu công nợ" : "Toàn bộ hợp đồng chưa hủy"}>
            <ContractValue value={amounts?.outstanding} />
          </Metric>
        </>
      ) : (
        <>
          <Metric onOpen={open} metric="total" icon={FileText} kind="cash" note="Không tính hợp đồng đã hủy">
            {stats?.total ?? "—"}
          </Metric>
          <Metric onOpen={open} metric="active" icon={Activity} kind="debt"
            note={stats && `${stats.pending} chờ xử lý`}>
            {stats?.active ?? "—"}
          </Metric>
        </>
      )}
      <Metric onOpen={open} metric="completed" icon={CircleCheckBig} kind="profit"
        note={stats && `${stats.active} đang thực hiện`}>
        {stats ? <>{stats.completed} <small>/ {stats.total}</small></> : "—"}
        {completion != null && (
          <span className="ct-completion" style={{ "--ct-percent": `${completion}%` } as CSSProperties}>
            <span>{completion}%</span>
          </span>
        )}
      </Metric>
      {selected && stats && (
        <UnifiedModal isOpen title={metricNames[selected]} size="sm" onClose={() => setSelected(null)}
          description="Toàn bộ hợp đồng chưa hủy, độc lập với bộ lọc danh sách.">
          <dl className="ct-breakdown">
            <div><dt>Hợp đồng</dt><dd>{stats.total}</dd></div>
            <div><dt>Chờ xử lý</dt><dd>{stats.pending}</dd></div>
            <div><dt>Đang thực hiện</dt><dd>{stats.active}</dd></div>
            <div><dt>Hoàn thành</dt><dd>{stats.completed}</dd></div>
            <div><dt>Doanh thu</dt><dd>{amounts ? formatVnd(stats.revenue) : "Chưa có dữ liệu"}</dd></div>
            {canViewFinance && (
              <>
                <div><dt>Đã thu</dt><dd>{amounts ? formatVnd(paid) : "Chưa có dữ liệu"}</dd></div>
                <div><dt>Còn phải thu</dt><dd>{amounts ? formatVnd(stats.outstanding) : "Chưa có dữ liệu"}</dd></div>
              </>
            )}
          </dl>
          {canViewFinance && selected === "debt" ? (
            <Link prefetch={false} href="/finance/debts" className="btn btn-primary mt-5 w-full">Xem công nợ</Link>
          ) : canViewFinance && selected === "paid" ? (
            <Link prefetch={false} href="/finance/receipts" className="btn btn-primary mt-5 w-full">Xem phiếu thu</Link>
          ) : (
            <Button unstyled className="btn btn-primary mt-5 w-full" onClick={() => {
              onStatus(selected === "completed" ? "hoan_thanh" : selected === "active" ? "dang_thuc_hien" : "all");
              setSelected(null);
            }}>
              {selected === "completed" ? "Xem hợp đồng đã hoàn thành" :
                selected === "active" ? "Xem hợp đồng đang thực hiện" : "Xem tất cả hợp đồng chưa hủy"}
            </Button>
          )}
        </UnifiedModal>
      )}
    </section>
  );
}
