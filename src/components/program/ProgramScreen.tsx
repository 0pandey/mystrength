import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  Copy,
  Dumbbell,
  Edit3,
  Eye,
  EyeOff,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Trash2,
} from 'lucide-react';
import type {
  DayOfWeekIndex,
  ExerciseDefinition,
  RoutineExerciseItem,
  WeeklyTemplateSlot,
  WeekScheduleOverride,
  WorkoutRoutine,
} from '../../types';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import { localName, useT } from '../../i18n';
import {
  addDaysIso,
  getDayOfWeekIndex,
  getWeekStartMonday,
  toLocalIsoDate,
} from '../../utils/dates';
import {
  detectScheduleRecoveryWarnings,
  moveOrSwapSlot,
  normalizeSlots,
  resolveWeekSchedule,
} from '../../services/scheduleService';
import { makeId } from '../../services/workoutWorkflow';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  ListGroup,
  ListRow,
  Notice,
  PageHeader,
  Section,
  Segmented,
  Select,
  Sheet,
  StatusBadge,
} from '../ui';
import { ExercisePickerModal } from '../common/ExercisePickerModal';

type EditScope = 'template' | 'this_week';

export function ProgramScreen() {
  const {
    exercises,
    exercisesMap,
    routines,
    routinesMap,
    weeklyTemplate,
    weekOverridesMap,
    workouts,
    startRoutineWorkout,
    setIsExerciseLibraryModalOpen,
  } = useApp();

  const { t, lang } = useT();
  const todayIso = toLocalIsoDate();
  const todayDayIdx = getDayOfWeekIndex(todayIso);
  const currentWeekMonday = getWeekStartMonday(todayIso);

  const [scope, setScope] = useState<EditScope>('template');
  const [selectedDayIdx, setSelectedDayIdx] = useState<DayOfWeekIndex | null>(null);
  const [moveTargetDay, setMoveTargetDay] = useState<DayOfWeekIndex>(0);
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [confirmDeleteRoutine, setConfirmDeleteRoutine] = useState<WorkoutRoutine | null>(
    null
  );

  const [routineTitleModal, setRoutineTitleModal] = useState<{
    mode: 'create' | 'rename';
    routineId?: string;
    name: string;
    subtitle: string;
    kind: 'strength' | 'running';
  } | null>(null);

  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: 'add' | 'replace';
    routineId: string;
    targetItemId?: string;
    replacingDef?: ExerciseDefinition | null;
  } | null>(null);

  const currentWeekOverride = weekOverridesMap.get(currentWeekMonday) ?? null;

  const activeSlots: WeeklyTemplateSlot[] = useMemo(() => {
    if (scope === 'this_week' && currentWeekOverride) {
      return normalizeSlots(currentWeekOverride.slots);
    }
    return normalizeSlots(weeklyTemplate.slots);
  }, [scope, currentWeekOverride, weeklyTemplate.slots]);

  const resolvedThisWeek = useMemo(
    () =>
      resolveWeekSchedule({
        weekStartMonday: currentWeekMonday,
        template: weeklyTemplate,
        weekOverride: currentWeekOverride,
        routinesMap,
        workouts,
      }),
    [currentWeekMonday, weeklyTemplate, currentWeekOverride, routinesMap, workouts]
  );

  const recoveryWarnings = useMemo(
    () => detectScheduleRecoveryWarnings(activeSlots, routinesMap, exercisesMap),
    [activeSlots, routinesMap, exercisesMap]
  );

  const activeRoutines = useMemo(
    () => routines.filter((r) => !r.isArchived),
    [routines]
  );

  const editingRoutine = useMemo(
    () => (editingRoutineId ? routinesMap.get(editingRoutineId) ?? null : null),
    [editingRoutineId, routinesMap]
  );

  const saveSlotsForActiveScope = async (nextSlots: WeeklyTemplateSlot[]) => {
    const now = new Date().toISOString();
    if (scope === 'template') {
      await db.weeklyTemplates.put({
        ...weeklyTemplate,
        slots: normalizeSlots(nextSlots),
        updatedAt: now,
      });
    } else {
      const existing: WeekScheduleOverride = currentWeekOverride ?? {
        id: currentWeekMonday,
        weekStartDate: currentWeekMonday,
        slots: normalizeSlots(weeklyTemplate.slots),
        skippedDates: {},
        updatedAt: now,
      };
      await db.weekOverrides.put({
        ...existing,
        slots: normalizeSlots(nextSlots),
        updatedAt: now,
      });
    }
  };

  const handleAssignDayRoutine = async (dayIndex: DayOfWeekIndex, value: string) => {
    const next = normalizeSlots(activeSlots);
    if (value === '__REST__') {
      next[dayIndex] = { dayIndex, routineId: null, restLabel: 'Rest' };
    } else if (value === '__COMPLETE_REST__') {
      next[dayIndex] = { dayIndex, routineId: null, restLabel: 'Complete Rest' };
    } else {
      next[dayIndex] = { dayIndex, routineId: value };
    }
    await saveSlotsForActiveScope(next);
  };

  const handleExecuteMoveOrSwap = async (
    fromDay: DayOfWeekIndex,
    toDay: DayOfWeekIndex,
    mode: 'move' | 'swap'
  ) => {
    const next = moveOrSwapSlot(activeSlots, fromDay, toDay, mode);
    await saveSlotsForActiveScope(next);
    setSelectedDayIdx(null);
  };

  const handleSkipDayThisWeek = async (dayIndex: DayOfWeekIndex) => {
    const targetDate = addDaysIso(currentWeekMonday, dayIndex);
    const now = new Date().toISOString();
    const dayRoutine = activeSlots[dayIndex]?.routineId
      ? routinesMap.get(activeSlots[dayIndex].routineId!)
      : null;

    const existing: WeekScheduleOverride = currentWeekOverride ?? {
      id: currentWeekMonday,
      weekStartDate: currentWeekMonday,
      slots: normalizeSlots(weeklyTemplate.slots),
      skippedDates: {},
      updatedAt: now,
    };

    const alreadySkipped = Boolean(existing.skippedDates[targetDate]);
    const nextSkipped = { ...existing.skippedDates };

    if (alreadySkipped) {
      delete nextSkipped[targetDate];
      const skippedRecs = workouts.filter(
        (w) => w.date === targetDate && w.status === 'skipped'
      );
      for (const sr of skippedRecs) {
        await db.workouts.delete(sr.id);
      }
    } else {
      nextSkipped[targetDate] = {
        reason: 'Skipped',
        skippedAt: now,
      };
      if (dayRoutine) {
        await db.workouts.put({
          id: makeId('skip'),
          date: targetDate,
          startedAt: now,
          finishedAt: now,
          durationSeconds: 0,
          routineId: dayRoutine.id,
          routineNameSnapshot: dayRoutine.name,
          kind: 'program',
          status: 'skipped',
          workoutType: dayRoutine.kind,
          exercises: [],
          updatedAt: now,
        });
      }
    }

    await db.weekOverrides.put({
      ...existing,
      skippedDates: nextSkipped,
      updatedAt: now,
    });
  };

  const handleSaveRoutineTitleModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routineTitleModal || !routineTitleModal.name.trim()) return;
    const now = new Date().toISOString();

    if (routineTitleModal.mode === 'create') {
      const newRoutine: WorkoutRoutine = {
        id: makeId('routine'),
        name: routineTitleModal.name.trim(),
        subtitle: routineTitleModal.subtitle.trim() || undefined,
        kind: routineTitleModal.kind,
        accentColor: 'blue',
        exercises: [],
        runningTarget:
          routineTitleModal.kind === 'running'
            ? { distanceKm: 5, intensity: 'Easy' }
            : undefined,
        createdAt: now,
        updatedAt: now,
      };
      await db.routines.put(newRoutine);
      setEditingRoutineId(newRoutine.id);
    } else if (routineTitleModal.routineId) {
      await db.routines.update(routineTitleModal.routineId, {
        name: routineTitleModal.name.trim(),
        subtitle: routineTitleModal.subtitle.trim() || undefined,
        updatedAt: now,
      });
    }
    setRoutineTitleModal(null);
  };

  const handleDuplicateRoutine = async (routine: WorkoutRoutine) => {
    const now = new Date().toISOString();
    const copy: WorkoutRoutine = {
      ...structuredClone(routine),
      id: makeId('routine'),
      name: `${routine.name} (${t('program.duplicate')})`,
      isSystemTemplate: false,
      createdAt: now,
      updatedAt: now,
      exercises: routine.exercises.map((item) => ({
        ...item,
        id: makeId('ri'),
      })),
    };
    await db.routines.put(copy);
    setEditingRoutineId(copy.id);
  };

  const handleDeleteRoutine = async (routine: WorkoutRoutine) => {
    const now = new Date().toISOString();
    await db.transaction(
      'rw',
      [db.routines, db.weeklyTemplates, db.weekOverrides],
      async () => {
        await db.routines.delete(routine.id);
        const cleanedSlots = normalizeSlots(weeklyTemplate.slots).map((s) =>
          s.routineId === routine.id
            ? { dayIndex: s.dayIndex, routineId: null, restLabel: 'Rest' as const }
            : s
        );
        await db.weeklyTemplates.put({
          ...weeklyTemplate,
          slots: cleanedSlots,
          updatedAt: now,
        });

        const overrides = await db.weekOverrides.toArray();
        for (const ov of overrides) {
          if (ov.slots.some((s) => s.routineId === routine.id)) {
            await db.weekOverrides.put({
              ...ov,
              slots: ov.slots.map((s) =>
                s.routineId === routine.id
                  ? { dayIndex: s.dayIndex, routineId: null, restLabel: 'Rest' as const }
                  : s
              ),
              updatedAt: now,
            });
          }
        }
      }
    );
    setConfirmDeleteRoutine(null);
    if (editingRoutineId === routine.id) {
      setEditingRoutineId(null);
    }
  };

  const updateRoutineExercises = async (
    routine: WorkoutRoutine,
    nextItems: RoutineExerciseItem[]
  ) => {
    await db.routines.update(routine.id, {
      exercises: nextItems,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRoutineExercisePicked = async (picked: ExerciseDefinition) => {
    if (!pickerState) return;
    const routine = routinesMap.get(pickerState.routineId);
    if (!routine) return;

    const newItem: RoutineExerciseItem = {
      id: makeId('ri'),
      exerciseId: picked.id,
      targetSets: picked.defaultSets,
      targetReps: picked.defaultReps,
      repRangeMin: picked.repRangeMin,
      repRangeMax: picked.repRangeMax,
      recommendedWeightKg:
        picked.weightConvention === 'barbell'
          ? 10
          : picked.weightConvention === 'dumbbell'
            ? 5
            : picked.weightConvention === 'bodyweight' ||
                picked.weightConvention === 'cardio'
              ? 0
              : 10,
      isCalibrated: false,
      restSeconds: picked.defaultRestSeconds,
      enabled: true,
    };

    if (pickerState.mode === 'replace' && pickerState.targetItemId) {
      const next = routine.exercises.map((i) =>
        i.id === pickerState.targetItemId ? { ...newItem, id: i.id } : i
      );
      await updateRoutineExercises(routine, next);
    } else {
      await updateRoutineExercises(routine, [...routine.exercises, newItem]);
    }
    setPickerState(null);
  };

  const scheduledTrainingDaysCount = activeSlots.filter((s) => Boolean(s.routineId)).length;
  const selectedDaySlot = selectedDayIdx !== null ? activeSlots[selectedDayIdx] : null;
  const selectedDayRoutine = selectedDaySlot?.routineId
    ? routinesMap.get(selectedDaySlot.routineId) ?? null
    : null;
  const selectedDayResolved =
    selectedDayIdx !== null ? resolvedThisWeek[selectedDayIdx] : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('program.title')}
        subtitle={t('program.subtitle', { n: scheduledTrainingDaysCount })}
        action={
          <Button
            size="sm"
            variant="secondary"
            icon={<BookOpen className="h-4 w-4 text-brand-ink" aria-hidden />}
            onClick={() => setIsExerciseLibraryModalOpen(true)}
          >
            {t('program.exerciseLibrary')}
          </Button>
        }
      />

      {/* Scope Switcher: Weekly plan vs This week */}
      <div className="space-y-2">
        <Segmented
          label={t('program.title')}
          value={scope}
          onChange={setScope}
          options={[
            { value: 'template', label: t('program.weeklyPlan') },
            { value: 'this_week', label: t('program.thisWeek') },
          ]}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-2">
          <span>
            {scope === 'template'
              ? t('program.scopeTemplateHint')
              : t('program.scopeWeekHint', { date: currentWeekMonday })}
          </span>
          {scope === 'this_week' && currentWeekOverride && (
            <button
              type="button"
              onClick={() => db.weekOverrides.delete(currentWeekMonday)}
              className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              {t('program.resetWeek')}
            </button>
          )}
        </div>
      </div>

      {/* Informative Non-Blocking Recovery Advisories */}
      {recoveryWarnings.map((w) => (
        <Notice key={w.id} tone="warn" title={w.title}>
          {w.detail}
        </Notice>
      ))}

      {/* Scannable 7-Day Schedule List */}
      <ListGroup>
        {activeSlots.map((slot) => {
          const dayIdx = slot.dayIndex;
          const assignedRoutine = slot.routineId
            ? routinesMap.get(slot.routineId) ?? null
            : null;
          const resolvedDay = resolvedThisWeek[dayIdx];
          const isToday = dayIdx === todayDayIdx;
          const dateLabel = addDaysIso(currentWeekMonday, dayIdx);

          return (
            <ListRow
              key={dayIdx}
              onClick={() => {
                setSelectedDayIdx(dayIdx);
                setMoveTargetDay(((dayIdx + 1) % 7) as DayOfWeekIndex);
              }}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <span>
                    {t(`day.${dayIdx}`)}
                    {scope === 'this_week' ? ` · ${dateLabel.slice(5)}` : ''}
                  </span>
                  {isToday && <StatusBadge tone="brand">{t('common.today')}</StatusBadge>}
                  {scope === 'this_week' && resolvedDay.isSkippedOverride && (
                    <StatusBadge tone="danger">{t('status.skipped')}</StatusBadge>
                  )}
                </span>
              }
              subtitle={
                assignedRoutine
                  ? `${localName(assignedRoutine, lang)} · ${
                      assignedRoutine.kind === 'running'
                        ? t('run.target', {
                            n: assignedRoutine.runningTarget?.distanceKm ?? 5,
                          })
                        : t('unit.exercises', {
                            n: assignedRoutine.exercises.filter((i) => i.enabled).length,
                          })
                    }`
                  : slot.restLabel === 'Complete Rest'
                    ? t('program.completeRest')
                    : t('program.restDay')
              }
            />
          );
        })}
      </ListGroup>

      {/* Routines List */}
      <Section
        title={`${t('program.routines')} (${activeRoutines.length})`}
        action={
          <Button
            size="sm"
            variant="primary"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
            onClick={() =>
              setRoutineTitleModal({
                mode: 'create',
                name: '',
                subtitle: '',
                kind: 'strength',
              })
            }
          >
            {t('program.newRoutine')}
          </Button>
        }
      >
        <ListGroup>
          {activeRoutines.map((routine) => (
            <ListRow
              key={routine.id}
              icon={<Dumbbell className="h-4 w-4" />}
              title={localName(routine, lang)}
              subtitle={
                routine.kind === 'running'
                  ? `${t('run.target', { n: routine.runningTarget?.distanceKm ?? 5 })} · ${t(
                      `run.effort.${routine.runningTarget?.intensity ?? 'Easy'}`
                    )}`
                  : routine.exercises
                      .map((i) => localName(exercisesMap.get(i.exerciseId), lang))
                      .filter(Boolean)
                      .join(' · ') || t('program.noExercisesYet')
              }
              onClick={() => setEditingRoutineId(routine.id)}
            />
          ))}
        </ListGroup>
      </Section>

      {/* Day Options Sheet */}
      <Sheet
        open={selectedDayIdx !== null && Boolean(selectedDaySlot)}
        onClose={() => setSelectedDayIdx(null)}
        title={
          selectedDayIdx !== null
            ? t('program.dayOptions', { day: t(`day.${selectedDayIdx}`) })
            : ''
        }
      >
        {selectedDayIdx !== null && selectedDaySlot && (
          <div className="space-y-5">
            <Field label={t('program.assignedWorkout')}>
              <Select
                value={
                  selectedDaySlot.routineId
                    ? selectedDaySlot.routineId
                    : selectedDaySlot.restLabel === 'Complete Rest'
                      ? '__COMPLETE_REST__'
                      : '__REST__'
                }
                onChange={(e) => handleAssignDayRoutine(selectedDayIdx, e.target.value)}
              >
                <option value="__REST__">{t('program.restDay')}</option>
                <option value="__COMPLETE_REST__">{t('program.completeRest')}</option>
                {activeRoutines.map((r) => (
                  <option key={r.id} value={r.id}>
                    {localName(r, lang)}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="space-y-2.5 border-t border-line pt-4">
              <div className="text-sm font-semibold">{t('program.moveWorkout')}</div>
              <Field label={t('program.targetDay')}>
                <Select
                  value={moveTargetDay}
                  onChange={(e) =>
                    setMoveTargetDay(Number(e.target.value) as DayOfWeekIndex)
                  }
                >
                  {([0, 1, 2, 3, 4, 5, 6] as DayOfWeekIndex[])
                    .filter((d) => d !== selectedDayIdx)
                    .map((d) => {
                      const r = activeSlots[d].routineId
                        ? localName(routinesMap.get(activeSlots[d].routineId!), lang)
                        : t('program.restDay');
                      return (
                        <option key={d} value={d}>
                          {t(`day.${d}`)} — {r}
                        </option>
                      );
                    })}
                </Select>
              </Field>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                  variant="primary"
                  icon={<ArrowLeftRight className="h-4 w-4" aria-hidden />}
                  onClick={() =>
                    handleExecuteMoveOrSwap(selectedDayIdx, moveTargetDay, 'swap')
                  }
                >
                  {t('program.swapDays')}
                </Button>
                <Button
                  variant="secondary"
                  icon={<Calendar className="h-4 w-4" aria-hidden />}
                  onClick={() =>
                    handleExecuteMoveOrSwap(selectedDayIdx, moveTargetDay, 'move')
                  }
                >
                  {t('program.moveHere')}
                </Button>
              </div>
            </div>

            {selectedDayRoutine && (
              <div className="space-y-2 border-t border-line pt-4">
                <Button
                  variant="secondary"
                  block
                  icon={<Edit3 className="h-4 w-4" aria-hidden />}
                  onClick={() => {
                    const rid = selectedDayRoutine.id;
                    setSelectedDayIdx(null);
                    setEditingRoutineId(rid);
                  }}
                >
                  {t('program.editExercises')}
                </Button>

                {selectedDayIdx === todayDayIdx && (
                  <Button
                    variant="primary"
                    block
                    icon={<Play className="h-4 w-4 fill-current" aria-hidden />}
                    onClick={() => {
                      const r = selectedDayRoutine;
                      setSelectedDayIdx(null);
                      startRoutineWorkout(
                        r,
                        `${localName(r, lang)} (${t('common.today')})`,
                        todayIso
                      );
                    }}
                  >
                    {t('program.trainTodayOnly')}
                  </Button>
                )}

                {scope === 'this_week' && selectedDayResolved && (
                  <Button
                    variant="secondary"
                    block
                    icon={<SkipForward className="h-4 w-4" aria-hidden />}
                    onClick={() => handleSkipDayThisWeek(selectedDayIdx)}
                  >
                    {selectedDayResolved.isSkippedOverride
                      ? t('program.restoreDay')
                      : t('program.skipDay')}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </Sheet>

      {/* Routine Editor Sheet */}
      <Sheet
        open={Boolean(editingRoutine)}
        onClose={() => setEditingRoutineId(null)}
        title={editingRoutine ? localName(editingRoutine, lang) : ''}
        size="lg"
        headerAction={
          editingRoutine && (
            <div className="flex items-center gap-1">
              <IconButton
                label={t('program.renameRoutine')}
                onClick={() =>
                  setRoutineTitleModal({
                    mode: 'rename',
                    routineId: editingRoutine.id,
                    name: editingRoutine.name,
                    subtitle: editingRoutine.subtitle ?? '',
                    kind: editingRoutine.kind === 'running' ? 'running' : 'strength',
                  })
                }
              >
                <Edit3 className="h-4 w-4" />
              </IconButton>
              <IconButton
                label={t('program.duplicate')}
                onClick={() => handleDuplicateRoutine(editingRoutine)}
              >
                <Copy className="h-4 w-4" />
              </IconButton>
              <IconButton
                label={t('program.deleteRoutine')}
                tone="danger"
                onClick={() => setConfirmDeleteRoutine(editingRoutine)}
              >
                <Trash2 className="h-4 w-4" />
              </IconButton>
            </div>
          )
        }
      >
        {editingRoutine && (
          <div className="space-y-4">
            {editingRoutine.kind === 'running' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={t('run.distance')}>
                  <Input
                    type="number"
                    min={0.5}
                    step="0.5"
                    value={editingRoutine.runningTarget?.distanceKm ?? 5}
                    onChange={(e) =>
                      db.routines.update(editingRoutine.id, {
                        runningTarget: {
                          distanceKm: Math.max(0.5, Number(e.target.value) || 5),
                          intensity: editingRoutine.runningTarget?.intensity ?? 'Easy',
                        },
                      })
                    }
                  />
                </Field>
                <Field label={t('run.effort')}>
                  <Select
                    value={editingRoutine.runningTarget?.intensity ?? 'Easy'}
                    onChange={(e) =>
                      db.routines.update(editingRoutine.id, {
                        runningTarget: {
                          distanceKm: editingRoutine.runningTarget?.distanceKm ?? 5,
                          intensity: e.target.value as
                            | 'Easy'
                            | 'Moderate'
                            | 'Tempo'
                            | 'Recovery',
                        },
                      })
                    }
                  >
                    <option value="Easy">{t('run.effort.Easy')}</option>
                    <option value="Moderate">{t('run.effort.Moderate')}</option>
                    <option value="Tempo">Tempo</option>
                    <option value="Recovery">Recovery</option>
                  </Select>
                </Field>
              </div>
            ) : (
              <>
                {editingRoutine.exercises.length === 0 ? (
                  <EmptyState
                    icon={<Dumbbell className="h-5 w-5" />}
                    title={t('program.noExercisesYet')}
                  />
                ) : (
                  <div className="space-y-3">
                    {editingRoutine.exercises.map((item, idx) => {
                      const def = exercisesMap.get(item.exerciseId);
                      return (
                        <Card
                          key={item.id}
                          inset
                          className={`space-y-3 p-3.5 ${!item.enabled ? 'opacity-60' : ''}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-bold">
                                {def ? localName(def, lang) : item.exerciseId}
                              </div>
                              {def && (
                                <div className="text-xs text-ink-2">
                                  {t(`conv.${def.weightConvention}.short`)}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              <IconButton
                                label={
                                  item.enabled
                                    ? t('program.enabled')
                                    : t('program.disabled')
                                }
                                onClick={() =>
                                  updateRoutineExercises(
                                    editingRoutine,
                                    editingRoutine.exercises.map((x) =>
                                      x.id === item.id
                                        ? { ...x, enabled: !x.enabled }
                                        : x
                                    )
                                  )
                                }
                              >
                                {item.enabled ? (
                                  <Eye className="h-4 w-4" />
                                ) : (
                                  <EyeOff className="h-4 w-4" />
                                )}
                              </IconButton>

                              <IconButton
                                label={t('workout.replaceExercise')}
                                onClick={() =>
                                  setPickerState({
                                    open: true,
                                    mode: 'replace',
                                    routineId: editingRoutine.id,
                                    targetItemId: item.id,
                                    replacingDef: def ?? null,
                                  })
                                }
                              >
                                <RefreshCw className="h-4 w-4" />
                              </IconButton>

                              <IconButton
                                label={t('workout.moveUp')}
                                disabled={idx === 0}
                                onClick={() => {
                                  const copy = [...editingRoutine.exercises];
                                  const [m] = copy.splice(idx, 1);
                                  copy.splice(idx - 1, 0, m);
                                  updateRoutineExercises(editingRoutine, copy);
                                }}
                              >
                                <ArrowUp className="h-4 w-4" />
                              </IconButton>

                              <IconButton
                                label={t('workout.moveDown')}
                                disabled={idx === editingRoutine.exercises.length - 1}
                                onClick={() => {
                                  const copy = [...editingRoutine.exercises];
                                  const [m] = copy.splice(idx, 1);
                                  copy.splice(idx + 1, 0, m);
                                  updateRoutineExercises(editingRoutine, copy);
                                }}
                              >
                                <ArrowDown className="h-4 w-4" />
                              </IconButton>

                              <IconButton
                                label={t('common.remove')}
                                tone="danger"
                                onClick={() =>
                                  updateRoutineExercises(
                                    editingRoutine,
                                    editingRoutine.exercises.filter(
                                      (x) => x.id !== item.id
                                    )
                                  )
                                }
                              >
                                <Trash2 className="h-4 w-4" />
                              </IconButton>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                            <Field label={t('program.sets')}>
                              <Input
                                type="number"
                                min={1}
                                max={20}
                                value={item.targetSets}
                                onChange={(e) => {
                                  const v = Math.max(1, Number(e.target.value) || 1);
                                  updateRoutineExercises(
                                    editingRoutine,
                                    editingRoutine.exercises.map((x) =>
                                      x.id === item.id ? { ...x, targetSets: v } : x
                                    )
                                  );
                                }}
                              />
                            </Field>

                            <Field label={t('program.targetReps')}>
                              <Input
                                type="number"
                                min={1}
                                max={100}
                                value={item.targetReps}
                                onChange={(e) => {
                                  const v = Math.max(1, Number(e.target.value) || 1);
                                  updateRoutineExercises(
                                    editingRoutine,
                                    editingRoutine.exercises.map((x) =>
                                      x.id === item.id ? { ...x, targetReps: v } : x
                                    )
                                  );
                                }}
                              />
                            </Field>

                            <Field label={t('program.weightKg')}>
                              <Input
                                type="number"
                                min={0}
                                step="0.5"
                                value={item.recommendedWeightKg}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  updateRoutineExercises(
                                    editingRoutine,
                                    editingRoutine.exercises.map((x) =>
                                      x.id === item.id
                                        ? { ...x, recommendedWeightKg: v }
                                        : x
                                    )
                                  );
                                }}
                              />
                            </Field>

                            <Field label={t('program.repRangeMin')}>
                              <Input
                                type="number"
                                min={1}
                                max={100}
                                value={item.repRangeMin ?? item.targetReps}
                                onChange={(e) => {
                                  const v = Math.max(1, Number(e.target.value) || 1);
                                  updateRoutineExercises(
                                    editingRoutine,
                                    editingRoutine.exercises.map((x) =>
                                      x.id === item.id ? { ...x, repRangeMin: v } : x
                                    )
                                  );
                                }}
                              />
                            </Field>

                            <Field label={t('program.repRangeMax')}>
                              <Input
                                type="number"
                                min={1}
                                max={100}
                                value={item.repRangeMax ?? item.targetReps}
                                onChange={(e) => {
                                  const v = Math.max(1, Number(e.target.value) || 1);
                                  updateRoutineExercises(
                                    editingRoutine,
                                    editingRoutine.exercises.map((x) =>
                                      x.id === item.id ? { ...x, repRangeMax: v } : x
                                    )
                                  );
                                }}
                              />
                            </Field>

                            <Field label={t('program.restSec')}>
                              <Input
                                type="number"
                                min={0}
                                step={15}
                                value={item.restSeconds}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  updateRoutineExercises(
                                    editingRoutine,
                                    editingRoutine.exercises.map((x) =>
                                      x.id === item.id ? { ...x, restSeconds: v } : x
                                    )
                                  );
                                }}
                              />
                            </Field>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}

                <Button
                  variant="secondary"
                  block
                  icon={<Plus className="h-4 w-4" aria-hidden />}
                  onClick={() =>
                    setPickerState({
                      open: true,
                      mode: 'add',
                      routineId: editingRoutine.id,
                    })
                  }
                >
                  {t('program.addExercise')}
                </Button>
              </>
            )}
          </div>
        )}
      </Sheet>

      {/* Create / Rename Routine Sheet */}
      <Sheet
        open={Boolean(routineTitleModal)}
        onClose={() => setRoutineTitleModal(null)}
        title={
          routineTitleModal?.mode === 'create'
            ? t('program.newRoutine')
            : t('program.renameRoutine')
        }
        size="sm"
      >
        {routineTitleModal && (
          <form onSubmit={handleSaveRoutineTitleModal} className="space-y-4">
            <Field label={`${t('program.routineName')} *`}>
              <Input
                type="text"
                required
                value={routineTitleModal.name}
                onChange={(e) =>
                  setRoutineTitleModal({ ...routineTitleModal, name: e.target.value })
                }
              />
            </Field>
            <Field label={t('program.routineFocus')}>
              <Input
                type="text"
                value={routineTitleModal.subtitle}
                onChange={(e) =>
                  setRoutineTitleModal({
                    ...routineTitleModal,
                    subtitle: e.target.value,
                  })
                }
              />
            </Field>
            {routineTitleModal.mode === 'create' && (
              <Field label={t('program.routineType')}>
                <Select
                  value={routineTitleModal.kind}
                  onChange={(e) =>
                    setRoutineTitleModal({
                      ...routineTitleModal,
                      kind: e.target.value as 'strength' | 'running',
                    })
                  }
                >
                  <option value="strength">{t('program.typeStrength')}</option>
                  <option value="running">{t('program.typeRunning')}</option>
                </Select>
              </Field>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setRoutineTitleModal(null)}>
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
        )}
      </Sheet>

      {/* Delete Routine Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmDeleteRoutine)}
        title={t('program.deleteRoutine')}
        body={t('program.deleteRoutineBody')}
        confirmLabel={t('common.delete')}
        onCancel={() => setConfirmDeleteRoutine(null)}
        onConfirm={() => confirmDeleteRoutine && handleDeleteRoutine(confirmDeleteRoutine)}
      />

      {/* Exercise Picker */}
      {pickerState && (
        <ExercisePickerModal
          isOpen={pickerState.open}
          onClose={() => setPickerState(null)}
          onSelect={handleRoutineExercisePicked}
          exercises={exercises}
          title={
            pickerState.mode === 'replace'
              ? t('workout.replaceExercise')
              : t('program.addExercise')
          }
          replacingExercise={pickerState.replacingDef}
          onOpenCreateCustom={() => {
            setPickerState(null);
            setIsExerciseLibraryModalOpen(true);
          }}
        />
      )}
    </div>
  );
}
