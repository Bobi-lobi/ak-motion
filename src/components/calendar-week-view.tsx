"use client";

import FullCalendar from "@fullcalendar/react";
import interactionPlugin from "@fullcalendar/interaction";
import timeGridPlugin from "@fullcalendar/timegrid";
import deLocale from "@fullcalendar/core/locales/de";
import type { DateSelectArg, EventClickArg, EventDropArg, EventMountArg } from "@fullcalendar/core";
import type { EventResizeDoneArg } from "@fullcalendar/interaction";
import type { Event } from "@/lib/types";
import { eventColors, readEventColor } from "@/lib/event-colors";

export function CalendarWeekView({
  date,
  events,
  onCreate,
  onOpen,
  touchMode,
  onTimeChange
}: {
  date: Date;
  events: Event[];
  onCreate: (start: Date, end: Date) => void;
  onOpen: (eventId: string) => void;
  touchMode: boolean;
  onTimeChange: (eventId: string, startsAt: string, endsAt: string, revert: () => void) => void;
}) {
  function handleDrop(info: EventDropArg | EventResizeDoneArg) {
    const start = info.event.start;
    const end = info.event.end;
    if (!start || !end) {
      info.revert();
      return;
    }
    onTimeChange(info.event.id, start.toISOString(), end.toISOString(), info.revert);
  }

  return (
    <div className="calendar-week-view" aria-label="Wochenkalender">
      <FullCalendar
        key={date.toISOString().slice(0, 10)}
        plugins={[timeGridPlugin, interactionPlugin]}
        initialView="timeGridWeek"
        initialDate={date}
        locale={deLocale}
        firstDay={1}
        headerToolbar={false}
        allDaySlot={false}
        nowIndicator
        selectable
        selectMirror
        editable={!touchMode}
        eventResizableFromStart
        eventLongPressDelay={1200}
        selectLongPressDelay={550}
        slotMinTime="00:00:00"
        slotMaxTime="24:00:00"
        scrollTime="07:00:00"
        slotDuration="00:15:00"
        slotLabelInterval="01:00:00"
        snapDuration="00:15:00"
        height="auto"
        expandRows
        events={events.map((event) => {
          const color = readEventColor(event.calendarColor);
          return {
            id: event.id,
            title: event.title,
            start: event.startsAt,
            end: event.endsAt,
            classNames: color ? ["has-calendar-color"] : event.eventType.trim().toLowerCase() === "termin" ? ["is-appointment"] : [],
            borderColor: color ? eventColors[color].accent : undefined,
            backgroundColor: color ? eventColors[color].background : undefined
          };
        })}
        select={(info: DateSelectArg) => {
          info.view.calendar.unselect();
          if (info.jsEvent?.type === "touchcancel" || (touchMode && info.jsEvent?.type !== "touchend")) return;
          onCreate(info.start, info.end);
        }}
        eventClick={(info: EventClickArg) => onOpen(info.event.id)}
        eventDidMount={(info: EventMountArg) => {
          info.el.dataset.calendarEvent = info.event.id;
        }}
        eventDrop={handleDrop}
        eventResize={handleDrop}
        eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
        slotLabelFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
        dayHeaderFormat={{ weekday: "short" }}
      />
    </div>
  );
}
