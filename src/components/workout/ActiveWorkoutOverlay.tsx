import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RefreshCw,
  SkipForward,
  Timer,
  Trash2,
} from 'lucide-react';
import type {
  ExerciseDefinition,
  FormQuality,
  LoggedExercise,
  LoggedSet,
  RirValue,
} from '../../types';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import { localName, useT } from '../../i18n';
import {
  buildLoggedExerciseFromDefinition,
  makeId,
  saveActiveWorkoutState,
} from '../../services/workoutWorkflow';
import {
  calculatePlatesPerSide,
  calculateTotalBarbellLoadKg,
} from '../../services/weightCalculations';
import { generateExerciseRecommendation } from '../../services/recommendationEngine';
import { formatDurationClock, formatPaceMinPerKm } from '../../utils/dates';
import {
  Button,
  Card,
  ConfirmDialog,
  IconButton,
  InfoTip,
  Input,
  ListGroup,
  ListRow,
  Notice,
  ProgressBar,
  Sheet,
  StatusBadge,
  Stepper,
  Textarea,
} from '../ui';
import { ExercisePickerModal } from '../common/ExercisePickerModal';

const RIR_OPTIONS: RirValue[] = ['0', '1', '2', '3', '4', '5+', 'unknown'];
const FORM_OPTIONS: FormQuality[] = ['good', 'acceptable', 'poor'];

function playRestCompleteChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch {
    // Ignore audio context restrictions
  }
}

export function ActiveWorkoutOverlay() {
  const {
    activeWorkout,
    isWorkoutLoggerOpen,
    setIsWorkoutLoggerOpen,
    exercises,
    exercisesMap,
    routinesMap,
    trainingWorkouts,
    workouts,
    recoveryLogs,
    settings,
    completeCurrentWorkout,
    setIsExerciseLibraryModalOpen,
  } = useApp();

  const { t, lang } = useT();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expandedSetDetailId, setExpandedSetDetailId] = useState<string | null>(null);
  const [menuExerciseId, setMenuExerciseId] = useState<string | null>(null);
  const [infoExerciseDef, setInfoExerciseDef] = useState<ExerciseDefinition | null>(null);
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: 'add' | 'replace';
    targetLoggedExerciseId?: string;
    replacingDef?: ExerciseDefinition | null;
  }>({ open: false, mode: 'add' });
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmIncomplete, setConfirmIncomplete] = useState(false);

  useEffect(() => {
    if (!activeWorkout || !isWorkoutLoggerOpen) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeWorkout, isWorkoutLoggerOpen]);

  useEffect(() => {
    if (!activeWorkout?.restTimer || activeWorkout.pausedAt) return;
    const remaining = Math.ceil((activeWorkout.restTimer.endTimeMs - nowMs) / 1000);
    if (remaining <= 0) {
      if (settings.restTimerSound) playRestCompleteChime();
      saveActiveWorkoutState({ ...activeWorkout, restTimer: null });
    }
  }, [activeWorkout, nowMs, settings.restTimerSound]);

  const routine = useMemo(
    () => (activeWorkout?.routineId ? routinesMap.get(activeWorkout.routineId) ?? null : null),
    [activeWorkout?.routineId, routinesMap]
  );

  if (!activeWorkout || !isWorkoutLoggerOpen) return null;

  const isPaused = Boolean(activeWorkout.pausedAt);
  const startMs = new Date(activeWorkout.startedAt).getTime();
  const currentPauseSec = activeWorkout.pausedAt
    ? Math.max(0, Math.floor((nowMs - new Date(activeWorkout.pausedAt).getTime()) / 1000))
    : 0;
  const elapsedSeconds = Math.max(
    0,
    Math.floor((nowMs - startMs) / 1000) -
      (activeWorkout.accumulatedPauseSeconds || 0) -
      currentPauseSec
  );

  const restRemainingSec = activeWorkout.restTimer
    ? activeWorkout.restTimer.pausedRemainingSeconds !== undefined
      ? activeWorkout.restTimer.pausedRemainingSeconds
      : Math.max(0, Math.ceil((activeWorkout.restTimer.endTimeMs - nowMs) / 1000))
    : 0;

  const updateWorkout = async (patch: Partial<typeof activeWorkout>) => {
    await saveActiveWorkoutState({ ...activeWorkout, ...patch });
  };

  const updateExercise = async (
    loggedExId: string,
    updater: (ex: LoggedExercise) => LoggedExercise
  ) => {
    const nextExercises = activeWorkout.exercises.map((ex) =>
      ex.id === loggedExId ? updater(ex) : ex
    );
    await updateWorkout({ exercises: nextExercises });
  };

  const handleTogglePause = async () => {
    if (isPaused && activeWorkout.pausedAt) {
      const pausedDur = Math.max(
        0,
        Math.floor((Date.now() - new Date(activeWorkout.pausedAt).getTime()) / 1000)
      );
      const resumedTimer =
        activeWorkout.restTimer &&
        activeWorkout.restTimer.pausedRemainingSeconds !== undefined
          ? {
              ...activeWorkout.restTimer,
              endTimeMs:
                Date.now() + activeWorkout.restTimer.pausedRemainingSeconds * 1000,
              pausedRemainingSeconds: undefined,
            }
          : activeWorkout.restTimer;
      await updateWorkout({
        pausedAt: undefined,
        accumulatedPauseSeconds: (activeWorkout.accumulatedPauseSeconds || 0) + pausedDur,
        restTimer: resumedTimer,
      });
    } else {
      const now = Date.now();
      const pausedTimer = activeWorkout.restTimer
        ? {
            ...activeWorkout.restTimer,
            pausedRemainingSeconds: Math.max(
              0,
              Math.ceil((activeWorkout.restTimer.endTimeMs - now) / 1000)
            ),
          }
        : null;
      await updateWorkout({
        pausedAt: new Date(now).toISOString(),
        restTimer: pausedTimer,
      });
    }
  };

  const handleToggleSetComplete = async (ex: LoggedExercise, set: LoggedSet) => {
    const nextCompleted = !set.completed;
    const nextExercises = activeWorkout.exercises.map((item) => {
      if (item.id !== ex.id) return item;
      return {
        ...item,
        sets: item.sets.map((s) =>
          s.id === set.id
            ? {
                ...s,
                completed: nextCompleted,
                completedAt: nextCompleted ? new Date().toISOString() : undefined,
              }
            : s
        ),
      };
    });

    let nextTimer = activeWorkout.restTimer;
    if (nextCompleted && settings.autoStartRestTimer && ex.restSeconds > 0 && !isPaused) {
      const now = Date.now();
      nextTimer = {
        startedAtMs: now,
        durationSeconds: ex.restSeconds,
        endTimeMs: now + ex.restSeconds * 1000,
        exerciseName: ex.exerciseNameSnapshot,
      };
    }

    await updateWorkout({
      exercises: nextExercises,
      restTimer: nextTimer,
    });
  };

  const handleUpdateSetField = async (
    loggedExId: string,
    setId: string,
    patch: Partial<LoggedSet>
  ) => {
    await updateExercise(loggedExId, (ex) => ({
      ...ex,
      sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddSet = async (ex: LoggedExercise) => {
    const lastSet = ex.sets[ex.sets.length - 1];
    const workingCount =
      ex.sets.filter((s) => s.classification === 'working').length + 1;
    const newSet: LoggedSet = {
      id: makeId('set'),
      setNumber: workingCount,
      classification: 'working',
      weightKg: lastSet ? lastSet.weightKg : ex.recommendedWeightKg ?? 0,
      reps: lastSet ? lastSet.reps : ex.targetReps,
      completed: false,
    };
    await updateExercise(ex.id, (curr) => ({
      ...curr,
      sets: [...curr.sets, newSet],
    }));
  };

  const handleRemoveSet = async (ex: LoggedExercise, setId: string) => {
    if (ex.sets.length <= 1) return;
    await updateExercise(ex.id, (curr) => {
      let workingIdx = 1;
      const filtered = curr.sets
        .filter((s) => s.id !== setId)
        .map((s) => ({
          ...s,
          setNumber: s.classification === 'working' ? workingIdx++ : 0,
        }));
      return { ...curr, sets: filtered };
    });
  };

  const handleReorderExercise = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= activeWorkout.exercises.length) return;
    const copy = [...activeWorkout.exercises];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    await updateWorkout({ exercises: copy });
  };

  const handleSelectPickerExercise = async (picked: ExerciseDefinition) => {
    const rec = generateExerciseRecommendation({
      exercise: picked,
      routine,
      workouts,
      recoveryLogs,
      settings,
      referenceDateIso: activeWorkout.date,
    });

    const built = buildLoggedExerciseFromDefinition({
      exercise: picked,
      targetSets: picked.defaultSets,
      targetReps: picked.defaultReps,
      repRangeMin: picked.repRangeMin,
      repRangeMax: picked.repRangeMax,
      recommendedWeightKg: rec.suggestedWeightKg,
      restSeconds: picked.defaultRestSeconds,
      settings,
    });

    if (pickerState.mode === 'replace' && pickerState.targetLoggedExerciseId) {
      const next = activeWorkout.exercises.map((ex) =>
        ex.id === pickerState.targetLoggedExerciseId ? built : ex
      );
      await updateWorkout({ exercises: next });
    } else {
      await updateWorkout({
        exercises: [...activeWorkout.exercises, built],
        workoutType:
          activeWorkout.workoutType === 'running' ? 'mixed' : activeWorkout.workoutType,
      });
    }
  };

  const handleAdjustRestTimer = async (deltaSeconds: number) => {
    if (!activeWorkout.restTimer) return;
    if (activeWorkout.restTimer.pausedRemainingSeconds !== undefined) {
      const nextRem = Math.max(
        0,
        activeWorkout.restTimer.pausedRemainingSeconds + deltaSeconds
      );
      await updateWorkout({
        restTimer:
          nextRem === 0
            ? null
            : { ...activeWorkout.restTimer, pausedRemainingSeconds: nextRem },
      });
      return;
    }
    const nextEnd = activeWorkout.restTimer.endTimeMs + deltaSeconds * 1000;
    if (nextEnd <= Date.now()) {
      await updateWorkout({ restTimer: null });
    } else {
      await updateWorkout({
        restTimer: {
          ...activeWorkout.restTimer,
          endTimeMs: nextEnd,
          durationSeconds: Math.max(
            15,
            activeWorkout.restTimer.durationSeconds + deltaSeconds
          ),
        },
      });
    }
  };

  const getPreviousPerformanceText = (exerciseId: string): string | null => {
    for (const w of trainingWorkouts) {
      if (w.status === 'skipped') continue;
      const match = w.exercises.find((e) => e.exerciseId === exerciseId && !e.skipped);
      if (!match) continue;
      const done = match.sets.filter((s) => s.completed && s.classification === 'working');
      if (done.length === 0) continue;
      return done.map((s) => `${s.weightKg}kg×${s.reps}`).join(', ');
    }
    return null;
  };

  const totalCompletedSets = activeWorkout.exercises.reduce(
    (acc, ex) => acc + (ex.skipped ? 0 : ex.sets.filter((s) => s.completed).length),
    0
  );
  const totalPlannedSets = activeWorkout.exercises.reduce(
    (acc, ex) => acc + (ex.skipped ? 0 : ex.sets.length),
    0
  );

  const handleRequestFinish = () => {
    if (activeWorkout.workoutType === 'running' && activeWorkout.running) {
      if (activeWorkout.running.completed || activeWorkout.running.actualDistanceKm > 0) {
        completeCurrentWorkout();
        return;
      }
      setConfirmIncomplete(true);
      return;
    }
    if (totalPlannedSets > 0 && totalCompletedSets === totalPlannedSets) {
      completeCurrentWorkout();
    } else {
      setConfirmIncomplete(true);
    }
  };

  const menuExIndex = menuExerciseId
    ? activeWorkout.exercises.findIndex((e) => e.id === menuExerciseId)
    : -1;
  const menuEx = menuExIndex >= 0 ? activeWorkout.exercises[menuExIndex] : null;
  const menuDef = menuEx ? exercisesMap.get(menuEx.exerciseId) ?? null : null;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg text-ink">
      {/* Two-row Sticky Header — never squeezes long titles */}
      <header className="safe-top shrink-0 border-b border-line bg-surface px-4 pb-3">
        <div className="mx-auto max-w-3xl space-y-2">
          <div className="flex items-center justify-between gap-2">
            <IconButton
              label={t('workout.minimize')}
              onClick={() => setIsWorkoutLoggerOpen(false)}
            >
              <ChevronDown className="h-5 w-5" />
            </IconButton>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={
                  isPaused ? (
                    <Play className="h-4 w-4" aria-hidden />
                  ) : (
                    <Pause className="h-4 w-4" aria-hidden />
                  )
                }
                onClick={handleTogglePause}
              >
                {isPaused ? t('workout.resume') : t('workout.pause')}
              </Button>
              <Button
                size="sm"
                variant="success"
                icon={<Check className="h-4 w-4" aria-hidden />}
                onClick={handleRequestFinish}
              >
                {t('workout.finish')}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1 className="text-lg font-bold leading-snug">{activeWorkout.routineName}</h1>
              <div className="flex items-center gap-2 text-xs font-medium text-ink-2 tabular-nums">
                <span className="inline-flex items-center gap-1 text-brand-ink">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  {formatDurationClock(elapsedSeconds)}
                </span>
                {isPaused && <StatusBadge tone="warn">{t('workout.paused')}</StatusBadge>}
                {activeWorkout.workoutType !== 'running' && (
                  <span>
                    · {t('workout.setsProgress', { done: totalCompletedSets, total: totalPlannedSets })}
                  </span>
                )}
              </div>
            </div>
            {activeWorkout.workoutType !== 'running' && totalPlannedSets > 0 && (
              <ProgressBar
                value={totalCompletedSets}
                max={totalPlannedSets}
                label={t('workout.setsProgress', {
                  done: totalCompletedSets,
                  total: totalPlannedSets,
                })}
              />
            )}
          </div>
        </div>
      </header>

      {/* Main Scrollable Workout Body */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-44 pt-4">
        <div className="mx-auto max-w-3xl space-y-4">
          {/* Running Logger View */}
          {(activeWorkout.workoutType === 'running' || activeWorkout.running) &&
            activeWorkout.running && (
              <Card className="space-y-4 p-4">
                <div>
                  <h2 className="text-lg font-bold">
                    {t('run.target', { n: activeWorkout.running.plannedDistanceKm })}
                  </h2>
                  <p className="text-xs text-ink-2">{t('run.subtitle')}</p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink-2">
                      {t('run.distance')}
                    </label>
                    <Stepper
                      value={activeWorkout.running.actualDistanceKm}
                      step={0.5}
                      min={0}
                      decimal
                      label={t('run.distance')}
                      onChange={(dist) => {
                        const dur = activeWorkout.running?.durationSeconds;
                        const pace =
                          dur && dist > 0 ? Math.round(dur / dist) : undefined;
                        updateWorkout({
                          running: {
                            ...activeWorkout.running!,
                            actualDistanceKm: dist,
                            averagePaceSecPerKm: pace,
                          },
                        });
                      }}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink-2">
                      {t('run.duration')}
                    </label>
                    <Input
                      type="number"
                      min={0}
                      step="0.5"
                      value={
                        activeWorkout.running.durationSeconds
                          ? Math.round((activeWorkout.running.durationSeconds / 60) * 10) /
                            10
                          : ''
                      }
                      placeholder="30"
                      onChange={(e) => {
                        const mins = Math.max(0, Number(e.target.value) || 0);
                        const durSec = mins > 0 ? Math.round(mins * 60) : undefined;
                        const dist = activeWorkout.running!.actualDistanceKm;
                        const pace =
                          durSec && dist > 0 ? Math.round(durSec / dist) : undefined;
                        updateWorkout({
                          running: {
                            ...activeWorkout.running!,
                            durationSeconds: durSec,
                            averagePaceSecPerKm: pace,
                          },
                        });
                      }}
                    />
                  </div>

                  <div>
                    <span className="mb-1 block text-xs font-semibold text-ink-2">
                      {t('run.pace')}
                    </span>
                    <div className="flex h-11 items-center rounded-control border border-line bg-surface-2 px-3 text-sm font-bold tabular-nums">
                      {formatPaceMinPerKm(activeWorkout.running.averagePaceSecPerKm)}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink-2">
                      {t('run.heartRate')}
                    </label>
                    <Input
                      type="number"
                      min={40}
                      max={230}
                      value={activeWorkout.running.averageHeartRateBpm ?? ''}
                      placeholder="140"
                      onChange={(e) => {
                        const hr = Number(e.target.value);
                        updateWorkout({
                          running: {
                            ...activeWorkout.running!,
                            averageHeartRateBpm: hr > 0 ? hr : undefined,
                          },
                        });
                      }}
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-ink-2">
                    {t('run.effort')}
                  </span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(['Easy', 'Moderate', 'Challenging', 'Hard'] as const).map((eff) => {
                      const active = activeWorkout.running?.perceivedEffort === eff;
                      return (
                        <Button
                          key={eff}
                          size="sm"
                          variant={active ? 'primary' : 'secondary'}
                          onClick={() =>
                            updateWorkout({
                              running: { ...activeWorkout.running!, perceivedEffort: eff },
                            })
                          }
                        >
                          {t(`run.effort.${eff}`)}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <Button
                  variant={activeWorkout.running.completed ? 'success' : 'primary'}
                  size="lg"
                  block
                  icon={<Check className="h-4 w-4" aria-hidden />}
                  onClick={() =>
                    updateWorkout({
                      running: {
                        ...activeWorkout.running!,
                        completed: !activeWorkout.running!.completed,
                      },
                    })
                  }
                >
                  {activeWorkout.running.completed
                    ? t('run.completed')
                    : t('run.markComplete')}
                </Button>
              </Card>
            )}

          {/* Strength Exercises */}
          {activeWorkout.exercises.map((ex) => {
            const def = exercisesMap.get(ex.exerciseId);
            const routineItem = routine?.exercises.find(
              (ri) => ri.exerciseId === ex.exerciseId
            );
            const rec = def
              ? generateExerciseRecommendation({
                  exercise: def,
                  routineItem,
                  routine,
                  workouts,
                  recoveryLogs,
                  settings,
                  referenceDateIso: activeWorkout.date,
                })
              : null;

            const prevPerf = getPreviousPerformanceText(ex.exerciseId);
            const stepKg = def?.weightIncrementKg || 2.5;
            const activeSampleSet =
              ex.sets.find((s) => !s.completed) ?? ex.sets[ex.sets.length - 1];
            const sampleWeight = activeSampleSet?.weightKg ?? 0;
            const plateBreakdown =
              ex.weightConventionSnapshot === 'barbell'
                ? calculatePlatesPerSide(sampleWeight, settings.availablePlatesKg)
                : null;
            const weightColHeader = t(`conv.${ex.weightConventionSnapshot}`);

            return (
              <Card
                key={ex.id}
                className={`overflow-hidden ${ex.skipped ? 'opacity-65' : ''}`}
              >
                {/* Exercise Header */}
                <div className="space-y-2 border-b border-line p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold">
                          {def ? localName(def, lang) : ex.exerciseNameSnapshot}
                        </h2>
                        {ex.skipped && (
                          <StatusBadge tone="warn">{t('status.skipped')}</StatusBadge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-ink-2 tabular-nums">
                        {def ? def.primaryMuscles.join(', ') : ex.equipmentSnapshot}
                        {' · '}
                        {t('unit.sets', { n: ex.targetSets })} ×{' '}
                        {ex.repRangeMin &&
                        ex.repRangeMax &&
                        ex.repRangeMax > ex.repRangeMin
                          ? `${ex.repRangeMin}–${ex.repRangeMax}`
                          : ex.targetReps}
                      </p>
                    </div>

                    <IconButton
                      label={t('common.menu')}
                      onClick={() => setMenuExerciseId(ex.id)}
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </IconButton>
                  </div>

                  {/* Concise Supporting Info: Last session + Suggested weight */}
                  {(prevPerf || rec) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      {prevPerf ? (
                        <span className="text-ink-2 tabular-nums">
                          {t('workout.lastSession', { summary: prevPerf })}
                        </span>
                      ) : (
                        <span />
                      )}

                      {rec && (
                        <div className="flex items-center gap-2">
                          <StatusBadge
                            tone={
                              rec.action === 'increase'
                                ? 'success'
                                : rec.action === 'decrease'
                                  ? 'danger'
                                  : 'brand'
                            }
                          >
                            {t('workout.suggestedChip', { n: rec.suggestedWeightKg })}
                          </StatusBadge>
                          {ex.sets.some(
                            (s) => !s.completed && s.weightKg !== rec.suggestedWeightKg
                          ) && (
                            <button
                              type="button"
                              onClick={() =>
                                updateExercise(ex.id, (curr) => ({
                                  ...curr,
                                  sets: curr.sets.map((s) =>
                                    s.completed
                                      ? s
                                      : { ...s, weightKg: rec.suggestedWeightKg }
                                  ),
                                }))
                              }
                              className="font-semibold text-brand-ink hover:underline"
                            >
                              {t('workout.applySuggested')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Concise Barbell Plate Helper + Expandable Explanation */}
                  {plateBreakdown && !ex.skipped && (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2 tabular-nums">
                        <span className="nowrap-unit">
                          {t('workout.perSide', { n: plateBreakdown.perSideKg })}
                          {plateBreakdown.platesPerSide.length > 0 &&
                            ` (${plateBreakdown.platesPerSide
                              .map((p) => `${p.count}×${p.plateKg}`)
                              .join(' + ')})`}
                        </span>
                        <span className="nowrap-unit">
                          {t('conv.totalLoad', {
                            n: calculateTotalBarbellLoadKg(
                              sampleWeight,
                              ex.barbellWeightKgSnapshot
                            ),
                          })}
                          {!settings.barbellWeightVerified &&
                            ` · ${t('workout.barLabel', {
                              n: ex.barbellWeightKgSnapshot,
                            })} (${t('workout.barAssumed')})`}
                        </span>
                      </div>
                      <InfoTip label={t('conv.barbell.short')}>
                        {t('conv.barbell.long')}{' '}
                        {!settings.barbellWeightVerified && t('conv.barAssumed')}
                      </InfoTip>
                    </div>
                  )}
                </div>

                {/* Sets Table */}
                {!ex.skipped && (
                  <div className="space-y-2 p-3 sm:p-4">
                    {/* Column Header (visible >= 380px) */}
                    <div className="hidden grid-cols-[2.5rem_1fr_1fr_2.75rem] items-center gap-2 px-1 text-xs font-medium text-ink-3 min-[380px]:grid">
                      <span className="text-center">{t('workout.set')}</span>
                      <span className="text-center">{weightColHeader}</span>
                      <span className="text-center">{t('workout.reps')}</span>
                      <span className="text-center">{t('workout.done')}</span>
                    </div>

                    {ex.sets.map((set) => {
                      const isExpanded = expandedSetDetailId === set.id;
                      return (
                        <div
                          key={set.id}
                          className={`rounded-control border p-2 transition-colors ${
                            set.completed
                              ? 'border-success/40 bg-success-soft'
                              : 'border-line bg-surface-2/50'
                          }`}
                        >
                          {/* Responsive Set Row: single row >= 380px, clean 2-row < 380px (320px/360px) */}
                          <div className="grid grid-cols-[2.5rem_1fr_2.75rem] items-center gap-2 min-[380px]:grid-cols-[2.5rem_1fr_1fr_2.75rem]">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSetField(ex.id, set.id, {
                                  classification:
                                    set.classification === 'working'
                                      ? 'warmup'
                                      : 'working',
                                })
                              }
                              aria-label={`${t('workout.set')} ${
                                set.classification === 'warmup'
                                  ? t('workout.warmup')
                                  : set.setNumber
                              }`}
                              className={`press flex h-11 w-10 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                                set.classification === 'warmup'
                                  ? 'bg-warn-soft text-warn'
                                  : 'bg-surface text-ink border border-line'
                              }`}
                            >
                              {set.classification === 'warmup'
                                ? t('workout.warmupShort')
                                : set.setNumber}
                            </button>

                            <div className="min-w-0">
                              <span className="mb-1 block text-[11px] font-medium text-ink-3 min-[380px]:hidden">
                                {weightColHeader}
                              </span>
                              <Stepper
                                value={set.weightKg}
                                step={stepKg}
                                min={0}
                                decimal
                                label={`${ex.exerciseNameSnapshot} ${t('workout.set')} ${set.setNumber} ${weightColHeader}`}
                                onChange={(w) =>
                                  handleUpdateSetField(ex.id, set.id, { weightKg: w })
                                }
                              />
                            </div>

                            <div className="col-span-2 min-w-0 min-[380px]:col-span-1">
                              <span className="mb-1 block text-[11px] font-medium text-ink-3 min-[380px]:hidden">
                                {t('workout.reps')}
                              </span>
                              <Stepper
                                value={set.reps}
                                step={1}
                                min={0}
                                max={200}
                                label={`${ex.exerciseNameSnapshot} ${t('workout.set')} ${set.setNumber} ${t('workout.reps')}`}
                                onChange={(r) =>
                                  handleUpdateSetField(ex.id, set.id, { reps: r })
                                }
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => handleToggleSetComplete(ex, set)}
                              aria-pressed={set.completed}
                              aria-label={`${t('workout.done')} ${t('workout.set')} ${set.setNumber}`}
                              className={`press col-start-3 row-start-1 flex h-11 w-11 items-center justify-center rounded-control transition-colors min-[380px]:col-start-4 ${
                                set.completed
                                  ? 'anim-pop bg-success text-bg'
                                  : 'border border-line bg-surface text-ink-3 hover:text-ink'
                              }`}
                            >
                              <Check className="h-5 w-5" aria-hidden />
                            </button>
                          </div>

                          {/* Optional Form & RIR Quick Toggle */}
                          <div className="mt-1.5 flex items-center justify-between px-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSetDetailId(isExpanded ? null : set.id)
                              }
                              className="inline-flex min-h-8 items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink"
                            >
                              <span>
                                {set.formQuality
                                  ? `${t(`workout.form.${set.formQuality}`)}${
                                      set.rir && set.rir !== 'unknown'
                                        ? ` · RIR ${set.rir}`
                                        : ''
                                    }`
                                  : set.rir && set.rir !== 'unknown'
                                    ? `RIR ${set.rir}`
                                    : t('workout.formAndEffort')}
                              </span>
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="mt-2 space-y-2.5 border-t border-line pt-2.5">
                              <div className="space-y-1.5">
                                <span className="block text-xs font-medium text-ink-2">
                                  {t('workout.form')}
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {FORM_OPTIONS.map((fq) => {
                                    const active = set.formQuality === fq;
                                    return (
                                      <Button
                                        key={fq}
                                        size="sm"
                                        variant={
                                          active
                                            ? fq === 'poor'
                                              ? 'danger'
                                              : fq === 'good'
                                                ? 'success'
                                                : 'primary'
                                            : 'secondary'
                                        }
                                        onClick={() =>
                                          handleUpdateSetField(ex.id, set.id, {
                                            formQuality: active ? undefined : fq,
                                          })
                                        }
                                      >
                                        {t(`workout.form.${fq}`)}
                                      </Button>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                <span className="block text-xs font-medium text-ink-2">
                                  {t('workout.rir')}
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {RIR_OPTIONS.map((r) => {
                                    const active = set.rir === r;
                                    return (
                                      <button
                                        key={r}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() =>
                                          handleUpdateSetField(ex.id, set.id, {
                                            rir: active ? undefined : r,
                                          })
                                        }
                                        className={`press min-h-9 min-w-9 rounded-lg px-2.5 text-xs font-semibold tabular-nums ${
                                          active
                                            ? 'bg-brand text-brand-on'
                                            : 'border border-line bg-surface text-ink-2'
                                        }`}
                                      >
                                        {r === 'unknown' ? '?' : r}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <Input
                                type="text"
                                value={set.notes ?? ''}
                                onChange={(e) =>
                                  handleUpdateSetField(ex.id, set.id, {
                                    notes: e.target.value,
                                  })
                                }
                                placeholder={t('workout.setNote')}
                              />

                              {ex.sets.length > 1 && (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
                                  onClick={() => handleRemoveSet(ex, set.id)}
                                >
                                  {t('workout.removeSet')}
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Plus className="h-4 w-4" aria-hidden />}
                        onClick={() => handleAddSet(ex)}
                      >
                        {t('workout.addSet')}
                      </Button>
                    </div>

                    {ex.painReported && (
                      <Notice tone="danger" title={t('workout.painReported')}>
                        <p className="mb-2 text-xs">{t('workout.painAdvice')}</p>
                        <Input
                          type="text"
                          value={ex.painNote ?? ''}
                          onChange={(e) =>
                            updateExercise(ex.id, (curr) => ({
                              ...curr,
                              painNote: e.target.value,
                            }))
                          }
                          placeholder={t('workout.painNote')}
                        />
                      </Notice>
                    )}
                  </div>
                )}
              </Card>
            );
          })}

          {/* Add Exercise, Notes & Discard */}
          <div className="space-y-3 pt-1">
            <Button
              variant="secondary"
              block
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() => setPickerState({ open: true, mode: 'add' })}
            >
              {t('workout.addExercise')}
            </Button>

            <Card className="p-4">
              <label className="mb-1.5 block text-xs font-semibold text-ink-2">
                {t('workout.sessionNotes')}
              </label>
              <Textarea
                rows={2}
                value={activeWorkout.notes}
                onChange={(e) => updateWorkout({ notes: e.target.value })}
                placeholder={t('workout.sessionNotesPlaceholder')}
              />
            </Card>

            <div className="flex items-center justify-between gap-3 pt-1">
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmDiscard(true)}
              >
                {t('workout.discard')}
              </Button>
              <Button variant="success" onClick={handleRequestFinish}>
                {t('workout.finish')}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Persistent Wall-Clock Rest Timer Bar */}
      {activeWorkout.restTimer && restRemainingSec > 0 && (
        <div className="safe-bottom fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface px-4 pt-3 shadow-2xl">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 pb-1">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand-ink">
                <Timer className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs text-ink-2">
                  {t('workout.rest')} · {activeWorkout.restTimer.exerciseName}
                </div>
                <div className="text-xl font-bold tabular-nums">
                  {formatDurationClock(restRemainingSec)}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleAdjustRestTimer(-15)}
                className="tabular-nums"
              >
                -15s
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleAdjustRestTimer(30)}
                className="tabular-nums"
              >
                +30s
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<SkipForward className="h-3.5 w-3.5" aria-hidden />}
                onClick={() => updateWorkout({ restTimer: null })}
              >
                {t('workout.skipRest')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Exercise Overflow Menu Sheet */}
      <Sheet
        open={Boolean(menuEx)}
        onClose={() => setMenuExerciseId(null)}
        title={menuEx ? (menuDef ? localName(menuDef, lang) : menuEx.exerciseNameSnapshot) : ''}
        size="sm"
      >
        {menuEx && (
          <ListGroup>
            {menuDef && (
              <ListRow
                icon={<Info className="h-4 w-4" />}
                title={t('workout.exerciseInfo')}
                onClick={() => {
                  setMenuExerciseId(null);
                  setInfoExerciseDef(menuDef);
                }}
              />
            )}
            <ListRow
              icon={<RefreshCw className="h-4 w-4" />}
              title={t('workout.replaceExercise')}
              onClick={() => {
                setMenuExerciseId(null);
                setPickerState({
                  open: true,
                  mode: 'replace',
                  targetLoggedExerciseId: menuEx.id,
                  replacingDef: menuDef,
                });
              }}
            />
            {menuExIndex > 0 && (
              <ListRow
                icon={<ArrowUp className="h-4 w-4" />}
                title={t('workout.moveUp')}
                onClick={() => {
                  setMenuExerciseId(null);
                  handleReorderExercise(menuExIndex, -1);
                }}
              />
            )}
            {menuExIndex >= 0 && menuExIndex < activeWorkout.exercises.length - 1 && (
              <ListRow
                icon={<ArrowDown className="h-4 w-4" />}
                title={t('workout.moveDown')}
                onClick={() => {
                  setMenuExerciseId(null);
                  handleReorderExercise(menuExIndex, 1);
                }}
              />
            )}
            <ListRow
              icon={<SkipForward className="h-4 w-4" />}
              title={menuEx.skipped ? t('workout.resumeExercise') : t('workout.skipExercise')}
              onClick={() => {
                setMenuExerciseId(null);
                updateExercise(menuEx.id, (curr) => ({ ...curr, skipped: !curr.skipped }));
              }}
            />
            <ListRow
              icon={<AlertTriangle className="h-4 w-4" />}
              tone="danger"
              title={menuEx.painReported ? t('workout.painReported') : t('workout.reportPain')}
              onClick={() => {
                setMenuExerciseId(null);
                updateExercise(menuEx.id, (curr) => ({
                  ...curr,
                  painReported: !curr.painReported,
                }));
              }}
            />
          </ListGroup>
        )}
      </Sheet>

      {/* Exercise Info Sheet */}
      <Sheet
        open={Boolean(infoExerciseDef)}
        onClose={() => setInfoExerciseDef(null)}
        title={infoExerciseDef ? localName(infoExerciseDef, lang) : ''}
      >
        {infoExerciseDef && (
          <div className="space-y-4 text-sm">
            {infoExerciseDef.cues.length > 0 && (
              <div className="space-y-1.5 rounded-control bg-success-soft p-3.5">
                <div className="font-semibold text-success">{t('workout.cues')}</div>
                <ul className="list-inside list-disc space-y-1 text-ink">
                  {infoExerciseDef.cues.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
            {infoExerciseDef.instructions.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-ink-2">{t('workout.instructions')}</div>
                <ol className="list-inside list-decimal space-y-1.5 text-ink">
                  {infoExerciseDef.instructions.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>
            )}
            {infoExerciseDef.commonMistakes.length > 0 && (
              <div className="space-y-1.5 rounded-control bg-warn-soft p-3.5">
                <div className="font-semibold text-warn">{t('workout.mistakes')}</div>
                <ul className="list-inside list-disc space-y-1 text-ink">
                  {infoExerciseDef.commonMistakes.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Sheet>

      {/* Partial Finish Confirmation */}
      <ConfirmDialog
        open={confirmIncomplete}
        title={t('workout.incompleteTitle')}
        body={t('workout.incompleteBody', {
          done: totalCompletedSets,
          total: totalPlannedSets,
        })}
        confirmLabel={t('workout.savePartial')}
        tone="primary"
        onCancel={() => setConfirmIncomplete(false)}
        onConfirm={() => {
          setConfirmIncomplete(false);
          completeCurrentWorkout();
        }}
      />

      {/* Discard Confirmation */}
      <ConfirmDialog
        open={confirmDiscard}
        title={t('workout.discardTitle')}
        body={t('workout.discardBody')}
        confirmLabel={t('workout.discardConfirm')}
        tone="danger"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={async () => {
          await db.activeWorkout.delete('current');
          setConfirmDiscard(false);
          setIsWorkoutLoggerOpen(false);
        }}
      />

      {/* Exercise Picker */}
      <ExercisePickerModal
        isOpen={pickerState.open}
        onClose={() => setPickerState({ open: false, mode: 'add' })}
        onSelect={handleSelectPickerExercise}
        exercises={exercises}
        title={
          pickerState.mode === 'replace'
            ? t('workout.replaceExercise')
            : t('workout.addExercise')
        }
        replacingExercise={pickerState.replacingDef}
        onOpenCreateCustom={() => {
          setPickerState({ open: false, mode: 'add' });
          setIsExerciseLibraryModalOpen(true);
        }}
      />
    </div>
  );
}

export function MinimizedWorkoutBar() {
  const { activeTab, activeWorkout, isWorkoutLoggerOpen, setIsWorkoutLoggerOpen } =
    useApp();
  const { t } = useT();

  const shouldShow =
    Boolean(activeWorkout) && !isWorkoutLoggerOpen && activeTab !== 'home';

  useEffect(() => {
    document.documentElement.style.setProperty('--mini-h', shouldShow ? '4.25rem' : '0px');
    return () => {
      document.documentElement.style.setProperty('--mini-h', '0px');
    };
  }, [shouldShow]);

  if (!shouldShow || !activeWorkout) return null;

  const doneSets = activeWorkout.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
    0
  );

  return (
    <div
      className="fixed inset-x-3 z-30 mx-auto max-w-xl lg:hidden"
      style={{
        bottom: 'calc(var(--nav-h) + env(safe-area-inset-bottom) + 0.5rem)',
      }}
    >
      <button
        type="button"
        onClick={() => setIsWorkoutLoggerOpen(true)}
        className="press flex min-h-14 w-full items-center justify-between gap-3 rounded-card bg-brand px-4 py-2.5 text-brand-on shadow-lg"
      >
        <div className="min-w-0 text-left">
          <div className="text-xs font-medium opacity-85">
            {t('home.workoutInProgress')}
          </div>
          <div className="truncate text-sm font-bold">
            {activeWorkout.routineName} · {t('home.setsCompleted', { n: doneSets })}
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-control bg-white/15 px-3 py-1.5 text-xs font-bold">
          {t('home.resumeWorkout')}
          <ChevronUp className="h-4 w-4" aria-hidden />
        </span>
      </button>
    </div>
  );
}
