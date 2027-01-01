"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { canAccess, type Role } from "@/types/roles";
import { DEFAULT_MODULE, getDesktopModules, GROUP_LABELS, getMenuGroups } from "@/lib/navigation";
import { ChevronLeft, ChevronRight, LayoutDashboard, LogOut, PanelLeftClose } from "lucide-react";
import { Button } from "@/components/ui/button";
import Image from "next/image";
import { logout } from "@/app/actions/auth";
import packageJson from "@/package.json";
import { clearSWRPersistCache } from "@/lib/swr-persist";
import { usePrefetchOnHover } from "@/lib/hooks/use-prefetch-on-hover";

const ROLE_LABELS: Record<Role, string> = {
  admin: "Ban lãnh đạo",
  manager: "Quản lý",
  sale: "Kinh doanh",
  media: "Media",
  viewer: "Nhân viên",
};

interface SidebarProps {
  role: Role;
  userName?: string;
  className?: string;
  forcedCollapsed?: boolean;
  variant: "desktop" | "drawer";
}

export function Sidebar({ role, userName, className, forcedCollapsed = false, variant }: SidebarProps) {
  const desktop = variant === "desktop";
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = React.useState(false);
  const effectiveCollapsed = forcedCollapsed || isCollapsed;
  const prefetchOnHover = usePrefetchOnHover();
  const navRef = React.useRef<HTMLElement>(null);

  // ResizeObserver runs on entry too, including after a direct link or a zoom change.
  React.useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const observer = new ResizeObserver(() => {
      if (nav.clientHeight && nav.scrollHeight > nav.clientHeight) {
        nav.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
      }
    });
    observer.observe(nav);
    return () => observer.disconnect();
  }, [pathname, effectiveCollapsed]);

  const filteredMenu = getDesktopModules(role);

  const groups = getMenuGroups();
  const isRouteActive = React.useCallback(
    (href: string, matchPrefix?: string) =>
      pathname === href ||
      pathname.startsWith(`${href}/`) ||
      (matchPrefix
        ? pathname === matchPrefix || pathname.startsWith(`${matchPrefix}/`)
        : false),
    [pathname],
  );

  return (
    <aside
      data-collapsed={desktop ? effectiveCollapsed : undefined}
      className={cn(
        "relative flex h-full min-h-0 flex-col bg-bg-card shadow-(--shadow-sidebar) transition-[width] duration-300 ease-in-out z-50",
        desktop && "desktop-sidebar",
        effectiveCollapsed ? "w-20" : "w-64",
        className
      )}
      style={{
        willChange: 'width',
      }}
    >
      {/* Logo Section — Click → Dashboard */}
      <Link
        href={DEFAULT_MODULE.href}
        title={desktop ? `Mood Studio · Hệ thống quản lý v${packageJson.version}` : undefined}
        prefetch={false}
        onPointerEnter={() => prefetchOnHover(DEFAULT_MODULE.href)}
        className="p-4 flex items-center gap-3 overflow-hidden text-nowrap group hover:opacity-90 transition-opacity"
      >
        {/* Logo icon — V1 style: bo vuông nhẹ, nền primary, logo trắng */}
        <div className="w-12 h-12 shrink-0 rounded-sm bg-primary flex items-center justify-center shadow-sm p-2 transition-transform group-hover:scale-105">
          <Image
            src="/logo.png"
            alt="Mood Studio"
            width={40}
            height={40}
            className="object-contain w-full h-full brightness-0 invert"
          />
        </div>
        {!effectiveCollapsed && (
          <div className="flex flex-col animate-in fade-in slide-in-from-left-2 duration-300">
            <span className="font-bold text-dark tracking-tight leading-none text-lg">Mood Studio</span>
            <span className="text-micro font-bold text-text-muted uppercase tracking-[0.15em] mt-1">Hệ thống quản lý</span>
            <span className="text-micro font-semibold text-primary/70 leading-none mt-0.5">v{packageJson.version}</span>
          </div>
        )}
      </Link>

      {/* Navigation — Grouped like V1 */}
      <nav ref={desktop ? navRef : undefined} className="flex-1 px-3 overflow-y-auto pt-2 scrollbar-hide">
        {desktop && canAccess(role, DEFAULT_MODULE.id) && (
          <Link
            href={DEFAULT_MODULE.href}
            prefetch={false}
            onPointerEnter={() => prefetchOnHover(DEFAULT_MODULE.href)}
            aria-current={pathname === DEFAULT_MODULE.href ? "page" : undefined}
            title="Tổng quan"
            aria-label="Tổng quan"
          >
            <LayoutDashboard />
            {!effectiveCollapsed && <span>Tổng quan</span>}
          </Link>
        )}
        {groups.map((groupKey) => {
          const groupItems = filteredMenu.filter((item) => item.group === groupKey);
          if (groupItems.length === 0) return null;

          return (
            <div key={groupKey} className="mb-1">
              {/* Group separator — V1: all groups (except first) have border-t */}
              {groups.indexOf(groupKey) > 0 && (
                <div className="mt-1 pt-2 border-t border-border/60 mx-2" />
              )}
              {/* Group label — only for groups with non-empty label */}
              {GROUP_LABELS[groupKey] && !effectiveCollapsed && (
                <div className="px-3 py-1.5 mb-1">
                  <span className="text-tiny font-bold text-text-muted uppercase tracking-[0.15em]">
                    {GROUP_LABELS[groupKey]}
                  </span>
                </div>
              )}

              {/* Menu items */}
              <div className="space-y-0.5">
                {groupItems.map((item) => {
                  const isActive = isRouteActive(item.href, item.matchPrefix);
                  const Icon = item.icon;

                  return (
                    <Link
                      key={item.id}
                      title={desktop && effectiveCollapsed ? item.label : undefined}
                      aria-label={desktop && effectiveCollapsed ? item.label : undefined}
                      href={item.href}
                      prefetch={false}
                      onPointerEnter={() => prefetchOnHover(item.href)}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center gap-3 px-3 py-2.5 rounded-md transition-[background-color,color,transform,box-shadow] duration-200 active:scale-[0.98]",
                        isActive
                          ? "bg-primary/10 text-primary font-bold"
                          : "text-text-secondary hover:bg-bg-hover hover:text-primary hover:shadow-sm"
                      )}
                      style={{
                        willChange: 'transform',
                      }}
                    >
                      <Icon className={cn("w-5 h-5 shrink-0", isActive ? "text-primary" : "text-text-muted group-hover:text-primary transition-colors")} />
                      {!effectiveCollapsed && (
                        <span className="text-sm font-semibold tracking-tight animate-in fade-in slide-in-from-left-2 duration-300">
                          {desktop && item.id === "calendar" ? item.label : item.shortLabel || item.label}
                        </span>
                      )}
                      {/* Tooltip for collapsed state */}
                      {effectiveCollapsed && (
                        <div className="absolute left-14 invisible group-hover:visible bg-dark text-white text-tiny px-2 py-1 rounded-sm whitespace-nowrap z-50 shadow-xl opacity-0 group-hover:opacity-100 transition-opacity delay-500">
                          {item.shortLabel || item.label}
                        </div>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer — User Profile + Logout (V1 style) */}
      <div className="border-t border-border p-3">
        <div className={cn("flex items-center", effectiveCollapsed ? "flex-col gap-3" : "justify-between gap-2")}>
          {/* User Info */}
          <div className={cn("flex items-center", effectiveCollapsed ? "justify-center" : "gap-2.5 overflow-hidden")}>
            <div className="w-9 h-9 shrink-0 rounded-full bg-bg-hover border border-border flex items-center justify-center">
              <span className="text-sm font-bold text-text-muted">{userName?.charAt(0)?.toUpperCase() || "?"}</span>
            </div>
            {!effectiveCollapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-dark truncate leading-tight">{userName || "User"}</p>
                <p className="text-tiny text-text-muted font-semibold uppercase tracking-wide leading-tight mt-0.5">{ROLE_LABELS[role]}</p>
              </div>
            )}
          </div>

          {/* Logout */}
          <form action={logout}>
            <Button
              type="submit"
              unstyled
              onClick={() => void clearSWRPersistCache()}
              className="w-8 h-8 flex items-center justify-center p-0 rounded-sm text-text-muted hover:bg-error/5 hover:text-error transition-all group"
              title="Đăng xuất"
            >
              <LogOut className="w-4 h-4 group-hover:rotate-12 transition-transform" />
            </Button>
          </form>
        </div>
      </div>

      {/* Collapse Toggle Button (Desktop Only) */}
      <Button
        type="button"
        unstyled
        onClick={() => setIsCollapsed(!isCollapsed)}
        className="absolute -right-3 top-12 w-6 h-6 p-0 rounded-full bg-primary border border-primary/30 shadow-md flex items-center justify-center text-white hover:bg-primary/90 hover:scale-110 transition-all z-30 hidden lg:flex cursor-pointer outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-0" disabled={forcedCollapsed}
        aria-label={effectiveCollapsed ? "Mở rộng menu" : "Thu gọn menu"}
      >
        {effectiveCollapsed ? <ChevronRight className="w-4 h-4" /> : desktop ? <PanelLeftClose size={16} /> : <ChevronLeft className="w-4 h-4" />}
      </Button>
    </aside>
  );
}
