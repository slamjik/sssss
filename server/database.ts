import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildEventReminders } from '../src/domain/recurrence';
import {
  SCHEMA_LIMITS,
  type CalendarEvent,
  type Category,
  type CategoryColor,
  type EventDraft,
  type EventPriority,
  type EventStatus,
  type RecurrenceFreq,
  type Reminder,
  type ReminderDraft,
  type ReminderStatus,
} from '../src/domain/types';
import { createSeedData, type CalendarStoreData } from './seed';

export type StoreErrorCode = 'NOT_FOUND' | 'BAD_REQUEST' | 'CONFLICT';

export class StoreError extends Error {
  constructor(
    public readonly code: StoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'StoreError';
  }
}

export interface SqliteStoreOptions {
  dbPath?: string;
  legacyJsonPath?: string | null;
  ownerId?: string;
  seedIfEmpty?: boolean;
}

export interface EventListFilters {
  categoryId?: string;
  status?: EventStatus;
  fromIso?: string;
  toIso?: string;
}

export interface ReminderListFilters {
  status?: ReminderStatus;
  eventId?: string;
}

export interface DatabaseStats {
  engine: 'sqlite';
  driver: 'node:sqlite';
  dbPath: string;
  journalMode: string;
  foreignKeys: boolean;
  schemaVersion: number;
  counts: {
    categories: number;
    events: number;
    eventReminderOffsets: number;
    reminders: number;
  };
  fileSizeBytes: number | null;
}

interface CategoryRow {
  id: string;
  owner_id: string;
  name: string;
  color: CategoryColor;
  created_at: string;
  updated_at: string;
}

interface EventRow {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  location: string;
  category_id: string;
  start_iso: string;
  end_iso: string;
  all_day: number;
  priority: EventPriority;
  recurrence_freq: RecurrenceFreq;
  recurrence_interval: number;
  recurrence_until: string;
  status: EventStatus;
  created_at: string;
  updated_at: string;
}

interface ReminderRow {
  id: string;
  owner_id: string;
  event_id: string | null;
  title: string;
  notes: string;
  trigger_iso: string;
  priority: EventPriority;
  status: ReminderStatus;
  snoozed_until_iso: string;
  created_at: string;
  updated_at: string;
}

interface OffsetRow {
  event_id: string;
  minutes_before: number;
}

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const DEFAULT_DB_PATH = path.resolve(DEFAULT_DATA_DIR, 'calendar.sqlite');
const DEFAULT_LEGACY_JSON_PATH = path.resolve(DEFAULT_DATA_DIR, 'calendar-store.json');

const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS categories (
        id          TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND ${SCHEMA_LIMITS.ID_MAX}),
        owner_id    TEXT NOT NULL CHECK (length(owner_id) >= 1),
        name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND ${SCHEMA_LIMITS.CATEGORY_NAME_MAX}),
        color       TEXT NOT NULL CHECK (color IN ('cobalt', 'emerald', 'amber', 'crimson', 'violet', 'slate')),
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS events (
        id                  TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND ${SCHEMA_LIMITS.ID_MAX}),
        owner_id            TEXT NOT NULL CHECK (length(owner_id) >= 1),
        title               TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND ${SCHEMA_LIMITS.TITLE_MAX}),
        description         TEXT NOT NULL DEFAULT '' CHECK (length(description) <= ${SCHEMA_LIMITS.DESCRIPTION_MAX}),
        location            TEXT NOT NULL DEFAULT '' CHECK (length(location) <= ${SCHEMA_LIMITS.LOCATION_MAX}),
        category_id         TEXT NOT NULL REFERENCES categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
        start_iso           TEXT NOT NULL CHECK (length(start_iso) >= 10),
        end_iso             TEXT NOT NULL CHECK (length(end_iso) >= 10 AND end_iso >= start_iso),
        all_day             INTEGER NOT NULL DEFAULT 0 CHECK (all_day IN (0, 1)),
        priority            TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
        recurrence_freq     TEXT NOT NULL DEFAULT 'none' CHECK (recurrence_freq IN ('none', 'daily', 'weekly', 'monthly', 'yearly')),
        recurrence_interval INTEGER NOT NULL DEFAULT 1 CHECK (recurrence_interval BETWEEN ${SCHEMA_LIMITS.RECURRENCE_INTERVAL_MIN} AND ${SCHEMA_LIMITS.RECURRENCE_INTERVAL_MAX}),
        recurrence_until    TEXT NOT NULL DEFAULT '' CHECK (length(recurrence_until) <= ${SCHEMA_LIMITS.ISO_MAX}),
        status              TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
        created_at          TEXT NOT NULL,
        updated_at          TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS event_reminder_offsets (
        event_id       TEXT NOT NULL REFERENCES events(id) ON UPDATE CASCADE ON DELETE CASCADE,
        minutes_before INTEGER NOT NULL CHECK (minutes_before BETWEEN 0 AND ${SCHEMA_LIMITS.REMINDER_OFFSET_MAX_MINUTES}),
        PRIMARY KEY (event_id, minutes_before)
      );

      CREATE TABLE IF NOT EXISTS reminders (
        id                TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND ${SCHEMA_LIMITS.ID_MAX}),
        owner_id          TEXT NOT NULL CHECK (length(owner_id) >= 1),
        event_id          TEXT REFERENCES events(id) ON UPDATE CASCADE ON DELETE CASCADE,
        title             TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND ${SCHEMA_LIMITS.TITLE_MAX}),
        notes             TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= ${SCHEMA_LIMITS.NOTES_MAX}),
        trigger_iso       TEXT NOT NULL CHECK (length(trigger_iso) >= 10),
        priority          TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
        status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'snoozed', 'done', 'dismissed')),
        snoozed_until_iso TEXT NOT NULL DEFAULT '' CHECK (length(snoozed_until_iso) <= ${SCHEMA_LIMITS.ISO_MAX}),
        created_at        TEXT NOT NULL,
        updated_at        TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_categories_owner
        ON categories(owner_id);

      CREATE INDEX IF NOT EXISTS idx_events_owner_start
        ON events(owner_id, start_iso);

      CREATE INDEX IF NOT EXISTS idx_events_category
        ON events(category_id);

      CREATE INDEX IF NOT EXISTS idx_events_status
        ON events(status);

      CREATE INDEX IF NOT EXISTS idx_reminders_owner_trigger
        ON reminders(owner_id, trigger_iso);

      CREATE INDEX IF NOT EXISTS idx_reminders_event
        ON reminders(event_id);

      CREATE INDEX IF NOT EXISTS idx_reminders_status
        ON reminders(status);
    `,
  },
];

function normalizeIso(value: string, fieldName: string): string {
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    throw new StoreError('BAD_REQUEST', `Некорректная дата в поле ${fieldName}`);
  }
  return new Date(ms).toISOString();
}

function normalizeOptionalIso(value: string | undefined, fieldName: string): string {
  if (!value) return '';
  return normalizeIso(value, fieldName);
}

function dedupeOffsets(offsets: number[]): number[] {
  return Array.from(new Set(offsets))
    .filter((m) => Number.isInteger(m) && m >= 0 && m <= SCHEMA_LIMITS.REMINDER_OFFSET_MAX_MINUTES)
    .slice(0, SCHEMA_LIMITS.REMINDER_OFFSETS_MAX);
}

function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    color: row.color,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEventRow(row: EventRow, reminderMinutes: number[]): CalendarEvent {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description,
    location: row.location,
    categoryId: row.category_id,
    startIso: row.start_iso,
    endIso: row.end_iso,
    allDay: row.all_day === 1,
    priority: row.priority,
    recurrenceFreq: row.recurrence_freq,
    recurrenceInterval: row.recurrence_interval,
    recurrenceUntil: row.recurrence_until,
    reminderMinutes,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapReminderRow(row: ReminderRow): Reminder {
  return {
    id: row.id,
    ownerId: row.owner_id,
    eventId: row.event_id ?? '',
    title: row.title,
    notes: row.notes,
    triggerIso: row.trigger_iso,
    priority: row.priority,
    status: row.status,
    snoozedUntilIso: row.snoozed_until_iso,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SqliteCalendarStore {
  private readonly db: DatabaseSync;
  public readonly dbPath: string;
  private readonly ownerId: string;
  private closed = false;

  constructor(options: SqliteStoreOptions = {}) {
    const rawPath = options.dbPath ?? process.env.DATABASE_PATH ?? DEFAULT_DB_PATH;
    this.dbPath = rawPath === ':memory:' ? ':memory:' : path.resolve(rawPath);
    this.ownerId = options.ownerId ?? 'local-workspace';

    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    this.db = new DatabaseSync(this.dbPath);
    this.configurePragmas();
    this.runMigrations();

    const seedIfEmpty = options.seedIfEmpty ?? true;
    if (seedIfEmpty && this.isEmpty()) {
      const legacyJsonPath =
        options.legacyJsonPath === undefined ? DEFAULT_LEGACY_JSON_PATH : options.legacyJsonPath;
      const migrated = legacyJsonPath ? this.tryLoadLegacyJson(legacyJsonPath) : null;
      if (migrated) {
        this.importSnapshot(migrated);
      } else {
        this.importSnapshot(createSeedData(this.ownerId));
      }
    }
  }

  static generateId(prefix: string): string {
    return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
  }

  private configurePragmas(): void {
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = NORMAL;');
    }
  }

  private runMigrations(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    INTEGER PRIMARY KEY,
        name       TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.db
      .prepare('SELECT version FROM schema_migrations')
      .all() as unknown as { version: number }[];
    const appliedVersions = new Set(appliedRows.map((r) => Number(r.version)));

    for (const migration of MIGRATIONS) {
      if (appliedVersions.has(migration.version)) continue;
      this.inTransaction(() => {
        this.db.exec(migration.sql);
        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(migration.version, migration.name, new Date().toISOString());
      });
    }
  }

  private isEmpty(): boolean {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM categories').get() as
      | { cnt: number }
      | undefined;
    return Number(row?.cnt ?? 0) === 0;
  }

  private tryLoadLegacyJson(jsonPath: string): CalendarStoreData | null {
    try {
      if (!fs.existsSync(jsonPath)) return null;
      const raw = fs.readFileSync(jsonPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CalendarStoreData>;
      if (
        Array.isArray(parsed.categories) &&
        parsed.categories.length > 0 &&
        Array.isArray(parsed.events) &&
        Array.isArray(parsed.reminders)
      ) {
        return {
          categories: parsed.categories,
          events: parsed.events,
          reminders: parsed.reminders,
        };
      }
    } catch {
      return null;
    }
    return null;
  }

  private inTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback error if transaction is already closed
      }
      throw err;
    }
  }

  private importSnapshot(snapshot: CalendarStoreData): void {
    this.inTransaction(() => {
      const insertCategory = this.db.prepare(`
        INSERT INTO categories (id, owner_id, name, color, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const insertEvent = this.db.prepare(`
        INSERT INTO events (
          id, owner_id, title, description, location, category_id,
          start_iso, end_iso, all_day, priority,
          recurrence_freq, recurrence_interval, recurrence_until,
          status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertOffset = this.db.prepare(`
        INSERT INTO event_reminder_offsets (event_id, minutes_before)
        VALUES (?, ?)
      `);
      const insertReminder = this.db.prepare(`
        INSERT INTO reminders (
          id, owner_id, event_id, title, notes, trigger_iso,
          priority, status, snoozed_until_iso, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const categoryIds = new Set<string>();
      for (const cat of snapshot.categories) {
        insertCategory.run(cat.id, cat.ownerId, cat.name, cat.color, cat.createdAt, cat.updatedAt);
        categoryIds.add(cat.id);
      }
      const fallbackCategoryId = snapshot.categories[0]?.id;

      const eventIds = new Set<string>();
      for (const ev of snapshot.events) {
        const categoryId = categoryIds.has(ev.categoryId) ? ev.categoryId : fallbackCategoryId;
        if (!categoryId) continue;

        const startIso = normalizeIso(ev.startIso, 'startIso');
        const endIso = normalizeIso(ev.endIso, 'endIso');
        if (endIso < startIso) continue;

        insertEvent.run(
          ev.id,
          ev.ownerId,
          ev.title,
          ev.description ?? '',
          ev.location ?? '',
          categoryId,
          startIso,
          endIso,
          ev.allDay ? 1 : 0,
          ev.priority,
          ev.recurrenceFreq,
          ev.recurrenceInterval,
          ev.recurrenceUntil ?? '',
          ev.status,
          ev.createdAt,
          ev.updatedAt,
        );
        eventIds.add(ev.id);

        for (const offset of dedupeOffsets(ev.reminderMinutes ?? [])) {
          insertOffset.run(ev.id, offset);
        }
      }

      for (const rem of snapshot.reminders) {
        const eventId = rem.eventId && eventIds.has(rem.eventId) ? rem.eventId : null;
        insertReminder.run(
          rem.id,
          rem.ownerId,
          eventId,
          rem.title,
          rem.notes ?? '',
          normalizeIso(rem.triggerIso, 'triggerIso'),
          rem.priority,
          rem.status,
          normalizeOptionalIso(rem.snoozedUntilIso, 'snoozedUntilIso'),
          rem.createdAt,
          rem.updatedAt,
        );
      }
    });
  }

  private getOffsetsMap(eventIds?: string[]): Map<string, number[]> {
    const map = new Map<string, number[]>();
    let rows: OffsetRow[];

    if (eventIds && eventIds.length > 0) {
      const placeholders = eventIds.map(() => '?').join(', ');
      rows = this.db
        .prepare(
          `SELECT event_id, minutes_before
           FROM event_reminder_offsets
           WHERE event_id IN (${placeholders})
           ORDER BY minutes_before ASC`,
        )
        .all(...eventIds) as unknown as OffsetRow[];
    } else if (eventIds && eventIds.length === 0) {
      return map;
    } else {
      rows = this.db
        .prepare(
          `SELECT event_id, minutes_before
           FROM event_reminder_offsets
           ORDER BY event_id ASC, minutes_before ASC`,
        )
        .all() as unknown as OffsetRow[];
    }

    for (const row of rows) {
      const list = map.get(row.event_id);
      if (list) {
        list.push(Number(row.minutes_before));
      } else {
        map.set(row.event_id, [Number(row.minutes_before)]);
      }
    }
    return map;
  }

  private replaceEventOffsets(eventId: string, offsets: number[]): number[] {
    const unique = dedupeOffsets(offsets);
    this.db.prepare('DELETE FROM event_reminder_offsets WHERE event_id = ?').run(eventId);
    const stmt = this.db.prepare(
      'INSERT INTO event_reminder_offsets (event_id, minutes_before) VALUES (?, ?)',
    );
    for (const minutes of unique) {
      stmt.run(eventId, minutes);
    }
    return unique;
  }

  private insertGeneratedReminders(event: CalendarEvent, nowIso: string): Reminder[] {
    const generated = buildEventReminders(event, nowIso).map((r) => ({
      ...r,
      id: SqliteCalendarStore.generateId('rem'),
    }));
    const insertReminder = this.db.prepare(`
      INSERT INTO reminders (
        id, owner_id, event_id, title, notes, trigger_iso,
        priority, status, snoozed_until_iso, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const rem of generated) {
      insertReminder.run(
        rem.id,
        rem.ownerId,
        rem.eventId || null,
        rem.title,
        rem.notes,
        rem.triggerIso,
        rem.priority,
        rem.status,
        rem.snoozedUntilIso,
        rem.createdAt,
        rem.updatedAt,
      );
    }
    return generated;
  }

  private assertCategoryExists(categoryId: string): void {
    const row = this.db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId) as
      | { id: string }
      | undefined;
    if (!row) {
      throw new StoreError('BAD_REQUEST', 'Указанная категория не найдена');
    }
  }

  private assertEventExists(eventId: string): void {
    const row = this.db.prepare('SELECT id FROM events WHERE id = ?').get(eventId) as
      | { id: string }
      | undefined;
    if (!row) {
      throw new StoreError('BAD_REQUEST', 'Связанное событие не найдено');
    }
  }

  getSnapshot(): CalendarStoreData {
    return {
      categories: this.listCategories(),
      events: this.listEvents(),
      reminders: this.listReminders(),
    };
  }

  // -------------------- Categories --------------------

  listCategories(): Category[] {
    const rows = this.db
      .prepare('SELECT * FROM categories ORDER BY created_at ASC, id ASC')
      .all() as unknown as CategoryRow[];
    return rows.map(mapCategoryRow);
  }

  getCategoryById(id: string): Category | null {
    const row = this.db.prepare('SELECT * FROM categories WHERE id = ?').get(id) as
      | CategoryRow
      | undefined;
    return row ? mapCategoryRow(row) : null;
  }

  createCategory(input: { name: string; color: CategoryColor }): Category {
    const nowIso = new Date().toISOString();
    const category: Category = {
      id: SqliteCalendarStore.generateId('cat'),
      ownerId: this.ownerId,
      name: input.name,
      color: input.color,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.db
      .prepare(
        `INSERT INTO categories (id, owner_id, name, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        category.id,
        category.ownerId,
        category.name,
        category.color,
        category.createdAt,
        category.updatedAt,
      );
    return category;
  }

  updateCategory(id: string, patch: { name?: string; color?: CategoryColor }): Category {
    const existing = this.getCategoryById(id);
    if (!existing) {
      throw new StoreError('NOT_FOUND', 'Категория не найдена');
    }
    const next: Category = {
      ...existing,
      name: patch.name ?? existing.name,
      color: patch.color ?? existing.color,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare('UPDATE categories SET name = ?, color = ?, updated_at = ? WHERE id = ?')
      .run(next.name, next.color, next.updatedAt, id);
    return next;
  }

  deleteCategory(id: string): { deletedId: string; reassignedToCategoryId: string } {
    return this.inTransaction(() => {
      const existing = this.db.prepare('SELECT id FROM categories WHERE id = ?').get(id) as
        | { id: string }
        | undefined;
      if (!existing) {
        throw new StoreError('NOT_FOUND', 'Категория не найдена');
      }

      const totalRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM categories').get() as {
        cnt: number;
      };
      if (Number(totalRow.cnt) <= 1) {
        throw new StoreError('BAD_REQUEST', 'Нельзя удалить последнюю категорию');
      }

      const fallback = this.db
        .prepare('SELECT id FROM categories WHERE id != ? ORDER BY created_at ASC, id ASC LIMIT 1')
        .get(id) as { id: string };

      const nowIso = new Date().toISOString();
      this.db
        .prepare('UPDATE events SET category_id = ?, updated_at = ? WHERE category_id = ?')
        .run(fallback.id, nowIso, id);
      this.db.prepare('DELETE FROM categories WHERE id = ?').run(id);

      return { deletedId: id, reassignedToCategoryId: fallback.id };
    });
  }

  // -------------------- Events --------------------

  listEvents(filters: EventListFilters = {}): CalendarEvent[] {
    const clauses: string[] = [];
    const params: string[] = [];

    if (filters.categoryId) {
      clauses.push('category_id = ?');
      params.push(filters.categoryId);
    }
    if (filters.status) {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters.fromIso) {
      clauses.push('end_iso >= ?');
      params.push(normalizeIso(filters.fromIso, 'from'));
    }
    if (filters.toIso) {
      clauses.push('start_iso <= ?');
      params.push(normalizeIso(filters.toIso, 'to'));
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM events ${where} ORDER BY start_iso ASC, id ASC`)
      .all(...params) as unknown as EventRow[];

    const offsetsMap = this.getOffsetsMap(rows.map((r) => r.id));
    return rows.map((row) => mapEventRow(row, offsetsMap.get(row.id) ?? []));
  }

  getEventById(id: string): CalendarEvent | null {
    const row = this.db.prepare('SELECT * FROM events WHERE id = ?').get(id) as
      | EventRow
      | undefined;
    if (!row) return null;
    const offsetsMap = this.getOffsetsMap([row.id]);
    return mapEventRow(row, offsetsMap.get(row.id) ?? []);
  }

  createEvent(input: EventDraft): { event: CalendarEvent; reminders: Reminder[] } {
    return this.inTransaction(() => {
      this.assertCategoryExists(input.categoryId);
      const startIso = normalizeIso(input.startIso, 'startIso');
      const endIso = normalizeIso(input.endIso, 'endIso');
      if (endIso < startIso) {
        throw new StoreError('BAD_REQUEST', 'Время окончания не может быть раньше начала');
      }

      const nowIso = new Date().toISOString();
      const eventId = SqliteCalendarStore.generateId('evt');
      const reminderMinutes = dedupeOffsets(input.reminderMinutes);

      this.db
        .prepare(
          `INSERT INTO events (
            id, owner_id, title, description, location, category_id,
            start_iso, end_iso, all_day, priority,
            recurrence_freq, recurrence_interval, recurrence_until,
            status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          eventId,
          this.ownerId,
          input.title,
          input.description,
          input.location,
          input.categoryId,
          startIso,
          endIso,
          input.allDay ? 1 : 0,
          input.priority,
          input.recurrenceFreq,
          input.recurrenceInterval,
          input.recurrenceUntil,
          input.status,
          nowIso,
          nowIso,
        );

      const savedOffsets = this.replaceEventOffsets(eventId, reminderMinutes);
      const event: CalendarEvent = {
        id: eventId,
        ownerId: this.ownerId,
        ...input,
        startIso,
        endIso,
        reminderMinutes: savedOffsets,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const reminders = this.insertGeneratedReminders(event, nowIso);
      return { event, reminders };
    });
  }

  updateEvent(
    id: string,
    patch: Partial<EventDraft>,
  ): { event: CalendarEvent; reminders: Reminder[] } {
    return this.inTransaction(() => {
      const target = this.getEventById(id);
      if (!target) {
        throw new StoreError('NOT_FOUND', 'Событие не найдено');
      }
      if (target.status === 'cancelled') {
        throw new StoreError('BAD_REQUEST', 'Отменённое событие нельзя редактировать');
      }

      const nextCategoryId = patch.categoryId ?? target.categoryId;
      if (patch.categoryId !== undefined) {
        this.assertCategoryExists(nextCategoryId);
      }

      const nextStartIso =
        patch.startIso !== undefined ? normalizeIso(patch.startIso, 'startIso') : target.startIso;
      const nextEndIso =
        patch.endIso !== undefined ? normalizeIso(patch.endIso, 'endIso') : target.endIso;
      if (nextEndIso < nextStartIso) {
        throw new StoreError('BAD_REQUEST', 'Время окончания не может быть раньше начала');
      }

      const nowIso = new Date().toISOString();
      const nextOffsets =
        patch.reminderMinutes !== undefined
          ? this.replaceEventOffsets(id, patch.reminderMinutes)
          : target.reminderMinutes;

      const updated: CalendarEvent = {
        ...target,
        ...patch,
        categoryId: nextCategoryId,
        startIso: nextStartIso,
        endIso: nextEndIso,
        reminderMinutes: nextOffsets,
        updatedAt: nowIso,
      };

      this.db
        .prepare(
          `UPDATE events SET
            title = ?, description = ?, location = ?, category_id = ?,
            start_iso = ?, end_iso = ?, all_day = ?, priority = ?,
            recurrence_freq = ?, recurrence_interval = ?, recurrence_until = ?,
            status = ?, updated_at = ?
          WHERE id = ?`,
        )
        .run(
          updated.title,
          updated.description,
          updated.location,
          updated.categoryId,
          updated.startIso,
          updated.endIso,
          updated.allDay ? 1 : 0,
          updated.priority,
          updated.recurrenceFreq,
          updated.recurrenceInterval,
          updated.recurrenceUntil,
          updated.status,
          updated.updatedAt,
          id,
        );

      // Sync linked pending/snoozed reminders if schedule, offsets, title, or status changed
      if (
        patch.startIso !== undefined ||
        patch.reminderMinutes !== undefined ||
        patch.title !== undefined ||
        patch.status !== undefined
      ) {
        this.db
          .prepare(
            `DELETE FROM reminders
             WHERE event_id = ? AND status IN ('pending', 'snoozed')`,
          )
          .run(id);

        if (updated.status === 'scheduled') {
          this.insertGeneratedReminders(updated, nowIso);
        }
      }

      return { event: updated, reminders: this.listReminders() };
    });
  }

  deleteEvent(id: string): { deletedId: string } {
    const result = this.db.prepare('DELETE FROM events WHERE id = ?').run(id);
    if (Number(result.changes) === 0) {
      throw new StoreError('NOT_FOUND', 'Событие не найдено');
    }
    return { deletedId: id };
  }

  importEventsBatch(drafts: EventDraft[]): { events: CalendarEvent[]; reminders: Reminder[] } {
    return this.inTransaction(() => {
      const createdEvents: CalendarEvent[] = [];
      const createdReminders: Reminder[] = [];
      const nowIso = new Date().toISOString();

      const insertEvent = this.db.prepare(`
        INSERT INTO events (
          id, owner_id, title, description, location, category_id,
          start_iso, end_iso, all_day, priority,
          recurrence_freq, recurrence_interval, recurrence_until,
          status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of drafts.slice(0, 100)) {
        this.assertCategoryExists(item.categoryId);
        const startIso = normalizeIso(item.startIso, 'startIso');
        const endIso = normalizeIso(item.endIso, 'endIso');
        if (endIso < startIso) {
          throw new StoreError('BAD_REQUEST', 'Время окончания не может быть раньше начала');
        }

        const eventId = SqliteCalendarStore.generateId('evt');
        insertEvent.run(
          eventId,
          this.ownerId,
          item.title,
          item.description,
          item.location,
          item.categoryId,
          startIso,
          endIso,
          item.allDay ? 1 : 0,
          item.priority,
          item.recurrenceFreq,
          item.recurrenceInterval,
          item.recurrenceUntil,
          item.status,
          nowIso,
          nowIso,
        );

        const offsets = this.replaceEventOffsets(eventId, item.reminderMinutes);
        const ev: CalendarEvent = {
          id: eventId,
          ownerId: this.ownerId,
          ...item,
          startIso,
          endIso,
          reminderMinutes: offsets,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        createdEvents.push(ev);
        createdReminders.push(...this.insertGeneratedReminders(ev, nowIso));
      }

      return { events: createdEvents, reminders: createdReminders };
    });
  }

  // -------------------- Reminders --------------------

  listReminders(filters: ReminderListFilters = {}): Reminder[] {
    const clauses: string[] = [];
    const params: string[] = [];

    if (filters.status) {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters.eventId !== undefined) {
      if (filters.eventId === '') {
        clauses.push('event_id IS NULL');
      } else {
        clauses.push('event_id = ?');
        params.push(filters.eventId);
      }
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM reminders ${where} ORDER BY trigger_iso ASC, id ASC`)
      .all(...params) as unknown as ReminderRow[];
    return rows.map(mapReminderRow);
  }

  getReminderById(id: string): Reminder | null {
    const row = this.db.prepare('SELECT * FROM reminders WHERE id = ?').get(id) as
      | ReminderRow
      | undefined;
    return row ? mapReminderRow(row) : null;
  }

  createReminder(input: ReminderDraft): Reminder {
    if (input.eventId) {
      this.assertEventExists(input.eventId);
    }
    const nowIso = new Date().toISOString();
    const triggerIso = normalizeIso(input.triggerIso, 'triggerIso');
    const reminder: Reminder = {
      id: SqliteCalendarStore.generateId('rem'),
      ownerId: this.ownerId,
      eventId: input.eventId,
      title: input.title,
      notes: input.notes,
      triggerIso,
      priority: input.priority,
      status: 'pending',
      snoozedUntilIso: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.db
      .prepare(
        `INSERT INTO reminders (
          id, owner_id, event_id, title, notes, trigger_iso,
          priority, status, snoozed_until_iso, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        reminder.id,
        reminder.ownerId,
        reminder.eventId || null,
        reminder.title,
        reminder.notes,
        reminder.triggerIso,
        reminder.priority,
        reminder.status,
        reminder.snoozedUntilIso,
        reminder.createdAt,
        reminder.updatedAt,
      );
    return reminder;
  }

  updateReminder(
    id: string,
    patch: Partial<Pick<Reminder, 'title' | 'notes' | 'triggerIso' | 'priority' | 'status' | 'snoozedUntilIso'>>,
  ): Reminder {
    const existing = this.getReminderById(id);
    if (!existing) {
      throw new StoreError('NOT_FOUND', 'Напоминание не найдено');
    }
    if (existing.status === 'dismissed' || existing.status === 'done') {
      throw new StoreError('BAD_REQUEST', 'Завершённое напоминание нельзя изменить');
    }
    const next: Reminder = {
      ...existing,
      ...patch,
      triggerIso:
        patch.triggerIso !== undefined
          ? normalizeIso(patch.triggerIso, 'triggerIso')
          : existing.triggerIso,
      snoozedUntilIso:
        patch.snoozedUntilIso !== undefined
          ? normalizeOptionalIso(patch.snoozedUntilIso, 'snoozedUntilIso')
          : existing.snoozedUntilIso,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE reminders SET
          title = ?, notes = ?, trigger_iso = ?, priority = ?,
          status = ?, snoozed_until_iso = ?, updated_at = ?
        WHERE id = ?`,
      )
      .run(
        next.title,
        next.notes,
        next.triggerIso,
        next.priority,
        next.status,
        next.snoozedUntilIso,
        next.updatedAt,
        id,
      );
    return next;
  }

  snoozeReminder(id: string, minutes: number): Reminder {
    const existing = this.getReminderById(id);
    if (!existing || existing.status === 'done' || existing.status === 'dismissed') {
      throw new StoreError('NOT_FOUND', 'Активное напоминание не найдено');
    }
    const baseMs = Math.max(Date.now(), Date.parse(existing.triggerIso));
    const nextIso = new Date(baseMs + minutes * 60_000).toISOString();
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE reminders SET
          status = 'snoozed', trigger_iso = ?, snoozed_until_iso = ?, updated_at = ?
        WHERE id = ?`,
      )
      .run(nextIso, nextIso, updatedAt, id);
    return {
      ...existing,
      status: 'snoozed',
      triggerIso: nextIso,
      snoozedUntilIso: nextIso,
      updatedAt,
    };
  }

  deleteReminder(id: string): { deletedId: string } {
    const result = this.db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
    if (Number(result.changes) === 0) {
      throw new StoreError('NOT_FOUND', 'Напоминание не найдено');
    }
    return { deletedId: id };
  }

  // -------------------- Diagnostics & Lifecycle --------------------

  getStats(): DatabaseStats {
    const journalRow = this.db.prepare('PRAGMA journal_mode;').get() as
      | { journal_mode: string }
      | undefined;
    const fkRow = this.db.prepare('PRAGMA foreign_keys;').get() as
      | { foreign_keys: number }
      | undefined;
    const versionRow = this.db
      .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations')
      .get() as { version: number };

    const countTable = (table: string): number => {
      const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
      return Number(row.cnt);
    };

    let fileSizeBytes: number | null = null;
    if (this.dbPath !== ':memory:' && fs.existsSync(this.dbPath)) {
      fileSizeBytes = fs.statSync(this.dbPath).size;
    }

    return {
      engine: 'sqlite',
      driver: 'node:sqlite',
      dbPath: this.dbPath,
      journalMode: String(journalRow?.journal_mode ?? 'unknown'),
      foreignKeys: Number(fkRow?.foreign_keys ?? 0) === 1,
      schemaVersion: Number(versionRow.version),
      counts: {
        categories: countTable('categories'),
        events: countTable('events'),
        eventReminderOffsets: countTable('event_reminder_offsets'),
        reminders: countTable('reminders'),
      },
      fileSizeBytes,
    };
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
