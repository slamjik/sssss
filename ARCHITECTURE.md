# Информационная система планирования расписания и напоминаний — Техническая архитектура (Курсовой проект)

## 1. Концепция и предметная область
Полнофункциональное веб-приложение для планирования личного и учебного расписания, управления повторяющимися событиями и контроля своевременных напоминаний.

### Ключевые пользовательские сценарии
- Просмотр расписания в 4 режимах: **Месяц**, **Неделя** (почасовая временная сетка), **День** (детализированный таймлайн) и **Повестка** (хронологическая лента).
- Создание, редактирование, завершение и удаление событий с поддержкой категорий, приоритетов, геолокации/аудитории, режима «Весь день» и правил повторения (ежедневно, еженедельно, ежемесячно, ежегодно с интервалом и датой окончания).
- Автоматическая и ручная система напоминаний: генерация напоминаний за N минут/часов/дней до события, самостоятельные напоминания, откладывание (**Snooze**: +15 мин, +1 час, завтра), отметка о выполнении и системные push-уведомления браузера (Web Notifications API + встроенные алерты).
- Обнаружение конфликтов расписания (пересекающихся интервалов времени) и расчёт статистики занятости.
- Двусторонний обмен данными в открытом стандарте **iCalendar (`.ics`, RFC 5545)** для совместимости с Google Calendar, Apple Calendar и Outlook.

---

## 2. Системная архитектура

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         FRONTEND (React + TS)                        │
│  ┌──────────────┐  ┌──────────────────┐  ┌────────────────────────┐ │
│  │ Calendar UI  │  │ Reminders Engine │  │ Storage Facade Layer   │ │
│  │ Month/Week/  │  │ Live Scheduler + │  │ • Guest -> REST API    │ │
│  │ Day/Agenda   │  │ Web Notifications│  │ • Auth  -> Firestore   │ │
│  └──────┬───────┘  └────────┬─────────┘  └─────┬────────────┬─────┘ │
└─────────┼───────────────────┼──────────────────┼────────────┼───────┘
          │                   │                  │            │
          │                   │    REST / JSON   │            │ Firebase SDK
          │                   ▼    (Express)     ▼            ▼ (Realtime)
┌─────────────────────────────────────────────────┐   ┌────────────────┐
│              BACKEND (Node.js + Express)        │   │    Firebase    │
│  • /api/events        (CRUD + валидация Zod)    │   │  • Auth        │
│  • /api/categories    (CRUD категорий)          │   │    (Google)    │
│  • /api/reminders     (CRUD + Snooze + Done)    │   │  • Firestore   │
│  • /api/ics/export    (RFC 5545 генератор)      │   │    (NoSQL DB + │
│  • /api/ics/import    (RFC 5545 парсер)         │   │     Security   │
│  • /api/analytics     (Нагрузка + конфликты)    │   │     Rules)     │
│  • SQLite Database    (node:sqlite, WAL, FK)    │   └────────────────┘
└─────────────────────────────────────────────────┘
```

### Слои приложения
1. **Доменное ядро (`src/domain/`)** — чистые функции без привязки к UI и БД, покрытые модульными тестами (`node:test`):
   - `types.ts` — строгие TypeScript-интерфейсы и константы ограничений (синхронизированы с `firebase-blueprint.json`).
   - `recurrence.ts` — развёртывание повторяющихся событий в заданном временном окне с учётом високосных лет и смещения дат.
   - `conflicts.ts` — алгоритм поиска пересечений интервалов $O(n \log n)$ и подсчёта часов нагрузки по категориям.
   - `ics.ts` — полноценный сериализатор и парсер формата RFC 5545 (`VCALENDAR` / `VEVENT` / `RRULE` / `VALARM`).
   - `validation.ts` — валидация форм и пейлоадов до отправки на сервер/Firestore.
2. **Бэкенд (`server.ts`, `server/database.ts`, `server/seed.ts`)** — Express-сервер с REST API, валидацией входных данных через `zod`, реляционной базой данных **SQLite** (`node:sqlite`, `data/calendar.sqlite`, режим WAL, внешние ключи `PRAGMA foreign_keys = ON`, миграции `schema_migrations`, индексы, транзакции и автоимпорт legacy `data/calendar-store.json`), обработкой `.ics` и аналитикой.
3. **Облачное хранилище (`src/firebase/`, `firestore.rules`, `firebase-blueprint.json`)** — Firebase Auth + Firestore с изолированными подколлекциями `/users/{uid}/events`, `/users/{uid}/categories`, `/users/{uid}/reminders` и жёсткими правилами безопасности.
4. **Фронтенд (`src/components/`, `src/hooks/`)** — модульный интерфейс на React 19 + Tailwind CSS v4 с поддержкой светлой и тёмной темы, доступностью (WAI-ARIA) и адаптивностью.

---

## 3. Модель данных

| Сущность | Основные поля | Ограничения |
| :--- | :--- | :--- |
| **UserProfile** | `uid`, `displayName`, `email`, `timezone`, `defaultReminderMinutes`, `createdAt`, `updatedAt` | Доступ только владельцу (изоляция PII) |
| **Category** | `id`, `ownerId`, `name`, `color`, `createdAt`, `updatedAt` | `name` 1–50 симв., `color` из палитры |
| **CalendarEvent** | `id`, `ownerId`, `title`, `description`, `location`, `categoryId`, `startIso`, `endIso`, `allDay`, `priority`, `recurrenceFreq`, `recurrenceInterval`, `recurrenceUntil`, `reminderMinutes[]`, `status` | `title` 1–140 симв., `endIso >= startIso`, до 5 напоминаний |
| **Reminder** | `id`, `ownerId`, `eventId`, `title`, `notes`, `triggerIso`, `priority`, `status`, `snoozedUntilIso` | Статусы: `pending`, `snoozed`, `done`, `dismissed` |

---

## 4. Безопасность и тестирование
- **Валидация на всех границах**: клиентская валидация, `zod`-схемы в Express API и декларативные правила `firestore.rules` (проверка `email_verified`, ключей `hasAll`/`hasOnly`, длины строк, неизменяемости `ownerId` и `createdAt`, блокировка терминальных состояний).
- **Тестирование**: модульные тесты (`node:test`) на движок повторений, детектор конфликтов, парсер/экспортер `.ics`, валидацию и инварианты правил Firestore.
