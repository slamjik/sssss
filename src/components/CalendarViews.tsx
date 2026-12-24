import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Repeat,
} from 'lucide-react';
import { useMemo } from 'react';
import { layoutOverlappingEvents } from '../domain/conflicts';
import {
  formatFullDateRu,
  formatShortDateRu,
  formatTimeRu,
  getMonthGridDays,
  getWeekDays,
  isSameDay,
  pad2,
  toDateKey,
  WEEKDAYS_SHORT_RU,
} from '../domain/dateUtils';
import {
  COLOR_PALETTE,
  PRIORITY_LABELS,
  RECURRENCE_LABELS,
  type CalendarViewMode,
  type Category,
  type ExpandedEventInstance,
} from '../domain/types';

interface CalendarViewsProps {
  viewMode: CalendarViewMode;
  selectedDate: Date;
  instances: ExpandedEventInstance[];
  categoriesById: Map<string, Category>;
  onSelectDate: (date: Date) => void;
  onChangeView: (mode: CalendarViewMode) => void;
  onSelectEvent: (instance: ExpandedEventInstance) => void;
  onCreateAt: (date: Date, hour?: number) => void;
}

const HOURS = Array.from({ length: 17 }, (_, i) => i + 7); // 07:00 .. 23:00
const HOUR_HEIGHT = 56;

export function CalendarViews({
  viewMode,
  selectedDate,
  instances,
  categoriesById,
  onSelectDate,
  onChangeView,
  onSelectEvent,
  onCreateAt,
}: CalendarViewsProps) {
  const today = useMemo(() => new Date(), []);

  const instancesByDay = useMemo(() => {
    const map = new Map<string, ExpandedEventInstance[]>();
    for (const inst of instances) {
      const key = toDateKey(new Date(inst.occurrenceStartIso));
      const list = map.get(key) || [];
      list.push(inst);
      map.set(key, list);
    }
    return map;
  }, [instances]);

  if (viewMode === 'month') {
    const days = getMonthGridDays(selectedDate.getFullYear(), selectedDate.getMonth());
    return (
      <div className="flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90">
          {WEEKDAYS_SHORT_RU.map((dayName, idx) => (
            <div
              key={dayName}
              className={`py-2.5 px-3 text-xs font-semibold ${
                idx >= 5
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {dayName}
            </div>
          ))}
        </div>

        <div className="flex-1 grid grid-cols-7 grid-rows-6 divide-x divide-y divide-slate-200 dark:divide-slate-800 overflow-y-auto min-h-[560px]">
          {days.map((day) => {
            const key = toDateKey(day);
            const dayEvents = instancesByDay.get(key) || [];
            const inMonth = day.getMonth() === selectedDate.getMonth();
            const isToday = isSameDay(day, today);
            const isSelected = isSameDay(day, selectedDate);
            const visible = dayEvents.slice(0, 3);
            const overflow = dayEvents.length - visible.length;

            return (
              <div
                key={key}
                className={`flex flex-col p-1.5 min-h-[112px] transition-colors ${
                  inMonth
                    ? 'bg-white dark:bg-slate-900'
                    : 'bg-slate-50/70 dark:bg-slate-950/60'
                } ${isSelected ? 'ring-1 ring-inset ring-blue-600/40' : ''}`}
              >
                <div className="flex items-center justify-between mb-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDate(day);
                      onChangeView('day');
                    }}
                    aria-label={`Открыть день ${formatFullDateRu(day)}`}
                    className={`h-6 min-w-6 px-1.5 inline-flex items-center justify-center rounded-md text-xs font-mono tabular-nums transition-colors ${
                      isToday
                        ? 'bg-blue-700 text-white font-semibold'
                        : inMonth
                          ? 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                          : 'text-slate-400 hover:bg-slate-100 dark:text-slate-600 dark:hover:bg-slate-800'
                    }`}
                  >
                    {day.getDate()}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateAt(day)}
                    aria-label={`Добавить событие на ${formatShortDateRu(day)}`}
                    className="p-0.5 rounded text-slate-400 hover:text-blue-700 hover:bg-slate-100 dark:hover:text-blue-400 dark:hover:bg-slate-800 opacity-60 hover:opacity-100 transition-opacity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-0.5 flex-1 min-w-0">
                  {visible.map((inst) => {
                    const cat = categoriesById.get(inst.categoryId);
                    const palette = cat ? COLOR_PALETTE[cat.color] : COLOR_PALETTE.slate;
                    return (
                      <button
                        key={inst.instanceId}
                        type="button"
                        onClick={() => onSelectEvent(inst)}
                        className={`w-full flex items-center gap-1 px-1.5 py-0.5 rounded border text-left text-[11px] leading-tight transition-colors truncate ${palette.eventBg} ${palette.eventText} ${palette.eventBorder} ${
                          inst.status === 'completed' ? 'opacity-65 line-through' : ''
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-xs shrink-0 ${palette.dot}`}
                        />
                        {!inst.allDay && (
                          <span className="font-mono text-[10px] tabular-nums shrink-0 opacity-80">
                            {formatTimeRu(inst.occurrenceStartIso)}
                          </span>
                        )}
                        <span className="truncate font-medium">{inst.title}</span>
                      </button>
                    );
                  })}
                  {overflow > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDate(day);
                        onChangeView('day');
                      }}
                      className="w-full text-left px-1.5 py-0.5 text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      +{overflow} ещё
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (viewMode === 'week') {
    const weekDays = getWeekDays(selectedDate);
    const nowMinutes = today.getHours() * 60 + today.getMinutes();
    const nowOffsetPx = ((nowMinutes - 7 * 60) / 60) * HOUR_HEIGHT;

    return (
      <div className="flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Header row */}
        <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 shrink-0">
          <div className="p-2 text-[11px] font-mono text-slate-400 flex items-end justify-center">
            Время
          </div>
          {weekDays.map((day, idx) => {
            const isToday = isSameDay(day, today);
            return (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => {
                  onSelectDate(day);
                  onChangeView('day');
                }}
                className="py-2.5 px-2 border-l border-slate-200 dark:border-slate-800 text-center hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
              >
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {WEEKDAYS_SHORT_RU[idx]}
                </div>
                <div
                  className={`mt-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-sm font-mono tabular-nums font-semibold ${
                    isToday
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {day.getDate()}
                </div>
              </button>
            );
          })}
        </div>

        {/* All-day row */}
        <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 shrink-0">
          <div className="p-1.5 text-[11px] text-slate-400 text-center self-center">День</div>
          {weekDays.map((day) => {
            const key = toDateKey(day);
            const allDayItems = (instancesByDay.get(key) || []).filter((i) => i.allDay);
            return (
              <div
                key={key}
                className="p-1 border-l border-slate-200 dark:border-slate-800 space-y-1 min-h-[28px]"
              >
                {allDayItems.map((inst) => {
                  const cat = categoriesById.get(inst.categoryId);
                  const palette = cat ? COLOR_PALETTE[cat.color] : COLOR_PALETTE.slate;
                  return (
                    <button
                      key={inst.instanceId}
                      type="button"
                      onClick={() => onSelectEvent(inst)}
                      className={`w-full px-1.5 py-0.5 rounded text-[11px] font-medium border truncate text-left ${palette.eventBg} ${palette.eventText} ${palette.eventBorder}`}
                    >
                      {inst.title}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Hourly grid */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] relative">
            {/* Time gutter */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  style={{ height: `${HOUR_HEIGHT}px` }}
                  className="pr-2 pt-1 text-right text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500"
                >
                  {pad2(hour)}:00
                </div>
              ))}
            </div>

            {/* Day columns */}
            {weekDays.map((day) => {
              const key = toDateKey(day);
              const timedEvents = (instancesByDay.get(key) || []).filter((i) => !i.allDay);
              const isToday = isSameDay(day, today);

              return (
                <div
                  key={key}
                  className="relative border-l border-slate-200 dark:border-slate-800"
                >
                  {HOURS.map((hour) => (
                    <button
                      key={hour}
                      type="button"
                      onClick={() => onCreateAt(day, hour)}
                      aria-label={`Создать событие ${formatShortDateRu(day)} в ${pad2(hour)}:00`}
                      style={{ height: `${HOUR_HEIGHT}px` }}
                      className="block w-full border-b border-slate-100 dark:border-slate-800/70 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors"
                    />
                  ))}

                  {/* Current time hairline */}
                  {isToday && nowOffsetPx >= 0 && nowOffsetPx <= HOURS.length * HOUR_HEIGHT && (
                    <div
                      aria-hidden="true"
                      style={{ top: `${nowOffsetPx}px` }}
                      className="absolute inset-x-0 h-[1.5px] bg-red-600 pointer-events-none z-10"
                    />
                  )}

                  {/* Event blocks with side-by-side overlap layout */}
                  {layoutOverlappingEvents(timedEvents).map(({ instance: inst, colIndex, colCount }) => {
                    const start = new Date(inst.occurrenceStartIso);
                    const end = new Date(inst.occurrenceEndIso);
                    const startMin = start.getHours() * 60 + start.getMinutes();
                    const endMin = Math.max(startMin + 30, end.getHours() * 60 + end.getMinutes());
                    const top = ((startMin - 7 * 60) / 60) * HOUR_HEIGHT;
                    const height = Math.max(26, ((endMin - startMin) / 60) * HOUR_HEIGHT - 2);
                    if (top + height < 0 || top > HOURS.length * HOUR_HEIGHT) return null;

                    const cat = categoriesById.get(inst.categoryId);
                    const palette = cat ? COLOR_PALETTE[cat.color] : COLOR_PALETTE.slate;
                    const widthPct = 100 / colCount;
                    const leftPct = colIndex * widthPct;

                    return (
                      <button
                        key={inst.instanceId}
                        type="button"
                        onClick={() => onSelectEvent(inst)}
                        style={{
                          top: `${Math.max(0, top)}px`,
                          height: `${height}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                        }}
                        className={`absolute z-20 rounded-md border px-1.5 py-1 text-left overflow-hidden transition-shadow hover:shadow-sm hover:z-30 ${palette.eventBg} ${palette.eventText} ${palette.eventBorder}`}
                      >
                        <div className="text-[10px] font-mono tabular-nums opacity-80 leading-tight truncate">
                          {formatTimeRu(inst.occurrenceStartIso)}–{formatTimeRu(inst.occurrenceEndIso)}
                        </div>
                        <div className="text-[11px] font-semibold truncate leading-tight mt-0.5">
                          {inst.title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (viewMode === 'day') {
    const key = toDateKey(selectedDate);
    const dayEvents = instancesByDay.get(key) || [];
    const timedEvents = dayEvents.filter((i) => !i.allDay);
    const allDayEvents = dayEvents.filter((i) => i.allDay);

    return (
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-5 h-full min-h-[560px]">
        {/* Hourly schedule */}
        <div className="flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {formatFullDateRu(selectedDate)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Событий за день: <span className="font-mono tabular-nums">{dayEvents.length}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onCreateAt(selectedDate)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-950 rounded-lg transition-colors whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Добавить на день
            </button>
          </div>

          {allDayEvents.length > 0 && (
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Весь день</div>
              <div className="flex flex-wrap gap-2">
                {allDayEvents.map((inst) => {
                  const cat = categoriesById.get(inst.categoryId);
                  const palette = cat ? COLOR_PALETTE[cat.color] : COLOR_PALETTE.slate;
                  return (
                    <button
                      key={inst.instanceId}
                      type="button"
                      onClick={() => onSelectEvent(inst)}
                      className={`px-2.5 py-1 rounded-md border text-xs font-medium ${palette.eventBg} ${palette.eventText} ${palette.eventBorder}`}
                    >
                      {inst.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto">
            <div className="grid grid-cols-[64px_1fr] relative">
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    style={{ height: `${HOUR_HEIGHT}px` }}
                    className="pr-3 pt-1.5 text-right text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500"
                  >
                    {pad2(hour)}:00
                  </div>
                ))}
              </div>
              <div className="relative border-l border-slate-200 dark:border-slate-800">
                {HOURS.map((hour) => (
                  <button
                    key={hour}
                    type="button"
                    onClick={() => onCreateAt(selectedDate, hour)}
                    aria-label={`Создать событие в ${pad2(hour)}:00`}
                    style={{ height: `${HOUR_HEIGHT}px` }}
                    className="block w-full border-b border-slate-100 dark:border-slate-800/70 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors"
                  />
                ))}
                {layoutOverlappingEvents(timedEvents).map(({ instance: inst, colIndex, colCount }) => {
                  const start = new Date(inst.occurrenceStartIso);
                  const end = new Date(inst.occurrenceEndIso);
                  const startMin = start.getHours() * 60 + start.getMinutes();
                  const endMin = Math.max(startMin + 30, end.getHours() * 60 + end.getMinutes());
                  const top = ((startMin - 7 * 60) / 60) * HOUR_HEIGHT;
                  const height = Math.max(36, ((endMin - startMin) / 60) * HOUR_HEIGHT - 4);
                  if (top + height < 0 || top > HOURS.length * HOUR_HEIGHT) return null;

                  const cat = categoriesById.get(inst.categoryId);
                  const palette = cat ? COLOR_PALETTE[cat.color] : COLOR_PALETTE.slate;
                  const widthPct = 100 / colCount;
                  const leftPct = colIndex * widthPct;

                  return (
                    <button
                      key={inst.instanceId}
                      type="button"
                      onClick={() => onSelectEvent(inst)}
                      style={{
                        top: `${Math.max(0, top)}px`,
                        height: `${height}px`,
                        left: `calc(${leftPct}% + 4px)`,
                        width: `calc(${widthPct}% - 8px)`,
                      }}
                      className={`absolute z-20 rounded-lg border px-3 py-1.5 text-left overflow-hidden hover:shadow-sm hover:z-30 ${palette.eventBg} ${palette.eventText} ${palette.eventBorder}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">{inst.title}</span>
                        <span className="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
                          {formatTimeRu(inst.occurrenceStartIso)}–{formatTimeRu(inst.occurrenceEndIso)}
                        </span>
                      </div>
                      {inst.location && height >= 48 && (
                        <div className="text-[11px] opacity-80 truncate mt-0.5">{inst.location}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right detail summary for selected day */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
            Детали расписания дня
          </h3>
          {dayEvents.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                На {formatShortDateRu(selectedDate)} пока нет запланированных событий.
              </p>
              <button
                type="button"
                onClick={() => onCreateAt(selectedDate)}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                Создать событие
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 overflow-y-auto mt-1">
              {dayEvents.map((inst) => {
                const cat = categoriesById.get(inst.categoryId);
                const palette = cat ? COLOR_PALETTE[cat.color] : COLOR_PALETTE.slate;
                return (
                  <button
                    key={inst.instanceId}
                    type="button"
                    onClick={() => onSelectEvent(inst)}
                    className="w-full py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-2 -mx-2 transition-colors space-y-1"
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className={`w-2 h-2 rounded-xs shrink-0 ${palette.swatch}`} />
                      <span className="font-mono tabular-nums">
                        {inst.allDay
                          ? 'Весь день'
                          : `${formatTimeRu(inst.occurrenceStartIso)}–${formatTimeRu(inst.occurrenceEndIso)}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{cat?.name || 'Без категории'}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {inst.title}
                    </div>
                    {inst.location && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{inst.location}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Agenda view
  const grouped = Array.from(instancesByDay.entries()).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {grouped.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-3">
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">
            Нет событий по выбранным критериям
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Измените параметры поиска, включите категории или создайте новое событие.
          </p>
          <button
            type="button"
            onClick={() => onCreateAt(selectedDate)}
            className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            Новое событие
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {grouped.map(([dateKey, items]) => {
            const groupDate = new Date(`${dateKey}T12:00:00`);
            const isToday = isSameDay(groupDate, today);
            return (
              <section key={dateKey} className="p-5">
                <div className="flex items-baseline justify-between mb-3">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {formatFullDateRu(groupDate)}
                    {isToday && (
                      <span className="ml-2 text-xs font-medium text-blue-700 dark:text-blue-400">
                        · Сегодня
                      </span>
                    )}
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {items.length} соб.
                  </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {items.map((inst) => {
                    const cat = categoriesById.get(inst.categoryId);
                    const palette = cat ? COLOR_PALETTE[cat.color] : COLOR_PALETTE.slate;
                    return (
                      <button
                        key={inst.instanceId}
                        type="button"
                        onClick={() => onSelectEvent(inst)}
                        className="w-full py-3 px-2 -mx-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            aria-hidden="true"
                            className={`mt-1.5 w-2.5 h-2.5 rounded-xs shrink-0 ${palette.swatch}`}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-sm font-semibold text-slate-900 dark:text-slate-100 truncate ${
                                  inst.status === 'completed' ? 'line-through opacity-60' : ''
                                }`}
                              >
                                {inst.title}
                              </span>
                              {inst.status === 'completed' && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                              <span>{cat?.name || 'Без категории'}</span>
                              <span aria-hidden="true">·</span>
                              <span>Приоритет: {PRIORITY_LABELS[inst.priority]}</span>
                              {inst.location && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{inst.location}</span>
                                </>
                              )}
                              {inst.recurrenceFreq !== 'none' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Repeat className="w-3 h-3" />
                                    {RECURRENCE_LABELS[inst.recurrenceFreq]}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0 pl-5 sm:pl-0">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {inst.allDay
                            ? 'Весь день'
                            : `${formatTimeRu(inst.occurrenceStartIso)} — ${formatTimeRu(inst.occurrenceEndIso)}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
