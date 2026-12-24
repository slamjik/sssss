import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CalendarEvent,
  Category,
  CategoryColor,
  EventDraft,
  Reminder,
  ReminderDraft,
} from '../domain/types';
import { auth, googleProvider } from '../firebase/client';
import {
  completeFirestoreReminder,
  createFirestoreCategory,
  createFirestoreEvent,
  createFirestoreReminder,
  deleteFirestoreCategory,
  deleteFirestoreEvent,
  deleteFirestoreReminder,
  ensureUserProfile,
  snoozeFirestoreReminder,
  subscribeUserCalendar,
  updateFirestoreCategory,
  updateFirestoreEvent,
} from '../firebase/firestoreService';
import { localApi } from '../services/apiClient';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'neutral' | 'success' | 'error';
}

export function useCalendarData() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [storageMode, setStorageMode] = useState<'local' | 'cloud'>('local');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [firingReminders, setFiringReminders] = useState<Reminder[]>([]);
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('chronoplan-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('chronoplan-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setStorageMode(firebaseUser ? 'cloud' : 'local');
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load local backend data OR subscribe to Firestore
  useEffect(() => {
    if (!authReady) return;

    let cancelled = false;
    let unsubFirestore: (() => void) | null = null;

    async function init() {
      setLoading(true);
      setError(null);

      if (user) {
        try {
          await ensureUserProfile(user);
          if (cancelled) return;
          unsubFirestore = subscribeUserCalendar(user.uid, {
            onCategories: (cats) => {
              if (!cancelled) setCategories(cats);
            },
            onEvents: (evs) => {
              if (!cancelled) {
                setEvents(evs);
                setLoading(false);
              }
            },
            onReminders: (rems) => {
              if (!cancelled) setReminders(rems);
            },
            onError: (err) => {
              if (!cancelled) {
                setError(err.message);
                setLoading(false);
              }
            },
          });
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Ошибка подключения к облачной базе');
            setLoading(false);
          }
        }
      } else {
        try {
          const data = await localApi.bootstrap();
          if (cancelled) return;
          setCategories(data.categories);
          setEvents(data.events);
          setReminders(data.reminders);
          setLoading(false);
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Не удалось загрузить данные с сервера');
            setLoading(false);
          }
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
      if (unsubFirestore) unsubFirestore();
    };
  }, [authReady, user]);

  // Real-time reminder scheduler (checks every 15s for newly triggered reminders)
  useEffect(() => {
    const checkReminders = () => {
      const now = Date.now();
      const due = reminders.filter((r) => {
        if (r.status !== 'pending' && r.status !== 'snoozed') return false;
        const t = new Date(r.triggerIso).getTime();
        if (Number.isNaN(t)) return false;
        // Trigger reminders due within the last 10 minutes that haven't fired yet this session
        return t <= now && now - t <= 10 * 60_000 && !notifiedIdsRef.current.has(`${r.id}:${r.triggerIso}`);
      });

      if (due.length > 0) {
        for (const r of due) {
          notifiedIdsRef.current.add(`${r.id}:${r.triggerIso}`);
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification(`Напоминание: ${r.title}`, {
                body: r.notes || 'Время события наступило',
              });
            } catch {
              // Ignore browser notification restrictions inside iframes
            }
          }
        }
        setFiringReminders((prev) => {
          const existingIds = new Set(prev.map((x) => x.id));
          return [...prev, ...due.filter((d) => !existingIds.has(d.id))];
        });
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 15_000);
    return () => window.clearInterval(timer);
  }, [reminders]);

  const dismissFiringBanner = useCallback((id: string) => {
    setFiringReminders((prev) => prev.filter((r) => r.id !== id));
  }, []);

  // Auth actions
  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast('Вы вошли в облачный профиль Firebase', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось выполнить вход';
      pushToast(msg, 'error');
    }
  }, [pushToast]);

  const signOutUser = useCallback(async () => {
    try {
      await signOut(auth);
      pushToast('Переключено в локальный режим сервера', 'neutral');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Ошибка выхода', 'error');
    }
  }, [pushToast]);

  // CRUD operations
  const createEvent = useCallback(
    async (draft: EventDraft) => {
      if (user) {
        await createFirestoreEvent(user.uid, draft);
      } else {
        const res = await localApi.createEvent(draft);
        setEvents((prev) => [...prev, res.event]);
        if (res.reminders.length > 0) {
          setReminders((prev) => [...prev, ...res.reminders]);
        }
      }
      pushToast(`Событие «${draft.title.trim()}» создано`, 'success');
    },
    [user, pushToast],
  );

  const updateEvent = useCallback(
    async (id: string, patch: Partial<EventDraft>) => {
      if (user) {
        await updateFirestoreEvent(user.uid, id, patch);
      } else {
        const res = await localApi.updateEvent(id, patch);
        setEvents((prev) => prev.map((e) => (e.id === id ? res.event : e)));
        setReminders(res.reminders);
      }
      pushToast('Событие обновлено', 'success');
    },
    [user, pushToast],
  );

  const deleteEvent = useCallback(
    async (id: string) => {
      if (user) {
        await deleteFirestoreEvent(user.uid, id);
      } else {
        await localApi.deleteEvent(id);
        setEvents((prev) => prev.filter((e) => e.id !== id));
        setReminders((prev) => prev.filter((r) => r.eventId !== id));
      }
      pushToast('Событие удалено', 'neutral');
    },
    [user, pushToast],
  );

  const createCategory = useCallback(
    async (name: string, color: CategoryColor) => {
      if (user) {
        await createFirestoreCategory(user.uid, name, color);
      } else {
        const res = await localApi.createCategory(name, color);
        setCategories((prev) => [...prev, res.category]);
      }
      pushToast(`Категория «${name.trim()}» добавлена`, 'success');
    },
    [user, pushToast],
  );

  const updateCategory = useCallback(
    async (id: string, patch: { name?: string; color?: CategoryColor }) => {
      if (user) {
        await updateFirestoreCategory(user.uid, id, patch);
      } else {
        const res = await localApi.updateCategory(id, patch);
        setCategories((prev) => prev.map((c) => (c.id === id ? res.category : c)));
      }
      pushToast('Категория обновлена', 'success');
    },
    [user, pushToast],
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      if (categories.length <= 1) {
        pushToast('Должна остаться хотя бы одна категория', 'error');
        return;
      }
      if (user) {
        await deleteFirestoreCategory(user.uid, id);
      } else {
        await localApi.deleteCategory(id);
        const fallback = categories.find((c) => c.id !== id);
        setCategories((prev) => prev.filter((c) => c.id !== id));
        if (fallback) {
          setEvents((prev) =>
            prev.map((e) => (e.categoryId === id ? { ...e, categoryId: fallback.id } : e)),
          );
        }
      }
      pushToast('Категория удалена', 'neutral');
    },
    [user, categories, pushToast],
  );

  const createReminder = useCallback(
    async (draft: ReminderDraft) => {
      if (user) {
        await createFirestoreReminder(user.uid, draft);
      } else {
        const res = await localApi.createReminder(draft);
        setReminders((prev) => [...prev, res.reminder]);
      }
      pushToast('Напоминание добавлено', 'success');
    },
    [user, pushToast],
  );

  const completeReminder = useCallback(
    async (id: string, status: 'done' | 'dismissed' = 'done') => {
      if (user) {
        await completeFirestoreReminder(user.uid, id, status);
      } else {
        const res = await localApi.updateReminder(id, { status });
        setReminders((prev) => prev.map((r) => (r.id === id ? res.reminder : r)));
      }
      setFiringReminders((prev) => prev.filter((r) => r.id !== id));
      pushToast(status === 'done' ? 'Напоминание выполнено' : 'Напоминание отклонено', 'success');
    },
    [user, pushToast],
  );

  const snoozeReminder = useCallback(
    async (id: string, minutes: number) => {
      const target = reminders.find((r) => r.id === id);
      const baseMs = target ? Math.max(Date.now(), new Date(target.triggerIso).getTime()) : Date.now();
      const nextIso = new Date(baseMs + minutes * 60_000).toISOString();

      if (user) {
        await snoozeFirestoreReminder(user.uid, id, nextIso);
      } else {
        const res = await localApi.snoozeReminder(id, minutes);
        setReminders((prev) => prev.map((r) => (r.id === id ? res.reminder : r)));
      }
      setFiringReminders((prev) => prev.filter((r) => r.id !== id));
      const label = minutes >= 60 ? `${Math.round(minutes / 60)} ч` : `${minutes} мин`;
      pushToast(`Отложено на ${label}`, 'neutral');
    },
    [user, reminders, pushToast],
  );

  const deleteReminder = useCallback(
    async (id: string) => {
      if (user) {
        await deleteFirestoreReminder(user.uid, id);
      } else {
        await localApi.deleteReminder(id);
        setReminders((prev) => prev.filter((r) => r.id !== id));
      }
      setFiringReminders((prev) => prev.filter((r) => r.id !== id));
      pushToast('Напоминание удалено', 'neutral');
    },
    [user, pushToast],
  );

  const importIcsContent = useCallback(
    async (icsContent: string, defaultCategoryId: string): Promise<number> => {
      if (user) {
        const parsed = await localApi.importIcs({
          icsContent,
          defaultCategoryId,
          persist: false,
        });
        const drafts = parsed.importedDrafts || [];
        for (const d of drafts.slice(0, 50)) {
          await createFirestoreEvent(user.uid, d);
        }
        pushToast(`Импортировано событий в облако: ${drafts.length}`, 'success');
        return drafts.length;
      } else {
        const res = await localApi.importIcs({
          icsContent,
          defaultCategoryId,
          persist: true,
        });
        if (res.events) {
          setEvents((prev) => [...prev, ...res.events!]);
        }
        if (res.reminders) {
          setReminders((prev) => [...prev, ...res.reminders!]);
        }
        pushToast(`Импортировано событий: ${res.count}`, 'success');
        return res.count;
      }
    },
    [user, pushToast],
  );

  return {
    user,
    authReady,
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
    pushToast,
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
  };
}
