"use client";

import { useId, useRef, useState, type HTMLAttributes } from "react";

// Touch already opens the contract. Show the extra details for hover and keyboard focus.
export function useContractHint() {
  const anchor = useRef<HTMLDivElement>(null);
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const close = () => setOpen(false);
  const handlers: HTMLAttributes<HTMLDivElement> = {
    "aria-describedby": isOpen ? id : undefined,
    onPointerEnter: (event) => {
      if (event.pointerType !== "touch") setOpen(true);
    },
    onPointerLeave: close,
    onFocus: (event) => {
      if (event.currentTarget.matches(":focus-visible")) setOpen(true);
    },
    onBlur: close,
    onClick: close,
    onKeyDown: (event) => {
      if (event.key === "Escape") close();
    },
  };
  return {
    isOpen,
    triggerProps: { ...handlers, ref: anchor },
    panelProps: { anchor, id, role: "tooltip" as const, align: "center" as const },
  };
}
