"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ChevronRight, Clock } from "lucide-react";
import { formatVnd } from "@/components/finance/finance-format";
import type { ReceivableAgingResult } from "@/types/finance-intelligence";

interface AgingBarsChartProps {
  data: ReceivableAgingResult | null;
}

interface AgingRow {
  key: string;
  name: string;
  value: number;
  count: number;
  dotClass: string;
  barClass: string;
  valueClass: string;
}

export function AgingBarsChart({ data }: AgingBarsChartProps) {
  const rows = useMemo<AgingRow[]>(() => {
    if (!data) return [];
    // M3: tuổi nợ đếm từ ngày GIAO sản phẩm; chưa giao = chờ giao
    return [
      {
        key: "not_delivered",
        name: "Chờ giao",
        value: data.not_delivered?.total ?? 0,
        count: data.not_delivered?.count ?? 0,
        dotClass: "bg-primary",
        barClass: "bg-primary",
        valueClass: "text-text-primary",
      },
      ...(data.delivered_no_date?.count
        ? [
            {
              key: "delivered_no_date",
              name: "Giao thiếu ngày",
              value: data.delivered_no_date.total,
              count: data.delivered_no_date.count,
              dotClass: "bg-warning",
              barClass: "bg-warning",
              valueClass: "text-warning",
            },
          ]
        : []),
      ...(data.credit_no_due?.count
        ? [
            {
              key: "credit_no_due",
              name: "Thiệp chưa hẹn",
              value: data.credit_no_due.total,
              count: data.credit_no_due.count,
              dotClass: "bg-info",
              barClass: "bg-info",
              valueClass: "text-info",
            },
          ]
        : []),
      ...(data.credit_not_overdue?.count
        ? [
            {
              key: "credit_not_overdue",
              name: "Thiệp chưa quá hạn",
              value: data.credit_not_overdue.total,
              count: data.credit_not_overdue.count,
              dotClass: "bg-info",
              barClass: "bg-info",
              valueClass: "text-info",
            },
          ]
        : []),
      {
        key: "0_30",
        name: "0–30 ngày",
        value: data["0_30"].total,
        count: data["0_30"].count,
        dotClass: "bg-info",
        barClass: "bg-info",
        valueClass: "text-text-primary",
      },
      {
        key: "31_60",
        name: "31–60 ngày",
        value: data["31_60"].total,
        count: data["31_60"].count,
        dotClass: "bg-warning",
        barClass: "bg-warning",
        valueClass: "text-warning",
      },
      {
        key: "61_90",
        name: "61–90 ngày",
        value: data["61_90"].total,
        count: data["61_90"].count,
        dotClass: "bg-error",
        barClass: "bg-error",
        valueClass: "text-error",
      },
      {
        key: "90_plus",
        name: ">90 ngày",
        value: data["90_plus"].total,
        count: data["90_plus"].count,
        dotClass: "bg-error",
        barClass: "bg-error",
        valueClass: "text-error",
      },
    ];
  }, [data]);

  const totalAmount = rows.reduce((sum, r) => sum + r.value, 0);
  const totalCount = rows.reduce((sum, r) => sum + r.count, 0);
  const maxVal = rows.reduce((max, r) => (r.value > max ? r.value : max), 0);
  const isEmpty = totalAmount <= 0;

  return (
    <div className="card-base flex h-full flex-col p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="icon-box shrink-0 bg-warning/10">
            <Clock className="h-4 w-4 text-warning" />
          </div>
          <div className="min-w-0">
            <h3 className="text-h3 truncate">Tuổi nợ phải thu</h3>
            <p className="text-caption truncate text-text-muted">
              {isEmpty ? "Theo dõi thời hạn thu tiền sau giao" : `${totalCount} khoản · ${formatVnd(totalAmount)}`}
            </p>
          </div>
        </div>
        <Link
          href="/finance/debts"
          className="inline-flex shrink-0 items-center gap-0.5 text-caption font-semibold text-primary hover:underline"
        >
          <span>Công nợ</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {!data || isEmpty ? (
        <div className="flex min-h-36 flex-1 flex-col items-center justify-center text-center sm:min-h-52">
          <p className="text-body-sm text-text-secondary">Không có khoản công nợ phải thu.</p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-center space-y-3">
          {rows.map((row) => {
            const pct = maxVal > 0 && row.value > 0 ? Math.max(3, Math.round((row.value / maxVal) * 100)) : 0;
            const muted = row.value <= 0;
            return (
              <div key={row.key} className={muted ? "opacity-55" : undefined}>
                <div className="mb-1 flex items-center justify-between gap-2 text-body-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${muted ? "bg-border" : row.dotClass}`} />
                    <span className="truncate font-medium text-text-primary">{row.name}</span>
                    {row.count > 0 && (
                      <span className="shrink-0 text-caption text-text-muted">({row.count})</span>
                    )}
                  </div>
                  <span
                    className={`shrink-0 font-semibold tabular-nums ${muted ? "text-text-muted" : row.valueClass}`}
                  >
                    {formatVnd(row.value)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-bg-muted">
                  {pct > 0 && (
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${row.barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
