import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FileText,
  List,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { FormQuality, RirValue, WorkoutRecord } from '../../types';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import {
  calculateTotalBarbellLoadKg,
  calculateWorkoutWorkingVolumeKg,
  getShortConventionBadge,
} from '../../services/weightCalculations';
import { makeId } from '../../services/workoutWorkflow';
import {
  DAY_SHORT_EN,
  formatDurationClock,
  formatHumanDate,
  formatPaceMinPerKm,
  getDayOfWeekIndex,
  parseLocalIsoDate,
  toLocalIsoDate,
} from '../../utils/dates';

type StatusFilter = 'all_training' | 'completed' | 'partial' | 'skipped' | 'assessment';

export function HistoryScreen() {
  const {
    workouts,
    latestBodyWeightKg,
    settings,
    setIsWeeklyReportModalOpen,
  } = useApp();

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all_training');
  const [exerciseFilterId, setExerciseFilterId] = useState<string>('ALL');
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);
  const [calendarMonthDate, setCalendarMonthDate] = useState<Date>(() => new Date());

  // Detail & Edit modal state
  const [viewingWorkout, setViewingWorkout] = useState<WorkoutRecord | null>(null);
  const [editingDraft, setEditingDraft] = useState<WorkoutRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Collect all distinct exercises that have ever appeared in historical records (even if later deleted from program!)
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

  // Calendar grid generation
  const calendarDays = useMemo(() => {
    const year = calendarMonthDate.getFullYear();
    const month = calendarMonthDate.getMonth();
    const firstOfMonth = new Date(year, month, 1, 12, 0, 0);
    const daysInMonth = new Date(year, month + 1, 0, 12, 0, 0).getDate();
    const startOffset = getDayOfWeekIndex(firstOfMonth); // 0=Mon..6=Sun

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

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-50">
            Workout History
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Complete local training log · Edit any session to recalculate analytics
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsWeeklyReportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
          >
            <FileText className="w-3.5 h-3.5 text-violet-500" />
            Weekly Report
          </button>

          <div className="flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                setSelectedCalendarDate(null);
              }}
              className={`p-1.5 rounded-lg ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-500'
              }`}
              aria-label="List view"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`p-1.5 rounded-lg ${
                viewMode === 'calendar'
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-500'
              }`}
              aria-label="Calendar view"
            >
              <CalendarIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Search, Status Filter & Exercise History Filter */}
      <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search workout, exercise, date, or note..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl bg-slate-100 dark:bg-slate-800"
            />
          </div>

          <select
            aria-label="Filter history by specific exercise"
            value={exerciseFilterId}
            onChange={(e) => setExerciseFilterId(e.target.value)}
            className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-slate-100 dark:bg-slate-800"
          >
            <option value="ALL">All Exercises (Full Session View)</option>
            {distinctHistoricalExercises.map((ex) => (
              <option key={ex.id} value={ex.id}>
                Exercise History: {ex.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all_training', label: 'All Training' },
              { id: 'completed', label: 'Completed' },
              { id: 'partial', label: 'Partial' },
              { id: 'skipped', label: 'Skipped' },
              { id: 'assessment', label: 'Nov 19 Baseline' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                statusFilter === f.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Calendar View */}
      {viewMode === 'calendar' && (
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                setCalendarMonthDate(
                  new Date(
                    calendarMonthDate.getFullYear(),
                    calendarMonthDate.getMonth() - 1,
                    1
                  )
                )
              }
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-sm font-bold">
              {calendarMonthDate.toLocaleDateString('en-US', {
                month: 'long',
                year: 'numeric',
              })}
            </div>
            <button
              type="button"
              onClick={() =>
                setCalendarMonthDate(
                  new Date(
                    calendarMonthDate.getFullYear(),
                    calendarMonthDate.getMonth() + 1,
                    1
                  )
                )
              }
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-400">
            {DAY_SHORT_EN.map((d) => (
              <div key={d}>{d}</div>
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
                    setSelectedCalendarDate(
                      isSelected ? null : cell.isoDate
                    )
                  }
                  className={`h-11 rounded-xl flex flex-col items-center justify-center text-xs font-bold tabular-nums transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white'
                      : cell.records.length > 0
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                        : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span>{cell.dayNum}</span>
                  <div className="flex gap-0.5 mt-0.5 h-1.5">
                    {hasCompleted && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    )}
                    {hasPartial && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    )}
                    {hasSkipped && (
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    )}
                    {hasBaseline && (
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedCalendarDate && (
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-slate-500">
                Filtering date: <strong>{selectedCalendarDate}</strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedCalendarDate(null)}
                className="text-blue-600 dark:text-blue-400 font-semibold"
              >
                Show all dates
              </button>
            </div>
          )}
        </div>
      )}

      {/* Chronological Workout Cards */}
      {filteredWorkouts.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
            No Matching Records Found
          </div>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {statusFilter === 'all_training' && !query && exerciseFilterId === 'ALL'
              ? 'Start your first planned session from Home to build your personal training history. (Switch filter to "Nov 19 Baseline" to inspect your initial strength assessment.)'
              : 'Adjust your search or filters above to see other workouts.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredWorkouts.map((w) => {
            const volume = calculateWorkoutWorkingVolumeKg(w, latestBodyWeightKg);
            const displayExercises =
              exerciseFilterId === 'ALL'
                ? w.exercises
                : w.exercises.filter((e) => e.exerciseId === exerciseFilterId);

            return (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  setViewingWorkout(w);
                  setEditingDraft(null);
                  setConfirmDeleteId(null);
                }}
                className="w-full text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 transition-colors space-y-2.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {w.routineNameSnapshot}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          w.kind === 'baseline_assessment'
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                            : w.status === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : w.status === 'partial'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {w.kind === 'baseline_assessment' ? 'Baseline' : w.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 tabular-nums">
                      <span>{formatHumanDate(w.date, settings.language)}</span>
                      {w.durationSeconds > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {Math.round(w.durationSeconds / 60)} min
                          </span>
                        </>
                      )}
                      {volume > 0 && (
                        <>
                          <span>·</span>
                          <span>Vol: {volume.toLocaleString()} kg</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                    Details →
                  </span>
                </div>

                {w.running && w.running.completed && (
                  <div className="text-xs text-cyan-600 dark:text-cyan-400 font-semibold tabular-nums">
                    Run: {w.running.actualDistanceKm} km
                    {w.running.durationSeconds
                      ? ` in ${formatDurationClock(w.running.durationSeconds)}`
                      : ''}
                    {w.running.averagePaceSecPerKm
                      ? ` · Pace ${formatPaceMinPerKm(w.running.averagePaceSecPerKm)}`
                      : ''}
                  </div>
                )}

                {displayExercises.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                    {displayExercises.map((ex) => {
                      const doneSets = ex.sets.filter((s) => s.completed);
                      return (
                        <div
                          key={ex.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {ex.exerciseNameSnapshot}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {ex.skipped
                              ? 'Skipped'
                              : doneSets
                                  .map((s) => `${s.weightKg}kg×${s.reps}`)
                                  .join(', ') || 'No sets'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Workout Detail & Full Completed Workout Editor Modal */}
      {viewingWorkout && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Workout Details"
        >
          <div className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  {editingDraft
                    ? `Editing: ${editingDraft.routineNameSnapshot}`
                    : viewingWorkout.routineNameSnapshot}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {viewingWorkout.date} ·{' '}
                  {viewingWorkout.kind === 'baseline_assessment'
                    ? 'Historical Baseline Assessment'
                    : `Status: ${viewingWorkout.status}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!editingDraft && (
                  <button
                    type="button"
                    onClick={() => setEditingDraft(structuredClone(viewingWorkout))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-500"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Workout
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setViewingWorkout(null);
                    setEditingDraft(null);
                    setConfirmDeleteId(null);
                  }}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body: View Mode vs Edit Mode */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {editingDraft ? (
                /* EDIT COMPLETED WORKOUT FORM */
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Workout Title
                      </label>
                      <input
                        type="text"
                        value={editingDraft.routineNameSnapshot}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            routineNameSnapshot: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Date</label>
                      <input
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
                        className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  {editingDraft.running && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          Run Distance (km)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.1"
                          value={editingDraft.running.actualDistanceKm}
                          onChange={(e) => {
                            const dist = Math.max(0, Number(e.target.value) || 0);
                            const dur = editingDraft.running?.durationSeconds;
                            setEditingDraft({
                              ...editingDraft,
                              running: {
                                ...editingDraft.running!,
                                actualDistanceKm: dist,
                                averagePaceSecPerKm:
                                  dur && dist > 0 ? Math.round(dur / dist) : undefined,
                              },
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-slate-900 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          Duration (min)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={
                            editingDraft.running.durationSeconds
                              ? Math.round(
                                  (editingDraft.running.durationSeconds / 60) * 10
                                ) / 10
                              : ''
                          }
                          onChange={(e) => {
                            const mins = Math.max(0, Number(e.target.value) || 0);
                            const dur = mins > 0 ? Math.round(mins * 60) : undefined;
                            const dist = editingDraft.running!.actualDistanceKm;
                            setEditingDraft({
                              ...editingDraft,
                              running: {
                                ...editingDraft.running!,
                                durationSeconds: dur,
                                averagePaceSecPerKm:
                                  dur && dist > 0 ? Math.round(dur / dist) : undefined,
                              },
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-slate-900 tabular-nums"
                        />
                      </div>
                    </div>
                  )}

                  {editingDraft.exercises.map((ex, exIdx) => (
                    <div
                      key={ex.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-bold">
                            {ex.exerciseNameSnapshot}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {getShortConventionBadge(ex.weightConventionSnapshot)}
                          </div>
                        </div>
                        <button
                          type="button"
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
                                        reps:
                                          item.sets[item.sets.length - 1]?.reps ?? 5,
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-600/15 text-blue-600 dark:text-blue-400"
                        >
                          <Plus className="w-3 h-3" />
                          Add Set
                        </button>
                      </div>

                      <div className="space-y-2">
                        {ex.sets.map((st, sIdx) => (
                          <div
                            key={st.id}
                            className="grid grid-cols-12 gap-1.5 items-center text-xs"
                          >
                            <span className="col-span-1 font-bold text-slate-500 tabular-nums">
                              #{sIdx + 1}
                            </span>
                            <div className="col-span-3">
                              <input
                                type="number"
                                min={0}
                                step="0.25"
                                aria-label={`${ex.exerciseNameSnapshot} edit set ${sIdx + 1} weight`}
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
                                className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold tabular-nums"
                              />
                            </div>
                            <div className="col-span-2">
                              <input
                                type="number"
                                min={0}
                                aria-label={`${ex.exerciseNameSnapshot} edit set ${sIdx + 1} reps`}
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
                                className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold tabular-nums"
                              />
                            </div>
                            <div className="col-span-3">
                              <select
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
                                className="w-full px-1.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                              >
                                <option value="">Form —</option>
                                <option value="good">Good</option>
                                <option value="acceptable">Acceptable</option>
                                <option value="poor">Poor</option>
                              </select>
                            </div>
                            <div className="col-span-2">
                              <select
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
                                className="w-full px-1 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 tabular-nums"
                              >
                                <option value="unknown">RIR?</option>
                                <option value="0">R0</option>
                                <option value="1">R1</option>
                                <option value="2">R2</option>
                                <option value="3">R3</option>
                                <option value="4">R4</option>
                                <option value="5+">R5+</option>
                              </select>
                            </div>
                            <div className="col-span-1 flex justify-end">
                              {ex.sets.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextExs = editingDraft.exercises.map(
                                      (item, i) =>
                                        i === exIdx
                                          ? {
                                              ...item,
                                              sets: item.sets.filter(
                                                (_, j) => j !== sIdx
                                              ),
                                            }
                                          : item
                                    );
                                    setEditingDraft({
                                      ...editingDraft,
                                      exercises: nextExs,
                                    });
                                  }}
                                  className="p-1 text-rose-500"
                                  aria-label="Remove set"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  <div>
                    <label className="block text-xs font-semibold mb-1">Notes</label>
                    <textarea
                      rows={2}
                      value={editingDraft.notes ?? ''}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, notes: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                    />
                  </div>
                </div>
              ) : (
                /* READ DETAIL MODE */
                <div className="space-y-4">
                  {viewingWorkout.notes && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300">
                      {viewingWorkout.notes}
                    </div>
                  )}

                  {viewingWorkout.running && (
                    <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-xs space-y-1">
                      <div className="font-bold text-cyan-700 dark:text-cyan-300">
                        Running Summary
                      </div>
                      <div className="tabular-nums">
                        Distance: <strong>{viewingWorkout.running.actualDistanceKm} km</strong> ·
                        Duration:{' '}
                        <strong>
                          {viewingWorkout.running.durationSeconds
                            ? formatDurationClock(viewingWorkout.running.durationSeconds)
                            : '—'}
                        </strong>{' '}
                        · Avg Pace:{' '}
                        <strong>
                          {formatPaceMinPerKm(viewingWorkout.running.averagePaceSecPerKm)}
                        </strong>
                        {viewingWorkout.running.averageHeartRateBpm
                          ? ` · HR: ${viewingWorkout.running.averageHeartRateBpm} bpm`
                          : ''}
                        {viewingWorkout.running.perceivedEffort
                          ? ` · Effort: ${viewingWorkout.running.perceivedEffort}`
                          : ''}
                      </div>
                    </div>
                  )}

                  {viewingWorkout.exercises.map((ex) => (
                    <div
                      key={ex.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {ex.exerciseNameSnapshot}
                          </h4>
                          <div className="text-[11px] text-slate-500">
                            {getShortConventionBadge(ex.weightConventionSnapshot)}
                          </div>
                        </div>
                        {ex.painReported && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400">
                            Pain Reported
                          </span>
                        )}
                      </div>

                      {ex.skipped ? (
                        <div className="text-xs text-amber-600 font-medium">
                          Exercise skipped
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-200/60 dark:divide-slate-700/60 text-xs">
                          {ex.sets
                            .filter((s) => s.completed)
                            .map((s) => (
                              <div
                                key={s.id}
                                className="py-1.5 flex flex-wrap items-center justify-between gap-2 tabular-nums"
                              >
                                <div>
                                  <span className="font-bold mr-2">
                                    {s.classification === 'warmup'
                                      ? 'Warm-up'
                                      : `Set ${s.setNumber}`}
                                    :
                                  </span>
                                  <span className="font-extrabold">
                                    {s.weightKg} kg × {s.reps} reps
                                  </span>
                                  {ex.weightConventionSnapshot === 'barbell' && (
                                    <span className="text-slate-400 ml-1.5">
                                      (Total:{' '}
                                      {calculateTotalBarbellLoadKg(
                                        s.weightKg,
                                        ex.barbellWeightKgSnapshot
                                      )}{' '}
                                      kg)
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {s.rir && s.rir !== 'unknown' && (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-semibold">
                                      RIR {s.rir}
                                    </span>
                                  )}
                                  {s.formQuality && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold capitalize ${
                                        s.formQuality === 'good'
                                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                          : s.formQuality === 'acceptable'
                                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                      }`}
                                    >
                                      {s.formQuality}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer: Save Edits OR Explicit Delete Confirmation */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              {editingDraft ? (
                <>
                  <button
                    type="button"
                    onClick={() => setEditingDraft(null)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800"
                  >
                    Cancel Editing
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEditedWorkout}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    <Check className="w-4 h-4" />
                    Save Changes & Recalculate Analytics
                  </button>
                </>
              ) : confirmDeleteId === viewingWorkout.id ? (
                <div className="w-full flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                    Permanently delete this workout record?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteConfirmed(viewingWorkout.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white"
                    >
                      Confirm Delete
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {viewingWorkout.kind !== 'baseline_assessment' ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(viewingWorkout.id)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Workout
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      Protected baseline record (editable above)
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewingWorkout(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 dark:bg-slate-800 text-white"
                  >
                    Close
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
