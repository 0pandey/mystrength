import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Trash2,
  X,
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
import {
  addDaysIso,
  DAY_NAMES_EN,
  DAY_NAMES_TH,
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
import { getShortConventionBadge } from '../../services/weightCalculations';
import { ExercisePickerModal } from '../common/ExercisePickerModal';

type EditScope = 'template' | 'this_week';

export function ProgramScreen() {
  const {
    settings,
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

  const lang = settings.language;
  const todayIso = toLocalIsoDate();
  const todayDayIdx = getDayOfWeekIndex(todayIso);
  const currentWeekMonday = getWeekStartMonday(todayIso);

  const [scope, setScope] = useState<EditScope>('template');
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [dragFromDay, setDragFromDay] = useState<DayOfWeekIndex | null>(null);

  // Move / Swap Dialog state
  const [moveSwapModal, setMoveSwapModal] = useState<{
    fromDay: DayOfWeekIndex;
    toDay: DayOfWeekIndex;
  } | null>(null);

  // Routine rename / create dialog
  const [routineTitleModal, setRoutineTitleModal] = useState<{
    mode: 'create' | 'rename';
    routineId?: string;
    name: string;
    subtitle: string;
    kind: 'strength' | 'running';
  } | null>(null);

  // Exercise picker inside routine editor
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

  const handleAssignDayRoutine = async (
    dayIndex: DayOfWeekIndex,
    value: string
  ) => {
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

  const handleExecuteMoveOrSwap = async (mode: 'move' | 'swap') => {
    if (!moveSwapModal) return;
    const next = moveOrSwapSlot(
      activeSlots,
      moveSwapModal.fromDay,
      moveSwapModal.toDay,
      mode
    );
    await saveSlotsForActiveScope(next);
    setMoveSwapModal(null);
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
      // Remove any skipped workout record for that date
      const skippedRecs = workouts.filter(
        (w) => w.date === targetDate && w.status === 'skipped'
      );
      for (const sr of skippedRecs) {
        await db.workouts.delete(sr.id);
      }
    } else {
      nextSkipped[targetDate] = {
        reason: 'Skipped via Program schedule',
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
          notes: 'Workout marked skipped for this date',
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

  const handleResetThisWeekOverride = async () => {
    await db.weekOverrides.delete(currentWeekMonday);
  };

  // Routine CRUD operations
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
        accentColor: 'violet',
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
      name: `${routine.name} (Copy)`,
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
        // Clear any template slots referencing deleted routine -> Rest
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
    if (editingRoutineId === routine.id) {
      setEditingRoutineId(null);
    }
  };

  // Routine Exercise Item mutations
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

  const dayNames = lang === 'th' ? DAY_NAMES_TH : DAY_NAMES_EN;
  const scheduledTrainingDaysCount = activeSlots.filter((s) => Boolean(s.routineId)).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-50">
            Program & Schedule
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {scheduledTrainingDaysCount} training days / week · Full control without losing history
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsExerciseLibraryModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <BookOpen className="w-3.5 h-3.5 text-blue-500" />
          Exercise Library
        </button>
      </div>

      {/* Scope Switcher: Recurring Weekly Template vs This Week Only */}
      <div className="p-1.5 rounded-2xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setScope('template')}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
            scope === 'template'
              ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Recurring Weekly Template
        </button>
        <button
          type="button"
          onClick={() => setScope('this_week')}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
            scope === 'this_week'
              ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <span>This Week Only</span>
          {currentWeekOverride && (
            <span className="w-2 h-2 rounded-full bg-amber-500" />
          )}
        </button>
      </div>

      {scope === 'this_week' && (
        <div className="px-3.5 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-700 dark:text-blue-300">
          <span>
            Editing week of <strong>{currentWeekMonday}</strong> only. Your recurring template remains untouched.
          </span>
          {currentWeekOverride && (
            <button
              type="button"
              onClick={handleResetThisWeekOverride}
              className="inline-flex items-center gap-1 font-bold underline"
            >
              <RotateCcw className="w-3 h-3" />
              Revert to Template
            </button>
          )}
        </div>
      )}

      {/* Informative Non-Blocking Recovery Conflict Warnings */}
      {recoveryWarnings.length > 0 && (
        <div className="space-y-2">
          {recoveryWarnings.map((w) => (
            <div
              key={w.id}
              className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-amber-800 dark:text-amber-200">
                  {w.title}
                </div>
                <p className="text-amber-700/90 dark:text-amber-300/90 leading-relaxed">
                  {w.detail}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Mon–Sun Weekly Schedule Cards (Supports Drag & Drop AND Accessible Move/Swap Dialog) */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
        {activeSlots.map((slot) => {
          const dayIdx = slot.dayIndex;
          const assignedRoutine = slot.routineId
            ? routinesMap.get(slot.routineId) ?? null
            : null;
          const resolvedDay = resolvedThisWeek[dayIdx];
          const isToday = dayIdx === todayDayIdx;
          const dateLabel = addDaysIso(currentWeekMonday, dayIdx);

          return (
            <div
              key={dayIdx}
              draggable
              onDragStart={() => setDragFromDay(dayIdx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragFromDay !== null && dragFromDay !== dayIdx) {
                  setMoveSwapModal({ fromDay: dragFromDay, toDay: dayIdx });
                }
                setDragFromDay(null);
              }}
              className={`p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                isToday ? 'bg-blue-500/5' : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-12 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 text-xs font-bold ${
                    assignedRoutine
                      ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  <span>{dayNames[dayIdx].slice(0, 3)}</span>
                  {scope === 'this_week' && (
                    <span className="text-[10px] font-normal opacity-80 tabular-nums">
                      {dateLabel.slice(5)}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Assign workout for ${DAY_NAMES_EN[dayIdx]}`}
                      value={
                        slot.routineId
                          ? slot.routineId
                          : slot.restLabel === 'Complete Rest'
                            ? '__COMPLETE_REST__'
                            : '__REST__'
                      }
                      onChange={(e) => handleAssignDayRoutine(dayIdx, e.target.value)}
                      className="text-sm font-bold bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 rounded-lg py-0.5 pr-2 max-w-full truncate cursor-pointer"
                    >
                      <optgroup label="Rest & Recovery">
                        <option value="__REST__">Rest Day</option>
                        <option value="__COMPLETE_REST__">Complete Rest</option>
                      </optgroup>
                      <optgroup label="Workout Routines">
                        {activeRoutines.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                    {isToday && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-600 text-white shrink-0">
                        TODAY
                      </span>
                    )}
                    {scope === 'this_week' && resolvedDay.isSkippedOverride && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 shrink-0">
                        SKIPPED
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {assignedRoutine
                      ? assignedRoutine.kind === 'running'
                        ? `${assignedRoutine.runningTarget?.distanceKm ?? 5} km · ${
                            assignedRoutine.runningTarget?.intensity ?? 'Easy'
                          }`
                        : `${assignedRoutine.exercises.filter((i) => i.enabled).length} exercises`
                      : 'Active recovery, walking & nutrition'}
                  </div>
                </div>
              </div>

              {/* Day Actions: Move/Swap, Edit Routine, Skip/Reschedule, Today-Only Start */}
              <div className="flex flex-wrap items-center gap-1.5 pl-15 sm:pl-0">
                <button
                  type="button"
                  onClick={() =>
                    setMoveSwapModal({
                      fromDay: dayIdx,
                      toDay: ((dayIdx + 1) % 7) as DayOfWeekIndex,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Move / Swap
                </button>

                {assignedRoutine && (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditingRoutineId(assignedRoutine.id)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      Exercises
                    </button>

                    {scope === 'this_week' && (
                      <button
                        type="button"
                        onClick={() => handleSkipDayThisWeek(dayIdx)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                          resolvedDay.isSkippedOverride
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <SkipForward className="w-3 h-3" />
                        {resolvedDay.isSkippedOverride ? 'Unskip' : 'Skip'}
                      </button>
                    )}

                    {isToday && (
                      <button
                        type="button"
                        onClick={() =>
                          startRoutineWorkout(
                            assignedRoutine,
                            `${assignedRoutine.name} (Today)`,
                            todayIso
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-500"
                        title="Start and customize today's session only without altering template"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        Today Only
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Routines Library & Custom Routine Editor */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Workout Routines ({activeRoutines.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap any routine to customize exercises, sets, rep ranges, weights & rest
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setRoutineTitleModal({
                mode: 'create',
                name: '',
                subtitle: '',
                kind: 'strength',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-500"
          >
            <Plus className="w-3.5 h-3.5" />
            New Routine
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {activeRoutines.map((routine) => {
            const isExpanded = editingRoutine?.id === routine.id;
            return (
              <div
                key={routine.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden"
              >
                <div className="p-4 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingRoutineId(isExpanded ? null : routine.id)
                    }
                    className="text-left flex-1 min-w-0"
                  >
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                        {routine.name}
                      </h3>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {routine.kind}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {routine.kind === 'running'
                        ? `${routine.runningTarget?.distanceKm ?? 5} km · ${
                            routine.runningTarget?.intensity ?? 'Easy'
                          }`
                        : routine.exercises
                            .map((i) => exercisesMap.get(i.exerciseId)?.name)
                            .filter(Boolean)
                            .join(' · ') || 'No exercises yet — tap to add'}
                    </p>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        startRoutineWorkout(routine, undefined, todayIso)
                      }
                      className="p-2 rounded-lg bg-blue-600/12 text-blue-600 dark:text-blue-400 hover:bg-blue-600/20"
                      title="Start this routine now"
                      aria-label={`Start ${routine.name}`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRoutineTitleModal({
                          mode: 'rename',
                          routineId: routine.id,
                          name: routine.name,
                          subtitle: routine.subtitle ?? '',
                          kind: routine.kind === 'running' ? 'running' : 'strength',
                        })
                      }
                      className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      title="Rename routine"
                      aria-label={`Rename ${routine.name}`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateRoutine(routine)}
                      className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      title="Duplicate routine"
                      aria-label={`Duplicate ${routine.name}`}
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoutine(routine)}
                      className="p-2 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
                      title="Delete routine (preserves historical logs)"
                      aria-label={`Delete ${routine.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Expanded Routine Exercise Editor */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3 bg-slate-50/50 dark:bg-slate-950/30">
                    {routine.kind === 'running' ? (
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Target Distance (km)
                          </label>
                          <input
                            type="number"
                            min={0.5}
                            step="0.5"
                            value={routine.runningTarget?.distanceKm ?? 5}
                            onChange={(e) =>
                              db.routines.update(routine.id, {
                                runningTarget: {
                                  distanceKm: Math.max(0.5, Number(e.target.value) || 5),
                                  intensity: routine.runningTarget?.intensity ?? 'Easy',
                                },
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl text-sm font-bold tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Target Intensity
                          </label>
                          <select
                            value={routine.runningTarget?.intensity ?? 'Easy'}
                            onChange={(e) =>
                              db.routines.update(routine.id, {
                                runningTarget: {
                                  distanceKm: routine.runningTarget?.distanceKm ?? 5,
                                  intensity: e.target.value as
                                    | 'Easy'
                                    | 'Moderate'
                                    | 'Tempo'
                                    | 'Recovery',
                                },
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl text-sm font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          >
                            <option value="Easy">Easy</option>
                            <option value="Recovery">Recovery</option>
                            <option value="Moderate">Moderate</option>
                            <option value="Tempo">Tempo</option>
                          </select>
                        </div>
                      </div>
                    ) : (
                      <>
                        {routine.exercises.length === 0 && (
                          <div className="py-4 text-center text-xs text-slate-500">
                            No exercises in this routine yet. Add one below!
                          </div>
                        )}

                        {routine.exercises.map((item, idx) => {
                          const def = exercisesMap.get(item.exerciseId);
                          return (
                            <div
                              key={item.id}
                              className={`p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 ${
                                !item.enabled ? 'opacity-55' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {def?.name ?? item.exerciseId}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {def
                                      ? `${def.category} · ${getShortConventionBadge(
                                          def.weightConvention
                                        )}`
                                      : ''}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = routine.exercises.map((x) =>
                                        x.id === item.id
                                          ? {
                                              ...x,
                                              temporarilySkipped: !x.temporarilySkipped,
                                            }
                                          : x
                                      );
                                      updateRoutineExercises(routine, next);
                                    }}
                                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                                      item.temporarilySkipped
                                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    }`}
                                    title="Temporarily skip next session"
                                  >
                                    {item.temporarilySkipped ? 'Skipped' : 'Temp Skip'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = routine.exercises.map((x) =>
                                        x.id === item.id
                                          ? { ...x, enabled: !x.enabled }
                                          : x
                                      );
                                      updateRoutineExercises(routine, next);
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                    title={item.enabled ? 'Disable exercise' : 'Enable exercise'}
                                  >
                                    {item.enabled ? (
                                      <Eye className="w-3.5 h-3.5" />
                                    ) : (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPickerState({
                                        open: true,
                                        mode: 'replace',
                                        routineId: routine.id,
                                        targetItemId: item.id,
                                        replacingDef: def ?? null,
                                      })
                                    }
                                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                    title="Replace exercise"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => {
                                      const copy = [...routine.exercises];
                                      const [m] = copy.splice(idx, 1);
                                      copy.splice(idx - 1, 0, m);
                                      updateRoutineExercises(routine, copy);
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                                    aria-label="Move up"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={idx === routine.exercises.length - 1}
                                    onClick={() => {
                                      const copy = [...routine.exercises];
                                      const [m] = copy.splice(idx, 1);
                                      copy.splice(idx + 1, 0, m);
                                      updateRoutineExercises(routine, copy);
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                                    aria-label="Move down"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = routine.exercises.filter(
                                        (x) => x.id !== item.id
                                      );
                                      updateRoutineExercises(routine, next);
                                    }}
                                    className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                    title="Remove from routine (keeps historical logs)"
                                    aria-label={`Remove ${def?.name ?? 'exercise'}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Editable Sets, Reps, Rep Range, Weight, Rest */}
                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                                <div>
                                  <label className="block text-[10px] text-slate-500 mb-0.5">
                                    Sets
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={20}
                                    value={item.targetSets}
                                    onChange={(e) => {
                                      const v = Math.max(1, Number(e.target.value) || 1);
                                      updateRoutineExercises(
                                        routine,
                                        routine.exercises.map((x) =>
                                          x.id === item.id ? { ...x, targetSets: v } : x
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold tabular-nums"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[10px] text-slate-500 mb-0.5">
                                    Target Reps
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={item.targetReps}
                                    onChange={(e) => {
                                      const v = Math.max(1, Number(e.target.value) || 1);
                                      updateRoutineExercises(
                                        routine,
                                        routine.exercises.map((x) =>
                                          x.id === item.id ? { ...x, targetReps: v } : x
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold tabular-nums"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[10px] text-slate-500 mb-0.5">
                                    Range (Min–Max)
                                  </label>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={1}
                                      max={100}
                                      value={item.repRangeMin ?? item.targetReps}
                                      onChange={(e) => {
                                        const v = Math.max(1, Number(e.target.value) || 1);
                                        updateRoutineExercises(
                                          routine,
                                          routine.exercises.map((x) =>
                                            x.id === item.id
                                              ? { ...x, repRangeMin: v }
                                              : x
                                          )
                                        );
                                      }}
                                      className="w-full px-1.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold tabular-nums text-center"
                                    />
                                    <span>–</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={100}
                                      value={item.repRangeMax ?? item.targetReps}
                                      onChange={(e) => {
                                        const v = Math.max(1, Number(e.target.value) || 1);
                                        updateRoutineExercises(
                                          routine,
                                          routine.exercises.map((x) =>
                                            x.id === item.id
                                              ? { ...x, repRangeMax: v }
                                              : x
                                          )
                                        );
                                      }}
                                      className="w-full px-1.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold tabular-nums text-center"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] text-slate-500 mb-0.5">
                                    Weight (kg)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.5"
                                    value={item.recommendedWeightKg}
                                    onChange={(e) => {
                                      const v = Math.max(0, Number(e.target.value) || 0);
                                      updateRoutineExercises(
                                        routine,
                                        routine.exercises.map((x) =>
                                          x.id === item.id
                                            ? { ...x, recommendedWeightKg: v }
                                            : x
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold tabular-nums"
                                  />
                                </div>

                                <div className="col-span-2 sm:col-span-1">
                                  <label className="block text-[10px] text-slate-500 mb-0.5">
                                    Rest (sec)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step={15}
                                    value={item.restSeconds}
                                    onChange={(e) => {
                                      const v = Math.max(0, Number(e.target.value) || 0);
                                      updateRoutineExercises(
                                        routine,
                                        routine.exercises.map((x) =>
                                          x.id === item.id ? { ...x, restSeconds: v } : x
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold tabular-nums"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() =>
                            setPickerState({
                              open: true,
                              mode: 'add',
                              routineId: routine.id,
                            })
                          }
                          className="w-full py-2.5 rounded-xl border border-dashed border-blue-500/40 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-500/5 flex items-center justify-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Exercise to {routine.name}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Move vs Swap Modal (Explicit Choice, Never Silently Overwrites!) */}
      {moveSwapModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Move or Swap Workout Day"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                Move or Swap {DAY_NAMES_EN[moveSwapModal.fromDay]}
              </h3>
              <button
                type="button"
                onClick={() => setMoveSwapModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              Source ({DAY_NAMES_EN[moveSwapModal.fromDay]}):{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {activeSlots[moveSwapModal.fromDay].routineId
                  ? routinesMap.get(activeSlots[moveSwapModal.fromDay].routineId!)?.name
                  : activeSlots[moveSwapModal.fromDay].restLabel ?? 'Rest'}
              </strong>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Target Day ({scope === 'template' ? 'Recurring Template' : 'This Week Only'})
              </label>
              <select
                value={moveSwapModal.toDay}
                onChange={(e) =>
                  setMoveSwapModal({
                    ...moveSwapModal,
                    toDay: Number(e.target.value) as DayOfWeekIndex,
                  })
                }
                className="w-full px-3 py-2.5 rounded-xl text-sm font-semibold bg-slate-100 dark:bg-slate-800"
              >
                {([0, 1, 2, 3, 4, 5, 6] as DayOfWeekIndex[])
                  .filter((d) => d !== moveSwapModal.fromDay)
                  .map((d) => {
                    const r = activeSlots[d].routineId
                      ? routinesMap.get(activeSlots[d].routineId!)?.name
                      : activeSlots[d].restLabel ?? 'Rest';
                    return (
                      <option key={d} value={d}>
                        {DAY_NAMES_EN[d]} — Currently: {r}
                      </option>
                    );
                  })}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleExecuteMoveOrSwap('swap')}
                className="p-3 rounded-xl border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-left space-y-1 transition-colors"
              >
                <div className="text-xs font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Swap Both Days
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Exchanges {DAY_NAMES_EN[moveSwapModal.fromDay]} and{' '}
                  {DAY_NAMES_EN[moveSwapModal.toDay]} without losing either.
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleExecuteMoveOrSwap('move')}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-left space-y-1 transition-colors"
              >
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  Move to {DAY_NAMES_EN[moveSwapModal.toDay]}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Places workout on {DAY_NAMES_EN[moveSwapModal.toDay]} and sets{' '}
                  {DAY_NAMES_EN[moveSwapModal.fromDay]} to Rest.
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Rename Routine Modal */}
      {routineTitleModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveRoutineTitleModal}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {routineTitleModal.mode === 'create'
                  ? 'Create Custom Routine'
                  : 'Rename Routine'}
              </h3>
              <button
                type="button"
                onClick={() => setRoutineTitleModal(null)}
                className="p-1.5 rounded-lg text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Routine Name *</label>
              <input
                type="text"
                required
                value={routineTitleModal.name}
                onChange={(e) =>
                  setRoutineTitleModal({ ...routineTitleModal, name: e.target.value })
                }
                placeholder="e.g. Upper Hypertrophy / Extra Bench"
                className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Subtitle (Optional)</label>
              <input
                type="text"
                value={routineTitleModal.subtitle}
                onChange={(e) =>
                  setRoutineTitleModal({
                    ...routineTitleModal,
                    subtitle: e.target.value,
                  })
                }
                placeholder="Focus or notes"
                className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
              />
            </div>

            {routineTitleModal.mode === 'create' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Session Type</label>
                <select
                  value={routineTitleModal.kind}
                  onChange={(e) =>
                    setRoutineTitleModal({
                      ...routineTitleModal,
                      kind: e.target.value as 'strength' | 'running',
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                >
                  <option value="strength">Strength / Gym Resistance</option>
                  <option value="running">Running / Cardio</option>
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRoutineTitleModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white"
              >
                <Check className="w-3.5 h-3.5" />
                Save Routine
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Exercise Picker for Routine */}
      {pickerState && (
        <ExercisePickerModal
          isOpen={pickerState.open}
          onClose={() => setPickerState(null)}
          onSelect={handleRoutineExercisePicked}
          exercises={exercises}
          title={
            pickerState.mode === 'replace'
              ? 'Replace Routine Exercise'
              : 'Add Exercise to Routine'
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
