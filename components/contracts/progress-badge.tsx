"use client";

/**
 * 📊 ProgressBadge — Work progress bar + fraction indicator
 *
 * Port from V1 NextActionBadge.tsx → V2 (Lucide icons, earth-tone)
 *
 * Shows:
 * - Progress bar with color: green(100%), red(overdue), blue(>50%), orange(<50%)
 * - Fraction "3/8" count
 * - Next task label or "Hoàn tất"
 * - Overdue warning icon
 * - Hover tooltip: grouped by Tiền kỳ / Sản xuất / Hậu kỳ
 */

import { AnchoredPanel } from "@/components/ui/anchored-panel";
import { useContractHint } from "./use-contract-hint";
import { CheckCircle, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { isDone, IN_PROGRESS_STATUS, CANCELLED_STATUS } from "@/constants/work-statuses";
import { getWorkTypeLabel, getTaskStatusLabel } from "@/types/contract-constants";
import type { WorkType, TaskStatus } from "@/types/contract";
// V2 DB uses work_tasks table — define inline for backward compat
interface WorkProgressTask {
  id: string;
  contract_id?: string;
  work_type: string;
  assigned_to?: string | null;
  deadline: string | null;
  status: string;
  cost?: number;
  notes?: string | null;
  employees?: { id: string; full_name: string } | null;
}

// ─── CONSTANTS (V2 snake_case enums) ────────────────────

const PRE_PRODUCTION = ["concept", "kich_ban"];
const ON_SET = ["chup_anh", "quay_phim", "makeup", "tro_ly", "cameraman"];
const POST_PRODUCTION = ["hau_ky_anh", "dung_phim", "retouch", "premiere", "bien_tap"];



// ─── PROGRESS CALC ──────────────────────────────────────

export interface ProgressInfo {
  completed: number;
  total: number;
  pct: number;
  nextTask: WorkProgressTask | null;
  isOverdue: boolean;
}

export function getProgressInfo(tasks: WorkProgressTask[]): ProgressInfo | null {
  if (!tasks.length) return null;
  const active = tasks.filter((t) => t.status !== CANCELLED_STATUS);
  if (!active.length) return null;

  const completed = active.filter((t) => isDone(t.status)).length;
  const now = new Date();
  const pending = active
    .filter((t) => !isDone(t.status) && t.deadline)
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime());

  const nextTask = pending[0] || null;
  const isOverdue = pending.some((t) => {
    const d = new Date(t.deadline!);
    return d < now && d.toDateString() !== now.toDateString();
  });

  return { completed, total: active.length, pct: Math.round((completed / active.length) * 100), nextTask, isOverdue };
}

// ─── COMPONENT ──────────────────────────────────────────

export default function ProgressBadge({ tasks = [], desktop = false }: { tasks: WorkProgressTask[]; desktop?: boolean }) {
  const progress = getProgressInfo(tasks);

  const groups = {
    "Tiền kỳ": tasks.filter((t) => PRE_PRODUCTION.includes(t.work_type)),
    "Sản xuất": tasks.filter((t) => ON_SET.includes(t.work_type)),
    "Hậu kỳ": tasks.filter((t) => POST_PRODUCTION.includes(t.work_type)),
  };

  // Color logic
  const barColor = progress
    ? progress.pct === 100
      ? "bg-success"
      : progress.isOverdue
        ? "bg-error"
        : progress.pct > 50
          ? "bg-info"
          : "bg-warning"
    : "";

  const textColor = progress
    ? progress.pct === 100
      ? "text-success"
      : progress.isOverdue
        ? "text-error"
        : progress.pct > 50
          ? "text-info"
          : "text-warning"
    : "";

  const { isOpen, triggerProps, panelProps } = useContractHint();

  // No tasks
  if (!progress) {
    if (desktop) return <small>Chưa có việc</small>;
    return (
      <div className="flex items-center justify-center px-3 py-2 rounded-md min-w-30 text-center shadow-xs bg-bg-hover opacity-50">
        <span className="text-tiny font-medium text-text-muted italic">Chưa có task</span>
      </div>
    );
  }

  return (
    <div {...triggerProps} aria-label="Tiến độ công việc" className="inline-block w-full" tabIndex={desktop ? 0 : undefined}>
      {desktop ? (
        <div className="ct-progress" data-status={progress.pct === 100 ? "done" : progress.isOverdue ? "late" : "active"}>
          <span className="ct-track"><i style={{ width: String(progress.pct) + "%" }} /></span>
          {progress.completed}/{progress.total}
          {progress.isOverdue && <AlertTriangle aria-label="Quá hạn" size={12} />}
        </div>
      ) : (
        <div
          className={`flex flex-col gap-1 px-2 py-1.5 rounded-md min-w-30 cursor-help transition-all ${
            progress.pct === 100
              ? "bg-success/10"
              : progress.isOverdue
                ? "bg-error/10"
                : "bg-bg-hover shadow-xs"
          }`}
        >
          {/* Row 1: Progress bar + Counter */}
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 rounded-full bg-border/30 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                style={{ width: `${progress.pct}%` }}
              />
            </div>
            <span className={`text-xs font-bold shrink-0 ${textColor}`}>
              {progress.completed}/{progress.total}
            </span>
          </div>

          {/* Row 2: Status label */}
          <div className="flex items-center justify-between">
            {progress.pct === 100 ? (
              <span className="text-tiny font-bold text-success flex items-center gap-1">
                <CheckCircle className="w-3 h-3" />
                Hoàn tất
              </span>
            ) : progress.nextTask ? (
              <span className={`text-tiny font-medium truncate max-w-24 ${textColor}`}>
                → {getWorkTypeLabel(progress.nextTask.work_type as WorkType)}
              </span>
            ) : (
              <span className="text-tiny text-text-muted">Chờ phân công</span>
            )}
            {progress.isOverdue && (
              <AlertTriangle className="w-3.5 h-3.5 text-error animate-pulse shrink-0" />
            )}
          </div>
        </div>
      )}
      {isOpen && (
        <AnchoredPanel {...panelProps} className="w-56 bg-bg-card rounded-lg shadow-xl p-3 text-left">
          <div className="space-y-3">
            {Object.entries(groups).map(
              ([groupName, groupTasks]) =>
                groupTasks.length > 0 && (
                  <div key={groupName}>
                    <div className="text-overline text-primary/60 mb-1.5 flex items-center gap-2">
                      <span>{groupName}</span>
                      <span className="h-px flex-1 bg-primary/10" />
                    </div>
                    <ul className="space-y-1.5">
                      {groupTasks.map((t) => {
                        const taskDone = isDone(t.status);
                        const isOverdue = t.deadline && new Date(t.deadline) < new Date() && !taskDone;
                        return (
                          <li key={t.id} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  taskDone ? "bg-success" : isOverdue ? "bg-error animate-pulse" : "bg-info"
                                }`}
                              />
                              <span className={`truncate ${taskDone ? "text-text-muted line-through" : "text-text-main"}`}>
                                {getWorkTypeLabel(t.work_type as WorkType)}
                              </span>
                            </div>
                            <Badge
                              variant={
                                taskDone
                                  ? "success"
                                  : t.status === IN_PROGRESS_STATUS
                                    ? "info"
                                    : "warning"
                              }
                            >
                              {getTaskStatusLabel(t.status as TaskStatus)}
                            </Badge>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ),
            )}
          </div>
        </AnchoredPanel>
      )}
    </div>
  );
}
