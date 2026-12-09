import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Footprints,
  Info,
  Plus,
  Scale,
  ShieldCheck,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import { POWERLIFTING_TECHNIQUE_GUIDES } from '../../data/exerciseLibrary';
import {
  calculateEpleyEstimated1RmKg,
  calculateTotalBarbellLoadKg,
  calculateWorkoutWorkingVolumeKg,
  computeExerciseBestMetrics,
  getShortConventionBadge,
  isTechnicallyValidSetForPr,
} from '../../services/weightCalculations';
import { makeId } from '../../services/workoutWorkflow';
import {
  addDaysIso,
  formatPaceMinPerKm,
  formatShortMonthDay,
  getWeekStartMonday,
  toLocalIsoDate,
} from '../../utils/dates';

type ProgressSubTab = 'powerlifting' | 'strength' | 'body' | 'running';
type DateRangeKey = '30d' | '90d' | '180d' | 'all';

export function ProgressScreen() {
  const {
    profile,
    settings,
    exercises,
    workouts,
    trainingWorkouts,
    baselineAssessment,
    bodyMeasurements,
    latestBodyWeightKg,
    competitionRecords,
    setIsBodyRecoveryModalOpen,
  } = useApp();

  const [subTab, setSubTab] = useState<ProgressSubTab>('powerlifting');
  const [dateRange, setDateRange] = useState<DateRangeKey>('all');
  const [showTotalBarLoad, setShowTotalBarLoad] = useState<boolean>(
    settings.showTotalBarbellLoadSecondary
  );
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('barbell-squat');
  const [activeGuideLift, setActiveGuideLift] = useState<'squat' | 'bench' | 'deadlift'>(
    'squat'
  );
  const [compModalOpen, setCompModalOpen] = useState(false);
  const [compForm, setCompForm] = useState({
    date: toLocalIsoDate(),
    federationOrMeet: '',
    lift: 'squat' as 'squat' | 'bench' | 'deadlift',
    totalBarbellWeightKg: '',
    bodyWeightKg: String(latestBodyWeightKg),
  });

  const minDateIso = useMemo(() => {
    if (dateRange === 'all') return '1970-01-01';
    const days = dateRange === '30d' ? -30 : dateRange === '90d' ? -90 : -180;
    return addDaysIso(toLocalIsoDate(), days);
  }, [dateRange]);

  const filteredWorkouts = useMemo(
    () =>
      workouts
        .filter((w) => w.status !== 'skipped' && w.date >= minDateIso)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [workouts, minDateIso]
  );

  const filteredTrainingWorkouts = useMemo(
    () => filteredWorkouts.filter((w) => w.kind !== 'baseline_assessment'),
    [filteredWorkouts]
  );

  // ==================== 1. POWERLIFTING BIG 3 ANALYTICS ====================
  const big3Summary = useMemo(() => {
    const squat = computeExerciseBestMetrics(
      'barbell-squat',
      'Barbell Squat',
      'barbell',
      workouts,
      settings.barbellWeightKg
    );
    const stdBench = computeExerciseBestMetrics(
      'barbell-bench-press',
      'Barbell Bench Press',
      'barbell',
      workouts,
      settings.barbellWeightKg
    );
    const pausedBench = computeExerciseBestMetrics(
      'paused-bench-press',
      'Paused Bench Press',
      'barbell',
      workouts,
      settings.barbellWeightKg
    );
    // Best overall valid Bench across standard + paused
    const bench =
      (pausedBench.bestEstimated1RmKg ?? 0) > (stdBench.bestEstimated1RmKg ?? 0)
        ? { ...pausedBench, exerciseName: 'Bench Press (incl. Paused)' }
        : { ...stdBench, exerciseName: 'Barbell Bench Press' };

    const deadlift = computeExerciseBestMetrics(
      'barbell-deadlift',
      'Barbell Deadlift',
      'barbell',
      workouts,
      settings.barbellWeightKg
    );

    const hasAllThreeE1rm =
      squat.bestEstimated1RmKg !== null &&
      bench.bestEstimated1RmKg !== null &&
      deadlift.bestEstimated1RmKg !== null;

    const estimatedTotalKg = hasAllThreeE1rm
      ? Math.round(
          ((squat.bestEstimated1RmKg ?? 0) +
            (bench.bestEstimated1RmKg ?? 0) +
            (deadlift.bestEstimated1RmKg ?? 0)) *
            10
        ) / 10
      : null;

    const relativeStrengthRatio =
      estimatedTotalKg && latestBodyWeightKg > 0
        ? Math.round((estimatedTotalKg / latestBodyWeightKg) * 100) / 100
        : null;

    return {
      squat,
      bench,
      pausedBench,
      deadlift,
      estimatedTotalKg,
      relativeStrengthRatio,
    };
  }, [workouts, settings.barbellWeightKg, latestBodyWeightKg]);

  // Big 3 e1RM Time-Series Trend
  const big3TrendData = useMemo(() => {
    const byDate = new Map<
      string,
      {
        date: string;
        label: string;
        squatE1rm?: number;
        benchE1rm?: number;
        deadliftE1rm?: number;
      }
    >();

    for (const w of filteredWorkouts) {
      for (const ex of w.exercises) {
        if (ex.skipped) continue;
        const liftKey =
          ex.exerciseId === 'barbell-squat'
            ? 'squatE1rm'
            : ex.exerciseId === 'barbell-bench-press' ||
                ex.exerciseId === 'paused-bench-press'
              ? 'benchE1rm'
              : ex.exerciseId === 'barbell-deadlift'
                ? 'deadliftE1rm'
                : null;
        if (!liftKey) continue;

        let bestDayE1rm: number | null = null;
        for (const s of ex.sets) {
          const val = calculateEpleyEstimated1RmKg({
            set: s,
            convention: 'barbell',
            barbellWeightKg: ex.barbellWeightKgSnapshot ?? settings.barbellWeightKg,
          });
          if (val !== null && (bestDayE1rm === null || val > bestDayE1rm)) {
            bestDayE1rm = val;
          }
        }
        if (bestDayE1rm !== null) {
          const entry = byDate.get(w.date) ?? {
            date: w.date,
            label: formatShortMonthDay(w.date),
          };
          entry[liftKey] = Math.max(entry[liftKey] ?? 0, bestDayE1rm);
          byDate.set(w.date, entry);
        }
      }
    }

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredWorkouts, settings.barbellWeightKg]);

  // ==================== 2. EXERCISE STRENGTH & VOLUME ANALYTICS ====================
  const selectedExerciseDef = useMemo(
    () =>
      exercises.find((e) => e.id === selectedExerciseId) ??
      exercises[0] ??
      null,
    [exercises, selectedExerciseId]
  );

  const exerciseProgressionSeries = useMemo(() => {
    if (!selectedExerciseDef) return [];
    const points: {
      date: string;
      label: string;
      topWeightKg: number;
      totalLoadKg?: number;
      estimated1RmKg?: number;
    }[] = [];

    for (const w of filteredWorkouts) {
      const matched = w.exercises.filter(
        (e) => e.exerciseId === selectedExerciseDef.id && !e.skipped
      );
      if (matched.length === 0) continue;

      let bestWeight: number | null = null;
      let bestE1rm: number | null = null;
      let barSnap = settings.barbellWeightKg;

      for (const ex of matched) {
        barSnap = ex.barbellWeightKgSnapshot ?? settings.barbellWeightKg;
        for (const s of ex.sets) {
          if (!isTechnicallyValidSetForPr(s)) continue;
          if (bestWeight === null || s.weightKg > bestWeight) {
            bestWeight = s.weightKg;
          }
          const e1 = calculateEpleyEstimated1RmKg({
            set: s,
            convention: ex.weightConventionSnapshot,
            barbellWeightKg: barSnap,
            startingResistanceKg: ex.startingResistanceKgSnapshot,
            bodyWeightKg: w.bodyWeightKgSnapshot ?? latestBodyWeightKg,
          });
          if (e1 !== null && (bestE1rm === null || e1 > bestE1rm)) {
            bestE1rm = e1;
          }
        }
      }

      if (bestWeight !== null) {
        points.push({
          date: w.date,
          label: formatShortMonthDay(w.date),
          topWeightKg: bestWeight,
          totalLoadKg:
            selectedExerciseDef.weightConvention === 'barbell'
              ? calculateTotalBarbellLoadKg(bestWeight, barSnap)
              : undefined,
          estimated1RmKg: bestE1rm ?? undefined,
        });
      }
    }
    return points;
  }, [selectedExerciseDef, filteredWorkouts, settings.barbellWeightKg, latestBodyWeightKg]);

  const weeklyVolumeAndFrequency = useMemo(() => {
    const byWeek = new Map<
      string,
      { weekStart: string; label: string; volumeKg: number; sessions: number }
    >();

    for (const w of filteredTrainingWorkouts) {
      const wk = getWeekStartMonday(w.date);
      const curr = byWeek.get(wk) ?? {
        weekStart: wk,
        label: formatShortMonthDay(wk),
        volumeKg: 0,
        sessions: 0,
      };
      curr.sessions += 1;
      curr.volumeKg = Math.round(
        curr.volumeKg + calculateWorkoutWorkingVolumeKg(w, latestBodyWeightKg)
      );
      byWeek.set(wk, curr);
    }
    return Array.from(byWeek.values()).sort((a, b) =>
      a.weekStart.localeCompare(b.weekStart)
    );
  }, [filteredTrainingWorkouts, latestBodyWeightKg]);

  const allExercisePrs = useMemo(() => {
    const results: ReturnType<typeof computeExerciseBestMetrics>[] = [];
    for (const ex of exercises) {
      if (ex.weightConvention === 'cardio') continue;
      const m = computeExerciseBestMetrics(
        ex.id,
        ex.name,
        ex.weightConvention,
        workouts,
        settings.barbellWeightKg
      );
      if (m.bestTrainingWeightKg !== null || m.bestEstimated1RmKg !== null) {
        results.push(m);
      }
    }
    return results;
  }, [exercises, workouts, settings.barbellWeightKg]);

  // ==================== 3. BODY & INBODY TRENDS ====================
  const bodySeries = useMemo(() => {
    const asc = [...bodyMeasurements]
      .filter((m) => m.date >= minDateIso)
      .sort((a, b) => a.date.localeCompare(b.date));

    return asc.map((m, idx) => {
      // Rolling up-to-7-entry / 7-day average
      const windowItems = asc
        .slice(Math.max(0, idx - 6), idx + 1)
        .filter((x) => typeof x.weightKg === 'number');
      const avgWeight =
        windowItems.length > 0
          ? Math.round(
              (windowItems.reduce((s, x) => s + (x.weightKg ?? 0), 0) /
                windowItems.length) *
                100
            ) / 100
          : undefined;

      return {
        date: m.date,
        label: formatShortMonthDay(m.date),
        weightKg: m.weightKg,
        rollingAvgKg: avgWeight,
        bodyFatPercentage: m.bodyFatPercentage,
        skeletalMuscleMassKg: m.skeletalMuscleMassKg,
        inBodyScore: m.inBodyScore,
      };
    });
  }, [bodyMeasurements, minDateIso]);

  // ==================== 4. RUNNING TRENDS ====================
  const runningSeries = useMemo(() => {
    return filteredTrainingWorkouts
      .filter((w) => w.running && w.running.completed && w.running.actualDistanceKm > 0)
      .map((w) => ({
        date: w.date,
        label: formatShortMonthDay(w.date),
        distanceKm: w.running!.actualDistanceKm,
        durationMin: w.running!.durationSeconds
          ? Math.round((w.running!.durationSeconds / 60) * 10) / 10
          : undefined,
        paceMinPerKm: w.running!.averagePaceSecPerKm
          ? Math.round((w.running!.averagePaceSecPerKm / 60) * 100) / 100
          : undefined,
        paceFormatted: formatPaceMinPerKm(w.running!.averagePaceSecPerKm),
        heartRateBpm: w.running!.averageHeartRateBpm,
        effort: w.running!.perceivedEffort,
      }));
  }, [filteredTrainingWorkouts]);

  const handleAddCompetitionRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(compForm.totalBarbellWeightKg);
    const bw = Number(compForm.bodyWeightKg) || latestBodyWeightKg;
    if (!Number.isFinite(total) || total <= 0) return;

    await db.competitionRecords.put({
      id: makeId('comp'),
      date: compForm.date,
      federationOrMeet: compForm.federationOrMeet.trim() || 'Sanctioned Meet',
      lift: compForm.lift,
      totalBarbellWeightKg: total,
      bodyWeightKg: bw,
    });
    setCompForm({ ...compForm, totalBarbellWeightKg: '' });
    setCompModalOpen(false);
  };

  const activeTechniqueGuide =
    POWERLIFTING_TECHNIQUE_GUIDES.find((g) => g.lift === activeGuideLift) ??
    POWERLIFTING_TECHNIQUE_GUIDES[0];

  return (
    <div className="space-y-4">
      {/* Header & Date Range Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-50">
            Progress & Analytics
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            100% real local records · Respects equipment weight conventions
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {(
            [
              { key: '30d', label: '30D' },
              { key: '90d', label: '90D' },
              { key: '180d', label: '6M' },
              { key: 'all', label: 'All' },
            ] as const
          ).map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setDateRange(r.key)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                dateRange === r.key
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'powerlifting', label: 'Powerlifting Big 3' },
            { id: 'strength', label: 'Exercises & Volume' },
            { id: 'body', label: 'Body & InBody' },
            { id: 'running', label: 'Running 5 km' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
              subTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ==================== TAB 1: POWERLIFTING HUB ==================== */}
      {subTab === 'powerlifting' && (
        <div className="space-y-4">
          {/* Estimated Powerlifting Total & Display Mode Toggle */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  <Award className="w-4 h-4" />
                  Estimated Powerlifting Total (Epley)
                </div>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-3xl font-extrabold tabular-nums">
                    {big3Summary.estimatedTotalKg !== null
                      ? `${big3Summary.estimatedTotalKg} kg`
                      : '—'}
                  </span>
                  {big3Summary.relativeStrengthRatio !== null && (
                    <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-blue-500/12 text-blue-600 dark:text-blue-400 tabular-nums">
                      {big3Summary.relativeStrengthRatio}× Body Weight ({latestBodyWeightKg} kg)
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Calculated using total barbell load ({settings.barbellWeightKg} kg bar
                  {settings.barbellWeightVerified ? '' : ' assumed'} + plates) across technically valid sets (≤10 reps, never poor form). Estimated values are training indicators, not official competition results.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowTotalBarLoad(!showTotalBarLoad)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
              >
                {showTotalBarLoad ? 'Showing Plates + Total Load' : 'Plates-Only Display'}
              </button>
            </div>

            {/* Big 3 Lift Breakdown Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  { key: 'squat', title: 'Squat', data: big3Summary.squat },
                  { key: 'bench', title: 'Bench Press', data: big3Summary.bench },
                  { key: 'deadlift', title: 'Deadlift', data: big3Summary.deadlift },
                ] as const
              ).map(({ key, title, data }) => {
                const e1rmPlates =
                  data.bestEstimated1RmKg !== null
                    ? Math.max(
                        0,
                        Math.round(
                          (data.bestEstimated1RmKg - settings.barbellWeightKg) * 10
                        ) / 10
                      )
                    : null;

                const officialComp = competitionRecords.find((c) => c.lift === key);

                return (
                  <div
                    key={key}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {title}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                        Plates excl. bar
                      </span>
                    </div>

                    {/* 1. Training Personal Record */}
                    <div className="space-y-0.5">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Training Personal Record
                      </div>
                      {data.bestTrainingWeightKg !== null ? (
                        <div className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {data.bestTrainingWeightKg} kg plates × {data.bestTrainingRepsAtWeight}
                          {showTotalBarLoad && (
                            <span className="block text-[11px] font-normal text-slate-500">
                              ({data.bestTrainingTotalLoadKg} kg total w/ bar)
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">
                          No program workout PR yet
                        </div>
                      )}
                    </div>

                    {/* 2. Estimated 1RM */}
                    <div className="space-y-0.5 pt-1 border-t border-slate-200/70 dark:border-slate-700/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Estimated 1RM (Epley)
                      </div>
                      {data.bestEstimated1RmKg !== null ? (
                        <div className="text-sm font-bold tabular-nums">
                          {e1rmPlates} kg plates
                          {showTotalBarLoad && (
                            <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                              {' '}
                              ({data.bestEstimated1RmKg} kg total)
                            </span>
                          )}
                          {data.bestEstimated1RmSourceSet?.isAssessment && (
                            <span className="block text-[10px] font-normal text-slate-500">
                              From Nov 19 good-form baseline ({data.bestEstimated1RmSourceSet.enteredWeightKg}kg×{data.bestEstimated1RmSourceSet.reps})
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">—</div>
                      )}
                    </div>

                    {/* 3. Actual Tested 1RM */}
                    <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/70 dark:border-slate-700/60">
                      <span className="text-slate-500">Actual Tested 1RM:</span>
                      <span className="font-semibold tabular-nums">
                        {data.actualTested1RmPlatesKg !== null
                          ? `${data.actualTested1RmPlatesKg} kg plates`
                          : 'Not tested'}
                      </span>
                    </div>

                    {/* 4. Official Competition Record */}
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Official Meet PR:</span>
                      <span className="font-semibold tabular-nums">
                        {officialComp
                          ? `${officialComp.totalBarbellWeightKg} kg total`
                          : 'None'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Historical Baseline Assessment Transparency Card (Nov 19, 2026) */}
          {baselineAssessment && (
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Info className="w-4 h-4 text-blue-500" />
                  <h3 className="text-sm font-bold">
                    Nov 19, 2026 Initial Strength Assessment (Historical Baseline)
                  </h3>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                  Plates Only
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Preserved separately from completed program workouts. Poor-form lifts are strictly excluded from Personal Records and weight increases:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {baselineAssessment.exercises.map((ex) => (
                  <div
                    key={ex.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 space-y-1"
                  >
                    <div className="font-bold">{ex.exerciseNameSnapshot}</div>
                    {ex.sets.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 tabular-nums"
                      >
                        <span>
                          {s.weightKg} kg × {s.reps}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            s.formQuality === 'good'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : s.formQuality === 'acceptable'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {s.formQuality === 'poor'
                            ? 'Form deteriorated (Excluded)'
                            : s.formQuality === 'acceptable'
                              ? 'Near breakdown'
                              : 'Good form'}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Big 3 Estimated 1RM Trend Chart */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-sm font-bold">
                Squat, Bench & Deadlift Estimated 1RM Trend (Total Barbell Load, kg)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tracks technically valid working sets over time
              </p>
            </div>

            {big3TrendData.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Complete a Squat, Bench Press, or Deadlift session to populate your trend line.
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={big3TrendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#1e293b',
                        borderRadius: '12px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="squatE1rm"
                      name="Squat e1RM (kg)"
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="benchE1rm"
                      name="Bench e1RM (kg)"
                      stroke="#f59e0b"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="deadliftE1rm"
                      name="Deadlift e1RM (kg)"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Official Competition Records Log */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Official Competition Records</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kept strictly separate from gym training PRs and Epley estimates
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompModalOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Meet Result
              </button>
            </div>

            {competitionRecords.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">
                No official powerlifting competition lifts recorded yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {competitionRecords.map((cr) => (
                  <div
                    key={cr.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold uppercase">{cr.lift}</span> ·{' '}
                      <span className="font-extrabold tabular-nums">
                        {cr.totalBarbellWeightKg} kg total
                      </span>{' '}
                      @ {cr.bodyWeightKg} kg BW · {cr.federationOrMeet} ({cr.date})
                    </div>
                    <button
                      type="button"
                      onClick={() => db.competitionRecords.delete(cr.id)}
                      className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                      aria-label="Delete competition record"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Beginner Powerlifting Technique Guidance (Squat, Bench Press, Deadlift) */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-500" />
                <h3 className="text-base font-bold">
                  Beginner Powerlifting Technique & Safety Guide
                </h3>
              </div>
              <div className="flex gap-1.5">
                {(['squat', 'bench', 'deadlift'] as const).map((lift) => (
                  <button
                    key={lift}
                    type="button"
                    onClick={() => setActiveGuideLift(lift)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-colors ${
                      activeGuideLift === lift
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lift}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{activeTechniqueGuide.safetyRule}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeTechniqueGuide.topics.map((topic) => (
                <div
                  key={topic.title}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-1"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {topic.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {topic.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: EXERCISES & VOLUME ==================== */}
      {subTab === 'strength' && (
        <div className="space-y-4">
          {/* Exercise Selector & Progression Chart */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">Strength Progression by Exercise</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedExerciseDef
                    ? `Weight convention: ${getShortConventionBadge(
                        selectedExerciseDef.weightConvention
                      )}`
                    : ''}
                </p>
              </div>
              <select
                aria-label="Filter strength chart by exercise"
                value={selectedExerciseId}
                onChange={(e) => setSelectedExerciseId(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 max-w-full sm:max-w-xs"
              >
                {exercises
                  .filter((e) => e.weightConvention !== 'cardio' && !e.isArchived)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
              </select>
            </div>

            {exerciseProgressionSeries.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No valid completed working sets recorded yet for{' '}
                <strong>{selectedExerciseDef?.name}</strong> in this date range.
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={exerciseProgressionSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#1e293b',
                        borderRadius: '12px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="topWeightKg"
                      name={`Top Working Weight (${getShortConventionBadge(
                        selectedExerciseDef?.weightConvention ?? 'barbell'
                      )}, kg)`}
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="estimated1RmKg"
                      name="Estimated 1RM (kg)"
                      stroke="#10b981"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Weekly Training Volume & Frequency Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div>
                <h3 className="text-sm font-bold">Weekly Training Volume (kg)</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  True mechanical load: Barbell = (plates + bar)×reps; Dumbbell = (per-hand×2)×reps
                </p>
              </div>

              {weeklyVolumeAndFrequency.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Complete your first program workout to track weekly training volume.
                </div>
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weeklyVolumeAndFrequency}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#1e293b',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Bar
                        dataKey="volumeKg"
                        name="Working Volume (kg)"
                        fill="#3b82f6"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div>
                <h3 className="text-sm font-bold">Weekly Training Frequency</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Completed & partial workouts per week ({trainingWorkouts.filter((w) => w.status !== 'skipped').length} total)
                </p>
              </div>

              {weeklyVolumeAndFrequency.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No completed program sessions yet.
                </div>
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weeklyVolumeAndFrequency}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#1e293b',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Bar
                        dataKey="sessions"
                        name="Workouts Completed"
                        fill="#10b981"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* All Personal Records Table */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-bold">Valid Exercise Records</h3>
            </div>

            {allExercisePrs.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">
                No valid working-set records logged yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {allExercisePrs.map((pr) => (
                  <div
                    key={pr.exerciseId}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {pr.exerciseName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {getShortConventionBadge(pr.convention)}
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      {pr.bestTrainingWeightKg !== null ? (
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          PR: {pr.bestTrainingWeightKg} kg × {pr.bestTrainingRepsAtWeight}
                        </div>
                      ) : (
                        <div className="text-slate-500">Assessment baseline only</div>
                      )}
                      {pr.bestEstimated1RmKg !== null && (
                        <div className="text-[11px] text-slate-400">
                          e1RM: {pr.bestEstimated1RmKg} kg
                          {pr.convention === 'barbell' ? ' total' : ''}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: BODY & INBODY ==================== */}
      {subTab === 'body' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-emerald-500" />
                <h3 className="text-sm font-bold">Body Weight & InBody Composition</h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Latest: <strong>{latestBodyWeightKg} kg</strong> · Gradual long-term goal:{' '}
                <strong>{profile.longTermGoalWeightKg} kg</strong> (no mandatory deadline or aggressive bulking)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsBodyRecoveryModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-500"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Weight / InBody
            </button>
          </div>

          {/* Body Weight Trend Chart */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h4 className="text-sm font-bold">Body Weight & Rolling Average (kg)</h4>
            {bodySeries.filter((b) => typeof b.weightKg === 'number').length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No body weight measurements in this date range.
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={bodySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      domain={[
                        (dataMin: number) => Math.floor(Math.min(dataMin, 68)),
                        (dataMax: number) =>
                          Math.ceil(Math.max(dataMax, profile.longTermGoalWeightKg + 1)),
                      ]}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#1e293b',
                        borderRadius: '12px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <ReferenceLine
                      y={profile.longTermGoalWeightKg}
                      stroke="#94a3b8"
                      strokeDasharray="4 4"
                      label={{
                        value: `Gradual Goal ${profile.longTermGoalWeightKg}kg`,
                        fontSize: 10,
                        fill: '#94a3b8',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="weightKg"
                      name="Weight (kg)"
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="rollingAvgKg"
                      name="7-Entry Average (kg)"
                      stroke="#10b981"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={false}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Body Fat % & Skeletal Muscle Mass Chart */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h4 className="text-sm font-bold">
                Skeletal Muscle Mass (kg) & Body Fat Percentage (%)
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Bioelectrical impedance (InBody) values are historical trend estimates, not exact medical measurements.
              </p>
            </div>
            {bodySeries.filter(
              (b) =>
                typeof b.bodyFatPercentage === 'number' ||
                typeof b.skeletalMuscleMassKg === 'number'
            ).length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No InBody body-composition entries in this date range.
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={bodySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#1e293b',
                        borderRadius: '12px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="skeletalMuscleMassKg"
                      name="Skeletal Muscle (kg)"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="bodyFatPercentage"
                      name="Body Fat (%)"
                      stroke="#f59e0b"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: RUNNING 5 KM ==================== */}
      {subTab === 'running' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center gap-2">
              <Footprints className="w-4 h-4 text-cyan-500" />
              <h3 className="text-sm font-bold">Running Conditioning (Target: Easy 5 km)</h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sunday easy run supports cardiovascular recovery — no forced distance or speed increases.
            </p>
          </div>

          {runningSeries.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <Footprints className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="text-sm font-bold">No Running Sessions Logged Yet</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Log your Sunday Easy Run — 5 km session with optional duration and heart rate to view pace and duration charts here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <h4 className="text-sm font-bold">Running Duration (Minutes)</h4>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={runningSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#1e293b',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="durationMin"
                        name="Duration (min)"
                        stroke="#06b6d4"
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                        connectNulls
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <h4 className="text-sm font-bold">Average Pace (min/km)</h4>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={runningSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#1e293b',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="paceMinPerKm"
                        name="Pace (min/km)"
                        stroke="#8b5cf6"
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                        connectNulls
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Official Competition Record Modal */}
      {compModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAddCompetitionRecord}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Log Official Competition Lift</h3>
              <button
                type="button"
                onClick={() => setCompModalOpen(false)}
                className="p-1 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Lift</label>
                <select
                  value={compForm.lift}
                  onChange={(e) =>
                    setCompForm({
                      ...compForm,
                      lift: e.target.value as 'squat' | 'bench' | 'deadlift',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                >
                  <option value="squat">Squat</option>
                  <option value="bench">Bench Press</option>
                  <option value="deadlift">Deadlift</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Date</label>
                <input
                  type="date"
                  value={compForm.date}
                  onChange={(e) => setCompForm({ ...compForm, date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Official Total Barbell Load (kg) *
                </label>
                <input
                  type="number"
                  required
                  min={20}
                  step="0.5"
                  value={compForm.totalBarbellWeightKg}
                  onChange={(e) =>
                    setCompForm({ ...compForm, totalBarbellWeightKg: e.target.value })
                  }
                  placeholder="e.g. 120"
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Weigh-In Body Weight (kg)
                </label>
                <input
                  type="number"
                  min={30}
                  step="0.1"
                  value={compForm.bodyWeightKg}
                  onChange={(e) =>
                    setCompForm({ ...compForm, bodyWeightKg: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Meet / Federation</label>
              <input
                type="text"
                value={compForm.federationOrMeet}
                onChange={(e) =>
                  setCompForm({ ...compForm, federationOrMeet: e.target.value })
                }
                placeholder="e.g. Thai Powerlifting Federation"
                className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCompModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white"
              >
                Save Official Record
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
