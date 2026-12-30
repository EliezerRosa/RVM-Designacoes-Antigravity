/**
 * Widget Central de Agenda RVM (`src/features/mobile/ui/CalendarWidget.tsx`).
 *
 * Inspirado no widget central do Android (referência visual), exibindo os compromissos
 * reais do publicador (próximas designações + ausências) agrupados por mês e dia,
 * com botão `+` acionando a micro-função DAV configurada (ex.: `absence.upsert`).
 */

import { format, isSameDay, parseISO, startOfDay, subDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useMemo } from 'react';
import type { LauncherAgendaEvent } from '../launcher';

interface CalendarWidgetProps {
  readonly events: readonly LauncherAgendaEvent[];
  readonly onQuickAdd?: () => void;
  readonly onSyncCalendar?: () => void;
}

function formatDayBadge(date: Date, today: Date) {
  if (isSameDay(date, today)) {
    const letter = format(date, 'EEEEEE', { locale: ptBR }).replace('.', '').slice(0, 1).toUpperCase();
    return { isToday: true, top: letter, day: format(date, 'd') };
  }
  return {
    isToday: false,
    top: format(date, 'EEE', { locale: ptBR }).replace('.', ''),
    day: format(date, 'd'),
  };
}

export function CalendarWidget({ events, onQuickAdd, onSyncCalendar }: CalendarWidgetProps) {
  const todayIso = format(new Date(), 'yyyy-MM-dd');

  const { grouped, titleDate, focusDay } = useMemo(() => {
    const today = startOfDay(parseISO(todayIso));
    const parsed = events
      .map((e) => ({ ...e, dateObj: parseISO(e.date) }))
      .filter((e) => !Number.isNaN(e.dateObj.getTime()))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? ''));

    const upcoming = parsed.filter((e) => e.dateObj >= subDays(today, 1));
    const visible = upcoming.length > 0 ? upcoming : parsed;
    const byDay = new Map<string, typeof visible>();
    for (const ev of visible) {
      const list = byDay.get(ev.date) ?? [];
      list.push(ev);
      byDay.set(ev.date, list);
    }
    const entries = Array.from(byDay.entries());
    const title = entries[0] ? parseISO(entries[0][0]) : today;
    return { grouped: entries, titleDate: title, focusDay: today };
  }, [events, todayIso]);

  return (
    <div className="rvm-cal-widget">
      <div className="rvm-cal-header">
        <h2 className="rvm-cal-month">{format(titleDate, 'LLLL', { locale: ptBR })}</h2>
        {onSyncCalendar && <button type="button" className="rvm-cal-add-btn" aria-label="Sincronizar agenda" title="Sincronizar agenda" onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();onSyncCalendar();}}>⇄</button>}
        {onQuickAdd ? (
          <button
            type="button"
            className="rvm-cal-add-btn"
            aria-label="Registrar ausência rápida"
            title="Registrar ausência"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onQuickAdd();
            }}
          >
            +
          </button>
        ) : null}
      </div>

      <div className="rvm-cal-scroll" role="region" aria-label="Compromissos da agenda" tabIndex={0}>
        {grouped.length === 0 ? (
          <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--mob-widget-muted)', marginTop: 28 }}>
            Nenhuma designação ou compromisso próximo agendado.
          </p>
        ) : (
          grouped.map(([dateStr, dayEvents], idx) => {
            const d = parseISO(dateStr);
            const badge = formatDayBadge(d, focusDay);
            const prevMonth =
              idx === 0 ? titleDate.getMonth() : parseISO(grouped[idx - 1][0]).getMonth();
            const showMonthHeading = d.getMonth() !== prevMonth;

            return (
              <div key={dateStr}>
                {showMonthHeading ? (
                  <h3
                    style={{
                      margin: '10px 4px 4px',
                      fontSize: 14,
                      fontWeight: 600,
                      textTransform: 'capitalize',
                    }}
                  >
                    {format(d, 'LLLL', { locale: ptBR })}
                  </h3>
                ) : null}

                <div className="rvm-cal-day-row">
                  <div className="rvm-cal-day-col">
                    {badge.isToday ? (
                      <div className="rvm-cal-today-pill">
                        <span style={{ fontSize: 9, lineHeight: 1 }}>{badge.top}</span>
                        <span style={{ fontSize: 12, lineHeight: 1 }}>{badge.day}</span>
                      </div>
                    ) : (
                      <>
                        <span style={{ fontSize: 10, color: 'var(--mob-widget-muted)' }}>
                          {badge.top}
                        </span>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{badge.day}</span>
                      </>
                    )}
                  </div>

                  <div className="rvm-cal-events-col">
                    {dayEvents.map((ev) => {
                      const timeTxt =
                        ev.start && ev.end ? `${ev.start} – ${ev.end}` : ev.start || ev.subtitle;
                      return (
                        <div key={ev.id} className={`rvm-cal-chip c-${ev.color}`}>
                          <p className="rvm-cal-chip-title">{ev.title}</p>
                          {timeTxt ? <p className="rvm-cal-chip-sub">{timeTxt}</p> : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
