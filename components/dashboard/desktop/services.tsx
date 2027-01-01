"use client";

import { useState, type ReactNode } from "react";
import { formatVnd } from "@/lib/utils";
import type { ServiceBreakdownData } from "@/types/dashboard";

const colors = ["#885438", "#c69058", "#e1b570", "#839984", "#bd755c", "#9e7c80", "#6b858f", "#beb18b"];

export function Services({ data, showRevenue, children }: {
  data: ServiceBreakdownData[]; showRevenue: boolean; children: ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = data.reduce((sum, item) => sum + item.count, 0);
  const selected = active !== null && data[active];
  return (
    <div className="da-service-body">
      <div className="da-donut">
        <svg viewBox="0 0 120 120" aria-hidden onMouseLeave={() => setActive(null)}>
          <circle cx={60} cy={60} r={50} fill="none" stroke="var(--da-hover)" strokeWidth={16} />
          {total > 0 && data.map(({ count, serviceType }, index) => {
            const before = data.slice(0, index).reduce((sum, item) => sum + item.count, 0);
            const fraction = 100 * count / total;
            const gap = data.length > 1 ? Math.min(0.65, fraction * 0.1) : 0;
            return (
              <circle key={serviceType} cx={60} cy={60} r={50} pathLength={100} transform="rotate(-90 60 60)"
                stroke={colors[index % colors.length]} fill="none" strokeWidth={active === index ? 19 : 16}
                strokeDasharray={`${fraction - gap} ${100 - fraction + gap}`} strokeDashoffset={-100 * before / total}
                onMouseEnter={() => setActive(index)} />
            );
          })}
        </svg>
        {children}
      </div>
      {selected && (
        <div className="da-service-tooltip" role="tooltip">
          <strong>{selected.name}</strong>
          <span>{selected.count} hợp đồng · {selected.value.toLocaleString("vi-VN")}%</span>
          {showRevenue && <span>Doanh thu {formatVnd(selected.revenue)}</span>}
        </div>
      )}
      {total ? (
        <ul className="da-legend" onMouseLeave={() => setActive(null)}>
          {data.map((item, index) => (
            <li key={item.serviceType} tabIndex={0} data-active={index === active}
              onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)}
              onBlur={() => setActive(null)} onKeyDown={e => { if (e.key === "Escape") setActive(null); }}>
              <i style={{ backgroundColor: colors[index % colors.length] }} />
              <span>{item.name}</span><strong>{item.value.toLocaleString("vi-VN")}%</strong>
              <span className="sr-only">{item.count} hợp đồng{showRevenue && `, doanh thu ${formatVnd(item.revenue)}`}</span>
            </li>
          ))}
        </ul>
      ) : <p className="da-empty">Chưa có dịch vụ trong kỳ.</p>}
    </div>
  );
}
