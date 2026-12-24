import { CATEGORY_COLORS, SCHEMA_LIMITS, type CategoryColor, type EventDraft, type ReminderDraft } from './types';

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateEventDraft(draft: EventDraft): ValidationResult {
  const errors: Record<string, string> = {};

  const title = draft.title.trim();
  if (!title) {
    errors.title = 'Введите название события';
  } else if (title.length > SCHEMA_LIMITS.TITLE_MAX) {
    errors.title = `Максимум ${SCHEMA_LIMITS.TITLE_MAX} символов`;
  }

  if (draft.description.length > SCHEMA_LIMITS.DESCRIPTION_MAX) {
    errors.description = `Описание не должно превышать ${SCHEMA_LIMITS.DESCRIPTION_MAX} символов`;
  }

  if (draft.location.length > SCHEMA_LIMITS.LOCATION_MAX) {
    errors.location = `Место проведения не должно превышать ${SCHEMA_LIMITS.LOCATION_MAX} символов`;
  }

  if (!draft.categoryId || !SCHEMA_LIMITS.ID_PATTERN.test(draft.categoryId)) {
    errors.categoryId = 'Выберите корректную категорию';
  }

  const startMs = new Date(draft.startIso).getTime();
  const endMs = new Date(draft.endIso).getTime();
  if (Number.isNaN(startMs)) {
    errors.startIso = 'Укажите корректную дату начала';
  }
  if (Number.isNaN(endMs)) {
    errors.endIso = 'Укажите корректную дату окончания';
  }
  if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs < startMs) {
    errors.endIso = 'Время окончания не может быть раньше начала';
  }

  if (
    !Number.isInteger(draft.recurrenceInterval) ||
    draft.recurrenceInterval < SCHEMA_LIMITS.RECURRENCE_INTERVAL_MIN ||
    draft.recurrenceInterval > SCHEMA_LIMITS.RECURRENCE_INTERVAL_MAX
  ) {
    errors.recurrenceInterval = 'Интервал повторения должен быть от 1 до 365';
  }

  if (draft.recurrenceUntil) {
    const untilMs = new Date(
      draft.recurrenceUntil.length === 10
        ? `${draft.recurrenceUntil}T23:59:59.999Z`
        : draft.recurrenceUntil,
    ).getTime();
    if (Number.isNaN(untilMs)) {
      errors.recurrenceUntil = 'Некорректная дата окончания повторений';
    } else if (!Number.isNaN(startMs) && untilMs < startMs) {
      errors.recurrenceUntil = 'Дата окончания повторений раньше начала события';
    }
  }

  if (draft.reminderMinutes.length > SCHEMA_LIMITS.REMINDER_OFFSETS_MAX) {
    errors.reminderMinutes = `Можно добавить не более ${SCHEMA_LIMITS.REMINDER_OFFSETS_MAX} напоминаний`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateReminderDraft(draft: ReminderDraft): ValidationResult {
  const errors: Record<string, string> = {};

  const title = draft.title.trim();
  if (!title) {
    errors.title = 'Введите текст напоминания';
  } else if (title.length > SCHEMA_LIMITS.TITLE_MAX) {
    errors.title = `Максимум ${SCHEMA_LIMITS.TITLE_MAX} символов`;
  }

  if (draft.notes.length > SCHEMA_LIMITS.NOTES_MAX) {
    errors.notes = `Заметка не должна превышать ${SCHEMA_LIMITS.NOTES_MAX} символов`;
  }

  const triggerMs = new Date(draft.triggerIso).getTime();
  if (Number.isNaN(triggerMs)) {
    errors.triggerIso = 'Укажите корректную дату и время срабатывания';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateCategoryInput(name: string, color: CategoryColor): ValidationResult {
  const errors: Record<string, string> = {};
  const trimmed = name.trim();
  if (!trimmed) {
    errors.name = 'Введите название категории';
  } else if (trimmed.length > SCHEMA_LIMITS.CATEGORY_NAME_MAX) {
    errors.name = `Максимум ${SCHEMA_LIMITS.CATEGORY_NAME_MAX} символов`;
  }
  if (!CATEGORY_COLORS.includes(color)) {
    errors.color = 'Выберите цвет из палитры';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
