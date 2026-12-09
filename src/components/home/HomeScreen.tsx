import React, { useMemo, useState } from 'react';
import {
  Award,
  BatteryCharging,
  Calendar,
  Check,
  ChevronRight,
  Circle,
  Footprints,
  HeartPulse,
  Minus,
  Play,
  Scale,
  TrendingDown,
  TrendingUp,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { localName, useT } from '../../i18n';
import {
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
} from '../../services/weightCalculations';
import {
  Button,
  Card,
  InfoTip,
  Section,
  Stat,
  StatusBadge,
} from '../ui';

export function HomeScreen() {
  const {
    profile,
    settings,
    exercisesMap,
    routinesMap,
    weeklyTemplate,
    weekOverridesMap,
    workouts,
    trainingWorkouts,
    activeWorkout,
    latestBodyWeightKg,
    recoveryLogs,
    isOnline,
    startRoutineWorkout,
    setIsWorkoutLoggerOpen,
    setIsBodyRecoveryModalOpen,
    setActiveTab,
    applyRecommendation,
    acceptAllSuitableRecommendations,
  } = useApp();

  const { t, lang } = useT();
  const todayIso = toLocalIsoDate();
  const todayDayIdx = getDayOfWeekIndex(todayIso);
  const weekStartMonday = getWeekStartMonday(todayIso);
  const weekOverride = weekOverridesMap.get(weekStartMonday) ?? null;

  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(todayDayIdx);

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

  const plannedSessionsThisWeek = weekSchedule.filter((d) => Boolean(d.routine)).length;
  const completedSessionsThisWeek = weekSchedule.reduce(
    (sum, d) =>
      sum +
      d.completedWorkouts.filter(
        (w) => w.status === 'completed' || w.status === 'partial'
      ).length,
    0
  );

  const big3Metrics = useMemo(() => {
    const lifts = [
      { id: 'barbell-squat', short: lang === 'th' ? 'สควอท' : 'Squat' },
      { id: 'barbell-bench-press', short: lang === 'th' ? 'เบนช์' : 'Bench' },
      { id: 'barbell-deadlift', short: lang === 'th' ? 'เดดลิฟท์' : 'Deadlift' },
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
  }, [workouts, settings.barbellWeightKg, lang]);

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

  const activeDoneSets = activeWorkout
    ? activeWorkout.exercises.reduce(
        (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
        0
      )
    : 0;

  return (
    <div className="space-y-5">
      {/* 1. Compact Greeting, Date & Gym Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">MyStrength</h1>
          <p className="mt-0.5 text-sm text-ink-2">
            {formatHumanDate(todayIso, lang)} · {profile.gymName}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isOnline && (
            <StatusBadge tone="warn" icon={<WifiOff className="h-3 w-3" aria-hidden />}>
              {t('common.offline')}
            </StatusBadge>
          )}
          <Button
            size="sm"
            variant="secondary"
            icon={<HeartPulse className="h-4 w-4 text-danger" aria-hidden />}
            onClick={() => setIsBodyRecoveryModalOpen(true)}
          >
            {t('home.checkInShort')}
          </Button>
        </div>
      </header>

      {/* 2. Unfinished Workout Card (when activeWorkout exists; mini-bar is hidden on Home) */}
      {activeWorkout && (
        <Card className="border-brand/40 p-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge tone="brand" icon={<Play className="h-3 w-3 fill-current" aria-hidden />}>
                {t('home.unfinishedWorkout')}
              </StatusBadge>
              <span className="text-xs text-ink-2 tabular-nums">
                {t('home.startedOn', { date: activeWorkout.date })}
              </span>
            </div>

            <div>
              <h2 className="text-lg font-bold">{activeWorkout.routineName}</h2>
              <p className="mt-0.5 text-sm text-ink-2 tabular-nums">
                {t('home.setsCompleted', { n: activeDoneSets })}
              </p>
            </div>

            <Button
              variant="primary"
              size="lg"
              block
              icon={<Play className="h-4 w-4 fill-current" aria-hidden />}
              onClick={() => setIsWorkoutLoggerOpen(true)}
            >
              {t('home.resumeWorkout')}
            </Button>
          </div>
        </Card>
      )}

      {/* 3. Weekly Schedule (7-day selector with icon+shape status indicators) */}
      <Section
        title={t('home.thisWeek')}
        action={
          !isViewingToday && (
            <button
              type="button"
              onClick={() => setSelectedDayIdx(todayDayIdx)}
              className="text-sm font-semibold text-brand-ink hover:underline"
            >
              {t('home.backToToday')}
            </button>
          )
        }
      >
        <Card className="p-2.5">
          <div className="grid grid-cols-7 gap-1">
            {weekSchedule.map((day, idx) => {
              const isToday = idx === todayDayIdx;
              const isSelected = idx === selectedDayIdx;
              const isCompleted = day.completedWorkouts.some(
                (w) => w.status === 'completed'
              );
              const isPartial =
                !isCompleted &&
                day.completedWorkouts.some((w) => w.status === 'partial');
              const isSkipped = day.isSkippedOverride && !isCompleted && !isPartial;
              const dayNumber = Number(day.date.split('-')[2]);

              return (
                <button
                  key={day.date}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${t(`day.${idx}`)} ${dayNumber}`}
                  onClick={() => setSelectedDayIdx(idx)}
                  className={`press flex min-h-14 flex-col items-center justify-center rounded-control px-1 py-1.5 transition-colors ${
                    isSelected
                      ? 'bg-brand text-brand-on'
                      : isToday
                        ? 'bg-brand-soft text-brand-ink'
                        : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                  }`}
                >
                  <span
                    className={`text-[11px] font-medium ${
                      isSelected ? 'text-brand-on/80' : 'text-ink-3'
                    }`}
                  >
                    {t(`dayShort.${idx}`)}
                  </span>
                  <span className="mt-0.5 text-sm font-bold tabular-nums">
                    {dayNumber}
                  </span>
                  <span className="mt-1 flex h-3.5 items-center justify-center">
                    {isCompleted ? (
                      <Check
                        className={`h-3.5 w-3.5 ${
                          isSelected ? 'text-brand-on' : 'text-success'
                        }`}
                        aria-hidden
                      />
                    ) : isPartial ? (
                      <Circle
                        className={`h-2.5 w-2.5 ${
                          isSelected ? 'text-brand-on' : 'text-warn'
                        }`}
                        aria-hidden
                      />
                    ) : isSkipped ? (
                      <X
                        className={`h-3 w-3 ${
                          isSelected ? 'text-brand-on/80' : 'text-ink-3'
                        }`}
                        aria-hidden
                      />
                    ) : day.routine ? (
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isSelected ? 'bg-brand-on' : 'bg-brand'
                        }`}
                        aria-hidden
                      />
                    ) : (
                      <Minus
                        className={`h-3 w-3 ${
                          isSelected ? 'text-brand-on/60' : 'text-ink-3'
                        }`}
                        aria-hidden
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      </Section>

      {/* 4. Today's Workout OR Rest Day */}
      {viewedDay.routine ? (
        <Card className="overflow-hidden">
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-brand-ink">
                    {isViewingToday
                      ? t('home.todaysWorkout')
                      : t('home.dayWorkout', { day: t(`day.${viewedDay.dayIndex}`) })}
                  </span>
                  {viewedDay.isOverriddenThisWeek && (
                    <StatusBadge tone="warn">{t('home.adjustedThisWeek')}</StatusBadge>
                  )}
                  {viewedDay.completedWorkouts.some((w) => w.status === 'completed') && (
                    <StatusBadge
                      tone="success"
                      icon={<Check className="h-3 w-3" aria-hidden />}
                    >
                      {t('status.completed')}
                    </StatusBadge>
                  )}
                </div>

                <h2 className="text-xl font-bold tracking-tight">
                  {localName(viewedDay.routine, lang)}
                </h2>

                {viewedDay.routine.subtitle && (
                  <p className="text-sm text-ink-2">{viewedDay.routine.subtitle}</p>
                )}

                {viewedDay.routine.kind !== 'running' && (
                  <p className="text-xs font-medium text-ink-3">
                    {t('unit.exercises', {
                      n: viewedDay.routine.exercises.filter((i) => i.enabled).length,
                    })}
                  </p>
                )}
              </div>

              <Button
                size="sm"
                variant="ghost"
                onClick={() => setActiveTab('program')}
                className="shrink-0"
              >
                {t('home.editPlan')}
              </Button>
            </div>

            {/* Primary Start / Resume Action BEFORE Exercise List */}
            {activeWorkout && activeWorkout.routineId === viewedDay.routine.id ? (
              <Button
                variant="primary"
                size="lg"
                block
                icon={<Play className="h-4 w-4 fill-current" aria-hidden />}
                onClick={() => setIsWorkoutLoggerOpen(true)}
              >
                {t('home.resumeWorkout')}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                block
                icon={<Play className="h-4 w-4 fill-current" aria-hidden />}
                onClick={() =>
                  startRoutineWorkout(
                    viewedDay.routine,
                    undefined,
                    isViewingToday ? todayIso : viewedDay.date
                  )
                }
              >
                {isViewingToday
                  ? t('home.startWorkout')
                  : t('home.startDayWorkout', {
                      day: t(`day.${viewedDay.dayIndex}`),
                    })}
              </Button>
            )}
          </div>

          {/* Exercise Preview or Running Preview */}
          {viewedDay.routine.kind === 'running' ? (
            <div className="flex items-center gap-3 border-t border-line bg-surface-2/60 px-4 py-3.5 sm:px-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand-ink">
                <Footprints className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold nowrap-unit">
                  {t('run.target', { n: viewedDay.routine.runningTarget?.distanceKm ?? 5 })}
                  {' · '}
                  {t(
                    `run.effort.${viewedDay.routine.runningTarget?.intensity ?? 'Easy'}`
                  )}
                </div>
                <div className="text-xs text-ink-2">{t('run.subtitle')}</div>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-line border-t border-line">
              {actionableRecs.length > 1 && (
                <div className="flex items-center justify-between gap-2 bg-success-soft px-4 py-2.5 sm:px-5">
                  <span className="text-xs font-semibold text-success">
                    {t('home.suggestedWeight', {
                      prev: actionableRecs[0].previousWeightKg ?? '',
                      next: actionableRecs[0].suggestedWeightKg,
                    })}
                  </span>
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => acceptAllSuitableRecommendations(actionableRecs)}
                  >
                    {t('home.acceptAll', { n: actionableRecs.length })}
                  </Button>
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
                    <div key={item.id} className="space-y-2 px-4 py-3 sm:px-5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[0.9375rem] font-semibold">
                              {localName(def, lang)}
                            </span>
                            {item.temporarilySkipped && (
                              <StatusBadge tone="warn">
                                {t('home.skippedToday')}
                              </StatusBadge>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-ink-2 tabular-nums">
                            {t('unit.sets', { n: item.targetSets })} ×{' '}
                            {item.repRangeMin &&
                            item.repRangeMax &&
                            item.repRangeMax > item.repRangeMin
                              ? `${item.repRangeMin}–${item.repRangeMax}`
                              : item.targetReps}
                            {' · '}
                            {t(`conv.${def.weightConvention}.short`)}
                          </div>
                        </div>

                        <div className="shrink-0 text-right tabular-nums">
                          <div className="text-sm font-bold nowrap-unit">
                            {item.recommendedWeightKg} {t('unit.kg')}
                            {def.weightConvention === 'dumbbell' ? t('unit.perHand') : ''}
                          </div>
                          {def.weightConvention === 'barbell' &&
                            settings.showTotalBarbellLoadSecondary && (
                              <div className="text-xs text-ink-3 nowrap-unit">
                                {t('conv.totalLoad', {
                                  n: calculateTotalBarbellLoadKg(
                                    item.recommendedWeightKg,
                                    settings.barbellWeightKg
                                  ),
                                })}
                              </div>
                            )}
                          {!item.isCalibrated && (
                            <div className="text-[11px] font-medium text-warn">
                              {t('home.firstSession')}
                            </div>
                          )}
                        </div>
                      </div>

                      {rec && hasWeightChange && (
                        <div className="space-y-2 rounded-control bg-surface-2 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums ${
                                rec.action === 'increase' ? 'text-success' : 'text-danger'
                              }`}
                            >
                              {rec.action === 'increase' ? (
                                <TrendingUp className="h-3.5 w-3.5" aria-hidden />
                              ) : (
                                <TrendingDown className="h-3.5 w-3.5" aria-hidden />
                              )}
                              {t('home.suggestedWeight', {
                                prev: item.recommendedWeightKg,
                                next: rec.suggestedWeightKg,
                              })}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => applyRecommendation(rec, 'accepted')}
                              >
                                {t('home.accept', { n: rec.suggestedWeightKg })}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => applyRecommendation(rec, 'rejected')}
                              >
                                {t('home.keep')}
                              </Button>
                            </div>
                          </div>
                          <InfoTip label={t('workout.whyWeight')}>{rec.reason}</InfoTip>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </Card>
      ) : (
        /* Rest Day Recovery Card */
        <Card className="space-y-4 p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-success-soft text-success">
              <BatteryCharging className="h-6 w-6" aria-hidden />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-semibold text-success">
                {viewedDay.slot.restLabel === 'Complete Rest'
                  ? t('program.completeRest')
                  : t('status.rest')}
              </span>
              <h2 className="text-xl font-bold">{t('home.restDay')}</h2>
              <p className="mt-0.5 text-sm text-ink-2">{t('home.restBody')}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-control bg-surface-2 p-3 text-xs">
              <div className="font-semibold text-ink">
                {t('home.dailyActivity', {
                  steps: profile.dailyStepsBaseline.toLocaleString(),
                })}
              </div>
            </div>
            <div className="rounded-control bg-surface-2 p-3 text-xs">
              <div className="font-semibold text-ink">
                {t('home.proteinTarget', {
                  min: profile.proteinMinGrams,
                  max: profile.proteinMaxGrams,
                })}
              </div>
            </div>
            <div className="rounded-control bg-surface-2 p-3 text-xs">
              <div className="text-ink-3">{t('home.nextWorkout')}</div>
              <div className="mt-0.5 font-semibold text-ink">
                {nextScheduledTrainingDay?.routine
                  ? `${t(`dayShort.${nextScheduledTrainingDay.dayIndex}`)}: ${localName(
                      nextScheduledTrainingDay.routine,
                      lang
                    )}`
                  : '—'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => setIsBodyRecoveryModalOpen(true)}
            >
              {t('home.recoveryCheckIn')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => startRoutineWorkout(null, t('home.startOptional'))}
            >
              {t('home.startOptional')}
            </Button>
          </div>
        </Card>
      )}

      {/* 5. Recent Activity & Key Stats */}
      <Section title={t('home.summary')}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Card className="p-4">
            <div className="flex items-start justify-between gap-2">
              <Stat
                label={t('home.thisWeek')}
                value={t('home.workoutsThisWeek', {
                  done: completedSessionsThisWeek,
                  planned: plannedSessionsThisWeek,
                })}
                hint={t('home.totalLogged', {
                  n: trainingWorkouts.filter((w) => w.status !== 'skipped').length,
                })}
              />
              <Calendar className="h-4 w-4 shrink-0 text-brand-ink" aria-hidden />
            </div>
          </Card>

          <Card
            className="press cursor-pointer p-4"
            onClick={() => setIsBodyRecoveryModalOpen(true)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsBodyRecoveryModalOpen(true);
              }
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <Stat
                label={t('home.bodyWeight')}
                value={latestBodyWeightKg}
                unit={t('unit.kg')}
                hint={t('home.goal', { n: profile.longTermGoalWeightKg })}
              />
              <Scale className="h-4 w-4 shrink-0 text-success" aria-hidden />
            </div>
          </Card>
        </div>

        {latestRecovery && (
          <Card className="flex items-center justify-between gap-3 p-3.5">
            <div className="min-w-0 text-xs">
              <div className="font-semibold">
                {t('home.latestCheckIn', { date: latestRecovery.date })}
              </div>
              <div className="mt-0.5 text-ink-2 tabular-nums">
                {[
                  latestRecovery.sleepHours !== undefined
                    ? t('home.sleepShort', { h: latestRecovery.sleepHours })
                    : null,
                  latestRecovery.energyLevel !== undefined
                    ? t('home.energyShort', { n: latestRecovery.energyLevel })
                    : null,
                  latestRecovery.muscleSoreness !== undefined
                    ? t('home.sorenessShort', { n: latestRecovery.muscleSoreness })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || t('common.saved')}
              </div>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setIsBodyRecoveryModalOpen(true)}
            >
              {t('common.edit')}
            </Button>
          </Card>
        )}

        {/* Personal Bests */}
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-warn" aria-hidden />
              <h3 className="text-sm font-semibold">{t('home.personalBests')}</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('progress')}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-ink hover:underline"
            >
              {t('home.viewAll')}
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {big3Metrics.map(({ id, short, metrics }) => {
              const hasPr = metrics.bestTrainingWeightKg !== null;
              const baseline = metrics.bestEstimated1RmSourceSet;
              return (
                <div key={id} className="rounded-control bg-surface-2 p-2.5">
                  <div className="text-xs font-medium text-ink-2">{short}</div>
                  {hasPr ? (
                    <>
                      <div className="mt-0.5 text-sm font-bold tabular-nums nowrap-unit">
                        {metrics.bestTrainingWeightKg} {t('unit.kg')}
                        <span className="ml-1 text-xs font-medium text-ink-2">
                          ×{metrics.bestTrainingRepsAtWeight}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-success">
                        {t('conv.barbell.short')}
                      </div>
                    </>
                  ) : baseline ? (
                    <>
                      <div className="mt-0.5 text-sm font-bold tabular-nums nowrap-unit">
                        {baseline.enteredWeightKg} {t('unit.kg')}
                        <span className="ml-1 text-xs font-medium text-ink-2">
                          ×{baseline.reps}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-ink-3">
                        {t('home.nov19Baseline')}
                      </div>
                    </>
                  ) : (
                    <div className="mt-1 text-xs text-ink-3">{t('home.noPrYet')}</div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </Section>
    </div>
  );
}
