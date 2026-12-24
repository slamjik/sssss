import {
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  Menu,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CalendarViews } from './components/CalendarViews';
import { CategoriesView } from './components/CategoriesView';
import { EventDetailModal } from './components/EventDetailModal';
import { EventModal } from './components/EventModal';
import { ExchangeAnalyticsView } from './components/ExchangeAnalyticsView';
import { RemindersView } from './components/RemindersView';
import { Sidebar } from './components/Sidebar';
import {
  addDays,
  endOfDay,
  formatFullDateRu,
  formatMonthYearRu,
  getWeekDays,
  startOfDay,
  toDateKey,
} from './domain/dateUtils';
import { expandEventsInRange } from './domain/recurrence';
import type {
  AppSection,
  CalendarEvent,
  CalendarViewMode,
  Category,
  EventDraft,
  ExpandedEventInstance,
} from './domain/types';
import { useCalendarData } from './hooks/useCalendarData';

export default function App() {
  const {
    user,
    storageMode,
    loading,
    error,
    categories,
    events,
    reminders,
    toasts,
    firingReminders,
    theme,
    toggleTheme,
    dismissToast,
    dismissFiringBanner,
    signInWithGoogle,
    signOutUser,
    createEvent,
    updateEvent,
    deleteEvent,
    createCategory,
    updateCategory,
    deleteCategory,
    createReminder,
    completeReminder,
    snoozeReminder,
    deleteReminder,
    importIcsContent,
  } = useCalendarData();

  const [activeSection, setActiveSection] = useState<AppSection>('calendar');
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCategoryIds, setVisibleCategoryIds] = useState<Set<string>>(() => new Set());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals state
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<Date>(() => new Date());
  const [modalDefaultHour, setModalDefaultHour] = useState<number | undefined>(undefined);
  const [selectedInstance, setSelectedInstance] = useState<ExpandedEventInstance | null>(null);

  // Sync visible categories whenever categories list loads or grows
  useEffect(() => {
    setVisibleCategoryIds((prev) => {
      if (prev.size === 0) {
        return new Set(categories.map((c) => c.id));
      }
      const next = new Set(prev);
      for (const c of categories) {
        if (!prev.has(c.id)) next.add(c.id);
      }
      return next;
    });
  }, [categories]);

  const categoriesById = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const toggleCategoryFilter = (id: string) => {
    setVisibleCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resetCategoryFilter = () => {
    setVisibleCategoryIds(new Set(categories.map((c) => c.id)));
  };

  // Compute range for recurrence expansion depending on active view
  const expandedRange = useMemo(() => {
    if (viewMode === 'month') {
      const start = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
      const end = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0);
      return {
        start: startOfDay(addDays(start, -7)),
        end: endOfDay(addDays(end, 14)),
      };
    }
    if (viewMode === 'week') {
      const week = getWeekDays(selectedDate);
      return { start: startOfDay(week[0]), end: endOfDay(week[6]) };
    }
    if (viewMode === 'day') {
      return { start: startOfDay(selectedDate), end: endOfDay(selectedDate) };
    }
    // agenda: next 45 days from selectedDate - 3 days
    return {
      start: startOfDay(addDays(selectedDate, -3)),
      end: endOfDay(addDays(selectedDate, 45)),
    };
  }, [viewMode, selectedDate]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (visibleCategoryIds.size > 0 && !visibleCategoryIds.has(ev.categoryId)) {
        return false;
      }
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q)
      );
    });
  }, [events, visibleCategoryIds, searchQuery]);

  const expandedInstances = useMemo(
    () => expandEventsInRange(filteredEvents, expandedRange.start, expandedRange.end),
    [filteredEvents, expandedRange],
  );

  // Mini-calendar event indicator date keys (wide window around selectedDate)
  const eventDateKeys = useMemo(() => {
    const start = addDays(selectedDate, -45);
    const end = addDays(selectedDate, 75);
    const wide = expandEventsInRange(events, start, end);
    const set = new Set<string>();
    for (const inst of wide) {
      set.add(toDateKey(new Date(inst.occurrenceStartIso)));
    }
    return set;
  }, [events, selectedDate]);

  const { pendingReminderCount, overdueReminderCount } = useMemo(() => {
    const now = Date.now();
    let pending = 0;
    let overdue = 0;
    for (const r of reminders) {
      if (r.status === 'pending' || r.status === 'snoozed') {
        pending += 1;
        if (new Date(r.triggerIso).getTime() < now) overdue += 1;
      }
    }
    return { pendingReminderCount: pending, overdueReminderCount: overdue };
  }, [reminders]);

  const handleShiftPeriod = (direction: -1 | 1) => {
    setSelectedDate((prev) => {
      if (viewMode === 'month') {
        return new Date(prev.getFullYear(), prev.getMonth() + direction, 1);
      }
      if (viewMode === 'week') {
        return addDays(prev, direction * 7);
      }
      if (viewMode === 'day') {
        return addDays(prev, direction);
      }
      return addDays(prev, direction * 14);
    });
  };

  const openCreateModal = (date: Date = selectedDate, hour?: number) => {
    setEditingEvent(null);
    setModalDefaultDate(date);
    setModalDefaultHour(hour);
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (draft: EventDraft, editingId?: string) => {
    if (editingId) {
      await updateEvent(editingId, draft);
    } else {
      await createEvent(draft);
    }
  };

  const headerTitle = useMemo(() => {
    if (activeSection === 'reminders') return 'Напоминания';
    if (activeSection === 'categories') return 'Категории';
    if (activeSection === 'exchange') return 'Аналитика и .ics';
    if (viewMode === 'day') return formatFullDateRu(selectedDate);
    return formatMonthYearRu(selectedDate);
  }, [activeSection, viewMode, selectedDate]);

  return (
    <div className="h-screen flex overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        eventDateKeys={eventDateKeys}
        categories={categories}
        visibleCategoryIds={visibleCategoryIds}
        onToggleCategory={toggleCategoryFilter}
        onResetCategoryFilter={resetCategoryFilter}
        pendingReminderCount={pendingReminderCount}
        overdueReminderCount={overdueReminderCount}
        user={user}
        storageMode={storageMode}
        onSignIn={signInWithGoogle}
        onSignOut={signOutUser}
        theme={theme}
        onToggleTheme={toggleTheme}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top Workspace Header */}
        <header className="h-16 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          {/* Left: Mobile menu + Title + Date Navigation */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Открыть навигацию"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {headerTitle}
            </h1>

            {activeSection === 'calendar' && (
              <div className="hidden sm:flex items-center gap-1 ml-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedDate(new Date())}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  Сегодня
                </button>
                <button
                  type="button"
                  onClick={() => handleShiftPeriod(-1)}
                  aria-label="Предыдущий период"
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleShiftPeriod(1)}
                  aria-label="Следующий период"
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Right: Search + Primary CTA */}
          <div className="flex items-center gap-3 shrink-0">
            {activeSection === 'calendar' && (
              <div className="hidden md:flex items-center relative w-56 lg:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                <label htmlFor="calendar-search-input" className="sr-only">
                  Поиск событий
                </label>
                <input
                  id="calendar-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск событий..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => openCreateModal(selectedDate)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Новое событие
            </button>
          </div>
        </header>

        {/* Live Firing Reminders Banner */}
        {firingReminders.length > 0 && (
          <div
            role="alert"
            className="px-4 sm:px-6 py-2.5 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BellRing className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
              <span className="text-xs sm:text-sm font-medium text-amber-950 dark:text-amber-100 truncate">
                Напоминание: {firingReminders[0].title}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void completeReminder(firingReminders[0].id, 'done')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-white border border-emerald-300 rounded-md hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-300 dark:border-emerald-700 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                Готово
              </button>
              <button
                type="button"
                onClick={() => void snoozeReminder(firingReminders[0].id, 15)}
                className="px-2.5 py-1 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100 dark:bg-slate-900 dark:text-amber-200 dark:border-amber-700 whitespace-nowrap"
              >
                Отложить 15 мин
              </button>
              <button
                type="button"
                onClick={() => dismissFiringBanner(firingReminders[0].id)}
                aria-label="Скрыть уведомление"
                className="p-1 text-amber-800 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/60 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {error && (
            <div
              role="alert"
              className="mb-4 p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl dark:bg-red-950/50 dark:text-red-300 dark:border-red-900"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="space-y-4" aria-busy="true" aria-label="Загрузка календаря">
              <div className="h-10 w-64 bg-slate-200 dark:bg-slate-800 rounded-lg animate-pulse" />
              <div className="h-[520px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
            </div>
          ) : activeSection === 'calendar' ? (
            <div className="flex flex-col h-full space-y-4">
              {/* Calendar Workspace Toolbar: View Switcher + Mobile Nav & Search */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="tablist"
                    aria-label="Режим отображения календаря"
                    className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {(
                      [
                        { id: 'month', label: 'Месяц' },
                        { id: 'week', label: 'Неделя' },
                        { id: 'day', label: 'День' },
                        { id: 'agenda', label: 'Повестка' },
                      ] as { id: CalendarViewMode; label: string }[]
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={viewMode === tab.id}
                        onClick={() => setViewMode(tab.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          viewMode === tab.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Compact mobile date controls */}
                  <div className="flex sm:hidden items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedDate(new Date())}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 whitespace-nowrap"
                    >
                      Сегодня
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShiftPeriod(-1)}
                      aria-label="Назад по календарю"
                      className="p-1.5 rounded-lg text-slate-600 bg-white border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShiftPeriod(1)}
                      aria-label="Вперёд по календарю"
                      className="p-1.5 rounded-lg text-slate-600 bg-white border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">
                    Показано событий: {expandedInstances.length}
                  </span>
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
                    >
                      Сбросить поиск
                    </button>
                  )}
                </div>
              </div>

              {/* Compact search bar on narrow viewports */}
              <div className="md:hidden relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="calendar-search-mobile" className="sr-only">
                  Поиск событий (мобильный)
                </label>
                <input
                  id="calendar-search-mobile"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск событий..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex-1 min-h-[540px]">
                <CalendarViews
                  viewMode={viewMode}
                  selectedDate={selectedDate}
                  instances={expandedInstances}
                  categoriesById={categoriesById}
                  onSelectDate={setSelectedDate}
                  onChangeView={setViewMode}
                  onSelectEvent={setSelectedInstance}
                  onCreateAt={openCreateModal}
                />
              </div>
            </div>
          ) : activeSection === 'reminders' ? (
            <RemindersView
              reminders={reminders}
              onCreateReminder={createReminder}
              onCompleteReminder={completeReminder}
              onSnoozeReminder={snoozeReminder}
              onDeleteReminder={deleteReminder}
            />
          ) : activeSection === 'categories' ? (
            <CategoriesView
              categories={categories}
              events={events}
              onCreateCategory={createCategory}
              onUpdateCategory={updateCategory}
              onDeleteCategory={deleteCategory}
            />
          ) : (
            <ExchangeAnalyticsView
              events={events}
              categories={categories}
              onImportIcs={importIcsContent}
              onJumpToDate={(date) => {
                setSelectedDate(date);
                setViewMode('day');
                setActiveSection('calendar');
              }}
            />
          )}
        </main>
      </div>

      {/* Create / Edit Event Modal */}
      <EventModal
        open={eventModalOpen}
        editingEvent={editingEvent}
        defaultDate={modalDefaultDate}
        defaultHour={modalDefaultHour}
        categories={categories}
        onClose={() => setEventModalOpen(false)}
        onSubmit={handleSaveEvent}
      />

      {/* Event Detail Modal */}
      <EventDetailModal
        instance={selectedInstance}
        category={selectedInstance ? categoriesById.get(selectedInstance.categoryId) : undefined}
        onClose={() => setSelectedInstance(null)}
        onEdit={(ev) => {
          setSelectedInstance(null);
          setEditingEvent(ev);
          setEventModalOpen(true);
        }}
        onMarkCompleted={async (ev) => {
          await updateEvent(ev.id, { status: 'completed' });
          setSelectedInstance(null);
        }}
        onDelete={async (ev) => {
          await deleteEvent(ev.id);
          setSelectedInstance(null);
        }}
      />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-md ${
                t.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950 dark:border-red-800 dark:text-red-200'
                  : t.tone === 'success'
                    ? 'bg-slate-900 border-slate-800 text-white dark:bg-slate-100 dark:border-slate-200 dark:text-slate-900'
                    : 'bg-white border-slate-200 text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
              }`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Закрыть уведомление"
                className="opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
