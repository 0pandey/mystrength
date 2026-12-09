import React, { useState } from 'react';
import { Award, Check, Sparkles, TrendingDown, TrendingUp, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import { calculateWorkoutWorkingVolumeKg } from '../../services/weightCalculations';
import { formatDurationClock } from '../../utils/dates';

export function WorkoutCompletionModal() {
  const {
    completedSummaryModal,
    setCompletedSummaryModal,
    latestBodyWeightKg,
    applyRecommendation,
    acceptAllSuitableRecommendations,
  } = useApp();

  const [decidedIds, setDecidedIds] = useState<Record<string, string>>({});

  if (!completedSummaryModal) return null;

  const { record, recommendations } = completedSummaryModal;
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Workout Completed"
    >
      <motion.div
        initial={{ scale: 0.94, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Celebration Top Banner */}
        <div className="p-5 bg-emerald-600 text-white relative">
          <button
            type="button"
            onClick={() => {
              setDecidedIds({});
              setCompletedSummaryModal(null);
            }}
            className="absolute top-4 right-4 p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white"
            aria-label="Close summary"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-white/20 mb-3">
            <Award className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-xl font-extrabold">
            {record.status === 'completed' ? 'Workout Complete!' : 'Session Saved (Partial)'}
          </h2>
          <p className="text-sm text-emerald-100 mt-0.5">
            {record.routineNameSnapshot} · {record.date}
          </p>

          <div className="grid grid-cols-3 gap-2 mt-4">
            <div className="p-2.5 rounded-xl bg-white/15">
              <div className="text-[11px] text-emerald-100">Duration</div>
              <div className="text-base font-bold tabular-nums">
                {formatDurationClock(record.durationSeconds)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white/15">
              <div className="text-[11px] text-emerald-100">
                {record.workoutType === 'running' ? 'Distance' : 'Completed Sets'}
              </div>
              <div className="text-base font-bold tabular-nums">
                {record.workoutType === 'running'
                  ? `${record.running?.actualDistanceKm ?? 0} km`
                  : completedSets}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white/15">
              <div className="text-[11px] text-emerald-100">True Volume</div>
              <div className="text-base font-bold tabular-nums">
                {volumeKg > 0 ? `${volumeKg.toLocaleString()} kg` : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Next-Session Intelligent Recommendations Review */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {recommendations.length > 0 && (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                  Next-Session Recommendations
                </div>
                {actionableRecs.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await acceptAllSuitableRecommendations(actionableRecs);
                      const nextMap = { ...decidedIds };
                      for (const r of actionableRecs) nextMap[r.exerciseId] = 'accepted';
                      setDecidedIds(nextMap);
                    }}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Accept All ({actionableRecs.length})
                  </button>
                )}
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your program never changes silently. Review and accept any recommended weight updates for next week:
              </p>

              <div className="space-y-2.5">
                {recommendations.map((rec) => {
                  const status = decidedIds[rec.exerciseId];
                  return (
                    <div
                      key={rec.exerciseId}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {rec.exerciseName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold tabular-nums ${
                            rec.action === 'increase'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : rec.action === 'decrease'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {rec.action === 'increase' && <TrendingUp className="w-3 h-3" />}
                          {rec.action === 'decrease' && <TrendingDown className="w-3 h-3" />}
                          {rec.previousWeightKg ?? rec.currentTargetWeightKg} kg →{' '}
                          {rec.suggestedWeightKg} kg
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {rec.reason}
                      </p>

                      {status ? (
                        <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          {status === 'accepted'
                            ? `Updated routine target to ${rec.suggestedWeightKg} kg`
                            : 'Kept current routine weight'}
                        </div>
                      ) : (
                        rec.suggestedWeightKg !== rec.currentTargetWeightKg && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await applyRecommendation(rec, 'accepted');
                                setDecidedIds({
                                  ...decidedIds,
                                  [rec.exerciseId]: 'accepted',
                                });
                              }}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
                            >
                              Accept {rec.suggestedWeightKg} kg
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await applyRecommendation(rec, 'rejected');
                                setDecidedIds({
                                  ...decidedIds,
                                  [rec.exerciseId]: 'rejected',
                                });
                              }}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                            >
                              Keep {rec.currentTargetWeightKg} kg
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setDecidedIds({});
              setCompletedSummaryModal(null);
            }}
            className="w-full py-3 rounded-xl text-sm font-bold bg-slate-900 dark:bg-blue-600 text-white hover:opacity-95"
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
}
