import type {
  LoggedExercise,
  LoggedSet,
  WeightConvention,
  WeightUnit,
  WorkoutRecord,
} from '../types';

export const KG_TO_LB = 2.2046226218;

export function roundToStep(value: number, step = 0.5): number {
  if (step <= 0) return Math.round(value * 100) / 100;
  const inv = 1 / step;
  return Math.round(value * inv) / inv;
}

export function formatWeightValue(
  weightKg: number,
  unit: WeightUnit = 'kg',
  includeUnit = true
): string {
  const safe = Math.max(0, Number.isFinite(weightKg) ? weightKg : 0);
  const converted = unit === 'lb' ? safe * KG_TO_LB : safe;
  const rounded = Math.round(converted * 100) / 100;
  const formatted = Number.isInteger(rounded) ? `${rounded}` : `${rounded}`;
  return includeUnit ? `${formatted} ${unit}` : formatted;
}

/**
 * Returns human-readable short label explaining the weight convention so plate-only
 * and total load are NEVER mixed silently.
 */
export function getWeightConventionLabel(
  convention: WeightConvention,
  barbellWeightKg = 20,
  barbellVerified = false,
  lang: 'en' | 'th' = 'en'
): string {
  if (lang === 'th') {
    switch (convention) {
      case 'barbell':
        return `น้ำหนักแผ่นเหล็กรวม 2 ข้าง (ไม่รวมคาน ${barbellWeightKg} กก.${barbellVerified ? '' : ' โดยประมาณ'})`;
      case 'dumbbell':
        return 'น้ำหนักต่อข้าง (ต่อมือ)';
      case 'cable':
        return 'น้ำหนักตามป้ายเคเบิล';
      case 'machine_stack':
        return 'น้ำหนักตามแผ่นแมชชีน';
      case 'machine_plate':
        return 'น้ำหนักแผ่นเหล็กที่ใส่เพิ่มรวม';
      case 'bodyweight':
        return 'น้ำหนักตัว (+น้ำหนักถ่วงเพิ่ม)';
      case 'cardio':
        return 'ระยะทาง / เวลา';
    }
  }
  switch (convention) {
    case 'barbell':
      return `Plates total, excl. ${barbellWeightKg} kg bar${barbellVerified ? '' : ' (assumed)'}`;
    case 'dumbbell':
      return 'Per hand';
    case 'cable':
      return 'Cable stack weight';
    case 'machine_stack':
      return 'Machine stack weight';
    case 'machine_plate':
      return 'Added plates total';
    case 'bodyweight':
      return 'Added load (+BW)';
    case 'cardio':
      return 'Distance & duration';
  }
}

export function getShortConventionBadge(
  convention: WeightConvention,
  lang: 'en' | 'th' = 'en'
): string {
  if (lang === 'th') {
    switch (convention) {
      case 'barbell':
        return 'เฉพาะแผ่นเหล็ก 2 ข้าง';
      case 'dumbbell':
        return 'ต่อมือ';
      case 'cable':
        return 'เคเบิล';
      case 'machine_stack':
        return 'แมชชีน';
      case 'machine_plate':
        return 'แผ่นเหล็กแมชชีน';
      case 'bodyweight':
        return '+ถ่วงเพิ่ม';
      case 'cardio':
        return 'คาร์ดิโอ';
    }
  }
  switch (convention) {
    case 'barbell':
      return 'Plates only';
    case 'dumbbell':
      return 'Per hand';
    case 'cable':
      return 'Cable stack';
    case 'machine_stack':
      return 'Machine stack';
    case 'machine_plate':
      return 'Added plates';
    case 'bodyweight':
      return 'Added load';
    case 'cardio':
      return 'Cardio';
  }
}

/**
 * Computes actual total barbell load from combined plate weight + barbell weight.
 * Example: 20 kg plates + 20 kg barbell = 40 kg total load.
 */
export function calculateTotalBarbellLoadKg(
  combinedPlatesKg: number,
  barbellWeightKg = 20
): number {
  const safePlates = Math.max(0, Number.isFinite(combinedPlatesKg) ? combinedPlatesKg : 0);
  const safeBar = Math.max(0, Number.isFinite(barbellWeightKg) ? barbellWeightKg : 20);
  return Math.round((safePlates + safeBar) * 100) / 100;
}

export interface PlatePerSideBreakdown {
  perSideKg: number;
  platesPerSide: { plateKg: number; count: number }[];
  remainderPerSideKg: number;
  isExact: boolean;
}

/**
 * Given combined plate weight on both sides (e.g., 20 kg -> 10 kg per side),
 * computes exact plates needed on each sleeve from availablePlatesKg.
 */
export function calculatePlatesPerSide(
  combinedPlatesKg: number,
  availablePlatesKg: number[] = [25, 20, 15, 10, 5, 2.5, 1.25]
): PlatePerSideBreakdown {
  const safeTotalPlates = Math.max(0, combinedPlatesKg);
  const perSideKg = Math.round((safeTotalPlates / 2) * 1000) / 1000;
  let remaining = perSideKg;
  const sorted = [...availablePlatesKg].filter((p) => p > 0).sort((a, b) => b - a);
  const platesPerSide: { plateKg: number; count: number }[] = [];

  for (const plate of sorted) {
    if (remaining + 1e-6 >= plate) {
      const count = Math.floor((remaining + 1e-6) / plate);
      if (count > 0) {
        platesPerSide.push({ plateKg: plate, count });
        remaining = Math.round((remaining - count * plate) * 1000) / 1000;
      }
    }
  }

  return {
    perSideKg,
    platesPerSide,
    remainderPerSideKg: Math.max(0, remaining),
    isExact: Math.abs(remaining) < 0.01,
  };
}

/**
 * Computes true mechanical load moved per repetition for volume and analytics,
 * accurately respecting each exercise's weight convention:
 * - barbell: combinedPlatesKg + barbellWeightKg
 * - dumbbell: perHandWeightKg * 2 (bilateral pair moved)
 * - machine_plate: addedPlatesKg + (startingResistanceKg || 0)
 * - cable / machine_stack: displayed stack weight
 * - bodyweight: bodyWeightKg + addedExternalWeightKg
 */
export function calculateEffectiveLoadPerRepKg(params: {
  enteredWeightKg: number;
  convention: WeightConvention;
  barbellWeightKg?: number;
  startingResistanceKg?: number;
  bodyWeightKg?: number;
}): number {
  const w = Math.max(0, Number.isFinite(params.enteredWeightKg) ? params.enteredWeightKg : 0);
  switch (params.convention) {
    case 'barbell':
      return calculateTotalBarbellLoadKg(w, params.barbellWeightKg ?? 20);
    case 'dumbbell':
      return Math.round(w * 2 * 100) / 100;
    case 'machine_plate':
      return Math.round((w + (params.startingResistanceKg ?? 0)) * 100) / 100;
    case 'bodyweight':
      return Math.round(((params.bodyWeightKg ?? 70.4) + w) * 100) / 100;
    case 'cable':
    case 'machine_stack':
      return w;
    case 'cardio':
      return 0;
  }
}

/**
 * Computes training volume (kg) for a single LoggedExercise across completed working sets.
 */
export function calculateExerciseWorkingVolumeKg(
  loggedEx: LoggedExercise,
  fallbackBodyWeightKg = 70.4
): number {
  if (loggedEx.skipped) return 0;
  let total = 0;
  for (const s of loggedEx.sets) {
    if (!s.completed || s.classification !== 'working' || s.reps <= 0) continue;
    const load = calculateEffectiveLoadPerRepKg({
      enteredWeightKg: s.weightKg,
      convention: loggedEx.weightConventionSnapshot,
      barbellWeightKg: loggedEx.barbellWeightKgSnapshot,
      startingResistanceKg: loggedEx.startingResistanceKgSnapshot,
      bodyWeightKg: fallbackBodyWeightKg,
    });
    total += load * s.reps;
  }
  return Math.round(total * 10) / 10;
}

export function calculateWorkoutWorkingVolumeKg(
  workout: WorkoutRecord,
  fallbackBodyWeightKg = 70.4
): number {
  if (workout.status === 'skipped') return 0;
  const bw = workout.bodyWeightKgSnapshot ?? fallbackBodyWeightKg;
  return Math.round(
    workout.exercises.reduce(
      (sum, ex) => sum + calculateExerciseWorkingVolumeKg(ex, bw),
      0
    )
  );
}

/**
 * Checks whether a set is technically valid for Personal Records and Estimated 1RM:
 * - Must be completed
 * - Must be a working set (never warm-up)
 * - Must NOT have poor form (`formQuality !== 'poor'`)
 * - Must have positive reps
 */
export function isTechnicallyValidSetForPr(set: LoggedSet): boolean {
  if (!set.completed) return false;
  if (set.classification !== 'working') return false;
  if (set.reps <= 0 || set.weightKg < 0) return false;
  if (set.formQuality === 'poor') return false;
  return true;
}

/**
 * Epley Estimated 1RM formula:
 * Estimated 1RM = load * (1 + repetitions / 30)
 * Strictly restricted to technically valid working sets with 1 <= reps <= 10
 * (high-rep >10 sets and poor-form sets are excluded to prevent misleading estimates).
 * For barbell lifts, uses Total Barbell Load (plates + barbellWeightKg).
 */
export function calculateEpleyEstimated1RmKg(params: {
  set: LoggedSet;
  convention: WeightConvention;
  barbellWeightKg?: number;
  startingResistanceKg?: number;
  bodyWeightKg?: number;
}): number | null {
  const { set, convention } = params;
  if (!isTechnicallyValidSetForPr(set)) return null;
  if (set.reps < 1 || set.reps > 10) return null;
  if (convention === 'cardio') return null;

  const baseLoad =
    convention === 'barbell'
      ? calculateTotalBarbellLoadKg(set.weightKg, params.barbellWeightKg ?? 20)
      : convention === 'dumbbell'
        ? set.weightKg // Per-hand 1RM for dumbbell exercises
        : convention === 'machine_plate'
          ? set.weightKg + (params.startingResistanceKg ?? 0)
          : convention === 'bodyweight'
            ? (params.bodyWeightKg ?? 70.4) + set.weightKg
            : set.weightKg;

  if (baseLoad <= 0) return null;
  if (set.reps === 1) return Math.round(baseLoad * 10) / 10;
  const e1rm = baseLoad * (1 + set.reps / 30);
  return Math.round(e1rm * 10) / 10;
}

export interface ExerciseBestMetrics {
  exerciseId: string;
  exerciseName: string;
  convention: WeightConvention;
  barbellWeightKg: number;
  /** Best estimated 1RM in total barbell load (for barbell) or convention unit */
  bestEstimated1RmKg: number | null;
  bestEstimated1RmDate: string | null;
  bestEstimated1RmSourceSet: {
    enteredWeightKg: number;
    totalLoadKg: number;
    reps: number;
    isAssessment: boolean;
  } | null;
  /** Actual tested 1-rep working set with good/acceptable form */
  actualTested1RmTotalKg: number | null;
  actualTested1RmPlatesKg: number | null;
  actualTested1RmDate: string | null;
  /** Best valid working set weight (plate-only for barbell) from actual program/custom training */
  bestTrainingWeightKg: number | null;
  bestTrainingTotalLoadKg: number | null;
  bestTrainingRepsAtWeight: number | null;
  bestTrainingDate: string | null;
}

/**
 * Computes complete, honest PR and 1RM summaries for an exercise across saved workouts.
 * Distinguishes training records from historical baseline assessment records and strictly
 * excludes poor-form sets.
 */
export function computeExerciseBestMetrics(
  exerciseId: string,
  exerciseName: string,
  convention: WeightConvention,
  workouts: WorkoutRecord[],
  currentBarbellWeightKg = 20
): ExerciseBestMetrics {
  let bestEstimated1RmKg: number | null = null;
  let bestEstimated1RmDate: string | null = null;
  let bestEstimated1RmSourceSet: ExerciseBestMetrics['bestEstimated1RmSourceSet'] = null;

  let actualTested1RmTotalKg: number | null = null;
  let actualTested1RmPlatesKg: number | null = null;
  let actualTested1RmDate: string | null = null;

  let bestTrainingWeightKg: number | null = null;
  let bestTrainingTotalLoadKg: number | null = null;
  let bestTrainingRepsAtWeight: number | null = null;
  let bestTrainingDate: string | null = null;

  const validWorkouts = workouts.filter((w) => w.status !== 'skipped');

  for (const w of validWorkouts) {
    const isAssessment = w.kind === 'baseline_assessment';
    for (const ex of w.exercises) {
      if (ex.exerciseId !== exerciseId || ex.skipped) continue;
      const barKg = ex.barbellWeightKgSnapshot ?? currentBarbellWeightKg;

      for (const s of ex.sets) {
        if (!isTechnicallyValidSetForPr(s)) continue;

        const totalLoad =
          convention === 'barbell' ? calculateTotalBarbellLoadKg(s.weightKg, barKg) : s.weightKg;

        // 1) Estimated 1RM (can include valid good/acceptable baseline assessment as reference if higher, flagged clearly)
        const e1rm = calculateEpleyEstimated1RmKg({
          set: s,
          convention,
          barbellWeightKg: barKg,
          startingResistanceKg: ex.startingResistanceKgSnapshot,
          bodyWeightKg: w.bodyWeightKgSnapshot,
        });
        if (e1rm !== null && (bestEstimated1RmKg === null || e1rm > bestEstimated1RmKg)) {
          bestEstimated1RmKg = e1rm;
          bestEstimated1RmDate = w.date;
          bestEstimated1RmSourceSet = {
            enteredWeightKg: s.weightKg,
            totalLoadKg: totalLoad,
            reps: s.reps,
            isAssessment,
          };
        }

        // 2) Actual Tested 1RM (true 1-rep working set in non-assessment workouts)
        if (!isAssessment && s.reps === 1) {
          if (actualTested1RmTotalKg === null || totalLoad > actualTested1RmTotalKg) {
            actualTested1RmTotalKg = totalLoad;
            actualTested1RmPlatesKg = s.weightKg;
            actualTested1RmDate = w.date;
          }
        }

        // 3) Training Personal Record (strictly actual training workouts, excluding Nov 19 baseline assessment)
        if (!isAssessment) {
          const isBetter =
            bestTrainingTotalLoadKg === null ||
            totalLoad > bestTrainingTotalLoadKg ||
            (totalLoad === bestTrainingTotalLoadKg &&
              s.reps > (bestTrainingRepsAtWeight ?? 0));
          if (isBetter) {
            bestTrainingWeightKg = s.weightKg;
            bestTrainingTotalLoadKg = totalLoad;
            bestTrainingRepsAtWeight = s.reps;
            bestTrainingDate = w.date;
          }
        }
      }
    }
  }

  return {
    exerciseId,
    exerciseName,
    convention,
    barbellWeightKg: currentBarbellWeightKg,
    bestEstimated1RmKg,
    bestEstimated1RmDate,
    bestEstimated1RmSourceSet,
    actualTested1RmTotalKg,
    actualTested1RmPlatesKg,
    actualTested1RmDate,
    bestTrainingWeightKg,
    bestTrainingTotalLoadKg,
    bestTrainingRepsAtWeight,
    bestTrainingDate,
  };
}
