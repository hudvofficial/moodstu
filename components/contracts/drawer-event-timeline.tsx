"use client";

/**
 * 📅 DrawerEventTimeline — 4-stage vertical stepper for contract events
 *
 * Shows: ngay_chup → ngay_to_chuc → hau_ky → giao_san_pham
 * Each with date, location, and status badge.
 * Data: contract_events[] from getContractById() join.
 *
 * SSOT: All display labels from types/contract-constants.ts
 */

import { CheckCircle, Clock, Circle } from "lucide-react";
import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { updateEventStatus } from "@/app/actions/contract-event-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { contractKeys, markContractSelfMutation } from "@/lib/hooks/use-contract-queries";
import { runOptimisticMutation } from "@/lib/optimistic-mutation";
import { toast } from "sonner";
import { formatDate } from "@/lib/utils";
import { getTodayInTimeZone } from "@/lib/studio-date";
import { EVENT_TYPE_MAP, TASK_STATUS_MAP } from "@/types/contract-constants";
import type { EventType, TaskStatus } from "@/types/contract";

// ─── TYPES ───────────────────────────────────────

interface ContractEvent {
  id: string;
  event_type: string;
  title: string | null;
  event_date: string | null;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  deadline?: string | null;
  location: string | null;
  status: string;
  notes?: string | null;
  sort_order?: number;
}

interface DrawerEventTimelineProps {
  contractId?: string;
  events: ContractEvent[];
}

type DrawerExtraShape = Awaited<
  ReturnType<typeof import("@/lib/client-direct/contract-drawer").fetchContractDrawerExtraClient>
>["data"];

const NEXT_STATUS: Record<
  Exclude<TaskStatus, "da_huy">,
  Exclude<TaskStatus, "da_huy">
> = {
  chua_lam: "dang_lam",
  dang_lam: "hoan_thanh",
  hoan_thanh: "chua_lam",
};

// ─── STATUS ICON (uses TaskStatus from SSOT) ─────

function getStatusIcon(status: string) {
  const s = status as TaskStatus;
  if (s === "hoan_thanh") return <CheckCircle className="w-4 h-4 text-success" />;
  if (s === "dang_lam") return <Clock className="w-4 h-4 text-warning" />;
  return <Circle className="w-4 h-4 text-text-muted" />;
}

// ─── COMPONENT ───────────────────────────────────

export function DrawerEventTimeline({ contractId, events }: DrawerEventTimelineProps) {
  const queryClient = useQueryClient();

  const handleStatusChange = useCallback(async (event: ContractEvent) => {
    if (!contractId || event.status === "da_huy") return;

    const currentStatus = event.status as Exclude<TaskStatus, "da_huy">;
    const nextStatus = NEXT_STATUS[currentStatus];
    const autoDeliveryDate =
      event.event_type === "giao_san_pham" && nextStatus === "hoan_thanh" && !event.event_date
        ? getTodayInTimeZone()
        : null;

    await runOptimisticMutation({
      apply: () => {
        markContractSelfMutation();
        queryClient.setQueryData(
          contractKeys.drawerExtra(contractId),
          (old: DrawerExtraShape | undefined) =>
            old
              ? {
                  ...old,
                  events: old.events.map((cachedEvent) =>
                    cachedEvent.id === event.id
                      ? {
                          ...cachedEvent,
                          status: nextStatus,
                          ...(autoDeliveryDate ? { event_date: autoDeliveryDate } : {}),
                        }
                      : cachedEvent,
                  ),
                }
              : old,
        );
      },
      rollback: () => {
        queryClient.setQueryData(
          contractKeys.drawerExtra(contractId),
          (old: DrawerExtraShape | undefined) =>
            old
              ? {
                  ...old,
                  events: old.events.map((cachedEvent) =>
                    cachedEvent.id === event.id
                      ? { ...cachedEvent, status: currentStatus, event_date: event.event_date }
                      : cachedEvent,
                  ),
                }
              : old,
        );
      },
      action: () => updateEventStatus(event.id, nextStatus),
      onError: (error) => {
        toast.error(
          error instanceof Error
            ? error.message
            : "Lỗi cập nhật trạng thái sự kiện",
        );
      },
    });
  }, [contractId, queryClient]);
  if (!events || events.length === 0) {
    return (
      <section className="card-base p-4">
        <h4 className="section-heading text-text-secondary mb-3">
          Lịch sự kiện
        </h4>
        <p className="text-body-sm text-text-muted italic">
          Chưa có lịch sự kiện
        </p>
      </section>
    );
  }

  // Persisted sort_order is the business sequence; event type is fallback for legacy rows.
  const sortedEvents = [...events].sort((a, b) => {
    if (a.sort_order !== undefined && b.sort_order !== undefined && a.sort_order !== b.sort_order) {
      return a.sort_order - b.sort_order;
    }
    const orderA = EVENT_TYPE_MAP[a.event_type as EventType]?.order ?? 99;
    const orderB = EVENT_TYPE_MAP[b.event_type as EventType]?.order ?? 99;
    return orderA - orderB;
  });

  return (
    <section className="card-base p-4">
      <h4 className="section-heading text-text-secondary mb-3">
        Lịch sự kiện
      </h4>

      <div className="flex flex-col">
        {sortedEvents.map((event, idx) => {
          const config = EVENT_TYPE_MAP[event.event_type as EventType] || {
            label: event.title || event.event_type,
            icon: "📋",
            color: "text-text-secondary",
            order: 99,
          };
          const statusInfo = TASK_STATUS_MAP[event.status as TaskStatus];
          const statusLabel = statusInfo?.label || "Chờ";
          const isLast = idx === sortedEvents.length - 1;
          const todayStr = new Date().toLocaleDateString("en-CA");
          const comparisonDate = (event.deadline ?? event.event_date ?? "").slice(0, 10);
          const isOverdue =
            event.status !== "hoan_thanh" &&
            event.status !== "da_huy" &&
            comparisonDate !== "" &&
            comparisonDate < todayStr;
          // Badge đồng bộ style với status hợp đồng; icon trạng thái đã có ở stepper trái.
          const statusVariant = statusInfo?.variant === "muted" ? "neutral" : statusInfo?.variant ?? "neutral";
          const statusControl = event.status === "da_huy" || !contractId ? (
            <Badge variant={statusVariant}>{statusLabel}</Badge>
          ) : (
            <Button
              unstyled
              type="button"
              onClick={() => void handleStatusChange(event)}
              className="cursor-pointer shrink-0 transition-transform active:scale-95"
            >
              <Badge variant={statusVariant}>{statusLabel}</Badge>
            </Button>
          );

          return (
            <div key={event.id} className="flex gap-3">
              {/* Stepper line + icon */}
              <div className="flex flex-col items-center">
                <div className="mt-0.5">{getStatusIcon(event.status)}</div>
                {!isLast && (
                  <div className="w-px flex-1 bg-border/50 my-1" />
                )}
              </div>

              {/* Content — 1 dòng cho mọi trạng thái (tiết kiệm chiều cao drawer) */}
              <div className={`flex-1 min-w-0 ${isLast ? "" : "pb-2"}`}>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-body-sm leading-none shrink-0">{config.icon}</span>
                  <span className="text-body-sm font-medium text-text-main truncate">
                    {config.label}
                  </span>
                  {event.event_date ? (
                    <span className={`text-caption shrink-0 ${isOverdue ? "text-error" : "text-text-muted"}`}>
                      · {formatDate(event.event_date)}
                      {event.start_time && ` ${event.start_time.slice(0, 5)}`}
                      {event.start_time && event.end_time && `–${event.end_time.slice(0, 5)}`}
                    </span>
                  ) : (
                    event.status !== "hoan_thanh" && (
                      <span className="text-caption text-text-muted italic shrink-0">
                        · Chưa xếp lịch
                      </span>
                    )
                  )}
                  {event.status !== "hoan_thanh" &&
                    event.status !== "da_huy" &&
                    event.deadline && (
                      <span className={`text-caption shrink-0 ${isOverdue ? "text-error" : "text-text-muted"}`}>
                        · Hạn {formatDate(event.deadline)}
                      </span>
                    )}
                  {event.location && (
                    <span className="text-caption text-text-muted truncate">
                      · {event.location}
                    </span>
                  )}
                  <span className="ml-auto shrink-0">{statusControl}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
