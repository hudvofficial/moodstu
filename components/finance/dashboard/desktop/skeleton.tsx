import { MetricsSkeleton, PanelSkeleton } from "@/components/dashboard/desktop/dashboard-skeleton";
import "./finance.css";

export function FinancePanelsSkeleton() {
  return (
    <>
      <MetricsSkeleton />
      <div className="da-panels fd-panels">
        <PanelSkeleton /><PanelSkeleton /><PanelSkeleton /><PanelSkeleton />
      </div>
    </>
  );
}
