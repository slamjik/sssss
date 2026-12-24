import type { User } from 'firebase/auth';
import {
  ArrowUpDown,
  Bell,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Cloud,
  FolderKanban,
  HardDrive,
  LogIn,
  LogOut,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatMonthYearRu,
  getMonthGridDays,
  isSameDay,
  toDateKey,
  WEEKDAYS_SHORT_RU,
} from '../domain/dateUtils';
import { COLOR_PALETTE, type AppSection, type Category } from '../domain/types';

interface SidebarProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  eventDateKeys: Set<string>;
  categories: Category[];
  visibleCategoryIds: Set<string>;
  onToggleCategory: (id: string) => void;
  onResetCategoryFilter: () => void;
  pendingReminderCount: number;
  overdueReminderCount: number;
  user: User | null;
  storageMode: 'local' | 'cloud';
  onSignIn: () => void;
  onSignOut: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  selectedDate,
  onSelectDate,
  eventDateKeys,
  categories,
  visibleCategoryIds,
  onToggleCategory,
  onResetCategoryFilter,
  pendingReminderCount,
  overdueReminderCount,
  user,
  storageMode,
  onSignIn,
  onSignOut,
  theme,
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [miniMonth, setMiniMonth] = useState(
    () => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1),
  );
  const today = useMemo(() => new Date(), []);

  const miniDays = useMemo(
    () => getMonthGridDays(miniMonth.getFullYear(), miniMonth.getMonth()),
    [miniMonth],
  );

  const navItems: {
    id: AppSection;
    label: string;
    icon: typeof CalendarIcon;
    count?: number;
    urgent?: boolean;
  }[] = [
    { id: 'calendar', label: 'Календарь', icon: CalendarIcon },
    {
      id: 'reminders',
      label: 'Напоминания',
      icon: Bell,
      count: pendingReminderCount,
      urgent: overdueReminderCount > 0,
    },
    { id: 'categories', label: 'Категории', icon: FolderKanban, count: categories.length },
    { id: 'exchange', label: 'Аналитика и .ics', icon: ArrowUpDown },
  ];

  const allSelected = visibleCategoryIds.size === categories.length;

  const content = (
    <aside className="flex flex-col h-full w-[272px] shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <a
          href="#calendar"
          onClick={(e) => {
            e.preventDefault();
            onSelectSection('calendar');
            onCloseMobile();
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          Календарь событий
        </a>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Закрыть боковое меню"
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Разделы приложения" className="px-3 pt-4 pb-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/70 dark:text-blue-200'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && item.count > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    item.urgent
                      ? 'text-red-600 dark:text-red-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Scrollable middle: Mini-calendar + Category filters */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-6 border-t border-slate-200 dark:border-slate-800">
        {/* Mini calendar */}
        <section aria-label="Мини-календарь">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {formatMonthYearRu(miniMonth)}
            </h2>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label="Предыдущий месяц в мини-календаре"
                onClick={() =>
                  setMiniMonth(new Date(miniMonth.getFullYear(), miniMonth.getMonth() - 1, 1))
                }
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Следующий месяц в мини-календаре"
                onClick={() =>
                  setMiniMonth(new Date(miniMonth.getFullYear(), miniMonth.getMonth() + 1, 1))
                }
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-y-1 text-center mb-1">
            {WEEKDAYS_SHORT_RU.map((d) => (
              <span
                key={d}
                className="text-[11px] font-medium text-slate-400 dark:text-slate-500"
              >
                {d}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-0.5 text-center">
            {miniDays.map((day) => {
              const inCurrentMonth = day.getMonth() === miniMonth.getMonth();
              const selected = isSameDay(day, selectedDate);
              const isToday = isSameDay(day, today);
              const hasEvent = eventDateKeys.has(toDateKey(day));
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => {
                    onSelectDate(day);
                    onSelectSection('calendar');
                    onCloseMobile();
                  }}
                  aria-label={`Выбрать ${day.getDate()}.${day.getMonth() + 1}.${day.getFullYear()}`}
                  className={`relative h-8 w-8 mx-auto flex items-center justify-center rounded-md text-xs font-mono tabular-nums transition-colors ${
                    selected
                      ? 'bg-blue-700 text-white font-semibold'
                      : isToday
                        ? 'bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950 dark:text-blue-300'
                        : inCurrentMonth
                          ? 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          : 'text-slate-400 hover:bg-slate-100 dark:text-slate-600 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className={hasEvent && !selected ? '-translate-y-0.5' : ''}>
                    {day.getDate()}
                  </span>
                  {hasEvent && !selected && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-blue-600 dark:bg-blue-400"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Category filters */}
        <section aria-label="Фильтр по категориям">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Категории</h2>
            {!allSelected && (
              <button
                type="button"
                onClick={onResetCategoryFilter}
                className="text-xs text-blue-700 hover:underline dark:text-blue-400"
              >
                Показать все
              </button>
            )}
          </div>
          <div className="space-y-1">
            {categories.map((cat) => {
              const checked = visibleCategoryIds.has(cat.id);
              const palette = COLOR_PALETTE[cat.color] || COLOR_PALETTE.slate;
              return (
                <label
                  key={cat.id}
                  className="flex items-center gap-2.5 px-2 py-1.5 rounded-md cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleCategory(cat.id)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-800"
                  />
                  <span
                    aria-hidden="true"
                    className={`w-2.5 h-2.5 rounded-xs shrink-0 ${palette.swatch}`}
                  />
                  <span className="text-sm text-slate-700 dark:text-slate-300 truncate">
                    {cat.name}
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      </div>

      {/* Account & Storage Mode Footer */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 space-y-2.5 shrink-0">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          {storageMode === 'cloud' ? (
            <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          ) : (
            <HardDrive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          )}
          <span className="truncate">
            {storageMode === 'cloud'
              ? `Облако · ${user?.email || 'Firebase'}`
              : 'SQLite · Локальный режим'}
          </span>
        </div>

        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Выйти из аккаунта
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            Войти через Google
          </button>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:flex h-full">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
