"use client";

import { useState } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, ReferenceDot, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownLeft, ArrowUpRight, ChartColumn, ChartSpline, Check, ChevronDown } from "lucide-react";
import { Menu } from "@/components/dashboard/desktop/toolbar";
import { SafeResponsiveContainer } from "@/components/ui/safe-responsive-container";
import { Button } from "@/components/ui/button";
import { formatVnd } from "@/lib/utils";
import { Amount } from "./amount";
import { forecastWindow, compactAmount, type ForecastDay } from "./model";

const tick = { fill: "var(--da-soft)", fontSize: 12 };
const dateLabel = (date: string) => date.slice(5, 10).split("-").reverse().join("/");

function DayDetail({ active, payload }: { active?: boolean; payload?: Array<{ payload?: ForecastDay }> }) {
  const day = payload?.[0]?.payload;
  if (!active || !day) return null;
  return (
    <div className="fd-tooltip">
      <span>Ngày {dateLabel(day.date)}/{day.date.slice(0, 4)}</span>
      <strong>{formatVnd(day.balance)}</strong>
      <span>Dự thu {formatVnd(day.projectedIncome)}</span>
      <span>Dự chi {formatVnd(day.projectedExpense)}</span>
    </div>
  );
}

function axisLabel(value: number) {
  if (!value) return "0";
  const { value: label, unit } = compactAmount(value);
  return `${label} ${unit}`;
}

// A static balance needs headroom on both sides, including when the fund is empty.
function balanceDomain([min, max]: readonly [number, number]): [number, number] {
  const range = max - min || Math.max(100, Math.abs(max) * .1);
  const step = 10 ** Math.floor(Math.log10(range / 4));
  const padding = range * (max === min ? .5 : .12);
  return [Math.floor((min - padding) / step) * step, Math.ceil((max + padding) / step) * step];
}

export function FinanceForecast({ days }: { days: ForecastDay[] }) {
  const [range, setRange] = useState(30);
  const [bars, setBars] = useState(false);
  const view = forecastWindow(days, range);
  const mode = bars ? "Xem biểu đồ đường" : "Xem biểu đồ cột";

  return (
    <section className="da-card fd-flow" id="fd-forecast">
      <div className="da-heading">
        <h2>Dự báo dòng tiền</h2>
        {view && <div className="da-chart-tools">
          <Button unstyled className="da-control" aria-label={mode} title={mode} onClick={() => setBars(!bars)}>
            {bars ? <ChartSpline size={16} /> : <ChartColumn size={16} />}
          </Button>
          <Menu label={`Dự báo · ${range} ngày`} trigger={<>{range} ngày<ChevronDown size={13} /></>}>
            {[7, 14, 30].map(n => (
              <Button key={n} unstyled onClick={() => setRange(n)} aria-pressed={range === n}>
                {n} ngày {n === range && <Check size={15} />}
              </Button>
            ))}
          </Menu>
        </div>}
      </div>
      {!view ? <p className="da-empty">Chưa có dữ liệu dự báo.</p> : <>
        <div className="fd-summary" data-quiet={view.quiet} aria-live="polite">
          <div><span>Số dư cuối kỳ</span><Amount value={view.closing} /></div>
          <div><span><ArrowDownLeft size={14} />Dự thu</span><Amount compact signed value={view.incoming} /></div>
          <div><span><ArrowUpRight size={14} />Dự chi</span><Amount compact value={-view.outgoing || 0} /></div>
          {(!view.quiet || view.lowest.balance < 0) && (
            <div className={view.lowest.balance < 0 ? "fd-negative" : undefined}>
              <span>Thấp nhất · {dateLabel(view.lowest.date)}</span>
              <Amount compact value={view.lowest.balance} />
            </div>
          )}
        </div>
        <div className="da-plot" aria-label={`Dự báo số dư ${range} ngày`}>
          <SafeResponsiveContainer>
            <ComposedChart data={view.points}
              margin={{ left: 0, top: 10, bottom: 0, right: 22 }}>
              <defs>
                <linearGradient id="fd-area" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="var(--fd-honey)" stopOpacity=".25" />
                  <stop offset="1" stopColor="var(--fd-honey)" stopOpacity=".02" />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--da-border)" strokeDasharray="3 4" />
              <XAxis dataKey="date" tickFormatter={dateLabel} axisLine={false} tickLine={false} tick={tick}
                interval="preserveStartEnd" minTickGap={24} tickMargin={9} />
              <YAxis axisLine={false} tickLine={false} width="auto" tick={tick} tickMargin={9} tickFormatter={axisLabel}
                domain={bars ? [0, "auto"] : balanceDomain} />
              <Tooltip content={<DayDetail />} cursor={{ stroke: "var(--da-muted)", strokeDasharray: "3 4", fill: "var(--da-hover)" }} />
              {bars
                ? <Bar dataKey="balance" fill="var(--da-line)" maxBarSize={36} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                : <Area dataKey="balance" type="monotone" fill="url(#fd-area)" stroke="var(--da-line)"
                    strokeWidth={2.7} baseValue="dataMin" activeDot={{ r: 5 }} isAnimationActive={false} />}
              {!bars && <ReferenceDot x={view.points.at(-1)?.date} y={view.closing} r={4}
                fill="var(--da-line)" stroke="var(--da-line)" strokeOpacity={.18} strokeWidth={6} />}
            </ComposedChart>
          </SafeResponsiveContainer>
          {view.quiet && <span className="fd-quiet">Chưa có thu chi dự kiến</span>}
        </div>
      </>}
    </section>
  );
}
