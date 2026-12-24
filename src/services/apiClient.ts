import type {
  CalendarEvent,
  Category,
  CategoryColor,
  EventDraft,
  Reminder,
  ReminderDraft,
  WorkloadSummary,
} from '../domain/types';

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let message = `Ошибка сервера (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const localApi = {
  bootstrap(): Promise<{ categories: Category[]; events: CalendarEvent[]; reminders: Reminder[] }> {
    return apiJson('/api/bootstrap');
  },
  createCategory(name: string, color: CategoryColor): Promise<{ category: Category }> {
    return apiJson('/api/categories', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    });
  },
  updateCategory(id: string, patch: { name?: string; color?: CategoryColor }): Promise<{ category: Category }> {
    return apiJson(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  deleteCategory(id: string): Promise<{ deletedId: string }> {
    return apiJson(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  createEvent(draft: EventDraft): Promise<{ event: CalendarEvent; reminders: Reminder[] }> {
    return apiJson('/api/events', {
      method: 'POST',
      body: JSON.stringify(draft),
    });
  },
  updateEvent(
    id: string,
    patch: Partial<EventDraft>,
  ): Promise<{ event: CalendarEvent; reminders: Reminder[] }> {
    return apiJson(`/api/events/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  deleteEvent(id: string): Promise<{ deletedId: string }> {
    return apiJson(`/api/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  createReminder(draft: ReminderDraft): Promise<{ reminder: Reminder }> {
    return apiJson('/api/reminders', {
      method: 'POST',
      body: JSON.stringify(draft),
    });
  },
  updateReminder(
    id: string,
    patch: Partial<Pick<Reminder, 'title' | 'notes' | 'triggerIso' | 'priority' | 'status' | 'snoozedUntilIso'>>,
  ): Promise<{ reminder: Reminder }> {
    return apiJson(`/api/reminders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  snoozeReminder(id: string, minutes: number): Promise<{ reminder: Reminder }> {
    return apiJson(`/api/reminders/${encodeURIComponent(id)}/snooze`, {
      method: 'POST',
      body: JSON.stringify({ minutes }),
    });
  },
  deleteReminder(id: string): Promise<{ deletedId: string }> {
    return apiJson(`/api/reminders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  async computeAnalytics(params: {
    rangeStartIso: string;
    rangeEndIso: string;
    events: CalendarEvent[];
    categories: Category[];
  }): Promise<WorkloadSummary> {
    const data = await apiJson<{ summary: WorkloadSummary }>('/api/analytics/summary', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return data.summary;
  },
  async exportIcs(events: CalendarEvent[], calendarName = 'Планировщик расписания'): Promise<string> {
    const res = await fetch('/api/ics/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events, calendarName }),
    });
    if (!res.ok) {
      throw new Error('Не удалось экспортировать календарь в .ics');
    }
    return res.text();
  },
  importIcs(params: {
    icsContent: string;
    defaultCategoryId: string;
    persist: boolean;
  }): Promise<{
    importedDrafts?: EventDraft[];
    events?: CalendarEvent[];
    reminders?: Reminder[];
    count: number;
  }> {
    return apiJson('/api/ics/import', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },
};
