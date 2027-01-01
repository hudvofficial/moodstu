import "./desktop.css";

export function MetricsSkeleton() {
  return (
    <div className="da-metrics" aria-busy="true">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="da-card da-metric da-skeleton" />
      ))}
    </div>
  );
}

export function PanelSkeleton() {
  return <div className="da-card da-skeleton" aria-busy="true" />;
}

export function DesktopSkeleton() {
  return (
    <div className="da-board" aria-label="Đang tải tổng quan" aria-busy="true">
      <div className="da-bar"><h1>Tổng quan</h1></div>
      <MetricsSkeleton />
      <div className="da-panels">
        <PanelSkeleton />
        <PanelSkeleton />
        <PanelSkeleton />
        <PanelSkeleton />
      </div>
    </div>
  );
}
