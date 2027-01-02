"use client";
/* eslint-disable react/forbid-elements */

import * as React from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { BottomNav } from "./bottom-nav";
import { useDesktopViewport, useDeviceTier } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { canAccess, type Role } from "@/types/roles";
import { X } from "lucide-react";
import { ScrollContainerProvider } from "@/contexts/scroll-container";
import { HeaderSlotsProvider } from "@/contexts/header-slots-context";
import { MobileNavigationProvider } from "@/contexts/mobile-navigation-context";
import { PullToRefreshProvider } from "@/contexts/pull-to-refresh-context";
import { getAppShellRouteMode, isContractWorkspace } from "@/lib/app-shell-route-mode";
import { FinanceRealtimeRefresh } from "@/components/finance/finance-realtime-refresh";
import { FinanceNavGuard } from "@/components/finance/finance-nav-guard";
import { LastPathCookie } from "./last-path-cookie";
import "./desktop-shell.css";

const NavigationWarmup = dynamic(
  () => import("./navigation-warmup").then((mod) => mod.NavigationWarmup),
  { ssr: false },
);

const NavigationProgress = dynamic(
  () => import("./navigation-progress").then((mod) => mod.NavigationProgress),
  { ssr: false },
);

// Routes that hide BOTH Header + BottomNav (currently unused)
// Route classification lives in lib/app-shell-route-mode.ts so it can be tested without rendering the shell.

// Routes that use absolute viewports (ban scrolling)

// Routes that keep Header but lock the page viewport like a workspace

// Routes that keep Header (via HeaderSlotsContext) but hide BottomNav
// (form pages have their own fixed footer: Hủy / Lưu nháp / Tạo HĐ)

// Routes that keep Header + BottomNav but remove main padding
// (e.g. gallery page needs sticky header flush to top)

interface AppShellProps {
  children: React.ReactNode;
  role: Role;
  userName?: string;
}

export function AppShell({ children, role, userName }: AppShellProps) {
  const pathname = usePathname();
  const desktop = useDesktopViewport();
  const isMobile = desktop === false;
  const dashboard = desktop !== false && (
    pathname === "/dashboard" || (pathname === "/finance/dashboard" && canAccess(role, "finance")) ||
    (isContractWorkspace(pathname) && canAccess(role, "contracts"))
  );
  const operationalTier = useDeviceTier("xl");
  const isTabletChrome = operationalTier === "tablet";
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);

  const routeMode = getAppShellRouteMode(pathname);
  const isFullpage = routeMode === "fullpage";
  const isAppView = routeMode === "app";
  const isChatView = routeMode === "chat";
  const isFormPage = routeMode === "form";
  const isGalleryView = routeMode === "gallery";

  // Ref to the main scroll container — shared via context
  const mainRef = React.useRef<HTMLElement>(null);

  // Close mobile menu when leaving the mobile breakpoint. Adjust state during
  // render instead of in an effect to avoid a cascading render.
  const [prevIsMobile, setPrevIsMobile] = React.useState(isMobile);
  if (isMobile !== prevIsMobile) {
    setPrevIsMobile(isMobile);
    if (!isMobile) setIsMobileMenuOpen(false);
  }

  // Speculative cross-route warmup off by default; bật qua env để A/B (intent-based prefetch lo phần còn lại).
  const enableNavigationWarmup = process.env.NEXT_PUBLIC_ENABLE_NAVIGATION_WARMUP === "true";

  return (
    <MobileNavigationProvider onOpen={() => setIsMobileMenuOpen(true)}>
      <div data-dashboard={dashboard || undefined} className="app-shell-viewport flex bg-bg-base overflow-hidden" suppressHydrationWarning>
      {enableNavigationWarmup && <NavigationWarmup role={role} />}
      <NavigationProgress />
      {/* ADR-021: nhớ trang đang mở để mở lại app (iOS) không bị đá về /dashboard. */}
      <LastPathCookie />
      {/* T-20260825: mount ở đây (AppShell — client component, mount đúng 1 lần) thay vì trong
          finance/layout.tsx (Server Component re-render mỗi lần điều hướng vì các trang con
          force-dynamic) — tránh kênh realtime bị đóng/mở lại giữa các trang con /finance/*,
          nguồn gây bão request đồng thời dẫn tới bug tự điều hướng nhầm về /finance. Điều kiện
          pathname giữ nguyên true xuyên suốt mọi trang con /finance/*, nên React không remount. */}
      {pathname.startsWith("/finance") && <FinanceRealtimeRefresh />}
      {/* T-20260825: watchdog — hướng "phát hiện + tự sửa triệu chứng" sau khi 2 hướng
          "ngăn nguyên nhân" (staleTimes, chuyển FinanceRealtimeRefresh) đo không cải thiện
          rõ. Xem agent/HANDOFFS/T-20260825-finance-nav-guard.spec.md. */}
      {pathname.startsWith("/finance") && <FinanceNavGuard />}

      {/* 1. Sidebar (Desktop & Tablet) */}
      {!isFullpage && (
        <Sidebar 
          role={role}
          userName={userName}
          forcedCollapsed={isTabletChrome}
          variant="desktop"
          className={cn(
            "hidden lg:flex",
            isTabletChrome && "w-20"
          )} 
        />
      )}

      {/* 2. Mobile Drawer (Sidebar on Mobile) */}
      {!isFullpage && isMobileMenuOpen && (
        <div className="fixed inset-0 z-100 lg:hidden animate-in fade-in duration-300">
          {/* Backdrop */}
          <div 
            className="absolute inset-0 bg-dark/60 backdrop-blur-sm" 
            onClick={() => setIsMobileMenuOpen(false)}
          />
          {/* Content */}
          <div className="absolute left-0 top-0 bottom-0 w-70 bg-bg-card shadow-2xl animate-in slide-in-from-left duration-500">
            <div className="absolute top-4 right-4 z-50">
               <button 
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-2 bg-bg-hover rounded-full text-text-muted hover:text-dark transition-colors"
               >
                 <X className="w-5 h-5" />
               </button>
            </div>
            <Sidebar variant="drawer" role={role} userName={userName} className="w-full h-full" />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        <HeaderSlotsProvider>
          <ScrollContainerProvider value={mainRef}>
            {!isFullpage && !(dashboard && desktop) && (
              <Header className={dashboard ? "lg:hidden" : undefined} />
            )}
          
            <main
              ref={mainRef}
              id="main-scroll"
              className={cn(
              "flex-1 scroll-smooth flex flex-col min-h-0 relative",
              isAppView || isChatView ? "overflow-hidden" : "overflow-y-auto",
              isFullpage
                ? "" // FullpageFormShell handles its own padding
                : isChatView
                  ? "p-0"
                : isAppView
                  ? "px-0 max-lg:pt-[calc(var(--header-mobile-h)+env(safe-area-inset-top))] lg:pt-0 max-lg:pb-[calc(var(--bottom-nav-h)+0.25rem+max(0.5rem,env(safe-area-inset-bottom)))] md:px-3 md:pb-6 lg:px-6 lg:pb-6"
                : isFormPage
                  ? "px-2 max-lg:pt-[calc(var(--header-mobile-h)+env(safe-area-inset-top))] lg:pt-0 pb-4 lg:px-6 lg:py-6"
                  : isGalleryView
                    ? "pt-0 lg:pb-6"
                    // lg:pb-0 — padding đáy do .main-container lo (1 chủ duy nhất), tránh cộng dồn 24+32=56px.
                  : "px-2 max-lg:pt-[calc(var(--header-mobile-h)+env(safe-area-inset-top))] lg:pt-0 md:px-6 md:pb-6 lg:px-6 lg:pb-0",
              "bg-linear-to-tr from-primary/5 via-transparent to-accent/5"
            )}>
              <PullToRefreshProvider
                scrollRef={mainRef}
                disabled={isAppView || isChatView || isFormPage || isFullpage}
                // Add a flex-child spacer below content when the fixed bottom-nav
                // is showing. main's `padding-bottom` alone doesn't reach
                // scrollHeight (overflow + min-h-0 swallows it), so the last
                // content card was hidden behind the nav.
                bottomNavSpacer={!(isFullpage || isFormPage || isChatView || isGalleryView || isAppView)}
              >
                {children}
              </PullToRefreshProvider>
            </main>

            {!(isFullpage || isFormPage || isChatView || isGalleryView) && <BottomNav role={role} />}
          </ScrollContainerProvider>
        </HeaderSlotsProvider>
      </div>
      </div>
    </MobileNavigationProvider>
  );
}
