import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Edit3,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EquipmentType,
  ExerciseCategory,
  ExerciseDefinition,
  MuscleGroup,
  ProgressionMode,
  WeightConvention,
} from '../../types';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { makeId } from '../../services/workoutWorkflow';
import { getWeightConventionLabel } from '../../services/weightCalculations';

const CATEGORIES: ExerciseCategory[] = [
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

const MUSCLE_OPTIONS: MuscleGroup[] = [
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Chest',
  'Back',
  'Lats',
  'Upper Back',
  'Lower Back',
  'Shoulders',
  'Rear Delts',
  'Biceps',
  'Triceps',
  'Forearms',
  'Core',
  'Cardiovascular',
];

const EQUIPMENT_OPTIONS: { value: EquipmentType; label: string; defaultConv: WeightConvention }[] = [
  { value: 'barbell', label: 'Barbell (Plates excl. bar)', defaultConv: 'barbell' },
  { value: 'dumbbell', label: 'Dumbbell (Per hand)', defaultConv: 'dumbbell' },
  { value: 'cable', label: 'Cable Stack', defaultConv: 'cable' },
  { value: 'machine_stack', label: 'Weight-Stack Machine', defaultConv: 'machine_stack' },
  { value: 'machine_plate', label: 'Plate-Loaded Machine', defaultConv: 'machine_plate' },
  { value: 'bodyweight', label: 'Bodyweight (+Added load)', defaultConv: 'bodyweight' },
  { value: 'running', label: 'Running / Outdoor Cardio', defaultConv: 'cardio' },
  { value: 'cardio_machine', label: 'Cardio Machine', defaultConv: 'cardio' },
];

export function ExerciseLibraryModal({
  isOpen,
  onClose,
  initialCreateMode = false,
  onCreatedExercise,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialCreateMode?: boolean;
  onCreatedExercise?: (ex: ExerciseDefinition) => void;
}) {
  const { exercises, settings } = useApp();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ExerciseCategory>('All');
  const [showArchived, setShowArchived] = useState(false);
  const [viewingExercise, setViewingExercise] = useState<ExerciseDefinition | null>(null);
  const [editingExercise, setEditingExercise] = useState<Partial<ExerciseDefinition> | null>(
    initialCreateMode
      ? {
          name: '',
          category: 'Chest',
          primaryMuscles: ['Chest'],
          secondaryMuscles: [],
          equipment: 'dumbbell',
          weightConvention: 'dumbbell',
          isMainLift: false,
          progressionMode: 'double',
          defaultSets: 3,
          defaultReps: 10,
          repRangeMin: 8,
          repRangeMax: 12,
          weightIncrementKg: 1,
          defaultRestSeconds: 90,
          instructions: ['Control the eccentric and maintain stable posture.'],
          cues: ['Smooth full range of motion'],
          commonMistakes: ['Using excessive momentum'],
          alternatives: [],
          isCustom: true,
        }
      : null
  );

  React.useEffect(() => {
    if (isOpen && initialCreateMode && !editingExercise) {
      openCreateNew();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialCreateMode]);

  const openCreateNew = () => {
    setEditingExercise({
      name: '',
      category: 'Chest',
      primaryMuscles: ['Chest'],
      secondaryMuscles: [],
      equipment: 'dumbbell',
      weightConvention: 'dumbbell',
      isMainLift: false,
      progressionMode: 'double',
      defaultSets: 3,
      defaultReps: 10,
      repRangeMin: 8,
      repRangeMax: 12,
      weightIncrementKg: 1,
      startingResistanceKg: 0,
      defaultRestSeconds: 90,
      instructions: [],
      cues: [],
      commonMistakes: [],
      alternatives: [],
      isCustom: true,
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises
      .filter((e) => (showArchived ? e.isArchived : !e.isArchived))
      .filter((e) => (selectedCategory === 'All' ? true : e.category === selectedCategory))
      .filter((e) => {
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          (e.nameTh && e.nameTh.toLowerCase().includes(q)) ||
          e.primaryMuscles.some((m) => m.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises, query, selectedCategory, showArchived]);

  if (!isOpen) return null;

  const handleSaveExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExercise || !editingExercise.name?.trim()) return;
    const now = new Date().toISOString();
    const isNew = !editingExercise.id;
    const saved: ExerciseDefinition = {
      id: editingExercise.id || makeId('custom-ex'),
      name: editingExercise.name.trim(),
      nameTh: editingExercise.nameTh?.trim() || undefined,
      category: (editingExercise.category as ExerciseCategory) || 'Chest',
      primaryMuscles:
        editingExercise.primaryMuscles && editingExercise.primaryMuscles.length > 0
          ? editingExercise.primaryMuscles
          : ['Full Body'],
      secondaryMuscles: editingExercise.secondaryMuscles ?? [],
      equipment: (editingExercise.equipment as EquipmentType) || 'dumbbell',
      weightConvention:
        (editingExercise.weightConvention as WeightConvention) || 'dumbbell',
      isMainLift: Boolean(editingExercise.isMainLift),
      powerliftingLift: editingExercise.powerliftingLift,
      progressionMode:
        (editingExercise.progressionMode as ProgressionMode) || 'double',
      defaultSets: Math.max(1, Number(editingExercise.defaultSets) || 3),
      defaultReps: Math.max(1, Number(editingExercise.defaultReps) || 10),
      repRangeMin: Math.max(1, Number(editingExercise.repRangeMin) || 8),
      repRangeMax: Math.max(
        Number(editingExercise.repRangeMin) || 8,
        Number(editingExercise.repRangeMax) || 12
      ),
      weightIncrementKg: Math.max(0, Number(editingExercise.weightIncrementKg) ?? 2.5),
      startingResistanceKg:
        Number(editingExercise.startingResistanceKg) > 0
          ? Number(editingExercise.startingResistanceKg)
          : undefined,
      defaultRestSeconds: Math.max(0, Number(editingExercise.defaultRestSeconds) ?? 90),
      instructions: (editingExercise.instructions ?? []).filter((s) => s.trim()),
      cues: (editingExercise.cues ?? []).filter((s) => s.trim()),
      commonMistakes: (editingExercise.commonMistakes ?? []).filter((s) => s.trim()),
      alternatives: editingExercise.alternatives ?? [],
      imageUrl: editingExercise.imageUrl?.trim() || undefined,
      videoUrl: editingExercise.videoUrl?.trim() || undefined,
      isCustom: isNew ? true : Boolean(editingExercise.isCustom),
      isArchived: Boolean(editingExercise.isArchived),
      createdAt: editingExercise.createdAt || now,
      updatedAt: now,
    };

    await db.exercises.put(saved);
    setEditingExercise(null);
    setViewingExercise(saved);
    if (isNew && onCreatedExercise) {
      onCreatedExercise(saved);
    }
  };

  const handleToggleArchive = async (ex: ExerciseDefinition) => {
    await db.exercises.update(ex.id, {
      isArchived: !ex.isArchived,
      updatedAt: new Date().toISOString(),
    });
    if (viewingExercise?.id === ex.id) {
      setViewingExercise({ ...ex, isArchived: !ex.isArchived });
    }
  };

  const handleDeleteCustom = async (ex: ExerciseDefinition) => {
    if (!ex.isCustom) return;
    // Also clean from future routine templates while preserving all historical WorkoutRecords!
    const allRoutines = await db.routines.toArray();
    await db.transaction('rw', [db.exercises, db.routines], async () => {
      for (const r of allRoutines) {
        if (r.exercises.some((i) => i.exerciseId === ex.id)) {
          await db.routines.update(r.id, {
            exercises: r.exercises.filter((i) => i.exerciseId !== ex.id),
            updatedAt: new Date().toISOString(),
          });
        }
      }
      await db.exercises.delete(ex.id);
    });
    setViewingExercise(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Exercise Library"
    >
      <div className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              {editingExercise
                ? editingExercise.id
                  ? 'Edit Exercise'
                  : 'Create Custom Exercise'
                : viewingExercise
                  ? viewingExercise.name
                  : `Exercise Library (${exercises.filter((e) => !e.isArchived).length})`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Offline technique guides, weight conventions & custom exercises
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!editingExercise && (
              <button
                type="button"
                onClick={openCreateNew}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
              >
                <Plus className="w-3.5 h-3.5" />
                New Exercise
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (editingExercise) {
                  setEditingExercise(null);
                } else if (viewingExercise) {
                  setViewingExercise(null);
                } else {
                  onClose();
                }
              }}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Form Mode */}
        {editingExercise ? (
          <form onSubmit={handleSaveExercise} className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Exercise Name *
                </label>
                <input
                  type="text"
                  required
                  value={editingExercise.name ?? ''}
                  onChange={(e) =>
                    setEditingExercise({ ...editingExercise, name: e.target.value })
                  }
                  placeholder="e.g. Pendlay Barbell Row"
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Category
                </label>
                <select
                  value={editingExercise.category ?? 'Chest'}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      category: e.target.value as ExerciseCategory,
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Equipment
                </label>
                <select
                  value={editingExercise.equipment ?? 'dumbbell'}
                  onChange={(e) => {
                    const eq = e.target.value as EquipmentType;
                    const found = EQUIPMENT_OPTIONS.find((o) => o.value === eq);
                    setEditingExercise({
                      ...editingExercise,
                      equipment: eq,
                      weightConvention: found?.defaultConv ?? 'dumbbell',
                    });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {EQUIPMENT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Weight Convention
                </label>
                <select
                  value={editingExercise.weightConvention ?? 'dumbbell'}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      weightConvention: e.target.value as WeightConvention,
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="barbell">Barbell: Combined plates (excl. bar)</option>
                  <option value="dumbbell">Dumbbell: Weight per hand</option>
                  <option value="cable">Cable: Displayed stack weight</option>
                  <option value="machine_stack">Machine: Displayed stack weight</option>
                  <option value="machine_plate">Plate Machine: Combined added plates</option>
                  <option value="bodyweight">Bodyweight (+ external load)</option>
                  <option value="cardio">Cardio: Distance & duration</option>
                </select>
              </div>
            </div>

            {/* Primary muscles multi-select pills */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Target Muscle Groups
              </label>
              <div className="flex flex-wrap gap-1.5">
                {MUSCLE_OPTIONS.map((m) => {
                  const active = (editingExercise.primaryMuscles ?? []).includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        const curr = editingExercise.primaryMuscles ?? [];
                        const next = active ? curr.filter((x) => x !== m) : [...curr, m];
                        setEditingExercise({ ...editingExercise, primaryMuscles: next });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Default Sets
                </label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={editingExercise.defaultSets ?? 3}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      defaultSets: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Rep Range Min
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editingExercise.repRangeMin ?? 8}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      repRangeMin: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Rep Range Max
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editingExercise.repRangeMax ?? 12}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      repRangeMax: Math.max(1, Number(e.target.value) || 1),
                      defaultReps: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Increment (kg)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.25"
                  value={editingExercise.weightIncrementKg ?? 2.5}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      weightIncrementKg: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Progression Style
                </label>
                <select
                  value={editingExercise.progressionMode ?? 'double'}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      progressionMode: e.target.value as ProgressionMode,
                      isMainLift: e.target.value === 'linear',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                >
                  <option value="double">Double Progression (Accessory)</option>
                  <option value="linear">Linear Weight Step (Main Lift)</option>
                  <option value="none">Manual / No Auto-Progression</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Default Rest (sec)
                </label>
                <input
                  type="number"
                  min={0}
                  step={15}
                  value={editingExercise.defaultRestSeconds ?? 90}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      defaultRestSeconds: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              {editingExercise.weightConvention === 'machine_plate' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Starting Sled Resistance (kg)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={editingExercise.startingResistanceKg ?? 0}
                    onChange={(e) =>
                      setEditingExercise({
                        ...editingExercise,
                        startingResistanceKg: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 tabular-nums"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Technique Instructions (one step per line)
              </label>
              <textarea
                rows={3}
                value={(editingExercise.instructions ?? []).join('\n')}
                onChange={(e) =>
                  setEditingExercise({
                    ...editingExercise,
                    instructions: e.target.value.split('\n'),
                  })
                }
                placeholder="1. Setup position&#10;2. Brace core and execute smoothly"
                className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Quick Gym Cues (one per line)
                </label>
                <textarea
                  rows={2}
                  value={(editingExercise.cues ?? []).join('\n')}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      cues: e.target.value.split('\n'),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Optional Reference Video URL
                </label>
                <input
                  type="url"
                  value={editingExercise.videoUrl ?? ''}
                  onChange={(e) =>
                    setEditingExercise({ ...editingExercise, videoUrl: e.target.value })
                  }
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingExercise(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-500"
              >
                <Check className="w-4 h-4" />
                Save Exercise
              </button>
            </div>
          </form>
        ) : viewingExercise ? (
          /* Detail View */
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-500/15 text-blue-600 dark:text-blue-400">
                {viewingExercise.category}
              </span>
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {getWeightConventionLabel(
                  viewingExercise.weightConvention,
                  settings.barbellWeightKg,
                  settings.barbellWeightVerified
                )}
              </span>
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
                Increment: +{viewingExercise.weightIncrementKg} kg
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Default Plan</div>
                <div className="text-sm font-bold tabular-nums mt-0.5">
                  {viewingExercise.defaultSets} × {viewingExercise.repRangeMin}–
                  {viewingExercise.repRangeMax}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Progression</div>
                <div className="text-sm font-bold capitalize mt-0.5">
                  {viewingExercise.progressionMode}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Rest Timer</div>
                <div className="text-sm font-bold tabular-nums mt-0.5">
                  {viewingExercise.defaultRestSeconds}s
                </div>
              </div>
            </div>

            {viewingExercise.instructions.length > 0 && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Step-by-Step Instructions
                </h4>
                <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                  {viewingExercise.instructions.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>
            )}

            {viewingExercise.cues.length > 0 && (
              <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 space-y-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Key Technique Cues
                </h4>
                <ul className="list-disc list-inside space-y-1 text-sm text-slate-700 dark:text-slate-200">
                  {viewingExercise.cues.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              </div>
            )}

            {viewingExercise.commonMistakes.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 space-y-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Common Mistakes to Avoid
                </h4>
                <ul className="list-disc list-inside space-y-1 text-sm text-slate-700 dark:text-slate-200">
                  {viewingExercise.commonMistakes.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            {viewingExercise.videoUrl && (
              <a
                href={viewingExercise.videoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Video Reference
              </a>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setViewingExercise(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                ← Back to Library
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingExercise({ ...viewingExercise })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleArchive(viewingExercise)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  {viewingExercise.isArchived ? (
                    <>
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      Unarchive
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5" />
                      Archive
                    </>
                  )}
                </button>
                {viewingExercise.isCustom && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustom(viewingExercise)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Custom
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Browse Mode */
          <>
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search 50+ built-in & custom exercises..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowArchived(!showArchived)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    showArchived
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {showArchived ? 'Archived' : 'Active'}
                </button>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('All')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                    selectedCategory === 'All'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  All
                </button>
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedCategory(c)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                      selectedCategory === c
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filtered.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  {showArchived ? 'No archived exercises.' : 'No exercises match your search.'}
                </div>
              ) : (
                filtered.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setViewingExercise(ex)}
                    className="w-full text-left p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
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
                        {getWeightConventionLabel(
                          ex.weightConvention,
                          settings.barbellWeightKg,
                          settings.barbellWeightVerified
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-blue-600 dark:text-blue-400 shrink-0">
                      Guide →
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
