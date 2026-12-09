import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BatteryCharging,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Dumbbell,
  FileText,
  Footprints,
  HeartPulse,
  Moon,
  Play,
  Scale,
  Sparkles,
  TrendingDown,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import { tr } from '../../i18n/translations';
import {
  DAY_SHORT_EN,
  DAY_SHORT_TH,
  formatHumanDate,
  getDayOfWeekIndex,
  getWeekStartMonday,
  toLocalIsoDate,
} from '../../utils/dates';
import { resolveWeekSchedule } from '../../services/scheduleService';
import { generateRoutineRecommendations } from '../../services/recommendationEngine';
import {
  calculateTotalBarbellLoadKg,
  computeExerciseBestMetrics,
  getShortConventionBadge,
} from '../../services/weightCalculations';

export function HomeScreen() {
  const {
    profile,
    settings,
    exercisesMap,
    routines,
    routinesMap,
    weeklyTemplate,
    weekOverridesMap,
    workouts,
    trainingWorkouts,
    activeWorkout,
    latestBodyWeightKg,
    recoveryLogs,
    isOnline,
    offlineReady,
    startRoutineWorkout,
    setIsWorkoutLoggerOpen,
    setIsBodyRecoveryModalOpen,
    setIsWeeklyReportModalOpen,
    setActiveTab,
    applyRecommendation,
    acceptAllSuitableRecommendations,
  } = useApp();

  const lang = settings.language;
  const todayIso = toLocalIsoDate();
  const todayDayIdx = getDayOfWeekIndex(todayIso);
  const weekStartMonday = getWeekStartMonday(todayIso);
  const weekOverride = weekOverridesMap.get(weekStartMonday) ?? null;

  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(todayDayIdx);
  const [overrideInputFor, setOverrideInputFor] = useState<{
    exId: string;
    value: string;
  } | null>(null);

  const weekSchedule = useMemo(
    () =>
      resolveWeekSchedule({
        weekStartMonday,
        template: weeklyTemplate,
        weekOverride,
        routinesMap,
        workouts,
      }),
    [weekStartMonday, weeklyTemplate, weekOverride, routinesMap, workouts]
  );

  const viewedDay = weekSchedule[selectedDayIdx] ?? weekSchedule[todayDayIdx];
  const isViewingToday = selectedDayIdx === todayDayIdx;

  // Recommendations for viewed day's routine
  const viewedRecommendations = useMemo(() => {
    if (!viewedDay?.routine || viewedDay.routine.kind === 'running') return [];
    return generateRoutineRecommendations({
      routine: viewedDay.routine,
      exercisesMap,
      workouts,
      recoveryLogs,
      settings,
      referenceDateIso: viewedDay.date,
    });
  }, [viewedDay, exercisesMap, workouts, recoveryLogs, settings]);

  const actionableRecs = useMemo(
    () =>
      viewedRecommendations.filter(
        (r) =>
          (r.action === 'increase' || r.action === 'decrease') &&
          r.suggestedWeightKg !== r.currentTargetWeightKg
      ),
    [viewedRecommendations]
  );

  // Weekly progress counts
  const plannedSessionsThisWeek = weekSchedule.filter((d) => Boolean(d.routine)).length;
  const completedSessionsThisWeek = weekSchedule.reduce(
    (sum, d) =>
      sum +
      d.completedWorkouts.filter(
        (w) => w.status === 'completed' || w.status === 'partial'
      ).length,
    0
  );

  // Big 3 PR / e1RM summary
  const big3Metrics = useMemo(() => {
    const lifts = [
      { id: 'barbell-squat', short: 'Squat' },
      { id: 'barbell-bench-press', short: 'Bench' },
      { id: 'barbell-deadlift', short: 'Deadlift' },
    ] as const;

    return lifts.map((l) => ({
      ...l,
      metrics: computeExerciseBestMetrics(
        l.id,
        l.short,
        'barbell',
        workouts,
        settings.barbellWeightKg
      ),
    }));
  }, [workouts, settings.barbellWeightKg]);

  // Next scheduled training day (for Rest Day recovery view)
  const nextScheduledTrainingDay = useMemo(() => {
    for (let offset = 1; offset <= 7; offset++) {
      const idx = (selectedDayIdx + offset) % 7;
      if (weekSchedule[idx]?.routine) {
        return weekSchedule[idx];
      }
    }
    return null;
  }, [selectedDayIdx, weekSchedule]);

  const latestRecovery = recoveryLogs[0] ?? null;

  const dayShorts = lang === 'th' ? DAY_SHORT_TH : DAY_SHORT_EN;

  return (
    <div className="space-y-4">
      {/* Top Greeting & Status Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{formatHumanDate(todayIso, lang)}</span>
            <span>·</span>
            <span className="truncate max-w-[180px] sm:max-w-none">{profile.gymName}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 mt-0.5">
            MyStrength
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isOnline ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300">
              <WifiOff className="w-3 h-3" />
              Offline
            </span>
          ) : (
            offlineReady && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3" />
                {tr(lang, 'offlineReady')}
              </span>
            )
          )}
          <button
            type="button"
            onClick={() => setIsBodyRecoveryModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs"
          >
            <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
            <span>Check-in</span>
          </button>
        </div>
      </div>

      {/* Active Unfinished Workout Banner (if present) */}
      {activeWorkout && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl bg-blue-600 text-white shadow-lg flex items-center justify-between gap-3"
        >
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-100">
              Unfinished Session Auto-Saved
            </div>
            <div className="text-base font-bold mt-0.5">{activeWorkout.routineName}</div>
            <div className="text-xs text-blue-100 mt-0.5 tabular-nums">
              {
                activeWorkout.exercises.reduce(
                  (s, e) => s + e.sets.filter((st) => st.completed).length,
                  0
                )
              }{' '}
              sets completed · Started {activeWorkout.date}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsWorkoutLoggerOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-white text-blue-700 hover:bg-blue-50 shrink-0 shadow-xs"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {tr(lang, 'continueWorkout')}
          </button>
        </motion.div>
      )}

      {/* Weekly Mon–Sun Calendar Strip */}
      <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
        <div className="flex items-center justify-between mb-2.5 px-1">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Weekly Training Schedule
          </span>
          {!isViewingToday && (
            <button
              type="button"
              onClick={() => setSelectedDayIdx(todayDayIdx)}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Back to Today
            </button>
          )}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {weekSchedule.map((day, idx) => {
            const isToday = idx === todayDayIdx;
            const isSelected = idx === selectedDayIdx;
            const hasCompleted = day.completedWorkouts.some(
              (w) => w.status === 'completed' || w.status === 'partial'
            );
            const dayNumber = Number(day.date.split('-')[2]);

            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setSelectedDayIdx(idx)}
                className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center transition-all relative ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-xs'
                    : isToday
                      ? 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                      : 'bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className={`text-[10px] font-semibold ${
                    isSelected ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {dayShorts[idx]}
                </span>
                <span className="text-sm font-bold tabular-nums mt-0.5">{dayNumber}</span>
                <div className="mt-1 h-2 flex items-center justify-center">
                  {hasCompleted ? (
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isSelected ? 'bg-emerald-300' : 'bg-emerald-500'
                      }`}
                    />
                  ) : day.routine ? (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected
                          ? 'bg-white'
                          : day.routine.kind === 'running'
                            ? 'bg-cyan-500'
                            : 'bg-blue-500'
                      }`}
                    />
                  ) : (
                    <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Hero Card: Training Day vs Rest Day Recovery View */}
      {viewedDay.routine ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-blue-500/12 text-blue-600 dark:text-blue-400">
                    {isViewingToday ? tr(lang, 'todayWorkout') : `${viewedDay.dayName} Plan`}
                  </span>
                  {viewedDay.isOverriddenThisWeek && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300">
                      Adjusted This Week
                    </span>
                  )}
                  {viewedDay.completedWorkouts.some((w) => w.status === 'completed') && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      <Check className="w-3 h-3" />
                      Completed
                    </span>
                  )}
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-50 mt-1.5">
                  {lang === 'th' && viewedDay.routine.nameTh
                    ? viewedDay.routine.nameTh
                    : viewedDay.routine.name}
                </h2>
                {viewedDay.routine.subtitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {viewedDay.routine.subtitle}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('program')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
              >
                Edit Plan
              </button>
            </div>

            {/* Barbell Convention Notice when Barbell exercises are present */}
            {viewedDay.routine.exercises.some(
              (i) => exercisesMap.get(i.exerciseId)?.weightConvention === 'barbell'
            ) && (
              <div className="mt-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                <span>
                  <strong>Barbell weights:</strong> Combined plates on both sides (excl.{' '}
                  {settings.barbellWeightKg} kg bar
                  {settings.barbellWeightVerified ? '' : ' assumption'})
                </span>
              </div>
            )}

            {/* Primary CTA: Start or Continue Workout */}
            <div className="mt-4 flex flex-wrap gap-2.5">
              {activeWorkout && activeWorkout.routineId === viewedDay.routine.id ? (
                <button
                  type="button"
                  onClick={() => setIsWorkoutLoggerOpen(true)}
                  className="flex-1 min-w-[200px] h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {tr(lang, 'continueWorkout')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    startRoutineWorkout(
                      viewedDay.routine,
                      undefined,
                      isViewingToday ? todayIso : viewedDay.date
                    )
                  }
                  className="flex-1 min-w-[200px] h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {isViewingToday
                    ? tr(lang, 'startWorkout')
                    : `Start ${viewedDay.dayName} Workout`}
                </button>
              )}
            </div>
          </div>

          {/* Exercise Overview & Recommended Weights */}
          {viewedDay.routine.kind === 'running' ? (
            <div className="p-4 sm:p-5 flex items-center justify-between gap-3 bg-cyan-500/5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <Footprints className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold">
                    {viewedDay.routine.runningTarget?.distanceKm ?? 5} km ·{' '}
                    {viewedDay.routine.runningTarget?.intensity ?? 'Easy'} Intensity
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Optional duration, average pace, heart rate & perceived effort
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {actionableRecs.length > 0 && (
                <div className="px-4 py-2.5 bg-emerald-500/8 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    {actionableRecs.length} weight adjustment
                    {actionableRecs.length > 1 ? 's' : ''} recommended
                  </span>
                  <button
                    type="button"
                    onClick={() => acceptAllSuitableRecommendations(actionableRecs)}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-500"
                  >
                    Accept All
                  </button>
                </div>
              )}

              {viewedDay.routine.exercises
                .filter((i) => i.enabled)
                .map((item) => {
                  const def = exercisesMap.get(item.exerciseId);
                  if (!def) return null;
                  const rec = viewedRecommendations.find(
                    (r) => r.exerciseId === item.exerciseId
                  );
                  const hasWeightChange =
                    rec &&
                    (rec.action === 'increase' || rec.action === 'decrease') &&
                    rec.suggestedWeightKg !== item.recommendedWeightKg;

                  return (
                    <div key={item.id} className="px-4 py-3 sm:px-5 space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {lang === 'th' && def.nameTh ? def.nameTh : def.name}
                            </span>
                            {item.temporarilySkipped && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-600">
                                Skipped Today
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {item.targetSets} sets ×{' '}
                            {item.repRangeMin &&
                            item.repRangeMax &&
                            item.repRangeMax > item.repRangeMin
                              ? `${item.repRangeMin}–${item.repRangeMax}`
                              : item.targetReps}{' '}
                            reps · {getShortConventionBadge(def.weightConvention, lang)}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-slate-50">
                            {item.recommendedWeightKg} kg
                            {def.weightConvention === 'dumbbell' ? '/hand' : ''}
                          </div>
                          {def.weightConvention === 'barbell' &&
                            settings.showTotalBarbellLoadSecondary && (
                              <div className="text-[11px] text-slate-400 tabular-nums">
                                Total:{' '}
                                {calculateTotalBarbellLoadKg(
                                  item.recommendedWeightKg,
                                  settings.barbellWeightKg
                                )}{' '}
                                kg
                              </div>
                            )}
                          {!item.isCalibrated && (
                            <span className="inline-block text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Conservative start
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Inline Actionable Recommendation Banner */}
                      {rec && hasWeightChange && (
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`font-bold inline-flex items-center gap-1 tabular-nums ${
                                rec.action === 'increase'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {rec.action === 'increase' ? (
                                <TrendingUp className="w-3.5 h-3.5" />
                              ) : (
                                <TrendingDown className="w-3.5 h-3.5" />
                              )}
                              Suggested: {item.recommendedWeightKg} kg →{' '}
                              {rec.suggestedWeightKg} kg
                            </span>
                            <span className="text-[10px] uppercase font-semibold text-slate-400">
                              {rec.confidence} confidence
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {rec.reason}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => applyRecommendation(rec, 'accepted')}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
                            >
                              Accept {rec.suggestedWeightKg} kg
                            </button>
                            <button
                              type="button"
                              onClick={() => applyRecommendation(rec, 'rejected')}
                              className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                            >
                              Reject
                            </button>
                            {overrideInputFor?.exId === item.exerciseId ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  step="0.5"
                                  value={overrideInputFor.value}
                                  onChange={(e) =>
                                    setOverrideInputFor({
                                      exId: item.exerciseId,
                                      value: e.target.value,
                                    })
                                  }
                                  className="w-16 px-2 py-1 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const num = Number(overrideInputFor.value);
                                    if (Number.isFinite(num) && num >= 0) {
                                      applyRecommendation(rec, 'overridden', num);
                                      setOverrideInputFor(null);
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg text-xs font-bold bg-emerald-600 text-white"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setOverrideInputFor({
                                    exId: item.exerciseId,
                                    value: String(rec.suggestedWeightKg),
                                  })
                                }
                                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                Override
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      ) : (
        /* REST DAY RECOVERY VIEW (Never an empty workout box!) */
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <BatteryCharging className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  {viewedDay.slot.restLabel ?? 'Recovery Day'}
                </span>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
                  {tr(lang, 'restDayTitle')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Strength adapts during recovery between your PPL and Big-3 sessions.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
              <div className="font-bold text-slate-800 dark:text-slate-100">
                Daily Activity
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                Light walking (~{profile.dailyStepsBaseline.toLocaleString()} steps) & mobility
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
              <div className="font-bold text-slate-800 dark:text-slate-100">
                Protein & Nutrition
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                {profile.proteinMinGrams}–{profile.proteinMaxGrams} g protein ({profile.nutritionRoutine})
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
              <div className="font-bold text-slate-800 dark:text-slate-100">
                Next Scheduled Session
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                {nextScheduledTrainingDay?.routine
                  ? `${nextScheduledTrainingDay.dayName}: ${nextScheduledTrainingDay.routine.name}`
                  : 'Custom flexible schedule'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsBodyRecoveryModalOpen(true)}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              Log Today&apos;s Recovery & Weight
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('program')}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              Move a Workout to Today
            </button>
            {routines.filter((r) => !r.isArchived).length > 0 && (
              <button
                type="button"
                onClick={() => startRoutineWorkout(null, 'Unscheduled Training Session')}
                className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
              >
                + Start Custom Session
              </button>
            )}
          </div>
        </div>
      )}

      {/* Meaningful Recovery / Readiness Insight (if recent recovery logged) */}
      {latestRecovery && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Moon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Latest Recovery ({latestRecovery.date})
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                Sleep: {latestRecovery.sleepHours ?? '—'}h · Energy:{' '}
                {latestRecovery.energyLevel ?? '—'}/5 · Soreness:{' '}
                {latestRecovery.muscleSoreness ?? '—'}/5
                {latestRecovery.painReports.length > 0
                  ? ` · ⚠️ ${latestRecovery.painReports.map((p) => p.area).join(', ')}`
                  : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsBodyRecoveryModalOpen(true)}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0"
          >
            Update
          </button>
        </div>
      )}

      {/* Key Progression Snapshot Cards: Weekly Adherence + Body Weight + Weekly Report */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr(lang, 'weeklyCompleted')}</span>
            <Calendar className="w-3.5 h-3.5 text-blue-500" />
          </div>
          <div className="text-xl font-extrabold tabular-nums mt-1">
            {completedSessionsThisWeek}{' '}
            <span className="text-sm font-semibold text-slate-400">
              / {plannedSessionsThisWeek}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {trainingWorkouts.filter((w) => w.status !== 'skipped').length} total logged workouts
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsBodyRecoveryModalOpen(true)}
          className="text-left p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr(lang, 'bodyWeight')}</span>
            <Scale className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-xl font-extrabold tabular-nums mt-1">
            {latestBodyWeightKg} <span className="text-sm font-semibold">kg</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {tr(lang, 'goalGradual')}: {profile.longTermGoalWeightKg} kg
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsWeeklyReportModalOpen(true)}
          className="col-span-2 sm:col-span-1 text-left p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 transition-colors flex sm:block items-center justify-between"
        >
          <div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <FileText className="w-3.5 h-3.5 text-violet-500" />
              <span>{tr(lang, 'weeklyReport')}</span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
              1-Tap Copy for ChatGPT
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Includes plate-only key & sets
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 sm:hidden" />
        </button>
      </div>

      {/* Big 3 Powerlifting Snapshot */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Powerlifting Big 3 Records
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('progress')}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5"
          >
            Analytics
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {big3Metrics.map(({ id, short, metrics }) => {
            const hasTrainingPr = metrics.bestTrainingWeightKg !== null;
            const baselineSource = metrics.bestEstimated1RmSourceSet;
            return (
              <div
                key={id}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800"
              >
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {short}
                </div>
                {hasTrainingPr ? (
                  <>
                    <div className="text-sm sm:text-base font-extrabold tabular-nums mt-0.5">
                      {metrics.bestTrainingWeightKg} kg{' '}
                      <span className="text-xs font-semibold text-slate-400">
                        ×{metrics.bestTrainingRepsAtWeight}
                      </span>
                    </div>
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                      Training PR (plates)
                    </div>
                  </>
                ) : baselineSource ? (
                  <>
                    <div className="text-sm sm:text-base font-extrabold tabular-nums mt-0.5">
                      {baselineSource.enteredWeightKg} kg{' '}
                      <span className="text-xs font-semibold text-slate-400">
                        ×{baselineSource.reps}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Nov 19 baseline
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-400 mt-1">Not logged yet</div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
