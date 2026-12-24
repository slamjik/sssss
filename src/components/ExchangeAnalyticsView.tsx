import {
  AlertTriangle,
  Download,
  FileText,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { addDays, formatFullDateRu, formatTimeRu } from '../domain/dateUtils';
import {
  COLOR_PALETTE,
  type CalendarEvent,
  type Category,
  type WorkloadSummary,
} from '../domain/types';
import { localApi } from '../services/apiClient';

interface ExchangeAnalyticsViewProps {
  events: CalendarEvent[];
  categories: Category[];
  onImportIcs: (icsContent: string, defaultCategoryId: string) => Promise<number>;
  onJumpToDate: (date: Date) => void;
}

const SAMPLE_ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//SchedulePlanner//Sample//RU
BEGIN:VEVENT
SUMMARY:Предзащита курсовой работы
DESCRIPTION:Демонстрация работающего бэкенда, фронтенда и тестов
LOCATION:Кафедра ИТ, ауд. 512
DTSTART:20261224T090000Z
DTEND:20261224T103000Z
PRIORITY:1
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT30M
END:VALARM
END:VEVENT
END:VCALENDAR`;

export function ExchangeAnalyticsView({
  events,
  categories,
  onImportIcs,
  onJumpToDate,
}: ExchangeAnalyticsViewProps) {
  const [summary, setSummary] = useState<WorkloadSummary | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [icsText, setIcsText] = useState('');
  const [targetCategoryId, setTargetCategoryId] = useState(categories[0]?.id || 'cat-study');
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const refreshAnalytics = useCallback(async () => {
    setLoadingStats(true);
    try {
      const start = addDays(new Date(), -7);
      const end = addDays(new Date(), 30);
      const data = await localApi.computeAnalytics({
        rangeStartIso: start.toISOString(),
        rangeEndIso: end.toISOString(),
        events,
        categories,
      });
      setSummary(data);
    } catch {
      setSummary(null);
    } finally {
      setLoadingStats(false);
    }
  }, [events, categories]);

  useEffect(() => {
    void refreshAnalytics();
  }, [refreshAnalytics]);

  useEffect(() => {
    if (categories.length > 0 && !categories.some((c) => c.id === targetCategoryId)) {
      setTargetCategoryId(categories[0].id);
    }
  }, [categories, targetCategoryId]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const ics = await localApi.exportIcs(events, 'Планировщик расписания');
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'calendar-export.ics';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setIcsText(text);
    setImportFeedback(null);
  };

  const handleImport = async () => {
    if (!icsText.trim()) {
      setImportFeedback({ type: 'err', text: 'Загрузите файл .ics или вставьте его содержимое.' });
      return;
    }
    setImporting(true);
    setImportFeedback(null);
    try {
      const count = await onImportIcs(icsText, targetCategoryId);
      setImportFeedback({
        type: 'ok',
        text: `Успешно импортировано событий: ${count}. Они уже добавлены в календарь.`,
      });
      setIcsText('');
    } catch (err) {
      setImportFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Ошибка разбора .ics файла',
      });
    } finally {
      setImporting(false);
    }
  };

  const maxCatHours = Math.max(1, ...(summary?.byCategory.map((c) => c.totalHours) || [1]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Аналитика расписания и обмен iCalendar (.ics)
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Серверный расчёт нагрузки за ближайшие 30 дней, поиск накладок и стандарт RFC 5545.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshAnalytics()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
          Обновить расчёт
        </button>
      </div>

      {/* 4-column tabular KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Событий в периоде',
            value: summary ? String(summary.totalEvents) : '—',
            sub: summary ? `${summary.scheduledCount} запланировано` : 'Загрузка...',
          },
          {
            label: 'Часов занято',
            value: summary ? `${summary.totalHours} ч` : '—',
            sub: 'С учётом повторений',
          },
          {
            label: 'Выполнено',
            value: summary ? String(summary.completedCount) : '—',
            sub:
              summary && summary.totalEvents > 0
                ? `${Math.round((summary.completedCount / summary.totalEvents) * 100)}% от всех`
                : '0% от всех',
          },
          {
            label: 'Конфликты времени',
            value: summary ? String(summary.conflictCount) : '—',
            sub:
              summary && summary.conflictCount > 0
                ? 'Обнаружены пересечения'
                : 'Пересечений нет',
            alert: Boolean(summary && summary.conflictCount > 0),
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div
              className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
                kpi.alert
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {kpi.value}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Category breakdown + Conflicts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Нагрузка по категориям (часы)
          </h3>
          {!summary || summary.byCategory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              Нет данных за выбранный период.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.byCategory.map((item) => {
                const palette = COLOR_PALETTE[item.color] || COLOR_PALETTE.slate;
                const pct = Math.max(6, Math.round((item.totalHours / maxCatHours) * 100));
                return (
                  <div key={item.categoryId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {item.categoryName}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {item.totalHours} ч · {item.eventCount} соб.
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full ${palette.swatch}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Пересечения в расписании
          </h3>
          {!summary || summary.conflicts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              Все события в ближайшие 30 дней разведены по времени без накладок.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {summary.conflicts.slice(0, 6).map((c, idx) => (
                <div key={`${c.firstEventId}-${c.secondEventId}-${idx}`} className="py-3 first:pt-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                      <div className="text-xs space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.firstTitle} / {c.secondTitle}
                        </div>
                        <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatFullDateRu(c.overlapStartIso)} · {formatTimeRu(c.overlapStartIso)}–
                          {formatTimeRu(c.overlapEndIso)} ({c.overlapMinutes} мин)
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJumpToDate(new Date(c.overlapStartIso))}
                      className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
                    >
                      Перейти
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* iCalendar RFC 5545 Export & Import */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Экспорт календаря в iCalendar (.ics)
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Формирует стандартный файл RFC 5545 со всеми событиями ({events.length}), правилами
              повторения RRULE и напоминаниями VALARM. Файл открывается в Google Calendar, Apple
              Calendar и Outlook.
            </p>
          </div>
          <div>
            <button
              type="button"
              disabled={exporting || events.length === 0}
              onClick={handleExport}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Формирование файла...' : 'Скачать calendar-export.ics'}
            </button>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Импорт событий из .ics
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Разбирает блоки VEVENT, RRULE и VALARM на бэкенде.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIcsText(SAMPLE_ICS);
                setImportFeedback(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              Вставить пример
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ics-file-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Файл .ics
              </label>
              <input
                id="ics-file-input"
                type="file"
                accept=".ics,text/calendar"
                onChange={handleFileChange}
                className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 dark:file:border-slate-700 file:text-xs file:font-medium file:bg-slate-50 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="ics-cat-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Категория для импорта
              </label>
              <select
                id="ics-cat-select"
                value={targetCategoryId}
                onChange={(e) => setTargetCategoryId(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ics-textarea" className="sr-only">
              Содержимое файла .ics
            </label>
            <textarea
              id="ics-textarea"
              rows={4}
              value={icsText}
              onChange={(e) => setIcsText(e.target.value)}
              placeholder="BEGIN:VCALENDAR..."
              className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {importFeedback && (
            <div
              role="status"
              className={`px-3 py-2 text-xs rounded-lg border ${
                importFeedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                  : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950/50 dark:border-red-900 dark:text-red-300'
              }`}
            >
              {importFeedback.text}
            </div>
          )}

          <button
            type="button"
            disabled={importing}
            onClick={handleImport}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-700 dark:hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            {importing ? 'Импорт...' : 'Импортировать события'}
          </button>
        </section>
      </div>
    </div>
  );
}
