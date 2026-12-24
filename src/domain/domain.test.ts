import test from 'node:test';
import assert from 'node:assert/strict';
import { expandEventInRange, expandEventsInRange, buildEventReminders } from './recurrence';
import { detectScheduleConflicts, computeWorkloadSummary, layoutOverlappingEvents } from './conflicts';
import { exportEventsToIcs, parseIcsToEventDrafts } from './ics';
import { validateEventDraft, validateReminderDraft, validateCategoryInput } from './validation';
import { getMonthGridDays, formatRelativeCountdownRu } from './dateUtils';
import type { CalendarEvent, Category } from './types';

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'evt-1',
    ownerId: 'local-user',
    title: 'Лекция по архитектуре ПО',
    description: 'Разбор слоистой архитектуры и доменного ядра',
    location: 'Аудитория 402',
    categoryId: 'cat-study',
    startIso: '2026-12-22T10:00:00.000Z',
    endIso: '2026-12-22T11:30:00.000Z',
    allDay: false,
    priority: 'high',
    recurrenceFreq: 'none',
    recurrenceInterval: 1,
    recurrenceUntil: '',
    reminderMinutes: [15],
    status: 'scheduled',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('recurrence engine expands weekly events with interval and until date', () => {
  const weekly = makeEvent({
    recurrenceFreq: 'weekly',
    recurrenceInterval: 1,
    recurrenceUntil: '2027-01-06',
  });
  const expanded = expandEventInRange(
    weekly,
    new Date('2026-12-20T00:00:00.000Z'),
    new Date('2027-01-31T23:59:59.000Z'),
  );
  // Dec 22, Dec 29, Jan 5 -> 3 instances
  assert.equal(expanded.length, 3);
  assert.equal(expanded[0].isRecurringInstance, false);
  assert.equal(expanded[1].isRecurringInstance, true);
  assert.equal(expanded[2].occurrenceStartIso.slice(0, 10), '2027-01-05');
});

test('recurrence engine clamps monthly recurrence on 31st to end of February', () => {
  const monthly = makeEvent({
    startIso: '2026-01-31T09:00:00.000Z',
    endIso: '2026-01-31T10:00:00.000Z',
    recurrenceFreq: 'monthly',
    recurrenceInterval: 1,
    recurrenceUntil: '2026-03-31',
  });
  const expanded = expandEventInRange(
    monthly,
    new Date('2026-01-01T00:00:00.000Z'),
    new Date('2026-04-01T00:00:00.000Z'),
  );
  assert.equal(expanded.length, 3);
  assert.equal(expanded[1].occurrenceStartIso.slice(0, 10), '2026-02-28');
  assert.equal(expanded[2].occurrenceStartIso.slice(0, 10), '2026-03-31');
});

test('conflict detector finds overlapping intervals and ignores back-to-back events', () => {
  const e1 = makeEvent({
    id: 'e1',
    title: 'Встреча А',
    startIso: '2026-12-22T10:00:00.000Z',
    endIso: '2026-12-22T11:30:00.000Z',
  });
  const e2 = makeEvent({
    id: 'e2',
    title: 'Встреча Б',
    startIso: '2026-12-22T11:00:00.000Z',
    endIso: '2026-12-22T12:00:00.000Z',
  });
  const e3 = makeEvent({
    id: 'e3',
    title: 'Встреча В (стык)',
    startIso: '2026-12-22T12:00:00.000Z',
    endIso: '2026-12-22T13:00:00.000Z',
  });

  const instances = expandEventsInRange(
    [e1, e2, e3],
    new Date('2026-12-22T00:00:00.000Z'),
    new Date('2026-12-22T23:59:59.000Z'),
  );
  const conflicts = detectScheduleConflicts(instances);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].overlapMinutes, 30);
  assert.equal(conflicts[0].firstEventId, 'e1');
  assert.equal(conflicts[0].secondEventId, 'e2');
});

test('workload summary aggregates hours by category and counts conflicts', () => {
  const categories: Category[] = [
    {
      id: 'cat-study',
      ownerId: 'local-user',
      name: 'Учёба',
      color: 'cobalt',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];
  const e1 = makeEvent({ status: 'completed' });
  const e2 = makeEvent({
    id: 'evt-2',
    startIso: '2026-12-22T11:00:00.000Z',
    endIso: '2026-12-22T12:00:00.000Z',
  });
  const summary = computeWorkloadSummary(
    [e1, e2],
    categories,
    new Date('2026-12-20T00:00:00.000Z'),
    new Date('2026-12-25T23:59:59.000Z'),
  );
  assert.equal(summary.totalEvents, 2);
  assert.equal(summary.completedCount, 1);
  assert.equal(summary.scheduledCount, 1);
  assert.equal(summary.totalHours, 2.5);
  assert.equal(summary.conflictCount, 1);
});

test('ICS exporter and parser perform lossless round-trip including RRULE and VALARM', () => {
  const original = makeEvent({
    title: 'Консультация по курсовой, группа 401',
    description: 'Проверить диаграммы; обновить тесты',
    location: 'Корпус Б, каб. 210',
    recurrenceFreq: 'weekly',
    recurrenceInterval: 2,
    recurrenceUntil: '2027-02-01',
    reminderMinutes: [15, 60],
  });

  const ics = exportEventsToIcs([original], 'Планировщик расписания');
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270201T235959Z/);
  assert.match(ics, /TRIGGER:-PT15M/);
  assert.match(ics, /TRIGGER:-PT60M/);

  const parsed = parseIcsToEventDrafts(ics, 'cat-study');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, original.title);
  assert.equal(parsed[0].description, original.description);
  assert.equal(parsed[0].location, original.location);
  assert.equal(parsed[0].recurrenceFreq, 'weekly');
  assert.equal(parsed[0].recurrenceInterval, 2);
  assert.deepEqual(parsed[0].reminderMinutes, [15, 60]);
});

test('buildEventReminders generates accurate trigger timestamps', () => {
  const ev = makeEvent({ reminderMinutes: [15, 60] });
  const reminders = buildEventReminders(ev, '2026-12-20T00:00:00.000Z');
  assert.equal(reminders.length, 2);
  assert.equal(reminders[0].triggerIso, '2026-12-22T09:45:00.000Z');
  assert.equal(reminders[1].triggerIso, '2026-12-22T09:00:00.000Z');
});

test('validators reject empty titles, inverted time ranges, and invalid categories', () => {
  const badEvent = validateEventDraft({
    title: '   ',
    description: '',
    location: '',
    categoryId: 'cat-study',
    startIso: '2026-12-22T12:00:00.000Z',
    endIso: '2026-12-22T10:00:00.000Z',
    allDay: false,
    priority: 'medium',
    recurrenceFreq: 'none',
    recurrenceInterval: 1,
    recurrenceUntil: '',
    reminderMinutes: [15],
    status: 'scheduled',
  });
  assert.equal(badEvent.valid, false);
  assert.ok(badEvent.errors.title);
  assert.ok(badEvent.errors.endIso);

  const badReminder = validateReminderDraft({
    eventId: '',
    title: '',
    notes: '',
    triggerIso: 'not-a-date',
    priority: 'high',
  });
  assert.equal(badReminder.valid, false);
  assert.ok(badReminder.errors.title);
  assert.ok(badReminder.errors.triggerIso);

  const badCat = validateCategoryInput('', 'cobalt');
  assert.equal(badCat.valid, false);
});

test('month grid always contains 42 days starting on Monday and countdown formats accurately', () => {
  const grid = getMonthGridDays(2026, 11); // December 2026
  assert.equal(grid.length, 42);
  assert.equal(grid[0].getDay(), 1); // Monday

  const now = new Date('2026-12-22T10:00:00.000Z').getTime();
  const soon = formatRelativeCountdownRu('2026-12-22T10:15:00.000Z', now);
  assert.equal(soon.isSoon, true);
  assert.equal(soon.isOverdue, false);
  assert.equal(soon.label, 'Через 15 мин');

  const overdue = formatRelativeCountdownRu('2026-12-22T09:30:00.000Z', now);
  assert.equal(overdue.isOverdue, true);
  assert.equal(overdue.label, 'Просрочено на 30 мин');
});

test('layoutOverlappingEvents places simultaneous events in side-by-side columns', () => {
  const e1 = makeEvent({
    id: 'ov-1',
    startIso: '2026-12-22T10:00:00.000Z',
    endIso: '2026-12-22T11:30:00.000Z',
  });
  const e2 = makeEvent({
    id: 'ov-2',
    startIso: '2026-12-22T10:30:00.000Z',
    endIso: '2026-12-22T11:00:00.000Z',
  });
  const e3 = makeEvent({
    id: 'ov-3',
    startIso: '2026-12-22T14:00:00.000Z',
    endIso: '2026-12-22T15:00:00.000Z',
  });
  const instances = expandEventsInRange(
    [e1, e2, e3],
    new Date('2026-12-22T00:00:00.000Z'),
    new Date('2026-12-22T23:59:59.000Z'),
  );
  const laidOut = layoutOverlappingEvents(instances);
  const first = laidOut.find((x) => x.instance.id === 'ov-1')!;
  const second = laidOut.find((x) => x.instance.id === 'ov-2')!;
  const third = laidOut.find((x) => x.instance.id === 'ov-3')!;

  assert.equal(first.colCount, 2);
  assert.equal(second.colCount, 2);
  assert.notEqual(first.colIndex, second.colIndex);
  assert.equal(third.colCount, 1);
  assert.equal(third.colIndex, 0);
});

