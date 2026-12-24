import 'dotenv/config';
import express, { type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { computeWorkloadSummary } from './src/domain/conflicts';
import { exportEventsToIcs, parseIcsToEventDrafts } from './src/domain/ics';
import {
  CATEGORY_COLORS,
  SCHEMA_LIMITS,
  type CalendarEvent,
  type Category,
  type EventStatus,
  type ReminderStatus,
} from './src/domain/types';
import { SqliteCalendarStore, StoreError } from './server/database';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const idParamSchema = z.string().min(1).max(SCHEMA_LIMITS.ID_MAX).regex(SCHEMA_LIMITS.ID_PATTERN);

const categoryCreateSchema = z.object({
  name: z.string().trim().min(1).max(SCHEMA_LIMITS.CATEGORY_NAME_MAX),
  color: z.enum(CATEGORY_COLORS),
});

const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).max(SCHEMA_LIMITS.CATEGORY_NAME_MAX).optional(),
  color: z.enum(CATEGORY_COLORS).optional(),
});

const eventBaseSchema = z.object({
  title: z.string().trim().min(1).max(SCHEMA_LIMITS.TITLE_MAX),
  description: z.string().max(SCHEMA_LIMITS.DESCRIPTION_MAX).default(''),
  location: z.string().max(SCHEMA_LIMITS.LOCATION_MAX).default(''),
  categoryId: z.string().min(1).max(SCHEMA_LIMITS.ID_MAX).regex(SCHEMA_LIMITS.ID_PATTERN),
  startIso: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX),
  endIso: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX),
  allDay: z.boolean().default(false),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  recurrenceFreq: z.enum(['none', 'daily', 'weekly', 'monthly', 'yearly']).default('none'),
  recurrenceInterval: z.number().int().min(1).max(365).default(1),
  recurrenceUntil: z.string().max(SCHEMA_LIMITS.ISO_MAX).default(''),
  reminderMinutes: z
    .array(z.number().int().min(0).max(SCHEMA_LIMITS.REMINDER_OFFSET_MAX_MINUTES))
    .max(SCHEMA_LIMITS.REMINDER_OFFSETS_MAX)
    .default([15]),
  status: z.enum(['scheduled', 'completed', 'cancelled']).default('scheduled'),
});

const eventCreateSchema = eventBaseSchema.refine(
  (data) => {
    const s = new Date(data.startIso).getTime();
    const e = new Date(data.endIso).getTime();
    return !Number.isNaN(s) && !Number.isNaN(e) && e >= s;
  },
  { message: 'Время окончания не может быть раньше начала', path: ['endIso'] },
);

const eventUpdateSchema = z.object({
  title: z.string().trim().min(1).max(SCHEMA_LIMITS.TITLE_MAX).optional(),
  description: z.string().max(SCHEMA_LIMITS.DESCRIPTION_MAX).optional(),
  location: z.string().max(SCHEMA_LIMITS.LOCATION_MAX).optional(),
  categoryId: z.string().min(1).max(SCHEMA_LIMITS.ID_MAX).regex(SCHEMA_LIMITS.ID_PATTERN).optional(),
  startIso: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX).optional(),
  endIso: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX).optional(),
  allDay: z.boolean().optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  recurrenceFreq: z.enum(['none', 'daily', 'weekly', 'monthly', 'yearly']).optional(),
  recurrenceInterval: z.number().int().min(1).max(365).optional(),
  recurrenceUntil: z.string().max(SCHEMA_LIMITS.ISO_MAX).optional(),
  reminderMinutes: z
    .array(z.number().int().min(0).max(SCHEMA_LIMITS.REMINDER_OFFSET_MAX_MINUTES))
    .max(SCHEMA_LIMITS.REMINDER_OFFSETS_MAX)
    .optional(),
  status: z.enum(['scheduled', 'completed', 'cancelled']).optional(),
});

const eventQuerySchema = z.object({
  categoryId: z.string().min(1).max(SCHEMA_LIMITS.ID_MAX).regex(SCHEMA_LIMITS.ID_PATTERN).optional(),
  status: z.enum(['scheduled', 'completed', 'cancelled']).optional(),
  from: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX).optional(),
  to: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX).optional(),
});

const reminderCreateSchema = z.object({
  eventId: z
    .string()
    .max(SCHEMA_LIMITS.ID_MAX)
    .refine((v) => v === '' || SCHEMA_LIMITS.ID_PATTERN.test(v))
    .default(''),
  title: z.string().trim().min(1).max(SCHEMA_LIMITS.TITLE_MAX),
  notes: z.string().max(SCHEMA_LIMITS.NOTES_MAX).default(''),
  triggerIso: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
});

const reminderUpdateSchema = z.object({
  title: z.string().trim().min(1).max(SCHEMA_LIMITS.TITLE_MAX).optional(),
  notes: z.string().max(SCHEMA_LIMITS.NOTES_MAX).optional(),
  triggerIso: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  status: z.enum(['pending', 'snoozed', 'done', 'dismissed']).optional(),
  snoozedUntilIso: z.string().max(SCHEMA_LIMITS.ISO_MAX).optional(),
});

const reminderQuerySchema = z.object({
  status: z.enum(['pending', 'snoozed', 'done', 'dismissed']).optional(),
  eventId: z
    .string()
    .max(SCHEMA_LIMITS.ID_MAX)
    .refine((v) => v === '' || SCHEMA_LIMITS.ID_PATTERN.test(v))
    .optional(),
});

const snoozeSchema = z.object({
  minutes: z.number().int().min(1).max(10080),
});

const analyticsRequestSchema = z.object({
  rangeStartIso: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX),
  rangeEndIso: z.string().min(10).max(SCHEMA_LIMITS.ISO_MAX),
  events: z.array(z.any()).max(1000).optional(),
  categories: z.array(z.any()).max(200).optional(),
});

const icsExportSchema = z.object({
  calendarName: z.string().trim().min(1).max(80).default('Планировщик расписания'),
  events: z.array(z.any()).max(1000).optional(),
});

const icsImportSchema = z.object({
  icsContent: z.string().min(1).max(500_000),
  defaultCategoryId: z.string().min(1).max(SCHEMA_LIMITS.ID_MAX).regex(SCHEMA_LIMITS.ID_PATTERN),
  persist: z.boolean().default(false),
});

function handleStoreError(res: Response, err: unknown): void {
  if (err instanceof StoreError) {
    const status = err.code === 'NOT_FOUND' ? 404 : err.code === 'CONFLICT' ? 409 : 400;
    res.status(status).json({ error: err.message });
    return;
  }
  console.error('Database error:', err);
  res.status(500).json({ error: 'Внутренняя ошибка базы данных' });
}

async function startServer() {
  const app = express();
  const store = new SqliteCalendarStore();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    const stats = store.getStats();
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: {
        engine: stats.engine,
        journalMode: stats.journalMode,
        foreignKeys: stats.foreignKeys,
        schemaVersion: stats.schemaVersion,
        counts: stats.counts,
      },
    });
  });

  app.get('/api/db/stats', (_req, res) => {
    res.json({ stats: store.getStats() });
  });

  app.get('/api/bootstrap', (_req, res) => {
    res.json(store.getSnapshot());
  });

  // Categories CRUD
  app.get('/api/categories', (_req, res) => {
    res.json({ categories: store.listCategories() });
  });

  app.post('/api/categories', (req, res) => {
    const parsed = categoryCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные данные категории', details: parsed.error.flatten() });
      return;
    }
    try {
      const category = store.createCategory(parsed.data);
      res.status(201).json({ category });
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.patch('/api/categories/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор' });
      return;
    }
    const parsed = categoryUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные поля обновления' });
      return;
    }
    try {
      const category = store.updateCategory(idCheck.data, parsed.data);
      res.json({ category });
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.delete('/api/categories/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор' });
      return;
    }
    try {
      const result = store.deleteCategory(idCheck.data);
      res.json(result);
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  // Events CRUD
  app.get('/api/events', (req, res) => {
    const parsed = eventQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные параметры фильтра событий' });
      return;
    }
    try {
      const events = store.listEvents({
        categoryId: parsed.data.categoryId,
        status: parsed.data.status as EventStatus | undefined,
        fromIso: parsed.data.from,
        toIso: parsed.data.to,
      });
      res.json({ events });
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.post('/api/events', (req, res) => {
    const parsed = eventCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Ошибка валидации события', details: parsed.error.flatten() });
      return;
    }
    try {
      const result = store.createEvent(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.patch('/api/events/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор события' });
      return;
    }
    const parsed = eventUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные данные обновления', details: parsed.error.flatten() });
      return;
    }
    try {
      const result = store.updateEvent(idCheck.data, parsed.data);
      res.json(result);
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.delete('/api/events/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор события' });
      return;
    }
    try {
      const result = store.deleteEvent(idCheck.data);
      res.json(result);
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  // Reminders CRUD & Snooze
  app.get('/api/reminders', (req, res) => {
    const parsed = reminderQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные параметры фильтра напоминаний' });
      return;
    }
    try {
      const reminders = store.listReminders({
        status: parsed.data.status as ReminderStatus | undefined,
        eventId: parsed.data.eventId,
      });
      res.json({ reminders });
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.post('/api/reminders', (req, res) => {
    const parsed = reminderCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Ошибка валидации напоминания', details: parsed.error.flatten() });
      return;
    }
    try {
      const reminder = store.createReminder(parsed.data);
      res.status(201).json({ reminder });
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.patch('/api/reminders/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор напоминания' });
      return;
    }
    const parsed = reminderUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные поля напоминания' });
      return;
    }
    try {
      const reminder = store.updateReminder(idCheck.data, parsed.data);
      res.json({ reminder });
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.post('/api/reminders/:id/snooze', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор напоминания' });
      return;
    }
    const parsed = snoozeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Укажите корректное время откладывания' });
      return;
    }
    try {
      const reminder = store.snoozeReminder(idCheck.data, parsed.data.minutes);
      res.json({ reminder });
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  app.delete('/api/reminders/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор напоминания' });
      return;
    }
    try {
      const result = store.deleteReminder(idCheck.data);
      res.json(result);
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  // Workload analytics & schedule conflict detection API
  app.post('/api/analytics/summary', (req, res) => {
    const parsed = analyticsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректный диапазон дат для аналитики' });
      return;
    }
    const snapshot = store.getSnapshot();
    const eventsToAnalyze = (parsed.data.events as CalendarEvent[] | undefined) ?? snapshot.events;
    const categoriesToAnalyze = (parsed.data.categories as Category[] | undefined) ?? snapshot.categories;

    const rangeStart = new Date(parsed.data.rangeStartIso);
    const rangeEnd = new Date(parsed.data.rangeEndIso);
    if (Number.isNaN(rangeStart.getTime()) || Number.isNaN(rangeEnd.getTime())) {
      res.status(400).json({ error: 'Некорректный формат дат' });
      return;
    }

    const summary = computeWorkloadSummary(eventsToAnalyze, categoriesToAnalyze, rangeStart, rangeEnd);
    res.json({ summary });
  });

  // RFC 5545 iCalendar (.ics) Export
  app.post('/api/ics/export', (req, res) => {
    const parsed = icsExportSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные параметры экспорта' });
      return;
    }
    const eventsToExport =
      (parsed.data.events as CalendarEvent[] | undefined) ?? store.listEvents();
    const ics = exportEventsToIcs(eventsToExport, parsed.data.calendarName);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="calendar-export.ics"');
    res.send(ics);
  });

  // RFC 5545 iCalendar (.ics) Import
  app.post('/api/ics/import', (req, res) => {
    const parsed = icsImportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректное содержимое файла .ics' });
      return;
    }
    const drafts = parseIcsToEventDrafts(parsed.data.icsContent, parsed.data.defaultCategoryId);
    if (drafts.length === 0) {
      res.status(400).json({ error: 'В файле .ics не найдено корректных событий VEVENT' });
      return;
    }

    if (!parsed.data.persist) {
      res.json({ importedDrafts: drafts, count: drafts.length });
      return;
    }

    try {
      const { events, reminders } = store.importEventsBatch(drafts);
      res.status(201).json({
        events,
        reminders,
        count: events.length,
      });
    } catch (err) {
      handleStoreError(res, err);
    }
  });

  // Mount Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    const stats = store.getStats();
    console.log(
      `Schedule planner server running on http://0.0.0.0:${PORT} (SQLite: ${stats.dbPath}, journal=${stats.journalMode}, schema=v${stats.schemaVersion})`,
    );
  });

  const shutdown = () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start schedule planner server:', err);
  process.exit(1);
});
