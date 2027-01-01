import Link from "next/link";
import { ArrowRight, ChevronRight, Mail, MapPin } from "lucide-react";
import { differenceInCalendarDays, parseISO } from "date-fns";
import type { fetchInventoryCredit } from "@/app/actions/inventory-credit-actions";
import { creditPath } from "@/lib/inventory-credit";
import { formatVnd, getInitials, safeFormatDate } from "@/lib/utils";
import { eventColor } from "@/lib/utils/calendar-event-presentation";
import { TASK_STATUS_MAP } from "@/types/contract-constants";
import type { TaskStatus } from "@/types/contract";
import { getDashboardPaymentRemindersSection, getDashboardUpcomingEventsSection } from "@/lib/api/dashboard";

export type CreditAlerts = ReturnType<typeof fetchInventoryCredit> | null;

export async function CollectionIndicator({ credit }: { credit: CreditAlerts }) {
  const [{ data }, alert] = await Promise.all([getDashboardPaymentRemindersSection(), credit]);
  const hasAlerts = data.some(item => item.isOverdue) || (alert?.success && alert.data.view.totals.alerts > 0);
  return hasAlerts ? <span className="da-indicator" title="Có khoản cần nhắc thu" /> : null;
}

function ActivityHeading({ title, count, href, action }: {
  title: string; count: number; href: string; action: string;
}) {
  return (
    <div className="da-heading">
      <h2>{title}<span className="da-count">{count}</span></h2>
      <Link href={href} prefetch={false}>{action} <ArrowRight size={15} /></Link>
    </div>
  );
}

export async function Collections({ credit }: { credit: CreditAlerts }) {
  const [{ data, errors }, alert] = await Promise.all([getDashboardPaymentRemindersSection(), credit]);
  const totals = alert?.success ? alert.data.view.totals : null;
  const count = data.length + (totals?.alerts ?? 0);
  return (
    <section className="da-card da-collections" id="da-collections" tabIndex={-1}>
      <ActivityHeading title="Cần thu tiền" count={count}
        href="/finance" action="Xem tất cả" />
      <div className="da-rows">
        {errors.length > 0 && <p role="status" className="da-notice">Chưa tải được đầy đủ các khoản cần thu.</p>}
        {alert && (
          <Link className="da-row" href={`${creditPath}?filter=alerts`} data-da-search="Bán thiệp" prefetch={false}>
            <span className="da-avatar"><Mail size={17} /></span>
            <span className="da-copy"><strong>Bán thiệp</strong><small>
              {totals ? `${totals.alerts} đơn cần nhắc` : "Chưa tải được số nhắc hạn"}
            </small></span>
            {totals && <span className="da-amount"><strong>{formatVnd(totals.overdue)}</strong>
              <small className={totals.overdue > 0 ? "da-late" : undefined}>Quá hạn</small></span>}
          </Link>
        )}
        {!data.length && !errors.length && <p className="da-empty">Không có hợp đồng còn công nợ.</p>}
        {data.map(item => {
          const { id, customerName, contractCode, href, dueDate, remainingAmount, isOverdue } = item;
          const status = item.stageName || (isOverdue ? "Đã giao chưa thu" : "Chờ giao");
          const detail = [contractCode, dueDate && safeFormatDate(dueDate, "dd/MM")].filter(Boolean).join(" · ");
          return (
            <Link key={id} href={href} className="da-row" prefetch={false}
              title={`${customerName} · ${detail} · ${status}`} data-da-search={`${customerName} · ${contractCode}`}>
              <span className="da-avatar" aria-hidden>{customerInitials(customerName)}</span>
              <span className="da-copy"><strong>{customerName}</strong><small>{detail}</small></span>
              <span className="da-amount"><strong>{formatVnd(remainingAmount)}</strong>
                <small className={isOverdue ? "da-due" : undefined}>{status}</small></span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function customerInitials(name: string) {
  const names = name.split(/\s*&\s*/);
  return getInitials(names.length > 1 ? names.map(part => part.split(" ")[0]).join(" ") : name);
}

function daysFromNow(date: string, now: Date) {
  const days = differenceInCalendarDays(parseISO(date), now);
  if (days === 0) return "Hôm nay";
  if (days === 1) return "Ngày mai";
  return days > 1 ? `${days} ngày nữa` : safeFormatDate(date, "yyyy");
}

export async function Schedule({ now }: { now: Date }) {
  const { data, errors } = await getDashboardUpcomingEventsSection();
  return (
    <section className="da-card da-schedule" id="da-schedule" tabIndex={-1}>
      <ActivityHeading title="Lịch sắp tới" count={data.length}
        href="/calendar" action="Xem lịch" />
      <div className="da-rows">
        {errors.length > 0 && <p role="status" className="da-notice">Chưa tải được đầy đủ lịch sắp tới.</p>}
        {!data.length && !errors.length && <p className="da-empty">Chưa có lịch trong 14 ngày tới.</p>}
        {data.map(event => {
          const { customerName, contractCode, sourceLabel, source, milestones = [], location,
            startTime, endTime, status, colorId } = event;
          const date = event.eventDate.slice(0, 10);
          const day = safeFormatDate(date, "dd/MM");
          const when = daysFromNow(date, now);
          const time = startTime && endTime && endTime !== startTime ? `${startTime} – ${endTime}` : startTime;
          const statusInfo = status && Object.hasOwn(TASK_STATUS_MAP, status)
            ? TASK_STATUS_MAP[status as TaskStatus] : undefined;
          const count = event.eventCount || milestones.length;
          const dates = milestones.slice(0, 3).map(item => safeFormatDate(item.eventDate, "dd/MM")).join(", ");
          const title = event.title || customerName;
          const detail = [
            title !== customerName && customerName, contractCode,
            count > 1 && `${dates}${count > 3 ? ` +${count - 3}` : ""}`,
          ].filter(Boolean).join(" · ") || sourceLabel;
          const description = [title, detail, day, time, location, sourceLabel, statusInfo?.label]
            .filter(Boolean).join(" · ");
          return (
            <Link key={`${source}-${event.id}`} href={event.href} prefetch={false} className="da-row"
              data-da-search={`${title} · ${detail}`} title={description}>
              <span className="da-date" data-timed={!!time}>
                <strong>{time || day}</strong>
                <small>{time ? `${day} · ${when}` : when}</small>
              </span>
              <span className="da-copy" style={{ borderColor: eventColor(colorId) }}>
                <strong>{title}</strong><small>{detail}</small>
              </span>
              {location && <span className="da-place"><MapPin size={14} /><span>{location}</span></span>}
              <span className="da-source" data-status={statusInfo?.variant}>
                {count > 1 ? `${count} mốc` : statusInfo?.label || sourceLabel}
              </span>
              <ChevronRight size={16} />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
