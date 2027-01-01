"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bell, CalendarDays, Check, ChevronDown, FilePlus2, Plus, Receipt, Search, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { recentPeriods, periodKey } from "@/lib/dashboard-period";
import { getDesktopModules } from "@/lib/navigation";
import { canAccess, type Role } from "@/types/roles";
import type { DashboardPeriod } from "@/types/dashboard";

export function Menu({ label, trigger, children, className = "" }: {
  label: string; trigger: ReactNode; children: ReactNode; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!anchor.current?.contains(event.target as Node)) setOpen(false);
    }
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    }
    // WebKit does not focus a button on mouse click. Handle dismissal at the document boundary.
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", keydown);
    };
  }, [open]);

  return (
    <div className={`da-menu ${className}`} ref={anchor}>
      <Button unstyled ref={button} className="da-control" aria-expanded={open}
        aria-label={label} onClick={() => setOpen(!open)}>{trigger}</Button>
      {open && (
        <div className="da-popover" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replaceAll("đ", "d").trim();
}

function SearchBox({ role }: { role: Role }) {
  const params = useSearchParams();
  const [term, setTerm] = useState(params.get("q") || "");
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<{ label: string; href: string }[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  // Only index links already rendered for this role. No additional customer query.
  function showResults() {
    const modules = getDesktopModules(role);
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>(".da-board a[data-da-search]"));
    setEntries([
      ...modules.map(item => ({ label: item.label, href: item.href })),
      ...links.map(link => ({ label: link.dataset.daSearch || "", href: link.getAttribute("href") || "" })),
    ]);
    setOpen(true);
  }

  function update(value: string) {
    setTerm(value);
    const url = new URL(window.location.href);
    if (value.trim()) url.searchParams.set("q", value.trim());
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
    showResults();
  }

  const results = entries.filter(item => normalize(item.label).includes(normalize(term))).slice(0, 9);
  return (
    <div className="da-search" ref={box}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => {
        if (event.key === "Escape") {
          input.current?.focus();
          setOpen(false);
        }
        if (!open) return;
        const links = Array.from(box.current?.querySelectorAll("a") ?? []);
        if (event.key === "Enter" && event.target === input.current) links[0]?.click();
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const current = links.indexOf(document.activeElement as HTMLAnchorElement);
          const next = current + (event.key === "ArrowDown" ? 1 : -1);
          (links[next] ?? input.current)?.focus();
        }
      }}>
      <Search size={17} />
      <Input unstyled withBaseStyles={false} type="search" ref={input} aria-label="Tìm trong tổng quan"
        placeholder="Tìm kiếm..." autoComplete="off" value={term}
        onChange={event => update(event.target.value)} onFocus={showResults} onClick={showResults} />
      {!term && <kbd>Ctrl K</kbd>}
      {open && (
        <div className="da-popover">
          {results.length ? results.map(({ label, href }) => (
            <Link href={href} prefetch={false} key={href + label} onClick={() => setOpen(false)}>
              <Search size={14} />{label}
            </Link>
          )) : <p>Không tìm thấy kết quả trong tổng quan.</p>}
        </div>
      )}
    </div>
  );
}

export function Toolbar({ role, date, period, current, children }: {
  role: Role; date: string; period: DashboardPeriod; current: DashboardPeriod; children: ReactNode;
}) {
  const finance = canAccess(role, "finance");
  const contracts = canAccess(role, "contracts");
  const calendar = canAccess(role, "calendar");
  return (
    <header className="da-bar">
      <div className="da-title"><h1>Tổng quan</h1><span>{date}</span></div>
      <div className="da-actions">
        <SearchBox role={role} />
        <ThemeToggle />
        <Menu label="Thông báo" trigger={<><Bell size={17} />{children}</>}>
          {/* Native hash navigation moves focus and activates :target without routing again. */}
          {finance && <a href="#da-collections"><Wallet size={16} />Cần thu tiền</a>}
          {calendar && <a href="#da-schedule"><CalendarDays size={16} />Lịch sắp tới</a>}
          {!finance && !calendar && <p>Không có thông báo.</p>}
        </Menu>
        {(finance || contracts) && <>
          <span className="da-separator" />
          <Menu label={`Chọn kỳ · ${period.label}`} className="da-period"
            trigger={<><CalendarDays size={16} />{period.label}<ChevronDown size={14} /></>}>
            {recentPeriods(current).map((item, i) => {
              const key = periodKey(item);
              const selected = key === periodKey(period);
              return (
                <Link key={key} prefetch={false} href={i ? `/dashboard?period=${key}` : "/dashboard"}
                  scroll={false} aria-current={selected ? "true" : undefined}>
                  {item.label}{selected && <Check size={15} />}
                </Link>
              );
            })}
            <p>Kỳ áp dụng cho doanh thu, thực thu, lợi nhuận và hợp đồng. Công nợ và lịch luôn cập nhật theo hiện tại.</p>
          </Menu>
          <Menu label="Tạo mới" className="da-create" trigger={<><Plus size={17} />Tạo mới</>}>
            {contracts && <Link prefetch={false} href="/contracts/create"><FilePlus2 size={16} />Hợp đồng</Link>}
            {finance && <>
              <Link prefetch={false} href="/finance/receipts?new=1"><Wallet size={16} />Phiếu thu</Link>
              <Link prefetch={false} href="/finance/expenses?new=1"><Receipt size={16} />Phiếu chi</Link>
            </>}
          </Menu>
        </>}
      </div>
    </header>
  );
}
