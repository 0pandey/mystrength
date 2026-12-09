import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { PainArea, PainReportItem } from '../../types';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import { useT } from '../../i18n';
import { makeId } from '../../services/workoutWorkflow';
import { addDaysIso, toLocalIsoDate } from '../../utils/dates';
import {
  Button,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  Field,
  Input,
  ListGroup,
  ListRow,
  Notice,
  Sheet,
  Stat,
  StatusBadge,
  toast,
} from '../ui';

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

type CheckInTab = 'recovery' | 'weight' | 'composition' | 'previous';

export function BodyRecoveryModal() {
  const {
    isBodyRecoveryModalOpen,
    setIsBodyRecoveryModalOpen,
    profile,
    bodyMeasurements,
    recoveryLogs,
    latestBodyWeightKg,
  } = useApp();
  const { t } = useT();

  const todayIso = toLocalIsoDate();
  const [activeTab, setActiveTab] = useState<CheckInTab>('recovery');

  // Recovery check-in state — intentionally NO preselected fake ratings
  const [recDate, setRecDate] = useState(todayIso);
  const [sleepHours, setSleepHours] = useState('');
  const [sleepQuality, setSleepQuality] = useState<1 | 2 | 3 | 4 | 5 | undefined>(
    undefined
  );
  const [energyLevel, setEnergyLevel] = useState<1 | 2 | 3 | 4 | 5 | undefined>(undefined);
  const [muscleSoreness, setMuscleSoreness] = useState<1 | 2 | 3 | 4 | 5 | undefined>(
    undefined
  );
  const [stressLevel, setStressLevel] = useState<1 | 2 | 3 | 4 | 5 | undefined>(undefined);
  const [proteinGrams, setProteinGrams] = useState('');
  const [hasPain, setHasPain] = useState(false);
  const [selectedPainAreas, setSelectedPainAreas] = useState<PainArea[]>([]);
  const [painSeverity, setPainSeverity] = useState<'mild' | 'moderate' | 'severe'>('mild');
  const [painNote, setPainNote] = useState('');
  const [recNotes, setRecNotes] = useState('');

  // Body weight & Body composition state
  const [bodyDate, setBodyDate] = useState(todayIso);
  const [weightKg, setWeightKg] = useState('');
  const [bodyFatPct, setBodyFatPct] = useState('');
  const [muscleMassKg, setMuscleMassKg] = useState('');
  const [bodyFatMassKg, setBodyFatMassKg] = useState('');
  const [inBodyScore, setInBodyScore] = useState('');
  const [visceralFat, setVisceralFat] = useState('');
  const [waistCm, setWaistCm] = useState('');
  const [bodyNotes, setBodyNotes] = useState('');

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

  const handleSave = async () => {
    if (activeTab === 'recovery') {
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
      setSleepHours('');
      setSleepQuality(undefined);
      setEnergyLevel(undefined);
      setMuscleSoreness(undefined);
      setStressLevel(undefined);
      setProteinGrams('');
      setHasPain(false);
      setSelectedPainAreas([]);
      setPainNote('');
      setRecNotes('');
      toast(t('common.saved'));
      return;
    }

    if (activeTab === 'weight' || activeTab === 'composition') {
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
        notes: bodyNotes.trim() || undefined,
      });
      setWeightKg('');
      setBodyFatPct('');
      setMuscleMassKg('');
      setBodyFatMassKg('');
      setInBodyScore('');
      setVisceralFat('');
      setWaistCm('');
      setBodyNotes('');
      toast(t('common.saved'));
    }
  };

  return (
    <Sheet
      open={isBodyRecoveryModalOpen}
      onClose={() => setIsBodyRecoveryModalOpen(false)}
      title={t('checkin.title')}
      footer={
        activeTab !== 'previous' && (
          <Button variant="primary" size="lg" block onClick={handleSave}>
            {t('checkin.save')}
          </Button>
        )
      }
    >
      <div className="space-y-4">
        <ChipRow>
          <Chip
            selected={activeTab === 'recovery'}
            onClick={() => setActiveTab('recovery')}
          >
            {t('checkin.recovery')}
          </Chip>
          <Chip selected={activeTab === 'weight'} onClick={() => setActiveTab('weight')}>
            {t('checkin.bodyWeight')}
          </Chip>
          <Chip
            selected={activeTab === 'composition'}
            onClick={() => setActiveTab('composition')}
          >
            {t('checkin.bodyComp')}
          </Chip>
          <Chip
            selected={activeTab === 'previous'}
            onClick={() => setActiveTab('previous')}
          >
            {t('checkin.previous')}
          </Chip>
        </ChipRow>

        {activeTab === 'recovery' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t('history.date')}>
                <Input
                  type="date"
                  value={recDate}
                  onChange={(e) => setRecDate(e.target.value)}
                />
              </Field>
              <Field label={t('checkin.sleepHours')}>
                <Input
                  type="number"
                  min={0}
                  max={18}
                  step="0.5"
                  value={sleepHours}
                  onChange={(e) => setSleepHours(e.target.value)}
                  placeholder="7.5"
                />
              </Field>
              <Field label={t('checkin.protein')}>
                <Input
                  type="number"
                  min={0}
                  max={400}
                  value={proteinGrams}
                  onChange={(e) => setProteinGrams(e.target.value)}
                  placeholder={`${profile.proteinMinGrams}–${profile.proteinMaxGrams}`}
                />
              </Field>
            </div>

            {(
              [
                {
                  label: t('checkin.sleepQuality'),
                  low: t('checkin.scale.poor'),
                  high: t('checkin.scale.excellent'),
                  val: sleepQuality,
                  setter: setSleepQuality,
                },
                {
                  label: t('checkin.energy'),
                  low: t('checkin.scale.low'),
                  high: t('checkin.scale.great'),
                  val: energyLevel,
                  setter: setEnergyLevel,
                },
                {
                  label: t('checkin.soreness'),
                  low: t('checkin.scale.fresh'),
                  high: t('checkin.scale.verySore'),
                  val: muscleSoreness,
                  setter: setMuscleSoreness,
                },
                {
                  label: t('checkin.stress'),
                  low: t('checkin.scale.calm'),
                  high: t('checkin.scale.high'),
                  val: stressLevel,
                  setter: setStressLevel,
                },
              ] as const
            ).map((row) => (
              <div key={row.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink">{row.label}</span>
                  <span className="text-ink-3">
                    {row.low} — {row.high}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {([1, 2, 3, 4, 5] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={row.val === n}
                      onClick={() => row.setter(row.val === n ? undefined : n)}
                      className={`press min-h-11 rounded-control text-sm font-bold tabular-nums ${
                        row.val === n
                          ? 'bg-brand text-brand-on'
                          : 'border border-line bg-surface-2 text-ink-2'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            {/* Pain / Discomfort */}
            <Card inset className="space-y-3 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{t('checkin.painQuestion')}</span>
                <Button
                  size="sm"
                  variant={hasPain ? 'danger' : 'secondary'}
                  onClick={() => setHasPain(!hasPain)}
                >
                  {hasPain ? t('common.yes') : t('common.no')}
                </Button>
              </div>

              {hasPain && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {PAIN_AREAS.map((area) => {
                      const active = selectedPainAreas.includes(area);
                      return (
                        <Chip
                          key={area}
                          selected={active}
                          onClick={() =>
                            setSelectedPainAreas(
                              active
                                ? selectedPainAreas.filter((a) => a !== area)
                                : [...selectedPainAreas, area]
                            )
                          }
                        >
                          {area}
                        </Chip>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['mild', 'moderate', 'severe'] as const).map((sev) => (
                      <Button
                        key={sev}
                        size="sm"
                        variant={painSeverity === sev ? 'danger' : 'secondary'}
                        onClick={() => setPainSeverity(sev)}
                      >
                        {sev}
                      </Button>
                    ))}
                  </div>
                  <Input
                    type="text"
                    value={painNote}
                    onChange={(e) => setPainNote(e.target.value)}
                    placeholder={t('checkin.painNote')}
                  />
                </div>
              )}
            </Card>

            <Field label={t('common.notes')}>
              <Input
                type="text"
                value={recNotes}
                onChange={(e) => setRecNotes(e.target.value)}
              />
            </Field>
          </div>
        )}

        {activeTab === 'weight' && (
          <div className="space-y-4">
            <Card inset className="grid grid-cols-2 gap-3 p-3.5">
              <Stat
                label={t('home.bodyWeight')}
                value={weeklyAverageWeight ?? latestBodyWeightKg}
                unit={t('unit.kg')}
              />
              <Stat
                label={t('home.goal', { n: profile.longTermGoalWeightKg })}
                value={profile.longTermGoalWeightKg}
                unit={t('unit.kg')}
              />
            </Card>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('history.date')}>
                <Input
                  type="date"
                  value={bodyDate}
                  onChange={(e) => setBodyDate(e.target.value)}
                />
              </Field>
              <Field label={`${t('checkin.bodyWeight')} (${t('unit.kg')})`}>
                <Input
                  type="number"
                  min={30}
                  max={250}
                  step="0.1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder={String(latestBodyWeightKg)}
                />
              </Field>
            </div>

            <Field label={t('common.notes')}>
              <Input
                type="text"
                value={bodyNotes}
                onChange={(e) => setBodyNotes(e.target.value)}
              />
            </Field>
          </div>
        )}

        {activeTab === 'composition' && (
          <div className="space-y-4">
            <Notice tone="neutral">{t('progress.bodyCompNote')}</Notice>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('history.date')}>
                <Input
                  type="date"
                  value={bodyDate}
                  onChange={(e) => setBodyDate(e.target.value)}
                />
              </Field>
              <Field label={`${t('checkin.bodyWeight')} (${t('unit.kg')})`}>
                <Input
                  type="number"
                  min={30}
                  max={250}
                  step="0.1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder={String(latestBodyWeightKg)}
                />
              </Field>
              <Field label="Body fat (%)">
                <Input
                  type="number"
                  min={2}
                  max={65}
                  step="0.1"
                  value={bodyFatPct}
                  onChange={(e) => setBodyFatPct(e.target.value)}
                />
              </Field>
              <Field label="Muscle mass (kg)">
                <Input
                  type="number"
                  min={10}
                  max={100}
                  step="0.1"
                  value={muscleMassKg}
                  onChange={(e) => setMuscleMassKg(e.target.value)}
                />
              </Field>
              <Field label="Body fat mass (kg)">
                <Input
                  type="number"
                  min={1}
                  max={120}
                  step="0.1"
                  value={bodyFatMassKg}
                  onChange={(e) => setBodyFatMassKg(e.target.value)}
                />
              </Field>
              <Field label="InBody score (/100)">
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={inBodyScore}
                  onChange={(e) => setInBodyScore(e.target.value)}
                />
              </Field>
              <Field label="Visceral fat level">
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={visceralFat}
                  onChange={(e) => setVisceralFat(e.target.value)}
                />
              </Field>
              <Field label="Waist (cm)">
                <Input
                  type="number"
                  min={40}
                  max={200}
                  step="0.5"
                  value={waistCm}
                  onChange={(e) => setWaistCm(e.target.value)}
                />
              </Field>
            </div>
          </div>
        )}

        {activeTab === 'previous' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-ink-2">
                {t('checkin.bodyWeight')} & {t('checkin.bodyComp')}
              </div>
              <ListGroup>
                {bodyMeasurements.map((m) => (
                  <ListRow
                    key={m.id}
                    title={
                      <span className="flex flex-wrap items-center gap-2 tabular-nums">
                        <span>{m.date}</span>
                        {m.isHistoricalEstimate && (
                          <StatusBadge>{t('checkin.historicalEstimate')}</StatusBadge>
                        )}
                      </span>
                    }
                    subtitle={[
                      m.weightKg !== undefined ? `${m.weightKg} ${t('unit.kg')}` : null,
                      m.skeletalMuscleMassKg !== undefined
                        ? `SMM ${m.skeletalMuscleMassKg} ${t('unit.kg')}`
                        : null,
                      m.bodyFatPercentage !== undefined
                        ? `BF ${m.bodyFatPercentage}%`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    trailing={
                      <button
                        type="button"
                        aria-label={t('common.delete')}
                        onClick={() => db.bodyMeasurements.delete(m.id)}
                        className="p-2 text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    }
                  />
                ))}
              </ListGroup>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-ink-2">
                {t('checkin.recovery')}
              </div>
              {recoveryLogs.length === 0 ? (
                <Card>
                  <EmptyState
                    title={t('progress.recoveryEmptyTitle')}
                    body={t('progress.recoveryEmptyBody')}
                  />
                </Card>
              ) : (
                <ListGroup>
                  {recoveryLogs.map((r) => (
                    <ListRow
                      key={r.id}
                      title={r.date}
                      subtitle={[
                        r.sleepHours !== undefined ? `${r.sleepHours}h` : null,
                        r.energyLevel !== undefined ? `E ${r.energyLevel}/5` : null,
                        r.muscleSoreness !== undefined ? `S ${r.muscleSoreness}/5` : null,
                        r.painReports.length > 0
                          ? r.painReports.map((p) => p.area).join(', ')
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      trailing={
                        <button
                          type="button"
                          aria-label={t('common.delete')}
                          onClick={() => db.recoveryLogs.delete(r.id)}
                          className="p-2 text-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      }
                    />
                  ))}
                </ListGroup>
              )}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
