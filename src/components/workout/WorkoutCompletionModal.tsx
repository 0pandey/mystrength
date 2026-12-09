import React, { useMemo, useState } from 'react';
import { Award, Check, CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import {
  calculateWorkoutWorkingVolumeKg,
  isTechnicallyValidSetForPr,
} from '../../services/weightCalculations';
import { formatDurationClock } from '../../utils/dates';
import {
  Button,
  Card,
  InfoTip,
  Section,
  Sheet,
  Stat,
  StatusBadge,
} from '../ui';

export function WorkoutCompletionModal() {
  const {
    completedSummaryModal,
    setCompletedSummaryModal,
    latestBodyWeightKg,
    workouts,
    applyRecommendation,
    acceptAllSuitableRecommendations,
  } = useApp();
  const { t } = useT();
  const [decidedIds, setDecidedIds] = useState<Record<string, string>>({});

  const record = completedSummaryModal?.record ?? null;
  const recommendations = completedSummaryModal?.recommendations ?? [];

  // Genuine personal bests achieved in this session compared to prior valid workouts
  const earnedPrs = useMemo(() => {
    if (!record || record.status === 'skipped') return [];
    const prior = workouts.filter(
      (w) =>
        w.id !== record.id &&
        w.kind !== 'baseline_assessment' &&
        w.status !== 'skipped'
    );
    const priorBest = new Map<string, number>();
    for (const w of prior) {
      for (const ex of w.exercises) {
        if (ex.skipped) continue;
        for (const s of ex.sets) {
          if (!isTechnicallyValidSetForPr(s) || s.weightKg <= 0) continue;
          const score = s.weightKg * (1 + s.reps / 30);
          if (score > (priorBest.get(ex.exerciseId) ?? -1)) {
            priorBest.set(ex.exerciseId, score);
          }
        }
      }
    }

    const hits: { name: string; weightKg: number; reps: number }[] = [];
    for (const ex of record.exercises) {
      if (ex.skipped) continue;
      let bestSetScore = -1;
      let bestSet: { weightKg: number; reps: number } | null = null;
      for (const s of ex.sets) {
        if (!isTechnicallyValidSetForPr(s) || s.weightKg <= 0) continue;
        const score = s.weightKg * (1 + s.reps / 30);
        if (score > (priorBest.get(ex.exerciseId) ?? -1) && score > bestSetScore) {
          bestSetScore = score;
          bestSet = { weightKg: s.weightKg, reps: s.reps };
        }
      }
      if (bestSet) {
        hits.push({
          name: ex.exerciseNameSnapshot,
          weightKg: bestSet.weightKg,
          reps: bestSet.reps,
        });
      }
    }
    return hits;
  }, [record, workouts]);

  if (!completedSummaryModal || !record) return null;

  const isComplete = record.status === 'completed';
  const completedSets = record.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
    0
  );
  const volumeKg = calculateWorkoutWorkingVolumeKg(record, latestBodyWeightKg);

  const actionableRecs = recommendations.filter(
    (r) =>
      (r.action === 'increase' || r.action === 'decrease' || r.suggestedTargetReps) &&
      !decidedIds[r.exerciseId]
  );

  const close = () => {
    setDecidedIds({});
    setCompletedSummaryModal(null);
  };

  return (
    <Sheet
      open={Boolean(completedSummaryModal)}
      onClose={close}
      title={isComplete ? t('summary.complete') : t('summary.saved')}
      footer={
        <Button variant="primary" size="lg" block onClick={close}>
          {t('common.done')}
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              tone={isComplete ? 'success' : 'brand'}
              icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
            >
              {isComplete ? t('summary.complete') : t('summary.saved')}
            </StatusBadge>
            <span className="text-xs text-ink-2 tabular-nums">{record.date}</span>
          </div>
          <p className="text-base font-semibold">{record.routineNameSnapshot}</p>
          {!isComplete && (
            <p className="text-sm text-ink-2">{t('summary.partialNote')}</p>
          )}
        </div>

        <Card inset className="grid grid-cols-3 gap-3 p-3.5">
          <Stat
            label={t('summary.duration')}
            value={formatDurationClock(record.durationSeconds)}
          />
          <Stat
            label={
              record.workoutType === 'running'
                ? t('summary.distance')
                : t('summary.setsCompleted')
            }
            value={
              record.workoutType === 'running'
                ? record.running?.actualDistanceKm ?? 0
                : completedSets
            }
            unit={record.workoutType === 'running' ? t('unit.km') : undefined}
          />
          <Stat
            label={t('summary.volume')}
            value={volumeKg > 0 ? volumeKg.toLocaleString() : '—'}
            unit={volumeKg > 0 ? t('unit.kg') : undefined}
          />
        </Card>

        {earnedPrs.length > 0 && (
          <Card className="space-y-2 border-success/40 p-3.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-success">
              <Award className="h-4 w-4" aria-hidden />
              {t('summary.newPr')}
            </div>
            <div className="space-y-1 text-sm tabular-nums">
              {earnedPrs.map((pr) => (
                <div key={pr.name} className="flex items-center justify-between gap-2">
                  <span className="font-medium">{pr.name}</span>
                  <span className="font-bold nowrap-unit">
                    {pr.weightKg} {t('unit.kg')} × {pr.reps}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}

        {recommendations.length > 0 && (
          <Section
            title={t('summary.nextWorkout')}
            action={
              actionableRecs.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await acceptAllSuitableRecommendations(actionableRecs);
                    const nextMap = { ...decidedIds };
                    for (const r of actionableRecs) nextMap[r.exerciseId] = 'accepted';
                    setDecidedIds(nextMap);
                  }}
                >
                  {t('home.acceptAll', { n: actionableRecs.length })}
                </Button>
              )
            }
          >
            <p className="text-xs text-ink-2">{t('summary.nextHint')}</p>
            <div className="space-y-2.5">
              {recommendations.map((rec) => {
                const status = decidedIds[rec.exerciseId];
                const changed = rec.suggestedWeightKg !== rec.currentTargetWeightKg;
                return (
                  <Card key={rec.exerciseId} inset className="space-y-2 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{rec.exerciseName}</span>
                      <StatusBadge
                        tone={
                          rec.action === 'increase'
                            ? 'success'
                            : rec.action === 'decrease'
                              ? 'danger'
                              : 'neutral'
                        }
                        icon={
                          rec.action === 'increase' ? (
                            <TrendingUp className="h-3 w-3" aria-hidden />
                          ) : rec.action === 'decrease' ? (
                            <TrendingDown className="h-3 w-3" aria-hidden />
                          ) : undefined
                        }
                      >
                        <span className="tabular-nums nowrap-unit">
                          {rec.previousWeightKg ?? rec.currentTargetWeightKg} →{' '}
                          {rec.suggestedWeightKg} {t('unit.kg')}
                        </span>
                      </StatusBadge>
                    </div>

                    <InfoTip label={t('workout.whyWeight')}>{rec.reason}</InfoTip>

                    {status ? (
                      <div className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                        <Check className="h-3.5 w-3.5" aria-hidden />
                        {status === 'accepted'
                          ? t('summary.updatedTo', { n: rec.suggestedWeightKg })
                          : t('summary.keptAt', { n: rec.currentTargetWeightKg })}
                      </div>
                    ) : (
                      changed && (
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={async () => {
                              await applyRecommendation(rec, 'accepted');
                              setDecidedIds({
                                ...decidedIds,
                                [rec.exerciseId]: 'accepted',
                              });
                            }}
                          >
                            {t('summary.acceptWeight', { n: rec.suggestedWeightKg })}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              await applyRecommendation(rec, 'rejected');
                              setDecidedIds({
                                ...decidedIds,
                                [rec.exerciseId]: 'rejected',
                              });
                            }}
                          >
                            {t('summary.keepWeight', { n: rec.currentTargetWeightKg })}
                          </Button>
                        </div>
                      )
                    )}
                  </Card>
                );
              })}
            </div>
          </Section>
        )}
      </div>
    </Sheet>
  );
}
