import type { CalendarEvent, EventDraft, RecurrenceFreq } from './types';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function formatIcsUtcDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '19700101T000000Z';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const h = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const s = String(d.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${day}T${h}${min}${s}Z`;
}

function formatIcsDateOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '19700101';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function exportEventsToIcs(events: CalendarEvent[], calendarName = 'Планировщик расписания'): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SchedulePlanner//Coursework Calendar 1.0//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  const stamp = formatIcsUtcDateTime(new Date().toISOString());

  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@calendar.local`);
    lines.push(`DTSTAMP:${stamp}`);
    if (ev.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${formatIcsDateOnly(ev.startIso)}`);
      lines.push(`DTEND;VALUE=DATE:${formatIcsDateOnly(ev.endIso)}`);
    } else {
      lines.push(`DTSTART:${formatIcsUtcDateTime(ev.startIso)}`);
      lines.push(`DTEND:${formatIcsUtcDateTime(ev.endIso)}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    if (ev.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    }
    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }
    const statusMap: Record<CalendarEvent['status'], string> = {
      scheduled: 'CONFIRMED',
      completed: 'CONFIRMED',
      cancelled: 'CANCELLED',
    };
    lines.push(`STATUS:${statusMap[ev.status]}`);

    const priorityMap: Record<CalendarEvent['priority'], number> = {
      high: 1,
      medium: 5,
      low: 9,
    };
    lines.push(`PRIORITY:${priorityMap[ev.priority]}`);

    if (ev.recurrenceFreq !== 'none') {
      const freqUpper = ev.recurrenceFreq.toUpperCase();
      let rrule = `FREQ=${freqUpper}`;
      if (ev.recurrenceInterval > 1) {
        rrule += `;INTERVAL=${ev.recurrenceInterval}`;
      }
      if (ev.recurrenceUntil) {
        const untilIso =
          ev.recurrenceUntil.length === 10
            ? `${ev.recurrenceUntil}T23:59:59.000Z`
            : ev.recurrenceUntil;
        rrule += `;UNTIL=${formatIcsUtcDateTime(untilIso)}`;
      }
      lines.push(`RRULE:${rrule}`);
    }

    for (const mins of ev.reminderMinutes.slice(0, 5)) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(ev.title)}`);
      lines.push(`TRIGGER:-PT${Math.max(0, Math.round(mins))}M`);
      lines.push('END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

function parseIcsDate(raw: string): { iso: string; allDay: boolean } | null {
  const trimmed = raw.trim();
  // YYYYMMDD
  const dateOnlyMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    return {
      iso: new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 0, 0, 0)).toISOString(),
      allDay: true,
    };
  }
  // YYYYMMDDTHHMMSS(Z?)
  const dtMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(trimmed);
  if (dtMatch) {
    const [, y, m, d, h, min, s, z] = dtMatch;
    const dt = z === 'Z'
      ? new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(min), Number(s)))
      : new Date(Number(y), Number(m) - 1, Number(d), Number(h), Number(min), Number(s));
    return { iso: dt.toISOString(), allDay: false };
  }
  const fallback = new Date(trimmed);
  if (!Number.isNaN(fallback.getTime())) {
    return { iso: fallback.toISOString(), allDay: false };
  }
  return null;
}

function parseTriggerMinutes(triggerValue: string): number | null {
  const match = /^-?PT?(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?$/i.exec(triggerValue.trim());
  if (!match) return null;
  const days = Number(match[1] || 0);
  const hours = Number(match[2] || 0);
  const mins = Number(match[3] || 0);
  return days * 1440 + hours * 60 + mins;
}

export function parseIcsToEventDrafts(icsContent: string, defaultCategoryId: string): EventDraft[] {
  // Unfold RFC 5545 folded lines (CRLF + space/tab)
  const unfolded = icsContent.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const drafts: EventDraft[] = [];
  let inEvent = false;
  let inAlarm = false;
  let current: Partial<EventDraft> | null = null;
  let alarms: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      inAlarm = false;
      alarms = [];
      current = {
        title: '',
        description: '',
        location: '',
        categoryId: defaultCategoryId,
        allDay: false,
        priority: 'medium',
        recurrenceFreq: 'none',
        recurrenceInterval: 1,
        recurrenceUntil: '',
        status: 'scheduled',
      };
      continue;
    }

    if (line === 'END:VEVENT' && inEvent && current) {
      if (current.title && current.startIso) {
        const startMs = new Date(current.startIso).getTime();
        const endIso =
          current.endIso ||
          new Date(startMs + (current.allDay ? 86_400_000 : 3_600_000)).toISOString();
        drafts.push({
          title: current.title.slice(0, 140),
          description: (current.description || '').slice(0, 2000),
          location: (current.location || '').slice(0, 200),
          categoryId: defaultCategoryId,
          startIso: current.startIso,
          endIso,
          allDay: Boolean(current.allDay),
          priority: current.priority || 'medium',
          recurrenceFreq: current.recurrenceFreq || 'none',
          recurrenceInterval: current.recurrenceInterval || 1,
          recurrenceUntil: current.recurrenceUntil || '',
          reminderMinutes: Array.from(new Set(alarms)).slice(0, 5),
          status: current.status || 'scheduled',
        });
      }
      inEvent = false;
      inAlarm = false;
      current = null;
      continue;
    }

    if (!inEvent || !current) continue;

    if (line === 'BEGIN:VALARM') {
      inAlarm = true;
      continue;
    }
    if (line === 'END:VALARM') {
      inAlarm = false;
      continue;
    }

    const colonIndex = line.indexOf(':');
    if (colonIndex === -1) continue;
    const rawKey = line.slice(0, colonIndex).toUpperCase();
    const keyName = rawKey.split(';')[0];
    const value = line.slice(colonIndex + 1);

    if (inAlarm) {
      if (keyName === 'TRIGGER') {
        const mins = parseTriggerMinutes(value);
        if (mins !== null && mins >= 0 && mins <= 43200) {
          alarms.push(mins);
        }
      }
      continue;
    }

    switch (keyName) {
      case 'SUMMARY':
        current.title = unescapeIcsText(value).trim();
        break;
      case 'DESCRIPTION':
        current.description = unescapeIcsText(value).trim();
        break;
      case 'LOCATION':
        current.location = unescapeIcsText(value).trim();
        break;
      case 'DTSTART': {
        const parsed = parseIcsDate(value);
        if (parsed) {
          current.startIso = parsed.iso;
          if (parsed.allDay || rawKey.includes('VALUE=DATE')) {
            current.allDay = true;
          }
        }
        break;
      }
      case 'DTEND': {
        const parsed = parseIcsDate(value);
        if (parsed) {
          current.endIso = parsed.iso;
        }
        break;
      }
      case 'PRIORITY': {
        const p = Number(value);
        if (p >= 1 && p <= 3) current.priority = 'high';
        else if (p >= 7 && p <= 9) current.priority = 'low';
        else current.priority = 'medium';
        break;
      }
      case 'STATUS': {
        if (value.toUpperCase() === 'CANCELLED') current.status = 'cancelled';
        break;
      }
      case 'RRULE': {
        const parts = value.split(';');
        for (const part of parts) {
          const [k, v] = part.split('=');
          if (!k || !v) continue;
          const ku = k.toUpperCase();
          const vu = v.toUpperCase();
          if (ku === 'FREQ') {
            const lower = vu.toLowerCase() as RecurrenceFreq;
            if (['daily', 'weekly', 'monthly', 'yearly'].includes(lower)) {
              current.recurrenceFreq = lower;
            }
          } else if (ku === 'INTERVAL') {
            const num = Number(v);
            if (Number.isInteger(num) && num >= 1 && num <= 365) {
              current.recurrenceInterval = num;
            }
          } else if (ku === 'UNTIL') {
            const parsedUntil = parseIcsDate(v);
            if (parsedUntil) {
              current.recurrenceUntil = parsedUntil.iso.slice(0, 10);
            }
          }
        }
        break;
      }
      default:
        break;
    }
  }

  return drafts;
}
