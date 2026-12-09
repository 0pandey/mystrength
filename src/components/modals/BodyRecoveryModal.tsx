import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  HeartPulse,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import type { PainArea, PainReportItem } from '../../types';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import { makeId } from '../../services/workoutWorkflow';
import { addDaysIso, toLocalIsoDate } from '../../utils/dates';

const PAIN_AREAS: PainArea[] = [
  'Lower Back',
  'Knees',
  'Hips',
  'Shoulders',
  'Elbows',
  'Wrists',
  'Upper Back',
  'Ankles',
  'Neck',
  'Other',
];

export function BodyRecoveryModal() {
  const {
    isBodyRecoveryModalOpen,
    setIsBodyRecoveryModalOpen,
    profile,
    bodyMeasurements,
    recoveryLogs,
    latestBodyWeightKg,
  } = useApp();

  const todayIso = toLocalIsoDate();
  const [activeSection, setActiveSection] = useState<'recovery' | 'body' | 'history'>(
    'recovery'
  );

  // Recovery check-in state (all optional)
  const [recDate, setRecDate] = useState(todayIso);
  const [sleepHours, setSleepHours] = useState<string>('7.5');
  const [sleepQuality, setSleepQuality] = useState<1 | 2 | 3 | 4 | 5 | undefined>(4);
  const [energyLevel, setEnergyLevel] = useState<1 | 2 | 3 | 4 | 5 | undefined>(4);
  const [muscleSoreness, setMuscleSoreness] = useState<1 | 2 | 3 | 4 | 5 | undefined>(2);
  const [stressLevel, setStressLevel] = useState<1 | 2 | 3 | 4 | 5 | undefined>(2);
  const [proteinGrams, setProteinGrams] = useState<string>('');
  const [hasPain, setHasPain] = useState(false);
  const [selectedPainAreas, setSelectedPainAreas] = useState<PainArea[]>([]);
  const [painSeverity, setPainSeverity] = useState<'mild' | 'moderate' | 'severe'>('mild');
  const [painNote, setPainNote] = useState('');
  const [recNotes, setRecNotes] = useState('');

  // Body & InBody state
  const [bodyDate, setBodyDate] = useState(todayIso);
  const [weightKg, setWeightKg] = useState<string>(String(latestBodyWeightKg));
  const [showInBodyFields, setShowInBodyFields] = useState(false);
  const [bodyFatPct, setBodyFatPct] = useState('');
  const [muscleMassKg, setMuscleMassKg] = useState('');
  const [bodyFatMassKg, setBodyFatMassKg] = useState('');
  const [inBodyScore, setInBodyScore] = useState('');
  const [visceralFat, setVisceralFat] = useState('');
  const [waistCm, setWaistCm] = useState('');
  const [chestCm, setChestCm] = useState('');
  const [armCm, setArmCm] = useState('');
  const [thighCm, setThighCm] = useState('');
  const [bodyNotes, setBodyNotes] = useState('');

  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const weeklyAverageWeight = useMemo(() => {
    const sevenDaysAgo = addDaysIso(todayIso, -7);
    const recent = bodyMeasurements.filter(
      (m) => typeof m.weightKg === 'number' && m.date >= sevenDaysAgo
    );
    if (recent.length === 0) return null;
    const avg =
      recent.reduce((sum, m) => sum + (m.weightKg ?? 0), 0) / recent.length;
    return Math.round(avg * 100) / 100;
  }, [bodyMeasurements, todayIso]);

  if (!isBodyRecoveryModalOpen) return null;

  const handleSaveRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const painReports: PainReportItem[] =
      hasPain && selectedPainAreas.length > 0
        ? selectedPainAreas.map((area) => ({
            area,
            severity: painSeverity,
            description: painNote.trim() || undefined,
          }))
        : [];

    await db.recoveryLogs.put({
      id: makeId('rec'),
      date: recDate,
      recordedAt: new Date().toISOString(),
      sleepHours: sleepHours ? Math.max(0, Number(sleepHours)) : undefined,
      sleepQuality,
      energyLevel,
      muscleSoreness,
      stressLevel,
      proteinGrams: proteinGrams ? Math.max(0, Number(proteinGrams)) : undefined,
      painReports,
      notes: recNotes.trim() || undefined,
    });

    setSavedBanner('Recovery check-in saved — recommendations updated.');
    setTimeout(() => setSavedBanner(null), 2600);
  };

  const handleSaveBody = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = weightKg ? Number(weightKg) : undefined;
    const heightM = profile.heightCm / 100;
    const computedBmi =
      w && heightM > 0 ? Math.round((w / (heightM * heightM)) * 10) / 10 : undefined;

    await db.bodyMeasurements.put({
      id: makeId('body'),
      date: bodyDate,
      recordedAt: new Date().toISOString(),
      weightKg: w && w > 0 ? w : undefined,
      bodyFatPercentage: bodyFatPct ? Number(bodyFatPct) : undefined,
      skeletalMuscleMassKg: muscleMassKg ? Number(muscleMassKg) : undefined,
      bodyFatMassKg: bodyFatMassKg ? Number(bodyFatMassKg) : undefined,
      bmi: computedBmi,
      inBodyScore: inBodyScore ? Number(inBodyScore) : undefined,
      visceralFatLevel: visceralFat ? Number(visceralFat) : undefined,
      waistCm: waistCm ? Number(waistCm) : undefined,
      chestCm: chestCm ? Number(chestCm) : undefined,
      armCm: armCm ? Number(armCm) : undefined,
      thighCm: thighCm ? Number(thighCm) : undefined,
      notes: bodyNotes.trim() || undefined,
    });

    setSavedBanner('Body measurement saved locally.');
    setTimeout(() => setSavedBanner(null), 2600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Body Weight and Recovery Check-In"
    >
      <div className="w-full sm:max-w-xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Body Weight, InBody & Recovery
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All fields optional · Improves progression safety without medical diagnoses
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsBodyRecoveryModalOpen(false)}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-1.5 bg-slate-50 dark:bg-slate-950/40">
          <button
            type="button"
            onClick={() => setActiveSection('recovery')}
            className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
              activeSection === 'recovery'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <HeartPulse className="w-3.5 h-3.5" />
            Recovery
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('body')}
            className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
              activeSection === 'body'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            Weight / InBody
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('history')}
            className={`py-2 rounded-xl text-xs font-bold ${
              activeSection === 'history'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Logs ({bodyMeasurements.length + recoveryLogs.length})
          </button>
        </div>

        {savedBanner && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <Check className="w-4 h-4" />
            {savedBanner}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {activeSection === 'recovery' && (
            <form onSubmit={handleSaveRecovery} className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    value={recDate}
                    onChange={(e) => setRecDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Sleep Duration (hrs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={18}
                    step="0.5"
                    value={sleepHours}
                    onChange={(e) => setSleepHours(e.target.value)}
                    placeholder="7.5"
                    className="w-full px-3 py-2 rounded-xl text-sm font-bold tabular-nums bg-slate-100 dark:bg-slate-800"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold mb-1">
                    Protein Intake (g, target {profile.proteinMinGrams}–{profile.proteinMaxGrams}g)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={400}
                    value={proteinGrams}
                    onChange={(e) => setProteinGrams(e.target.value)}
                    placeholder="e.g. 105"
                    className="w-full px-3 py-2 rounded-xl text-sm font-bold tabular-nums bg-slate-100 dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* 1–5 Quick Rating Scales */}
              {(
                [
                  {
                    label: 'Sleep Quality (1 = Poor, 5 = Restorative)',
                    val: sleepQuality,
                    setter: setSleepQuality,
                  },
                  {
                    label: 'Energy Level (1 = Drained, 5 = Strong)',
                    val: energyLevel,
                    setter: setEnergyLevel,
                  },
                  {
                    label: 'Muscle Soreness (1 = Fresh, 5 = Very Sore)',
                    val: muscleSoreness,
                    setter: setMuscleSoreness,
                  },
                  {
                    label: 'Stress Level (1 = Calm, 5 = High Stress)',
                    val: stressLevel,
                    setter: setStressLevel,
                  },
                ] as const
              ).map((row) => (
                <div key={row.label}>
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {row.label}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {([1, 2, 3, 4, 5] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => row.setter(row.val === n ? undefined : n)}
                        className={`py-2 rounded-xl text-xs font-bold tabular-nums transition-colors ${
                          row.val === n
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {/* Pain or Discomfort Flag */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    Any Pain or Joint Discomfort?
                  </span>
                  <button
                    type="button"
                    onClick={() => setHasPain(!hasPain)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      hasPain
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {hasPain ? 'Yes — Pain Reported' : 'No Pain'}
                  </button>
                </div>

                {hasPain && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {PAIN_AREAS.map((area) => {
                        const active = selectedPainAreas.includes(area);
                        return (
                          <button
                            key={area}
                            type="button"
                            onClick={() =>
                              setSelectedPainAreas(
                                active
                                  ? selectedPainAreas.filter((a) => a !== area)
                                  : [...selectedPainAreas, area]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                              active
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {area}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(['mild', 'moderate', 'severe'] as const).map((sev) => (
                        <button
                          key={sev}
                          type="button"
                          onClick={() => setPainSeverity(sev)}
                          className={`py-1.5 rounded-lg text-xs font-bold capitalize ${
                            painSeverity === sev
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {sev}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={painNote}
                      onChange={(e) => setPainNote(e.target.value)}
                      placeholder="Optional note (e.g. tight right shoulder on bench)..."
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-slate-800"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Optional Notes
                </label>
                <input
                  type="text"
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                  placeholder="Hydration, steps, travel, general readiness..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-slate-800"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white"
              >
                Save Recovery Check-In
              </button>
            </form>
          )}

          {activeSection === 'body' && (
            <form onSubmit={handleSaveBody} className="space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-xs">
                <span>
                  7-Day Average:{' '}
                  <strong>
                    {weeklyAverageWeight !== null
                      ? `${weeklyAverageWeight} kg`
                      : `${latestBodyWeightKg} kg`}
                  </strong>
                </span>
                <span className="text-slate-500">
                  Gradual goal: {profile.longTermGoalWeightKg} kg
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    value={bodyDate}
                    onChange={(e) => setBodyDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Body Weight (kg)
                  </label>
                  <input
                    type="number"
                    min={30}
                    max={250}
                    step="0.1"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl text-sm font-bold tabular-nums bg-slate-100 dark:bg-slate-800"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowInBodyFields(!showInBodyFields)}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
              >
                {showInBodyFields
                  ? 'Hide InBody & Tape Measurements'
                  : '+ Add InBody Scan or Tape Measurements (Optional)'}
              </button>

              {showInBodyFields && (
                <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div>
                      <label className="block font-semibold mb-1">Body Fat (%)</label>
                      <input
                        type="number"
                        min={2}
                        max={65}
                        step="0.1"
                        value={bodyFatPct}
                        onChange={(e) => setBodyFatPct(e.target.value)}
                        placeholder="19.2"
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">
                        Skeletal Muscle (kg)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={100}
                        step="0.1"
                        value={muscleMassKg}
                        onChange={(e) => setMuscleMassKg(e.target.value)}
                        placeholder="32.3"
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">
                        Body Fat Mass (kg)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        step="0.1"
                        value={bodyFatMassKg}
                        onChange={(e) => setBodyFatMassKg(e.target.value)}
                        placeholder="13.5"
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">
                        InBody Score (/100)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={inBodyScore}
                        onChange={(e) => setInBodyScore(e.target.value)}
                        placeholder="75"
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">
                        Visceral Fat Level
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={visceralFat}
                        onChange={(e) => setVisceralFat(e.target.value)}
                        placeholder="5"
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Waist (cm)</label>
                      <input
                        type="number"
                        min={40}
                        max={200}
                        step="0.5"
                        value={waistCm}
                        onChange={(e) => setWaistCm(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Chest (cm)</label>
                      <input
                        type="number"
                        min={50}
                        max={200}
                        step="0.5"
                        value={chestCm}
                        onChange={(e) => setChestCm(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Arm (cm)</label>
                      <input
                        type="number"
                        min={15}
                        max={80}
                        step="0.5"
                        value={armCm}
                        onChange={(e) => setArmCm(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Thigh (cm)</label>
                      <input
                        type="number"
                        min={25}
                        max={120}
                        step="0.5"
                        value={thighCm}
                        onChange={(e) => setThighCm(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={bodyNotes}
                  onChange={(e) => setBodyNotes(e.target.value)}
                  placeholder="Morning weigh-in, InBody scan at gym..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-slate-800"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white"
              >
                Save Body Measurement
              </button>
            </form>
          )}

          {activeSection === 'history' && (
            <div className="space-y-4 text-xs">
              <div>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 mb-2">
                  Body Weight & InBody History
                </h4>
                <div className="space-y-1.5">
                  {bodyMeasurements.map((m) => (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2"
                    >
                      <div className="tabular-nums">
                        <strong>{m.date}</strong>:{' '}
                        {m.weightKg !== undefined ? `${m.weightKg} kg` : ''}
                        {m.skeletalMuscleMassKg !== undefined
                          ? ` · SMM ${m.skeletalMuscleMassKg} kg`
                          : ''}
                        {m.bodyFatPercentage !== undefined
                          ? ` · BF ${m.bodyFatPercentage}%`
                          : ''}
                        {m.inBodyScore !== undefined
                          ? ` · InBody ${m.inBodyScore}/100`
                          : ''}
                        {m.isHistoricalEstimate && (
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            (Baseline estimate)
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => db.bodyMeasurements.delete(m.id)}
                        className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                        aria-label="Delete body log"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 mb-2">
                  Recovery Check-Ins
                </h4>
                {recoveryLogs.length === 0 ? (
                  <p className="text-slate-500">No recovery check-ins logged yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {recoveryLogs.map((r) => (
                      <div
                        key={r.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2"
                      >
                        <div className="tabular-nums">
                          <strong>{r.date}</strong>: Sleep {r.sleepHours ?? '—'}h ·
                          Energy {r.energyLevel ?? '—'}/5 · Soreness{' '}
                          {r.muscleSoreness ?? '—'}/5
                          {r.proteinGrams ? ` · Protein ${r.proteinGrams}g` : ''}
                          {r.painReports.length > 0
                            ? ` · Pain: ${r.painReports.map((p) => p.area).join(', ')}`
                            : ''}
                        </div>
                        <button
                          type="button"
                          onClick={() => db.recoveryLogs.delete(r.id)}
                          className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                          aria-label="Delete recovery log"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
