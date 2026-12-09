import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
} from 'lucide-react';
import type {
  ExerciseDefinition,
  LoggedExercise,
  LoggedSet,
  RirValue,
  WorkoutRecord,
} from '../../types';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import { localName, useT } from '../../i18n';
import { resolveDateSchedule } from '../../services/scheduleService';
import { calculateTotalBarbellLoadKg } from '../../services/weightCalculations';
import { makeId } from '../../services/workoutWorkflow';
import {
  addDaysIso,
  formatHumanDate,
  getWeekStartMonday,
  toLocalIsoDate,
} from '../../utils/dates';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Input,
  ListGroup,
  ListRow,
  Select,
  Sheet,
  toast,
} from '../ui';
import { ExercisePickerModal } from '../common/ExercisePickerModal';

export function LogScreen({ onOpenSettings }: { onOpenSettings: () => void }) {
  const {
    settings,
    exercises,
    exercisesMap,
    routinesMap,
    weeklyTemplate,
    weekOverridesMap,
    workouts,
    trainingWorkouts,
    latestBodyWeightKg,
  } = useApp();

  const { t, lang } = useT();
  const todayIso = toLocalIsoDate();
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: 'add' | 'replace';
    targetExId?: string;
    replacingDef?: ExerciseDefinition | null;
  }>({ open: false, mode: 'add' });

  const [menuExId, setMenuExId] = useState<string | null>(null);
  const [confirmDeleteSet, setConfirmDeleteSet] = useState<{
    exId: string;
    setId: string;
  } | null>(null);

  // Local draft inputs for adding a new set per exerciseId
  const [drafts, setDrafts] = useState<
    Record<string, { weight: string; reps: string; rir: RirValue }>
  >({});

  const weekStart = getWeekStartMonday(selectedDate);
  const schedule = useMemo(
    () =>
      resolveDateSchedule({
        date: selectedDate,
        template: weeklyTemplate,
        weekOverride: weekOverridesMap.get(weekStart) ?? null,
        routinesMap,
        workouts,
      }),
    [selectedDate, weeklyTemplate, weekOverridesMap, weekStart, routinesMap, workouts]
  );

  // Existing WorkoutRecord for selectedDate (non-baseline, non-skipped)
  const dayRecord = useMemo(
    () =>
      trainingWorkouts.find(
        (w) => w.date === selectedDate && w.status !== 'skipped'
      ) ?? null,
    [trainingWorkouts, selectedDate]
  );

  // Helper: find last recorded working set(s) for an exercise before selectedDate
  const getLastPerformance = (exerciseId: string) => {
    for (const w of trainingWorkouts) {
      if (w.status === 'skipped' || w.date > selectedDate) continue;
      if (w.id === dayRecord?.id) continue;
      const ex = w.exercises.find((e) => e.exerciseId === exerciseId && !e.skipped);
      if (!ex) continue;
      const done = ex.sets.filter((s) => s.completed && s.classification === 'working');
      if (done.length === 0) continue;
      const lastSet = done[done.length - 1];
      return {
        summary: done.map((s) => `${s.weightKg}×${s.reps}`).join(', '),
        weightKg: lastSet.weightKg,
        reps: lastSet.reps,
      };
    }
    return null;
  };

  // Build visible exercise list: recorded exercises for the day + any unlogged planned exercises
  const visibleExercises = useMemo(() => {
    const recorded = dayRecord?.exercises ?? [];
    const recordedIds = new Set(recorded.map((e) => e.exerciseId));
    const plannedItems =
      schedule.routine?.kind !== 'running'
        ? (schedule.routine?.exercises ?? []).filter(
            (i) => i.enabled && !i.temporarilySkipped && !recordedIds.has(i.exerciseId)
          )
        : [];

    const unloggedFromPlan: LoggedExercise[] = plannedItems
      .map((item) => {
        const def = exercisesMap.get(item.exerciseId);
        if (!def) return null;
        return {
          id: `planned-${item.exerciseId}`,
          exerciseId: def.id,
          exerciseNameSnapshot: def.name,
          equipmentSnapshot: def.equipment,
          weightConventionSnapshot: def.weightConvention,
          barbellWeightKgSnapshot: settings.barbellWeightKg,
          startingResistanceKgSnapshot: def.startingResistanceKg,
          targetSets: item.targetSets,
          targetReps: item.targetReps,
          repRangeMin: item.repRangeMin,
          repRangeMax: item.repRangeMax,
          recommendedWeightKg: item.recommendedWeightKg,
          restSeconds: item.restSeconds,
          skipped: false,
          sets: [],
        } as LoggedExercise;
      })
      .filter((x): x is LoggedExercise => Boolean(x));

    return [...recorded, ...unloggedFromPlan];
  }, [dayRecord, schedule.routine, exercisesMap, settings.barbellWeightKg]);

  const ensureDayRecord = async (): Promise<WorkoutRecord> => {
    if (dayRecord) return structuredClone(dayRecord);
    const now = new Date().toISOString();
    const fresh: WorkoutRecord = {
      id: makeId('wk'),
      date: selectedDate,
      startedAt: `${selectedDate}T12:00:00.000Z`,
      finishedAt: now,
      durationSeconds: 0,
      routineId: schedule.routine?.id ?? null,
      routineNameSnapshot: schedule.routine?.name ?? 'Training Log',
      kind: schedule.routine ? 'program' : 'custom',
      status: 'completed',
      workoutType: schedule.routine?.kind === 'running' ? 'running' : 'strength',
      exercises: [],
      bodyWeightKgSnapshot: latestBodyWeightKg,
      updatedAt: now,
    };
    await db.workouts.put(fresh);
    return fresh;
  };

  const getDraftFor = (ex: LoggedExercise) => {
    if (drafts[ex.exerciseId]) return drafts[ex.exerciseId];
    const lastSet = ex.sets[ex.sets.length - 1];
    if (lastSet) {
      return {
        weight: String(lastSet.weightKg),
        reps: String(lastSet.reps),
        rir: 'unknown' as RirValue,
      };
    }
    const prev = getLastPerformance(ex.exerciseId);
    if (prev) {
      return {
        weight: String(prev.weightKg),
        reps: String(prev.reps),
        rir: 'unknown' as RirValue,
      };
    }
    return {
      weight: String(ex.recommendedWeightKg ?? 0),
      reps: String(ex.targetReps || 5),
      rir: 'unknown' as RirValue,
    };
  };

  const handleAddSet = async (ex: LoggedExercise) => {
    const d = getDraftFor(ex);
    const weightKg = Math.max(0, Number(d.weight) || 0);
    const reps = Math.max(1, parseInt(d.reps, 10) || 1);
    const now = new Date().toISOString();

    const record = await ensureDayRecord();
    let target = record.exercises.find((e) => e.exerciseId === ex.exerciseId);
    if (!target) {
      target = {
        ...ex,
        id: makeId('lex'),
        sets: [],
      };
      record.exercises.push(target);
    }

    const nextSet: LoggedSet = {
      id: makeId('set'),
      setNumber: target.sets.length + 1,
      classification: 'working',
      weightKg,
      reps,
      rir: d.rir !== 'unknown' ? d.rir : undefined,
      completed: true,
      completedAt: now,
    };
    target.sets.push(nextSet);
    record.updatedAt = now;
    record.finishedAt = now;
    await db.workouts.put(record);
    toast(t('common.saved'));
  };

  const handleUpdateSet = async (
    exId: string,
    setId: string,
    patch: Partial<LoggedSet>
  ) => {
    if (!dayRecord) return;
    const copy = structuredClone(dayRecord);
    const ex = copy.exercises.find((e) => e.id === exId);
    if (!ex) return;
    ex.sets = ex.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s));
    copy.updatedAt = new Date().toISOString();
    await db.workouts.put(copy);
  };

  const handleDeleteSetConfirmed = async () => {
    if (!confirmDeleteSet || !dayRecord) return;
    const copy = structuredClone(dayRecord);
    const ex = copy.exercises.find((e) => e.id === confirmDeleteSet.exId);
    if (ex) {
      ex.sets = ex.sets
        .filter((s) => s.id !== confirmDeleteSet.setId)
        .map((s, idx) => ({ ...s, setNumber: idx + 1 }));
    }
    copy.updatedAt = new Date().toISOString();
    await db.workouts.put(copy);
    setConfirmDeleteSet(null);
  };

  const handlePickExercise = async (picked: ExerciseDefinition) => {
    const record = await ensureDayRecord();
    const now = new Date().toISOString();
    const built: LoggedExercise = {
      id: makeId('lex'),
      exerciseId: picked.id,
      exerciseNameSnapshot: picked.name,
      equipmentSnapshot: picked.equipment,
      weightConventionSnapshot: picked.weightConvention,
      barbellWeightKgSnapshot: settings.barbellWeightKg,
      startingResistanceKgSnapshot: picked.startingResistanceKg,
      targetSets: picked.defaultSets,
      targetReps: picked.defaultReps,
      repRangeMin: picked.repRangeMin,
      repRangeMax: picked.repRangeMax,
      recommendedWeightKg:
        picked.weightConvention === 'barbell'
          ? 10
          : picked.weightConvention === 'dumbbell'
            ? 5
            : 0,
      restSeconds: picked.defaultRestSeconds,
      skipped: false,
      sets: [],
    };

    if (pickerState.mode === 'replace' && pickerState.targetExId) {
      const idx = record.exercises.findIndex((e) => e.id === pickerState.targetExId);
      if (idx >= 0) {
        record.exercises[idx] = built;
      } else {
        record.exercises.push(built);
      }
    } else if (!record.exercises.some((e) => e.exerciseId === picked.id)) {
      record.exercises.push(built);
    }

    record.updatedAt = now;
    await db.workouts.put(record);
    setPickerState({ open: false, mode: 'add' });
  };

  const handleRemoveExerciseFromDay = async (exId: string) => {
    if (!dayRecord) return;
    const copy = structuredClone(dayRecord);
    copy.exercises = copy.exercises.filter((e) => e.id !== exId);
    copy.updatedAt = new Date().toISOString();
    await db.workouts.put(copy);
    setMenuExId(null);
  };

  const handleReorderExercise = async (exId: string, dir: -1 | 1) => {
    if (!dayRecord) return;
    const copy = structuredClone(dayRecord);
    const idx = copy.exercises.findIndex((e) => e.id === exId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= copy.exercises.length) return;
    const [moved] = copy.exercises.splice(idx, 1);
    copy.exercises.splice(nextIdx, 0, moved);
    copy.updatedAt = new Date().toISOString();
    await db.workouts.put(copy);
    setMenuExId(null);
  };

  const menuEx = menuExId ? visibleExercises.find((e) => e.id === menuExId) ?? null : null;
  const menuDef = menuEx ? exercisesMap.get(menuEx.exerciseId) ?? null : null;

  return (
    <div className="space-y-4">
      {/* Header: Title + Date Switcher + Settings Gear */}
      <header className="flex items-center justify-between gap-2 pt-1">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">MyStrength</h1>
          <p className="text-xs text-ink-2">
            {schedule.routine
              ? t('log.plannedLabel', { name: localName(schedule.routine, lang) })
              : t('log.restDay')}
          </p>
        </div>
        <IconButton label={t('nav.settings')} onClick={onOpenSettings}>
          <Settings className="h-5 w-5" />
        </IconButton>
      </header>

      {/* Date Navigation Bar */}
      <Card className="flex items-center justify-between gap-2 p-2">
        <IconButton
          label={t('common.back')}
          onClick={() => setSelectedDate(addDaysIso(selectedDate, -1))}
        >
          <ChevronLeft className="h-5 w-5" />
        </IconButton>

        <div className="flex min-w-0 flex-1 flex-col items-center">
          <input
            type="date"
            aria-label={t('history.date')}
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="bg-transparent text-center text-sm font-bold text-ink focus:outline-none"
          />
          <span className="text-xs text-ink-2">
            {selectedDate === todayIso
              ? `${t('common.today')} · ${formatHumanDate(selectedDate, lang)}`
              : formatHumanDate(selectedDate, lang)}
          </span>
        </div>

        <IconButton
          label="Next"
          onClick={() => setSelectedDate(addDaysIso(selectedDate, 1))}
        >
          <ChevronRight className="h-5 w-5" />
        </IconButton>
      </Card>

      {/* Empty State */}
      {visibleExercises.length === 0 ? (
        <Card>
          <EmptyState
            title={t('log.emptyTitle')}
            body={t('log.emptyBody')}
            action={
              <Button
                variant="primary"
                icon={<Plus className="h-4 w-4" aria-hidden />}
                onClick={() => setPickerState({ open: true, mode: 'add' })}
              >
                {t('log.addExercise')}
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {visibleExercises.map((ex) => {
            const def = exercisesMap.get(ex.exerciseId);
            const prev = getLastPerformance(ex.exerciseId);
            const draft = getDraftFor(ex);
            const weightLabel = t(`conv.${ex.weightConventionSnapshot}`);
            const isRecorded = Boolean(
              dayRecord?.exercises.some((r) => r.id === ex.id)
            );

            return (
              <Card key={ex.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold">
                      {def ? localName(def, lang) : ex.exerciseNameSnapshot}
                    </h2>
                    <div className="mt-0.5 space-y-0.5 text-xs text-ink-2">
                      {ex.targetSets > 0 && ex.recommendedWeightKg !== undefined && (
                        <div className="tabular-nums">
                          {t('log.target', {
                            sets: ex.targetSets,
                            reps: ex.targetReps,
                            weight: ex.recommendedWeightKg,
                          })}
                        </div>
                      )}
                      {prev && (
                        <div className="tabular-nums">
                          {t('log.last', { summary: prev.summary })}
                        </div>
                      )}
                    </div>
                  </div>

                  {isRecorded && (
                    <IconButton
                      label={t('common.menu')}
                      onClick={() => setMenuExId(ex.id)}
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </IconButton>
                  )}
                </div>

                {/* Recorded Sets */}
                {ex.sets.length > 0 && (
                  <div className="space-y-2 border-t border-line pt-2.5">
                    {ex.sets.map((s, idx) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center gap-2 rounded-control bg-surface-2 p-2"
                      >
                        <span className="w-7 text-center text-xs font-bold text-ink-2 tabular-nums">
                          #{idx + 1}
                        </span>
                        <div className="min-w-[5.5rem] flex-1">
                          <Input
                            type="number"
                            inputMode="decimal"
                            step="0.25"
                            min={0}
                            aria-label={`${ex.exerciseNameSnapshot} set ${idx + 1} ${weightLabel}`}
                            value={s.weightKg}
                            onChange={(e) =>
                              handleUpdateSet(ex.id, s.id, {
                                weightKg: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="text-center font-bold tabular-nums"
                          />
                        </div>
                        <span className="text-xs text-ink-3">×</span>
                        <div className="min-w-[4.5rem] flex-1">
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            aria-label={`${ex.exerciseNameSnapshot} set ${idx + 1} ${t('log.repsLabel')}`}
                            value={s.reps}
                            onChange={(e) =>
                              handleUpdateSet(ex.id, s.id, {
                                reps: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className="text-center font-bold tabular-nums"
                          />
                        </div>
                        <IconButton
                          label={t('common.delete')}
                          tone="danger"
                          onClick={() =>
                            setConfirmDeleteSet({ exId: ex.id, setId: s.id })
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </IconButton>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add Set Row (Direct Wide Numeric Inputs) */}
                <div className="space-y-2 border-t border-line pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-2">
                        {weightLabel}
                      </label>
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.25"
                        min={0}
                        value={draft.weight}
                        onChange={(e) =>
                          setDrafts({
                            ...drafts,
                            [ex.exerciseId]: { ...draft, weight: e.target.value },
                          })
                        }
                        className="text-center font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-2">
                        {t('log.repsLabel')}
                      </label>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={draft.reps}
                        onChange={(e) =>
                          setDrafts({
                            ...drafts,
                            [ex.exerciseId]: { ...draft, reps: e.target.value },
                          })
                        }
                        className="text-center font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  {ex.weightConventionSnapshot === 'barbell' && (
                    <div className="text-xs text-ink-3 tabular-nums nowrap-unit">
                      {t('conv.totalLoad', {
                        n: calculateTotalBarbellLoadKg(
                          Number(draft.weight) || 0,
                          settings.barbellWeightKg
                        ),
                      })}{' '}
                      ({t('workout.barLabel', { n: settings.barbellWeightKg })}{' '}
                      {!settings.barbellWeightVerified ? t('workout.barAssumed') : ''})
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <Select
                      aria-label={t('log.rirOptional')}
                      value={draft.rir}
                      onChange={(e) =>
                        setDrafts({
                          ...drafts,
                          [ex.exerciseId]: {
                            ...draft,
                            rir: e.target.value as RirValue,
                          },
                        })
                      }
                      className="w-28"
                    >
                      <option value="unknown">RIR —</option>
                      <option value="0">RIR 0</option>
                      <option value="1">RIR 1</option>
                      <option value="2">RIR 2</option>
                      <option value="3">RIR 3</option>
                      <option value="4">RIR 4</option>
                      <option value="5+">RIR 5+</option>
                    </Select>
                    <Button
                      variant="primary"
                      block
                      icon={<Plus className="h-4 w-4" aria-hidden />}
                      onClick={() => handleAddSet(ex)}
                    >
                      {t('log.addSet')}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}

          <Button
            variant="secondary"
            block
            icon={<Plus className="h-4 w-4" aria-hidden />}
            onClick={() => setPickerState({ open: true, mode: 'add' })}
          >
            {t('log.addExercise')}
          </Button>
        </div>
      )}

      {/* Exercise Actions Sheet */}
      <Sheet
        open={Boolean(menuEx)}
        onClose={() => setMenuExId(null)}
        title={menuEx ? (menuDef ? localName(menuDef, lang) : menuEx.exerciseNameSnapshot) : ''}
        size="sm"
      >
        {menuEx && (
          <ListGroup>
            <ListRow
              icon={<RefreshCw className="h-4 w-4" />}
              title={t('log.replaceExercise')}
              onClick={() => {
                setMenuExId(null);
                setPickerState({
                  open: true,
                  mode: 'replace',
                  targetExId: menuEx.id,
                  replacingDef: menuDef,
                });
              }}
            />
            <ListRow
              icon={<ArrowUp className="h-4 w-4" />}
              title={t('workout.moveUp')}
              onClick={() => handleReorderExercise(menuEx.id, -1)}
            />
            <ListRow
              icon={<ArrowDown className="h-4 w-4" />}
              title={t('workout.moveDown')}
              onClick={() => handleReorderExercise(menuEx.id, 1)}
            />
            <ListRow
              icon={<Trash2 className="h-4 w-4" />}
              tone="danger"
              title={t('log.removeExercise')}
              onClick={() => handleRemoveExerciseFromDay(menuEx.id)}
            />
          </ListGroup>
        )}
      </Sheet>

      {/* Delete Set Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmDeleteSet)}
        title={t('log.deleteSetTitle')}
        body={t('log.deleteSetBody', { date: selectedDate })}
        confirmLabel={t('common.delete')}
        onCancel={() => setConfirmDeleteSet(null)}
        onConfirm={handleDeleteSetConfirmed}
      />

      {/* Exercise Picker */}
      <ExercisePickerModal
        isOpen={pickerState.open}
        onClose={() => setPickerState({ open: false, mode: 'add' })}
        onSelect={handlePickExercise}
        exercises={exercises}
        title={
          pickerState.mode === 'replace'
            ? t('log.replaceExercise')
            : t('log.addExercise')
        }
        replacingExercise={pickerState.replacingDef}
      />
    </div>
  );
}
