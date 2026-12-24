import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { buildEventReminders } from '../domain/recurrence';
import {
  SCHEMA_LIMITS,
  type CalendarEvent,
  type Category,
  type CategoryColor,
  type EventDraft,
  type Reminder,
  type ReminderDraft,
} from '../domain/types';
import { db, handleFirestoreError, OperationType } from './client';

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function generateFirestoreId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      await setDoc(ref, {
        uid: user.uid,
        displayName: (user.displayName || user.email || 'Пользователь').slice(
          0,
          SCHEMA_LIMITS.DISPLAY_NAME_MAX,
        ),
        email: (user.email || 'user@example.com').slice(0, SCHEMA_LIMITS.EMAIL_MAX),
        timezone: tz.slice(0, SCHEMA_LIMITS.TIMEZONE_MAX),
        defaultReminderMinutes: 15,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Seed default categories once on first sign-in
      const defaults: { id: string; name: string; color: CategoryColor }[] = [
        { id: 'cat_study', name: 'Учёба и курсовая', color: 'cobalt' },
        { id: 'cat_work', name: 'Разработка', color: 'emerald' },
        { id: 'cat_deadlines', name: 'Дедлайны', color: 'crimson' },
        { id: 'cat_personal', name: 'Личное', color: 'violet' },
        { id: 'cat_meetings', name: 'Встречи', color: 'amber' },
      ];
      const batch = writeBatch(db);
      for (const item of defaults) {
        batch.set(doc(db, 'users', user.uid, 'categories', item.id), {
          ownerId: user.uid,
          name: item.name,
          color: item.color,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserCalendar(
  uid: string,
  callbacks: {
    onCategories: (categories: Category[]) => void;
    onEvents: (events: CalendarEvent[]) => void;
    onReminders: (reminders: Reminder[]) => void;
    onError: (err: Error) => void;
  },
): Unsubscribe {
  const catsPath = `users/${uid}/categories`;
  const eventsPath = `users/${uid}/events`;
  const remindersPath = `users/${uid}/reminders`;

  const unsubCats = onSnapshot(
    query(collection(db, catsPath), where('ownerId', '==', uid), limit(50)),
    (snap) => {
      const items: Category[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          name: String(data.name || ''),
          color: data.color as CategoryColor,
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      callbacks.onCategories(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, catsPath);
      } catch (wrapped) {
        callbacks.onError(wrapped as Error);
      }
    },
  );

  const unsubEvents = onSnapshot(
    query(collection(db, eventsPath), where('ownerId', '==', uid), limit(300)),
    (snap) => {
      const items: CalendarEvent[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          title: String(data.title || ''),
          description: String(data.description || ''),
          location: String(data.location || ''),
          categoryId: String(data.categoryId || 'cat_study'),
          startIso: String(data.startIso || ''),
          endIso: String(data.endIso || ''),
          allDay: Boolean(data.allDay),
          priority: data.priority as CalendarEvent['priority'],
          recurrenceFreq: data.recurrenceFreq as CalendarEvent['recurrenceFreq'],
          recurrenceInterval: Number(data.recurrenceInterval || 1),
          recurrenceUntil: String(data.recurrenceUntil || ''),
          reminderMinutes: Array.isArray(data.reminderMinutes)
            ? data.reminderMinutes.map(Number).slice(0, 5)
            : [],
          status: data.status as CalendarEvent['status'],
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      callbacks.onEvents(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, eventsPath);
      } catch (wrapped) {
        callbacks.onError(wrapped as Error);
      }
    },
  );

  const unsubReminders = onSnapshot(
    query(collection(db, remindersPath), where('ownerId', '==', uid), limit(300)),
    (snap) => {
      const items: Reminder[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          eventId: String(data.eventId || ''),
          title: String(data.title || ''),
          notes: String(data.notes || ''),
          triggerIso: String(data.triggerIso || ''),
          priority: data.priority as Reminder['priority'],
          status: data.status as Reminder['status'],
          snoozedUntilIso: String(data.snoozedUntilIso || ''),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      callbacks.onReminders(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, remindersPath);
      } catch (wrapped) {
        callbacks.onError(wrapped as Error);
      }
    },
  );

  return () => {
    unsubCats();
    unsubEvents();
    unsubReminders();
  };
}

export async function createFirestoreCategory(
  uid: string,
  name: string,
  color: CategoryColor,
): Promise<string> {
  const id = generateFirestoreId('cat');
  const path = `users/${uid}/categories/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'categories', id), {
      ownerId: uid,
      name: name.trim().slice(0, SCHEMA_LIMITS.CATEGORY_NAME_MAX),
      color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFirestoreCategory(
  uid: string,
  id: string,
  patch: { name?: string; color?: CategoryColor },
): Promise<void> {
  const path = `users/${uid}/categories/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) {
      payload.name = patch.name.trim().slice(0, SCHEMA_LIMITS.CATEGORY_NAME_MAX);
    }
    if (patch.color !== undefined) {
      payload.color = patch.color;
    }
    await updateDoc(doc(db, 'users', uid, 'categories', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreCategory(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/categories/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'categories', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFirestoreEvent(uid: string, draft: EventDraft): Promise<string> {
  const id = generateFirestoreId('evt');
  const path = `users/${uid}/events/${id}`;
  try {
    const batch = writeBatch(db);
    const sanitized = {
      ownerId: uid,
      title: draft.title.trim().slice(0, SCHEMA_LIMITS.TITLE_MAX),
      description: draft.description.slice(0, SCHEMA_LIMITS.DESCRIPTION_MAX),
      location: draft.location.slice(0, SCHEMA_LIMITS.LOCATION_MAX),
      categoryId: draft.categoryId,
      startIso: draft.startIso.slice(0, SCHEMA_LIMITS.ISO_MAX),
      endIso: draft.endIso.slice(0, SCHEMA_LIMITS.ISO_MAX),
      allDay: Boolean(draft.allDay),
      priority: draft.priority,
      recurrenceFreq: draft.recurrenceFreq,
      recurrenceInterval: Math.max(1, Math.min(365, Math.round(draft.recurrenceInterval || 1))),
      recurrenceUntil: draft.recurrenceUntil.slice(0, SCHEMA_LIMITS.ISO_MAX),
      reminderMinutes: draft.reminderMinutes.slice(0, SCHEMA_LIMITS.REMINDER_OFFSETS_MAX).map(Math.round),
      status: draft.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'users', uid, 'events', id), sanitized);

    const tempEvent: CalendarEvent = {
      ...sanitized,
      id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    for (const rem of buildEventReminders(tempEvent)) {
      const remId = generateFirestoreId('rem');
      batch.set(doc(db, 'users', uid, 'reminders', remId), {
        ownerId: uid,
        eventId: id,
        title: rem.title.slice(0, SCHEMA_LIMITS.TITLE_MAX),
        notes: rem.notes.slice(0, SCHEMA_LIMITS.NOTES_MAX),
        triggerIso: rem.triggerIso.slice(0, SCHEMA_LIMITS.ISO_MAX),
        priority: rem.priority,
        status: 'pending',
        snoozedUntilIso: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFirestoreEvent(
  uid: string,
  id: string,
  patch: Partial<EventDraft>,
): Promise<void> {
  const path = `users/${uid}/events/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, SCHEMA_LIMITS.TITLE_MAX);
    if (patch.description !== undefined) payload.description = patch.description.slice(0, SCHEMA_LIMITS.DESCRIPTION_MAX);
    if (patch.location !== undefined) payload.location = patch.location.slice(0, SCHEMA_LIMITS.LOCATION_MAX);
    if (patch.categoryId !== undefined) payload.categoryId = patch.categoryId;
    if (patch.startIso !== undefined) payload.startIso = patch.startIso.slice(0, SCHEMA_LIMITS.ISO_MAX);
    if (patch.endIso !== undefined) payload.endIso = patch.endIso.slice(0, SCHEMA_LIMITS.ISO_MAX);
    if (patch.allDay !== undefined) payload.allDay = Boolean(patch.allDay);
    if (patch.priority !== undefined) payload.priority = patch.priority;
    if (patch.recurrenceFreq !== undefined) payload.recurrenceFreq = patch.recurrenceFreq;
    if (patch.recurrenceInterval !== undefined) {
      payload.recurrenceInterval = Math.max(1, Math.min(365, Math.round(patch.recurrenceInterval)));
    }
    if (patch.recurrenceUntil !== undefined) {
      payload.recurrenceUntil = patch.recurrenceUntil.slice(0, SCHEMA_LIMITS.ISO_MAX);
    }
    if (patch.reminderMinutes !== undefined) {
      payload.reminderMinutes = patch.reminderMinutes.slice(0, SCHEMA_LIMITS.REMINDER_OFFSETS_MAX).map(Math.round);
    }
    if (patch.status !== undefined) payload.status = patch.status;

    await updateDoc(doc(db, 'users', uid, 'events', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreEvent(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/events/${id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'events', id));
    const linkedSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'reminders'),
        where('ownerId', '==', uid),
        where('eventId', '==', id),
        limit(20),
      ),
    );
    for (const rDoc of linkedSnap.docs) {
      batch.delete(rDoc.ref);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFirestoreReminder(uid: string, draft: ReminderDraft): Promise<string> {
  const id = generateFirestoreId('rem');
  const path = `users/${uid}/reminders/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'reminders', id), {
      ownerId: uid,
      eventId: draft.eventId.slice(0, SCHEMA_LIMITS.ID_MAX),
      title: draft.title.trim().slice(0, SCHEMA_LIMITS.TITLE_MAX),
      notes: draft.notes.slice(0, SCHEMA_LIMITS.NOTES_MAX),
      triggerIso: draft.triggerIso.slice(0, SCHEMA_LIMITS.ISO_MAX),
      priority: draft.priority,
      status: 'pending',
      snoozedUntilIso: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function completeFirestoreReminder(
  uid: string,
  id: string,
  status: 'done' | 'dismissed',
): Promise<void> {
  const path = `users/${uid}/reminders/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'reminders', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function snoozeFirestoreReminder(
  uid: string,
  id: string,
  nextTriggerIso: string,
): Promise<void> {
  const path = `users/${uid}/reminders/${id}`;
  try {
    const iso = nextTriggerIso.slice(0, SCHEMA_LIMITS.ISO_MAX);
    await updateDoc(doc(db, 'users', uid, 'reminders', id), {
      status: 'snoozed',
      triggerIso: iso,
      snoozedUntilIso: iso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreReminder(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/reminders/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'reminders', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
