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
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  SkipForward,
  Sparkles,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type {
  ExerciseDefinition,
  FormQuality,
  LoggedExercise,
  LoggedSet,
  RirValue,
} from '../../types';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import {
  buildLoggedExerciseFromDefinition,
  makeId,
  saveActiveWorkoutState,
} from '../../services/workoutWorkflow';
import {
  calculatePlatesPerSide,
  calculateTotalBarbellLoadKg,
  getWeightConventionLabel,
} from '../../services/weightCalculations';
import { generateExerciseRecommendation } from '../../services/recommendationEngine';
import { formatDurationClock, formatPaceMinPerKm } from '../../utils/dates';
import { ExercisePickerModal } from '../common/ExercisePickerModal';

const RIR_OPTIONS: RirValue[] = ['0', '1', '2', '3', '4', '5+', 'unknown'];
const FORM_OPTIONS: { value: FormQuality; label: string }[] = [
  { value: 'good', label: 'Good' },
  { value: 'acceptable', label: 'Acceptable' },
  { value: 'poor', label: 'Poor' },
];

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

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expandedGuideId, setExpandedGuideId] = useState<string | null>(null);
  const [expandedSetDetailId, setExpandedSetDetailId] = useState<string | null>(null);
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: 'add' | 'replace';
    targetLoggedExerciseId?: string;
    replacingDef?: ExerciseDefinition | null;
  }>({ open: false, mode: 'add' });
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Tick 1-second clock for elapsed workout timer & wall-clock rest timer
  useEffect(() => {
    if (!activeWorkout || !isWorkoutLoggerOpen) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeWorkout, isWorkoutLoggerOpen]);

  // Check if rest timer just expired
  useEffect(() => {
    if (!activeWorkout?.restTimer || activeWorkout.pausedAt) return;
    const remaining = Math.ceil((activeWorkout.restTimer.endTimeMs - nowMs) / 1000);
    if (remaining <= 0) {
      if (settings.restTimerSound) {
        playRestCompleteChime();
      }
      saveActiveWorkoutState({
        ...activeWorkout,
        restTimer: null,
      });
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
    await saveActiveWorkoutState({
      ...activeWorkout,
      ...patch,
    });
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
                // Thoughtful smart default: if marking complete and form wasn't explicitly set, leave optional or quick-selectable below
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
      setExpandedSetDetailId(set.id);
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
        workoutType: activeWorkout.workoutType === 'running' ? 'mixed' : activeWorkout.workoutType,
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
      return `${w.date}: ${done.map((s) => `${s.weightKg}kg×${s.reps}`).join(', ')}`;
    }
    return null;
  };

  const totalCompletedSets = activeWorkout.exercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
    0
  );
  const totalPlannedSets = activeWorkout.exercises.reduce(
    (acc, ex) => acc + (ex.skipped ? 0 : ex.sets.length),
    0
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-50">
      {/* Top Sticky Gym Header */}
      <header className="safe-top px-3 sm:px-5 pb-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setIsWorkoutLoggerOpen(false)}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              title="Minimize workout (keeps progress saved)"
              aria-label="Minimize active workout"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold truncate">
                {activeWorkout.routineName}
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400">
                  <Clock className="w-3.5 h-3.5" />
                  {formatDurationClock(elapsedSeconds)}
                </span>
                {isPaused && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 font-semibold text-[10px]">
                    PAUSED
                  </span>
                )}
                {activeWorkout.workoutType !== 'running' && (
                  <span>
                    · {totalCompletedSets}/{totalPlannedSets} sets
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTogglePause}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              aria-label={isPaused ? 'Resume workout' : 'Pause workout'}
              title={isPaused ? 'Resume workout' : 'Pause workout'}
            >
              {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={completeCurrentWorkout}
              className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition-colors"
            >
              <Check className="w-4 h-4" />
              Finish
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Workout Body */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 pb-36">
        <div className="max-w-3xl mx-auto space-y-4">
          {/* Barbell Weight Convention Clarity Pill */}
          {activeWorkout.exercises.some(
            (e) => e.weightConventionSnapshot === 'barbell'
          ) && (
            <div className="px-3.5 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-between gap-2 text-xs text-blue-700 dark:text-blue-300">
              <span>
                <strong>Barbell Mode:</strong> Enter combined plate weight on both sides (excl.{' '}
                {settings.barbellWeightKg} kg bar
                {settings.barbellWeightVerified ? '' : ' assumption'}).
              </span>
            </div>
          )}

          {/* Running Logger View */}
          {(activeWorkout.workoutType === 'running' || activeWorkout.running) &&
            activeWorkout.running && (
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                      Aerobic Session
                    </span>
                    <h2 className="text-lg font-bold mt-0.5">
                      Easy Run — Target {activeWorkout.running.plannedDistanceKm} km
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No mandatory distance or pace progression · Keep effort conversational
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Distance (km)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      value={activeWorkout.running.actualDistanceKm}
                      onChange={(e) => {
                        const dist = Math.max(0, Number(e.target.value) || 0);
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
                      className="w-full h-11 px-3 rounded-xl text-base font-bold tabular-nums bg-slate-100 dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Duration (minutes)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={
                        activeWorkout.running.durationSeconds
                          ? Math.round((activeWorkout.running.durationSeconds / 60) * 10) /
                            10
                          : ''
                      }
                      placeholder="e.g. 32"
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
                      className="w-full h-11 px-3 rounded-xl text-base font-bold tabular-nums bg-slate-100 dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Avg Pace (auto)
                    </label>
                    <div className="w-full h-11 px-3 rounded-xl flex items-center text-sm font-bold tabular-nums bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-slate-700">
                      {formatPaceMinPerKm(activeWorkout.running.averagePaceSecPerKm)}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Avg HR (bpm, opt.)
                    </label>
                    <input
                      type="number"
                      min={40}
                      max={230}
                      value={activeWorkout.running.averageHeartRateBpm ?? ''}
                      placeholder="e.g. 142"
                      onChange={(e) => {
                        const hr = Number(e.target.value);
                        updateWorkout({
                          running: {
                            ...activeWorkout.running!,
                            averageHeartRateBpm: hr > 0 ? hr : undefined,
                          },
                        });
                      }}
                      className="w-full h-11 px-3 rounded-xl text-base font-bold tabular-nums bg-slate-100 dark:bg-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Perceived Effort
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {(['Easy', 'Moderate', 'Challenging', 'Hard'] as const).map((eff) => (
                      <button
                        key={eff}
                        type="button"
                        onClick={() =>
                          updateWorkout({
                            running: { ...activeWorkout.running!, perceivedEffort: eff },
                          })
                        }
                        className={`py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                          activeWorkout.running?.perceivedEffort === eff
                            ? 'bg-cyan-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {eff}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateWorkout({
                      running: {
                        ...activeWorkout.running!,
                        completed: !activeWorkout.running!.completed,
                      },
                    })
                  }
                  className={`w-full h-12 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                    activeWorkout.running.completed
                      ? 'bg-emerald-600 text-white'
                      : 'bg-blue-600 hover:bg-blue-500 text-white'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  {activeWorkout.running.completed
                    ? 'Run Marked Complete'
                    : 'Mark 5 km Run Complete'}
                </button>
              </div>
            )}

          {/* Strength Exercises */}
          {activeWorkout.exercises.map((ex, exIndex) => {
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
            const isGuideOpen = expandedGuideId === ex.id;

            // Representative barbell weight for plate breakdown helper
            const activeSampleSet =
              ex.sets.find((s) => !s.completed) ?? ex.sets[ex.sets.length - 1];
            const sampleWeight = activeSampleSet?.weightKg ?? 0;
            const plateBreakdown =
              ex.weightConventionSnapshot === 'barbell'
                ? calculatePlatesPerSide(sampleWeight, settings.availablePlatesKg)
                : null;

            return (
              <div
                key={ex.id}
                className={`rounded-2xl bg-white dark:bg-slate-900 border transition-colors ${
                  ex.skipped
                    ? 'border-slate-200/60 dark:border-slate-800/60 opacity-65'
                    : 'border-slate-200 dark:border-slate-800 shadow-xs'
                }`}
              >
                {/* Exercise Card Header */}
                <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800/80 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                          {ex.exerciseNameSnapshot}
                        </h2>
                        {ex.skipped && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-amber-500/20 text-amber-600 dark:text-amber-300">
                            Skipped
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          {def ? def.primaryMuscles.join(', ') : ex.equipmentSnapshot}
                        </span>
                        <span>·</span>
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {getWeightConventionLabel(
                            ex.weightConventionSnapshot,
                            ex.barbellWeightKgSnapshot,
                            settings.barbellWeightVerified
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Quick Exercise Controls */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedGuideId(isGuideOpen ? null : ex.id)
                        }
                        className={`p-2 rounded-lg text-xs transition-colors ${
                          isGuideOpen
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                        title="Instructions & Technique Cues"
                        aria-label="Instructions and technique cues"
                      >
                        <Info className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPickerState({
                            open: true,
                            mode: 'replace',
                            targetLoggedExerciseId: ex.id,
                            replacingDef: def ?? null,
                          })
                        }
                        className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                        title="Replace exercise"
                        aria-label={`Replace ${ex.exerciseNameSnapshot}`}
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={exIndex === 0}
                        onClick={() => handleReorderExercise(exIndex, -1)}
                        className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                        title="Move up"
                        aria-label="Move exercise up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={exIndex === activeWorkout.exercises.length - 1}
                        onClick={() => handleReorderExercise(exIndex, 1)}
                        className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                        title="Move down"
                        aria-label="Move exercise down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateExercise(ex.id, (curr) => ({
                            ...curr,
                            skipped: !curr.skipped,
                          }))
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                          ex.skipped
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {ex.skipped ? 'Resume' : 'Skip'}
                      </button>
                    </div>
                  </div>

                  {/* Planned target, Previous performance & Intelligent Recommendation Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold tabular-nums">
                        Plan: {ex.targetSets} ×{' '}
                        {ex.repRangeMin &&
                        ex.repRangeMax &&
                        ex.repRangeMax > ex.repRangeMin
                          ? `${ex.repRangeMin}–${ex.repRangeMax}`
                          : ex.targetReps}
                      </span>
                      {prevPerf && (
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          Last: {prevPerf}
                        </span>
                      )}
                    </div>

                    {rec && (
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold tabular-nums ${
                            rec.action === 'increase'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : rec.action === 'decrease'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" />
                          Rec: {rec.suggestedWeightKg} kg
                          {!rec.isCalibrated ? ' (Trial)' : ''}
                        </span>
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
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            Apply to sets
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Barbell Plate Breakdown Chip */}
                  {plateBreakdown && !ex.skipped && (
                    <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>
                        <strong>{sampleWeight} kg plates</strong> ={' '}
                        <strong>{plateBreakdown.perSideKg} kg / side</strong>
                        {plateBreakdown.platesPerSide.length > 0 &&
                          ` (${plateBreakdown.platesPerSide
                            .map((p) => `${p.count}×${p.plateKg}`)
                            .join(' + ')})`}
                      </span>
                      {settings.showTotalBarbellLoadSecondary && (
                        <span className="text-slate-500 dark:text-slate-400">
                          Total load w/ {ex.barbellWeightKgSnapshot}kg bar:{' '}
                          <strong>
                            {calculateTotalBarbellLoadKg(
                              sampleWeight,
                              ex.barbellWeightKgSnapshot
                            )}{' '}
                            kg
                          </strong>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Collapsible Instructions & Technique Cues */}
                  {isGuideOpen && def && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 space-y-2 text-xs">
                      {rec && (
                        <div className="text-slate-700 dark:text-slate-200 pb-1.5 border-b border-slate-200 dark:border-slate-700">
                          <strong>Recommendation Note:</strong> {rec.reason}
                        </div>
                      )}
                      {def.cues.length > 0 && (
                        <div>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            Technique Cues:
                          </span>
                          <ul className="list-disc list-inside mt-0.5 space-y-0.5 text-slate-700 dark:text-slate-200">
                            {def.cues.map((c, idx) => (
                              <li key={idx}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {def.instructions.length > 0 && (
                        <div>
                          <span className="font-bold text-slate-600 dark:text-slate-300">
                            Execution:
                          </span>
                          <ol className="list-decimal list-inside mt-0.5 space-y-0.5 text-slate-600 dark:text-slate-300">
                            {def.instructions.map((step, idx) => (
                              <li key={idx}>{step}</li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Sets Logging Table */}
                {!ex.skipped && (
                  <div className="p-3 sm:p-4 space-y-2.5">
                    {ex.sets.map((set) => {
                      const isExpanded = expandedSetDetailId === set.id;
                      return (
                        <div
                          key={set.id}
                          className={`rounded-xl p-2.5 border transition-colors ${
                            set.completed
                              ? 'bg-emerald-500/8 border-emerald-500/30'
                              : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 sm:gap-2.5">
                            {/* Set Classification Toggle (Warm-up vs Working #) */}
                            <button
                              type="button"
                              onClick={() => {
                                const nextClass =
                                  set.classification === 'working'
                                    ? 'warmup'
                                    : 'working';
                                handleUpdateSetField(ex.id, set.id, {
                                  classification: nextClass,
                                });
                              }}
                              className={`w-9 h-11 rounded-lg text-xs font-bold shrink-0 tabular-nums transition-colors ${
                                set.classification === 'warmup'
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : 'bg-slate-200/80 dark:bg-slate-700/80 text-slate-800 dark:text-slate-100'
                              }`}
                              title="Tap to toggle Warm-up (W) vs Working set"
                            >
                              {set.classification === 'warmup' ? 'W' : set.setNumber}
                            </button>

                            {/* Weight Stepper + Input */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 overflow-hidden h-11">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateSetField(ex.id, set.id, {
                                      weightKg: Math.max(
                                        0,
                                        Math.round((set.weightKg - stepKg) * 100) / 100
                                      ),
                                    })
                                  }
                                  className="w-9 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200"
                                  aria-label="Decrease weight"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={0}
                                  step="0.25"
                                  value={set.weightKg}
                                  aria-label={`${ex.exerciseNameSnapshot} set ${set.setNumber} weight kg`}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    handleUpdateSetField(ex.id, set.id, {
                                      weightKg: Number.isFinite(val)
                                        ? Math.max(0, val)
                                        : 0,
                                    });
                                  }}
                                  className="w-full text-center text-sm sm:text-base font-bold tabular-nums bg-transparent focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateSetField(ex.id, set.id, {
                                      weightKg: Math.max(
                                        0,
                                        Math.round((set.weightKg + stepKg) * 100) / 100
                                      ),
                                    })
                                  }
                                  className="w-9 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200"
                                  aria-label="Increase weight"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Reps Stepper + Input */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 overflow-hidden h-11">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateSetField(ex.id, set.id, {
                                      reps: Math.max(0, set.reps - 1),
                                    })
                                  }
                                  className="w-8 sm:w-9 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  aria-label="Decrease reps"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  max={200}
                                  value={set.reps}
                                  aria-label={`${ex.exerciseNameSnapshot} set ${set.setNumber} reps`}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value, 10);
                                    handleUpdateSetField(ex.id, set.id, {
                                      reps: Number.isFinite(val)
                                        ? Math.max(0, val)
                                        : 0,
                                    });
                                  }}
                                  className="w-full text-center text-sm sm:text-base font-bold tabular-nums bg-transparent focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateSetField(ex.id, set.id, {
                                      reps: set.reps + 1,
                                    })
                                  }
                                  className="w-8 sm:w-9 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  aria-label="Increase reps"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Expand Optional RIR/Form toggle */}
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSetDetailId(isExpanded ? null : set.id)
                              }
                              className={`px-2 h-11 rounded-xl text-[11px] font-semibold shrink-0 border transition-colors ${
                                set.formQuality || (set.rir && set.rir !== 'unknown')
                                  ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500'
                              }`}
                              title="Log Form Quality & RIR"
                            >
                              {set.formQuality
                                ? `${set.formQuality === 'good' ? 'Good' : set.formQuality === 'acceptable' ? 'OK' : 'Poor'}${
                                    set.rir && set.rir !== 'unknown'
                                      ? `·R${set.rir}`
                                      : ''
                                  }`
                                : 'RIR'}
                            </button>

                            {/* 1-Tap Complete Set Button */}
                            <motion.button
                              whileTap={{ scale: 0.92 }}
                              type="button"
                              onClick={() => handleToggleSetComplete(ex, set)}
                              aria-label={
                                set.completed ? 'Mark set incomplete' : 'Complete set'
                              }
                              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 font-bold transition-colors ${
                                set.completed
                                  ? 'bg-emerald-600 text-white shadow-xs'
                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 hover:bg-blue-600 hover:text-white'
                              }`}
                            >
                              <Check className="w-5 h-5" />
                            </motion.button>
                          </div>

                          {/* Optional Quick Form Quality, RIR, Note & Delete Set Drawer */}
                          {isExpanded && (
                            <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px] font-semibold text-slate-500 mr-1">
                                    Form:
                                  </span>
                                  {FORM_OPTIONS.map((f) => (
                                    <button
                                      key={f.value}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateSetField(ex.id, set.id, {
                                          formQuality:
                                            set.formQuality === f.value
                                              ? undefined
                                              : f.value,
                                        })
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                        set.formQuality === f.value
                                          ? f.value === 'good'
                                            ? 'bg-emerald-600 text-white'
                                            : f.value === 'acceptable'
                                              ? 'bg-amber-500 text-white'
                                              : 'bg-rose-600 text-white'
                                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                      }`}
                                    >
                                      {f.label}
                                    </button>
                                  ))}
                                </div>

                                {ex.sets.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSet(ex, set.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Remove Set
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[11px] font-semibold text-slate-500 mr-1">
                                  RIR (Reps in Reserve):
                                </span>
                                {RIR_OPTIONS.map((r) => (
                                  <button
                                    key={r}
                                    type="button"
                                    onClick={() =>
                                      handleUpdateSetField(ex.id, set.id, {
                                        rir: set.rir === r ? undefined : r,
                                      })
                                    }
                                    className={`px-2 py-1 rounded-lg text-xs font-semibold tabular-nums ${
                                      set.rir === r
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {r === 'unknown' ? '?' : r}
                                  </button>
                                ))}
                              </div>

                              <input
                                type="text"
                                value={set.notes ?? ''}
                                onChange={(e) =>
                                  handleUpdateSetField(ex.id, set.id, {
                                    notes: e.target.value,
                                  })
                                }
                                placeholder="Optional set note (e.g. paused clean, beltless)..."
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Add Set & Pain Report Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleAddSet(ex)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Set
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateExercise(ex.id, (curr) => ({
                              ...curr,
                              painReported: !curr.painReported,
                            }))
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                            ex.painReported
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {ex.painReported ? 'Pain Flagged' : 'Report Pain'}
                        </button>
                      </div>
                    </div>

                    {ex.painReported && (
                      <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                        <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">
                          Safety first: Do not push through joint or sharp muscular pain. Stop or switch to a pain-free variation; weight progression is automatically paused.
                        </p>
                        <input
                          type="text"
                          value={ex.painNote ?? ''}
                          onChange={(e) =>
                            updateExercise(ex.id, (curr) => ({
                              ...curr,
                              painNote: e.target.value,
                            }))
                          }
                          placeholder="Describe discomfort location/feel (optional)..."
                          className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-rose-500/30"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Add Exercise Mid-Workout + Session Notes + Discard */}
          <div className="space-y-3 pt-2">
            <button
              type="button"
              onClick={() => setPickerState({ open: true, mode: 'add' })}
              className="w-full py-3 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-sm font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/5 flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Exercise to Workout
            </button>

            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Workout Notes (Optional)
              </label>
              <textarea
                rows={2}
                value={activeWorkout.notes}
                onChange={(e) => updateWorkout({ notes: e.target.value })}
                placeholder="How did bar speed, equipment setup, or energy feel today?"
                className="w-full text-sm bg-transparent focus:outline-none resize-none"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              {!confirmDiscard ? (
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(true)}
                  className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline px-2 py-1"
                >
                  Discard unfinished workout
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-600 dark:text-rose-400 font-semibold">
                    Discard current progress?
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await db.activeWorkout.delete('current');
                      setConfirmDiscard(false);
                      setIsWorkoutLoggerOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white"
                  >
                    Yes, Discard
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-200 dark:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={completeCurrentWorkout}
                className="px-5 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                Finish & Save Workout
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Persistent Wall-Clock Rest Timer Bar */}
      <AnimatePresence>
        {activeWorkout.restTimer && restRemainingSec > 0 && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            className="fixed bottom-0 inset-x-0 z-50 safe-bottom-nav px-3 pb-3 pt-2 bg-slate-900/95 text-white backdrop-blur-md border-t border-slate-700 shadow-2xl"
          >
            <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-600/25 border border-blue-500/40 flex items-center justify-center shrink-0">
                  <Timer className="w-5 h-5 text-blue-400" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400 truncate">
                    Rest · {activeWorkout.restTimer.exerciseName}
                  </div>
                  <div className="text-xl font-extrabold tabular-nums text-white leading-tight">
                    {formatDurationClock(restRemainingSec)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleAdjustRestTimer(-15)}
                  className="px-2.5 h-9 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 tabular-nums"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustRestTimer(30)}
                  className="px-2.5 h-9 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 tabular-nums"
                >
                  +30s
                </button>
                <button
                  type="button"
                  onClick={() => updateWorkout({ restTimer: null })}
                  className="inline-flex items-center gap-1 px-3 h-9 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Skip
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Exercise Picker Modal for Add / Replace */}
      <ExercisePickerModal
        isOpen={pickerState.open}
        onClose={() => setPickerState({ open: false, mode: 'add' })}
        onSelect={handleSelectPickerExercise}
        exercises={exercises}
        title={
          pickerState.mode === 'replace'
            ? 'Replace Exercise in Workout'
            : 'Add Exercise to Workout'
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
  const { activeWorkout, isWorkoutLoggerOpen, setIsWorkoutLoggerOpen } = useApp();
  if (!activeWorkout || isWorkoutLoggerOpen) return null;

  const doneSets = activeWorkout.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
    0
  );

  return (
    <div className="fixed bottom-[4.75rem] inset-x-3 z-30 max-w-2xl mx-auto">
      <button
        type="button"
        onClick={() => setIsWorkoutLoggerOpen(true)}
        className="w-full px-4 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white shadow-xl flex items-center justify-between gap-3 transition-transform active:scale-[0.99]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-pulse shrink-0" />
          <div className="text-left min-w-0">
            <div className="text-xs font-medium text-blue-100">Active Workout in Progress</div>
            <div className="text-sm font-bold truncate">
              {activeWorkout.routineName} · {doneSets} sets logged
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-bold bg-white/15 px-3 py-1.5 rounded-xl shrink-0">
          Resume
          <ChevronUp className="w-4 h-4" />
        </span>
      </button>
    </div>
  );
}
