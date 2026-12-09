import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Dumbbell,
  Edit3,
  ExternalLink,
  Plus,
  Search,
  Trash2,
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
import { localName, useT } from '../../i18n';
import { makeId } from '../../services/workoutWorkflow';
import {
  Button,
  Card,
  Chip,
  ChipRow,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  ListGroup,
  ListRow,
  SearchField,
  Select,
  Sheet,
  StatusBadge,
  Textarea,
} from '../ui';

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

const EQUIPMENT_FILTERS: ('All' | EquipmentType)[] = [
  'All',
  'barbell',
  'dumbbell',
  'cable',
  'machine_stack',
  'machine_plate',
  'bodyweight',
  'running',
  'cardio_machine',
];

const EQUIPMENT_CONV_MAP: Record<EquipmentType, WeightConvention> = {
  barbell: 'barbell',
  dumbbell: 'dumbbell',
  cable: 'cable',
  machine_stack: 'machine_stack',
  machine_plate: 'machine_plate',
  bodyweight: 'bodyweight',
  running: 'cardio',
  cardio_machine: 'cardio',
  kettlebell: 'dumbbell',
  band: 'bodyweight',
};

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
  const { exercises } = useApp();
  const { t, lang } = useT();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ExerciseCategory>('All');
  const [selectedEquipment, setSelectedEquipment] = useState<'All' | EquipmentType>('All');
  const [showArchived, setShowArchived] = useState(false);
  const [viewingExercise, setViewingExercise] = useState<ExerciseDefinition | null>(null);
  const [confirmDeleteEx, setConfirmDeleteEx] = useState<ExerciseDefinition | null>(null);
  const [editingExercise, setEditingExercise] = useState<Partial<ExerciseDefinition> | null>(
    null
  );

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

  React.useEffect(() => {
    if (isOpen && initialCreateMode && !editingExercise) {
      openCreateNew();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialCreateMode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises
      .filter((e) => (showArchived ? e.isArchived : !e.isArchived))
      .filter((e) => (selectedCategory === 'All' ? true : e.category === selectedCategory))
      .filter((e) => (selectedEquipment === 'All' ? true : e.equipment === selectedEquipment))
      .filter((e) => {
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          (e.nameTh && e.nameTh.toLowerCase().includes(q)) ||
          e.primaryMuscles.some((m) => m.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises, query, selectedCategory, selectedEquipment, showArchived]);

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
    setConfirmDeleteEx(null);
    setViewingExercise(null);
  };

  const handleClose = () => {
    if (editingExercise) setEditingExercise(null);
    else if (viewingExercise) setViewingExercise(null);
    else onClose();
  };

  const title = editingExercise
    ? editingExercise.id
      ? t('program.editExercise')
      : t('program.createCustom')
    : viewingExercise
      ? localName(viewingExercise, lang)
      : t('program.exerciseLibrary');

  return (
    <>
      <Sheet
        open={isOpen}
        onClose={handleClose}
        title={title}
        size="lg"
        headerAction={
          !editingExercise &&
          !viewingExercise && (
            <Button
              size="sm"
              variant="primary"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
              onClick={openCreateNew}
            >
              {t('common.custom')}
            </Button>
          )
        }
      >
        {editingExercise ? (
          <form onSubmit={handleSaveExercise} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={`${t('program.routineName')} *`}>
                <Input
                  type="text"
                  required
                  value={editingExercise.name ?? ''}
                  onChange={(e) =>
                    setEditingExercise({ ...editingExercise, name: e.target.value })
                  }
                />
              </Field>
              <Field label={t('program.category')}>
                <Select
                  value={editingExercise.category ?? 'Chest'}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      category: e.target.value as ExerciseCategory,
                    })
                  }
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('program.equipment')}>
                <Select
                  value={editingExercise.equipment ?? 'dumbbell'}
                  onChange={(e) => {
                    const eq = e.target.value as EquipmentType;
                    setEditingExercise({
                      ...editingExercise,
                      equipment: eq,
                      weightConvention: EQUIPMENT_CONV_MAP[eq] ?? 'dumbbell',
                    });
                  }}
                >
                  {EQUIPMENT_FILTERS.filter((e) => e !== 'All').map((eq) => (
                    <option key={eq} value={eq}>
                      {t(`eq.${eq}`)}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label={t('program.weightRule')}>
                <Select
                  value={editingExercise.weightConvention ?? 'dumbbell'}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      weightConvention: e.target.value as WeightConvention,
                    })
                  }
                >
                  <option value="barbell">{t('conv.barbell.short')}</option>
                  <option value="dumbbell">{t('conv.dumbbell.short')}</option>
                  <option value="cable">{t('conv.cable.short')}</option>
                  <option value="machine_stack">{t('conv.machine_stack.short')}</option>
                  <option value="machine_plate">{t('conv.machine_plate.short')}</option>
                  <option value="bodyweight">{t('conv.bodyweight.short')}</option>
                  <option value="cardio">{t('conv.cardio.short')}</option>
                </Select>
              </Field>
            </div>

            <Field label={t('program.muscleGroup')}>
              <div className="flex flex-wrap gap-1.5">
                {MUSCLE_OPTIONS.map((m) => {
                  const active = (editingExercise.primaryMuscles ?? []).includes(m);
                  return (
                    <Chip
                      key={m}
                      selected={active}
                      onClick={() => {
                        const curr = editingExercise.primaryMuscles ?? [];
                        const next = active ? curr.filter((x) => x !== m) : [...curr, m];
                        setEditingExercise({ ...editingExercise, primaryMuscles: next });
                      }}
                    >
                      {m}
                    </Chip>
                  );
                })}
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label={t('program.sets')}>
                <Input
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
                />
              </Field>
              <Field label={t('program.repRangeMin')}>
                <Input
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
                />
              </Field>
              <Field label={t('program.repRangeMax')}>
                <Input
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
                />
              </Field>
              <Field label={t('program.incrementKg')}>
                <Input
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
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('program.progressionStyle')}>
                <Select
                  value={editingExercise.progressionMode ?? 'double'}
                  onChange={(e) =>
                    setEditingExercise({
                      ...editingExercise,
                      progressionMode: e.target.value as ProgressionMode,
                      isMainLift: e.target.value === 'linear',
                    })
                  }
                >
                  <option value="double">{t('program.progDouble')}</option>
                  <option value="linear">{t('program.progLinear')}</option>
                  <option value="none">{t('program.progNone')}</option>
                </Select>
              </Field>
              <Field label={t('program.restSec')}>
                <Input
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
                />
              </Field>
            </div>

            <Field label={t('workout.instructions')}>
              <Textarea
                rows={3}
                value={(editingExercise.instructions ?? []).join('\n')}
                onChange={(e) =>
                  setEditingExercise({
                    ...editingExercise,
                    instructions: e.target.value.split('\n'),
                  })
                }
              />
            </Field>

            <Field label={t('program.videoUrl')}>
              <Input
                type="url"
                value={editingExercise.videoUrl ?? ''}
                onChange={(e) =>
                  setEditingExercise({ ...editingExercise, videoUrl: e.target.value })
                }
                placeholder="https://..."
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setEditingExercise(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                icon={<Check className="h-4 w-4" aria-hidden />}
              >
                {t('common.save')}
              </Button>
            </div>
          </form>
        ) : viewingExercise ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone="brand">{viewingExercise.category}</StatusBadge>
              <StatusBadge>{t(`eq.${viewingExercise.equipment}`)}</StatusBadge>
              <StatusBadge>
                {t(`conv.${viewingExercise.weightConvention}.short`)}
              </StatusBadge>
            </div>

            <Card inset className="grid grid-cols-3 gap-3 p-3.5 text-xs">
              <div>
                <div className="text-ink-3">{t('program.sets')}</div>
                <div className="mt-0.5 font-bold tabular-nums">
                  {viewingExercise.defaultSets} × {viewingExercise.repRangeMin}–
                  {viewingExercise.repRangeMax}
                </div>
              </div>
              <div>
                <div className="text-ink-3">{t('program.incrementKg')}</div>
                <div className="mt-0.5 font-bold tabular-nums nowrap-unit">
                  +{viewingExercise.weightIncrementKg} {t('unit.kg')}
                </div>
              </div>
              <div>
                <div className="text-ink-3">{t('program.restSec')}</div>
                <div className="mt-0.5 font-bold tabular-nums">
                  {viewingExercise.defaultRestSeconds}s
                </div>
              </div>
            </Card>

            {viewingExercise.instructions.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-ink-2">{t('workout.instructions')}</div>
                <ol className="list-inside list-decimal space-y-1.5">
                  {viewingExercise.instructions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}

            {viewingExercise.cues.length > 0 && (
              <div className="space-y-1.5 rounded-control bg-success-soft p-3.5">
                <div className="font-semibold text-success">{t('workout.cues')}</div>
                <ul className="list-inside list-disc space-y-1">
                  {viewingExercise.cues.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}

            {viewingExercise.commonMistakes.length > 0 && (
              <div className="space-y-1.5 rounded-control bg-warn-soft p-3.5">
                <div className="font-semibold text-warn">{t('workout.mistakes')}</div>
                <ul className="list-inside list-disc space-y-1">
                  {viewingExercise.commonMistakes.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            {viewingExercise.videoUrl && (
              <a
                href={viewingExercise.videoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-ink hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                {t('program.videoUrl')}
              </a>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <Button size="sm" variant="secondary" onClick={() => setViewingExercise(null)}>
                {t('common.back')}
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Edit3 className="h-3.5 w-3.5" aria-hidden />}
                  onClick={() => setEditingExercise({ ...viewingExercise })}
                >
                  {t('common.edit')}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={
                    viewingExercise.isArchived ? (
                      <ArchiveRestore className="h-3.5 w-3.5" aria-hidden />
                    ) : (
                      <Archive className="h-3.5 w-3.5" aria-hidden />
                    )
                  }
                  onClick={() => handleToggleArchive(viewingExercise)}
                >
                  {viewingExercise.isArchived
                    ? t('program.unarchive')
                    : t('program.archive')}
                </Button>
                {viewingExercise.isCustom && (
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
                    onClick={() => setConfirmDeleteEx(viewingExercise)}
                  >
                    {t('common.delete')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <SearchField
                  value={query}
                  onChange={setQuery}
                  placeholder={t('program.searchPlaceholder')}
                  label={t('common.search')}
                />
              </div>
              <Chip
                selected={showArchived}
                onClick={() => setShowArchived(!showArchived)}
              >
                {t('common.archived')}
              </Chip>
            </div>

            <ChipRow>
              <Chip
                selected={selectedCategory === 'All'}
                onClick={() => setSelectedCategory('All')}
              >
                {t('common.all')}
              </Chip>
              {CATEGORIES.map((c) => (
                <Chip
                  key={c}
                  selected={selectedCategory === c}
                  onClick={() => setSelectedCategory(c)}
                >
                  {c}
                </Chip>
              ))}
            </ChipRow>

            <ChipRow>
              {EQUIPMENT_FILTERS.map((eq) => (
                <Chip
                  key={eq}
                  selected={selectedEquipment === eq}
                  onClick={() => setSelectedEquipment(eq)}
                >
                  {eq === 'All' ? t('program.equipment') : t(`eq.${eq}`)}
                </Chip>
              ))}
            </ChipRow>

            {filtered.length === 0 ? (
              <EmptyState
                icon={<Search className="h-5 w-5" />}
                title={t('program.noMatchTitle')}
                body={t('program.noMatchBody')}
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setQuery('');
                      setSelectedCategory('All');
                      setSelectedEquipment('All');
                      setShowArchived(false);
                    }}
                  >
                    {t('common.clearFilters')}
                  </Button>
                }
              />
            ) : (
              <ListGroup>
                {filtered.map((ex) => (
                  <ListRow
                    key={ex.id}
                    icon={<Dumbbell className="h-4 w-4" />}
                    title={
                      <span className="flex flex-wrap items-center gap-2">
                        <span>{localName(ex, lang)}</span>
                        {ex.isCustom && (
                          <StatusBadge tone="brand">{t('common.custom')}</StatusBadge>
                        )}
                      </span>
                    }
                    subtitle={`${ex.category} · ${ex.primaryMuscles.join(', ')} · ${t(
                      `eq.${ex.equipment}`
                    )}`}
                    onClick={() => setViewingExercise(ex)}
                  />
                ))}
              </ListGroup>
            )}
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={Boolean(confirmDeleteEx)}
        title={t('common.delete')}
        body={confirmDeleteEx ? localName(confirmDeleteEx, lang) : ''}
        confirmLabel={t('common.delete')}
        onCancel={() => setConfirmDeleteEx(null)}
        onConfirm={() => confirmDeleteEx && handleDeleteCustom(confirmDeleteEx)}
      />
    </>
  );
}
