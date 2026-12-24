import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  fromLocalDateTimeInput,
  toLocalDateInput,
  toLocalDateTimeInput,
} from '../domain/dateUtils';
import {
  PRIORITY_LABELS,
  RECURRENCE_LABELS,
  REMINDER_OFFSET_OPTIONS,
  SCHEMA_LIMITS,
  type CalendarEvent,
  type Category,
  type EventDraft,
  type EventPriority,
  type RecurrenceFreq,
} from '../domain/types';
import { validateEventDraft } from '../domain/validation';

interface EventModalProps {
  open: boolean;
  editingEvent: CalendarEvent | null;
  defaultDate: Date;
  defaultHour?: number;
  categories: Category[];
  onClose: () => void;
  onSubmit: (draft: EventDraft, editingId?: string) => Promise<void>;
}

function buildInitialDraft(
  editingEvent: CalendarEvent | null,
  defaultDate: Date,
  defaultHour: number | undefined,
  categories: Category[],
): EventDraft {
  if (editingEvent) {
    return {
      title: editingEvent.title,
      description: editingEvent.description,
      location: editingEvent.location,
      categoryId: editingEvent.categoryId,
      startIso: editingEvent.startIso,
      endIso: editingEvent.endIso,
      allDay: editingEvent.allDay,
      priority: editingEvent.priority,
      recurrenceFreq: editingEvent.recurrenceFreq,
      recurrenceInterval: editingEvent.recurrenceInterval,
      recurrenceUntil: editingEvent.recurrenceUntil,
      reminderMinutes: [...editingEvent.reminderMinutes],
      status: editingEvent.status,
    };
  }

  const start = new Date(
    defaultDate.getFullYear(),
    defaultDate.getMonth(),
    defaultDate.getDate(),
    defaultHour !== undefined ? defaultHour : 10,
    0,
    0,
    0,
  );
  const end = new Date(start.getTime() + 60 * 60_000);

  return {
    title: '',
    description: '',
    location: '',
    categoryId: categories[0]?.id || 'cat-study',
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    allDay: false,
    priority: 'medium',
    recurrenceFreq: 'none',
    recurrenceInterval: 1,
    recurrenceUntil: '',
    reminderMinutes: [15],
    status: 'scheduled',
  };
}

export function EventModal({
  open,
  editingEvent,
  defaultDate,
  defaultHour,
  categories,
  onClose,
  onSubmit,
}: EventModalProps) {
  const [draft, setDraft] = useState<EventDraft>(() =>
    buildInitialDraft(editingEvent, defaultDate, defaultHour, categories),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(buildInitialDraft(editingEvent, defaultDate, defaultHour, categories));
      setErrors({});
      setSaving(false);
    }
  }, [open, editingEvent, defaultDate, defaultHour, categories]);

  if (!open) return null;

  const toggleReminderOffset = (minutes: number) => {
    setDraft((prev) => {
      const exists = prev.reminderMinutes.includes(minutes);
      if (exists) {
        return { ...prev, reminderMinutes: prev.reminderMinutes.filter((m) => m !== minutes) };
      }
      if (prev.reminderMinutes.length >= SCHEMA_LIMITS.REMINDER_OFFSETS_MAX) {
        return prev;
      }
      return {
        ...prev,
        reminderMinutes: [...prev.reminderMinutes, minutes].sort((a, b) => a - b),
      };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const result = validateEventDraft(draft);
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSubmit(draft, editingEvent?.id);
      onClose();
    } catch (err) {
      setErrors({
        form: err instanceof Error ? err.message : 'Не удалось сохранить событие',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="event-modal-title"
            className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
          >
            {editingEvent ? 'Редактировать событие' : 'Новое событие'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть форму события"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {errors.form && (
            <div
              role="alert"
              className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg dark:bg-red-950/50 dark:text-red-300 dark:border-red-900"
            >
              {errors.form}
            </div>
          )}

          {/* Title */}
          <div>
            <label
              htmlFor="event-title-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Название события
            </label>
            <input
              id="event-title-input"
              type="text"
              maxLength={SCHEMA_LIMITS.TITLE_MAX}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="Например, Защита курсовой работы"
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {errors.title && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.title}</p>
            )}
          </div>

          {/* Category + Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="event-category-select"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Категория
              </label>
              <select
                id="event-category-select"
                value={draft.categoryId}
                onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}
                className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="event-priority-select"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Приоритет
              </label>
              <select
                id="event-priority-select"
                value={draft.priority}
                onChange={(e) =>
                  setDraft({ ...draft, priority: e.target.value as EventPriority })
                }
                className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {(Object.keys(PRIORITY_LABELS) as EventPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* All day + Dates */}
          <div className="space-y-3">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.allDay}
                onChange={(e) => setDraft({ ...draft, allDay: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Событие на весь день
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="event-start-input"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Начало
                </label>
                <input
                  id="event-start-input"
                  type={draft.allDay ? 'date' : 'datetime-local'}
                  value={
                    draft.allDay
                      ? toLocalDateInput(draft.startIso)
                      : toLocalDateTimeInput(draft.startIso)
                  }
                  onChange={(e) => {
                    const nextStart = draft.allDay
                      ? new Date(`${e.target.value}T00:00:00`).toISOString()
                      : fromLocalDateTimeInput(e.target.value);
                    const nextEndMs = new Date(draft.endIso).getTime();
                    const nextStartMs = new Date(nextStart).getTime();
                    setDraft({
                      ...draft,
                      startIso: nextStart,
                      endIso:
                        nextEndMs < nextStartMs
                          ? new Date(nextStartMs + 3_600_000).toISOString()
                          : draft.endIso,
                    });
                  }}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {errors.startIso && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.startIso}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="event-end-input"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Окончание
                </label>
                <input
                  id="event-end-input"
                  type={draft.allDay ? 'date' : 'datetime-local'}
                  value={
                    draft.allDay
                      ? toLocalDateInput(draft.endIso)
                      : toLocalDateTimeInput(draft.endIso)
                  }
                  onChange={(e) => {
                    const nextEnd = draft.allDay
                      ? new Date(`${e.target.value}T23:59:00`).toISOString()
                      : fromLocalDateTimeInput(e.target.value);
                    setDraft({ ...draft, endIso: nextEnd });
                  }}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {errors.endIso && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.endIso}</p>
                )}
              </div>
            </div>
          </div>

          {/* Recurrence */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label
                htmlFor="event-recurrence-select"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Повторение
              </label>
              <select
                id="event-recurrence-select"
                value={draft.recurrenceFreq}
                onChange={(e) =>
                  setDraft({ ...draft, recurrenceFreq: e.target.value as RecurrenceFreq })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {(Object.keys(RECURRENCE_LABELS) as RecurrenceFreq[]).map((freq) => (
                  <option key={freq} value={freq}>
                    {RECURRENCE_LABELS[freq]}
                  </option>
                ))}
              </select>
            </div>

            {draft.recurrenceFreq !== 'none' && (
              <>
                <div>
                  <label
                    htmlFor="event-interval-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Интервал
                  </label>
                  <input
                    id="event-interval-input"
                    type="number"
                    min={1}
                    max={365}
                    value={draft.recurrenceInterval}
                    onChange={(e) =>
                      setDraft({ ...draft, recurrenceInterval: Number(e.target.value) || 1 })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {errors.recurrenceInterval && (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {errors.recurrenceInterval}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="event-until-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Повторять до
                  </label>
                  <input
                    id="event-until-input"
                    type="date"
                    value={draft.recurrenceUntil ? draft.recurrenceUntil.slice(0, 10) : ''}
                    onChange={(e) => setDraft({ ...draft, recurrenceUntil: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {errors.recurrenceUntil && (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {errors.recurrenceUntil}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Reminders */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
              Напоминания (до 5)
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {REMINDER_OFFSET_OPTIONS.map((opt) => {
                const active = draft.reminderMinutes.includes(opt.minutes);
                return (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => toggleReminderOffset(opt.minutes)}
                    aria-pressed={active}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-800 dark:bg-blue-950/70 dark:border-blue-500 dark:text-blue-200'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-950 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Location + Description */}
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label
                htmlFor="event-location-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Место проведения или ссылка
              </label>
              <input
                id="event-location-input"
                type="text"
                maxLength={SCHEMA_LIMITS.LOCATION_MAX}
                value={draft.location}
                onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                placeholder="Аудитория, адрес или видеоконференция"
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="event-desc-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Описание и заметки
              </label>
              <textarea
                id="event-desc-input"
                rows={3}
                maxLength={SCHEMA_LIMITS.DESCRIPTION_MAX}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Детали встречи, повестка или чек-лист подготовки"
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {saving ? 'Сохранение...' : editingEvent ? 'Сохранить изменения' : 'Сохранить событие'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
