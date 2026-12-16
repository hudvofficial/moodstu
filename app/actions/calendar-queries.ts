"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { withAuth } from "@/lib/auth_utils";
import {
  requireCalendarAccess,
  type CalendarAccessContext,
} from "@/lib/calendar-auth";
import { isMissingRpcError } from "@/lib/finance-utils";
import type { UnifiedCalendarEvent } from "@/types/calendar.types";
import { generateCalendarGroupKey, getEventColorToken } from "@/lib/utils/calendar-utils";
import { googleGridWindow } from "@/lib/utils/calendar-window";
import { eventColor, scheduleAllDay } from "@/lib/utils/calendar-event-presentation";
import { getGoogleCalendarEvents } from "@/lib/googleCalendarService";
import { getWorkTypeLabel } from "@/types/contract-constants";
import type { WorkType } from "@/types/contract";
import type { CalendarViewMode } from "@/types/calendar.types";

type ActionResult<T = null> =
  | { success: true; data: T }
  | { success: false; error: string };

type CalendarScheduleRow = {
  id: string;
  event_type: string | null;
  event_date: string;
  end_date: string | null;
  employee_id: string;
  contract_id: string | null;
  status: string | null;
  google_event_id: string | null;
  color_id: string | null;
  location: string | null;
  notes: string | null;
};

type CalendarContractEventRow = {
  id: string;
  title: string | null;
  event_type: string;
  event_date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  contract_id: string;
  status: string | null;
  google_event_id: string | null;
  location: string | null;
  notes: string | null;
  contracts: {
    contract_code: string | null;
    customers: { full_name: string | null }[] | { full_name: string | null } | null;
  } | null;
};

type CalendarTaskRow = {
  id: string;
  contract_id: string | null;
  work_type: string | null;
  assigned_to: string | null;
  start_date: string | null;
  start_time: string | null;
  end_time: string | null;
  deadline: string | null;
  status: string | null;
  event_id: string | null;
  contracts:
    | {
        contract_code: string | null;
        customers: { full_name: string | null }[] | { full_name: string | null } | null;
      }
    | {
        contract_code: string | null;
        customers: { full_name: string | null }[] | { full_name: string | null } | null;
      }[]
    | null;
};

type CalendarMonthEventRpcRow = {
  event_source: "schedule" | "task" | string;
  id: string;
  event_type: string | null;
  event_date: string | null;
  end_date: string | null;
  employee_id: string | null;
  contract_id: string | null;
  status: string | null;
  google_event_id: string | null;
  color_id: string | null;
  location: string | null;
  notes: string | null;
  work_type: string | null;
  assigned_to: string | null;
  start_date: string | null;
  start_time: string | null;
  end_time: string | null;
  deadline: string | null;
  event_id: string | null;
  contract_code: string | null;
  customer_name: string | null;
};

const DEFAULT_CALENDAR_PROFILE_SLOW_MS = 500;

function shouldLogCalendarTiming(durationMs: number) {
  if (process.env.CALENDAR_PROFILE === "1") return true;
  if (process.env.CALENDAR_PROFILE === "0") return false;
  const configured = Number(process.env.CALENDAR_PROFILE_SLOW_MS);
  const slowMs = Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_CALENDAR_PROFILE_SLOW_MS;
  return durationMs >= slowMs;
}

async function profileCalendarSection<T>(label: string, loader: () => PromiseLike<T>): Promise<T> {
  const startedAt = performance.now();

  try {
    return await loader();
  } finally {
    const durationMs = Math.round(performance.now() - startedAt);
    if (shouldLogCalendarTiming(durationMs)) {
      console.warn(`[calendar-profile] ${label}=${durationMs}ms`);
    }
  }
}

function datePart(value: string | null | undefined) {
  return value?.split("T")[0] || null;
}

function timePart(value: string | null | undefined) {
  return value?.slice(0, 5) || null;
}

function combineDateTime(dateValue: string, timeValue: string) {
  return `${dateValue}T${timeValue}`;
}

function getCalendarWindow(month: number, year: number, viewMode: CalendarViewMode = "month") {
  const normalizedMonth = Math.min(12, Math.max(1, Math.trunc(month)));
  const normalizedYear = Math.trunc(year);

  // Month/week grids render boundary days from adjacent months; fetch a wider
  // overlap window so cross-month and multi-day events do not disappear.
  const paddingMonths = viewMode === "day" ? 1 : 2;
  const start = new Date(normalizedYear, normalizedMonth - 1 - paddingMonths, 1);
  const endExclusive = new Date(normalizedYear, normalizedMonth + paddingMonths, 1);

  return {
    startDate: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-01`,
    endExclusiveDate: `${endExclusive.getFullYear()}-${String(endExclusive.getMonth() + 1).padStart(2, "0")}-${String(endExclusive.getDate()).padStart(2, "0")}`,
  };
}

function getContractRef(task: CalendarTaskRow) {
  return Array.isArray(task.contracts) ? task.contracts[0] : task.contracts;
}

function getCustomerName(
  customers: { full_name: string | null }[] | { full_name: string | null } | null | undefined,
) {
  if (!customers) return "-";
  if (Array.isArray(customers)) return customers[0]?.full_name || "-";
  return customers.full_name || "-";
}

function mapScheduleEvent(
  schedule: CalendarScheduleRow,
  access: CalendarAccessContext,
): UnifiedCalendarEvent {
  const isOwner = schedule.employee_id === access.employeeId;
  const editable = access.isGlobalAdmin || isOwner;

  return {
    id: schedule.id,
    source: "schedule",
    sourceId: schedule.id,
    title: schedule.event_type || "Sự kiện",
    start: schedule.event_date,
    end: schedule.end_date,
    allDay: scheduleAllDay(schedule.event_date, schedule.end_date),
    status: schedule.status || "pending",
    employeeId: schedule.employee_id,
    contractId: schedule.contract_id,
    editable,
    draggable: editable,
    groupKey: generateCalendarGroupKey(schedule.contract_id, schedule.event_date),
    groupLabel: null,
    colorToken: getEventColorToken("schedule", null),
    colorId: schedule.color_id || undefined,
    backgroundColor: eventColor(schedule.color_id) || null,
    googleEventId: schedule.google_event_id,
    originalDateField: "event_date",
    location: schedule.location,
    notes: schedule.notes,
  };
}

function mapContractEvent(
  event: CalendarContractEventRow,
  access: CalendarAccessContext,
): UnifiedCalendarEvent {
  const contractRef = event.contracts;
  const customerName = getCustomerName(contractRef?.customers);
  const groupLabel = contractRef?.contract_code
    ? `HĐ: ${contractRef.contract_code} (${customerName})`
    : null;
  const day = datePart(event.event_date) || event.event_date;
  const startTime = timePart(event.start_time);
  const endTime = timePart(event.end_time);

  return {
    id: event.id,
    source: "contract_event",
    sourceId: event.id,
    title: event.title || event.event_type,
    start: startTime ? combineDateTime(day, startTime) : event.event_date,
    end: startTime && endTime
      ? combineDateTime(day, endTime)
      : event.end_date,
    allDay: !startTime,
    status: event.status || "chua_lam",
    employeeId: null,
    contractId: event.contract_id,
    editable: access.isGlobalAdmin,
    draggable: false,
    groupKey: generateCalendarGroupKey(event.contract_id, event.event_date),
    groupLabel,
    colorToken: getEventColorToken("contract_event", event.event_type),
    googleEventId: event.google_event_id,
    originalDateField: "event_date",
    customerName,
    location: event.location,
    notes: event.notes,
  };
}

function mapTaskEvent(
  task: CalendarTaskRow,
  access: CalendarAccessContext,
): UnifiedCalendarEvent {
  const isOwner = task.assigned_to === access.employeeId;
  const editable = access.isGlobalAdmin || isOwner;
  const contractRef = getContractRef(task);
  const customerName = getCustomerName(contractRef?.customers);
  const groupLabel = contractRef?.contract_code
    ? `HĐ: ${contractRef.contract_code} (${customerName})`
    : null;

  const originalDateField = task.deadline ? "deadline" : "start_date";
  const anchorDate = task.deadline || task.start_date || new Date().toISOString();
  const anchorDay = datePart(anchorDate) || datePart(new Date().toISOString())!;
  const startTime = timePart(task.start_time);
  const endTime = timePart(task.end_time);
  const taskStart = startTime ? combineDateTime(anchorDay, startTime) : anchorDate;
  const taskEnd = startTime && endTime ? combineDateTime(anchorDay, endTime) : null;
  const taskAllDay = !startTime;

  return {
    id: task.id,
    source: "task",
    sourceId: task.id,
    title: getWorkTypeLabel((task.work_type || "khac") as WorkType),
    start: taskStart,
    end: taskEnd,
    allDay: taskAllDay,
    status: task.status || "pending",
    employeeId: task.assigned_to,
    contractId: task.contract_id,
    editable,
    draggable: editable,
    groupKey: generateCalendarGroupKey(task.contract_id, anchorDate),
    groupLabel,
    colorToken: getEventColorToken("task", task.work_type),
    googleEventId: null,
    originalDateField,
  };
}

function mapRpcCalendarEvent(
  row: CalendarMonthEventRpcRow,
  access: CalendarAccessContext,
): UnifiedCalendarEvent | null {
  if (row.event_source === "schedule") {
    if (!row.event_date || !row.employee_id) return null;
    return mapScheduleEvent(
      {
        id: row.id,
        event_type: row.event_type,
        event_date: row.event_date.replace(" ", "T"),
        end_date: row.end_date ? row.end_date.replace(" ", "T") : null,
        employee_id: row.employee_id,
        contract_id: row.contract_id,
        status: row.status,
        google_event_id: row.google_event_id,
        color_id: row.color_id,
        location: row.location,
        notes: row.notes,
      },
      access,
    );
  }

  if (row.event_source === "contract_event") {
    if (!row.event_date || !row.contract_id) return null;
    return mapContractEvent({
      id: row.id,
      title: row.event_type,
      event_type: row.event_type || "ngay_to_chuc",
      event_date: row.event_date.replace(" ", "T"),
      end_date: row.end_date ? row.end_date.replace(" ", "T") : null,
      start_time: row.start_time,
      end_time: row.end_time,
      contract_id: row.contract_id,
      status: row.status,
      google_event_id: row.google_event_id,
      location: row.location,
      notes: row.notes,
      contracts: {
        contract_code: row.contract_code,
        customers: { full_name: row.customer_name },
      },
    }, access);
  }

  if (row.event_source !== "task") return null;

  return mapTaskEvent(
    {
      id: row.id,
      contract_id: row.contract_id,
      work_type: row.work_type,
      assigned_to: row.assigned_to,
      start_date: row.start_date ? row.start_date.replace(" ", "T") : null,
      start_time: row.start_time,
      end_time: row.end_time,
      deadline: row.deadline ? row.deadline.replace(" ", "T") : null,
      status: row.status,
      event_id: row.event_id,
      contracts: row.contract_code
        ? {
            contract_code: row.contract_code,
            customers: { full_name: row.customer_name },
          }
        : null,
    },
    access,
  );
}

async function fetchCalendarEventsFallback(
  supabase: SupabaseClient,
  access: CalendarAccessContext,
  month: number,
  year: number,
  viewMode: CalendarViewMode = "month",
): Promise<UnifiedCalendarEvent[]> {
  const { startDate, endExclusiveDate } = getCalendarWindow(month, year, viewMode);
  const result: UnifiedCalendarEvent[] = [];

  let schedulesQuery = supabase
    .from("schedules")
    .select(`
      id, event_type, event_date, end_date, employee_id,
      contract_id, status, google_event_id, color_id, location, notes
    `)
    .or(`event_date.gte.${startDate},end_date.gte.${startDate}`)
    .lt("event_date", endExclusiveDate);

  // Non-admin/manager users only see their own schedules
  if (!access.isGlobalAdmin) {
    schedulesQuery = schedulesQuery.eq("employee_id", access.employeeId);
  }

  const [schedulesResult, contractEventsResult] = await Promise.all([
    schedulesQuery,
    supabase
      .from("contract_events")
      .select("id, title, event_type, event_date, end_date, start_time, end_time, contract_id, status, google_event_id, location, notes, contracts!inner(contract_code, deleted_at, customers(full_name))")
      .in("event_type", ["ngay_chup", "ngay_to_chuc"])
      .is("deleted_at", null)
      .is("contracts.deleted_at", null)
      .gte("event_date", startDate)
      .lt("event_date", endExclusiveDate),
  ]);

  if (schedulesResult.error) {
    console.error("[fetchCalendarEvents] Schedules Error:", schedulesResult.error);
    throw new Error("Lỗi tải sự kiện cá nhân");
  }

  if (contractEventsResult.error) {
    console.error("[fetchCalendarEvents] Contract Events Error:", contractEventsResult.error);
    throw new Error("Lỗi tải lịch trình hợp đồng");
  }

  for (const schedule of (schedulesResult.data || []) as CalendarScheduleRow[]) {
    result.push(mapScheduleEvent(schedule, access));
  }
  for (const event of (contractEventsResult.data || []) as unknown as CalendarContractEventRow[]) {
    result.push(mapContractEvent(event, access));
  }

  return result;
}

async function fetchCalendarEventsRpc(
  supabase: SupabaseClient,
  access: CalendarAccessContext,
  month: number,
  year: number,
  viewMode: CalendarViewMode = "month",
): Promise<UnifiedCalendarEvent[]> {
  const { data, error } = await profileCalendarSection("calendar.events.rpc", () =>
    Promise.resolve(
      supabase.rpc("calendar_month_events", {
        p_month: month,
        p_year: year,
        // #24 (R8): RPC chạy dưới service role nên không có RLS — lịch tay (schedules)
        // phải lọc theo người cho vai không phải admin/manager, giống nhánh fallback.
        p_employee_id: access.isGlobalAdmin ? null : access.employeeId,
      }),
    ),
  );

  if (error && isMissingRpcError(error)) {
    return fetchCalendarEventsFallback(supabase, access, month, year, viewMode);
  }
  if (error) throw new Error(`Lỗi tải lịch tháng: ${error.message}`);

  return ((data || []) as CalendarMonthEventRpcRow[])
    .map((row) => mapRpcCalendarEvent(row, access))
    .filter((event): event is UnifiedCalendarEvent => Boolean(event));
}

export async function fetchCalendarEvents(
  month: number,
  year: number,
  viewMode: CalendarViewMode = "month",
): Promise<ActionResult<UnifiedCalendarEvent[]>> {
  return withAuth(async (supabase: SupabaseClient<Database>, userId) => {
    const access = await requireCalendarAccess(supabase, userId, "truy cập dữ liệu lịch studio");
    try {
      return await fetchCalendarEventsRpc(supabase, access, month, year, viewMode);
    } catch (error) {
      console.warn("[fetchCalendarEvents] RPC failed; using fallback query", error);
      return fetchCalendarEventsFallback(supabase, access, month, year, viewMode);
    }
  });
}

export async function fetchCalendarGoogleEvents(month: number, year: number, viewMode: CalendarViewMode = "month"): Promise<ActionResult<UnifiedCalendarEvent[]>> {
  const response = await fetchCalendarGoogleSnapshot(month, year, viewMode);
  return response.success ? { ...response, data: response.data.events } : response;
}

export async function fetchCalendarGoogleSnapshot(
  month: number,
  year: number,
  viewMode: CalendarViewMode = "month",
): Promise<ActionResult<{ events: UnifiedCalendarEvent[]; primaryColor: string | null; linkedColors: Record<string, string> }>> {
  return withAuth(async (supabase: SupabaseClient<Database>, userId) => {
    const access = await requireCalendarAccess(supabase, userId, "truy cập dữ liệu Google Calendar");
    const { startDate, endExclusiveDate } = getCalendarWindow(month, year, viewMode);

    // Keep the wider local link lookup so multi-day schedules are not duplicated.
    const { timeMin, timeMax } = googleGridWindow(month, year);
    let primaryColor: string | null = null;
    const [{ data: linkedSchedules, error: linkedError }, googleEvents] = await Promise.all([
      profileCalendarSection(
        "calendar.google.linkedIds",
        () => Promise.resolve(
          supabase
            .from("schedules")
            .select("google_event_id")
            .not("google_event_id", "is", null)
            .gte("event_date", startDate)
            .lt("event_date", endExclusiveDate),
        ),
      ),
      profileCalendarSection("calendar.google.events", () =>
        getGoogleCalendarEvents(timeMin, timeMax, color => { primaryColor = color; }),
      ),
    ]);

    if (linkedError) {
      throw new Error(`Lỗi tải liên kết Google Calendar: ${linkedError.message}`);
    }

    const syncedGoogleIds = new Set(
      ((linkedSchedules || []) as { google_event_id: string | null }[])
        .map((schedule) => schedule.google_event_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    );
    const linkedColors: Record<string, string> = {};
    const result: UnifiedCalendarEvent[] = [];

    for (const googleEvent of googleEvents) {
      // Studio events are synced OUT only to Google Primary. Do not suppress
      // a different calendar's event just because Google IDs happen to match.
      if (googleEvent.calendarPrimary && syncedGoogleIds.has(googleEvent.originalId)) {
        linkedColors[googleEvent.originalId] = googleEvent.backgroundColor;
        continue;
      }
      if (googleEvent.moodSource === "contract_event") continue;

      result.push({
        id: googleEvent.id,
        source: "google",
        sourceId: googleEvent.id,
        title: googleEvent.title,
        start: googleEvent.start,
        end: googleEvent.end || null,
        allDay: Boolean(googleEvent.start && !googleEvent.start.includes("T")),
        status: "published",
        employeeId: access.employeeId,
        contractId: null,
        editable: false,
        draggable: false,
        groupKey: null,
        groupLabel: null,
        colorToken: getEventColorToken("google"),
        backgroundColor: googleEvent.backgroundColor || null,
        googleEventId: googleEvent.originalId,
        originalDateField: "event_date",
        originalGoogleEvent: {
          id: googleEvent.originalId,
          htmlLink: googleEvent.htmlLink,
          colorId: googleEvent.colorId,
        },
      });
    }

    return { events: result, primaryColor, linkedColors };
  });
}

export async function fetchCalendarFilterEmployees(): Promise<ActionResult<{ id: string; full_name: string }[]>> {
  return withAuth(async (supabase: SupabaseClient<Database>, userId) => {
    await requireCalendarAccess(supabase, userId, "tải nhân sự");

    const { data, error } = await supabase
      .from("employees")
      .select("id, full_name")
      .eq("status", "active")
      .is("deleted_at", null)
      .order("full_name", { ascending: true });

    if (error) throw new Error("Lỗi tải danh sách bộ lọc nhân sự.");

    return (data || []) as { id: string; full_name: string }[];
  });
}

export async function checkGoogleCalendarStatus(): Promise<ActionResult<boolean>> {
  return withAuth(async (supabase: SupabaseClient<Database>, userId) => {
    await requireCalendarAccess(supabase, userId, "truy cập dữ liệu lịch");

    const { data, error } = await supabase
      .from("studio_info")
      .select("google_oauth")
      .limit(1)
      .maybeSingle();

    if (error) return false;
    return Boolean(data?.google_oauth);
  });
}
