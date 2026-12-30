"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { ModalPortal } from "@/components/ui/modal-portal";

interface AnchoredPanelProps {
  anchor: RefObject<HTMLElement | null>;
  onDismiss?: () => void;
  maxHeight?: string;
  align?: "start" | "center";
  matchWidth?: boolean;
  /** A calendar can cover its trigger when neither side fits the whole month. */
  fitContent?: boolean;
  className: string;
  id?: string;
  role?: "tooltip";
  children: ReactNode;
}

// Mount only while open. A portal keeps the panel outside clipping cards and scrollable tables.
export function AnchoredPanel({
  anchor, onDismiss, maxHeight, align = "start", matchWidth, fitContent, className, id, role, children,
}: AnchoredPanelProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onDismiss) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!anchor.current?.contains(target) && !ref.current?.contains(target)) onDismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Dismiss just the popup when it is inside a dialog.
      event.stopPropagation();
      onDismiss();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [anchor, onDismiss]);

  useLayoutEffect(() => {
    const trigger = anchor.current;
    const panel = ref.current;
    if (!trigger || !panel) return;

    const viewport = window.visualViewport;
    const edge = 8;
    // A tooltip must stay reachable as the pointer moves from the trigger to its scroll area.
    const gap = role === "tooltip" ? 0 : 6;
    const position = () => {
      const rect = trigger.getBoundingClientRect();
      const left = (viewport?.offsetLeft ?? 0) + edge;
      const top = (viewport?.offsetTop ?? 0) + edge;
      const right = left + (viewport?.width ?? document.documentElement.clientWidth) - 2 * edge;
      const bottom = top + (viewport?.height ?? window.innerHeight) - 2 * edge;
      const visible = rect.width && rect.bottom > top && rect.top < bottom && rect.right > left && rect.left < right;
      panel.style.visibility = visible ? "visible" : "hidden";
      if (!visible) return;

      panel.style.maxWidth = `${right - left}px`;
      if (matchWidth) panel.style.width = `${rect.width}px`;
      const above = rect.top - gap - top;
      const below = bottom - rect.bottom - gap;
      const contentHeight = panel.scrollHeight + panel.offsetHeight - panel.clientHeight;
      const up = below < contentHeight && above > below;
      const expand = fitContent && Math.max(above, below) < contentHeight;
      const available = `${Math.max(0, expand ? bottom - top : up ? above : below)}px`;
      panel.style.maxHeight = maxHeight ? `min(${available}, ${maxHeight})` : available;
      const x = align === "center" ? rect.left + (rect.width - panel.offsetWidth) / 2 : rect.left;
      panel.style.left = `${Math.max(left, Math.min(x, right - panel.offsetWidth))}px`;
      const y = up ? rect.top - gap - panel.offsetHeight : rect.bottom + gap;
      panel.style.top = `${Math.max(top, Math.min(y, bottom - panel.offsetHeight))}px`;
    };

    const onScroll = (event: Event) => {
      if (!(event.target instanceof Node) || !panel.contains(event.target)) position();
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(trigger);
    observer.observe(panel);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", onScroll, true);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", onScroll, true);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [anchor, align, matchWidth, fitContent, maxHeight, role]);

  return (
    <ModalPortal>
      <div
        ref={ref}
        id={id}
        role={role}
        className={`fixed overflow-y-auto overscroll-contain ${className}`}
        style={{ zIndex: role === "tooltip" ? 60 : "var(--z-dropdown)" }}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </ModalPortal>
  );
}
