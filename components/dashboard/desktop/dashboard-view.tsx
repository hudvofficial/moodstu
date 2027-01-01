"use client";

import type { ReactNode } from "react";
import { useDesktopViewport } from "@/hooks/use-mobile";

export function DashboardView({ children, desktop }: { children: ReactNode; desktop: ReactNode }) {
  const wide = useDesktopViewport();
  // CSS selects the first paint. Unmount the inactive tree once the viewport is known.
  return (
    <>
      {wide !== false && <div className="hidden lg:contents">{desktop}</div>}
      {wide !== true && <div className="contents lg:hidden">{children}</div>}
    </>
  );
}
