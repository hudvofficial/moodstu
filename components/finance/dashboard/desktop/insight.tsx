"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CompactDialog } from "@/components/ui/compact-dialog";

export function Insight({ title, className, metric, trigger, children }: {
  title: string; className: string; metric?: string; trigger: ReactNode; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button unstyled className={className} data-metric={metric} data-da-search={metric ? title : undefined} aria-haspopup="dialog"
        onClick={() => setOpen(true)}>{trigger}</Button>
      {open && (
        <CompactDialog title={title} close={close}>
          <div className="fd-insight">
            <div className="flex items-center justify-between gap-3">
              <h2>{title}</h2>
              <Button unstyled className="da-control" onClick={close} aria-label="Đóng"><X size={16} /></Button>
            </div>
            {children}
          </div>
        </CompactDialog>
      )}
    </>
  );
}
