"use client";

import { CalendarDays, Check, ChevronLeft, ChevronRight, Columns3, Copy, RotateCcw, ExternalLink, Plus, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { QRCodeSVG } from "qrcode.react";
import { addWeeks, endOfWeek, startOfWeek, subWeeks } from "date-fns";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { EventCard } from "@/components/event-card";
import { EventPageModal } from "@/components/event-page-modal";
import { useCalendarHold } from "@/components/use-calendar-hold";
import { RouteGuard } from "@/components/route-guard";
import { useApp } from "@/components/app-provider";
import { createEvent, deleteEvent, saveEventColor, updateEvent } from "@/lib/data-store";
import { eventColors, type EventColor } from "@/lib/event-colors";
import {
  addMonths,
  format,
  getCalendarGridDays,
  isDayInMonth,
  isEventOnDay,
  monthLabel,
  subMonths
} from "@/lib/date-utils";
import type { AssignmentRole, Event } from "@/lib/types";
import { assignmentRolesForEventType } from "@/lib/gamification";
import { loadPreferences } from "@/lib/preferences";

const CalendarWeekView = dynamic(
  () => import("@/components/calendar-week-view").then((module) => module.CalendarWeekView),
  { ssr: false, loading: () => <div className="calendar-week-loading">Wochenansicht wird geladen...</div> }
);

const weekdays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

export default function CalendarPage() {
  const { data, isAdmin, refresh, updateData } = useApp();
  const hold = useCalendarHold();
  const [touchMode, setTouchMode] = useState(false);
  const [calendarError, setCalendarError] = useState("");
  const [month, setMonth] = useState(() => new Date());
  const [view, setView] = useState<"month" | "week">(() => loadPreferences().defaultCalendarView);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; eventId: string; source: "hold" | "right-click" } | null>(null);
  const [colorNote, setColorNote] = useState("");
  useEffect(() => {
    if (!colorNote) return;
    const timeout = window.setTimeout(() => setColorNote(""), 6000);
    return () => window.clearTimeout(timeout);
  }, [colorNote]);
  const [savingColor, setSavingColor] = useState(false);
  const [draggingEventId, setDraggingEventId] = useState<string | null>(null);
  const [dragOverDayKey, setDragOverDayKey] = useState<string | null>(null);
  const [requestUrl, setRequestUrl] = useState("");
  const [requestUrlCopied, setRequestUrlCopied] = useState(false);
  const deletingRef = useRef(false);
  const creatingDayRef = useRef<Set<string>>(new Set());
  const lastDragEndedAtRef = useRef(0);
  const requestedEventHandledRef = useRef(false);

  const calendarDays = useMemo(() => getCalendarGridDays(month), [month]);
  const selectedEvent = data.events.find((event) => event.id === selectedEventId) ?? null;
  const menuEvent = data.events.find((event) => event.id === contextMenu?.eventId);

  useEffect(() => {
    const pointer = window.matchMedia("(pointer: coarse)");
    function sync() { setTouchMode(pointer.matches); }
    sync();
    pointer.addEventListener("change", sync);
    return () => pointer.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    setRequestUrl(new URL("/request/motion", window.location.origin).toString());
  }, []);

  useEffect(() => {
    if (requestedEventHandledRef.current || !data.events.length) return;
    const requestedEventId = new URLSearchParams(window.location.search).get("event");
    if (!requestedEventId) {
      requestedEventHandledRef.current = true;
      return;
    }
    const requestedEvent = data.events.find((item) => item.id === requestedEventId);
    if (!requestedEvent) return;
    requestedEventHandledRef.current = true;
    setMonth(new Date(requestedEvent.startsAt));
    setSelectedEventId(requestedEvent.id);
  }, [data.events]);

  function showEventMenu(eventId: string, x: number, y: number, source: "hold" | "right-click") {
    setContextMenu({
      eventId,
      source,
      x: Math.max(8, Math.min(x, window.innerWidth - 264)),
      y: Math.max(8, Math.min(y, window.innerHeight - (view === "week" ? 268 : 124)))
    });
  }

  function canDelete(event: Event) {
    return !event.id.startsWith("optimistic-") && (isAdmin || event.status !== "Abgeschlossen");
  }

  async function changeColor(event: Event, color: EventColor | null) {
    if (savingColor || !canDelete(event)) return;
    setSavingColor(true);
    setCalendarError("");
    try {
      const result = await saveEventColor(event.id, color);
      setColorNote(result === "local" ? "Nur in diesem Browser gespeichert. Für alle Geräte fehlt die Kalender-Migration." : "");
      updateData((current) => ({ ...current, events: current.events.map((item) => item.id === event.id ? { ...item, calendarColor: color } : item) }));
      setContextMenu(null);
    } catch (error) {
      setContextMenu(null);
      setColorNote(error instanceof Error ? error.message : "Die Farbe konnte nicht gespeichert werden.");
    } finally {
      setSavingColor(false);
    }
  }

  async function removeEvent(event: Event) {
    if (deletingRef.current || !canDelete(event) || !window.confirm(`„${event.title}“ wirklich löschen?`)) return;
    deletingRef.current = true;
    setCalendarError("");
    setContextMenu(null);
    setSelectedEventId(null);
    try {
      await deleteEvent(event.id);
      updateData((current) => ({
        ...current,
        events: current.events.filter((item) => item.id !== event.id),
        assignments: current.assignments.filter((item) => item.eventId !== event.id),
        attendance: current.attendance.filter((item) => item.eventId !== event.id),
        availability: current.availability.filter((item) => item.eventId !== event.id)
      }));
      void refresh().catch(() => undefined);
    } catch (error) {
      setCalendarError(error instanceof Error ? error.message : "Die Veranstaltung konnte nicht gelöscht werden.");
    } finally {
      deletingRef.current = false;
    }
  }

  async function createEventAt(startsAt: Date, endsAt: Date) {
    const dayKey = `${format(startsAt, "yyyy-MM-dd-HH-mm")}-${format(endsAt, "HH-mm")}`;
    if (creatingDayRef.current.has(dayKey)) {
      return;
    }
    creatingDayRef.current.add(dayKey);
    const optimisticEvent: Event = {
      id: `optimistic-event-${Date.now()}`,
      title: "Neue Veranstaltung",
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      location: "",
      eventType: "",
      status: "Nicht begonnen",
      techNeeds: "",
      notes: "",
      presentationFiles: [],
      createdAt: new Date().toISOString()
    };

    updateData((current) => ({ ...current, events: [optimisticEvent, ...current.events] }));
    setSelectedEventId(optimisticEvent.id);

    try {
      const event = await createEvent({
        title: optimisticEvent.title,
        startsAt: optimisticEvent.startsAt,
        endsAt: optimisticEvent.endsAt,
        location: optimisticEvent.location,
        eventType: optimisticEvent.eventType,
        status: optimisticEvent.status,
        techNeeds: optimisticEvent.techNeeds,
        notes: optimisticEvent.notes,
        presentationFiles: optimisticEvent.presentationFiles
      });
      updateData((current) => ({
        ...current,
        events: [
          event,
          ...current.events.filter(
            (item) =>
              item.id !== optimisticEvent.id &&
              item.id !== event.id &&
              !(item.id.startsWith("optimistic-event-") && eventSignature(item) === eventSignature(event))
          )
        ]
      }));
      setSelectedEventId(event.id);
    } catch (error) {
      updateData((current) => ({
        ...current,
        events: current.events.filter((item) => item.id !== optimisticEvent.id)
      }));
      setSelectedEventId(null);
      console.error("Veranstaltung konnte nicht erstellt werden:", error);
    } finally {
      creatingDayRef.current.delete(dayKey);
    }
  }

  function createEventOnDay(day: Date) {
    const startsAt = new Date(day);
    startsAt.setHours(13, 0, 0, 0);
    const endsAt = new Date(day);
    endsAt.setHours(16, 0, 0, 0);
    return createEventAt(startsAt, endsAt);
  }

  async function moveEventToDay(eventId: string, targetDay: Date) {
    const event = data.events.find((item) => item.id === eventId);
    if (!event || event.id.startsWith("optimistic-event-")) {
      return;
    }

    const nextTimes = moveEventTimesToDay(event, targetDay);
    if (event.startsAt === nextTimes.startsAt && event.endsAt === nextTimes.endsAt) {
      return;
    }

    const previousTimes = { startsAt: event.startsAt, endsAt: event.endsAt };
    const saveMove = updateEvent(eventId, nextTimes);
    updateData((current) => ({
      ...current,
      events: current.events.map((item) => (item.id === eventId ? { ...item, ...nextTimes } : item))
    }));

    try {
      await saveMove;
    } catch (error) {
      updateData((current) => ({
        ...current,
        events: current.events.map((item) => (item.id === eventId ? { ...item, ...previousTimes } : item))
      }));
      console.error("Veranstaltung konnte nicht verschoben werden:", error);
    }
  }

  async function changeEventTimes(eventId: string, startsAt: string, endsAt: string, revert: () => void) {
    const previous = data.events.find((item) => item.id === eventId);
    if (!previous) {
      revert();
      return;
    }
    const patch = { startsAt, endsAt };
    updateData((current) => ({
      ...current,
      events: current.events.map((item) => (item.id === eventId ? { ...item, ...patch } : item))
    }));
    try {
      await updateEvent(eventId, patch);
    } catch (error) {
      revert();
      updateData((current) => ({
        ...current,
        events: current.events.map((item) =>
          item.id === eventId ? { ...item, startsAt: previous.startsAt, endsAt: previous.endsAt } : item
        )
      }));
      console.error("Zeit konnte nicht geändert werden:", error);
    }
  }

  const weekStart = startOfWeek(month, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(month, { weekStartsOn: 1 });
  const calendarLabel = view === "month"
    ? monthLabel(month)
    : `${format(weekStart, "dd.MM.")} - ${format(weekEnd, "dd.MM.yyyy")}`;

  return (
    <RouteGuard>
      <AppShell title="Veranstaltungskalender" contentClassName="calendar-content" titleIcon={<CalendarDays size={30} />}>
        <section className="calendar-board-wrap"
          onPointerDownCapture={(pointer) => {
            if (!(pointer.target instanceof Element)) return;
            const eventId = pointer.target.closest<HTMLElement>("[data-calendar-event]")?.dataset.calendarEvent;
            const { clientX, clientY } = pointer;
            if (eventId) {
              hold.start(pointer, () => showEventMenu(eventId, clientX, clientY, "hold"), true);
              return;
            }
            if (pointer.target.closest("button, a")) return;
            const day = pointer.target.closest<HTMLElement>("[data-calendar-day]")?.dataset.calendarDay;
            if (day) hold.start(pointer, () => void createEventOnDay(new Date(`${day}T12:00:00`)));
          }}
          onContextMenu={(menuEvent) => {
            if (!(menuEvent.target instanceof Element)) return;
            if (hold.suppressNativeMenu(menuEvent)) return;
            const eventId = menuEvent.target.closest<HTMLElement>("[data-calendar-event]")?.dataset.calendarEvent;
            if (!eventId) return;
            menuEvent.preventDefault();
            showEventMenu(eventId, menuEvent.clientX, menuEvent.clientY, "right-click");
          }}
        >
          {calendarError ? <p className="error-text" role="alert">{calendarError}</p> : null}
          <div className="calendar-board-toolbar">
            <div className="calendar-toolbar-leading">
              <div className="calendar-month-label">{calendarLabel}</div>
              <div className="calendar-view-switch" aria-label="Kalenderansicht">
                <button className={view === "month" ? "is-active" : ""} type="button" onClick={() => setView("month")}>
                  <CalendarDays size={15} /> Monat
                </button>
                <button className={view === "week" ? "is-active" : ""} type="button" onClick={() => setView("week")}>
                  <Columns3 size={15} /> Woche
                </button>
              </div>
            </div>
            <div className="calendar-actions">
              {!touchMode ? <button className="icon-button calendar-create-action" type="button" aria-label="Veranstaltung hinzufügen" title="Veranstaltung hinzufügen" onClick={() => createEventOnDay(new Date())}>
                <Plus size={18} />
              </button> : null}
              <button className="button compact" type="button" onClick={() => setMonth(new Date())}>
                Heute
              </button>
              <button className="icon-button" type="button" aria-label="Vorheriger Zeitraum" onClick={() => setMonth(view === "month" ? subMonths(month, 1) : subWeeks(month, 1))}>
                <ChevronLeft size={18} />
              </button>
              <button className="icon-button" type="button" aria-label="Nächster Zeitraum" onClick={() => setMonth(view === "month" ? addMonths(month, 1) : addWeeks(month, 1))}>
                <ChevronRight size={18} />
              </button>
            </div>
          </div>

          <p className="calendar-mobile-hint">{view === "month" ? "Tag lange drücken, um eine Veranstaltung hinzuzufügen." : "Ein Zeitfeld lange drücken, um eine Veranstaltung hinzuzufügen."}</p>
          {view === "month" ? <div className="calendar-board" aria-label="Monatskalender">
            {weekdays.map((weekday) => (
              <div className="calendar-weekday" key={weekday}>
                {weekday}
              </div>
            ))}
            {calendarDays.map((day) => {
              const dayKey = format(day, "yyyy-MM-dd");
              const dayEvents = uniqueEvents(data.events)
                  .filter((event) => isEventOnDay(event.startsAt, day))
                  .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
              const inCurrentMonth = isDayInMonth(day, month);
              const isToday = format(day, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd");
              const dayClassName = [
                "calendar-day",
                inCurrentMonth ? "" : "is-muted",
                isToday ? "is-today" : "",
                dayEvents.length ? "has-events" : "",
                dragOverDayKey === dayKey ? "is-drop-target" : ""
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <div
                  key={day.toISOString()}
                  className={dayClassName}
                  data-calendar-day={dayKey}
                  onDragEnter={(dragEvent) => {
                    if (!draggingEventId) {
                      return;
                    }
                    dragEvent.preventDefault();
                    setDragOverDayKey(dayKey);
                  }}
                  onDragOver={(dragEvent) => {
                    if (!draggingEventId) {
                      return;
                    }
                    dragEvent.preventDefault();
                    dragEvent.dataTransfer.dropEffect = "move";
                    setDragOverDayKey(dayKey);
                  }}
                  onDrop={(dragEvent) => {
                    const eventId = dragEvent.dataTransfer.getData("application/x-ak-motion-event") || draggingEventId;
                    if (!eventId) {
                      return;
                    }
                    dragEvent.preventDefault();
                    setDraggingEventId(null);
                    setDragOverDayKey(null);
                    lastDragEndedAtRef.current = Date.now();
                    void moveEventToDay(eventId, day);
                  }}
                >
                  <div className="calendar-day-header">
                    <button
                      className="calendar-add-button"
                      type="button"
                      aria-label={`Veranstaltung am ${format(day, "dd.MM.yyyy")} hinzufügen`}
                      onClick={(clickEvent) => {
                        clickEvent.stopPropagation();
                        createEventOnDay(day);
                      }}
                    >
                      <Plus size={16} />
                    </button>
                    <span className="day-number">{format(day, "d")}</span>
                    <span>{weekdays[(day.getDay() + 6) % 7]}</span>
                  </div>
                  {dayEvents.map((event) => (
                    <EventCard
                      key={event.id}
                      event={event}
                      compact
                      staffingComplete={isEventStaffed(event, data.assignments)}
                      onOpen={() => {
                        if (Date.now() - lastDragEndedAtRef.current < 180) {
                          return;
                        }
                        setSelectedEventId(event.id);
                      }}
                      draggable={!touchMode}
                      onDragStart={(dragEvent) => {
                        setDraggingEventId(event.id);
                        dragEvent.dataTransfer.effectAllowed = "move";
                        dragEvent.dataTransfer.setData("application/x-ak-motion-event", event.id);
                        dragEvent.dataTransfer.setData("text/plain", event.title);
                      }}
                      onDragEnd={() => {
                        setDraggingEventId(null);
                        setDragOverDayKey(null);
                        lastDragEndedAtRef.current = Date.now();
                      }}
                    />
                  ))}
                </div>
              );
            })}
          </div> : (
            <CalendarWeekView
              date={month}
              events={uniqueEvents(data.events)}
              onCreate={(start, end) => void createEventAt(start, end)}
              onOpen={setSelectedEventId}
              touchMode={touchMode}
              onTimeChange={(eventId, startsAt, endsAt, revert) => void changeEventTimes(eventId, startsAt, endsAt, revert)}
            />
          )}
        </section>

        {requestUrl ? (
          <section className="calendar-share" aria-labelledby="calendar-share-title">
            <div className="calendar-share-copy">
              <span className="eyebrow">Für Veranstalter</span>
              <h2 id="calendar-share-title">Anfrageformular teilen</h2>
              <p>Link kopieren oder QR-Code direkt mit einem anderen Gerät scannen.</p>
              <div className="calendar-share-actions">
                <a className="button" href={requestUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Formular öffnen</a>
                <button className="button primary" type="button" onClick={async () => {
                  await navigator.clipboard.writeText(requestUrl);
                  setRequestUrlCopied(true);
                  window.setTimeout(() => setRequestUrlCopied(false), 1400);
                }}>{requestUrlCopied ? <Check size={16} /> : <Copy size={16} />} {requestUrlCopied ? "Kopiert" : "Link kopieren"}</button>
              </div>
            </div>
            <div className="calendar-share-qr" aria-label="QR-Code zum Anfrageformular">
              <QRCodeSVG value={requestUrl} size={126} bgColor="#ffffff" fgColor="#111111" marginSize={2} />
            </div>
          </section>
        ) : null}

        {selectedEvent ? (
          <EventPageModal
            event={selectedEvent}
            onClose={() => setSelectedEventId(null)}
          />
        ) : null}

        {colorNote && <div className="calendar-color-note" role="status">{colorNote}</div>}
        {contextMenu && menuEvent ? (
          <div className="context-scrim" role="presentation" onClick={() => setContextMenu(null)}>
            <div
              className="calendar-context-menu"
              style={{ left: contextMenu.x, top: contextMenu.y }}
              onClick={(clickEvent) => clickEvent.stopPropagation()}
            >
              <strong className="calendar-menu-title">{menuEvent.title}</strong>
              <button
                type="button"
                onClick={() => {
                  setSelectedEventId(contextMenu.eventId);
                  setContextMenu(null);
                }}
              >
                <CalendarDays size={16} /> Veranstaltung öffnen
              </button>
              {contextMenu.source === "hold" && canDelete(menuEvent) ? <button className="danger" type="button" onClick={() => void removeEvent(menuEvent)}>
                <Trash2 size={15} />
                Löschen
              </button> : null}
              {view === "week" && canDelete(menuEvent) ? (
                <div className="calendar-color-picker" role="group" aria-label="Veranstaltungsfarbe">
                  <span>Farbe <b>{savingColor ? "Speichern…" : menuEvent.calendarColor ? eventColors[menuEvent.calendarColor].label : "Standard"}</b></span>
                  <div className="calendar-color-swatches">
                    {(Object.keys(eventColors) as EventColor[]).map((color) => (
                      <button key={color} type="button" aria-label={eventColors[color].label} title={eventColors[color].label}
                        aria-pressed={menuEvent.calendarColor === color} disabled={savingColor}
                        style={{ backgroundColor: eventColors[color].accent }} onClick={() => void changeColor(menuEvent, color)}>
                        {menuEvent.calendarColor === color ? <Check size={15} /> : null}
                      </button>
                    ))}
                  </div>
                  <button type="button" disabled={savingColor || !menuEvent.calendarColor} onClick={() => void changeColor(menuEvent, null)}>
                    <RotateCcw size={14} /> Zurücksetzen
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </AppShell>
    </RouteGuard>
  );
}

function isEventStaffed(event: Event, assignments: Array<{ eventId: string; role: AssignmentRole }>) {
  if (event.eventType.trim().toLowerCase() === "termin") {
    return assignments.some((assignment) => assignment.eventId === event.id && assignment.role === "Teilnehmer");
  }
  const requiredRoles = assignmentRolesForEventType(event.eventType).filter((role) => role === "Ton" || role === "Licht");
  return requiredRoles.every((role) => assignments.some((assignment) => assignment.eventId === event.id && assignment.role === role));
}

function eventSignature(event: Event) {
  return [event.title.trim().toLowerCase(), event.startsAt, event.endsAt, event.location.trim().toLowerCase()].join("|");
}

function moveEventTimesToDay(event: Event, targetDay: Date) {
  const currentStart = new Date(event.startsAt);
  const currentEnd = new Date(event.endsAt);
  const durationMs = Math.max(0, currentEnd.getTime() - currentStart.getTime());
  const nextStart = new Date(targetDay);
  nextStart.setHours(currentStart.getHours(), currentStart.getMinutes(), currentStart.getSeconds(), currentStart.getMilliseconds());
  const nextEnd = new Date(nextStart.getTime() + durationMs);

  return {
    startsAt: nextStart.toISOString(),
    endsAt: nextEnd.toISOString()
  };
}

function uniqueEvents(events: Event[]) {
  const savedEventSignatures = new Set(
    events.filter((event) => !event.id.startsWith("optimistic-event-")).map((event) => eventSignature(event))
  );
  const seen = new Set<string>();
  return events.filter((event) => {
    if (event.id.startsWith("optimistic-event-") && savedEventSignatures.has(eventSignature(event))) {
      return false;
    }
    if (seen.has(event.id)) {
      return false;
    }
    seen.add(event.id);
    return true;
  });
}
