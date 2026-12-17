import { calendarPeriod } from "@/lib/utils/calendar-initial";
import { fetchCalendarEvents } from "@/app/actions/calendar-queries";
import { Metadata } from "next";
import { CalendarWrapper } from "@/components/calendar/calendar-wrapper";
import { redirect } from "next/navigation";
import { getAuthenticatedUserContext } from "@/lib/auth_utils";
import { ROLE_PERMISSIONS } from "@/types/roles";

export const metadata: Metadata = {
  title: "Lịch | Mood Studio",
  description: "Trang hiển thị và quản lý lịch trình Studio",
};

function startCalendarRead(date: string | string[] | undefined) {
  const { month, year } = calendarPeriod(date);
  return {
    month, year, startedAt: Date.now(),
    events: fetchCalendarEvents(month, year, "month").catch(() => null),
  };
}

export default async function CalendarPage({ searchParams }: {
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const context = await getAuthenticatedUserContext();

  // Guard access based on RBAC matrix
  if (!context || !ROLE_PERMISSIONS[context.shellRole]?.includes("calendar")) {
    redirect("/");
  }

  // Stream independently of the page shell and client-side Google request.
  const initial = startCalendarRead((await searchParams).date);

  return (
    <div className="flex-1 min-h-0 flex flex-col p-0 sm:p-4">
      <div className="flex-1 min-h-0 flex flex-col bg-bg-card overflow-hidden sm:rounded-xl sm:shadow-md">
        <CalendarWrapper
          initial={initial}
          userRole={context.shellRole}
          currentUserId={context.employee?.id}
        />
      </div>
    </div>
  );
}
