"use client";

import { useState } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { ChartColumn, ChartSpline, Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatVnd } from "@/lib/utils";
import { DASHBOARD_MONTHS, type chartSeries } from "@/lib/dashboard-period";
import { Menu } from "./toolbar";

const series = [
  { key: "earned", label: "Doanh thu", color: "var(--da-line)" },
  { key: "cashIn", label: "Thực thu", color: "var(--da-gold)" },
] as const;

export function IncomeChart({ data }: { data: ReturnType<typeof chartSeries> }) {
  const [months, setMonths] = useState(DASHBOARD_MONTHS);
  const [bars, setBars] = useState(false);
  const [only, setOnly] = useState<"cashIn" | "earned" | null>(null);
  const points = data.slice(-months);
  const hasEarned = points.some(point => point.earned !== null);
  const earned = hasEarned && only !== "cashIn";
  const cash = !hasEarned || only !== "earned";
  const max = Math.max(...points.flatMap(row => [Math.abs(row.earned ?? 0), Math.abs(row.cashIn)]));
  const [unit, divider] = max >= 1e9 ? ["Tỷ đồng", 1e9] : max >= 1e6 ? ["Triệu đồng", 1e6] : ["Nghìn đồng", 1e3];
  const tick = { fill: "var(--da-soft)", fontSize: 12 };
  const mode = bars ? "Xem biểu đồ đường" : "Xem biểu đồ cột";

  return (
    <>
      <div className="da-heading">
        <h2>Doanh thu &amp; thực thu</h2>
        <div className="da-chart-tools">
          <Button unstyled className="da-control" title={mode} aria-label={mode} onClick={() => setBars(!bars)}>
            {bars ? <ChartSpline size={16} /> : <ChartColumn size={16} />}
          </Button>
          <Menu label={`Khoảng biểu đồ · ${months} tháng`} trigger={<>{months} tháng <ChevronDown size={13} /></>}>
            {[3, DASHBOARD_MONTHS].map(n => (
              <Button key={n} unstyled onClick={() => setMonths(n)} aria-pressed={months === n}>
                {n} tháng {months === n && <Check size={15} />}
              </Button>
            ))}
          </Menu>
        </div>
      </div>
      <div className="da-key">
        {series.map(({ key, label }) => (
          <Button key={key} unstyled data-line={key} aria-pressed={key === "earned" ? earned : cash}
            disabled={!hasEarned || only === key}
            onClick={() => setOnly(only ? null : key === "earned" ? "cashIn" : "earned")}>
            {label}
          </Button>
        ))}
        <small>{unit}</small>
      </div>
      {points.length === 0 || !max ? <p className="da-empty">Chưa có dữ liệu trong kỳ hiển thị.</p> : (
        <div className="da-plot" aria-label="Doanh thu và tiền thu theo tháng">
          <ComposedChart responsive width="100%" height="100%" data={points}
            margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="da-earned" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--da-line)" stopOpacity={0.22} />
                <stop offset="1" stopColor="var(--da-gold)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--da-border)" strokeDasharray="3 5" vertical={false} />
            <XAxis dataKey="month" tickLine={false} tickMargin={10} tick={tick} axisLine={{ stroke: "var(--da-border)" }} />
            <YAxis axisLine={false} tickLine={false} tick={tick} width="auto" tickMargin={10}
              tickFormatter={value => (Number(value) / divider).toLocaleString("vi-VN", { maximumFractionDigits: 3 })} />
            <Tooltip
              cursor={{ stroke: "var(--da-line)", strokeDasharray: "3 3", fill: "var(--da-hover)" }}
              contentStyle={{ background: "var(--da-card)", border: "1px solid var(--da-border)", borderRadius: 10, fontSize: 13 }}
              formatter={value => formatVnd(Number(value))}
            />
            {bars ? series.map(({ key, label, color }) =>
              (key === "earned" ? earned : cash) && (
                <Bar key={key} dataKey={key} name={label} fill={color} isAnimationActive={false}
                  maxBarSize={52} radius={[5, 5, 0, 0]} />
              )) : [
              earned && <Area key="earned" dataKey="earned" name="Doanh thu" type="monotone"
                stroke="var(--da-line)" fill="url(#da-earned)" strokeWidth={2.8} isAnimationActive={false}
                activeDot={{ r: 5, strokeWidth: 2 }} />,
              cash && <Line key="cashIn" dataKey="cashIn" name="Thực thu" type="monotone"
                stroke="var(--da-gold)" strokeWidth={2.3} strokeDasharray="5 5" dot={false}
                isAnimationActive={false} activeDot={{ r: 5, strokeWidth: 2 }} />,
            ]}
          </ComposedChart>
        </div>
      )}
    </>
  );
}
