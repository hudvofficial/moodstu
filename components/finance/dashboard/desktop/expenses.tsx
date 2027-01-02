"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatVnd } from "@/lib/utils";
import type { ExpenseBreakdownItem } from "@/types/finance-intelligence";
import { percentage } from "./model";
import { Amount } from "./amount";

const colors = ["var(--da-line)", "var(--fd-honey)", "#e5b56d", "#839986", "#bf755b", "#957a75", "#6e858c", "#bf9764"];

function Wheel({ items }: { items: ExpenseBreakdownItem[] }) {
  const [pinned, setPinned] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered ?? pinned;
  const item = active === null ? null : items[active];
  const total = items.reduce((sum, row) => sum + row.total, 0);
  const toggle = (i: number) => setPinned(i === pinned ? null : i);
  if (!total) return <p className="da-empty">Chưa có chi phí tháng này.</p>;
  const segments = items.map(({ total: value }, i) => ({
    color: colors[i % colors.length],
    share: value / total * 100,
  }));
  const offsets = [0];
  for (const segment of segments) offsets.push(offsets[offsets.length - 1] + segment.share);

  return (
    <div className="fd-wheel">
      <div className="fd-ring">
        <svg viewBox="0 0 100 100" aria-hidden><g transform="rotate(-116 50 50)">
          {segments.map(({ color, share }, i) => (
            <circle key={i} cx="50" cy="50" r="42" pathLength="100" fill="none" stroke={color} strokeWidth="13"
              strokeDasharray={`${share - (items.length > 1 ? Math.min(.38, share * .2) : 0)} 100`}
              strokeDashoffset={-offsets[i]} opacity={item && active !== i ? .34 : 1}
              onPointerEnter={() => setHovered(i)} onPointerLeave={() => setHovered(null)} onClick={() => toggle(i)} />
          ))}
        </g></svg>
        <div aria-live="polite"><Amount compact value={item?.total ?? total} />
          <span>{item?.category_name ?? "Tổng chi"}</span>
        </div>
      </div>
      <div className="fd-legend">
        {items.map((row, i) => (
          <Button key={i} unstyled aria-pressed={i === pinned} onClick={() => toggle(i)}
            onPointerEnter={() => setHovered(i)} onPointerLeave={() => setHovered(null)}
            onFocus={() => setHovered(i)} onBlur={() => setHovered(null)}
            title={`${row.category_name} · ${formatVnd(row.total)} · ${row.count} phiếu`}>
            <i className="fd-dot" style={{ background: segments[i].color }} />
            <span>{row.category_name}</span><strong>{percentage(row.total, total)}</strong>
          </Button>
        ))}
      </div>
    </div>
  );
}

export function ExpenseBreakdown({ expenses }: { expenses: ExpenseBreakdownItem[] | null }) {
  return (
    <section className="da-card fd-expenses" id="fd-expenses">
      <div className="da-heading">
        <h2>Cơ cấu chi phí</h2>
        <Link href="/finance/expenses" prefetch={false} data-da-search="Chi phí và phiếu chi">Chi phí<ArrowRight size={15} /></Link>
      </div>
      {!expenses ? <p className="da-empty">Chưa tải được chi phí.</p> : expenses.length
        ? <Wheel items={expenses} />
        : <div className="da-empty fd-empty">
            <i><ReceiptText size={22} /></i><strong>Chưa có chi phí tháng này</strong>
            <span>Cơ cấu chi phí sẽ hiện khi có phiếu chi.</span>
            <Link href="/finance/expenses?new=1" prefetch={false}><Plus size={14} />Ghi nhận chi phí</Link>
          </div>}
    </section>
  );
}
