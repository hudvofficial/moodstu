import { scheduleColor } from "@/lib/utils/calendar-event-presentation";
import { useState, useMemo, useCallback } from "react";
import { useSWR, cacheKeys } from "@/lib/swr";
import {
  fetchCalendarEvents,
  fetchCalendarFilterEmployees,
  fetchCalendarGoogleSnapshot,
  checkGoogleCalendarStatus,
} from "@/app/actions/calendar-queries";
import { useRealtimeSignal } from "@/hooks/use-realtime-signal";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CALENDAR_STATUS_ORDER, getCalendarStatusLabel } from "@/lib/utils/calendar-utils";
import type { CalendarViewMode } from "@/types/calendar.types";

const CALENDAR_VIEW_MODES: CalendarViewMode[] = ["month", "week", "day"];

function parseInitialDate(searchParams: URLSearchParams) {
  const dateParam = searchParams.get("date");
  if (!dateParam || !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) return new Date();

  const parsed = new Date(`${dateParam}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function parseInitialViewMode(searchParams: URLSearchParams): CalendarViewMode {
  const viewParam = searchParams.get("view");
  return CALENDAR_VIEW_MODES.includes(viewParam as CalendarViewMode)
    ? (viewParam as CalendarViewMode)
    : "month";
}

function toDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDateKey(value: string) {
  const datePart = value.split("T")[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return null;
  const [year, month, day] = datePart.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getEventDateKeys(startValue: string, endValue: string | null) {
  const startDate = parseDateKey(startValue);
  if (!startDate) return [];

  const endDate = endValue ? parseDateKey(endValue) : null;
  if (!endDate || endDate < startDate) return [toDateKey(startDate)];

  const inclusiveEnd = new Date(endDate);
  if (!endValue?.includes("T")) {
    inclusiveEnd.setDate(inclusiveEnd.getDate() - 1);
  }

  if (inclusiveEnd < startDate) return [toDateKey(startDate)];

  const keys: string[] = [];
  const cursor = new Date(startDate);
  while (cursor <= inclusiveEnd && keys.length < 366) {
    keys.push(toDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return keys;
}

export function useCalendarData() {
  "use no memo"; // Opt out of React Compiler — 19 hooks + conditional SWR keys; companion fix for CalendarWrapper Sentry error (2026-06-09)
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [currentDate, setCurrentDateState] = useState(() => parseInitialDate(searchParams));
  const [viewMode, setViewModeState] = useState<CalendarViewMode>(() => parseInitialViewMode(searchParams));
  
  // Advanced Filter state
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);

  const month = currentDate.getMonth() + 1;
  const year = currentDate.getFullYear();

  const { data, error, isLoading, isValidating, mutate } = useSWR(
    cacheKeys.calendar(month, year, viewMode),
    () => fetchCalendarEvents(month, year, viewMode)
  );

  const { data: employeesData } = useSWR(
    "calendar-filter-employees",
    async () => {
      const res = await fetchCalendarFilterEmployees();
      if (!res.success) return [];
      return res.data;
    }
  );

  const { data: isGoogleConnected, isLoading: isGoogleStatusLoading, error: googleStatusError, mutate: mutateGoogleStatus } = useSWR(
    "calendar-google-connected",
    async () => {
      const res = await checkGoogleCalendarStatus();
      if (!res.success) throw new Error("Không thể kiểm tra trạng thái kết nối Google Calendar.");
      return res.data;
    }
  );

  const { data: googleData, isLoading: isGoogleLoading, error: googleError, mutate: mutateGoogle } = useSWR(
    isGoogleConnected ? cacheKeys.calendarGoogle(month, year, viewMode) : null,
    async () => {
      const res = await fetchCalendarGoogleSnapshot(month, year, viewMode);
      if (!res.success) throw new Error(res.error || "Không thể tải Google Calendar.");
      return res.data;
    },
  );

  useRealtimeSignal("schedules", {
    cacheKeys: [cacheKeys.calendar(month, year, viewMode)],
    debounceMs: 750,
  });

  useRealtimeSignal("work_tasks", {
    cacheKeys: [cacheKeys.calendar(month, year, viewMode)],
    debounceMs: 750,
  });

  useRealtimeSignal("google_sync_queue", {
    cacheKeys: [cacheKeys.calendarGoogle(month, year, viewMode)],
    debounceMs: 750,
  });

  const rawEvents = useMemo(() => {
    // Global SWR keepPreviousData may return events from the *previous* month/view.
    // Don't expose those while the requested key is loading or has failed.
    const internalEvents = !isLoading && !error && data?.success ? data.data : [];
    const snapshot = isGoogleConnected && !isGoogleLoading && !googleError ? googleData : undefined;
    return [...internalEvents.map(event => {
      if (event.source !== "schedule" || !snapshot) return event;
      return { ...event, backgroundColor: scheduleColor(event, snapshot) };
    }), ...(snapshot?.events || [])];
  }, [data, googleData, isLoading, isGoogleLoading, isGoogleConnected, error, googleError]);
  const serverError = data && !data.success ? data.error : null;
  const employeeNameById = useMemo(() => {
    return new Map((employeesData || []).map((e: { id: string; full_name: string }) => [e.id, e.full_name]));
  }, [employeesData]);

  // Filter client-side based on SSOT state
  const filteredEvents = useMemo(() => {
    return rawEvents
      .map(event => {
        // P3 Fix: Map employee name locally using the fetched employees list
        if (!event.employeeId) return event;
        const employeeName = employeeNameById.get(event.employeeId);
        if (employeeName && !event.employeeName) {
          return { ...event, employeeName };
        }
        return event;
      })
      .filter(event => {
        // Chỉ hiển thị lịch chính (schedules)
        if (event.source !== "schedule" && event.source !== "google") return false;

        // Lọc nhân viên
        if (selectedEmployees.length > 0) {
          if (!event.employeeId || !selectedEmployees.includes(event.employeeId)) return false;
        }
        // Lọc trạng thái
        if (selectedStatuses.length > 0) {
          if (!event.status || !selectedStatuses.includes(event.status)) return false;
        }
        return true;
      });
  }, [rawEvents, selectedEmployees, selectedStatuses, employeeNameById]);

  // §1.2 — O(1) lookup per cell: Map<YYYY-MM-DD, Event[]>
  const eventsByDate = useMemo(() => {
    const map = new Map<string, typeof filteredEvents>();
    for (const ev of filteredEvents) {
      for (const key of getEventDateKeys(ev.start, ev.end)) {
        const arr = map.get(key);
        if (arr) arr.push(ev);
        else map.set(key, [ev]);
      }
    }
    return map;
  }, [filteredEvents]);

  // §1.1 — Group tasks by contract+date key
  const groupedByKey = useMemo(() => {
    const map = new Map<string, typeof filteredEvents>();
    for (const ev of filteredEvents) {
      if (!ev.groupKey) continue;
      const arr = map.get(ev.groupKey);
      if (arr) arr.push(ev);
      else map.set(ev.groupKey, [ev]);
    }
    return map;
  }, [filteredEvents]);

  const computedStatuses = useMemo(() => {
    const statusSet = new Set<string>();
    rawEvents.forEach(e => {
      if (e.status) statusSet.add(e.status);
    });
    const orderedStatuses = [
      ...CALENDAR_STATUS_ORDER.filter((status) => statusSet.has(status)),
      ...Array.from(statusSet)
        .filter((status) => !CALENDAR_STATUS_ORDER.includes(status as (typeof CALENDAR_STATUS_ORDER)[number]))
        .sort((left, right) => getCalendarStatusLabel(left).localeCompare(getCalendarStatusLabel(right), "vi-VN")),
    ];

    return orderedStatuses.map(status => ({
      label: getCalendarStatusLabel(status),
      value: status,
    }));
  }, [rawEvents]);

  const buildCalendarUrl = useCallback((date: Date, mode: CalendarViewMode) => {
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return `${pathname}?date=${dateKey}&view=${mode}`;
  }, [pathname]);

  // Navigate date + view together to avoid two competing router.replace() calls.
  const navigateToCalendarDate = useCallback((date: Date, mode: CalendarViewMode) => {
    setCurrentDateState(date);
    setViewModeState(mode);
    router.replace(buildCalendarUrl(date, mode), { scroll: false });
  }, [router, buildCalendarUrl]);

  const handleSetCurrentDate = useCallback((date: Date) => {
    setCurrentDateState(date);
    router.replace(buildCalendarUrl(date, viewMode), { scroll: false });
  }, [router, viewMode, buildCalendarUrl]);

  const availableEmployees = useMemo(() => {
    return (employeesData || []).map((e: { id: string; full_name: string }) => ({
      label: e.full_name,
      value: e.id,
    }));
  }, [employeesData]);

  // §1.4 — URL sync for viewMode
  const handleSetViewMode = useCallback((mode: CalendarViewMode) => {
    setViewModeState(mode);
    router.replace(buildCalendarUrl(currentDate, mode), { scroll: false });
  }, [router, currentDate, buildCalendarUrl]);

  return {
    currentDate,
    setCurrentDate: handleSetCurrentDate,
    navigateToCalendarDate,
    month,
    year,
    events: filteredEvents,
    rawEvents,
    eventsByDate,
    groupedByKey,
    viewMode,
    setViewMode: handleSetViewMode,
    isLoading,
    isDayEventsLoading: isLoading || (!data && !error) || isGoogleStatusLoading || (isGoogleConnected === true && isGoogleLoading),
    isInitialLoading: isLoading && !data,
    isRefreshing: isValidating && !!data,
    googleError: Boolean(googleError || googleStatusError),
    retryGoogleEvents: async () => {
      await mutateGoogleStatus();
      await mutateGoogle();
    },
    error: error?.message || serverError,
    mutate: async () => {
      await mutate();
      await mutateGoogle();
    },
    filters: {
      selectedEmployees,
      setSelectedEmployees,
      selectedStatuses,
      setSelectedStatuses,
      availableEmployees,
      availableStatuses: computedStatuses,
      isGoogleConnected: isGoogleConnected ?? false
    }
  };
}
