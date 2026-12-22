"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Printer, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { InventoryTransaction } from "@/types/inventory";
import { inventoryReceiptHref } from "./inventory-print";

const StockOutPreview = dynamic(() => import("./stock-out-preview"));

export function InventoryPrintActions({ txn, compact = false }: { txn: InventoryTransaction; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const receipt = inventoryReceiptHref(txn);
  const stockOut = txn.transaction_type === "stock_out";
  if (!stockOut && !receipt) return null;

  const button = compact ? "btn-icon text-text-secondary" : "flex items-center gap-1.5 text-xs text-interactive min-h-10";
  return (
    <>
      {stockOut && <Button unstyled className={button} title="In phiếu xuất kho" aria-label="In phiếu xuất kho"
        onClick={(event) => { event.stopPropagation(); setOpen(true); }}>
        <Printer size={compact ? 20 : 16} strokeWidth={1.75} />{!compact && "In phiếu xuất kho"}
      </Button>}
      {receipt && <Button unstyled className={button} title="In phiếu thu" aria-label="In phiếu thu"
        onClick={(event) => { event.stopPropagation(); window.open(receipt, "_blank", "noopener"); }}>
        <ReceiptText size={compact ? 20 : 16} strokeWidth={1.75} />{!compact && "In phiếu thu"}
      </Button>}
      {stockOut && open && <StockOutPreview txn={txn} onClose={() => setOpen(false)} />}
    </>
  );
}
