import type {
  AppSettings,
  ExerciseDefinition,
  LoggedExercise,
  PainArea,
  RecoveryLog,
  RirValue,
  RoutineExerciseItem,
  WeightRecommendation,
  WorkoutRecord,
  WorkoutRoutine,
} from '../types';
import { roundToStep } from './weightCalculations';

function parseRirNumeric(rir?: RirValue): number | null {
  if (!rir || rir === 'unknown') return null;
  if (rir === '5+') return 5;
  const n = Number(rir);
  return Number.isFinite(n) ? n : null;
}

const MUSCLE_TO_PAIN_AREAS: Record<string, PainArea[]> = {
  Quadriceps: ['Knees', 'Hips', 'Lower Back'],
  Hamstrings: ['Lower Back', 'Hips', 'Knees'],
  Glutes: ['Hips', 'Lower Back'],
  Calves: ['Ankles', 'Knees'],
  Chest: ['Shoulders', 'Elbows', 'Wrists'],
  Shoulders: ['Shoulders', 'Neck', 'Elbows'],
  'Rear Delts': ['Shoulders', 'Neck'],
  Triceps: ['Elbows', 'Wrists', 'Shoulders'],
  Back: ['Lower Back', 'Upper Back', 'Shoulders', 'Elbows'],
  Lats: ['Shoulders', 'Upper Back', 'Elbows'],
  'Upper Back': ['Upper Back', 'Shoulders', 'Neck'],
  'Lower Back': ['Lower Back', 'Hips'],
  Biceps: ['Elbows', 'Wrists', 'Shoulders'],
  Forearms: ['Wrists', 'Elbows'],
  Core: ['Lower Back', 'Hips'],
};

function getRelevantPainFromRecovery(
  exercise: ExerciseDefinition,
  recentRecovery: RecoveryLog | null
): { hasPain: boolean; summary: string } {
  if (!recentRecovery || recentRecovery.painReports.length === 0) {
    return { hasPain: false, summary: '' };
  }
  const relevantAreas = new Set<PainArea>();
  for (const m of [...exercise.primaryMuscles, ...exercise.secondaryMuscles]) {
    for (const area of MUSCLE_TO_PAIN_AREAS[m] ?? []) {
      relevantAreas.add(area);
    }
  }

  const matched = recentRecovery.painReports.filter(
    (p) => relevantAreas.has(p.area) || p.severity === 'severe'
  );
  if (matched.length === 0) return { hasPain: false, summary: '' };

  const desc = matched
    .map((m) => `${m.area} (${m.severity}${m.description ? `: ${m.description}` : ''})`)
    .join(', ');
  return { hasPain: true, summary: desc };
}

function evaluateRecoveryFatigue(
  recentRecovery: RecoveryLog | null,
  settings: AppSettings
): { isPoorRecovery: boolean; reason: string } {
  if (!settings.useRecoveryInRecommendations || !recentRecovery) {
    return { isPoorRecovery: false, reason: '' };
  }

  const flags: string[] = [];
  if (typeof recentRecovery.sleepHours === 'number' && recentRecovery.sleepHours < 5.5) {
    flags.push(`short sleep (${recentRecovery.sleepHours}h)`);
  }
  if (typeof recentRecovery.sleepQuality === 'number' && recentRecovery.sleepQuality <= 2) {
    flags.push(`low sleep quality (${recentRecovery.sleepQuality}/5)`);
  }
  if (typeof recentRecovery.energyLevel === 'number' && recentRecovery.energyLevel <= 2) {
    flags.push(`low energy (${recentRecovery.energyLevel}/5)`);
  }
  if (typeof recentRecovery.muscleSoreness === 'number' && recentRecovery.muscleSoreness >= 4) {
    flags.push(`high muscle soreness (${recentRecovery.muscleSoreness}/5)`);
  }

  if (flags.length === 0) {
    return { isPoorRecovery: false, reason: '' };
  }
  return {
    isPoorRecovery: true,
    reason: flags.join(', '),
  };
}

function getEffectiveIncrementKg(
  exercise: ExerciseDefinition,
  settings: AppSettings
): number {
  if (exercise.weightIncrementKg && exercise.weightIncrementKg > 0) {
    // For main barbell exercises, allow global defaultBarbellIncrementKg to govern unless exercise overrides specifically
    if (exercise.isMainLift && exercise.weightConvention === 'barbell') {
      return settings.defaultBarbellIncrementKg > 0
        ? settings.defaultBarbellIncrementKg
        : exercise.weightIncrementKg;
    }
    return exercise.weightIncrementKg;
  }
  switch (exercise.weightConvention) {
    case 'barbell':
      return settings.defaultBarbellIncrementKg || 2.5;
    case 'dumbbell':
      return settings.defaultDumbbellIncrementKg || 1;
    case 'machine_plate':
      return settings.defaultPlateMachineIncrementKg || 5;
    case 'cable':
    case 'machine_stack':
      return settings.defaultMachineIncrementKg || 2.5;
    case 'bodyweight':
      return 2.5;
    case 'cardio':
      return 0;
  }
}

function getConservativeTrialWeightKg(exercise: ExerciseDefinition): number {
  switch (exercise.weightConvention) {
    case 'barbell':
      return 10;
    case 'dumbbell':
      return 5;
    case 'machine_plate':
      return 15;
    case 'cable':
    case 'machine_stack':
      return 10;
    case 'bodyweight':
    case 'cardio':
      return 0;
  }
}

interface SessionMatch {
  workout: WorkoutRecord;
  loggedEx: LoggedExercise;
  sameRoutineContext: boolean;
}

/**
 * Finds chronological (most recent first) completed/partial training sessions
 * containing this exercise. Prioritizes matching routineId context (e.g., Squat on
 * Legs Day 3x5 vs Squat on Powerlifting Day 3x4) so different rep/intensity schemes
 * never overwrite each other's progression!
 */
function findComparableSessions(
  exerciseId: string,
  routineId: string | null,
  workouts: WorkoutRecord[]
): SessionMatch[] {
  const trainingWorkouts = workouts
    .filter((w) => w.kind !== 'baseline_assessment' && w.status !== 'skipped')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  const sameRoutine: SessionMatch[] = [];
  const otherRoutine: SessionMatch[] = [];

  for (const w of trainingWorkouts) {
    for (const ex of w.exercises) {
      if (ex.exerciseId !== exerciseId || ex.skipped) continue;
      const completedWorking = ex.sets.filter(
        (s) => s.completed && s.classification === 'working'
      );
      if (completedWorking.length === 0) continue;

      const isSameContext = routineId !== null && w.routineId === routineId;
      if (isSameContext) {
        sameRoutine.push({ workout: w, loggedEx: ex, sameRoutineContext: true });
      } else {
        otherRoutine.push({ workout: w, loggedEx: ex, sameRoutineContext: false });
      }
    }
  }

  return sameRoutine.length > 0 ? sameRoutine : otherRoutine;
}

function findRecentRecoveryLog(
  recoveryLogs: RecoveryLog[],
  referenceIsoDate?: string
): RecoveryLog | null {
  if (recoveryLogs.length === 0) return null;
  const sorted = [...recoveryLogs].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  const latest = sorted[0];
  if (!referenceIsoDate) return latest;

  // Consider recovery check-ins within the last 3 days as active context
  const refMs = new Date(`${referenceIsoDate}T23:59:59`).getTime();
  const logMs = new Date(`${latest.date}T12:00:00`).getTime();
  const diffDays = (refMs - logMs) / (1000 * 3600 * 24);
  if (diffDays <= 3 && diffDays >= -1) {
    return latest;
  }
  return null;
}

/**
 * Core deterministic, explainable recommendation engine for a single exercise
 * within an optional routine context.
 */
export function generateExerciseRecommendation(params: {
  exercise: ExerciseDefinition;
  routineItem?: RoutineExerciseItem;
  routine?: WorkoutRoutine | null;
  workouts: WorkoutRecord[];
  recoveryLogs: RecoveryLog[];
  settings: AppSettings;
  referenceDateIso?: string;
}): WeightRecommendation {
  const {
    exercise,
    routineItem,
    routine,
    workouts,
    recoveryLogs,
    settings,
    referenceDateIso,
  } = params;

  const routineId = routine?.id ?? null;
  const targetSets = routineItem?.targetSets ?? exercise.defaultSets;
  const targetReps = routineItem?.targetReps ?? exercise.defaultReps;
  const repRangeMin = routineItem?.repRangeMin ?? exercise.repRangeMin ?? targetReps;
  const repRangeMax = routineItem?.repRangeMax ?? exercise.repRangeMax ?? targetReps;
  const currentTargetWeightKg =
    routineItem?.recommendedWeightKg ?? getConservativeTrialWeightKg(exercise);

  // Cardio exercises do not use weight progression
  if (exercise.weightConvention === 'cardio') {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg: null,
      currentTargetWeightKg: 0,
      suggestedWeightKg: 0,
      action: 'maintain',
      confidence: 'high',
      reason: 'Easy aerobic session — maintain comfortable conversational pace without mandatory progression.',
      isCalibrated: true,
    };
  }

  const increment = getEffectiveIncrementKg(exercise, settings);
  const sessions = findComparableSessions(exercise.id, routineId, workouts);
  const recentRecovery = findRecentRecoveryLog(recoveryLogs, referenceDateIso);
  const recoveryPain = getRelevantPainFromRecovery(exercise, recentRecovery);

  const latestSession = sessions[0] ?? null;
  const latestWorkingSets = latestSession
    ? latestSession.loggedEx.sets.filter(
        (s) => s.completed && s.classification === 'working'
      )
    : [];

  const previousWeightKg =
    latestWorkingSets.length > 0
      ? Math.max(...latestWorkingSets.map((s) => s.weightKg))
      : null;

  const previousRepsSummary =
    latestWorkingSets.length > 0
      ? latestWorkingSets.map((s) => `${s.weightKg}kg×${s.reps}`).join(', ')
      : undefined;

  // 1) PAIN GUARDRAIL (Exercise-specific pain OR relevant recovery pain report)
  const exercisePainReported = Boolean(latestSession?.loggedEx.painReported);
  if (exercisePainReported || recoveryPain.hasPain) {
    const baseWeight = previousWeightKg ?? currentTargetWeightKg;
    const reduced =
      increment > 0 && baseWeight >= increment
        ? Math.max(0, roundToStep(baseWeight - increment, increment))
        : baseWeight;
    const painContext = exercisePainReported
      ? `pain/discomfort noted on ${exercise.name}${
          latestSession?.loggedEx.painNote ? ` ("${latestSession.loggedEx.painNote}")` : ''
        }`
      : `recent pain report (${recoveryPain.summary})`;

    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg,
      currentTargetWeightKg,
      suggestedWeightKg: reduced,
      previousRepsSummary,
      action: reduced < baseWeight ? 'decrease' : 'maintain',
      confidence: 'high',
      safetyAlert: true,
      isCalibrated: previousWeightKg !== null,
      reason: `Safety hold due to ${painContext}. Do not increase load — reduce weight or modify/stop the movement and seek qualified assessment if pain persists.`,
    };
  }

  // 2) NO COMPLETED TRAINING HISTORY YET -> Conservative Trial / Starting Calibration
  if (!latestSession || previousWeightKg === null) {
    // Check if there is a Nov 19 baseline assessment observation for context
    const baselineAssessment = workouts.find((w) => w.kind === 'baseline_assessment');
    const baselineEx = baselineAssessment?.exercises.find(
      (e) => e.exerciseId === exercise.id
    );
    const validBaselineSets =
      baselineEx?.sets.filter((s) => s.completed && s.formQuality !== 'poor') ?? [];

    let explanation = routineItem
      ? `Conservative uncalibrated starting weight (${currentTargetWeightKg} kg). Treat your first session as calibration and adjust freely to match gym equipment resistance.`
      : `Low-confidence trial starting weight (${currentTargetWeightKg} kg) — no completed training history on this exercise yet. Calibrate safely on your first set.`;

    if (validBaselineSets.length > 0) {
      const bestBase = validBaselineSets[0];
      explanation = `Conservative starting weight (${currentTargetWeightKg} kg plates) set safely below your Nov 19 assessment (${bestBase.weightKg} kg × ${bestBase.reps}) to build consistent technique first.`;
    }

    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg: null,
      currentTargetWeightKg,
      suggestedWeightKg: currentTargetWeightKg,
      action: 'insufficient-data',
      confidence: 'low',
      isCalibrated: false,
      reason: explanation,
    };
  }

  // Evaluate latest session performance
  const completedCount = latestWorkingSets.length;
  const hasPoorForm = latestWorkingSets.some((s) => s.formQuality === 'poor');
  const allGoodForm =
    completedCount > 0 && latestWorkingSets.every((s) => s.formQuality === 'good');
  const anyMissingForm = latestWorkingSets.some((s) => !s.formQuality);

  const rirNumbers = latestWorkingSets.map((s) => parseRirNumeric(s.rir));
  const anyMissingRir = rirNumbers.some((r) => r === null);
  const minRir = anyMissingRir
    ? null
    : Math.min(...(rirNumbers.filter((r): r is number => r !== null)));

  const effectiveMinTargetReps =
    exercise.progressionMode === 'double' ? repRangeMin : targetReps;

  const failedSetsCount = latestWorkingSets.filter(
    (s) => s.reps < effectiveMinTargetReps
  ).length;

  // Check if previous session before latest ALSO missed reps
  const secondSession = sessions[1] ?? null;
  const secondWorkingSets = secondSession
    ? secondSession.loggedEx.sets.filter(
        (s) => s.completed && s.classification === 'working'
      )
    : [];
  const prevAlsoFailed =
    secondWorkingSets.length > 0 &&
    secondWorkingSets.some((s) => s.reps < effectiveMinTargetReps);

  // 3) DECREASE WEIGHT: Poor form OR severe/repeated missed repetitions
  if (
    hasPoorForm ||
    (failedSetsCount >= 2 && completedCount >= 2) ||
    (failedSetsCount >= 1 && prevAlsoFailed)
  ) {
    const step = increment > 0 ? increment : 2.5;
    const decreased = Math.max(0, roundToStep(previousWeightKg - step, step));
    const triggerReason = hasPoorForm
      ? `Form deteriorated on working sets at ${previousWeightKg} kg`
      : prevAlsoFailed
        ? `Target repetitions (${effectiveMinTargetReps}+) were missed across consecutive sessions at ${previousWeightKg} kg`
        : `Multiple working sets fell short of ${effectiveMinTargetReps} target reps at ${previousWeightKg} kg`;

    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg,
      currentTargetWeightKg,
      suggestedWeightKg: decreased,
      previousRepsSummary,
      suggestedTargetReps:
        exercise.progressionMode === 'double' ? repRangeMin : targetReps,
      action: decreased < previousWeightKg ? 'decrease' : 'maintain',
      confidence: 'high',
      isCalibrated: true,
      reason: `${triggerReason}. Reduce by ${step} kg to restore crisp execution and clean rep completion.`,
    };
  }

  // Single missed set or incomplete prescribed sets -> Maintain
  if (completedCount < targetSets || failedSetsCount > 0) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg,
      currentTargetWeightKg,
      suggestedWeightKg: previousWeightKg,
      previousRepsSummary,
      action: 'maintain',
      confidence: 'medium',
      isCalibrated: true,
      reason:
        completedCount < targetSets
          ? `Completed ${completedCount} of ${targetSets} planned working sets last session. Keep ${previousWeightKg} kg until all ${targetSets} working sets are completed cleanly.`
          : `Missed target reps on ${failedSetsCount} set at ${previousWeightKg} kg. Repeat ${previousWeightKg} kg to consolidate all sets.`,
    };
  }

  // 4) ACCESSORY DOUBLE PROGRESSION: Climb reps inside [repRangeMin, repRangeMax] before adding load
  const isDoubleProgression =
    exercise.progressionMode === 'double' && !exercise.isMainLift && repRangeMax > repRangeMin;

  if (isDoubleProgression) {
    const reachedUpperRangeAllSets = latestWorkingSets.every(
      (s) => s.reps >= repRangeMax
    );
    const minRepsAchieved = Math.min(...latestWorkingSets.map((s) => s.reps));

    if (!reachedUpperRangeAllSets) {
      const nextRepGoal = Math.min(repRangeMax, minRepsAchieved + 1);
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        routineId,
        routineName: routine?.name,
        weightConvention: exercise.weightConvention,
        previousWeightKg,
        currentTargetWeightKg,
        suggestedWeightKg: previousWeightKg,
        previousRepsSummary,
        suggestedTargetReps: nextRepGoal,
        action: 'maintain',
        confidence: 'high',
        isCalibrated: true,
        reason: `Double progression (${repRangeMin}–${repRangeMax} reps): keep ${previousWeightKg} kg and aim for ${nextRepGoal}–${repRangeMax} reps across all ${targetSets} sets before increasing load.`,
      };
    }

    // Reached top of rep range on all sets! Verify essential info (form & RIR) and recovery before increasing
    if (anyMissingForm || anyMissingRir) {
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        routineId,
        routineName: routine?.name,
        weightConvention: exercise.weightConvention,
        previousWeightKg,
        currentTargetWeightKg,
        suggestedWeightKg: previousWeightKg,
        previousRepsSummary,
        action: 'insufficient-data',
        confidence: 'low',
        isCalibrated: true,
        reason: `Hit ${repRangeMax} reps across all sets at ${previousWeightKg} kg, but Form quality or RIR was not logged. Record Form and RIR to confirm clean reserve before increasing weight.`,
      };
    }

    if (!allGoodForm || (minRir !== null && minRir < 1)) {
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        routineId,
        routineName: routine?.name,
        weightConvention: exercise.weightConvention,
        previousWeightKg,
        currentTargetWeightKg,
        suggestedWeightKg: previousWeightKg,
        previousRepsSummary,
        action: 'maintain',
        confidence: 'high',
        isCalibrated: true,
        reason: `Reached ${repRangeMax} reps at ${previousWeightKg} kg, but final reps required maximal effort (RIR 0) or borderline form. Repeat ${previousWeightKg} kg until all sets finish with Good form and ≥1 RIR.`,
      };
    }

    const recoveryCheck = evaluateRecoveryFatigue(recentRecovery, settings);
    if (recoveryCheck.isPoorRecovery) {
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        routineId,
        routineName: routine?.name,
        weightConvention: exercise.weightConvention,
        previousWeightKg,
        currentTargetWeightKg,
        suggestedWeightKg: previousWeightKg,
        previousRepsSummary,
        action: 'maintain',
        confidence: 'medium',
        isCalibrated: true,
        reason: `Ready for weight increase from last session, but holding at ${previousWeightKg} kg today due to recovery fatigue (${recoveryCheck.reason}).`,
      };
    }

    if (increment <= 0) {
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        routineId,
        routineName: routine?.name,
        weightConvention: exercise.weightConvention,
        previousWeightKg,
        currentTargetWeightKg,
        suggestedWeightKg: previousWeightKg,
        previousRepsSummary,
        action: 'maintain',
        confidence: 'high',
        isCalibrated: true,
        reason: `Completed ${targetSets}×${repRangeMax} cleanly with good form.`,
      };
    }

    const nextWeight = roundToStep(previousWeightKg + increment, increment);
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg,
      currentTargetWeightKg,
      suggestedWeightKg: nextWeight,
      previousRepsSummary,
      suggestedTargetReps: repRangeMin,
      action: 'increase',
      confidence: 'high',
      isCalibrated: true,
      reason: `Reached upper target (${repRangeMax} reps) on all ${targetSets} working sets with good form and reserve. Increase by +${increment} kg and reset target toward ${repRangeMin}–${Math.min(repRangeMax, repRangeMin + 2)} reps.`,
    };
  }

  // 5) MAIN BARBELL / LINEAR PROGRESSION
  const metAllTargetReps = latestWorkingSets.every((s) => s.reps >= targetReps);
  if (!metAllTargetReps) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg,
      currentTargetWeightKg,
      suggestedWeightKg: previousWeightKg,
      previousRepsSummary,
      action: 'maintain',
      confidence: 'high',
      isCalibrated: true,
      reason: `Maintain ${previousWeightKg} kg until all ${targetSets}×${targetReps} prescribed working repetitions are completed.`,
    };
  }

  // Guardrail: Essential performance info (Form & RIR) required before automatic increase
  if (anyMissingForm || anyMissingRir) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg,
      currentTargetWeightKg,
      suggestedWeightKg: previousWeightKg,
      previousRepsSummary,
      action: 'insufficient-data',
      confidence: 'low',
      isCalibrated: true,
      reason: `Completed ${targetSets}×${targetReps} at ${previousWeightKg} kg, but Form quality or RIR was left unrecorded. Log Form & RIR on working sets to unlock automatic weight increases.`,
    };
  }

  // Guardrail: Acceptable-but-difficult performance (Form acceptable OR RIR < 2 on main lifts)
  const requiredReserveRir = settings.conservativeProgression ? 2 : 1;
  if (!allGoodForm || (minRir !== null && minRir < requiredReserveRir)) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg,
      currentTargetWeightKg,
      suggestedWeightKg: previousWeightKg,
      previousRepsSummary,
      action: 'maintain',
      confidence: 'high',
      isCalibrated: true,
      reason: !allGoodForm
        ? `All ${targetSets}×${targetReps} reps completed at ${previousWeightKg} kg, but form was rated Acceptable rather than Good. Consolidate clean technique at ${previousWeightKg} kg before adding load.`
        : `Completed ${targetSets}×${targetReps} at ${previousWeightKg} kg with high effort (min RIR ${minRir}). Maintain ${previousWeightKg} kg until sets finish with ≥${requiredReserveRir} RIR in reserve.`,
    };
  }

  // Guardrail: Multi-session consistency requirement if user configured >1 session
  const requiredSessions = Math.max(1, settings.sessionsRequiredForProgression || 1);
  if (requiredSessions > 1) {
    const qualifyingConsecutive = sessions
      .slice(0, requiredSessions)
      .filter((sm) => {
        const ws = sm.loggedEx.sets.filter(
          (s) => s.completed && s.classification === 'working'
        );
        return (
          ws.length >= targetSets &&
          ws.every(
            (s) =>
              s.weightKg >= previousWeightKg &&
              s.reps >= targetReps &&
              s.formQuality === 'good' &&
              (parseRirNumeric(s.rir) ?? -1) >= requiredReserveRir
          )
        );
      }).length;

    if (qualifyingConsecutive < requiredSessions) {
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        routineId,
        routineName: routine?.name,
        weightConvention: exercise.weightConvention,
        previousWeightKg,
        currentTargetWeightKg,
        suggestedWeightKg: previousWeightKg,
        previousRepsSummary,
        action: 'maintain',
        confidence: 'medium',
        isCalibrated: true,
        reason: `Completed ${qualifyingConsecutive} of ${requiredSessions} solid sessions at ${previousWeightKg} kg. One more clean session confirms readiness to progress.`,
      };
    }
  }

  // Guardrail: Recovery check
  const recoveryCheck = evaluateRecoveryFatigue(recentRecovery, settings);
  if (recoveryCheck.isPoorRecovery) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      routineId,
      routineName: routine?.name,
      weightConvention: exercise.weightConvention,
      previousWeightKg,
      currentTargetWeightKg,
      suggestedWeightKg: previousWeightKg,
      previousRepsSummary,
      action: 'maintain',
      confidence: 'medium',
      isCalibrated: true,
      reason: `Previous training earned an increase, but recovery metrics indicate elevated fatigue (${recoveryCheck.reason}). Maintaining ${previousWeightKg} kg today for safe execution.`,
    };
  }

  // All checks passed -> Recommend small increment increase!
  const nextWeight = roundToStep(previousWeightKg + increment, increment);
  const contextNote =
    routine?.name && !latestSession.sameRoutineContext
      ? ` (adapted from recent ${latestSession.workout.routineNameSnapshot} performance)`
      : '';

  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    routineId,
    routineName: routine?.name,
    weightConvention: exercise.weightConvention,
    previousWeightKg,
    currentTargetWeightKg,
    suggestedWeightKg: nextWeight,
    previousRepsSummary,
    action: 'increase',
    confidence: sessions.length >= 2 ? 'high' : 'medium',
    isCalibrated: true,
    reason: `All ${targetSets}×${targetReps} working sets completed with good form and sufficient reserve (min RIR ${minRir})${contextNote}. Ready for +${increment} kg progression.`,
  };
}

export function generateRoutineRecommendations(params: {
  routine: WorkoutRoutine;
  exercisesMap: Map<string, ExerciseDefinition>;
  workouts: WorkoutRecord[];
  recoveryLogs: RecoveryLog[];
  settings: AppSettings;
  referenceDateIso?: string;
}): WeightRecommendation[] {
  const { routine, exercisesMap, workouts, recoveryLogs, settings, referenceDateIso } = params;
  const results: WeightRecommendation[] = [];

  for (const item of routine.exercises) {
    if (!item.enabled) continue;
    const def = exercisesMap.get(item.exerciseId);
    if (!def) continue;
    results.push(
      generateExerciseRecommendation({
        exercise: def,
        routineItem: item,
        routine,
        workouts,
        recoveryLogs,
        settings,
        referenceDateIso,
      })
    );
  }
  return results;
}
