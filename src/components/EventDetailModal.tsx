import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { formatFullDateRu, formatOffsetLabelRu, formatTimeRu } from '../domain/dateUtils';
import {
  COLOR_PALETTE,
  PRIORITY_LABELS,
  RECURRENCE_LABELS,
  type CalendarEvent,
  type Category,
  type ExpandedEventInstance,
} from '../domain/types';

interface EventDetailModalProps {
  instance: ExpandedEventInstance | null;
  category: Category | undefined;
  onClose: () => void;
  onEdit: (event: CalendarEvent) => void;
  onMarkCompleted: (event: CalendarEvent) => void;
  onDelete: (event: CalendarEvent) => void;
}

export function EventDetailModal({
  instance,
  category,
  onClose,
  onEdit,
  onMarkCompleted,
  onDelete,
}: EventDetailModalProps) {
  if (!instance) return null;

  const palette = category ? COLOR_PALETTE[category.color] : COLOR_PALETTE.slate;
  const statusLabel =
    instance.status === 'completed'
      ? 'Выполнено'
      : instance.status === 'cancelled'
        ? 'Отменено'
        : 'Запланировано';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className={`w-2.5 h-2.5 rounded-xs shrink-0 ${palette.swatch}`} />
              <span>{category?.name || 'Без категории'}</span>
              <span aria-hidden="true">·</span>
              <span>Приоритет: {PRIORITY_LABELS[instance.priority]}</span>
              <span aria-hidden="true">·</span>
              <span>{statusLabel}</span>
            </div>
            <h2
              id="event-detail-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 leading-snug"
            >
              {instance.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть детали события"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 text-sm text-slate-700 dark:text-slate-300">
          <div className="flex items-start gap-3">
            <Calendar className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
            <div>
              <div className="font-medium text-slate-900 dark:text-slate-100">
                {formatFullDateRu(instance.occurrenceStartIso)}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                {instance.allDay
                  ? 'Весь день'
                  : `${formatTimeRu(instance.occurrenceStartIso)} — ${formatTimeRu(instance.occurrenceEndIso)}`}
              </div>
            </div>
          </div>

          {instance.recurrenceFreq !== 'none' && (
            <div className="flex items-center gap-3">
              <Repeat className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                {RECURRENCE_LABELS[instance.recurrenceFreq]}
                {instance.recurrenceInterval > 1 ? ` (каждые ${instance.recurrenceInterval})` : ''}
                {instance.recurrenceUntil ? ` · до ${formatFullDateRu(instance.recurrenceUntil)}` : ''}
              </span>
            </div>
          )}

          {instance.location && (
            <div className="flex items-center gap-3">
              <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
              <span>{instance.location}</span>
            </div>
          )}

          {instance.reminderMinutes.length > 0 && (
            <div className="flex items-center gap-3">
              <Bell className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Напоминания:{' '}
                {instance.reminderMinutes.map((m) => formatOffsetLabelRu(m)).join(', ')}
              </span>
            </div>
          )}

          {instance.description && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {instance.description}
              </p>
            </div>
          )}

          {instance.isRecurringInstance && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-2">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Изменение или удаление применяется ко всей серии повторений.</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onDelete(instance)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Удалить
          </button>

          <div className="flex items-center gap-2">
            {instance.status === 'scheduled' && (
              <button
                type="button"
                onClick={() => onMarkCompleted(instance)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-700 bg-white border border-emerald-200 hover:bg-emerald-50 dark:bg-slate-800 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-950/40 rounded-lg transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Выполнено
              </button>
            )}
            {instance.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => onEdit(instance)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Редактировать
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
