"use client";

import { type ReactNode } from "react";
import NotificationBell from "@/components/layout/NotificationBell";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { getInitials } from "@/lib/utils";
import "@/components/dashboard/desktop/desktop.css";
import "./contracts.css";

export function ContractTools() {
  return (
    <>
      <ThemeToggle />
      <NotificationBell />
      <span className="da-separator" />
    </>
  );
}

export function ClientAvatar({ name, service }: { name: string; service?: string | null }) {
  return <span aria-hidden className="ct-avatar" data-service={service}>{getInitials(name)}</span>;
}

export function ContractWorkspace({ children, view }: {
  children: ReactNode;
  view: "list" | "detail";
}) {
  return <div className={`da-board ct-page ct-${view}`}>{children}</div>;
}
