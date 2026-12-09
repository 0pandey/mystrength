import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Globe,
  HeartPulse,
  Laptop,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sun,
  Tablet,
  Trash2,
  Upload,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { BackupPayloadV1 } from '../../types';
import { useApp } from '../../context/AppContext';
import {
  db,
  resetAllPersonalDataAndReseed,
  resetProgramToInitialTemplate,
} from '../../db/database';
import {
  createFullBackupPayload,
  restoreFromBackup,
  validateBackupJson,
  type BackupValidationResult,
} from '../../services/backupService';
import { tr } from '../../i18n/translations';

export function MoreScreen() {
  const {
    profile,
    settings,
    updateSettings,
    activeWorkout,
    isOnline,
    offlineReady,
    swUpdateAvailable,
    applySwUpdateSafely,
    installPromptEvent,
    triggerInstallPrompt,
    isStandaloneInstalled,
    storagePersisted,
    setIsBodyRecoveryModalOpen,
    setIsWeeklyReportModalOpen,
    setIsExerciseLibraryModalOpen,
  } = useApp();

  const lang = settings.language;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingProfile, setEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState(profile);
  const [platesInput, setPlatesInput] = useState(
    settings.availablePlatesKg.join(', ')
  );

  // Backup / Restore state
  const [backupValidation, setBackupValidation] =
    useState<BackupValidationResult | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Danger zone confirmations
  const [confirmProgramReset, setConfirmProgramReset] = useState(false);
  const [showDeleteAllBox, setShowDeleteAllBox] = useState(false);
  const [deleteConfirmWord, setDeleteConfirmWord] = useState('');

  const showNotice = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 3500);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await db.profile.put({
      ...profileDraft,
      id: 'default',
      updatedAt: new Date().toISOString(),
    });
    setEditingProfile(false);
    showNotice('Personal profile updated.');
  };

  const handleExportBackup = async () => {
    const payload = await createFullBackupPayload();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mystrength-backup-${payload.exportedAt.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotice('Full JSON backup exported.');
  };

  const handleBackupFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const raw = await file.text();
    const res = await validateBackupJson(raw);
    setBackupValidation(res);
    e.target.value = '';
  };

  const handleExecuteRestore = async (
    payload: BackupPayloadV1,
    mode: 'merge' | 'replace'
  ) => {
    const res = await restoreFromBackup(payload, mode);
    setBackupValidation(null);
    showNotice(
      mode === 'replace'
        ? `Backup restored (replaced database with ${res.workoutsImported} records).`
        : `Backup merged (${res.workoutsImported} new records imported, ${res.duplicatesSkipped} duplicates skipped).`
    );
  };

  // Backup reminder check
  const daysSinceBackup = settings.lastBackupAt
    ? Math.floor(
        (Date.now() - new Date(settings.lastBackupAt).getTime()) /
          (1000 * 3600 * 24)
      )
    : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-50">
          More, Reports & Settings
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Profile, ChatGPT reports, offline PWA installation, backups & equipment calibration
        </p>
      </div>

      {statusToast && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusToast}</span>
        </div>
      )}

      {/* Safe Service Worker Update Banner (Never triggers auto-reload during an active workout) */}
      {swUpdateAvailable && !activeWorkout && (
        <div className="p-3.5 rounded-2xl bg-blue-600 text-white flex items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-bold">New App Update Ready</div>
            <div className="text-blue-100">
              All local IndexedDB training records will be preserved safely.
            </div>
          </div>
          <button
            type="button"
            onClick={applySwUpdateSafely}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-blue-700 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Update Now
          </button>
        </div>
      )}

      {/* Quick Tools Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setIsWeeklyReportModalOpen(true)}
          className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 text-left space-y-1 transition-colors"
        >
          <FileText className="w-5 h-5 text-violet-500" />
          <div className="text-sm font-bold">{tr(lang, 'weeklyReport')}</div>
          <div className="text-[11px] text-slate-500">
            Copy formatted text, Markdown, JSON, CSV
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsBodyRecoveryModalOpen(true)}
          className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 text-left space-y-1 transition-colors"
        >
          <HeartPulse className="w-5 h-5 text-rose-500" />
          <div className="text-sm font-bold">{tr(lang, 'recoveryCheckIn')}</div>
          <div className="text-[11px] text-slate-500">
            Weight, InBody, sleep, soreness & pain
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsExerciseLibraryModalOpen(true)}
          className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 text-left space-y-1 transition-colors"
        >
          <BookOpen className="w-5 h-5 text-blue-500" />
          <div className="text-sm font-bold">{tr(lang, 'exerciseLibrary')}</div>
          <div className="text-[11px] text-slate-500">
            50+ movements, cues & custom exercises
          </div>
        </button>
      </div>

      {/* ==================== 1. PERSONAL PROFILE ==================== */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-blue-500" />
            <h2 className="text-base font-bold">{tr(lang, 'personalProfile')}</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setProfileDraft(profile);
              setEditingProfile(!editingProfile);
            }}
            className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
          >
            {editingProfile ? 'Cancel' : 'Edit Profile'}
          </button>
        </div>

        {!editingProfile ? (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-slate-500">Height / Baseline BW</div>
                <div className="font-bold tabular-nums mt-0.5">
                  {profile.heightCm} cm · {profile.baselineWeightKg} kg
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-slate-500">Gradual Weight Goal</div>
                <div className="font-bold tabular-nums mt-0.5">
                  {profile.longTermGoalWeightKg} kg (Long-term)
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-slate-500">InBody Baseline ({profile.initialMeasurementDate})</div>
                <div className="font-bold tabular-nums mt-0.5">
                  Score {profile.inBodyScore}/100 · BF {profile.bodyFatPercentage}%
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-slate-500">SMM / Fat / BMI / VFL</div>
                <div className="font-bold tabular-nums mt-0.5">
                  {profile.skeletalMuscleMassKg}kg / {profile.bodyFatMassKg}kg / {profile.bmi} / V{profile.visceralFatLevel}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 space-y-1 text-slate-600 dark:text-slate-300">
              <div>
                <strong>Gym:</strong> {profile.gymName} · <strong>Level:</strong>{' '}
                {profile.trainingLevel}
              </div>
              <div>
                <strong>Goals:</strong> {profile.primaryGoal} (Primary) ·{' '}
                {profile.secondaryGoal} (Secondary)
              </div>
              <div>
                <strong>Routine & Nutrition:</strong> ~
                {profile.dailyStepsBaseline.toLocaleString()} steps/day ·{' '}
                {profile.proteinMinGrams}–{profile.proteinMaxGrams} g protein (
                {profile.nutritionRoutine}) · Est. BMR {profile.estimatedBmrKcal} kcal ·{' '}
                {profile.runningDistanceKm} km run
              </div>
              <div className="text-[11px] text-slate-400 pt-1">
                Note: InBody composition figures are historical reference estimates, not medical diagnoses. The {profile.longTermGoalWeightKg} kg body weight goal is gradual with no aggressive bulking or cutting prescribed.
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-semibold mb-1">Gym Name</label>
                <input
                  type="text"
                  value={profileDraft.gymName}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, gymName: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Training Level</label>
                <input
                  type="text"
                  value={profileDraft.trainingLevel}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      trainingLevel: e.target.value,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Height (cm)</label>
                <input
                  type="number"
                  value={profileDraft.heightCm}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      heightCm: Number(e.target.value) || 178,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Baseline Weight (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={profileDraft.baselineWeightKg}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      baselineWeightKg: Number(e.target.value) || 70.4,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Gradual Long-Term Goal (kg)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={profileDraft.longTermGoalWeightKg}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      longTermGoalWeightKg: Number(e.target.value) || 78,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Daily Steps Baseline</label>
                <input
                  type="number"
                  step={500}
                  value={profileDraft.dailyStepsBaseline}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      dailyStepsBaseline: Number(e.target.value) || 10000,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Protein Min (g)</label>
                <input
                  type="number"
                  value={profileDraft.proteinMinGrams}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      proteinMinGrams: Number(e.target.value) || 80,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Protein Max (g)</label>
                <input
                  type="number"
                  value={profileDraft.proteinMaxGrams}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      proteinMaxGrams: Number(e.target.value) || 120,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Running Distance (km)</label>
                <input
                  type="number"
                  step="0.5"
                  value={profileDraft.runningDistanceKm}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      runningDistanceKm: Number(e.target.value) || 5,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold mb-1">Primary Goal</label>
                <input
                  type="text"
                  value={profileDraft.primaryGoal}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, primaryGoal: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Nutrition Routine</label>
                <input
                  type="text"
                  value={profileDraft.nutritionRoutine}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      nutritionRoutine: e.target.value,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800"
                />
              </div>
            </div>

            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white"
            >
              Save Profile Changes
            </button>
          </form>
        )}
      </section>

      {/* ==================== 2. SETTINGS & WEIGHT CONVENTIONS ==================== */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h2 className="text-base font-bold">{tr(lang, 'settings')}</h2>

        {/* Appearance & Language */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Appearance
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'System', icon: Laptop },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updateSettings({ theme: item.id })}
                    className={`py-2 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      settings.theme === item.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Language / ภาษา
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => updateSettings({ language: 'en' })}
                className={`py-2 rounded-xl font-bold flex items-center justify-center gap-1.5 ${
                  settings.language === 'en'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                English
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ language: 'th' })}
                className={`py-2 rounded-xl font-bold flex items-center justify-center gap-1.5 ${
                  settings.language === 'th'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                ภาษาไทย
              </button>
            </div>
          </div>
        </div>

        {/* Barbell Weight Convention & Increments */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-900 dark:text-slate-100">
                Barbell & Weight Recording Convention
              </div>
              <div className="text-slate-500">
                Barbell inputs always record combined plates on both sides (excluding bar).
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                settings.barbellWeightVerified
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
              }`}
            >
              {settings.barbellWeightVerified
                ? 'Barbell Weight Verified'
                : '20 kg Unverified Assumption'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">Barbell Weight (kg)</label>
              <input
                type="number"
                min={5}
                max={35}
                step="0.5"
                value={settings.barbellWeightKg}
                onChange={(e) =>
                  updateSettings({
                    barbellWeightKg: Math.max(0, Number(e.target.value) || 20),
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Barbell Step (kg)</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                value={settings.defaultBarbellIncrementKg}
                onChange={(e) =>
                  updateSettings({
                    defaultBarbellIncrementKg: Math.max(
                      0.5,
                      Number(e.target.value) || 2.5
                    ),
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Dumbbell Step (kg)</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                value={settings.defaultDumbbellIncrementKg}
                onChange={(e) =>
                  updateSettings({
                    defaultDumbbellIncrementKg: Math.max(
                      0.5,
                      Number(e.target.value) || 1
                    ),
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Machine Step (kg)</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                value={settings.defaultMachineIncrementKg}
                onChange={(e) =>
                  updateSettings({
                    defaultMachineIncrementKg: Math.max(
                      0.5,
                      Number(e.target.value) || 2.5
                    ),
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 font-bold tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">
              Available Single-Side Plate Sizes (kg, comma-separated)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={platesInput}
                onChange={(e) => setPlatesInput(e.target.value)}
                className="flex-1 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  const parsed = platesInput
                    .split(',')
                    .map((s) => Number(s.trim()))
                    .filter((n) => Number.isFinite(n) && n > 0)
                    .sort((a, b) => b - a);
                  if (parsed.length > 0) {
                    updateSettings({ availablePlatesKg: parsed });
                    showNotice('Available plate inventory updated.');
                  }
                }}
                className="px-3 py-2 rounded-lg font-bold bg-blue-600 text-white"
              >
                Save Plates
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.barbellWeightVerified}
                onChange={(e) =>
                  updateSettings({ barbellWeightVerified: e.target.checked })
                }
                className="rounded"
              />
              <span>Mark barbell weight ({settings.barbellWeightKg} kg) as verified</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showTotalBarbellLoadSecondary}
                onChange={(e) =>
                  updateSettings({
                    showTotalBarbellLoadSecondary: e.target.checked,
                  })
                }
                className="rounded"
              />
              <span>Show secondary total barbell load alongside plate weight</span>
            </label>
          </div>
        </div>

        {/* Rest Timer & Progression Settings */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <div className="font-bold">Rest Timer Preferences</div>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Auto-start rest timer after set</span>
              <input
                type="checkbox"
                checked={settings.autoStartRestTimer}
                onChange={(e) =>
                  updateSettings({ autoStartRestTimer: e.target.checked })
                }
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Play completion chime</span>
              <input
                type="checkbox"
                checked={settings.restTimerSound}
                onChange={(e) =>
                  updateSettings({ restTimerSound: e.target.checked })
                }
              />
            </label>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <div className="font-bold">Progression & Recovery Engine</div>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Conservative reserve (RIR ≥ 2 for main lifts)</span>
              <input
                type="checkbox"
                checked={settings.conservativeProgression}
                onChange={(e) =>
                  updateSettings({ conservativeProgression: e.target.checked })
                }
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Hold weight increases when recovery is poor</span>
              <input
                type="checkbox"
                checked={settings.useRecoveryInRecommendations}
                onChange={(e) =>
                  updateSettings({
                    useRecoveryInRecommendations: e.target.checked,
                  })
                }
              />
            </label>
            <div className="flex items-center justify-between">
              <span>Clean sessions required to increase:</span>
              <select
                value={settings.sessionsRequiredForProgression}
                onChange={(e) =>
                  updateSettings({
                    sessionsRequiredForProgression: Number(e.target.value) || 1,
                  })
                }
                className="px-2 py-1 rounded bg-white dark:bg-slate-900 font-bold"
              >
                <option value={1}>1 Session</option>
                <option value={2}>2 Consecutive Sessions</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 3. OFFLINE-FIRST & PWA INSTALLATION ==================== */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-emerald-500" />
            <h2 className="text-base font-bold">Offline Status & App Installation</h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${
                isOnline
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="w-3 h-3" /> Online
                </>
              ) : (
                <>
                  <WifiOff className="w-3 h-3" /> Offline Mode Active
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-500/12 text-blue-600 dark:text-blue-400">
              <CheckCircle2 className="w-3 h-3" />
              {offlineReady ? 'Assets Cached Offline' : 'Local IndexedDB Active'}
            </span>
          </div>
        </div>

        {installPromptEvent && !isStandaloneInstalled && (
          <button
            type="button"
            onClick={triggerInstallPrompt}
            className="w-full py-3 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            Install MyStrength App Now
          </button>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
              Android (Chrome)
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              Tap the Install prompt or Chrome&apos;s <strong>⋮ Menu → Add to Home screen / Install app</strong> for full-screen offline gym launch.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <Tablet className="w-3.5 h-3.5 text-blue-500" />
              iPad & iPhone (Safari)
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              Open in Safari, tap the <strong>Share</strong> icon in the toolbar, and choose <strong>Add to Home Screen</strong>.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <Laptop className="w-3.5 h-3.5 text-violet-500" />
              Desktop (Chrome / Edge)
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              Click the <strong>Install MyStrength</strong> icon on the right side of the browser address bar.
            </p>
          </div>
        </div>
      </section>

      {/* ==================== 4. BACKUP & RESTORE ==================== */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-amber-500" />
            <h2 className="text-base font-bold">{tr(lang, 'backupRestore')}</h2>
          </div>
          {storagePersisted !== null && (
            <span className="text-[11px] font-semibold text-slate-500">
              Persistent Storage: {storagePersisted ? 'Granted' : 'Standard Browser Quota'}
            </span>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          All data is stored 100% locally on this device (zero cloud tracking or accounts). Clearing browser/site storage removes local data, and separate devices (e.g. Android phone and iPad) do not synchronize automatically—export a JSON backup periodically to keep a portable copy.
        </p>

        {(daysSinceBackup === null ||
          daysSinceBackup >= settings.backupReminderDays) && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
            <span>
              {settings.lastBackupAt
                ? `Last local backup was ${daysSinceBackup} days ago.`
                : 'Tip: Export your first JSON backup file after logging workouts.'}
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white"
          >
            <Download className="w-4 h-4" />
            Export Full JSON Backup
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleBackupFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <Upload className="w-4 h-4" />
            Import JSON Backup
          </button>
        </div>

        {/* Backup Validation & Safe Merge vs Replace Preview */}
        {backupValidation && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-3 text-xs">
            {!backupValidation.valid ? (
              <div className="text-rose-600 dark:text-rose-400 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  Invalid Backup File
                </div>
                <ul className="list-disc list-inside">
                  {backupValidation.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            ) : (
              backupValidation.summary &&
              backupValidation.payload && (
                <>
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    Validated MyStrength Backup ({backupValidation.summary.exportedAt.slice(0, 10)})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                    <div className="p-2 rounded-lg bg-white dark:bg-slate-900">
                      Workouts: <strong>{backupValidation.summary.workoutsCount}</strong>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-slate-900">
                      New to Import:{' '}
                      <strong className="text-emerald-600">
                        {backupValidation.summary.newWorkoutsToImport}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-slate-900">
                      Duplicates:{' '}
                      <strong>{backupValidation.summary.duplicateWorkoutsInDb}</strong>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-slate-900">
                      Routines: <strong>{backupValidation.summary.routinesCount}</strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleExecuteRestore(backupValidation.payload!, 'merge')
                      }
                      className="px-3.5 py-2 rounded-xl font-bold bg-emerald-600 text-white hover:bg-emerald-500"
                    >
                      Safe Merge (Skip Duplicates)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleExecuteRestore(backupValidation.payload!, 'replace')
                      }
                      className="px-3.5 py-2 rounded-xl font-bold bg-rose-600 text-white hover:bg-rose-500"
                    >
                      Replace All Local Data
                    </button>
                    <button
                      type="button"
                      onClick={() => setBackupValidation(null)}
                      className="px-3 py-2 rounded-xl font-semibold bg-slate-200 dark:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )
            )}
          </div>
        )}
      </section>

      {/* ==================== 5. PROGRAM RESET & DATA MANAGEMENT ==================== */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-slate-500" />
          <h2 className="text-base font-bold">Program Reset & Data Controls</h2>
        </div>

        {/* Reset Program Only (Preserves Workout History!) */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold text-slate-900 dark:text-slate-100">
              Reset Program to Initial Trainer Template
            </div>
            <div className="text-slate-500">
              Restores PPL + Powerlifting Big 3 + 5 km Run schedule. Never deletes workout history or measurements.
            </div>
          </div>
          {!confirmProgramReset ? (
            <button
              type="button"
              onClick={() => setConfirmProgramReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Program
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await resetProgramToInitialTemplate();
                  setConfirmProgramReset(false);
                  showNotice('Program reset to initial trainer template (history preserved).');
                }}
                className="px-3 py-2 rounded-xl font-bold bg-amber-600 text-white"
              >
                Confirm Program Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmProgramReset(false)}
                className="px-3 py-2 rounded-xl font-semibold bg-slate-200 dark:bg-slate-700"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {/* Separate Explicit Delete All Personal Data */}
        <div className="p-3.5 rounded-xl border border-rose-500/25 bg-rose-500/5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-rose-700 dark:text-rose-300">
                Delete All Personal Data
              </div>
              <div className="text-slate-500">
                Wipes all local workout history, measurements, and customizations and re-initializes fresh baseline.
              </div>
            </div>
            {!showDeleteAllBox && (
              <button
                type="button"
                onClick={() => setShowDeleteAllBox(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold bg-rose-600/15 text-rose-600 dark:text-rose-400 hover:bg-rose-600/25 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete All Data...
              </button>
            )}
          </div>

          {showDeleteAllBox && (
            <div className="pt-2 border-t border-rose-500/20 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={deleteConfirmWord}
                onChange={(e) => setDeleteConfirmWord(e.target.value)}
                placeholder='Type "DELETE" to confirm'
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-500/40 font-mono"
              />
              <button
                type="button"
                disabled={deleteConfirmWord !== 'DELETE'}
                onClick={async () => {
                  await resetAllPersonalDataAndReseed();
                  setDeleteConfirmWord('');
                  setShowDeleteAllBox(false);
                  showNotice('All personal logs cleared and fresh template restored.');
                }}
                className="px-3 py-1.5 rounded-lg font-bold bg-rose-600 text-white disabled:opacity-40"
              >
                Erase Everything
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmWord('');
                  setShowDeleteAllBox(false);
                }}
                className="px-3 py-1.5 rounded-lg font-semibold bg-slate-200 dark:bg-slate-700"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1">
          <span>MyStrength v1.0.0 · Local-First IndexedDB Schema v2</span>
          <span>THB 0 · Zero External Servers</span>
        </div>
      </section>
    </div>
  );
}
