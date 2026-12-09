import type {
  ActiveWorkoutState,
  AppSettings,
  ExerciseDefinition,
  LoggedExercise,
  LoggedSet,
  RecoveryLog,
  WeightRecommendation,
  WorkoutRecord,
  WorkoutRoutine,
} from '../types';
import { db, type MyStrengthDatabase } from '../db/database';
import { toLocalIsoDate } from '../utils/dates';
import {
  generateExerciseRecommendation,
  generateRoutineRecommendations,
} from './recommendationEngine';

export function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function buildLoggedExerciseFromDefinition(params: {
  exercise: ExerciseDefinition;
  targetSets: number;
  targetReps: number;
  repRangeMin?: number;
  repRangeMax?: number;
  recommendedWeightKg: number;
  restSeconds: number;
  settings: AppSettings;
}): LoggedExercise {
  const {
    exercise,
    targetSets,
    targetReps,
    repRangeMin,
    repRangeMax,
    recommendedWeightKg,
    restSeconds,
    settings,
  } = params;

  const safeSetsCount = Math.max(1, targetSets);
  const safeWeight = Math.max(0, recommendedWeightKg);
  const sets: LoggedSet[] = Array.from({ length: safeSetsCount }, (_, i) => ({
    id: makeId('set'),
    setNumber: i + 1,
    classification: 'working',
    weightKg: safeWeight,
    reps: Math.max(1, targetReps),
    completed: false,
  }));

  return {
    id: makeId('lex'),
    exerciseId: exercise.id,
    exerciseNameSnapshot: exercise.name,
    equipmentSnapshot: exercise.equipment,
    weightConventionSnapshot: exercise.weightConvention,
    barbellWeightKgSnapshot: settings.barbellWeightKg,
    startingResistanceKgSnapshot: exercise.startingResistanceKg,
    targetSets: safeSetsCount,
    targetReps: Math.max(1, targetReps),
    repRangeMin,
    repRangeMax,
    recommendedWeightKg: safeWeight,
    restSeconds: restSeconds > 0 ? restSeconds : exercise.defaultRestSeconds,
    skipped: false,
    sets,
  };
}

export async function startWorkoutSession(params: {
  routine: WorkoutRoutine | null;
  customTitle?: string;
  date?: string;
  exercisesMap: Map<string, ExerciseDefinition>;
  workouts: WorkoutRecord[];
  recoveryLogs: RecoveryLog[];
  settings: AppSettings;
  useRecommendedWeights?: boolean;
  targetDb?: MyStrengthDatabase;
}): Promise<ActiveWorkoutState> {
  const {
    routine,
    customTitle,
    date = toLocalIsoDate(),
    exercisesMap,
    workouts,
    recoveryLogs,
    settings,
    useRecommendedWeights = true,
    targetDb = db,
  } = params;

  const nowIso = new Date().toISOString();

  if (routine && routine.kind === 'running') {
    const active: ActiveWorkoutState = {
      id: 'current',
      date,
      startedAt: nowIso,
      accumulatedPauseSeconds: 0,
      routineId: routine.id,
      routineName: customTitle || routine.name,
      workoutType: 'running',
      activeExerciseIndex: 0,
      exercises: [],
      running: {
        plannedDistanceKm: routine.runningTarget?.distanceKm ?? 5,
        actualDistanceKm: routine.runningTarget?.distanceKm ?? 5,
        perceivedEffort:
          routine.runningTarget?.intensity === 'Easy' ? 'Easy' : 'Moderate',
        completed: false,
      },
      notes: '',
      restTimer: null,
      updatedAt: nowIso,
    };
    await targetDb.activeWorkout.put(active);
    return active;
  }

  const loggedExercises: LoggedExercise[] = [];
  if (routine) {
    for (const item of routine.exercises) {
      if (!item.enabled || item.temporarilySkipped) continue;
      const def = exercisesMap.get(item.exerciseId);
      if (!def) continue;

      let startWeight = item.recommendedWeightKg;
      if (useRecommendedWeights) {
        const rec = generateExerciseRecommendation({
          exercise: def,
          routineItem: item,
          routine,
          workouts,
          recoveryLogs,
          settings,
          referenceDateIso: date,
        });
        // Pre-fill routine's configured target weight unless already calibrated or user specifically accepts recommendations;
        // Wait: requirement says "Never silently change the training program." Pre-filling the workout logger with the routine's
        // configured weight while displaying the intelligent recommendation badge (and 1-tap "Use suggested X kg") respects both
        // fast logging AND never silently mutating the program! If routine weight is uncalibrated, item.recommendedWeightKg === rec.suggestedWeightKg anyway.
        startWeight = item.recommendedWeightKg;
        void rec;
      }

      loggedExercises.push(
        buildLoggedExerciseFromDefinition({
          exercise: def,
          targetSets: item.targetSets,
          targetReps: item.targetReps,
          repRangeMin: item.repRangeMin,
          repRangeMax: item.repRangeMax,
          recommendedWeightKg: startWeight,
          restSeconds: item.restSeconds,
          settings,
        })
      );
    }
  }

  const active: ActiveWorkoutState = {
    id: 'current',
    date,
    startedAt: nowIso,
    accumulatedPauseSeconds: 0,
    routineId: routine?.id ?? null,
    routineName: customTitle || routine?.name || 'Custom Workout',
    workoutType: routine?.kind ?? 'strength',
    activeExerciseIndex: 0,
    exercises: loggedExercises,
    notes: '',
    restTimer: null,
    updatedAt: nowIso,
  };

  await targetDb.activeWorkout.put(active);
  return active;
}

export async function saveActiveWorkoutState(
  state: ActiveWorkoutState,
  targetDb: MyStrengthDatabase = db
): Promise<void> {
  await targetDb.activeWorkout.put({
    ...state,
    id: 'current',
    updatedAt: new Date().toISOString(),
  });
}

export async function finishActiveWorkoutSession(params: {
  active: ActiveWorkoutState;
  latestBodyWeightKg?: number;
  targetDb?: MyStrengthDatabase;
}): Promise<{
  record: WorkoutRecord;
  nextRecommendations: WeightRecommendation[];
}> {
  const { active, latestBodyWeightKg, targetDb = db } = params;
  const now = new Date();
  const finishedAt = now.toISOString();
  const startMs = new Date(active.startedAt).getTime();
  const rawElapsedSec = Math.max(60, Math.round((now.getTime() - startMs) / 1000));
  const extraCurrentPauseSec = active.pausedAt
    ? Math.max(0, Math.round((now.getTime() - new Date(active.pausedAt).getTime()) / 1000))
    : 0;
  const durationSeconds = Math.max(
    60,
    rawElapsedSec - (active.accumulatedPauseSeconds || 0) - extraCurrentPauseSec
  );

  // Determine completed vs partial status accurately
  let isFullyCompleted = true;
  let anyCompletedWork = false;

  if (active.workoutType === 'running' && active.running) {
    const runDone = active.running.completed || active.running.actualDistanceKm > 0;
    anyCompletedWork = runDone;
    isFullyCompleted = runDone;
  } else {
    for (const ex of active.exercises) {
      if (ex.skipped) {
        isFullyCompleted = false;
        continue;
      }
      const workingSets = ex.sets.filter((s) => s.classification === 'working');
      const completedWorking = workingSets.filter((s) => s.completed);
      if (completedWorking.length > 0) anyCompletedWork = true;
      if (completedWorking.length < workingSets.length) {
        isFullyCompleted = false;
      }
    }
    if (active.exercises.length === 0) {
      isFullyCompleted = false;
    }
  }

  const status = isFullyCompleted && anyCompletedWork ? 'completed' : 'partial';

  // Ensure running session marks completed if user hit finish on a running workout with distance > 0
  const finalizedRunning = active.running
    ? {
        ...active.running,
        completed: active.running.completed || active.running.actualDistanceKm > 0,
      }
    : undefined;

  const record: WorkoutRecord = {
    id: makeId('wk'),
    date: active.date,
    startedAt: active.startedAt,
    finishedAt,
    durationSeconds,
    routineId: active.routineId,
    routineNameSnapshot: active.routineName,
    kind: active.routineId ? 'program' : 'custom',
    status,
    workoutType: active.workoutType,
    exercises: active.exercises,
    running: finalizedRunning,
    bodyWeightKgSnapshot: latestBodyWeightKg,
    notes: active.notes.trim() || undefined,
    updatedAt: finishedAt,
  };

  await targetDb.transaction(
    'rw',
    [targetDb.workouts, targetDb.activeWorkout, targetDb.routines],
    async () => {
      await targetDb.workouts.put(record);
      await targetDb.activeWorkout.delete('current');

      // Mark calibrated status on routine items that were actually performed (without silently changing target weights!)
      if (active.routineId) {
        const routine = await targetDb.routines.get(active.routineId);
        if (routine) {
          const performedExerciseIds = new Set(
            active.exercises
              .filter(
                (ex) =>
                  !ex.skipped &&
                  ex.sets.some((s) => s.completed && s.classification === 'working')
              )
              .map((ex) => ex.exerciseId)
          );
          if (performedExerciseIds.size > 0) {
            const updatedItems = routine.exercises.map((item) =>
              performedExerciseIds.has(item.exerciseId)
                ? { ...item, isCalibrated: true }
                : item
            );
            await targetDb.routines.update(routine.id, {
              exercises: updatedItems,
              updatedAt: finishedAt,
            });
          }
        }
      }
    }
  );

  // Compute post-workout next-session recommendations
  let nextRecommendations: WeightRecommendation[] = [];
  if (active.routineId) {
    const [routine, allExercises, allWorkouts, allRecovery, settings] = await Promise.all([
      targetDb.routines.get(active.routineId),
      targetDb.exercises.toArray(),
      targetDb.workouts.toArray(),
      targetDb.recoveryLogs.toArray(),
      targetDb.settings.get('default'),
    ]);
    if (routine && settings && routine.kind !== 'running') {
      const exMap = new Map(allExercises.map((e) => [e.id, e]));
      nextRecommendations = generateRoutineRecommendations({
        routine,
        exercisesMap: exMap,
        workouts: allWorkouts,
        recoveryLogs: allRecovery,
        settings,
        referenceDateIso: active.date,
      });
    }
  }

  return { record, nextRecommendations };
}
