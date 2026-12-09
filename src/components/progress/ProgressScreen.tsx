import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Footprints,
  HeartPulse,
  Plus,
  Scale,
  ShieldCheck,
  Trash2,
  TrendingUp,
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
import { localName, useT } from '../../i18n';
import { POWERLIFTING_TECHNIQUE_GUIDES } from '../../data/exerciseLibrary';
import {
  calculateEpleyEstimated1RmKg,
  calculateTotalBarbellLoadKg,
  calculateWorkoutWorkingVolumeKg,
  computeExerciseBestMetrics,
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
import {
  Button,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  Field,
  InfoTip,
  Input,
  ListGroup,
  ListRow,
  Notice,
  PageHeader,
  Section,
  Segmented,
  Select,
  Sheet,
  Stat,
  StatusBadge,
} from '../ui';

type ProgressSubTab = 'powerlifting' | 'strength' | 'body' | 'running';
type DateRangeKey = '30d' | '90d' | '180d' | 'all';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surface)',
  borderColor: 'var(--line)',
  borderRadius: '12px',
  color: 'var(--ink)',
  fontSize: '12px',
};

export function ProgressScreen() {
  const {
    profile,
    settings,
    exercises,
    workouts,
    trainingWorkouts,
    baselineAssessment,
    bodyMeasurements,
    recoveryLogs,
    latestBodyWeightKg,
    competitionRecords,
    setIsBodyRecoveryModalOpen,
  } = useApp();

  const { t, lang } = useT();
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

  // 1. Powerlifting Big 3 Analytics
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
    const bench =
      (pausedBench.bestEstimated1RmKg ?? 0) > (stdBench.bestEstimated1RmKg ?? 0)
        ? { ...pausedBench, exerciseName: 'Bench Press' }
        : { ...stdBench, exerciseName: 'Bench Press' };

    const deadlift = computeExerciseBestMetrics(
      'barbell-deadlift',
      'Barbell Deadlift',
      'barbell',
      workouts,
      settings.barbellWeightKg
    );

    const hasAllThree =
      squat.bestEstimated1RmKg !== null &&
      bench.bestEstimated1RmKg !== null &&
      deadlift.bestEstimated1RmKg !== null;

    const estimatedTotalKg = hasAllThree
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
      deadlift,
      estimatedTotalKg,
      relativeStrengthRatio,
    };
  }, [workouts, settings.barbellWeightKg, latestBodyWeightKg]);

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
            label: formatShortMonthDay(w.date, lang),
          };
          entry[liftKey] = Math.max(entry[liftKey] ?? 0, bestDayE1rm);
          byDate.set(w.date, entry);
        }
      }
    }

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredWorkouts, settings.barbellWeightKg, lang]);

  // 2. Exercise Strength & Volume
  const selectedExerciseDef = useMemo(
    () => exercises.find((e) => e.id === selectedExerciseId) ?? exercises[0] ?? null,
    [exercises, selectedExerciseId]
  );

  const exerciseProgressionSeries = useMemo(() => {
    if (!selectedExerciseDef) return [];
    const points: {
      date: string;
      label: string;
      topWeightKg: number;
      estimated1RmKg?: number;
    }[] = [];

    for (const w of filteredWorkouts) {
      const matched = w.exercises.filter(
        (e) => e.exerciseId === selectedExerciseDef.id && !e.skipped
      );
      if (matched.length === 0) continue;

      let bestWeight: number | null = null;
      let bestE1rm: number | null = null;

      for (const ex of matched) {
        const barSnap = ex.barbellWeightKgSnapshot ?? settings.barbellWeightKg;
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
          label: formatShortMonthDay(w.date, lang),
          topWeightKg: bestWeight,
          estimated1RmKg: bestE1rm ?? undefined,
        });
      }
    }
    return points;
  }, [
    selectedExerciseDef,
    filteredWorkouts,
    settings.barbellWeightKg,
    latestBodyWeightKg,
    lang,
  ]);

  const weeklyVolumeAndFrequency = useMemo(() => {
    const byWeek = new Map<
      string,
      { weekStart: string; label: string; volumeKg: number; sessions: number }
    >();

    for (const w of filteredTrainingWorkouts) {
      const wk = getWeekStartMonday(w.date);
      const curr = byWeek.get(wk) ?? {
        weekStart: wk,
        label: formatShortMonthDay(wk, lang),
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
  }, [filteredTrainingWorkouts, latestBodyWeightKg, lang]);

  const allExercisePrs = useMemo(() => {
    const results: ReturnType<typeof computeExerciseBestMetrics>[] = [];
    for (const ex of exercises) {
      if (ex.weightConvention === 'cardio') continue;
      const m = computeExerciseBestMetrics(
        ex.id,
        localName(ex, lang),
        ex.weightConvention,
        workouts,
        settings.barbellWeightKg
      );
      if (m.bestTrainingWeightKg !== null || m.bestEstimated1RmKg !== null) {
        results.push(m);
      }
    }
    return results;
  }, [exercises, workouts, settings.barbellWeightKg, lang]);

  // 3. Body & Recovery
  const bodySeries = useMemo(() => {
    const asc = [...bodyMeasurements]
      .filter((m) => m.date >= minDateIso)
      .sort((a, b) => a.date.localeCompare(b.date));

    return asc.map((m, idx) => {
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
        label: formatShortMonthDay(m.date, lang),
        weightKg: m.weightKg,
        rollingAvgKg: avgWeight,
        bodyFatPercentage: m.bodyFatPercentage,
        skeletalMuscleMassKg: m.skeletalMuscleMassKg,
      };
    });
  }, [bodyMeasurements, minDateIso, lang]);

  // 4. Running
  const runningSeries = useMemo(() => {
    return filteredTrainingWorkouts
      .filter((w) => w.running && w.running.completed && w.running.actualDistanceKm > 0)
      .map((w) => ({
        date: w.date,
        label: formatShortMonthDay(w.date, lang),
        distanceKm: w.running!.actualDistanceKm,
        durationMin: w.running!.durationSeconds
          ? Math.round((w.running!.durationSeconds / 60) * 10) / 10
          : undefined,
        paceMinPerKm: w.running!.averagePaceSecPerKm
          ? Math.round((w.running!.averagePaceSecPerKm / 60) * 100) / 100
          : undefined,
      }));
  }, [filteredTrainingWorkouts, lang]);

  const handleAddCompetitionRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(compForm.totalBarbellWeightKg);
    const bw = Number(compForm.bodyWeightKg) || latestBodyWeightKg;
    if (!Number.isFinite(total) || total <= 0) return;

    await db.competitionRecords.put({
      id: makeId('comp'),
      date: compForm.date,
      federationOrMeet: compForm.federationOrMeet.trim() || 'Meet',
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
    <div className="space-y-5">
      <PageHeader title={t('progress.title')} />

      {/* Date Range Filter */}
      <ChipRow>
        {(
          [
            { key: '30d', label: t('progress.range30d') },
            { key: '90d', label: t('progress.range90d') },
            { key: '180d', label: t('progress.range180d') },
            { key: 'all', label: t('progress.rangeAll') },
          ] as const
        ).map((r) => (
          <Chip
            key={r.key}
            selected={dateRange === r.key}
            onClick={() => setDateRange(r.key)}
          >
            {r.label}
          </Chip>
        ))}
      </ChipRow>

      {/* Section Switcher */}
      <ChipRow>
        {(
          [
            { id: 'powerlifting', label: t('progress.tabStrength') },
            { id: 'strength', label: t('progress.tabVolume') },
            { id: 'body', label: t('progress.tabBody') },
            { id: 'running', label: t('progress.tabRunning') },
          ] as const
        ).map((tab) => (
          <Chip
            key={tab.id}
            selected={subTab === tab.id}
            onClick={() => setSubTab(tab.id)}
          >
            {tab.label}
          </Chip>
        ))}
      </ChipRow>

      {/* ==================== 1. STRENGTH / POWERLIFTING ==================== */}
      {subTab === 'powerlifting' && (
        <div className="space-y-4">
          <Card className="space-y-4 border-brand/25 p-4 sm:p-5">
            <div className="rounded-control bg-brand p-4 text-brand-on">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold opacity-90">
                    <Award className="h-4 w-4" aria-hidden />
                    {t('progress.estimatedTotal')}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <span className="text-3xl font-bold tabular-nums nowrap-unit">
                      {big3Summary.estimatedTotalKg !== null
                        ? `${
                            showTotalBarLoad
                              ? big3Summary.estimatedTotalKg
                              : Math.max(
                                  0,
                                  Math.round(
                                    (big3Summary.estimatedTotalKg -
                                      settings.barbellWeightKg * 3) *
                                      10
                                  ) / 10
                                )
                          } ${t('unit.kg')}`
                        : '—'}
                    </span>
                    {big3Summary.relativeStrengthRatio !== null && (
                      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold">
                        {t('progress.bwRatio', { n: big3Summary.relativeStrengthRatio })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="w-full sm:w-auto">
              <Segmented
                label={t('progress.weightDisplay')}
                value={showTotalBarLoad ? 'total' : 'plates'}
                onChange={(v) => setShowTotalBarLoad(v === 'total')}
                options={[
                  { value: 'plates', label: t('progress.platesOnly') },
                  { value: 'total', label: t('progress.totalLoad') },
                ]}
              />
            </div>

            <InfoTip label={t('progress.how1rm')}>
              {t('progress.how1rmBody', { bar: settings.barbellWeightKg })}
            </InfoTip>

            {/* Squat, Bench Press, Deadlift Cards */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {(
                [
                  {
                    key: 'squat',
                    title: lang === 'th' ? 'สควอท' : 'Squat',
                    data: big3Summary.squat,
                  },
                  {
                    key: 'bench',
                    title: lang === 'th' ? 'เบนช์เพรส' : 'Bench Press',
                    data: big3Summary.bench,
                  },
                  {
                    key: 'deadlift',
                    title: lang === 'th' ? 'เดดลิฟท์' : 'Deadlift',
                    data: big3Summary.deadlift,
                  },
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
                  <Card key={key} inset className="space-y-2.5 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold">{title}</span>
                      <span className="text-[11px] text-ink-3">
                        {showTotalBarLoad
                          ? t('progress.totalLoad')
                          : t('progress.platesOnly')}
                      </span>
                    </div>

                    <div>
                      <div className="text-ink-2">{t('progress.personalBest')}</div>
                      {data.bestTrainingWeightKg !== null ? (
                        <div className="mt-0.5 text-sm font-bold text-success tabular-nums nowrap-unit">
                          {showTotalBarLoad
                            ? `${data.bestTrainingTotalLoadKg} ${t('unit.kg')}`
                            : `${data.bestTrainingWeightKg} ${t('unit.kg')}`}{' '}
                          × {data.bestTrainingRepsAtWeight}
                        </div>
                      ) : (
                        <div className="mt-0.5 text-ink-3">{t('home.noPrYet')}</div>
                      )}
                    </div>

                    <div className="border-t border-line pt-2">
                      <div className="text-ink-2">{t('progress.estimated1rm')}</div>
                      {data.bestEstimated1RmKg !== null ? (
                        <div className="mt-0.5 text-sm font-bold tabular-nums nowrap-unit">
                          {showTotalBarLoad
                            ? `${data.bestEstimated1RmKg} ${t('unit.kg')}`
                            : `${e1rmPlates} ${t('unit.kg')}`}
                        </div>
                      ) : (
                        <div className="mt-0.5 text-ink-3">—</div>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-line pt-2">
                      <span className="text-ink-2">{t('progress.tested1rm')}</span>
                      <span className="font-semibold tabular-nums nowrap-unit">
                        {data.actualTested1RmPlatesKg !== null
                          ? `${
                              showTotalBarLoad
                                ? data.actualTested1RmTotalKg
                                : data.actualTested1RmPlatesKg
                            } ${t('unit.kg')}`
                          : t('progress.notTested')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-ink-2">{t('progress.officialMeet')}</span>
                      <span className="font-semibold tabular-nums nowrap-unit">
                        {officialComp
                          ? `${officialComp.totalBarbellWeightKg} ${t('unit.kg')}`
                          : t('common.none')}
                      </span>
                    </div>
                  </Card>
                );
              })}
            </div>
          </Card>

          {/* Big 3 Estimated 1RM Trend Chart */}
          <Card className="space-y-3 p-4">
            <h3 className="text-sm font-semibold">{t('progress.big3Trend')}</h3>
            {big3TrendData.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="h-5 w-5" />}
                title={t('progress.emptyTitle')}
                body={t('progress.emptyBody')}
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={big3TrendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--ink-2)' }}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="squatE1rm"
                      name="Squat (kg)"
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="benchE1rm"
                      name="Bench (kg)"
                      stroke="#f59e0b"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="deadliftE1rm"
                      name="Deadlift (kg)"
                      stroke="#16a34a"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          {/* Official Meet Records */}
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{t('progress.officialMeet')}</h3>
              <Button
                size="sm"
                variant="secondary"
                icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
                onClick={() => setCompModalOpen(true)}
              >
                {t('progress.logMeet')}
              </Button>
            </div>
            {competitionRecords.length === 0 ? (
              <p className="text-xs text-ink-3">{t('common.none')}</p>
            ) : (
              <ListGroup>
                {competitionRecords.map((cr) => (
                  <ListRow
                    key={cr.id}
                    title={`${cr.lift.toUpperCase()} · ${cr.totalBarbellWeightKg} ${t('unit.kg')}`}
                    subtitle={`${cr.federationOrMeet} · ${cr.date}`}
                    trailing={
                      <button
                        type="button"
                        aria-label={t('common.delete')}
                        onClick={() => db.competitionRecords.delete(cr.id)}
                        className="p-2 text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    }
                  />
                ))}
              </ListGroup>
            )}
          </Card>

          {/* Nov 19 Baseline (Expandable, keeps view clean) */}
          {baselineAssessment && (
            <Card className="p-4">
              <InfoTip label={t('progress.baselineNov19')}>
                <div className="space-y-2.5 pt-1 text-xs">
                  <p>{t('progress.baselineNote')}</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {baselineAssessment.exercises.map((ex) => (
                      <div key={ex.id} className="rounded-lg bg-surface p-2.5">
                        <div className="font-semibold">{ex.exerciseNameSnapshot}</div>
                        {ex.sets.map((s) => (
                          <div
                            key={s.id}
                            className="mt-1 flex items-center justify-between gap-2 tabular-nums"
                          >
                            <span className="nowrap-unit">
                              {s.weightKg} {t('unit.kg')} × {s.reps}
                            </span>
                            <StatusBadge
                              tone={
                                s.formQuality === 'good'
                                  ? 'success'
                                  : s.formQuality === 'poor'
                                    ? 'danger'
                                    : 'warn'
                              }
                            >
                              {t(`workout.form.${s.formQuality ?? 'acceptable'}`)}
                            </StatusBadge>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </InfoTip>
            </Card>
          )}

          {/* Technique Guide (Expandable) */}
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-brand-ink" aria-hidden />
                <h3 className="text-sm font-semibold">{t('progress.techniqueGuide')}</h3>
              </div>
              <ChipRow>
                {(['squat', 'bench', 'deadlift'] as const).map((lift) => (
                  <Chip
                    key={lift}
                    selected={activeGuideLift === lift}
                    onClick={() => setActiveGuideLift(lift)}
                  >
                    {lift.charAt(0).toUpperCase() + lift.slice(1)}
                  </Chip>
                ))}
              </ChipRow>
            </div>

            <InfoTip label={activeTechniqueGuide.title}>
              <div className="space-y-2.5 pt-1 text-xs">
                <Notice tone="success">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {activeTechniqueGuide.safetyRule}
                  </span>
                </Notice>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {activeTechniqueGuide.topics.map((topic) => (
                    <div key={topic.title} className="rounded-lg bg-surface p-2.5">
                      <div className="font-semibold text-ink">{topic.title}</div>
                      <p className="mt-0.5 text-ink-2">{topic.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </InfoTip>
          </Card>
        </div>
      )}

      {/* ==================== 2. VOLUME & EXERCISES ==================== */}
      {subTab === 'strength' && (
        <div className="space-y-4">
          <Card className="space-y-3 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-sm font-semibold">{t('progress.exerciseProgress')}</h3>
              <Select
                aria-label={t('progress.exerciseProgress')}
                value={selectedExerciseId}
                onChange={(e) => setSelectedExerciseId(e.target.value)}
                className="sm:max-w-xs"
              >
                {exercises
                  .filter((e) => e.weightConvention !== 'cardio' && !e.isArchived)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {localName(e, lang)}
                    </option>
                  ))}
              </Select>
            </div>

            {exerciseProgressionSeries.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="h-5 w-5" />}
                title={t('progress.emptyTitle')}
                body={t('progress.emptyBody')}
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={exerciseProgressionSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--ink-2)' }}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="topWeightKg"
                      name={`${t('progress.personalBest')} (${t('unit.kg')})`}
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="estimated1RmKg"
                      name={`${t('progress.estimated1rm')} (${t('unit.kg')})`}
                      stroke="#16a34a"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="space-y-3 p-4">
              <h3 className="text-sm font-semibold">{t('progress.weeklyVolume')}</h3>
              {weeklyVolumeAndFrequency.length === 0 ? (
                <EmptyState title={t('progress.emptyTitle')} body={t('progress.emptyBody')} />
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weeklyVolumeAndFrequency}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                      <YAxis tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar
                        dataKey="volumeKg"
                        name={`${t('summary.volume')} (${t('unit.kg')})`}
                        fill="#3b82f6"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="space-y-3 p-4">
              <h3 className="text-sm font-semibold">{t('progress.weeklyWorkouts')}</h3>
              {weeklyVolumeAndFrequency.length === 0 ? (
                <EmptyState title={t('progress.emptyTitle')} body={t('progress.emptyBody')} />
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weeklyVolumeAndFrequency}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: 'var(--ink-2)' }}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar
                        dataKey="sessions"
                        name={t('progress.weeklyWorkouts')}
                        fill="#16a34a"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <Section title={t('progress.allPersonalBests')}>
            {allExercisePrs.length === 0 ? (
              <Card>
                <EmptyState title={t('progress.emptyTitle')} body={t('progress.emptyBody')} />
              </Card>
            ) : (
              <ListGroup>
                {allExercisePrs.map((pr) => (
                  <ListRow
                    key={pr.exerciseId}
                    title={pr.exerciseName}
                    subtitle={t(`conv.${pr.convention}.short`)}
                    trailing={
                      <div className="text-right tabular-nums">
                        {pr.bestTrainingWeightKg !== null ? (
                          <div className="font-bold text-success nowrap-unit">
                            {pr.bestTrainingWeightKg} {t('unit.kg')} ×{' '}
                            {pr.bestTrainingRepsAtWeight}
                          </div>
                        ) : (
                          <div className="text-xs text-ink-3">
                            {t('home.nov19Baseline')}
                          </div>
                        )}
                        {pr.bestEstimated1RmKg !== null && (
                          <div className="text-xs text-ink-3 nowrap-unit">
                            {t('progress.estimated1rm')}: {pr.bestEstimated1RmKg}{' '}
                            {t('unit.kg')}
                            {pr.convention === 'barbell'
                              ? ` (${t('progress.totalLoad')})`
                              : ''}
                          </div>
                        )}
                      </div>
                    }
                  />
                ))}
              </ListGroup>
            )}
          </Section>
        </div>
      )}

      {/* ==================== 3. BODY & RECOVERY ==================== */}
      {subTab === 'body' && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <Stat
              label={t('home.bodyWeight')}
              value={latestBodyWeightKg}
              unit={t('unit.kg')}
              hint={t('home.goal', { n: profile.longTermGoalWeightKg })}
            />
            <Button
              size="sm"
              variant="primary"
              icon={<Scale className="h-4 w-4" aria-hidden />}
              onClick={() => setIsBodyRecoveryModalOpen(true)}
            >
              {t('home.checkInShort')}
            </Button>
          </Card>

          <Card className="space-y-3 p-4">
            <h3 className="text-sm font-semibold">{t('progress.bodyWeightTrend')}</h3>
            {bodySeries.filter((b) => typeof b.weightKg === 'number').length === 0 ? (
              <EmptyState title={t('progress.emptyTitle')} body={t('progress.emptyBody')} />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={bodySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--ink-2)' }}
                      domain={[
                        (min: number) => Math.floor(Math.min(min, 68)),
                        (max: number) =>
                          Math.ceil(Math.max(max, profile.longTermGoalWeightKg + 1)),
                      ]}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <ReferenceLine
                      y={profile.longTermGoalWeightKg}
                      stroke="var(--ink-3)"
                      strokeDasharray="4 4"
                    />
                    <Line
                      type="monotone"
                      dataKey="weightKg"
                      name={`${t('home.bodyWeight')} (${t('unit.kg')})`}
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="rollingAvgKg"
                      name="7-day avg"
                      stroke="#16a34a"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={false}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="space-y-2 p-4">
            <h3 className="text-sm font-semibold">{t('progress.bodyComp')}</h3>
            <p className="text-xs text-ink-2">{t('progress.bodyCompNote')}</p>
            {bodySeries.filter(
              (b) =>
                typeof b.bodyFatPercentage === 'number' ||
                typeof b.skeletalMuscleMassKg === 'number'
            ).length === 0 ? (
              <EmptyState title={t('progress.emptyTitle')} body={t('progress.emptyBody')} />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={bodySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--ink-2)' }}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="skeletalMuscleMassKg"
                      name="Muscle (kg)"
                      stroke="#16a34a"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="bodyFatPercentage"
                      name="Body fat (%)"
                      stroke="#f59e0b"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          {/* Recovery Check-ins Summary */}
          <Card className="space-y-3 p-4">
            <h3 className="text-sm font-semibold">{t('progress.recoverySummary')}</h3>
            {recoveryLogs.length === 0 ? (
              <EmptyState
                icon={<HeartPulse className="h-5 w-5" />}
                title={t('progress.recoveryEmptyTitle')}
                body={t('progress.recoveryEmptyBody')}
                action={
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => setIsBodyRecoveryModalOpen(true)}
                  >
                    {t('home.checkInShort')}
                  </Button>
                }
              />
            ) : (
              <ListGroup>
                {recoveryLogs.slice(0, 7).map((r) => (
                  <ListRow
                    key={r.id}
                    title={r.date}
                    subtitle={[
                      r.sleepHours !== undefined ? `${r.sleepHours}h` : null,
                      r.energyLevel !== undefined
                        ? `${t('checkin.energy')} ${r.energyLevel}/5`
                        : null,
                      r.muscleSoreness !== undefined
                        ? `${t('checkin.soreness')} ${r.muscleSoreness}/5`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    trailing={
                      r.painReports.length > 0 ? (
                        <StatusBadge tone="danger">
                          {r.painReports.map((p) => p.area).join(', ')}
                        </StatusBadge>
                      ) : undefined
                    }
                  />
                ))}
              </ListGroup>
            )}
          </Card>
        </div>
      )}

      {/* ==================== 4. RUNNING ==================== */}
      {subTab === 'running' && (
        <div className="space-y-4">
          {runningSeries.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Footprints className="h-5 w-5" />}
                title={t('progress.runningEmptyTitle')}
                body={t('progress.runningEmptyBody')}
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card className="space-y-3 p-4">
                <h3 className="text-sm font-semibold">{t('progress.runDuration')}</h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={runningSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                      <YAxis tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Line
                        type="monotone"
                        dataKey="durationMin"
                        name={t('progress.runDuration')}
                        stroke="#3b82f6"
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                        connectNulls
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="space-y-3 p-4">
                <h3 className="text-sm font-semibold">{t('progress.runPace')}</h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={runningSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-2)' }} />
                      <YAxis
                        tick={{ fontSize: 11, fill: 'var(--ink-2)' }}
                        domain={['auto', 'auto']}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Line
                        type="monotone"
                        dataKey="paceMinPerKm"
                        name={t('progress.runPace')}
                        stroke="#16a34a"
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                        connectNulls
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* Log Official Meet Result Sheet */}
      <Sheet
        open={compModalOpen}
        onClose={() => setCompModalOpen(false)}
        title={t('progress.logMeet')}
        size="sm"
      >
        <form onSubmit={handleAddCompetitionRecord} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('progress.officialMeet')}>
              <Select
                value={compForm.lift}
                onChange={(e) =>
                  setCompForm({
                    ...compForm,
                    lift: e.target.value as 'squat' | 'bench' | 'deadlift',
                  })
                }
              >
                <option value="squat">Squat</option>
                <option value="bench">Bench Press</option>
                <option value="deadlift">Deadlift</option>
              </Select>
            </Field>
            <Field label={t('history.date')}>
              <Input
                type="date"
                value={compForm.date}
                onChange={(e) => setCompForm({ ...compForm, date: e.target.value })}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label={`${t('progress.meetTotal')} *`}>
              <Input
                type="number"
                required
                min={20}
                step="0.5"
                value={compForm.totalBarbellWeightKg}
                onChange={(e) =>
                  setCompForm({ ...compForm, totalBarbellWeightKg: e.target.value })
                }
              />
            </Field>
            <Field label={t('progress.meetBw')}>
              <Input
                type="number"
                min={30}
                step="0.1"
                value={compForm.bodyWeightKg}
                onChange={(e) =>
                  setCompForm({ ...compForm, bodyWeightKg: e.target.value })
                }
              />
            </Field>
          </div>

          <Field label={t('progress.meetName')}>
            <Input
              type="text"
              value={compForm.federationOrMeet}
              onChange={(e) =>
                setCompForm({ ...compForm, federationOrMeet: e.target.value })
              }
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCompModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary">
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Sheet>
    </div>
  );
}
