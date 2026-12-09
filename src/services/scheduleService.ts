import type {
  DayOfWeekIndex,
  ExerciseDefinition,
  WeeklyProgramTemplate,
  WeeklyTemplateSlot,
  WeekScheduleOverride,
  WorkoutRecord,
  WorkoutRoutine,
} from '../types';
import {
  DAY_NAMES_EN,
  getDayOfWeekIndex,
  getWeekDatesFromMonday,
  getWeekStartMonday,
} from '../utils/dates';

export interface ResolvedDaySchedule {
  date: string; // YYYY-MM-DD
  dayIndex: DayOfWeekIndex;
  dayName: string;
  slot: WeeklyTemplateSlot;
  routine: WorkoutRoutine | null;
  isRestDay: boolean;
  isSkippedOverride: boolean;
  skipReason?: string;
  completedWorkouts: WorkoutRecord[];
  isOverriddenThisWeek: boolean;
}

export function normalizeSlots(slots: WeeklyTemplateSlot[]): WeeklyTemplateSlot[] {
  const byIdx = new Map<DayOfWeekIndex, WeeklyTemplateSlot>();
  for (const s of slots) {
    byIdx.set(s.dayIndex, { ...s });
  }
  return ([0, 1, 2, 3, 4, 5, 6] as DayOfWeekIndex[]).map(
    (idx) => byIdx.get(idx) ?? { dayIndex: idx, routineId: null, restLabel: 'Rest' }
  );
}

/**
 * Resolves the 7-day schedule for the week starting at `weekStartMonday` (YYYY-MM-DD),
 * combining the recurring weekly template, any week-specific schedule override,
 * and saved workouts (excluding baseline assessment) on those dates.
 */
export function resolveWeekSchedule(params: {
  weekStartMonday: string;
  template: WeeklyProgramTemplate;
  weekOverride?: WeekScheduleOverride | null;
  routinesMap: Map<string, WorkoutRoutine>;
  workouts: WorkoutRecord[];
}): ResolvedDaySchedule[] {
  const { weekStartMonday, template, weekOverride, routinesMap, workouts } = params;
  const dates = getWeekDatesFromMonday(weekStartMonday);
  const templateSlots = normalizeSlots(template.slots);
  const activeSlots = weekOverride ? normalizeSlots(weekOverride.slots) : templateSlots;
  const skippedDates = weekOverride?.skippedDates ?? {};

  return dates.map((date, idx) => {
    const dayIndex = idx as DayOfWeekIndex;
    const slot = activeSlots[dayIndex];
    const tmplSlot = templateSlots[dayIndex];
    const routine = slot.routineId ? routinesMap.get(slot.routineId) ?? null : null;

    const dayWorkouts = workouts.filter(
      (w) => w.date === date && w.kind !== 'baseline_assessment'
    );
    const hasSkippedRecord = dayWorkouts.some((w) => w.status === 'skipped');
    const isSkippedOverride = Boolean(skippedDates[date]) || hasSkippedRecord;

    const isOverriddenThisWeek = Boolean(
      weekOverride &&
        (slot.routineId !== tmplSlot.routineId ||
          slot.restLabel !== tmplSlot.restLabel ||
          Boolean(skippedDates[date]))
    );

    return {
      date,
      dayIndex,
      dayName: DAY_NAMES_EN[dayIndex],
      slot,
      routine,
      isRestDay: !routine,
      isSkippedOverride,
      skipReason: skippedDates[date]?.reason,
      completedWorkouts: dayWorkouts,
      isOverriddenThisWeek,
    };
  });
}

export function resolveDateSchedule(params: {
  date: string;
  template: WeeklyProgramTemplate;
  weekOverride?: WeekScheduleOverride | null;
  routinesMap: Map<string, WorkoutRoutine>;
  workouts: WorkoutRecord[];
}): ResolvedDaySchedule {
  const weekStartMonday = getWeekStartMonday(params.date);
  const dayIndex = getDayOfWeekIndex(params.date);
  const week = resolveWeekSchedule({
    weekStartMonday,
    template: params.template,
    weekOverride: params.weekOverride,
    routinesMap: params.routinesMap,
    workouts: params.workouts,
  });
  return week[dayIndex];
}

/**
 * Moves or swaps two days inside a 7-slot array.
 * - 'swap': exchanges source and target slots cleanly (never loses either workout!).
 * - 'move': moves source workout onto target day and sets source day to Rest.
 */
export function moveOrSwapSlot(
  slots: WeeklyTemplateSlot[],
  fromDay: DayOfWeekIndex,
  toDay: DayOfWeekIndex,
  mode: 'swap' | 'move'
): WeeklyTemplateSlot[] {
  const normalized = normalizeSlots(slots);
  if (fromDay === toDay) return normalized;

  const source = { ...normalized[fromDay] };
  const target = { ...normalized[toDay] };

  if (mode === 'swap') {
    normalized[fromDay] = {
      dayIndex: fromDay,
      routineId: target.routineId,
      restLabel: target.routineId ? undefined : target.restLabel ?? 'Rest',
    };
    normalized[toDay] = {
      dayIndex: toDay,
      routineId: source.routineId,
      restLabel: source.routineId ? undefined : source.restLabel ?? 'Rest',
    };
  } else {
    normalized[toDay] = {
      dayIndex: toDay,
      routineId: source.routineId,
      restLabel: source.routineId ? undefined : source.restLabel ?? 'Rest',
    };
    normalized[fromDay] = {
      dayIndex: fromDay,
      routineId: null,
      restLabel: 'Rest',
    };
  }

  return normalized;
}

export interface RecoveryScheduleWarning {
  id: string;
  severity: 'advisory' | 'caution';
  title: string;
  detail: string;
}

/**
 * Analyzes a 7-day schedule for potential recovery conflicts (informative only —
 * never blocks the user from organizing their training freely).
 */
export function detectScheduleRecoveryWarnings(
  slots: WeeklyTemplateSlot[],
  routinesMap: Map<string, WorkoutRoutine>,
  exercisesMap: Map<string, ExerciseDefinition>
): RecoveryScheduleWarning[] {
  const normalized = normalizeSlots(slots);
  const warnings: RecoveryScheduleWarning[] = [];

  const dayProfiles = normalized.map((s) => {
    const r = s.routineId ? routinesMap.get(s.routineId) : null;
    if (!r || r.kind === 'running') {
      return {
        dayIndex: s.dayIndex,
        routineName: r?.name ?? null,
        isStrength: false,
        hasSquatOrDeadlift: false,
        hasHeavyBench: false,
        isPowerliftingBig3: false,
      };
    }
    let hasSquatOrDeadlift = false;
    let hasHeavyBench = false;
    let mainLiftCount = 0;

    for (const item of r.exercises) {
      if (!item.enabled) continue;
      const def = exercisesMap.get(item.exerciseId);
      if (!def) continue;
      if (def.powerliftingLift === 'squat' || def.powerliftingLift === 'deadlift') {
        hasSquatOrDeadlift = true;
      }
      if (def.powerliftingLift === 'bench') {
        hasHeavyBench = true;
      }
      if (def.isMainLift) mainLiftCount++;
    }

    return {
      dayIndex: s.dayIndex,
      routineName: r.name,
      isStrength: true,
      hasSquatOrDeadlift,
      hasHeavyBench,
      isPowerliftingBig3: mainLiftCount >= 2 && hasSquatOrDeadlift,
    };
  });

  // Check adjacent days (including Sun->Mon wrap)
  for (let i = 0; i < 7; i++) {
    const curr = dayProfiles[i];
    const next = dayProfiles[(i + 1) % 7];

    if (curr.hasSquatOrDeadlift && next.hasSquatOrDeadlift) {
      warnings.push({
        id: `adj-lower-${i}`,
        severity: 'caution',
        title: `Back-to-back Squat/Deadlift days (${DAY_NAMES_EN[curr.dayIndex]} → ${DAY_NAMES_EN[next.dayIndex]})`,
        detail: `${curr.routineName} and ${next.routineName} both load spinal erectors and lower body heavily. Consider placing a rest or upper-body day between them if lower-back fatigue accumulates.`,
      });
    } else if (
      (curr.isPowerliftingBig3 && next.isStrength) ||
      (curr.isStrength && next.isPowerliftingBig3)
    ) {
      warnings.push({
        id: `adj-pl-${i}`,
        severity: 'advisory',
        title: `No rest buffer around Big 3 session (${DAY_NAMES_EN[curr.dayIndex]} → ${DAY_NAMES_EN[next.dayIndex]})`,
        detail: `Your trainer originally placed a Complete Rest day before Powerlifting Big 3 so Squat, Paused Bench, and Deadlift stay fresh. Monitor bar speed and RIR closely.`,
      });
    }
  }

  // Check 4+ consecutive strength days
  let streak = 0;
  let maxStreak = 0;
  for (let i = 0; i < 7; i++) {
    if (dayProfiles[i].isStrength) {
      streak++;
      maxStreak = Math.max(maxStreak, streak);
    } else {
      streak = 0;
    }
  }
  if (maxStreak >= 4) {
    warnings.push({
      id: 'consecutive-4-plus',
      severity: 'advisory',
      title: `${maxStreak} consecutive resistance training days scheduled`,
      detail:
        'Training 4+ strength days in a row increases cumulative systemic fatigue for beginner powerlifting. Keep RIR ≥ 2 on compound lifts if keeping this layout.',
    });
  }

  return warnings;
}
