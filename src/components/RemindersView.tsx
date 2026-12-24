import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  Clock,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  formatDateTimeRu,
  formatRelativeCountdownRu,
  fromLocalDateTimeInput,
  toLocalDateTimeInput,
} from '../domain/dateUtils';
import {
  PRIORITY_LABELS,
  SCHEMA_LIMITS,
  type EventPriority,
  type Reminder,
  type ReminderDraft,
} from '../domain/types';
import { validateReminderDraft } from '../domain/validation';

interface RemindersViewProps {
  reminders: Reminder[];
  onCreateReminder: (draft: ReminderDraft) => Promise<void>;
  onCompleteReminder: (id: string, status?: 'done' | 'dismissed') => Promise<void>;
  onSnoozeReminder: (id: string, minutes: number) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
}

type ReminderFilter = 'active' | 'overdue' | 'upcoming' | 'done';

export function RemindersView({
  reminders,
  onCreateReminder,
  onCompleteReminder,
  onSnoozeReminder,
  onDeleteReminder,
}: RemindersViewProps) {
  const [filter, setFilter] = useState<ReminderFilter>('active');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );

  // Quick-add form state
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<EventPriority>('medium');
  const [triggerLocal, setTriggerLocal] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 60 * 60_000).toISOString()),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const requestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // ignore inside restricted iframe
    }
  };

  const counts = useMemo(() => {
    let active = 0;
    let overdue = 0;
    let upcoming = 0;
    let done = 0;
    for (const r of reminders) {
      if (r.status === 'done' || r.status === 'dismissed') {
        done += 1;
      } else {
        active += 1;
        if (new Date(r.triggerIso).getTime() < nowMs) overdue += 1;
        else upcoming += 1;
      }
    }
    return { active, overdue, upcoming, done };
  }, [reminders, nowMs]);

  const filtered = useMemo(() => {
    return reminders
      .filter((r) => {
        const isClosed = r.status === 'done' || r.status === 'dismissed';
        const isOverdue = !isClosed && new Date(r.triggerIso).getTime() < nowMs;
        if (filter === 'active') return !isClosed;
        if (filter === 'overdue') return isOverdue;
        if (filter === 'upcoming') return !isClosed && !isOverdue;
        return isClosed;
      })
      .sort((a, b) => new Date(a.triggerIso).getTime() - new Date(b.triggerIso).getTime());
  }, [reminders, filter, nowMs]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const draft: ReminderDraft = {
      eventId: '',
      title,
      notes,
      triggerIso: fromLocalDateTimeInput(triggerLocal),
      priority,
    };
    const check = validateReminderDraft(draft);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await onCreateReminder(draft);
      setTitle('');
      setNotes('');
      setTriggerLocal(toLocalDateTimeInput(new Date(Date.now() + 60 * 60_000).toISOString()));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Web Notification permission */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Центр напоминаний
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Автоматические уведомления по событиям календаря и самостоятельные задачи с откладыванием.
          </p>
        </div>

        {notifPermission !== 'unsupported' && (
          <button
            type="button"
            onClick={requestNotifications}
            disabled={notifPermission === 'granted'}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              notifPermission === 'granted'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            {notifPermission === 'granted'
              ? 'Системные уведомления включены'
              : 'Включить уведомления браузера'}
          </button>
        )}
      </div>

      {/* Inline Create Reminder Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-5">
            <label
              htmlFor="rem-title-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Новое напоминание
            </label>
            <input
              id="rem-title-input"
              type="text"
              maxLength={SCHEMA_LIMITS.TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например, Отправить отчёт преподавателю"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {errors.title && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.title}</p>
            )}
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="rem-time-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Дата и время
            </label>
            <input
              id="rem-time-input"
              type="datetime-local"
              value={triggerLocal}
              onChange={(e) => setTriggerLocal(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {errors.triggerIso && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.triggerIso}</p>
            )}
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="rem-priority-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Приоритет
            </label>
            <select
              id="rem-priority-select"
              value={priority}
              onChange={(e) => setPriority(e.target.value as EventPriority)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {(Object.keys(PRIORITY_LABELS) as EventPriority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Добавить
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="rem-notes-input"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Комментарий (необязательно)
          </label>
          <input
            id="rem-notes-input"
            type="text"
            maxLength={SCHEMA_LIMITS.NOTES_MAX}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Подробности или ссылка"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </form>

      {/* Filter Segmented Control */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
        {(
          [
            { id: 'active', label: `Активные (${counts.active})` },
            { id: 'overdue', label: `Просроченные (${counts.overdue})` },
            { id: 'upcoming', label: `Предстоящие (${counts.upcoming})` },
            { id: 'done', label: `Выполненные (${counts.done})` },
          ] as { id: ReminderFilter; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === tab.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Reminders List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Bell className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              В этом разделе напоминаний нет
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Создайте напоминание выше или добавьте событие в календарь с оповещением.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((rem) => {
              const countdown = formatRelativeCountdownRu(rem.triggerIso, nowMs);
              const isClosed = rem.status === 'done' || rem.status === 'dismissed';

              return (
                <div
                  key={rem.id}
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      {!isClosed && countdown.isOverdue && (
                        <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                      )}
                      <span
                        className={`text-sm font-semibold text-slate-900 dark:text-slate-100 ${
                          isClosed ? 'line-through opacity-60' : ''
                        }`}
                      >
                        {rem.title}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        <Clock className="w-3 h-3" />
                        {formatDateTimeRu(rem.triggerIso)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium ${
                          isClosed
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : countdown.isOverdue
                              ? 'text-red-600 dark:text-red-400'
                              : countdown.isSoon
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {isClosed
                          ? rem.status === 'done'
                            ? 'Выполнено'
                            : 'Отклонено'
                          : countdown.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Приоритет: {PRIORITY_LABELS[rem.priority]}</span>
                      {rem.status === 'snoozed' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Отложено</span>
                        </>
                      )}
                    </div>

                    {rem.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">{rem.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isClosed && (
                      <>
                        <button
                          type="button"
                          onClick={() => onCompleteReminder(rem.id, 'done')}
                          aria-label={`Отметить выполненным «${rem.title}»`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Выполнить
                        </button>
                        <button
                          type="button"
                          onClick={() => onSnoozeReminder(rem.id, 15)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                        >
                          +15 мин
                        </button>
                        <button
                          type="button"
                          onClick={() => onSnoozeReminder(rem.id, 60)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                        >
                          +1 час
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(rem.id)}
                      aria-label={`Удалить напоминание «${rem.title}»`}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
