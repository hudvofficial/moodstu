"use client";

/**
 * 📦 Drawer — Shared slide panel
 *
 * Desktop: side drawer from right (480px default)
 * Mobile: bottom sheet (85vh, rounded top, drag handle)
 * Portal rendered, overlay click + Escape to close, body scroll lock.
 */

import { useEffect, useCallback, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// ─── TYPES ───────────────────────────────────────

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  /** Optional badge rendered next to the title (e.g. status badge) */
  titleBadge?: ReactNode;
  /** Optional element rendered at the right side of header (e.g. print button) */
  headerRight?: ReactNode;
  children: ReactNode;
  /** 
   * Pre-defined sizes ensuring project-wide consistency 
   * md: 480px (Gold Standard - Default)
   * lg: 600px (Forms / CRM detail / Multi-column content)
   */
  size?: "md" | "lg";
  /** Bảng quản lý rộng: căn giữa từ 1024px, giữ drawer/sheet ở màn nhỏ. */
  centeredOnDesktop?: boolean;
  /** Tạm ngưng tương tác khi hộp thoại xác nhận đang mở đè lên. */
  suspended?: boolean;
  /** 
   * Desktop panel width — deprecated in favor of `size` prop.
   * Retained for backward-compatibility. 
   */
  width?: string;
}

// ─── HOOK: Body scroll lock ─────────────────────

function useBodyScrollLock(isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return;
    const scrollY = window.scrollY;
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.position = "";
      document.body.style.top = "";
      document.body.style.width = "";
      document.body.style.overflow = "";
      window.scrollTo(0, scrollY);
    };
  }, [isOpen]);
}

// ─── COMPONENT ───────────────────────────────────

export function Drawer({
  isOpen,
  onClose,
  title,
  titleBadge,
  headerRight,
  children,
  size = "md",
  centeredOnDesktop = false,
  suspended = false,
  width,
}: DrawerProps) {
  const desktopPanelRef = useRef<HTMLElement>(null);
  const mobilePanelRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const desktopTitleId = `${titleId}-desktop`;
  const mobileTitleId = `${titleId}-mobile`;

  // Resolve width based on size, fallback to explicit 'width' prop if provided
  const resolvedWidth = width || (size === "lg" ? "600px" : "480px");

  const getActivePanel = useCallback(() => {
    if (centeredOnDesktop || (typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches)) {
      return desktopPanelRef.current;
    }
    return mobilePanelRef.current;
  }, [centeredOnDesktop]);

  // Escape key
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    },
    [onClose]
  );

  useEffect(() => {
    if (!isOpen || suspended) return;
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, suspended, handleKeyDown]);

  // Body scroll lock
  useBodyScrollLock(isOpen);

  // Restore focus and move focus into the active panel when opened.
  useEffect(() => {
    if (!isOpen) return;

    const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const rafId = window.requestAnimationFrame(() => {
      getActivePanel()?.focus();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      previousActive?.focus();
    };
  }, [getActivePanel, isOpen]);

  const trapFocus = useCallback((container: HTMLElement, backwards: boolean, preventDefault: () => void) => {
    const focusables = Array.from(container.querySelectorAll<HTMLElement>(
      "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
    )).filter((element) => element.getClientRects().length > 0 && !element.matches(":disabled, [tabindex='-1']"));
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (backwards && (document.activeElement === first || document.activeElement === container)) {
      preventDefault();
      last.focus();
    } else if (!backwards && (document.activeElement === last || document.activeElement === container)) {
      preventDefault();
      first.focus();
    }
  }, []);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex" inert={suspended || undefined}>
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-black/30 transition-opacity duration-200"
        onClick={onClose}
        aria-hidden
      />

      {/* ── Desktop: Side panel from right ── */}
      <aside
        ref={desktopPanelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? desktopTitleId : undefined}
        aria-label={title ? undefined : "Chi tiết"}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            trapFocus(e.currentTarget, e.shiftKey, () => e.preventDefault());
          }
        }}
        className={cn(
          "flex-col fixed bg-bg-base shadow-md z-10 outline-none",
          centeredOnDesktop
            ? "flex inset-x-0 bottom-0 h-[85dvh] w-full rounded-t-2xl animate-slide-in-up md:top-0 md:left-auto md:h-full md:w-[min(var(--drawer-width),90vw)] md:rounded-l-2xl md:rounded-r-none md:animate-slide-in-right lg:inset-auto lg:relative lg:m-auto lg:h-[min(88dvh,880px)] lg:w-[min(1120px,calc(100vw-3rem))] lg:rounded-2xl lg:animate-modal-in"
            : "hidden md:flex right-0 top-0 h-full rounded-l-2xl animate-slide-in-right",
        )}
        style={centeredOnDesktop ? { "--drawer-width": resolvedWidth } as CSSProperties : { width: resolvedWidth, maxWidth: "90vw" }}
      >
        {centeredOnDesktop && <div className="flex justify-center pt-3 pb-1 md:hidden"><div className="h-1 w-10 rounded-full bg-border/50" /></div>}
        {/* Header */}
        {title && (
          <div className={cn("flex items-center justify-between shrink-0 border-b border-border", centeredOnDesktop ? "px-5 pb-3 md:px-6 md:py-4 lg:py-2" : "px-6 py-4")}>
            <div className="flex items-center gap-2.5 min-w-0">
              <h2 id={desktopTitleId} className="text-h3 truncate">{title}</h2>
              {titleBadge}
            </div>
            <div className="flex items-center gap-1">
              {headerRight}
              <Button
                unstyled
                onClick={onClose}
                className={`flex size-8 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-black/5 hover:text-text-primary ${centeredOnDesktop ? "lg:size-11" : ""}`}
                aria-label="Đóng"
              >
                <X className="size-[18px]" />
              </Button>
            </div>
          </div>
        )}

        {/* Content — scrollable */}
        <div className={cn("flex-1 overflow-y-auto pb-6", centeredOnDesktop ? "px-5 pt-4 md:px-6 md:pt-5 lg:flex lg:min-h-0 lg:flex-col lg:pt-3 lg:pb-4" : "px-6 pt-5")}>{children}</div>
      </aside>

      {/* ── Mobile: Bottom sheet ── */}
      {!centeredOnDesktop && <aside
        ref={mobilePanelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? mobileTitleId : undefined}
        aria-label={title ? undefined : "Chi tiết"}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            trapFocus(e.currentTarget, e.shiftKey, () => e.preventDefault());
          }
        }}
        className="md:hidden flex flex-col fixed bottom-0 left-0 right-0 bg-bg-base shadow-md rounded-t-2xl z-10 animate-slide-in-up outline-none"
        style={{ height: "85vh", outline: "none" }}
        tabIndex={-1}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-3 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-border/50" />
        </div>

        {/* Header */}
        {title && (
          <div className="flex items-center justify-between px-5 pb-3 shrink-0 border-b border-border">
            <div className="flex items-center gap-2 min-w-0">
              <h2 id={mobileTitleId} className="text-h3 truncate">{title}</h2>
              {titleBadge}
            </div>
            <div className="flex items-center gap-1">
              {headerRight}
              <Button
                unstyled
                onClick={onClose}
                className="flex size-8 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-black/5 hover:text-text-primary"
                aria-label="Đóng"
              >
                <X className="size-[18px]" />
              </Button>
            </div>
          </div>
        )}

        {/* Content — scrollable */}
        <div className="flex-1 overflow-y-auto px-5 pt-4 pb-6">{children}</div>
      </aside>}
    </div>,
    document.body
  );
}
