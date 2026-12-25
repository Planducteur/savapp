/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { AgendaEvent } from '@/src/types';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Trash2,
  User as UserIcon,
  Calendar as CalendarIcon,
} from 'lucide-react';

interface AgendaCalendarViewProps {
  events: AgendaEvent[];
  onPlanForDate: (dateIso: string) => void;
  onDeleteEvent: (eventId: string) => void;
}

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const EVENT_TYPE_META: Record<
  AgendaEvent['type'],
  { label: string; shortLabel: string; pill: string; dot: string; badge: string }
> = {
  depot: {
    label: 'Dépôt Appareil',
    shortLabel: 'Dépôt',
    pill: 'bg-sky-50/75 text-sky-900 border-sky-200/70 hover:bg-sky-100/70',
    dot: 'bg-sky-400',
    badge: 'bg-sky-50/70 text-sky-800 border-sky-200/70',
  },
  retrait: {
    label: 'Retrait Appareil',
    shortLabel: 'Retrait',
    pill: 'bg-emerald-50/75 text-emerald-900 border-emerald-200/70 hover:bg-emerald-100/70',
    dot: 'bg-emerald-400',
    badge: 'bg-emerald-50/70 text-emerald-800 border-emerald-200/70',
  },
  intervention: {
    label: 'Intervention Extérieure',
    shortLabel: 'Intervention',
    pill: 'bg-amber-50/75 text-amber-900 border-amber-200/70 hover:bg-amber-100/70',
    dot: 'bg-amber-400',
    badge: 'bg-amber-50/70 text-amber-800 border-amber-200/70',
  },
  diagnostic: {
    label: 'Diagnostic Microscope',
    shortLabel: 'Diagnostic',
    pill: 'bg-violet-50/75 text-violet-900 border-violet-200/70 hover:bg-violet-100/70',
    dot: 'bg-violet-400',
    badge: 'bg-violet-50/70 text-violet-800 border-violet-200/70',
  },
  reparation: {
    label: 'Créneau Réparation',
    shortLabel: 'Réparation',
    pill: 'bg-blue-50/75 text-blue-900 border-blue-200/70 hover:bg-blue-100/70',
    dot: 'bg-blue-400',
    badge: 'bg-blue-50/70 text-blue-800 border-blue-200/70',
  },
};

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
  d.setDate(d.getDate() - day);
  return d;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export const AgendaCalendarView: React.FC<AgendaCalendarViewProps> = ({
  events,
  onPlanForDate,
  onDeleteEvent,
}) => {
  const today = useMemo(() => new Date(), []);
  const [calendarScale, setCalendarScale] = useState<'month' | 'week'>('month');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => toDateKey(new Date()));

  const eventsByDay = useMemo(() => {
    const map = new Map<string, AgendaEvent[]>();
    for (const evt of events) {
      const parsed = new Date(evt.start);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = toDateKey(parsed);
      const list = map.get(key) || [];
      list.push(evt);
      map.set(key, list);
    }
    for (const [, list] of map.entries()) {
      list.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
    }
    return map;
  }, [events]);

  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const gridStart = getMonday(firstOfMonth);
    const days: { date: Date; inCurrentMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      days.push({ date: d, inCurrentMonth: d.getMonth() === month });
    }
    // Trim trailing week if entirely in next month
    if (days.slice(35).every((d) => !d.inCurrentMonth)) {
      return days.slice(0, 35);
    }
    return days;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const monday = getMonday(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const selectedDate = useMemo(() => {
    const [y, m, d] = selectedDateKey.split('-').map(Number);
    if (!y || !m || !d) return new Date();
    return new Date(y, m - 1, d);
  }, [selectedDateKey]);

  const selectedDayEvents = eventsByDay.get(selectedDateKey) || [];

  const headerTitle = useMemo(() => {
    if (calendarScale === 'month') {
      const raw = cursorDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      return raw.charAt(0).toUpperCase() + raw.slice(1);
    }
    const start = weekDays[0];
    const end = weekDays[6];
    const startStr = start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    const endStr = end.toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    return `${startStr} – ${endStr}`;
  }, [calendarScale, cursorDate, weekDays]);

  const handleNavigate = (dir: -1 | 1) => {
    const next = new Date(cursorDate);
    if (calendarScale === 'month') {
      next.setDate(1);
      next.setMonth(next.getMonth() + dir);
    } else {
      next.setDate(next.getDate() + dir * 7);
    }
    setCursorDate(next);
  };

  const handleGoToday = () => {
    const now = new Date();
    setCursorDate(now);
    setSelectedDateKey(toDateKey(now));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Main Calendar Card */}
      <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden min-w-0">
        {/* Calendar Toolbar */}
        <div className="px-4 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <div className="inline-flex items-center bg-slate-50 border border-slate-200 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => handleNavigate(-1)}
                className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white transition-colors"
                aria-label="Période précédente"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                className="px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-white rounded-lg transition-colors"
              >
                Aujourd&apos;hui
              </button>
              <button
                type="button"
                onClick={() => handleNavigate(1)}
                className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white transition-colors"
                aria-label="Période suivante"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              {headerTitle}
            </h3>
          </div>

          <div className="inline-flex items-center bg-slate-100/80 border border-slate-200/80 p-0.5 rounded-xl self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setCalendarScale('month')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                calendarScale === 'month'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Mois
            </button>
            <button
              type="button"
              onClick={() => setCalendarScale('week')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                calendarScale === 'week'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Semaine
            </button>
          </div>
        </div>

        {/* Month View */}
        {calendarScale === 'month' && (
          <div className="p-2 sm:p-4">
            <div className="grid grid-cols-7 gap-1 mb-1.5">
              {WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="text-center text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400 py-1"
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {monthDays.map(({ date, inCurrentMonth }) => {
                const key = toDateKey(date);
                const dayEvents = eventsByDay.get(key) || [];
                const isToday = isSameDay(date, today);
                const isSelected = key === selectedDateKey;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedDateKey(key)}
                    className={`min-h-[58px] sm:min-h-[96px] p-1 sm:p-1.5 rounded-xl border text-left flex flex-col transition-all cursor-pointer min-w-0 ${
                      isSelected
                        ? 'bg-sky-50/50 border-sky-300/80 ring-1 ring-sky-200/80 shadow-2xs'
                        : inCurrentMonth
                        ? 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/60'
                        : 'bg-slate-50/50 border-slate-100 text-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-lg text-[11px] sm:text-xs font-semibold tabular-nums ${
                          isToday
                            ? 'bg-slate-900 text-white shadow-2xs'
                            : inCurrentMonth
                            ? 'text-slate-800'
                            : 'text-slate-400'
                        }`}
                      >
                        {date.getDate()}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="text-[10px] font-semibold text-slate-500 sm:hidden tabular-nums">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    {/* Mobile compact color dots */}
                    {dayEvents.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 mt-auto pt-1 sm:hidden">
                        {dayEvents.slice(0, 4).map((evt) => (
                          <span
                            key={evt.id}
                            className={`w-1.5 h-1.5 rounded-full ${EVENT_TYPE_META[evt.type].dot}`}
                          />
                        ))}
                      </div>
                    )}

                    {/* Desktop/tablet event pills */}
                    <div className="hidden sm:flex flex-col gap-1 mt-1.5 w-full min-w-0">
                      {dayEvents.slice(0, 2).map((evt) => {
                        const meta = EVENT_TYPE_META[evt.type];
                        const time = new Date(evt.start).toLocaleTimeString('fr-FR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                        return (
                          <div
                            key={evt.id}
                            className={`px-1.5 py-0.5 rounded-md border text-[10px] font-medium truncate leading-tight ${meta.pill}`}
                            title={`${time} · ${evt.title} (${evt.clientName})`}
                          >
                            <span className="font-mono font-semibold mr-1">{time}</span>
                            <span>{evt.title}</span>
                          </div>
                        );
                      })}
                      {dayEvents.length > 2 && (
                        <span className="text-[10px] font-semibold text-slate-500 pl-1">
                          +{dayEvents.length - 2} autre{dayEvents.length - 2 > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Week View */}
        {calendarScale === 'week' && (
          <div className="p-3 sm:p-4 overflow-x-auto">
            <div className="grid grid-cols-1 sm:grid-cols-7 gap-2 sm:min-w-[680px]">
              {weekDays.map((date, idx) => {
                const key = toDateKey(date);
                const dayEvents = eventsByDay.get(key) || [];
                const isToday = isSameDay(date, today);
                const isSelected = key === selectedDateKey;

                return (
                  <div
                    key={key}
                    onClick={() => setSelectedDateKey(key)}
                    className={`rounded-xl border p-2.5 flex flex-col gap-2 cursor-pointer transition-all min-h-[120px] sm:min-h-[260px] ${
                      isSelected
                        ? 'bg-sky-50/45 border-sky-300/80 ring-1 ring-sky-200/70'
                        : 'bg-slate-50/40 border-slate-200/80 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between sm:flex-col sm:items-start gap-1 pb-2 border-b border-slate-100">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {WEEKDAY_LABELS[idx]}
                      </span>
                      <span
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-bold tabular-nums ${
                          isToday ? 'bg-slate-900 text-white' : 'text-slate-800'
                        }`}
                      >
                        {date.getDate()}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5 flex-1">
                      {dayEvents.length === 0 ? (
                        <span className="text-[11px] text-slate-300 italic">Libre</span>
                      ) : (
                        dayEvents.map((evt) => {
                          const meta = EVENT_TYPE_META[evt.type];
                          const time = new Date(evt.start).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          });
                          return (
                            <div
                              key={evt.id}
                              className={`p-1.5 rounded-lg border text-[11px] leading-snug space-y-0.5 ${meta.pill}`}
                            >
                              <div className="font-mono font-bold text-[10px]">{time}</div>
                              <div className="font-semibold line-clamp-2">{evt.title}</div>
                              <div className="text-[10px] opacity-80 truncate">{evt.clientName}</div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Legend */}
        <div className="px-4 py-2.5 bg-slate-50/60 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600">
          {(Object.keys(EVENT_TYPE_META) as AgendaEvent['type'][]).map((typeKey) => (
            <span key={typeKey} className="inline-flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${EVENT_TYPE_META[typeKey].dot}`} />
              <span>{EVENT_TYPE_META[typeKey].shortLabel}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Selected Day Tasks Panel */}
      <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-start justify-between gap-2 bg-slate-50/50">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <CalendarIcon className="w-3.5 h-3.5" />
              <span>{isSameDay(selectedDate, today) ? "Aujourd'hui" : 'Journée sélectionnée'}</span>
            </div>
            <h4 className="text-sm font-bold text-slate-900 capitalize mt-0.5">
              {selectedDate.toLocaleDateString('fr-FR', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {selectedDayEvents.length === 0
                ? 'Aucune tâche planifiée'
                : `${selectedDayEvents.length} tâche${selectedDayEvents.length > 1 ? 's' : ''} planifiée${
                    selectedDayEvents.length > 1 ? 's' : ''
                  }`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onPlanForDate(selectedDateKey)}
            className="px-2.5 py-1.5 rounded-xl bg-sky-50/70 hover:bg-sky-100/70 text-sky-900 border border-sky-200/70 text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-sky-700" />
            <span>Planifier</span>
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[520px] overflow-y-auto">
          {selectedDayEvents.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
                <CalendarIcon className="w-5 h-5" />
              </div>
              <p className="text-xs text-slate-500">Aucun rendez-vous ni tâche ce jour.</p>
              <button
                type="button"
                onClick={() => onPlanForDate(selectedDateKey)}
                className="text-xs font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
              >
                + Ajouter un rendez-vous pour ce jour
              </button>
            </div>
          ) : (
            selectedDayEvents.map((evt) => {
              const meta = EVENT_TYPE_META[evt.type];
              const startDate = new Date(evt.start);
              const endDate = new Date(evt.end);
              const startTime = startDate.toLocaleTimeString('fr-FR', {
                hour: '2-digit',
                minute: '2-digit',
              });
              const endTime = Number.isNaN(endDate.getTime())
                ? null
                : endDate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

              return (
                <div
                  key={evt.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border ${meta.badge}`}
                    >
                      {meta.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-slate-600 whitespace-nowrap">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>
                        {startTime}
                        {endTime ? ` – ${endTime}` : ''}
                      </span>
                    </span>
                  </div>

                  <div>
                    <h5 className="font-bold text-slate-900 text-xs leading-snug">{evt.title}</h5>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      <span className="font-semibold">{evt.clientName}</span>
                      {evt.clientPhone && <span> • {evt.clientPhone}</span>}
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-500 space-y-1 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{evt.location || 'Atelier SAV'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <UserIcon className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>{evt.technicianName}</span>
                    </div>
                    {evt.ticketCode && (
                      <div className="text-[10px] font-mono text-slate-600 bg-slate-50 border border-slate-200/80 px-2 py-0.5 rounded inline-block">
                        Ticket : {evt.ticketCode}
                      </div>
                    )}
                  </div>

                  {evt.notes && (
                    <p className="text-[11px] text-slate-500 italic bg-slate-50/80 p-2 rounded-lg">
                      &laquo;&nbsp;{evt.notes}&nbsp;&raquo;
                    </p>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => onDeleteEvent(evt.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-rose-700 bg-rose-50/50 hover:bg-rose-100/60 border border-rose-200/60 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3 text-rose-500" />
                      <span>Supprimer</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
