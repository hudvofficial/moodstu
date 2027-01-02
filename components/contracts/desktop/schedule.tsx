"use client";

import { useRef, useState } from "react";
import { CalendarDays, Check, ChevronRight, Clock3, Ellipsis, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnchoredPanel } from "@/components/ui/anchored-panel";
import { getTaskStatusLabel, getWorkTypeLabel, isOnSetEvent } from "@/types/contract-constants";
import type { ContractEvent, WorkTask } from "@/types/contract";
import { formatDate, getInitials } from "@/lib/utils";
import { getProgressInfo } from "../progress-badge";
import { SectionTabs } from "./section-tabs";

type Section = "events" | "tasks" | "team";
type EventAction = (event: ContractEvent) => void;
interface ScheduleProps {
  events: ContractEvent[];
  tasks: WorkTask[];
  activeId: string | null;
  deletingId: string | null;
  eventTitle: (event: ContractEvent) => string;
  onOpen: EventAction;
  onEdit: EventAction;
  onDelete?: EventAction;
  onAdd?: () => void;
}

function EventActions({ title, edit, remove }: {
  title: string;
  edit: () => void;
  remove?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
  }
  return (
    <>
      <Button unstyled className="ct-icon" ref={anchor} aria-label={`Thao tác sự kiện ${title}`}
        aria-expanded={open} onClick={() => setOpen(!open)}><Ellipsis size={17} /></Button>
      {open && (
        <AnchoredPanel anchor={anchor} align="center" className="ct-event-popover" onDismiss={() => {
          close();
          anchor.current?.focus({ preventScroll: true });
        }}>
          <div onBlur={event => {
            // WebKit blurs the focused item before a pointer click, with no next target.
            // AnchoredPanel already handles outside presses and Escape.
            const next = event.relatedTarget;
            if (next && !event.currentTarget.contains(next) && next !== anchor.current) close();
          }}>
            <Button unstyled autoFocus onClick={() => { close(); edit(); }}><Pencil size={15} />Sửa sự kiện</Button>
            {remove && <Button unstyled data-testid="contract-event-delete" onClick={() => { close(); remove(); }}>
              <Trash2 size={15} />Xóa sự kiện
            </Button>}
          </div>
        </AnchoredPanel>
      )}
    </>
  );
}

function Timeline({ events, tasks, activeId, deletingId, eventTitle, onOpen, onEdit, onDelete }: ScheduleProps) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  if (!events.length) return <p className="ct-empty"><CalendarDays size={22} />Chưa có sự kiện nào</p>;
  return (
    <ol className="ct-timeline">
      {events.map(event => {
        const title = eventTitle(event);
        const onSet = isOnSetEvent(event.event_type);
        const date = onSet ? event.event_date : event.deadline;
        const [year, month, day] = date?.slice(0, 10).split("-") ?? [];
        const active = event.id === activeId;
        const done = event.status === "hoan_thanh";
        const cancelled = event.status === "da_huy";
        const distance = date ? Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today)) / 86400000) : null;
        const late = distance != null && distance < 0 && !done && !cancelled;
        const related = tasks.filter(task => task.event_id === event.id);
        const progress = getProgressInfo(related);
        const state = done ? "Hoàn tất" : cancelled ? "Đã hủy" : late ? `Trễ ${-distance!} ngày`
          : distance === 0 ? "Hôm nay" : distance === 1 ? "Ngày mai"
          : event.status === "dang_lam" ? "Đang làm" : date ? "Dự kiến" : "Chưa có ngày";
        return (
          <li data-testid="contract-event-card" key={event.id} data-active={active}
            data-done={done} data-late={late} data-cancelled={cancelled} aria-busy={event.id === deletingId}>
            <Button unstyled className="ct-event" onClick={() => onOpen(event)} aria-label={`Xem sự kiện ${title}`}>
              <span className="ct-calendar" title={date ? formatDate(date) : undefined}>
                {day ? <><strong>{day}</strong><span>{year === today.slice(0, 4) ? `Tháng ${Number(month)}` : `${month}/${year}`}</span></>
                  : <CalendarDays size={19} />}
              </span>
              <span className="ct-pin" aria-hidden>{done && <Check size={12} />}</span>
              <span className="ct-event-content">
                <strong>{title}</strong>
                <span className="ct-event-meta">
                  {onSet && event.start_time && (
                    <span><Clock3 size={13} />{event.start_time.slice(0, 5)}
                      {event.end_time && `–${event.end_time.slice(0, 5)}`}</span>
                  )}
                  {!onSet && date && <span><Clock3 size={13} />Hạn {formatDate(date)}</span>}
                  {event.location && <span title={event.location}><MapPin size={13} />{event.location}</span>}
                  {progress ? <span>{progress.completed}/{progress.total} việc</span>
                    : !done && !cancelled && <span>Chưa phân công</span>}
                </span>
              </span>
              <span className="ct-tag">{state}</span>
            </Button>
            <EventActions title={title} edit={() => onEdit(event)} remove={onDelete && (() => onDelete(event))} />
          </li>
        );
      })}
    </ol>
  );
}

function TaskList({ tasks, events, onOpen, eventTitle, team }: ScheduleProps & { team: boolean }) {
  const rows = tasks.map(task => ({
    task,
    name: task.employees?.full_name || task.vendors?.full_name || "Chưa phân công",
    event: events.find(event => event.id === task.event_id),
  }));
  if (team) rows.sort((a, b) => a.name.localeCompare(b.name, "vi"));
  if (!rows.length) return <p className="ct-empty">{team ? "Chưa có phân công" : "Chưa có công việc"}</p>;
  return (
    <ul className="ct-tasks">
      {rows.map(({ task, name, event }) => {
        const work = getWorkTypeLabel(task.work_type);
        const sub = [team ? work : name, event && eventTitle(event),
          task.deadline && `Hạn ${formatDate(task.deadline)}`].filter(Boolean).join(" · ");
        return (
          <li key={task.id}>
            <Button unstyled disabled={!event} className="ct-task" onClick={() => event && onOpen(event)}>
              {team && <span className="ct-avatar">{getInitials(name)}</span>}
              <span className="ct-event-content">
                <strong>{team ? name : work}</strong><small>{sub}</small>
              </span>
              <span className="ct-tag" data-task={task.status}>{getTaskStatusLabel(task.status)}</span>
              {event && <ChevronRight size={15} />}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export function ContractSchedule(props: ScheduleProps) {
  const [active, setActive] = useState<Section>("events");
  const progress = getProgressInfo(props.tasks);
  return (
    <section className="da-card ct-section ct-schedule">
      <SectionTabs<Section> label="Tổ chức thực hiện" active={active} select={setActive} items={[
        { key: "events", label: "Lịch trình" },
        { key: "tasks", label: "Công việc", count: progress && `${progress.completed}/${progress.total}` },
        { key: "team", label: "Nhân sự" },
      ]}>
        {props.onAdd && <Button unstyled className="ct-link" onClick={props.onAdd}
          data-testid="add-contract-event" aria-label="Thêm sự kiện"><Plus size={15} />Sự kiện</Button>}
      </SectionTabs>
      <div className="ct-region" key={active}>
        {active === "events" ? <Timeline {...props} /> : <TaskList {...props} team={active === "team"} />}
      </div>
    </section>
  );
}
