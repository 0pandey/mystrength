import React, { useMemo, useState } from 'react';
import { Search, X, Sparkles, Plus, Dumbbell } from 'lucide-react';
import type { ExerciseCategory, ExerciseDefinition } from '../../types';
import { getShortConventionBadge } from '../../services/weightCalculations';

const ALL_CATEGORIES: ('All' | ExerciseCategory)[] = [
  'All',
  'Powerlifting',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Core',
  'Bodyweight',
  'Cardio',
];

interface ExercisePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (exercise: ExerciseDefinition) => void;
  exercises: ExerciseDefinition[];
  title?: string;
  replacingExercise?: ExerciseDefinition | null;
  onOpenCreateCustom?: () => void;
}

export function ExercisePickerModal({
  isOpen,
  onClose,
  onSelect,
  exercises,
  title = 'Select Exercise',
  replacingExercise,
  onOpenCreateCustom,
}: ExercisePickerModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | ExerciseCategory>('All');

  const activeExercises = useMemo(
    () => exercises.filter((e) => !e.isArchived),
    [exercises]
  );

  const recommendedAlternatives = useMemo(() => {
    if (!replacingExercise) return [];
    const altSet = new Set(replacingExercise.alternatives);
    return activeExercises.filter(
      (e) => e.id !== replacingExercise.id && altSet.has(e.id)
    );
  }, [activeExercises, replacingExercise]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeExercises.filter((e) => {
      if (replacingExercise && e.id === replacingExercise.id) return false;
      if (category !== 'All' && e.category !== category) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        (e.nameTh && e.nameTh.toLowerCase().includes(q)) ||
        e.primaryMuscles.some((m) => m.toLowerCase().includes(q)) ||
        e.equipment.toLowerCase().includes(q)
      );
    });
  }, [activeExercises, category, query, replacingExercise]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {title}
            </h3>
            {replacingExercise && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Replacing {replacingExercise.name}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onOpenCreateCustom && (
              <button
                type="button"
                onClick={onOpenCreateCustom}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Custom
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Category pills */}
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search exercise, muscle, or equipment..."
              className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {ALL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  category === cat
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {recommendedAlternatives.length > 0 && !query && category === 'All' && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 px-1">
                <Sparkles className="w-3.5 h-3.5" />
                Suggested Equipment Alternatives
              </div>
              {recommendedAlternatives.map((alt) => (
                <button
                  key={`alt-${alt.id}`}
                  type="button"
                  onClick={() => {
                    onSelect(alt);
                    onClose();
                  }}
                  className="w-full text-left p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 transition-colors flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {alt.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {alt.primaryMuscles.join(', ')} ·{' '}
                      {getShortConventionBadge(alt.weightConvention)}
                    </div>
                  </div>
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400 shrink-0">
                    Swap →
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No matching exercises found.
              </div>
            ) : (
              filtered.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => {
                    onSelect(ex);
                    onClose();
                  }}
                  className="w-full text-left p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {ex.name}
                      </span>
                      {ex.isCustom && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-violet-500/15 text-violet-600 dark:text-violet-300">
                          Custom
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {ex.category} · {ex.primaryMuscles.join(', ')} ·{' '}
                      {getShortConventionBadge(ex.weightConvention)}
                    </div>
                  </div>
                  <Dumbbell className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
