import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  History,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { FormQuality, RirValue, WorkoutRecord } from '../../types';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import { useT } from '../../i18n';
import {
  calculateTotalBarbellLoadKg,
  calculateWorkoutWorkingVolumeKg,
} from '../../services/weightCalculations';
import { makeId } from '../../services/workoutWorkflow';
import {
  formatDurationClock,
  formatHumanDate,
  formatPaceMinPerKm,
  getDayOfWeekIndex,
  parseLocalIsoDate,
  toLocalIsoDate,
} from '../../utils/dates';
import {
  Button,
  Card,
  Chip,
  ChipRow,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  PageHeader,
  SearchField,
  Segmented,
  Select,
  Sheet,
  StatusBadge,
  Textarea,
} from '../ui';

type StatusFilter = 'all_training' | 'completed' | 'partial' | 'skipped' | 'assessment';

export function HistoryScreen() {
  const { workouts, latestBodyWeightKg, setActiveTab } = useApp();
  const { t, lang } = useT();

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all_training');
  const [exerciseFilterId, setExerciseFilterId] = useState<string>('ALL');
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);
  const [calendarMonthDate, setCalendarMonthDate] = useState<Date>(() => new Date());

  const [viewingWorkout, setViewingWorkout] = useState<WorkoutRecord | null>(null);
  const [editingDraft, setEditingDraft] = useState<WorkoutRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const distinctHistoricalExercises = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of workouts) {
      for (const ex of w.exercises) {
        if (!map.has(ex.exerciseId)) {
          map.set(ex.exerciseId, ex.exerciseNameSnapshot);
        }
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [workouts]);

  const filteredWorkouts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workouts.filter((w) => {
      if (statusFilter === 'assessment') {
        if (w.kind !== 'baseline_assessment') return false;
      } else {
        if (w.kind === 'baseline_assessment') return false;
        if (statusFilter === 'completed' && w.status !== 'completed') return false;
        if (statusFilter === 'partial' && w.status !== 'partial') return false;
        if (statusFilter === 'skipped' && w.status !== 'skipped') return false;
      }

      if (selectedCalendarDate && w.date !== selectedCalendarDate) return false;
      if (
        exerciseFilterId !== 'ALL' &&
        !w.exercises.some((ex) => ex.exerciseId === exerciseFilterId)
      ) {
        return false;
      }

      if (!q) return true;
      return (
        w.routineNameSnapshot.toLowerCase().includes(q) ||
        w.date.includes(q) ||
        (w.notes && w.notes.toLowerCase().includes(q)) ||
        w.exercises.some((ex) => ex.exerciseNameSnapshot.toLowerCase().includes(q))
      );
    });
  }, [workouts, statusFilter, selectedCalendarDate, exerciseFilterId, query]);

  const calendarDays = useMemo(() => {
    const year = calendarMonthDate.getFullYear();
    const month = calendarMonthDate.getMonth();
    const firstOfMonth = new Date(year, month, 1, 12, 0, 0);
    const daysInMonth = new Date(year, month + 1, 0, 12, 0, 0).getDate();
    const startOffset = getDayOfWeekIndex(firstOfMonth);

    const byDate = new Map<string, WorkoutRecord[]>();
    for (const w of workouts) {
      const list = byDate.get(w.date) ?? [];
      list.push(w);
      byDate.set(w.date, list);
    }

    const cells: {
      isoDate: string | null;
      dayNum?: number;
      records: WorkoutRecord[];
    }[] = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ isoDate: null, records: [] });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toLocalIsoDate(new Date(year, month, d, 12, 0, 0));
      cells.push({
        isoDate: iso,
        dayNum: d,
        records: byDate.get(iso) ?? [],
      });
    }
    return cells;
  }, [calendarMonthDate, workouts]);

  const handleSaveEditedWorkout = async () => {
    if (!editingDraft) return;
    const saved: WorkoutRecord = {
      ...editingDraft,
      updatedAt: new Date().toISOString(),
    };
    await db.workouts.put(saved);
    setViewingWorkout(saved);
    setEditingDraft(null);
  };

  const handleDeleteConfirmed = async (id: string) => {
    await db.workouts.delete(id);
    setConfirmDeleteId(null);
    setViewingWorkout(null);
    setEditingDraft(null);
  };

  const hasActiveFilters =
    Boolean(query.trim()) ||
    statusFilter !== 'all_training' ||
    exerciseFilterId !== 'ALL' ||
    Boolean(selectedCalendarDate);

  const clearFilters = () => {
    setQuery('');
    setStatusFilter('all_training');
    setExerciseFilterId('ALL');
    setSelectedCalendarDate(null);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('history.title')}
        action={
          <Segmented
            label={t('history.title')}
            value={viewMode}
            onChange={(m) => {
              setViewMode(m);
              if (m === 'list') setSelectedCalendarDate(null);
            }}
            options={[
              { value: 'list', label: t('history.list') },
              { value: 'calendar', label: t('history.calendar') },
            ]}
          />
        }
      />

      {/* Search & Filters */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t('history.searchPlaceholder')}
            label={t('common.search')}
          />
          <Select
            aria-label={t('history.allExercises')}
            value={exerciseFilterId}
            onChange={(e) => setExerciseFilterId(e.target.value)}
          >
            <option value="ALL">{t('history.allExercises')}</option>
            {distinctHistoricalExercises.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </Select>
        </div>

        <ChipRow>
          {(
            [
              { id: 'all_training', label: t('common.all') },
              { id: 'completed', label: t('status.completed') },
              { id: 'partial', label: t('status.partial') },
              { id: 'skipped', label: t('status.skipped') },
              { id: 'assessment', label: t('status.baseline') },
            ] as const
          ).map((f) => (
            <Chip
              key={f.id}
              selected={statusFilter === f.id}
              onClick={() => setStatusFilter(f.id)}
            >
              {f.label}
            </Chip>
          ))}
        </ChipRow>
      </div>

      {/* Calendar View */}
      {viewMode === 'calendar' && (
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <IconButton
              label={t('common.back')}
              onClick={() =>
                setCalendarMonthDate(
                  new Date(
                    calendarMonthDate.getFullYear(),
                    calendarMonthDate.getMonth() - 1,
                    1
                  )
                )
              }
            >
              <ChevronLeft className="h-4 w-4" />
            </IconButton>
            <div className="text-sm font-bold">
              {calendarMonthDate.toLocaleDateString(
                lang === 'th' ? 'th-TH-u-ca-gregory' : 'en-US',
                { month: 'long', year: 'numeric' }
              )}
            </div>
            <IconButton
              label="Next"
              onClick={() =>
                setCalendarMonthDate(
                  new Date(
                    calendarMonthDate.getFullYear(),
                    calendarMonthDate.getMonth() + 1,
                    1
                  )
                )
              }
            >
              <ChevronRight className="h-4 w-4" />
            </IconButton>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-ink-3">
            {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx}>{t(`dayShort.${idx}`)}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell.isoDate) {
                return <div key={`empty-${idx}`} className="h-11" />;
              }
              const isSelected = selectedCalendarDate === cell.isoDate;
              const hasCompleted = cell.records.some(
                (r) => r.kind !== 'baseline_assessment' && r.status === 'completed'
              );
              const hasPartial = cell.records.some((r) => r.status === 'partial');
              const hasSkipped = cell.records.some((r) => r.status === 'skipped');
              const hasBaseline = cell.records.some(
                (r) => r.kind === 'baseline_assessment'
              );

              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  onClick={() =>
                    setSelectedCalendarDate(isSelected ? null : cell.isoDate)
                  }
                  className={`press flex h-11 flex-col items-center justify-center rounded-control text-xs font-bold tabular-nums ${
                    isSelected
                      ? 'bg-brand text-brand-on'
                      : cell.records.length > 0
                        ? 'bg-surface-2 text-ink'
                        : 'text-ink-2 hover:bg-surface-2/60'
                  }`}
                >
                  <span>{cell.dayNum}</span>
                  <div className="mt-0.5 flex h-1.5 gap-0.5">
                    {hasCompleted && (
                      <span className="h-1.5 w-1.5 rounded-full bg-success" />
                    )}
                    {hasPartial && (
                      <span className="h-1.5 w-1.5 rounded-full bg-warn" />
                    )}
                    {hasSkipped && (
                      <span className="h-1.5 w-1.5 rounded-full bg-danger" />
                    )}
                    {hasBaseline && (
                      <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedCalendarDate && (
            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-ink-2">{selectedCalendarDate}</span>
              <button
                type="button"
                onClick={() => setSelectedCalendarDate(null)}
                className="font-semibold text-brand-ink hover:underline"
              >
                {t('common.clearFilters')}
              </button>
            </div>
          )}
        </Card>
      )}

      {/* Session List OR Contextual Empty States */}
      {filteredWorkouts.length === 0 ? (
        <Card>
          {hasActiveFilters ? (
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title={t('history.noMatchTitle')}
              body={t('history.noMatchBody')}
              action={
                <Button size="sm" variant="secondary" onClick={clearFilters}>
                  {t('common.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<History className="h-5 w-5" />}
              title={t('history.emptyTitle')}
              body={t('history.emptyBody')}
              action={
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setActiveTab('home')}
                >
                  {t('history.goToWorkout')}
                </Button>
              }
            />
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredWorkouts.map((w) => {
            const volume = calculateWorkoutWorkingVolumeKg(w, latestBodyWeightKg);
            const completedSetsCount = w.exercises.reduce(
              (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
              0
            );
            const displayExercises =
              exerciseFilterId === 'ALL'
                ? w.exercises
                : w.exercises.filter((e) => e.exerciseId === exerciseFilterId);

            return (
              <Card
                key={w.id}
                className="press cursor-pointer space-y-3 p-4"
                onClick={() => {
                  setViewingWorkout(w);
                  setEditingDraft(null);
                  setConfirmDeleteId(null);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setViewingWorkout(w);
                    setEditingDraft(null);
                    setConfirmDeleteId(null);
                  }
                }}
              >
                {/* Header & Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold leading-snug">
                      {w.routineNameSnapshot}
                    </h3>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {formatHumanDate(w.date, lang)}
                    </p>
                  </div>
                  <StatusBadge
                    tone={
                      w.kind === 'baseline_assessment'
                        ? 'brand'
                        : w.status === 'completed'
                          ? 'success'
                          : w.status === 'partial'
                            ? 'warn'
                            : 'danger'
                    }
                  >
                    {w.kind === 'baseline_assessment'
                      ? t('status.baseline')
                      : t(`status.${w.status}`)}
                  </StatusBadge>
                </div>

                {/* Metrics Row */}
                {(w.durationSeconds > 0 || completedSetsCount > 0 || volume > 0) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2 tabular-nums">
                    {w.durationSeconds > 0 && (
                      <span className="inline-flex items-center gap-1 nowrap-unit">
                        <Clock className="h-3.5 w-3.5" aria-hidden />
                        {Math.round(w.durationSeconds / 60)} {t('unit.min')}
                      </span>
                    )}
                    {completedSetsCount > 0 && (
                      <span className="nowrap-unit">
                        {t('unit.sets', { n: completedSetsCount })}
                      </span>
                    )}
                    {volume > 0 && (
                      <span className="nowrap-unit">
                        {t('summary.volume')}: {volume.toLocaleString()} {t('unit.kg')}
                      </span>
                    )}
                  </div>
                )}

                {w.running && w.running.completed && (
                  <div className="text-xs font-semibold text-brand-ink tabular-nums nowrap-unit">
                    {w.running.actualDistanceKm} {t('unit.km')}
                    {w.running.durationSeconds
                      ? ` · ${formatDurationClock(w.running.durationSeconds)}`
                      : ''}
                    {w.running.averagePaceSecPerKm
                      ? ` · ${formatPaceMinPerKm(w.running.averagePaceSecPerKm)}`
                      : ''}
                  </div>
                )}

                {/* Exercise Breakdown */}
                {displayExercises.length > 0 && (
                  <div className="space-y-1 border-t border-line pt-2.5 text-xs">
                    {displayExercises.map((ex) => {
                      const doneSets = ex.sets.filter((s) => s.completed);
                      return (
                        <div
                          key={ex.id}
                          className="flex items-baseline justify-between gap-3"
                        >
                          <span className="min-w-0 font-medium text-ink">
                            {ex.exerciseNameSnapshot}
                          </span>
                          <span className="shrink-0 text-ink-2 tabular-nums">
                            {ex.skipped
                              ? t('status.skipped')
                              : doneSets.length === 0
                                ? t('history.notPerformed')
                                : doneSets
                                    .map((s) => `${s.weightKg}×${s.reps}`)
                                    .join(', ')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Session Detail & Edit Sheet */}
      <Sheet
        open={Boolean(viewingWorkout)}
        onClose={() => {
          setViewingWorkout(null);
          setEditingDraft(null);
          setConfirmDeleteId(null);
        }}
        title={
          editingDraft
            ? `${t('history.editWorkout')}: ${editingDraft.routineNameSnapshot}`
            : viewingWorkout?.routineNameSnapshot ?? ''
        }
        size="lg"
        headerAction={
          viewingWorkout &&
          !editingDraft && (
            <Button
              size="sm"
              variant="primary"
              icon={<Edit3 className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => setEditingDraft(structuredClone(viewingWorkout))}
            >
              {t('common.edit')}
            </Button>
          )
        }
        footer={
          viewingWorkout && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              {editingDraft ? (
                <>
                  <Button variant="secondary" onClick={() => setEditingDraft(null)}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    variant="success"
                    icon={<Check className="h-4 w-4" aria-hidden />}
                    onClick={handleSaveEditedWorkout}
                  >
                    {t('history.saveChanges')}
                  </Button>
                </>
              ) : (
                <>
                  {viewingWorkout.kind !== 'baseline_assessment' ? (
                    <Button
                      size="sm"
                      variant="danger"
                      icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
                      onClick={() => setConfirmDeleteId(viewingWorkout.id)}
                    >
                      {t('history.deleteWorkout')}
                    </Button>
                  ) : (
                    <span className="text-xs text-ink-3">{t('status.baseline')}</span>
                  )}
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setViewingWorkout(null);
                      setEditingDraft(null);
                    }}
                  >
                    {t('common.close')}
                  </Button>
                </>
              )}
            </div>
          )
        }
      >
        {viewingWorkout && (
          <div className="space-y-4">
            {editingDraft ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label={t('history.workoutTitle')}>
                    <Input
                      type="text"
                      value={editingDraft.routineNameSnapshot}
                      onChange={(e) =>
                        setEditingDraft({
                          ...editingDraft,
                          routineNameSnapshot: e.target.value,
                        })
                      }
                    />
                  </Field>
                  <Field label={t('history.date')}>
                    <Input
                      type="date"
                      value={editingDraft.date}
                      onChange={(e) => {
                        const d = e.target.value;
                        const parsed = parseLocalIsoDate(d);
                        setEditingDraft({
                          ...editingDraft,
                          date: d,
                          startedAt: parsed.toISOString(),
                        });
                      }}
                    />
                  </Field>
                </div>

                {editingDraft.exercises.map((ex, exIdx) => (
                  <Card key={ex.id} inset className="space-y-3 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold">{ex.exerciseNameSnapshot}</div>
                        <div className="text-xs text-ink-2">
                          {t(`conv.${ex.weightConventionSnapshot}.short`)}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
                        onClick={() => {
                          const nextExs = editingDraft.exercises.map((item, i) =>
                            i === exIdx
                              ? {
                                  ...item,
                                  sets: [
                                    ...item.sets,
                                    {
                                      id: makeId('set'),
                                      setNumber: item.sets.length + 1,
                                      classification: 'working' as const,
                                      weightKg:
                                        item.sets[item.sets.length - 1]?.weightKg ?? 0,
                                      reps: item.sets[item.sets.length - 1]?.reps ?? 5,
                                      formQuality: 'good' as const,
                                      rir: '2' as const,
                                      completed: true,
                                    },
                                  ],
                                }
                              : item
                          );
                          setEditingDraft({ ...editingDraft, exercises: nextExs });
                        }}
                      >
                        {t('workout.addSet')}
                      </Button>
                    </div>

                    <div className="space-y-2.5">
                      {ex.sets.map((st, sIdx) => (
                        <div
                          key={st.id}
                          className="space-y-2 rounded-control border border-line bg-surface p-2.5"
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-ink-2">
                            <span>
                              {t('workout.set')} #{sIdx + 1}
                            </span>
                            {ex.sets.length > 1 && (
                              <button
                                type="button"
                                aria-label={t('workout.removeSet')}
                                onClick={() => {
                                  const nextExs = editingDraft.exercises.map((item, i) =>
                                    i === exIdx
                                      ? {
                                          ...item,
                                          sets: item.sets.filter((_, j) => j !== sIdx),
                                        }
                                      : item
                                  );
                                  setEditingDraft({ ...editingDraft, exercises: nextExs });
                                }}
                                className="text-danger"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <Field label={t(`conv.${ex.weightConventionSnapshot}`)}>
                              <Input
                                type="number"
                                min={0}
                                step="0.25"
                                value={st.weightKg}
                                onChange={(e) => {
                                  const w = Math.max(0, Number(e.target.value) || 0);
                                  const nextExs = editingDraft.exercises.map((item, i) =>
                                    i === exIdx
                                      ? {
                                          ...item,
                                          sets: item.sets.map((s, j) =>
                                            j === sIdx ? { ...s, weightKg: w } : s
                                          ),
                                        }
                                      : item
                                  );
                                  setEditingDraft({ ...editingDraft, exercises: nextExs });
                                }}
                              />
                            </Field>
                            <Field label={t('workout.reps')}>
                              <Input
                                type="number"
                                min={0}
                                value={st.reps}
                                onChange={(e) => {
                                  const r = Math.max(0, parseInt(e.target.value, 10) || 0);
                                  const nextExs = editingDraft.exercises.map((item, i) =>
                                    i === exIdx
                                      ? {
                                          ...item,
                                          sets: item.sets.map((s, j) =>
                                            j === sIdx ? { ...s, reps: r } : s
                                          ),
                                        }
                                      : item
                                  );
                                  setEditingDraft({ ...editingDraft, exercises: nextExs });
                                }}
                              />
                            </Field>
                            <Field label={t('workout.form')}>
                              <Select
                                value={st.formQuality ?? ''}
                                onChange={(e) => {
                                  const fq = (e.target.value || undefined) as
                                    | FormQuality
                                    | undefined;
                                  const nextExs = editingDraft.exercises.map((item, i) =>
                                    i === exIdx
                                      ? {
                                          ...item,
                                          sets: item.sets.map((s, j) =>
                                            j === sIdx ? { ...s, formQuality: fq } : s
                                          ),
                                        }
                                      : item
                                  );
                                  setEditingDraft({ ...editingDraft, exercises: nextExs });
                                }}
                              >
                                <option value="">—</option>
                                <option value="good">{t('workout.form.good')}</option>
                                <option value="acceptable">
                                  {t('workout.form.acceptable')}
                                </option>
                                <option value="poor">{t('workout.form.poor')}</option>
                              </Select>
                            </Field>
                            <Field label="RIR">
                              <Select
                                value={st.rir ?? 'unknown'}
                                onChange={(e) => {
                                  const rir = e.target.value as RirValue;
                                  const nextExs = editingDraft.exercises.map((item, i) =>
                                    i === exIdx
                                      ? {
                                          ...item,
                                          sets: item.sets.map((s, j) =>
                                            j === sIdx ? { ...s, rir } : s
                                          ),
                                        }
                                      : item
                                  );
                                  setEditingDraft({ ...editingDraft, exercises: nextExs });
                                }}
                              >
                                <option value="unknown">?</option>
                                <option value="0">0</option>
                                <option value="1">1</option>
                                <option value="2">2</option>
                                <option value="3">3</option>
                                <option value="4">4</option>
                                <option value="5+">5+</option>
                              </Select>
                            </Field>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                ))}

                <Field label={t('common.notes')}>
                  <Textarea
                    rows={2}
                    value={editingDraft.notes ?? ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, notes: e.target.value })
                    }
                  />
                </Field>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="text-xs text-ink-2">
                  {formatHumanDate(viewingWorkout.date, lang)}
                </div>
                {viewingWorkout.notes && (
                  <Card inset className="p-3 text-sm text-ink-2">
                    {viewingWorkout.notes}
                  </Card>
                )}

                {viewingWorkout.exercises.map((ex) => {
                  const done = ex.sets.filter((s) => s.completed);
                  return (
                    <Card key={ex.id} inset className="space-y-2 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold">{ex.exerciseNameSnapshot}</div>
                          <div className="text-xs text-ink-2">
                            {t(`conv.${ex.weightConventionSnapshot}.short`)}
                          </div>
                        </div>
                        {ex.painReported && (
                          <StatusBadge tone="danger">
                            {t('workout.painReported')}
                          </StatusBadge>
                        )}
                      </div>

                      {ex.skipped ? (
                        <div className="text-xs text-warn">{t('status.skipped')}</div>
                      ) : done.length === 0 ? (
                        <div className="text-xs text-ink-3">
                          {t('history.notPerformed')}
                        </div>
                      ) : (
                        <div className="divide-y divide-line text-xs">
                          {done.map((s) => (
                            <div
                              key={s.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-1.5 tabular-nums"
                            >
                              <div className="nowrap-unit">
                                <span className="mr-2 font-semibold">
                                  {s.classification === 'warmup'
                                    ? t('workout.warmup')
                                    : `${t('workout.set')} ${s.setNumber}`}
                                  :
                                </span>
                                <span className="font-bold">
                                  {s.weightKg} {t('unit.kg')} × {s.reps}
                                </span>
                                {ex.weightConventionSnapshot === 'barbell' && (
                                  <span className="ml-1.5 text-ink-3">
                                    (
                                    {t('conv.totalLoad', {
                                      n: calculateTotalBarbellLoadKg(
                                        s.weightKg,
                                        ex.barbellWeightKgSnapshot
                                      ),
                                    })}
                                    )
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                {s.rir && s.rir !== 'unknown' && (
                                  <StatusBadge>RIR {s.rir}</StatusBadge>
                                )}
                                {s.formQuality && (
                                  <StatusBadge
                                    tone={
                                      s.formQuality === 'good'
                                        ? 'success'
                                        : s.formQuality === 'poor'
                                          ? 'danger'
                                          : 'warn'
                                    }
                                  >
                                    {t(`workout.form.${s.formQuality}`)}
                                  </StatusBadge>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title={t('history.deleteWorkout')}
        body={t('history.deleteConfirm')}
        confirmLabel={t('common.delete')}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => confirmDeleteId && handleDeleteConfirmed(confirmDeleteId)}
      />
    </div>
  );
}
