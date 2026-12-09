import type {
  AppSettings,
  BodyMeasurement,
  ExerciseDefinition,
  RecoveryLog,
  UserProfile,
  WeeklyProgramTemplate,
  WeekScheduleOverride,
  WeightRecommendation,
  WorkoutRecord,
  WorkoutRoutine,
} from '../types';
import { formatDurationClock, formatPaceMinPerKm, addDaysIso } from '../utils/dates';
import {
  calculateTotalBarbellLoadKg,
  calculateWorkoutWorkingVolumeKg,
  getShortConventionBadge,
  isTechnicallyValidSetForPr,
} from './weightCalculations';
import { resolveWeekSchedule } from './scheduleService';
import { generateRoutineRecommendations } from './recommendationEngine';

export interface WeeklyReportSummary {
  weekStartDate: string;
  weekEndDate: string;
  generatedAt: string;
  weightConventionNotice: string;
  athleteSummary: {
    heightCm: number;
    latestWeightKg: number;
    weeklyAvgWeightKg: number | null;
    baselineWeightKg: number;
    longTermGoalWeightKg: number;
    trainingLevel: string;
    gymName: string;
  };
  scheduleSummary: {
    plannedCount: number;
    completedCount: number;
    partialCount: number;
    skippedCount: number;
    plannedDays: { day: string; date: string; planned: string; outcome: string }[];
  };
  workouts: WorkoutRecord[];
  personalRecordsThisWeek: {
    date: string;
    exerciseName: string;
    enteredWeightKg: number;
    convention: string;
    totalBarbellLoadKg?: number;
    reps: number;
  }[];
  runningSessions: {
    date: string;
    distanceKm: number;
    duration?: string;
    pace?: string;
    heartRateBpm?: number;
    effort?: string;
    notes?: string;
  }[];
  recoverySummary: {
    checkInsCount: number;
    avgSleepHours: number | null;
    avgEnergy: number | null;
    avgSoreness: number | null;
    avgProteinGrams: number | null;
    painAndFatigueNotes: string[];
  };
  recommendations: WeightRecommendation[];
}

export function compileWeeklyReport(params: {
  weekStartMonday: string;
  profile: UserProfile;
  settings: AppSettings;
  template: WeeklyProgramTemplate;
  weekOverride?: WeekScheduleOverride | null;
  routines: WorkoutRoutine[];
  exercises: ExerciseDefinition[];
  allWorkouts: WorkoutRecord[];
  bodyMeasurements: BodyMeasurement[];
  recoveryLogs: RecoveryLog[];
}): WeeklyReportSummary {
  const {
    weekStartMonday,
    profile,
    settings,
    template,
    weekOverride,
    routines,
    exercises,
    allWorkouts,
    bodyMeasurements,
    recoveryLogs,
  } = params;

  const weekEndDate = addDaysIso(weekStartMonday, 6);
  const routinesMap = new Map(routines.map((r) => [r.id, r]));
  const exercisesMap = new Map(exercises.map((e) => [e.id, e]));

  const resolvedWeek = resolveWeekSchedule({
    weekStartMonday,
    template,
    weekOverride,
    routinesMap,
    workouts: allWorkouts,
  });

  const weekWorkouts = allWorkouts
    .filter(
      (w) =>
        w.kind !== 'baseline_assessment' &&
        w.date >= weekStartMonday &&
        w.date <= weekEndDate
    )
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const priorWorkouts = allWorkouts.filter(
    (w) => w.kind !== 'baseline_assessment' && w.date < weekStartMonday && w.status !== 'skipped'
  );

  // Body weight calculations
  const sortedWeights = [...bodyMeasurements]
    .filter((m) => typeof m.weightKg === 'number' && m.date <= weekEndDate)
    .sort((a, b) => b.date.localeCompare(a.date));
  const latestWeightKg = sortedWeights[0]?.weightKg ?? profile.baselineWeightKg;

  const weekWeights = bodyMeasurements.filter(
    (m) =>
      typeof m.weightKg === 'number' &&
      m.date >= weekStartMonday &&
      m.date <= weekEndDate
  );
  const weeklyAvgWeightKg =
    weekWeights.length > 0
      ? Math.round(
          (weekWeights.reduce((acc, m) => acc + (m.weightKg ?? 0), 0) /
            weekWeights.length) *
            100
        ) / 100
      : null;

  // Schedule counts
  let plannedCount = 0;
  let completedCount = 0;
  let partialCount = 0;
  let skippedCount = 0;

  const plannedDays = resolvedWeek.map((day) => {
    if (day.routine) plannedCount++;
    const completed = day.completedWorkouts.filter((w) => w.status === 'completed');
    const partial = day.completedWorkouts.filter((w) => w.status === 'partial');

    let outcome = day.routine ? 'Pending / Not logged' : 'Rest Day';
    if (completed.length > 0) {
      completedCount += completed.length;
      outcome = `Completed (${completed.map((c) => c.routineNameSnapshot).join(', ')})`;
    } else if (partial.length > 0) {
      partialCount += partial.length;
      outcome = `Partial (${partial.map((c) => c.routineNameSnapshot).join(', ')})`;
    } else if (day.isSkippedOverride) {
      skippedCount++;
      outcome = `Skipped${day.skipReason ? `: ${day.skipReason}` : ''}`;
    }

    return {
      day: day.dayName,
      date: day.date,
      planned: day.routine ? day.routine.name : day.slot.restLabel ?? 'Rest',
      outcome,
    };
  });

  // Personal records achieved during this week compared against prior training workouts
  const priorBestByExercise = new Map<string, number>();
  for (const pw of priorWorkouts) {
    for (const ex of pw.exercises) {
      if (ex.skipped) continue;
      for (const s of ex.sets) {
        if (!isTechnicallyValidSetForPr(s)) continue;
        const score = s.weightKg * (1 + s.reps / 30);
        const curr = priorBestByExercise.get(ex.exerciseId) ?? -1;
        if (score > curr) priorBestByExercise.set(ex.exerciseId, score);
      }
    }
  }

  const personalRecordsThisWeek: WeeklyReportSummary['personalRecordsThisWeek'] = [];
  for (const ww of weekWorkouts) {
    if (ww.status === 'skipped') continue;
    for (const ex of ww.exercises) {
      if (ex.skipped) continue;
      for (const s of ex.sets) {
        if (!isTechnicallyValidSetForPr(s) || s.weightKg <= 0) continue;
        const score = s.weightKg * (1 + s.reps / 30);
        const prevBest = priorBestByExercise.get(ex.exerciseId) ?? -1;
        if (score > prevBest) {
          priorBestByExercise.set(ex.exerciseId, score);
          personalRecordsThisWeek.push({
            date: ww.date,
            exerciseName: ex.exerciseNameSnapshot,
            enteredWeightKg: s.weightKg,
            convention: getShortConventionBadge(ex.weightConventionSnapshot),
            totalBarbellLoadKg:
              ex.weightConventionSnapshot === 'barbell'
                ? calculateTotalBarbellLoadKg(s.weightKg, ex.barbellWeightKgSnapshot)
                : undefined,
            reps: s.reps,
          });
        }
      }
    }
  }

  // Running sessions
  const runningSessions: WeeklyReportSummary['runningSessions'] = weekWorkouts
    .filter((w) => w.running && w.running.completed && w.status !== 'skipped')
    .map((w) => ({
      date: w.date,
      distanceKm: w.running!.actualDistanceKm,
      duration: w.running!.durationSeconds
        ? formatDurationClock(w.running!.durationSeconds)
        : undefined,
      pace: formatPaceMinPerKm(w.running!.averagePaceSecPerKm),
      heartRateBpm: w.running!.averageHeartRateBpm,
      effort: w.running!.perceivedEffort,
      notes: w.running!.notes || w.notes,
    }));

  // Recovery summary
  const weekRecovery = recoveryLogs.filter(
    (r) => r.date >= weekStartMonday && r.date <= weekEndDate
  );
  const avgField = (vals: (number | undefined)[]) => {
    const nums = vals.filter((v): v is number => typeof v === 'number');
    if (nums.length === 0) return null;
    return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
  };

  const painAndFatigueNotes: string[] = [];
  for (const r of weekRecovery) {
    for (const p of r.painReports) {
      painAndFatigueNotes.push(
        `[${r.date}] Pain: ${p.area} (${p.severity})${p.description ? ` — ${p.description}` : ''}`
      );
    }
    if (r.notes) {
      painAndFatigueNotes.push(`[${r.date}] Recovery note: ${r.notes}`);
    }
  }
  for (const ww of weekWorkouts) {
    for (const ex of ww.exercises) {
      if (ex.painReported) {
        painAndFatigueNotes.push(
          `[${ww.date}] Exercise discomfort on ${ex.exerciseNameSnapshot}${
            ex.painNote ? `: ${ex.painNote}` : ''
          }`
        );
      }
    }
  }

  // Next-week recommendations across active program routines
  const activeRoutineIds = new Set(
    resolvedWeek.map((d) => d.slot.routineId).filter((id): id is string => Boolean(id))
  );
  const recommendations: WeightRecommendation[] = [];
  for (const rId of activeRoutineIds) {
    const routine = routinesMap.get(rId);
    if (!routine || routine.kind === 'running') continue;
    const recs = generateRoutineRecommendations({
      routine,
      exercisesMap,
      workouts: allWorkouts.filter((w) => w.date <= weekEndDate),
      recoveryLogs: recoveryLogs.filter((r) => r.date <= weekEndDate),
      settings,
      referenceDateIso: weekEndDate,
    });
    recommendations.push(...recs);
  }

  const barNote = settings.barbellWeightVerified
    ? `verified ${settings.barbellWeightKg} kg barbell`
    : `assumed ${settings.barbellWeightKg} kg barbell (unverified assumption)`;

  const weightConventionNotice = `IMPORTANT WEIGHT CONVENTION FOR CHATGPT: All Barbell exercise weights in this report represent COMBINED PLATE WEIGHT ON BOTH SIDES EXCLUDING THE BARBELL (${barNote}). Example: "20 kg plates" = 10 kg left + 10 kg right + ${settings.barbellWeightKg} kg bar = ${20 + settings.barbellWeightKg} kg actual total load (shown in parentheses). Dumbbell weights are PER SINGLE HAND. Cable & weight-stack machines show displayed stack weight. Plate-loaded machines show combined added plate weight.`;

  return {
    weekStartDate: weekStartMonday,
    weekEndDate,
    generatedAt: new Date().toISOString(),
    weightConventionNotice,
    athleteSummary: {
      heightCm: profile.heightCm,
      latestWeightKg,
      weeklyAvgWeightKg,
      baselineWeightKg: profile.baselineWeightKg,
      longTermGoalWeightKg: profile.longTermGoalWeightKg,
      trainingLevel: profile.trainingLevel,
      gymName: profile.gymName,
    },
    scheduleSummary: {
      plannedCount,
      completedCount,
      partialCount,
      skippedCount,
      plannedDays,
    },
    workouts: weekWorkouts,
    personalRecordsThisWeek,
    runningSessions,
    recoverySummary: {
      checkInsCount: weekRecovery.length,
      avgSleepHours: avgField(weekRecovery.map((r) => r.sleepHours)),
      avgEnergy: avgField(weekRecovery.map((r) => r.energyLevel)),
      avgSoreness: avgField(weekRecovery.map((r) => r.muscleSoreness)),
      avgProteinGrams: avgField(weekRecovery.map((r) => r.proteinGrams)),
      painAndFatigueNotes,
    },
    recommendations,
  };
}

export function formatWeeklyReportMarkdown(
  report: WeeklyReportSummary,
  forChatGptPrompt = false
): string {
  const lines: string[] = [];

  if (forChatGptPrompt) {
    lines.push(
      'Please review my weekly Powerlifting + PPL training report from MyStrength below and share concise, practical coaching feedback on my technique consistency, recovery, and next-week weight progression.',
      ''
    );
  }

  lines.push(`# MyStrength Weekly Training Report (${report.weekStartDate} to ${report.weekEndDate})`);
  lines.push('');
  lines.push(`> **${report.weightConventionNotice}**`);
  lines.push('');

  // Athlete & Body Weight
  const a = report.athleteSummary;
  const deltaBaseline = Math.round((a.latestWeightKg - a.baselineWeightKg) * 100) / 100;
  const deltaSign = deltaBaseline > 0 ? '+' : '';
  lines.push('## 1. Athlete & Body Weight Trend');
  lines.push(
    `- **Profile**: ${a.trainingLevel} · ${a.heightCm} cm · Gym: ${a.gymName}`
  );
  lines.push(
    `- **Latest Body Weight**: ${a.latestWeightKg} kg (${deltaSign}${deltaBaseline} kg vs ${a.baselineWeightKg} kg Nov 19 baseline; gradual long-term goal: ${a.longTermGoalWeightKg} kg)`
  );
  lines.push(
    `- **Weekly Average Weight**: ${
      a.weeklyAvgWeightKg !== null ? `${a.weeklyAvgWeightKg} kg` : 'No weigh-ins recorded this week'
    }`
  );
  lines.push('');

  // Schedule overview
  const s = report.scheduleSummary;
  lines.push('## 2. Weekly Schedule & Adherence');
  lines.push(
    `- **Planned Sessions**: ${s.plannedCount} | **Completed**: ${s.completedCount} | **Partial**: ${s.partialCount} | **Skipped**: ${s.skippedCount}`
  );
  for (const d of s.plannedDays) {
    lines.push(`- **${d.day} (${d.date})** — Planned: *${d.planned}* → ${d.outcome}`);
  }
  lines.push('');

  // Detailed workouts
  lines.push('## 3. Completed & Partial Workout Details');
  const loggedWorkouts = report.workouts.filter((w) => w.status !== 'skipped');
  if (loggedWorkouts.length === 0) {
    lines.push('_No workouts logged during this date range._');
  } else {
    for (const w of loggedWorkouts) {
      const vol = calculateWorkoutWorkingVolumeKg(w, a.latestWeightKg);
      lines.push(
        `### ${w.date} — ${w.routineNameSnapshot} [${w.status.toUpperCase()}] (${Math.round(
          w.durationSeconds / 60
        )} min${vol > 0 ? ` · True Volume: ${vol} kg` : ''})`
      );
      if (w.notes) {
        lines.push(`- Session Notes: ${w.notes}`);
      }
      if (w.running && w.running.completed) {
        lines.push(
          `- **Running**: ${w.running.actualDistanceKm} km${
            w.running.durationSeconds
              ? ` in ${formatDurationClock(w.running.durationSeconds)}`
              : ''
          }${
            w.running.averagePaceSecPerKm
              ? ` (Avg Pace ${formatPaceMinPerKm(w.running.averagePaceSecPerKm)})`
              : ''
          }${w.running.averageHeartRateBpm ? ` · Avg HR ${w.running.averageHeartRateBpm} bpm` : ''}${
            w.running.perceivedEffort ? ` · Effort: ${w.running.perceivedEffort}` : ''
          }`
        );
      }

      for (const ex of w.exercises) {
        if (ex.skipped) {
          lines.push(`- **${ex.exerciseNameSnapshot}**: _Skipped_`);
          continue;
        }
        const conv = getShortConventionBadge(ex.weightConventionSnapshot);
        lines.push(
          `- **${ex.exerciseNameSnapshot}** (${conv} · Planned ${ex.targetSets}×${ex.targetReps}):`
        );
        if (ex.painReported) {
          lines.push(`  - ⚠️ Pain/Discomfort flagged${ex.painNote ? `: ${ex.painNote}` : ''}`);
        }
        const completedSets = ex.sets.filter((st) => st.completed);
        if (completedSets.length === 0) {
          lines.push('  - _No sets completed_');
        } else {
          for (const st of completedSets) {
            const totalBarNote =
              ex.weightConventionSnapshot === 'barbell'
                ? ` [Total load w/ ${ex.barbellWeightKgSnapshot}kg bar: ${calculateTotalBarbellLoadKg(
                    st.weightKg,
                    ex.barbellWeightKgSnapshot
                  )} kg]`
                : ex.weightConventionSnapshot === 'dumbbell'
                  ? ' per hand'
                  : '';
            const tag = st.classification === 'warmup' ? 'Warm-up' : `Set ${st.setNumber}`;
            const rirText = st.rir && st.rir !== 'unknown' ? ` · RIR ${st.rir}` : '';
            const formText = st.formQuality ? ` · Form: ${st.formQuality}` : '';
            const noteText = st.notes ? ` (${st.notes})` : '';
            lines.push(
              `  - ${tag}: **${st.weightKg} kg × ${st.reps} reps**${totalBarNote}${rirText}${formText}${noteText}`
            );
          }
        }
      }
      lines.push('');
    }
  }

  // PRs
  lines.push('## 4. Personal Records Achieved This Week');
  if (report.personalRecordsThisWeek.length === 0) {
    lines.push('- No new valid working-set PRs logged this week.');
  } else {
    for (const pr of report.personalRecordsThisWeek) {
      const barExtra =
        typeof pr.totalBarbellLoadKg === 'number'
          ? ` (${pr.totalBarbellLoadKg} kg total barbell load)`
          : '';
      lines.push(
        `- **${pr.exerciseName}** (${pr.date}): ${pr.enteredWeightKg} kg (${pr.convention})${barExtra} × ${pr.reps} reps`
      );
    }
  }
  lines.push('');

  // Running summary
  lines.push('## 5. Running & Aerobic Conditioning');
  if (report.runningSessions.length === 0) {
    lines.push('- No running sessions logged this week.');
  } else {
    for (const rs of report.runningSessions) {
      lines.push(
        `- **${rs.date}**: ${rs.distanceKm} km${rs.duration ? ` · ${rs.duration}` : ''}${
          rs.pace && rs.pace !== '—' ? ` · Pace ${rs.pace}` : ''
        }${rs.heartRateBpm ? ` · HR ${rs.heartRateBpm} bpm` : ''}${
          rs.effort ? ` · Effort: ${rs.effort}` : ''
        }`
      );
    }
  }
  lines.push('');

  // Recovery & Pain
  const rec = report.recoverySummary;
  lines.push('## 6. Recovery, Nutrition & Pain Reports');
  if (rec.checkInsCount === 0 && rec.painAndFatigueNotes.length === 0) {
    lines.push('- No recovery check-ins or pain reports recorded this week.');
  } else {
    if (rec.checkInsCount > 0) {
      lines.push(
        `- **Check-ins**: ${rec.checkInsCount} | Avg Sleep: ${rec.avgSleepHours ?? '—'} h | Avg Energy: ${
          rec.avgEnergy ?? '—'
        }/5 | Avg Soreness: ${rec.avgSoreness ?? '—'}/5 | Avg Protein: ${
          rec.avgProteinGrams ? `${rec.avgProteinGrams} g` : '—'
        }`
      );
    }
    if (rec.painAndFatigueNotes.length > 0) {
      for (const note of rec.painAndFatigueNotes) {
        lines.push(`- ${note}`);
      }
    } else {
      lines.push('- Pain / Discomfort: None reported.');
    }
  }
  lines.push('');

  // Recommendations
  lines.push('## 7. Next-Week Weight Recommendations & Reasoning');
  if (report.recommendations.length === 0) {
    lines.push('- No active strength recommendations.');
  } else {
    for (const r of report.recommendations) {
      const prevStr = r.previousWeightKg !== null ? `${r.previousWeightKg} kg` : 'Uncalibrated';
      const statusTag = r.action.toUpperCase();
      lines.push(
        `- **${r.exerciseName}**${r.routineName ? ` (${r.routineName})` : ''}: ${prevStr} → **${
          r.suggestedWeightKg
        } kg** [${statusTag} · Confidence: ${r.confidence}]`
      );
      lines.push(`  - Reason: ${r.reason}`);
    }
  }

  return lines.join('\n');
}

export function formatWeeklyReportCsv(report: WeeklyReportSummary): string {
  const headers = [
    'Date',
    'Routine',
    'WorkoutStatus',
    'Exercise',
    'WeightConvention',
    'SetNumber',
    'SetType',
    'EnteredWeightKg',
    'TotalBarbellLoadKg',
    'Reps',
    'RIR',
    'FormQuality',
    'PainReported',
    'Notes',
  ];

  const escapeCsv = (val: string | number | boolean | undefined | null) => {
    if (val === undefined || val === null) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows: string[] = [headers.join(',')];
  for (const w of report.workouts) {
    for (const ex of w.exercises) {
      for (const s of ex.sets) {
        if (!s.completed) continue;
        const totalBar =
          ex.weightConventionSnapshot === 'barbell'
            ? calculateTotalBarbellLoadKg(s.weightKg, ex.barbellWeightKgSnapshot)
            : '';
        rows.push(
          [
            w.date,
            w.routineNameSnapshot,
            w.status,
            ex.exerciseNameSnapshot,
            ex.weightConventionSnapshot,
            s.setNumber,
            s.classification,
            s.weightKg,
            totalBar,
            s.reps,
            s.rir ?? '',
            s.formQuality ?? '',
            ex.painReported ? 'yes' : 'no',
            s.notes || ex.notes || '',
          ]
            .map(escapeCsv)
            .join(',')
        );
      }
    }
  }
  return rows.join('\n');
}
