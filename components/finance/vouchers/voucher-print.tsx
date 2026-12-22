"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/** Escape fixed-height app shells and modal scroll locks. Only the active sheet reaches paper. */
export function VoucherPrint({ paper, children }: {
  paper: "A4 portrait" | "A4 landscape" | "A5 portrait";
  children: ReactNode;
}) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="voucher-print" style={{ display: "none" }}>
      <style>{`
        @media print {
          @page { size: ${paper}; margin: 6mm; }
          html, body {
            display: block !important; position: static !important;
            height: auto !important; min-height: 0 !important; overflow: visible !important;
            margin: 0 !important; padding: 0 !important; background: white !important;
          }
          body > :not(.voucher-print) { display: none !important; }
          body > .voucher-print { display: block !important; }
        }
      `}</style>
      {children}
    </div>, document.body,
  );
}
