import { Button } from "@/components/ui/button";
import { calendarStyle, eventTime } from "@/lib/utils/calendar-event-presentation";
import { useDraggable } from "@dnd-kit/core";
import { type UnifiedCalendarEvent } from "@/types/calendar.types";
import { GripVertical } from "lucide-react";

interface DraggableEventProps {
  event: UnifiedCalendarEvent;
  isOverlay?: boolean;
  continuesPrior?: boolean;
  continuesNext?: boolean;
  compact?: boolean;
  dense?: boolean;
  onClick?: () => void;
}

export function DraggableEvent({
  event,
  isOverlay,
  continuesPrior,
  continuesNext,
  compact = false,
  dense = false,
  onClick,
}: DraggableEventProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: isOverlay ? "overlay-" + event.id : event.id,
      data: { event },
      disabled: !event.draggable || isOverlay,
    });

  // Khi đang drag thực sự, làm mờ đi item gốc để nhìn thấy Overlay rõ nhất
  const style =
    transform && !isOverlay
      ? {
          opacity: isDragging ? 0.4 : 1,
        }
      : {};

  const clock = !continuesPrior && !dense ? eventTime(event) : "";
  let marginClasses = "mx-1";
  let radiusClasses = "rounded-md";

  if (continuesPrior && continuesNext) {
    marginClasses = "mx-0";
    radiusClasses = "rounded-none";
  } else if (continuesPrior) {
    marginClasses = "ml-0 mr-1";
    radiusClasses = "rounded-l-none rounded-r-md";
  } else if (continuesNext) {
    marginClasses = "ml-1 mr-0";
    radiusClasses = "rounded-l-md rounded-r-none";
  }

  const layoutClasses = compact
    ? dense
      ? "flex items-center px-1 py-0 h-[15px] min-h-[15px] max-h-[15px]"
      : "flex items-center px-1.5 py-0 h-[22px] min-h-[22px] max-h-[22px]"
    : "flex items-center px-1.5 h-[26px] min-h-[26px] max-h-[26px]";
  return (
    <div ref={setNodeRef}
      style={{ ...style, ...calendarStyle(event.backgroundColor) }}
      className={`relative group @container min-w-0 flex-1 select-none overflow-hidden font-medium hover:inset-ring hover:inset-ring-current focus-within:ring-2 focus-within:ring-offset-1 focus-within:ring-primary active:inset-ring-2 active:inset-ring-current
        ${layoutClasses} ${radiusClasses} ${marginClasses} ${dense ? "text-micro" : "text-sm"}
        ${isOverlay ? "shadow-lg z-50" : ""}`}
    >
      <Button unstyled type="button" title={[clock, event.title, event.employeeName || event.groupLabel].filter(Boolean).join(" · ")}
        className="flex h-full w-full items-center gap-1 min-w-0 text-left cursor-pointer leading-tight focus-visible:outline-none"
        onClick={e => { e.stopPropagation(); if (!isDragging) onClick?.(); }}>
        {clock && <span className="calendar-event-time shrink-0 text-xs font-semibold tabular-nums">{clock}</span>}
        <span className="truncate">{event.title}</span>
        {!compact && (event.employeeName || event.groupLabel) && <span className="truncate text-xs">· {event.employeeName || event.groupLabel}</span>}
      </Button>
      {event.draggable && !isOverlay && (
        <Button unstyled type="button" {...listeners} {...attributes} aria-label={"Kéo " + event.title}
          style={{backgroundColor:"inherit"}}
          className="absolute right-0 inset-y-0 grid place-items-center w-4 cursor-move opacity-0 group-hover:opacity-100 focus-visible:opacity-100 touch-none"
          onClick={e => e.stopPropagation()}>
          <GripVertical className="w-3 h-3" />
        </Button>
      )}
    </div>
  );
}
