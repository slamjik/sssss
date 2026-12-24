import { Check, Edit2, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  CATEGORY_COLORS,
  COLOR_PALETTE,
  SCHEMA_LIMITS,
  type CalendarEvent,
  type Category,
  type CategoryColor,
} from '../domain/types';
import { validateCategoryInput } from '../domain/validation';

interface CategoriesViewProps {
  categories: Category[];
  events: CalendarEvent[];
  onCreateCategory: (name: string, color: CategoryColor) => Promise<void>;
  onUpdateCategory: (id: string, patch: { name?: string; color?: CategoryColor }) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
}

export function CategoriesView({
  categories,
  events,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
}: CategoriesViewProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<CategoryColor>('cobalt');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<CategoryColor>('cobalt');

  const countByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of events) {
      map.set(ev.categoryId, (map.get(ev.categoryId) || 0) + 1);
    }
    return map;
  }, [events]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const res = validateCategoryInput(name, color);
    if (!res.valid) {
      setError(res.errors.name || res.errors.color || 'Некорректные данные');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onCreateCategory(name, color);
      setName('');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (cat: Category) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditColor(cat.color);
  };

  const saveEdit = async (id: string) => {
    const res = validateCategoryInput(editName, editColor);
    if (!res.valid) return;
    await onUpdateCategory(id, { name: editName, color: editColor });
    setEditingId(null);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
          Категории событий
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Организуйте учебные, рабочие и личные расписания по цветовым группам.
        </p>
      </div>

      {/* Create form */}
      <form
        onSubmit={handleCreate}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
          <div>
            <label
              htmlFor="cat-name-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Название новой категории
            </label>
            <input
              id="cat-name-input"
              type="text"
              maxLength={SCHEMA_LIMITS.CATEGORY_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например, Экзамены или Спорт"
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Создать категорию
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">Цвет:</span>
          {CATEGORY_COLORS.map((c) => {
            const p = COLOR_PALETTE[c];
            const selected = color === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-pressed={selected}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                  selected
                    ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-xs ${p.swatch}`} />
                {p.label}
              </button>
            );
          })}
        </div>
      </form>

      {/* Existing categories */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        {categories.map((cat) => {
          const palette = COLOR_PALETTE[cat.color] || COLOR_PALETTE.slate;
          const isEditing = editingId === cat.id;
          const evCount = countByCat.get(cat.id) || 0;

          return (
            <div key={cat.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
              {isEditing ? (
                <div className="flex-1 flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    aria-label="Новое название категории"
                    maxLength={SCHEMA_LIMITS.CATEGORY_NAME_MAX}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="flex-1 min-w-[160px] px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <select
                    aria-label="Цвет категории"
                    value={editColor}
                    onChange={(e) => setEditColor(e.target.value as CategoryColor)}
                    className="px-2.5 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {CATEGORY_COLORS.map((c) => (
                      <option key={c} value={c}>
                        {COLOR_PALETTE[c].label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => saveEdit(cat.id)}
                    aria-label="Сохранить категорию"
                    className="p-2 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50 rounded-lg"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    aria-label="Отменить редактирование категории"
                    className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-3 h-3 rounded-xs shrink-0 ${palette.swatch}`} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {cat.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {palette.label} ·{' '}
                        <span className="font-mono tabular-nums">{evCount}</span> событий
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(cat)}
                      aria-label={`Редактировать категорию «${cat.name}»`}
                      className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={categories.length <= 1}
                      onClick={() => onDeleteCategory(cat.id)}
                      aria-label={`Удалить категорию «${cat.name}»`}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 dark:hover:text-red-400 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
