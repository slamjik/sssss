import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { computeWorkloadSummary } from './src/domain/conflicts';
import { exportEventsToIcs, parseIcsToEventDrafts } from './src/domain/ics';
import { buildEventReminders } from './src/domain/recurrence';
import { CATEGORY_COLORS, SCHEMA_LIMITS, type CalendarEvent, type Category, type Reminder } from './src/domain/types';
import { FileCalendarStore } from './server/store';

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

const eventUpdateSchema = eventBaseSchema.partial();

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
  calendarName: z.string().trim().min(1).max(80).default('ХроноПлан'),
  events: z.array(z.any()).max(1000).optional(),
});

const icsImportSchema = z.object({
  icsContent: z.string().min(1).max(500_000),
  defaultCategoryId: z.string().min(1).max(SCHEMA_LIMITS.ID_MAX).regex(SCHEMA_LIMITS.ID_PATTERN),
  persist: z.boolean().default(false),
});

async function startServer() {
  const app = express();
  const store = new FileCalendarStore();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.get('/api/bootstrap', (_req, res) => {
    res.json(store.getSnapshot());
  });

  // Categories CRUD
  app.get('/api/categories', (_req, res) => {
    res.json({ categories: store.getSnapshot().categories });
  });

  app.post('/api/categories', (req, res) => {
    const parsed = categoryCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные данные категории', details: parsed.error.flatten() });
      return;
    }
    const nowIso = new Date().toISOString();
    const category: Category = {
      id: FileCalendarStore.generateId('cat'),
      ownerId: 'local-workspace',
      name: parsed.data.name,
      color: parsed.data.color,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.update((draft) => {
      draft.categories.push(category);
    });
    res.status(201).json({ category });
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
    let updated: Category | null = null;
    store.update((draft) => {
      const target = draft.categories.find((c) => c.id === idCheck.data);
      if (!target) return;
      if (parsed.data.name !== undefined) target.name = parsed.data.name;
      if (parsed.data.color !== undefined) target.color = parsed.data.color;
      target.updatedAt = new Date().toISOString();
      updated = { ...target };
    });
    if (!updated) {
      res.status(404).json({ error: 'Категория не найдена' });
      return;
    }
    res.json({ category: updated });
  });

  app.delete('/api/categories/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор' });
      return;
    }
    const snapshot = store.getSnapshot();
    if (snapshot.categories.length <= 1) {
      res.status(400).json({ error: 'Нельзя удалить последнюю категорию' });
      return;
    }
    const fallbackCategory = snapshot.categories.find((c) => c.id !== idCheck.data);
    let removed = false;
    store.update((draft) => {
      const idx = draft.categories.findIndex((c) => c.id === idCheck.data);
      if (idx === -1) return;
      draft.categories.splice(idx, 1);
      removed = true;
      if (fallbackCategory) {
        for (const ev of draft.events) {
          if (ev.categoryId === idCheck.data) {
            ev.categoryId = fallbackCategory.id;
          }
        }
      }
    });
    if (!removed) {
      res.status(404).json({ error: 'Категория не найдена' });
      return;
    }
    res.json({ deletedId: idCheck.data });
  });

  // Events CRUD
  app.get('/api/events', (_req, res) => {
    res.json({ events: store.getSnapshot().events });
  });

  app.post('/api/events', (req, res) => {
    const parsed = eventCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Ошибка валидации события', details: parsed.error.flatten() });
      return;
    }
    const nowIso = new Date().toISOString();
    const event: CalendarEvent = {
      id: FileCalendarStore.generateId('evt'),
      ownerId: 'local-workspace',
      ...parsed.data,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const generatedReminders: Reminder[] = buildEventReminders(event, nowIso).map((r) => ({
      ...r,
      id: FileCalendarStore.generateId('rem'),
    }));

    store.update((draft) => {
      draft.events.push(event);
      draft.reminders.push(...generatedReminders);
    });

    res.status(201).json({ event, reminders: generatedReminders });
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

    let updatedEvent: CalendarEvent | null = null;
    let errorMsg: string | null = null;

    store.update((draft) => {
      const target = draft.events.find((e) => e.id === idCheck.data);
      if (!target) return;
      if (target.status === 'cancelled') {
        errorMsg = 'Отменённое событие нельзя редактировать';
        return;
      }

      const nextStart = parsed.data.startIso ?? target.startIso;
      const nextEnd = parsed.data.endIso ?? target.endIso;
      if (new Date(nextEnd).getTime() < new Date(nextStart).getTime()) {
        errorMsg = 'Время окончания не может быть раньше начала';
        return;
      }

      const nowIso = new Date().toISOString();
      Object.assign(target, parsed.data, { updatedAt: nowIso });
      updatedEvent = { ...target };

      // Sync linked pending reminders if schedule or offsets changed
      if (
        parsed.data.startIso !== undefined ||
        parsed.data.reminderMinutes !== undefined ||
        parsed.data.title !== undefined ||
        parsed.data.status !== undefined
      ) {
        draft.reminders = draft.reminders.filter(
          (r) => !(r.eventId === target.id && (r.status === 'pending' || r.status === 'snoozed')),
        );
        if (target.status === 'scheduled') {
          const fresh = buildEventReminders(target, nowIso).map((r) => ({
            ...r,
            id: FileCalendarStore.generateId('rem'),
          }));
          draft.reminders.push(...fresh);
        }
      }
    });

    if (errorMsg) {
      res.status(400).json({ error: errorMsg });
      return;
    }
    if (!updatedEvent) {
      res.status(404).json({ error: 'Событие не найдено' });
      return;
    }
    res.json({ event: updatedEvent, reminders: store.getSnapshot().reminders });
  });

  app.delete('/api/events/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор события' });
      return;
    }
    let deleted = false;
    store.update((draft) => {
      const idx = draft.events.findIndex((e) => e.id === idCheck.data);
      if (idx === -1) return;
      draft.events.splice(idx, 1);
      draft.reminders = draft.reminders.filter((r) => r.eventId !== idCheck.data);
      deleted = true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Событие не найдено' });
      return;
    }
    res.json({ deletedId: idCheck.data });
  });

  // Reminders CRUD & Snooze
  app.get('/api/reminders', (_req, res) => {
    res.json({ reminders: store.getSnapshot().reminders });
  });

  app.post('/api/reminders', (req, res) => {
    const parsed = reminderCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Ошибка валидации напоминания', details: parsed.error.flatten() });
      return;
    }
    const nowIso = new Date().toISOString();
    const reminder: Reminder = {
      id: FileCalendarStore.generateId('rem'),
      ownerId: 'local-workspace',
      eventId: parsed.data.eventId,
      title: parsed.data.title,
      notes: parsed.data.notes,
      triggerIso: parsed.data.triggerIso,
      priority: parsed.data.priority,
      status: 'pending',
      snoozedUntilIso: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.update((draft) => {
      draft.reminders.push(reminder);
    });
    res.status(201).json({ reminder });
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
    let updated: Reminder | null = null;
    let err: string | null = null;
    store.update((draft) => {
      const target = draft.reminders.find((r) => r.id === idCheck.data);
      if (!target) return;
      if (target.status === 'dismissed' || target.status === 'done') {
        err = 'Завершённое напоминание нельзя изменить';
        return;
      }
      Object.assign(target, parsed.data, { updatedAt: new Date().toISOString() });
      updated = { ...target };
    });
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    if (!updated) {
      res.status(404).json({ error: 'Напоминание не найдено' });
      return;
    }
    res.json({ reminder: updated });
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
    let updated: Reminder | null = null;
    store.update((draft) => {
      const target = draft.reminders.find((r) => r.id === idCheck.data);
      if (!target || target.status === 'done' || target.status === 'dismissed') return;
      const baseMs = Math.max(Date.now(), new Date(target.triggerIso).getTime());
      const nextIso = new Date(baseMs + parsed.data.minutes * 60_000).toISOString();
      target.status = 'snoozed';
      target.triggerIso = nextIso;
      target.snoozedUntilIso = nextIso;
      target.updatedAt = new Date().toISOString();
      updated = { ...target };
    });
    if (!updated) {
      res.status(404).json({ error: 'Активное напоминание не найдено' });
      return;
    }
    res.json({ reminder: updated });
  });

  app.delete('/api/reminders/:id', (req, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Некорректный идентификатор напоминания' });
      return;
    }
    let deleted = false;
    store.update((draft) => {
      const idx = draft.reminders.findIndex((r) => r.id === idCheck.data);
      if (idx === -1) return;
      draft.reminders.splice(idx, 1);
      deleted = true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Напоминание не найдено' });
      return;
    }
    res.json({ deletedId: idCheck.data });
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
      (parsed.data.events as CalendarEvent[] | undefined) ?? store.getSnapshot().events;
    const ics = exportEventsToIcs(eventsToExport, parsed.data.calendarName);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="chronoplan-calendar.ics"');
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

    const nowIso = new Date().toISOString();
    const createdEvents: CalendarEvent[] = [];
    const createdReminders: Reminder[] = [];

    store.update((draft) => {
      for (const item of drafts.slice(0, 100)) {
        const ev: CalendarEvent = {
          id: FileCalendarStore.generateId('evt'),
          ownerId: 'local-workspace',
          ...item,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.events.push(ev);
        createdEvents.push(ev);

        const rems = buildEventReminders(ev, nowIso).map((r) => ({
          ...r,
          id: FileCalendarStore.generateId('rem'),
        }));
        draft.reminders.push(...rems);
        createdReminders.push(...rems);
      }
    });

    res.status(201).json({
      events: createdEvents,
      reminders: createdReminders,
      count: createdEvents.length,
    });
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ChronoPlan server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ChronoPlan server:', err);
  process.exit(1);
});
