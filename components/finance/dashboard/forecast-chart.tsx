"use client";

import { useMemo } from "react";
import { Activity } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { SafeResponsiveContainer } from "@/components/ui/safe-responsive-container";
import { formatVnd } from "@/components/finance/finance-format";
import type { CashflowForecastResult } from "@/types/finance-intelligence";

interface ForecastChartProps {
  data: CashflowForecastResult | null;
}

interface ForecastPoint {
  date: string;
  balance: number;
  in: number;
  out: number;
}

function ForecastTooltip({
  active,
  label,
  payload,
}: {
  active?: boolean;
  label?: string;
  payload?: Array<{ payload?: ForecastPoint }>;
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div className="card-base min-w-44 p-3">
      <p className="text-body-sm font-semibold text-text-primary">Ngày {label}</p>
      <div className="mt-2 space-y-1 text-caption text-text-secondary">
        <div className="flex items-center justify-between gap-3">
          <span>Số dư dự kiến</span>
          <span className="font-semibold tabular-nums text-text-primary">{formatVnd(item.balance)}</span>
        </div>
        {item.in > 0 && (
          <div className="flex items-center justify-between gap-3">
            <span>Dự kiến thu</span>
            <span className="font-semibold tabular-nums text-success">+{formatVnd(item.in)}</span>
          </div>
        )}
        {item.out > 0 && (
          <div className="flex items-center justify-between gap-3">
            <span>Dự kiến chi</span>
            <span className="font-semibold tabular-nums text-error">-{formatVnd(item.out)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function ForecastChart({ data }: ForecastChartProps) {
  const chartData = useMemo<ForecastPoint[]>(() => {
    if (!data || !data.forecast30Days) return [];
    return data.forecast30Days.map((item) => ({
      date: item.date.split("-").slice(1).reverse().join("/"),
      balance: item.balance,
      in: item.projectedIncome,
      out: item.projectedExpense,
    }));
  }, [data]);

  const criticalDateText = data?.summary.criticalDate
    ? new Date(data.summary.criticalDate).toLocaleDateString("vi-VN")
    : null;

  return (
    <div className="card-base flex h-full flex-col p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="icon-box shrink-0 bg-primary/10">
            <Activity className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0">
            <h3 className="text-h3 truncate">Dự báo tiền mặt 30 ngày</h3>
            <p className="text-caption truncate text-text-muted">Biến động quỹ tiền mặt theo lịch thu chi dự kiến</p>
          </div>
        </div>
        {criticalDateText ? (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-error/10 px-2.5 py-0.5 text-caption font-semibold text-error">
            Điểm trũng: {criticalDateText}
          </span>
        ) : (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-success/10 px-2.5 py-0.5 text-caption font-semibold text-success">
            Ổn định · không thiếu hụt
          </span>
        )}
      </div>

      {!chartData.length ? (
        <div className="flex min-h-40 flex-1 items-center justify-center text-body-sm text-text-muted">
          Chưa có dữ liệu dự báo.
        </div>
      ) : (
        <div className="chart-focus-reset h-56 w-full sm:h-64">
          <SafeResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="colorBalance" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: "var(--color-text-muted)" }}
                dy={8}
                minTickGap={24}
              />
              <YAxis
                tickFormatter={(val) => {
                  if (val === 0) return "0";
                  return `${(val / 1000000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}tr`;
                }}
                width={58}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: "var(--color-text-muted)" }}
              />
              <Tooltip content={<ForecastTooltip />} />
              <Area
                type="monotone"
                dataKey="balance"
                name="Số dư dự kiến"
                stroke="var(--color-primary)"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorBalance)"
              />
            </AreaChart>
          </SafeResponsiveContainer>
        </div>
      )}
    </div>
  );
}
