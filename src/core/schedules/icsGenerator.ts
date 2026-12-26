/**
 * Gerador RFC 5545 `.ics` 100% Determinístico (`src/core/schedules/icsGenerator.ts`).
 *
 * Gera calendário iCalendar compatível com Google Calendar, Apple Calendar e Outlook
 * a partir do feed unificado (`workbook_parts`, `schedule_slots`, `weekend_programs`,
 * `pw_shifts` e `publisher_absences`). Zero dependências externas.
 */

import type { CalendarFeedItem } from './types';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** RFC 5545 §3.1: dobrar linhas maiores que 75 caracteres com CRLF + espaço. */
function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < line.length) {
    const chunkLen = cursor === 0 ? 75 : 74;
    parts.push((cursor === 0 ? '' : ' ') + line.slice(cursor, cursor + chunkLen));
    cursor += chunkLen;
  }
  return parts.join('\r\n');
}

function foldSubscriptionLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '', bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) { parts.push(current); current=' '; bytes=1; }
    current+=char; bytes+=size;
  }
  parts.push(current);
  return parts.join('\r\n');
}

function isoDateToCompact(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

function addOneDayIso(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function normalizeTimeHHMM(raw: string | null): string | null {
  if (!raw) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(raw.trim());
  if (!m) return null;
  return `${m[1].padStart(2, '0')}${m[2]}00`;
}

export interface GenerateIcsOptions {
  readonly calendarName?: string;
  readonly dtstampUtc?: string;
  readonly subscription?: boolean;
}

export function generateIcsCalendar(
  items: readonly CalendarFeedItem[],
  options: GenerateIcsOptions = {}
): string {
  const calName = options.calendarName || 'RVM · Minhas Designações e Agenda';
  const dtstamp =
    options.dtstampUtc ||
    new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RVM Designacoes//Agenda Unificada//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    'X-WR-TIMEZONE:America/Sao_Paulo',
    ...(options.subscription ? ['REFRESH-INTERVAL;VALUE=DURATION:PT1H','X-PUBLISHED-TTL:PT1H','BEGIN:VTIMEZONE','TZID:America/Sao_Paulo','BEGIN:STANDARD','DTSTART:20190217T000000','TZOFFSETFROM:-0300','TZOFFSETTO:-0300','TZNAME:BRT','END:STANDARD','END:VTIMEZONE'] : []),
  ];

  for (const item of items) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.eventDate)) continue;
    const startCompact = isoDateToCompact(item.eventDate);
    const startClock = normalizeTimeHHMM(item.startTime);
    const endClock = normalizeTimeHHMM(item.endTime);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeIcsText(item.uid)}@rvm-designacoes.local`);
    lines.push(`DTSTAMP:${dtstamp}`);

    if (startClock) {
      lines.push(`DTSTART;TZID=America/Sao_Paulo:${startCompact}T${startClock}`);
      const endCompact = isoDateToCompact(item.endDate || item.eventDate);
      const effectiveEndClock = endClock || startClock;
      lines.push(`DTEND;TZID=America/Sao_Paulo:${endCompact}T${effectiveEndClock}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${startCompact}`);
      // Em eventos de dia inteiro (RFC 5545), DTEND é exclusivo (+1 dia)
      const exclusiveEnd = addOneDayIso(item.endDate || item.eventDate);
      lines.push(`DTEND;VALUE=DATE:${isoDateToCompact(exclusiveEnd)}`);
    }

    lines.push(`SUMMARY:${escapeIcsText(item.title)}`);
    if (item.subtitle) {
      lines.push(`DESCRIPTION:${escapeIcsText(item.subtitle)}`);
    }
    if (item.location) {
      lines.push(`LOCATION:${escapeIcsText(item.location)}`);
    }
    lines.push(`CATEGORIES:${item.category.toUpperCase()}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map(options.subscription ? foldSubscriptionLine : foldIcsLine).join('\r\n') + '\r\n';
}
