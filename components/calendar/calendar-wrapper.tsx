"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { CalendarToolbar } from "./calendar-toolbar";
import { useCalendarData } from "@/hooks/use-calendar-data";
import { useCalendarKeyboard } from "@/hooks/use-calendar-keyboard";
import { MonthGrid } from "./views/month-grid";
import { WeekGrid } from "./views/week-grid";
import { DayView } from "./views/day-view";
import { MobileMonthGrid } from "./views/mobile-month-grid";
import { DayDrawer } from "./drawers/day-drawer";
import { LunarDayDrawer } from "./lunar-day-drawer";
import dynamic from "next/dynamic";
import { FAB } from "@/components/ui/fab";
import { Button } from "@/components/ui/button";
import { useIsSmallMobile } from "@/hooks/use-mobile";
import { CalendarViewMode, UnifiedCalendarEvent } from "@/types/calendar.types";
import { Role } from "@/types/roles";

import { createCalendarSyncRunner } from "@/lib/utils/calendar-sync-runner";

import type { InitialCalendar } from "@/lib/utils/calendar-initial";

interface CalendarWrapperProps {
  initial?: InitialCalendar;
  userRole?: string;
  currentUserId?: string;
}

// Skeleton loading component
function CalendarSkeleton() {
  return (
    <div className="w-full h-150 flex flex-col gap-4 p-4 animate-pulse">
      <div className="h-10 w-48 bg-bg-input rounded-md"></div>
      <div className="flex-1 w-full bg-bg-hover rounded-lg"></div>
    </div>
  );
}

const EventFormDrawer = dynamic(
  () => import("./drawers/event-form-drawer").then(module => module.EventFormDrawer),
  { loading: () => <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-bg-base/60">Đang mở lịch…</div> },
);

const runSync = createCalendarSyncRunner();

export function CalendarWrapper({
  initial,
  userRole = "viewer",
  currentUserId = "",
}: CalendarWrapperProps) {
  "use no memo"; // Opt out of React Compiler — complex conditional rendering (mounted/viewMode/isSmallScreen) triggers "Rendered more hooks" in production (Sentry 2026-06-09)
  const {
    currentDate,
    setCurrentDate,
    navigateToCalendarDate,
    events,
    eventsByDate,
    viewMode,
    setViewMode,
    isLoading,
    isDayEventsLoading,
    error,
    googleError,
    retryGoogleEvents,
    filters,
    mutateLocal,
    mutateGoogle,
  } = useCalendarData(initial);
  const [selectedMobileDate, setSelectedMobileDate] = useState<Date | null>(
    null,
  );
  const [selectedLunarDate, setSelectedLunarDate] = useState<Date | null>(null);
  const lunarTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Swipe navigation for mobile
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const triggerCalendarSync = useCallback(async (afterWrite = false) => {
    if (!filters.isGoogleConnected) return;
    if (await runSync(afterWrite)) {
      await Promise.all([mutateLocal(), mutateGoogle()]);
    }
  }, [filters.isGoogleConnected, mutateLocal, mutateGoogle]);

  const handleWrite = useCallback(() => {
    void mutateLocal();
    void triggerCalendarSync(true);
  }, [mutateLocal, triggerCalendarSync]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (touchStartX.current === null || touchStartY.current === null) return;
      const deltaX = e.changedTouches[0].clientX - touchStartX.current;
      const deltaY = e.changedTouches[0].clientY - touchStartY.current;
      // Only navigate if horizontal swipe > 50px and more horizontal than vertical
      if (Math.abs(deltaX) > 50 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
        const year = currentDate.getFullYear();
        const month = currentDate.getMonth();
        if (deltaX > 0) {
          // Swipe right → previous month
          setCurrentDate(new Date(year, month - 1, 1));
        } else {
          // Swipe left → next month
          setCurrentDate(new Date(year, month + 1, 1));
        }
      }
      touchStartX.current = null;
      touchStartY.current = null;
    },
    [currentDate, setCurrentDate],
  );

  // Keep the drawer mounted after first use so closing cannot interrupt a pending save.
  const [isFormOpen, setIsFormOpen] = useState<boolean>();
  const [editingEvent, setEditingEvent] = useState<UnifiedCalendarEvent | null>(
    null,
  );
  const [defaultDate, setDefaultDate] = useState<Date | null>(null);

  const openCreateForm = (date?: Date) => {
    setEditingEvent(null);
    setDefaultDate(date || new Date());
    setIsFormOpen(true);
  };

  const handleCloseLunarDay = useCallback(() => {
    setSelectedLunarDate(null);
    // The converter's CTA has unmounted; restore focus to its visible toolbar trigger.
    requestAnimationFrame(() => lunarTriggerRef.current?.focus());
  }, []);

  const handleCreateFromLunarDay = (date: Date) => {
    setSelectedLunarDate(null);
    openCreateForm(date);
  };

  const openEditForm = (event: UnifiedCalendarEvent) => {
    setEditingEvent(event);
    setIsFormOpen(true);
  };

  const handleDateClick = (date: Date) => {
    setSelectedMobileDate(date);
  };

  const [mounted, setMounted] = useState(false);

  // Tablet (≥640px) cần MonthGrid desktop để hiển thị đủ events/cell.
  // MobileMonthGrid chỉ dùng cho phone portrait thực sự (<640px) — cell hẹp, tap → drawer.
  const isSmallMobile = useIsSmallMobile();
  const isSmallScreen = isSmallMobile;

  const handleGoToCalendarDay = (date: Date) => {
    navigateToCalendarDate(date, isSmallScreen ? "month" : "day");
    if (isSmallScreen) setSelectedMobileDate(date);
    setSelectedLunarDate(null);
  };

  const handleViewModeChange = useCallback(
    (mode: CalendarViewMode) => {
      if (isSmallScreen && mode !== "month") {
        setViewMode("month");
        return;
      }

      setViewMode(mode);
    },
    [isSmallScreen, setViewMode],
  );

  // §4.4 Keyboard shortcuts: T=Today, M/W/D=ViewMode, ←→=Navigate, C=Create
  useCalendarKeyboard({
    currentDate,
    viewMode,
    onDateChange: setCurrentDate,
    onViewModeChange: handleViewModeChange,
    onCreateEvent: () => openCreateForm(currentDate),
  });

  useEffect(() => {
    // eslint-disable-next-line
    setMounted(true);
    
    triggerCalendarSync();
  }, [triggerCalendarSync]);

  useEffect(() => {
    if (mounted && isSmallScreen && viewMode !== "month") {
      setViewMode("month");
    }
  }, [mounted, isSmallScreen, viewMode, setViewMode]);

  if (error)
    return (
      <div className="p-4 text-red-500">Lỗi tải dữ liệu lịch: {error}</div>
    );

  // Desktop view rendering based on viewMode
  const renderDesktopView = () => {
    switch (viewMode) {
      case "week":
        return (
          <WeekGrid
            currentDate={currentDate}
            eventsByDate={eventsByDate}
            mutate={handleWrite}
            onEventClick={openEditForm}
            onDateClick={handleDateClick}
          />
        );
      case "day":
        return (
          <DayView
            currentDate={currentDate}
            eventsByDate={eventsByDate}
            onEventClick={openEditForm}
            onCreateEvent={openCreateForm}
          />
        );
      default: // "month"
        return (
          <MonthGrid
            currentDate={currentDate}
            events={events}
            mutate={handleWrite}
            onEventClick={openEditForm}
            onDateClick={handleDateClick}
          />
        );
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full">
      <CalendarToolbar
        currentDate={currentDate}
        onDateChange={setCurrentDate}
        onOpenLunarDay={setSelectedLunarDate}
        onConverterTriggerOpen={(trigger) => { lunarTriggerRef.current = trigger; }}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        filters={filters}
        onNewEvent={() => openCreateForm(currentDate)}
        isMobileMonthOnly={isSmallScreen}
      />
      {googleError && (
        <div
          role="alert"
          className="mx-3 my-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-text-primary sm:mx-0"
        >
          <span className="flex-1 min-w-40">
            Không tải được sự kiện Google Calendar. Lịch studio vẫn được hiển thị.
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="font-semibold underline underline-offset-2"
            onClick={() => { void retryGoogleEvents(); }}
          >
            Thử lại
          </Button>
          <a href="/settings/studio" className="font-semibold underline underline-offset-2">
            Kiểm tra kết nối
          </a>
        </div>
      )}
      <div className="flex-1 overflow-hidden relative flex flex-col min-h-0">
        {(!mounted || isLoading) && (
          <div className="absolute inset-0 z-20 flex flex-col gap-4 p-4 bg-bg-base/80 backdrop-blur-sm">
            <CalendarSkeleton />
          </div>
        )}

        <div className="hidden sm:flex flex-col flex-1 min-h-0 overflow-hidden">
          {mounted && !isSmallScreen && renderDesktopView()}
        </div>

        <div
          className="flex sm:hidden flex-col flex-1 min-h-0 overflow-hidden"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {mounted && isSmallScreen && (
            <MobileMonthGrid
              currentDate={currentDate}
              events={events}
              onDateSelect={setSelectedMobileDate}
            />
          )}
        </div>
      </div>

      <LunarDayDrawer
        date={selectedLunarDate}
        onClose={handleCloseLunarDay}
        onCreateEvent={handleCreateFromLunarDay}
        onGoToCalendar={handleGoToCalendarDay}
      />
      <DayDrawer
        date={selectedMobileDate}
        events={events}
        isLoading={isDayEventsLoading}
        googleError={googleError}
        onClose={() => setSelectedMobileDate(null)}
        onEventClick={openEditForm}
        onCreateEvent={openCreateForm}
      />

      {isFormOpen !== undefined && (
        <EventFormDrawer
          open={isFormOpen}
          onOpenChange={setIsFormOpen}
          event={editingEvent}
          defaultDate={defaultDate}
          employees={filters.availableEmployees.map((e) => ({
            id: e.value,
            name: e.label,
          }))}
          currentUserId={currentUserId}
          userRole={userRole as Role}
          isGoogleConnected={filters.isGoogleConnected}
          onSuccess={handleWrite}
        />
      )}

      <FAB onClick={() => openCreateForm(currentDate)} label="Tạo lịch trình" wrapperClassName="lg:flex xl:hidden" />
    </div>
  );
}
