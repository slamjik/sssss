import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CalendarEvent, Category, Reminder } from '../src/domain/types';

export interface CalendarStoreData {
  categories: Category[];
  events: CalendarEvent[];
  reminders: Reminder[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'calendar-store.json');

function makeRelativeIso(dayOffset: number, hour: number, minute: number): string {
  const now = new Date();
  const d = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + dayOffset,
    hour,
    minute,
    0,
    0,
  );
  return d.toISOString();
}

function createSeedData(): CalendarStoreData {
  const nowIso = new Date().toISOString();
  const ownerId = 'local-workspace';

  const categories: Category[] = [
    {
      id: 'cat-study',
      ownerId,
      name: 'Учёба и курсовая',
      color: 'cobalt',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cat-work',
      ownerId,
      name: 'Разработка',
      color: 'emerald',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cat-deadlines',
      ownerId,
      name: 'Дедлайны',
      color: 'crimson',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cat-personal',
      ownerId,
      name: 'Личное',
      color: 'violet',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cat-meetings',
      ownerId,
      name: 'Встречи',
      color: 'amber',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const events: CalendarEvent[] = [
    {
      id: 'evt-seed-1',
      ownerId,
      title: 'Консультация с научным руководителем',
      description: 'Согласование схемы БД, REST API и тестового покрытия для пояснительной записки.',
      location: 'Главный корпус, ауд. 314',
      categoryId: 'cat-study',
      startIso: makeRelativeIso(0, 10, 0),
      endIso: makeRelativeIso(0, 11, 30),
      allDay: false,
      priority: 'high',
      recurrenceFreq: 'weekly',
      recurrenceInterval: 1,
      recurrenceUntil: '',
      reminderMinutes: [15, 60],
      status: 'scheduled',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-seed-2',
      ownerId,
      title: 'Код-ревью бэкенда и движка повторений',
      description: 'Проверка алгоритма разворачивания RRULE и экспорта iCalendar (.ics).',
      location: 'Онлайн · Переговорная 2',
      categoryId: 'cat-work',
      startIso: makeRelativeIso(0, 14, 0),
      endIso: makeRelativeIso(0, 15, 30),
      allDay: false,
      priority: 'medium',
      recurrenceFreq: 'none',
      recurrenceInterval: 1,
      recurrenceUntil: '',
      reminderMinutes: [15],
      status: 'scheduled',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-seed-3',
      ownerId,
      title: 'Тренировка в зале',
      description: 'Силовая программа и кардио 20 минут.',
      location: 'Спорткомплекс «Олимп»',
      categoryId: 'cat-personal',
      startIso: makeRelativeIso(0, 18, 30),
      endIso: makeRelativeIso(0, 19, 45),
      allDay: false,
      priority: 'low',
      recurrenceFreq: 'weekly',
      recurrenceInterval: 1,
      recurrenceUntil: '',
      reminderMinutes: [30],
      status: 'scheduled',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-seed-4',
      ownerId,
      title: 'Сдача пояснительной записки на антиплагиат',
      description: 'Загрузить PDF и исходный код проекта на кафедральный портал.',
      location: 'Портал кафедры',
      categoryId: 'cat-deadlines',
      startIso: makeRelativeIso(2, 12, 0),
      endIso: makeRelativeIso(2, 13, 0),
      allDay: false,
      priority: 'high',
      recurrenceFreq: 'none',
      recurrenceInterval: 1,
      recurrenceUntil: '',
      reminderMinutes: [60, 1440],
      status: 'scheduled',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-seed-5',
      ownerId,
      title: 'Еженедельный синк команды проекта',
      description: 'Обсуждение прогресса спринта и планов на релиз.',
      location: 'Конференц-зал А',
      categoryId: 'cat-meetings',
      startIso: makeRelativeIso(1, 11, 0),
      endIso: makeRelativeIso(1, 12, 0),
      allDay: false,
      priority: 'medium',
      recurrenceFreq: 'weekly',
      recurrenceInterval: 1,
      recurrenceUntil: '',
      reminderMinutes: [15],
      status: 'scheduled',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-seed-6',
      ownerId,
      title: 'Подготовка презентации к защите',
      description: 'Оформить слайды с архитектурой, ER-диаграммой и демонстрацией интерфейса.',
      location: 'Библиотека, читальный зал',
      categoryId: 'cat-study',
      startIso: makeRelativeIso(3, 15, 0),
      endIso: makeRelativeIso(3, 17, 0),
      allDay: false,
      priority: 'high',
      recurrenceFreq: 'none',
      recurrenceInterval: 1,
      recurrenceUntil: '',
      reminderMinutes: [30],
      status: 'scheduled',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-seed-7',
      ownerId,
      title: 'Лабораторная работа по базам данных',
      description: 'Индексы, транзакции и правила безопасности.',
      location: 'Ауд. 205',
      categoryId: 'cat-study',
      startIso: makeRelativeIso(-1, 10, 30),
      endIso: makeRelativeIso(-1, 12, 0),
      allDay: false,
      priority: 'medium',
      recurrenceFreq: 'none',
      recurrenceInterval: 1,
      recurrenceUntil: '',
      reminderMinutes: [15],
      status: 'completed',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const soonTrigger = new Date(Date.now() + 25 * 60_000).toISOString();
  const overdueTrigger = new Date(Date.now() - 40 * 60_000).toISOString();
  const tomorrowTrigger = makeRelativeIso(1, 9, 0);

  const reminders: Reminder[] = [
    {
      id: 'rem-seed-1',
      ownerId,
      eventId: 'evt-seed-1',
      title: 'Подготовить распечатку архитектуры к консультации',
      notes: 'Взять ноутбук и диаграмму сущностей Firestore',
      triggerIso: soonTrigger,
      priority: 'high',
      status: 'pending',
      snoozedUntilIso: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'rem-seed-2',
      ownerId,
      eventId: '',
      title: 'Проверить резервную копию репозитория',
      notes: 'Убедиться, что все unit-тесты проходят перед отправкой',
      triggerIso: overdueTrigger,
      priority: 'medium',
      status: 'pending',
      snoozedUntilIso: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'rem-seed-3',
      ownerId,
      eventId: 'evt-seed-4',
      title: 'Проверить форматирование ГОСТ для записки',
      notes: 'Шрифты, список литературы и нумерация рисунков',
      triggerIso: tomorrowTrigger,
      priority: 'high',
      status: 'pending',
      snoozedUntilIso: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'rem-seed-4',
      ownerId,
      eventId: 'evt-seed-7',
      title: 'Загрузить отчёт по лабораторной №4',
      notes: 'Отправлено преподавателю',
      triggerIso: makeRelativeIso(-1, 9, 0),
      priority: 'low',
      status: 'done',
      snoozedUntilIso: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  return { categories, events, reminders };
}

export class FileCalendarStore {
  private data: CalendarStoreData;

  constructor() {
    this.data = this.loadOrSeed();
  }

  private loadOrSeed(): CalendarStoreData {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<CalendarStoreData>;
        if (
          Array.isArray(parsed.categories) &&
          Array.isArray(parsed.events) &&
          Array.isArray(parsed.reminders)
        ) {
          return {
            categories: parsed.categories,
            events: parsed.events,
            reminders: parsed.reminders,
          };
        }
      }
    } catch {
      // Fall through to clean seed
    }
    const seed = createSeedData();
    this.persist(seed);
    return seed;
  }

  private persist(next: CalendarStoreData): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = path.resolve(DATA_DIR, `calendar-store.${crypto.randomUUID()}.tmp`);
    if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid store path');
    }
    fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  }

  getSnapshot(): CalendarStoreData {
    return {
      categories: [...this.data.categories],
      events: [...this.data.events],
      reminders: [...this.data.reminders],
    };
  }

  update(mutator: (draft: CalendarStoreData) => void): CalendarStoreData {
    mutator(this.data);
    this.persist(this.data);
    return this.getSnapshot();
  }

  static generateId(prefix: string): string {
    return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
  }
}
