import type { CalendarEvent, ExpandedEventInstance, Reminder } from './types';

function addMonthsClamped(base: Date, monthsToAdd: number): Date {
  const year = base.getFullYear();
  const month = base.getMonth() + monthsToAdd;
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = ((month % 12) + 12) % 12;
  const daysInTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(base.getDate(), daysInTargetMonth);
  return new Date(
    targetYear,
    targetMonth,
    clampedDay,
    base.getHours(),
    base.getMinutes(),
    base.getSeconds(),
    base.getMilliseconds(),
  );
}

function advanceDate(base: Date, freq: CalendarEvent['recurrenceFreq'], stepCount: number, interval: number): Date {
  const totalSteps = stepCount * interval;
  switch (freq) {
    case 'daily': {
      const next = new Date(base.getTime());
      next.setDate(next.getDate() + totalSteps);
      return next;
    }
    case 'weekly': {
      const next = new Date(base.getTime());
      next.setDate(next.getDate() + totalSteps * 7);
      return next;
    }
    case 'monthly':
      return addMonthsClamped(base, totalSteps);
    case 'yearly':
      return addMonthsClamped(base, totalSteps * 12);
    default:
      return new Date(base.getTime());
  }
}

export function expandEventInRange(
  event: CalendarEvent,
  rangeStart: Date,
  rangeEnd: Date,
  maxOccurrences = 400,
): ExpandedEventInstance[] {
  const start = new Date(event.startIso);
  const end = new Date(event.endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return [];
  }

  const durationMs = Math.max(0, end.getTime() - start.getTime());
  const rangeStartMs = rangeStart.getTime();
  const rangeEndMs = rangeEnd.getTime();

  if (event.recurrenceFreq === 'none') {
    if (end.getTime() >= rangeStartMs && start.getTime() <= rangeEndMs) {
      return [
        {
          ...event,
          instanceId: `${event.id}::0`,
          occurrenceStartIso: start.toISOString(),
          occurrenceEndIso: end.toISOString(),
          isRecurringInstance: false,
        },
      ];
    }
    return [];
  }

  const interval = Math.max(1, Math.min(365, Math.floor(event.recurrenceInterval || 1)));
  const untilMs = event.recurrenceUntil
    ? new Date(
        event.recurrenceUntil.length === 10
          ? `${event.recurrenceUntil}T23:59:59.999Z`
          : event.recurrenceUntil,
      ).getTime()
    : Number.POSITIVE_INFINITY;
  const effectiveLimitMs = Math.min(rangeEndMs, Number.isNaN(untilMs) ? rangeEndMs : untilMs);

  const instances: ExpandedEventInstance[] = [];
  for (let step = 0; step < maxOccurrences; step++) {
    const occStart = step === 0 ? start : advanceDate(start, event.recurrenceFreq, step, interval);
    const occStartMs = occStart.getTime();
    if (occStartMs > effectiveLimitMs) {
      break;
    }
    const occEndMs = occStartMs + durationMs;
    if (occEndMs >= rangeStartMs && occStartMs <= rangeEndMs) {
      instances.push({
        ...event,
        instanceId: `${event.id}::${step}`,
        occurrenceStartIso: occStart.toISOString(),
        occurrenceEndIso: new Date(occEndMs).toISOString(),
        isRecurringInstance: step > 0,
      });
    }
  }

  return instances;
}

export function expandEventsInRange(
  events: CalendarEvent[],
  rangeStart: Date,
  rangeEnd: Date,
): ExpandedEventInstance[] {
  const result: ExpandedEventInstance[] = [];
  for (const ev of events) {
    result.push(...expandEventInRange(ev, rangeStart, rangeEnd));
  }
  result.sort(
    (a, b) =>
      new Date(a.occurrenceStartIso).getTime() - new Date(b.occurrenceStartIso).getTime(),
  );
  return result;
}

export function buildEventReminders(
  event: CalendarEvent,
  nowIso: string = new Date().toISOString(),
): Omit<Reminder, 'id'>[] {
  if (event.status === 'cancelled') return [];
  const startMs = new Date(event.startIso).getTime();
  if (Number.isNaN(startMs)) return [];
  const uniqueOffsets = Array.from(new Set(event.reminderMinutes)).slice(0, 5);
  return uniqueOffsets.map((offsetMin) => {
    const triggerMs = startMs - offsetMin * 60_000;
    return {
      ownerId: event.ownerId,
      eventId: event.id,
      title: event.title,
      notes: offsetMin === 0 ? 'Начало события' : `Напоминание за ${offsetMin} мин до начала`,
      triggerIso: new Date(triggerMs).toISOString(),
      priority: event.priority,
      status: 'pending' as const,
      snoozedUntilIso: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });
}
