export type CategoryColor = 'cobalt' | 'emerald' | 'amber' | 'crimson' | 'violet' | 'slate';
export type EventPriority = 'low' | 'medium' | 'high';
export type RecurrenceFreq = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type EventStatus = 'scheduled' | 'completed' | 'cancelled';
export type ReminderStatus = 'pending' | 'snoozed' | 'done' | 'dismissed';

export type CalendarViewMode = 'month' | 'week' | 'day' | 'agenda';
export type AppSection = 'calendar' | 'reminders' | 'categories' | 'exchange';

export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 100,
  EMAIL_MAX: 200,
  TIMEZONE_MAX: 64,
  CATEGORY_NAME_MAX: 50,
  TITLE_MAX: 140,
  DESCRIPTION_MAX: 2000,
  LOCATION_MAX: 200,
  NOTES_MAX: 500,
  ISO_MAX: 40,
  REMINDER_OFFSETS_MAX: 5,
  REMINDER_OFFSET_MAX_MINUTES: 43200,
  RECURRENCE_INTERVAL_MIN: 1,
  RECURRENCE_INTERVAL_MAX: 365,
} as const;

export const CATEGORY_COLORS: readonly CategoryColor[] = [
  'cobalt',
  'emerald',
  'amber',
  'crimson',
  'violet',
  'slate',
] as const;

export const COLOR_PALETTE: Record<
  CategoryColor,
  {
    label: string;
    swatch: string;
    eventBg: string;
    eventText: string;
    eventBorder: string;
    dot: string;
  }
> = {
  cobalt: {
    label: 'Синий',
    swatch: 'bg-blue-600',
    eventBg: 'bg-blue-50 dark:bg-blue-950/60',
    eventText: 'text-blue-900 dark:text-blue-100',
    eventBorder: 'border-blue-200 dark:border-blue-800/80',
    dot: 'bg-blue-600 dark:bg-blue-400',
  },
  emerald: {
    label: 'Изумрудный',
    swatch: 'bg-emerald-600',
    eventBg: 'bg-emerald-50 dark:bg-emerald-950/60',
    eventText: 'text-emerald-900 dark:text-emerald-100',
    eventBorder: 'border-emerald-200 dark:border-emerald-800/80',
    dot: 'bg-emerald-600 dark:bg-emerald-400',
  },
  amber: {
    label: 'Янтарный',
    swatch: 'bg-amber-600',
    eventBg: 'bg-amber-50 dark:bg-amber-950/60',
    eventText: 'text-amber-950 dark:text-amber-100',
    eventBorder: 'border-amber-200 dark:border-amber-800/80',
    dot: 'bg-amber-600 dark:bg-amber-400',
  },
  crimson: {
    label: 'Алый',
    swatch: 'bg-red-600',
    eventBg: 'bg-red-50 dark:bg-red-950/60',
    eventText: 'text-red-900 dark:text-red-100',
    eventBorder: 'border-red-200 dark:border-red-800/80',
    dot: 'bg-red-600 dark:bg-red-400',
  },
  violet: {
    label: 'Фиолетовый',
    swatch: 'bg-violet-600',
    eventBg: 'bg-violet-50 dark:bg-violet-950/60',
    eventText: 'text-violet-900 dark:text-violet-100',
    eventBorder: 'border-violet-200 dark:border-violet-800/80',
    dot: 'bg-violet-600 dark:bg-violet-400',
  },
  slate: {
    label: 'Графитовый',
    swatch: 'bg-slate-600',
    eventBg: 'bg-slate-100 dark:bg-slate-800/80',
    eventText: 'text-slate-900 dark:text-slate-100',
    eventBorder: 'border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-600 dark:bg-slate-400',
  },
};

export const PRIORITY_LABELS: Record<EventPriority, string> = {
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
};

export const RECURRENCE_LABELS: Record<RecurrenceFreq, string> = {
  none: 'Не повторяется',
  daily: 'Ежедневно',
  weekly: 'Еженедельно',
  monthly: 'Ежемесячно',
  yearly: 'Ежегодно',
};

export const REMINDER_OFFSET_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 0, label: 'В момент начала' },
  { minutes: 5, label: 'За 5 минут' },
  { minutes: 15, label: 'За 15 минут' },
  { minutes: 30, label: 'За 30 минут' },
  { minutes: 60, label: 'За 1 час' },
  { minutes: 1440, label: 'За 1 день' },
];

export interface Category {
  id: string;
  ownerId: string;
  name: string;
  color: CategoryColor;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  location: string;
  categoryId: string;
  startIso: string;
  endIso: string;
  allDay: boolean;
  priority: EventPriority;
  recurrenceFreq: RecurrenceFreq;
  recurrenceInterval: number;
  recurrenceUntil: string;
  reminderMinutes: number[];
  status: EventStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ExpandedEventInstance extends CalendarEvent {
  instanceId: string;
  occurrenceStartIso: string;
  occurrenceEndIso: string;
  isRecurringInstance: boolean;
}

export interface Reminder {
  id: string;
  ownerId: string;
  eventId: string;
  title: string;
  notes: string;
  triggerIso: string;
  priority: EventPriority;
  status: ReminderStatus;
  snoozedUntilIso: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleConflict {
  firstEventId: string;
  firstTitle: string;
  secondEventId: string;
  secondTitle: string;
  overlapStartIso: string;
  overlapEndIso: string;
  overlapMinutes: number;
}

export interface CategoryWorkload {
  categoryId: string;
  categoryName: string;
  color: CategoryColor;
  eventCount: number;
  totalHours: number;
}

export interface WorkloadSummary {
  totalEvents: number;
  scheduledCount: number;
  completedCount: number;
  totalHours: number;
  conflictCount: number;
  conflicts: ScheduleConflict[];
  byCategory: CategoryWorkload[];
  busiestDateKey: string | null;
  busiestDateCount: number;
}

export interface EventDraft {
  title: string;
  description: string;
  location: string;
  categoryId: string;
  startIso: string;
  endIso: string;
  allDay: boolean;
  priority: EventPriority;
  recurrenceFreq: RecurrenceFreq;
  recurrenceInterval: number;
  recurrenceUntil: string;
  reminderMinutes: number[];
  status: EventStatus;
}

export interface ReminderDraft {
  eventId: string;
  title: string;
  notes: string;
  triggerIso: string;
  priority: EventPriority;
}
