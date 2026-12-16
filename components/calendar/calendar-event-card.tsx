"use client";

import { memo } from "react";
import { UnifiedCalendarEvent } from "@/types/calendar.types";
import { Button } from "@/components/ui/button";
import { calendarStyle, eventTime } from "@/lib/utils/calendar-event-presentation";

import { Clock, User, FileText } from "lucide-react";

interface CalendarEventCardProps {
  event: UnifiedCalendarEvent;
  onClick?: () => void;
}

function CalendarEventCardInner({ event, onClick }: CalendarEventCardProps) {
  const timeStr = eventTime(event, true) || "Cả ngày";
  return (
    <Button unstyled type="button" style={calendarStyle(event.backgroundColor)}
      className="w-full text-left p-3 rounded-lg shadow-sm flex flex-col gap-2 cursor-pointer hover:inset-ring hover:inset-ring-current focus-visible:ring-2"
      onClick={onClick}
    >
      <span className="flex justify-between items-start gap-2">
        <span className="font-semibold text-sm line-clamp-2 leading-tight">
          {event.title}
        </span>
      </span>

      <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs mt-1">
        <span className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" />
          <span>{timeStr}</span>
        </span>

        {event.employeeName && (
          <span className="flex items-center gap-1.5">
            <User className="w-3.5 h-3.5" />
            <span className="truncate max-w-30">{event.employeeName}</span>
          </span>
        )}
      </span>

      {event.groupLabel && (
        <span className="flex items-center gap-1.5 text-xs">
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{event.groupLabel}</span>
        </span>
      )}
    </Button>
  );
}

export const CalendarEventCard = memo(CalendarEventCardInner);
