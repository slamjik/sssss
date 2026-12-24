import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SqliteCalendarStore, StoreError } from './database';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'calendar-sqlite-test-'));
}

test('SQLite store runs migrations, seeds initial data, and reports stats', () => {
  const store = new SqliteCalendarStore({
    dbPath: ':memory:',
    legacyJsonPath: null,
  });

  try {
    const stats = store.getStats();
    assert.equal(stats.engine, 'sqlite');
    assert.equal(stats.driver, 'node:sqlite');
    assert.equal(stats.foreignKeys, true);
    assert.equal(stats.schemaVersion, 1);
    assert.ok(stats.counts.categories >= 5);
    assert.ok(stats.counts.events >= 7);
    assert.ok(stats.counts.reminders >= 4);
    assert.ok(stats.counts.eventReminderOffsets > 0);
  } finally {
    store.close();
  }
});

test('SQLite store automatically migrates legacy calendar-store.json on first boot', () => {
  const tmpDir = makeTempDir();
  const jsonPath = path.join(tmpDir, 'calendar-store.json');
  const dbPath = path.join(tmpDir, 'calendar.sqlite');

  fs.writeFileSync(
    jsonPath,
    JSON.stringify({
      categories: [
        {
          id: 'cat-legacy',
          ownerId: 'local-workspace',
          name: 'Legacy Category',
          color: 'emerald',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
      events: [
        {
          id: 'evt-legacy',
          ownerId: 'local-workspace',
          title: 'Legacy Event',
          description: 'Migrated from JSON',
          location: 'Room 101',
          categoryId: 'cat-legacy',
          startIso: '2026-12-24T10:00:00.000Z',
          endIso: '2026-12-24T11:00:00.000Z',
          allDay: false,
          priority: 'high',
          recurrenceFreq: 'none',
          recurrenceInterval: 1,
          recurrenceUntil: '',
          reminderMinutes: [15, 60],
          status: 'scheduled',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
      reminders: [
        {
          id: 'rem-legacy-linked',
          ownerId: 'local-workspace',
          eventId: 'evt-legacy',
          title: 'Linked Reminder',
          notes: '',
          triggerIso: '2026-12-24T09:45:00.000Z',
          priority: 'high',
          status: 'pending',
          snoozedUntilIso: '',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
        {
          id: 'rem-legacy-standalone',
          ownerId: 'local-workspace',
          eventId: '',
          title: 'Standalone Reminder',
          notes: 'No parent event',
          triggerIso: '2026-12-24T12:00:00.000Z',
          priority: 'low',
          status: 'pending',
          snoozedUntilIso: '',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    }),
    'utf8',
  );

  const store = new SqliteCalendarStore({
    dbPath,
    legacyJsonPath: jsonPath,
  });

  try {
    const snap = store.getSnapshot();
    assert.equal(snap.categories.length, 1);
    assert.equal(snap.categories[0].id, 'cat-legacy');
    assert.equal(snap.events.length, 1);
    assert.deepEqual(snap.events[0].reminderMinutes, [15, 60]);
    assert.equal(snap.reminders.length, 2);
    assert.equal(
      snap.reminders.find((r) => r.id === 'rem-legacy-standalone')?.eventId,
      '',
    );
    assert.equal(store.getStats().journalMode, 'wal');
  } finally {
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SQLite store persists CRUD, enforces foreign keys, cascades deletes, and reassigns categories', () => {
  const tmpDir = makeTempDir();
  const dbPath = path.join(tmpDir, 'crud.sqlite');

  const store = new SqliteCalendarStore({
    dbPath,
    legacyJsonPath: null,
  });

  try {
    const cat = store.createCategory({ name: 'Наука', color: 'violet' });
    const { event, reminders } = store.createEvent({
      title: 'Доклад на конференции',
      description: 'Презентация SQLite-архитектуры',
      location: 'Зал 1',
      categoryId: cat.id,
      startIso: '2026-12-30T10:00:00.000Z',
      endIso: '2026-12-30T11:30:00.000Z',
      allDay: false,
      priority: 'high',
      recurrenceFreq: 'none',
      recurrenceInterval: 1,
      recurrenceUntil: '',
      reminderMinutes: [30, 15, 15],
      status: 'scheduled',
    });

    assert.deepEqual(event.reminderMinutes, [30, 15]);
    assert.equal(reminders.length, 2);

    // Invalid category FK must fail cleanly
    assert.throws(
      () =>
        store.createEvent({
          title: 'Orphan event',
          description: '',
          location: '',
          categoryId: 'non-existent-cat',
          startIso: '2026-12-30T10:00:00.000Z',
          endIso: '2026-12-30T11:00:00.000Z',
          allDay: false,
          priority: 'low',
          recurrenceFreq: 'none',
          recurrenceInterval: 1,
          recurrenceUntil: '',
          reminderMinutes: [],
          status: 'scheduled',
        }),
      StoreError,
    );

    // Invalid reminder eventId FK must fail cleanly
    assert.throws(
      () =>
        store.createReminder({
          eventId: 'non-existent-evt',
          title: 'Orphan reminder',
          notes: '',
          triggerIso: '2026-12-30T09:00:00.000Z',
          priority: 'low',
        }),
      StoreError,
    );

    // Snooze and complete reminders
    const snoozed = store.snoozeReminder(reminders[0].id, 15);
    assert.equal(snoozed.status, 'snoozed');
    assert.ok(snoozed.snoozedUntilIso);

    const updated = store.updateEvent(event.id, {
      title: 'Обновлённый доклад',
      reminderMinutes: [60],
    });
    assert.equal(updated.event.title, 'Обновлённый доклад');
    assert.deepEqual(updated.event.reminderMinutes, [60]);

    // Deleting category reassigns events to fallback category
    const delCat = store.deleteCategory(cat.id);
    assert.equal(delCat.deletedId, cat.id);
    const moved = store.getEventById(event.id);
    assert.ok(moved);
    assert.equal(moved.categoryId, delCat.reassignedToCategoryId);

    // Query filters
    const filtered = store.listEvents({
      categoryId: delCat.reassignedToCategoryId,
      fromIso: '2026-12-30T00:00:00.000Z',
      toIso: '2026-12-30T23:59:59.000Z',
    });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, event.id);

    // Deleting event cascades to its reminders and offsets
    store.deleteEvent(event.id);
    assert.equal(store.getEventById(event.id), null);
    assert.equal(store.listReminders({ eventId: event.id }).length, 0);

    // Standalone reminder lifecycle
    const standalone = store.createReminder({
      eventId: '',
      title: 'Купить тетрадь',
      notes: '',
      triggerIso: '2026-12-30T15:00:00.000Z',
      priority: 'low',
    });
    const done = store.updateReminder(standalone.id, { status: 'done' });
    assert.equal(done.status, 'done');
    assert.throws(
      () => store.updateReminder(standalone.id, { title: 'Нельзя менять' }),
      StoreError,
    );
  } finally {
    store.close();
  }

  // Reopen to confirm persistence on disk
  const reopened = new SqliteCalendarStore({
    dbPath,
    legacyJsonPath: null,
  });
  try {
    const standaloneList = reopened.listReminders({ eventId: '', status: 'done' });
    assert.equal(standaloneList.some((r) => r.title === 'Купить тетрадь'), true);
  } finally {
    reopened.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
