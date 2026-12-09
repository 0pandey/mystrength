import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Database,
  Download,
  Dumbbell,
  FileText,
  Globe,
  HeartPulse,
  Info,
  Laptop,
  RefreshCw,
  RotateCcw,
  Sliders,
  Smartphone,
  Tablet,
  Target,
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
import { useT } from '../../i18n';
import {
  createFullBackupPayload,
  restoreFromBackup,
  validateBackupJson,
  type BackupValidationResult,
} from '../../services/backupService';
import {
  Button,
  Card,
  ConfirmDialog,
  Field,
  IconButton,
  Input,
  ListGroup,
  ListRow,
  Notice,
  PageHeader,
  Section,
  Segmented,
  Select,
  StatusBadge,
  toast,
} from '../ui';

export function MoreScreen() {
  const {
    route,
    navigate,
    profile,
    settings,
    exercises,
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

  const { t } = useT();
  const subRoute = route[1] ?? null;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profileDraft, setProfileDraft] = useState(profile);
  const [platesInput, setPlatesInput] = useState(settings.availablePlatesKg.join(', '));
  const [backupValidation, setBackupValidation] =
    useState<BackupValidationResult | null>(null);
  const [confirmResetPlan, setConfirmResetPlan] = useState(false);
  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [deleteConfirmWord, setDeleteConfirmWord] = useState('');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await db.profile.put({
      ...profileDraft,
      id: 'default',
      updatedAt: new Date().toISOString(),
    });
    toast(t('common.saved'));
    navigate('more');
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
    toast(t('common.saved'));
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
    await restoreFromBackup(payload, mode);
    setBackupValidation(null);
    toast(t('common.saved'));
  };

  // Sub-screen back header
  const SubHeader = ({ title }: { title: string }) => (
    <div className="flex items-center gap-2 pt-1">
      <IconButton label={t('common.back')} onClick={() => navigate('more')}>
        <ArrowLeft className="h-5 w-5" />
      </IconButton>
      <h1 className="text-xl font-bold">{title}</h1>
    </div>
  );

  // ==================== SUB-SCREEN: PROFILE ====================
  if (subRoute === 'profile') {
    return (
      <div className="space-y-4">
        <SubHeader title={t('more.personalInfo')} />
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <Card className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
            <Field label={t('more.gymAndEquipment')}>
              <Input
                type="text"
                value={profileDraft.gymName}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, gymName: e.target.value })
                }
              />
            </Field>
            <Field label="Level">
              <Input
                type="text"
                value={profileDraft.trainingLevel}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, trainingLevel: e.target.value })
                }
              />
            </Field>
            <Field label={`Height (${t('unit.cm')})`}>
              <Input
                type="number"
                value={profileDraft.heightCm}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    heightCm: Number(e.target.value) || 178,
                  })
                }
              />
            </Field>
            <Field label={`Baseline weight (${t('unit.kg')})`}>
              <Input
                type="number"
                step="0.1"
                value={profileDraft.baselineWeightKg}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    baselineWeightKg: Number(e.target.value) || 70.4,
                  })
                }
              />
            </Field>
            <Field label={`Long-term goal (${t('unit.kg')})`}>
              <Input
                type="number"
                step="0.5"
                value={profileDraft.longTermGoalWeightKg}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    longTermGoalWeightKg: Number(e.target.value) || 78,
                  })
                }
              />
            </Field>
            <Field label="Daily steps baseline">
              <Input
                type="number"
                step={500}
                value={profileDraft.dailyStepsBaseline}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    dailyStepsBaseline: Number(e.target.value) || 10000,
                  })
                }
              />
            </Field>
            <Field label={`Protein min (${t('unit.g')})`}>
              <Input
                type="number"
                value={profileDraft.proteinMinGrams}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    proteinMinGrams: Number(e.target.value) || 80,
                  })
                }
              />
            </Field>
            <Field label={`Protein max (${t('unit.g')})`}>
              <Input
                type="number"
                value={profileDraft.proteinMaxGrams}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    proteinMaxGrams: Number(e.target.value) || 120,
                  })
                }
              />
            </Field>
            <Field label={t('more.goals')} className="sm:col-span-2">
              <Input
                type="text"
                value={profileDraft.primaryGoal}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, primaryGoal: e.target.value })
                }
              />
            </Field>
          </Card>

          <Button type="submit" variant="primary" size="lg" block>
            {t('common.save')}
          </Button>
        </form>
      </div>
    );
  }

  // ==================== SUB-SCREEN: EQUIPMENT ====================
  if (subRoute === 'equipment') {
    return (
      <div className="space-y-4">
        <SubHeader title={t('more.gymAndEquipment')} />

        <Card className="space-y-4 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('more.barWeight')}>
              <Input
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
              />
            </Field>
            <Field label={t('more.barIncrement')}>
              <Input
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
              />
            </Field>
            <Field label={t('more.dbIncrement')}>
              <Input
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
              />
            </Field>
            <Field label={t('more.machineIncrement')}>
              <Input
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
              />
            </Field>
          </div>

          <Field label={t('more.availablePlates')}>
            <div className="flex gap-2">
              <Input
                type="text"
                value={platesInput}
                onChange={(e) => setPlatesInput(e.target.value)}
              />
              <Button
                variant="primary"
                onClick={() => {
                  const parsed = platesInput
                    .split(',')
                    .map((s) => Number(s.trim()))
                    .filter((n) => Number.isFinite(n) && n > 0)
                    .sort((a, b) => b - a);
                  if (parsed.length > 0) {
                    updateSettings({ availablePlatesKg: parsed });
                    toast(t('common.saved'));
                  }
                }}
              >
                {t('common.save')}
              </Button>
            </div>
          </Field>

          <ListGroup>
            <ListRow
              title={t('more.barVerified')}
              trailing={
                <input
                  type="checkbox"
                  checked={settings.barbellWeightVerified}
                  onChange={(e) =>
                    updateSettings({ barbellWeightVerified: e.target.checked })
                  }
                  className="h-5 w-5"
                />
              }
            />
            <ListRow
              title={t('more.showTotalLoad')}
              trailing={
                <input
                  type="checkbox"
                  checked={settings.showTotalBarbellLoadSecondary}
                  onChange={(e) =>
                    updateSettings({
                      showTotalBarbellLoadSecondary: e.target.checked,
                    })
                  }
                  className="h-5 w-5"
                />
              }
            />
          </ListGroup>
        </Card>
      </div>
    );
  }

  // ==================== SUB-SCREEN: PROGRESSION & REST ====================
  if (subRoute === 'progression') {
    return (
      <div className="space-y-4">
        <SubHeader title={t('more.progression')} />
        <ListGroup>
          <ListRow
            title={t('more.autoRest')}
            trailing={
              <input
                type="checkbox"
                checked={settings.autoStartRestTimer}
                onChange={(e) =>
                  updateSettings({ autoStartRestTimer: e.target.checked })
                }
                className="h-5 w-5"
              />
            }
          />
          <ListRow
            title={t('more.restSound')}
            trailing={
              <input
                type="checkbox"
                checked={settings.restTimerSound}
                onChange={(e) =>
                  updateSettings({ restTimerSound: e.target.checked })
                }
                className="h-5 w-5"
              />
            }
          />
          <ListRow
            title={t('more.conservativeRir')}
            trailing={
              <input
                type="checkbox"
                checked={settings.conservativeProgression}
                onChange={(e) =>
                  updateSettings({ conservativeProgression: e.target.checked })
                }
                className="h-5 w-5"
              />
            }
          />
          <ListRow
            title={t('more.useRecovery')}
            trailing={
              <input
                type="checkbox"
                checked={settings.useRecoveryInRecommendations}
                onChange={(e) =>
                  updateSettings({
                    useRecoveryInRecommendations: e.target.checked,
                  })
                }
                className="h-5 w-5"
              />
            }
          />
          <ListRow
            title={t('more.sessionsRequired')}
            trailing={
              <Select
                value={settings.sessionsRequiredForProgression}
                onChange={(e) =>
                  updateSettings({
                    sessionsRequiredForProgression: Number(e.target.value) || 1,
                  })
                }
                className="w-28"
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
              </Select>
            }
          />
        </ListGroup>
      </div>
    );
  }

  // ==================== SUB-SCREEN: BACKUP & DATA ====================
  if (subRoute === 'data') {
    return (
      <div className="space-y-4">
        <SubHeader title={t('more.backupRestore')} />

        <Notice tone="neutral">
          {t('more.aboutNote')}
          {storagePersisted !== null &&
            ` (${storagePersisted ? 'Persistent storage active' : 'Standard browser storage'})`}
        </Notice>

        <Card className="space-y-3 p-4">
          <Button
            variant="primary"
            block
            icon={<Download className="h-4 w-4" aria-hidden />}
            onClick={handleExportBackup}
          >
            {t('more.exportBackup')}
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleBackupFileSelected}
            className="hidden"
          />
          <Button
            variant="secondary"
            block
            icon={<Upload className="h-4 w-4" aria-hidden />}
            onClick={() => fileInputRef.current?.click()}
          >
            {t('more.importBackup')}
          </Button>

          {backupValidation && (
            <Card inset className="space-y-3 p-3.5 text-xs">
              {!backupValidation.valid ? (
                <Notice tone="danger">{backupValidation.errors.join(' ')}</Notice>
              ) : (
                backupValidation.summary &&
                backupValidation.payload && (
                  <>
                    <div className="font-semibold">
                      {backupValidation.summary.exportedAt.slice(0, 10)} ·{' '}
                      {t('unit.workouts', {
                        n: backupValidation.summary.workoutsCount,
                      })}
                    </div>
                    <div className="flex flex-col gap-2">
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() =>
                          handleExecuteRestore(backupValidation.payload!, 'merge')
                        }
                      >
                        {t('more.mergeBackup')}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          handleExecuteRestore(backupValidation.payload!, 'replace')
                        }
                      >
                        {t('more.replaceBackup')}
                      </Button>
                    </div>
                  </>
                )
              )}
            </Card>
          )}
        </Card>

        <ListGroup>
          <ListRow
            icon={<RotateCcw className="h-4 w-4" />}
            title={t('more.resetPlan')}
            onClick={() => setConfirmResetPlan(true)}
          />
          <ListRow
            icon={<Trash2 className="h-4 w-4" />}
            tone="danger"
            title={t('more.deleteAll')}
            onClick={() => {
              setDeleteConfirmWord('');
              setShowDeleteAll(true);
            }}
          />
        </ListGroup>

        <ConfirmDialog
          open={confirmResetPlan}
          title={t('more.resetPlan')}
          body={t('more.resetPlanBody')}
          confirmLabel={t('common.reset')}
          tone="primary"
          onCancel={() => setConfirmResetPlan(false)}
          onConfirm={async () => {
            await resetProgramToInitialTemplate();
            setConfirmResetPlan(false);
            toast(t('common.saved'));
          }}
        />

        <ConfirmDialog
          open={showDeleteAll}
          title={t('more.deleteAll')}
          body={t('more.deleteAllBody')}
          confirmLabel={t('common.delete')}
          onCancel={() => setShowDeleteAll(false)}
          onConfirm={async () => {
            if (deleteConfirmWord !== 'DELETE') {
              toast(t('more.typeDelete'), 'error');
              return;
            }
            await resetAllPersonalDataAndReseed();
            setShowDeleteAll(false);
            toast(t('common.saved'));
          }}
        >
          <div className="pt-3">
            <Input
              type="text"
              value={deleteConfirmWord}
              onChange={(e) => setDeleteConfirmWord(e.target.value)}
              placeholder={t('more.typeDelete')}
            />
          </div>
        </ConfirmDialog>
      </div>
    );
  }

  // ==================== SUB-SCREEN: INSTALL APP ====================
  if (subRoute === 'install') {
    return (
      <div className="space-y-4">
        <SubHeader title={t('more.installApp')} />

        {installPromptEvent && !isStandaloneInstalled && (
          <Button
            variant="primary"
            size="lg"
            block
            icon={<Download className="h-4 w-4" aria-hidden />}
            onClick={triggerInstallPrompt}
          >
            {t('more.installNow')}
          </Button>
        )}

        <ListGroup>
          <ListRow
            icon={<Smartphone className="h-4 w-4" />}
            title="Android (Chrome)"
            subtitle="Open Chrome menu (⋮) → Add to Home screen / Install app."
          />
          <ListRow
            icon={<Tablet className="h-4 w-4" />}
            title="iPad & iPhone (Safari)"
            subtitle="Tap Share in Safari → Add to Home Screen."
          />
          <ListRow
            icon={<Laptop className="h-4 w-4" />}
            title="Desktop (Chrome / Edge)"
            subtitle="Click the Install icon in the address bar."
          />
        </ListGroup>
      </div>
    );
  }

  // ==================== MAIN MORE SCREEN ====================
  return (
    <div className="space-y-5">
      <PageHeader
        title={t('more.title')}
        action={
          <StatusBadge
            tone={isOnline ? 'success' : 'warn'}
            icon={
              isOnline ? (
                <Wifi className="h-3 w-3" aria-hidden />
              ) : (
                <WifiOff className="h-3 w-3" aria-hidden />
              )
            }
          >
            {isOnline
              ? offlineReady
                ? t('offline.ready')
                : t('common.online')
              : t('common.offline')}
          </StatusBadge>
        }
      />

      {swUpdateAvailable && !activeWorkout && (
        <Notice
          tone="brand"
          title={t('toast.updateReady')}
          action={
            <Button
              size="sm"
              variant="primary"
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden />}
              onClick={applySwUpdateSafely}
            >
              {t('toast.updateReady')}
            </Button>
          }
        />
      )}

      {/* Training Tools */}
      <Section title={t('more.trainingTools')}>
        <ListGroup>
          <ListRow
            icon={<FileText className="h-4 w-4" />}
            title={t('more.weeklyReport')}
            subtitle={t('more.weeklyReportSub')}
            onClick={() => setIsWeeklyReportModalOpen(true)}
          />
          <ListRow
            icon={<BookOpen className="h-4 w-4" />}
            title={t('more.exerciseLibrary')}
            subtitle={t('more.exerciseLibrarySub', {
              n: exercises.filter((e) => !e.isArchived).length,
            })}
            onClick={() => setIsExerciseLibraryModalOpen(true)}
          />
          <ListRow
            icon={<HeartPulse className="h-4 w-4" />}
            title={t('more.checkIn')}
            subtitle={t('more.checkInSub')}
            onClick={() => setIsBodyRecoveryModalOpen(true)}
          />
        </ListGroup>
      </Section>

      {/* Profile */}
      <Section title={t('more.profile')}>
        <ListGroup>
          <ListRow
            icon={<User className="h-4 w-4" />}
            title={t('more.personalInfo')}
            subtitle={`${profile.heightCm} ${t('unit.cm')} · ${profile.baselineWeightKg} ${t('unit.kg')}`}
            onClick={() => {
              setProfileDraft(profile);
              navigate('more/profile');
            }}
          />
          <ListRow
            icon={<Target className="h-4 w-4" />}
            title={t('more.goals')}
            subtitle={profile.primaryGoal}
            onClick={() => {
              setProfileDraft(profile);
              navigate('more/profile');
            }}
          />
          <ListRow
            icon={<Dumbbell className="h-4 w-4" />}
            title={t('more.gymAndEquipment')}
            subtitle={`${profile.gymName} · ${t('more.barWeight')}: ${settings.barbellWeightKg} ${t('unit.kg')}`}
            onClick={() => navigate('more/equipment')}
          />
        </ListGroup>
      </Section>

      {/* Preferences */}
      <Section title={t('more.preferences')}>
        <Card className="space-y-3 p-4">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-ink-2">
              {t('more.appearance')}
            </span>
            <Segmented
              label={t('more.appearance')}
              value={settings.theme}
              onChange={(theme) => updateSettings({ theme })}
              options={[
                { value: 'light', label: t('more.themeLight') },
                { value: 'dark', label: t('more.themeDark') },
                { value: 'system', label: t('more.themeSystem') },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                <Globe className="h-3.5 w-3.5" aria-hidden />
                {t('more.language')}
              </span>
              <Segmented
                label={t('more.language')}
                value={settings.language}
                onChange={(language) => updateSettings({ language })}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'th', label: 'ไทย' },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-ink-2">
                {t('more.weightUnits')}
              </span>
              <Segmented
                label={t('more.weightUnits')}
                value={settings.weightUnit}
                onChange={(weightUnit) => updateSettings({ weightUnit })}
                options={[
                  { value: 'kg', label: 'kg' },
                  { value: 'lb', label: 'lb' },
                ]}
              />
            </div>
          </div>
        </Card>

        <ListGroup>
          <ListRow
            icon={<Sliders className="h-4 w-4" />}
            title={t('more.progression')}
            onClick={() => navigate('more/progression')}
          />
        </ListGroup>
      </Section>

      {/* Data */}
      <Section title={t('more.data')}>
        <ListGroup>
          <ListRow
            icon={<Database className="h-4 w-4" />}
            title={t('more.backupRestore')}
            onClick={() => navigate('more/data')}
          />
          <ListRow
            icon={<Download className="h-4 w-4" />}
            title={t('more.installApp')}
            onClick={() => navigate('more/install')}
          />
        </ListGroup>
      </Section>

      {/* About */}
      <Section title={t('more.about')}>
        <ListGroup>
          <ListRow
            icon={<Info className="h-4 w-4" />}
            title="MyStrength v1.0"
            subtitle={t('more.aboutNote')}
          />
        </ListGroup>
      </Section>
    </div>
  );
}
