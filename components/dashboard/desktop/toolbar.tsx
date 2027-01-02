"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Bell, CalendarDays, Check, ChevronDown, FilePlus2, Plus, Receipt, Search, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/components/theme/ThemeProvider";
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

function SearchBox({ role, inFinance }: { role: Role; inFinance: boolean }) {
  const scope = inFinance ? "Tài chính" : "tổng quan";
  const params = useSearchParams();
  const [term, setTerm] = useState(params.get("q") || "");
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<{ label: string; href: string; action?: HTMLButtonElement }[]>([]);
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

  // Index only actions and links rendered for this role.
  function showResults() {
    const modules = inFinance ? [] : getDesktopModules(role);
    const actions = inFinance ? Array.from(document.querySelectorAll<HTMLButtonElement>(".fd-page button[data-da-search]")) : [];
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>(".da-board a[data-da-search]"));
    setEntries([
      ...actions.map(action => ({ label: action.dataset.daSearch || "", href: "", action })),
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
        const links = Array.from(box.current?.querySelectorAll<HTMLElement>(".da-popover a, .da-popover button") ?? []);
        if (event.key === "Enter" && event.target === input.current && !event.nativeEvent.isComposing) {
          event.preventDefault();
          links[0]?.click();
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const current = links.indexOf(document.activeElement as HTMLElement);
          const next = current + (event.key === "ArrowDown" ? 1 : -1);
          (links[next] ?? input.current)?.focus();
        }
      }}>
      <Search size={17} />
      <Input unstyled withBaseStyles={false} type="search" ref={input} aria-label={`Tìm trong ${scope}`}
        placeholder="Tìm kiếm..." autoComplete="off" value={term}
        onChange={event => update(event.target.value)} onFocus={showResults} onClick={showResults} />
      {!term && <kbd>Ctrl K</kbd>}
      {open && (
        <div className="da-popover">
          {results.length ? results.map(({ label, href, action }) => action ? (
            <Button key={label} unstyled onClick={() => {
              setOpen(false);
              action.focus({ preventScroll: true });
              action.click();
            }}><Search size={14} />{label}</Button>
          ) : (
            <Link href={href} prefetch={false} key={href + label} onClick={() => setOpen(false)}>
              <Search size={14} />{label}
            </Link>
          )) : <p>Không tìm thấy kết quả trong {scope}.</p>}
        </div>
      )}
    </div>
  );
}

export function Toolbar({ role, date, period, current, children, variant = "home" }: {
  role: Role; date: string; period: DashboardPeriod; current: DashboardPeriod; children: ReactNode;
  variant?: "home" | "finance";
}) {
  const { resolvedTheme } = useTheme();
  const finance = canAccess(role, "finance");
  const inFinance = variant === "finance" && finance;
  const path = inFinance ? "/finance/dashboard" : "/dashboard";
  const createLabel = inFinance ? "Tạo phiếu" : "Tạo mới";
  const contracts = !inFinance && canAccess(role, "contracts");
  const calendar = canAccess(role, "calendar");
  return (
    <header className="da-bar" data-finance-theme={inFinance ? resolvedTheme : undefined}>
      <div className="da-title">
        {inFinance && <Link href="/finance" prefetch={false} className="fd-back"
          aria-label="Về tổng quan tài chính" title="Về tổng quan tài chính"><ArrowLeft size={18} /></Link>}
        <h1>{inFinance ? "Tổng quan tài chính" : "Tổng quan"}</h1><span>{date}</span>
      </div>
      <div className="da-actions">
        <SearchBox role={role} inFinance={inFinance} />
        <ThemeToggle />
        {inFinance ? children : <Menu label="Thông báo" trigger={<><Bell size={17} />{children}</>}>
          {/* Native hash navigation moves focus and activates :target without routing again. */}
          {finance && <a href="#da-collections"><Wallet size={16} />Cần thu tiền</a>}
          {calendar && <a href="#da-schedule"><CalendarDays size={16} />Lịch sắp tới</a>}
          {!finance && !calendar && <p>Không có thông báo.</p>}
        </Menu>}
        {(finance || contracts) && <>
          <span className="da-separator" />
          <Menu label={`Chọn kỳ · ${period.label}`} className="da-period"
            trigger={<><CalendarDays size={16} />{period.label}<ChevronDown size={14} /></>}>
            {recentPeriods(current).map((item, i) => {
              const key = periodKey(item);
              const selected = key === periodKey(period);
              return (
                <Link key={key} prefetch={false} href={i ? `${path}?period=${key}` : path}
                  scroll={false} aria-current={selected ? "true" : undefined}>
                  {item.label}{selected && <Check size={15} />}
                </Link>
              );
            })}
            <p>{inFinance
              ? "Kỳ áp dụng cho chi phí, ngân sách và báo cáo theo tháng. Tiền mặt, công nợ và dự báo luôn tính ở hiện tại."
              : "Kỳ áp dụng cho doanh thu, thực thu, lợi nhuận và hợp đồng. Công nợ và lịch luôn cập nhật theo hiện tại."}</p>
          </Menu>
          <Menu label={createLabel} className="da-create" trigger={<><Plus size={17} />{createLabel}</>}>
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
