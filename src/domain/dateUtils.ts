export const WEEKDAYS_SHORT_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export const MONTHS_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;

export const MONTHS_GENITIVE_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function toLocalDateInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function fromLocalDateTimeInput(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

export function getMondayOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(d, diff);
}

export function getMonthGridDays(year: number, monthIndex: number): Date[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const gridStart = getMondayOfWeek(firstOfMonth);
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    days.push(addDays(gridStart, i));
  }
  return days;
}

export function getWeekDays(anchorDate: Date): Date[] {
  const monday = getMondayOfWeek(anchorDate);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatTimeRu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatShortDateRu(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS_GENITIVE_RU[d.getMonth()]}`;
}

export function formatFullDateRu(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS_GENITIVE_RU[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTimeRu(iso: string): string {
  return `${formatShortDateRu(iso)}, ${formatTimeRu(iso)}`;
}

export function formatMonthYearRu(date: Date): string {
  return `${MONTHS_RU[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatRelativeCountdownRu(triggerIso: string, nowMs: number = Date.now()): {
  label: string;
  isOverdue: boolean;
  isSoon: boolean;
} {
  const targetMs = new Date(triggerIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { label: 'Некорректная дата', isOverdue: false, isSoon: false };
  }
  const diffMin = Math.round((targetMs - nowMs) / 60000);
  if (diffMin < 0) {
    const abs = Math.abs(diffMin);
    if (abs < 60) return { label: `Просрочено на ${abs} мин`, isOverdue: true, isSoon: false };
    const hours = Math.floor(abs / 60);
    if (hours < 24) return { label: `Просрочено на ${hours} ч`, isOverdue: true, isSoon: false };
    const days = Math.floor(hours / 24);
    return { label: `Просрочено на ${days} дн`, isOverdue: true, isSoon: false };
  }
  if (diffMin === 0) return { label: 'Сейчас', isOverdue: false, isSoon: true };
  if (diffMin < 60) return { label: `Через ${diffMin} мин`, isOverdue: false, isSoon: diffMin <= 30 };
  const hours = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (hours < 24) {
    return {
      label: remMin > 0 ? `Через ${hours} ч ${remMin} мин` : `Через ${hours} ч`,
      isOverdue: false,
      isSoon: hours <= 2,
    };
  }
  const days = Math.floor(hours / 24);
  return { label: `Через ${days} дн`, isOverdue: false, isSoon: false };
}

export function formatOffsetLabelRu(minutes: number): string {
  if (minutes === 0) return 'в момент начала';
  if (minutes < 60) return `за ${minutes} мин`;
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return `за ${days} дн`;
  }
  const hours = Math.round(minutes / 60);
  return `за ${hours} ч`;
}
