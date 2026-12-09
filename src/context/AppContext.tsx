import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { MotionConfig } from 'framer-motion';
import type {
  ActiveWorkoutState,
  AppSettings,
  BodyMeasurement,
  CompetitionRecord,
  ExerciseDefinition,
  RecommendationDecision,
  RecoveryLog,
  UserProfile,
  WeeklyProgramTemplate,
  WeekScheduleOverride,
  WeightRecommendation,
  WorkoutRecord,
  WorkoutRoutine,
} from '../types';
import {
  db,
  ensureDatabaseSeeded,
  requestPersistentStorage,
} from '../db/database';
import {
  createInitialWeeklyTemplate,
  INITIAL_APP_SETTINGS,
  INITIAL_USER_PROFILE,
} from '../data/initialSeed';
import {
  finishActiveWorkoutSession,
  makeId,
  startWorkoutSession,
} from '../services/workoutWorkflow';

export type MainNavTab = 'home' | 'program' | 'progress' | 'history' | 'more';
const NAV_TABS: MainNavTab[] = ['home', 'program', 'progress', 'history', 'more'];

function parseHashRoute(): string[] {
  if (typeof window === 'undefined') return ['home'];
  const path = window.location.hash.replace(/^#\/?/, '');
  return (path || 'home').split('/');
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface CompletedWorkoutSummaryModalData {
  record: WorkoutRecord;
  recommendations: WeightRecommendation[];
}

interface AppContextValue {
  isReady: boolean;
  activeTab: MainNavTab;
  setActiveTab: (tab: MainNavTab) => void;
  /** Hash route segments, e.g. ['more','profile']. */
  route: string[];
  navigate: (path: string) => void;
  isWorkoutLoggerOpen: boolean;
  setIsWorkoutLoggerOpen: (open: boolean) => void;
  isBodyRecoveryModalOpen: boolean;
  setIsBodyRecoveryModalOpen: (open: boolean) => void;
  isWeeklyReportModalOpen: boolean;
  setIsWeeklyReportModalOpen: (open: boolean) => void;
  isExerciseLibraryModalOpen: boolean;
  setIsExerciseLibraryModalOpen: (open: boolean) => void;
  completedSummaryModal: CompletedWorkoutSummaryModalData | null;
  setCompletedSummaryModal: (data: CompletedWorkoutSummaryModalData | null) => void;

  // Live reactive DB data
  profile: UserProfile;
  settings: AppSettings;
  exercises: ExerciseDefinition[];
  exercisesMap: Map<string, ExerciseDefinition>;
  routines: WorkoutRoutine[];
  routinesMap: Map<string, WorkoutRoutine>;
  weeklyTemplate: WeeklyProgramTemplate;
  weekOverrides: WeekScheduleOverride[];
  weekOverridesMap: Map<string, WeekScheduleOverride>;
  workouts: WorkoutRecord[];
  trainingWorkouts: WorkoutRecord[]; // excludes baseline_assessment
  baselineAssessment: WorkoutRecord | null;
  activeWorkout: ActiveWorkoutState | null;
  bodyMeasurements: BodyMeasurement[];
  latestBodyWeightKg: number;
  recoveryLogs: RecoveryLog[];
  competitionRecords: CompetitionRecord[];
  recommendationDecisions: RecommendationDecision[];

  // Offline / PWA / Storage state
  isOnline: boolean;
  offlineReady: boolean;
  swUpdateAvailable: boolean;
  applySwUpdateSafely: () => void;
  installPromptEvent: BeforeInstallPromptEvent | null;
  triggerInstallPrompt: () => Promise<boolean>;
  isStandaloneInstalled: boolean;
  storagePersisted: boolean | null;

  // Actions
  startRoutineWorkout: (routine: WorkoutRoutine | null, customTitle?: string, date?: string) => Promise<void>;
  pendingWorkoutConflict: {
    routine: WorkoutRoutine | null;
    customTitle?: string;
    date?: string;
  } | null;
  confirmReplaceActiveWorkout: () => Promise<void>;
  cancelWorkoutConflict: () => void;
  completeCurrentWorkout: () => Promise<void>;
  applyRecommendation: (
    rec: WeightRecommendation,
    decision: 'accepted' | 'rejected' | 'overridden',
    overrideWeightKg?: number
  ) => Promise<void>;
  acceptAllSuitableRecommendations: (recs: WeightRecommendation[]) => Promise<number>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [route, setRoute] = useState<string[]>(parseHashRoute);
  const [isWorkoutLoggerOpenState, setLoggerOpenState] = useState(false);
  const activeTab: MainNavTab = (NAV_TABS as string[]).includes(route[0])
    ? (route[0] as MainNavTab)
    : 'home';

  const navigate = (path: string) => {
    if (path === route.join('/')) return;
    window.history.pushState({}, '', `#/${path}`);
    setRoute(path.split('/'));
  };
  const setActiveTab = (tab: MainNavTab) => navigate(tab);

  const setIsWorkoutLoggerOpen = (open: boolean) => {
    if (open && !isWorkoutLoggerOpenState) {
      window.history.pushState({ workout: true }, '', window.location.href);
      setLoggerOpenState(true);
    } else if (!open && isWorkoutLoggerOpenState) {
      setLoggerOpenState(false);
      if (window.history.state?.workout) window.history.back();
    }
  };
  const isWorkoutLoggerOpen = isWorkoutLoggerOpenState;

  const [pendingWorkoutConflict, setPendingWorkoutConflict] = useState<{
    routine: WorkoutRoutine | null;
    customTitle?: string;
    date?: string;
  } | null>(null);
  const completingRef = useRef(false);

  // Browser Back / Forward support
  useEffect(() => {
    const onPop = () => {
      setRoute(parseHashRoute());
      setLoggerOpenState(Boolean(window.history.state?.workout));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [isBodyRecoveryModalOpen, setIsBodyRecoveryModalOpen] = useState(false);
  const [isWeeklyReportModalOpen, setIsWeeklyReportModalOpen] = useState(false);
  const [isExerciseLibraryModalOpen, setIsExerciseLibraryModalOpen] = useState(false);
  const [completedSummaryModal, setCompletedSummaryModal] =
    useState<CompletedWorkoutSummaryModalData | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineReady, setOfflineReady] = useState(false);
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const [swUpdateFn, setSwUpdateFn] = useState<(() => Promise<void>) | null>(null);
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandaloneInstalled, setIsStandaloneInstalled] = useState(false);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);

  // Seed DB once on mount & request persistent storage
  useEffect(() => {
    let mounted = true;
    ensureDatabaseSeeded()
      .then(async () => {
        if (!mounted) return;
        setIsReady(true);
        const persistRes = await requestPersistentStorage();
        if (mounted && persistRes.supported) {
          setStoragePersisted(persistRes.persisted);
        }
      })
      .catch((err) => {
        console.error('Database initialization error:', err);
        if (mounted) setIsReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Online/offline listeners, PWA install prompt, standalone mode check, & safe SW registration
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    const checkStandalone = () => {
      const standalone =
        window.matchMedia?.('(display-mode: standalone)').matches ||
        Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
      setIsStandaloneInstalled(standalone);
    };
    checkStandalone();

    // Check CacheStorage / ServiceWorker readiness
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => {
          if (keys.length > 0) setOfflineReady(true);
        })
        .catch(() => {});
    }

    // Dynamic virtual:pwa-register registration (safe prompt mode: never auto-reloads!)
    import('virtual:pwa-register')
      .then(({ registerSW }) => {
        const updateSW = registerSW({
          immediate: true,
          onOfflineReady() {
            setOfflineReady(true);
          },
          onNeedRefresh() {
            setSwUpdateAvailable(true);
          },
          onRegisteredSW() {
            if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
              setOfflineReady(true);
            }
          },
        });
        setSwUpdateFn(() => updateSW);
      })
      .catch(() => {
        // Fallback during test environment where virtual module may not run
      });

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const profileData = useLiveQuery(() => db.profile.get('default'), [], INITIAL_USER_PROFILE);
  const settingsData = useLiveQuery(() => db.settings.get('default'), [], INITIAL_APP_SETTINGS);
  const exercises = useLiveQuery(() => db.exercises.toArray(), [], [] as ExerciseDefinition[]);
  const routines = useLiveQuery(() => db.routines.toArray(), [], [] as WorkoutRoutine[]);
  const weeklyTemplateData = useLiveQuery(
    () => db.weeklyTemplates.get('default'),
    [],
    createInitialWeeklyTemplate()
  );
  const weekOverrides = useLiveQuery(
    () => db.weekOverrides.toArray(),
    [],
    [] as WeekScheduleOverride[]
  );
  const workouts = useLiveQuery(
    () => db.workouts.orderBy('startedAt').reverse().toArray(),
    [],
    [] as WorkoutRecord[]
  );
  const activeWorkoutData = useLiveQuery(() => db.activeWorkout.get('current'), [], undefined);
  const bodyMeasurements = useLiveQuery(
    () => db.bodyMeasurements.orderBy('date').reverse().toArray(),
    [],
    [] as BodyMeasurement[]
  );
  const recoveryLogs = useLiveQuery(
    () => db.recoveryLogs.orderBy('date').reverse().toArray(),
    [],
    [] as RecoveryLog[]
  );
  const competitionRecords = useLiveQuery(
    () => db.competitionRecords.orderBy('date').reverse().toArray(),
    [],
    [] as CompetitionRecord[]
  );
  const recommendationDecisions = useLiveQuery(
    () => db.recommendationDecisions.orderBy('decidedAt').reverse().toArray(),
    [],
    [] as RecommendationDecision[]
  );

  const profile = profileData ?? INITIAL_USER_PROFILE;
  const settings = settingsData ?? INITIAL_APP_SETTINGS;
  const weeklyTemplate = weeklyTemplateData ?? createInitialWeeklyTemplate();
  const activeWorkout = activeWorkoutData ?? null;

  // Sync <html lang> with selected language for Thai typography & accessibility
  useEffect(() => {
    document.documentElement.lang = settings.language;
  }, [settings.language]);

  // Apply theme (light / dark / system) deterministically to <html>
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && Boolean(media?.matches));
      root.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    if (settings.theme === 'system' && media) {
      media.addEventListener('change', applyTheme);
      return () => media.removeEventListener('change', applyTheme);
    }
  }, [settings.theme]);

  const exercisesMap = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const routinesMap = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);
  const weekOverridesMap = useMemo(
    () => new Map(weekOverrides.map((o) => [o.weekStartDate, o])),
    [weekOverrides]
  );

  const trainingWorkouts = useMemo(
    () => workouts.filter((w) => w.kind !== 'baseline_assessment'),
    [workouts]
  );

  const baselineAssessment = useMemo(
    () => workouts.find((w) => w.kind === 'baseline_assessment') ?? null,
    [workouts]
  );

  const latestBodyWeightKg = useMemo(() => {
    const withWeight = bodyMeasurements.find((m) => typeof m.weightKg === 'number');
    return withWeight?.weightKg ?? profile.baselineWeightKg;
  }, [bodyMeasurements, profile.baselineWeightKg]);

  const startRoutineWorkout = async (
    routine: WorkoutRoutine | null,
    customTitle?: string,
    date?: string
  ) => {
    if (activeWorkout) {
      if (routine && activeWorkout.routineId === routine.id) {
        setIsWorkoutLoggerOpen(true);
        return;
      }
      setPendingWorkoutConflict({ routine, customTitle, date });
      return;
    }
    await startWorkoutSession({
      routine,
      customTitle,
      date,
      exercisesMap,
      workouts,
      recoveryLogs,
      settings,
    });
    setIsWorkoutLoggerOpen(true);
  };

  const confirmReplaceActiveWorkout = async () => {
    if (!pendingWorkoutConflict) return;
    const { routine, customTitle, date } = pendingWorkoutConflict;
    setPendingWorkoutConflict(null);
    await startWorkoutSession({
      routine,
      customTitle,
      date,
      exercisesMap,
      workouts,
      recoveryLogs,
      settings,
    });
    setIsWorkoutLoggerOpen(true);
  };

  const cancelWorkoutConflict = () => {
    setPendingWorkoutConflict(null);
  };

  const completeCurrentWorkout = async () => {
    if (!activeWorkout || completingRef.current) return;
    completingRef.current = true;
    try {
      const { record, nextRecommendations } = await finishActiveWorkoutSession({
        active: activeWorkout,
        latestBodyWeightKg,
      });
      setIsWorkoutLoggerOpen(false);
      setCompletedSummaryModal({
        record,
        recommendations: nextRecommendations,
      });
    } finally {
      completingRef.current = false;
    }
  };

  const applyRecommendation = async (
    rec: WeightRecommendation,
    decision: 'accepted' | 'rejected' | 'overridden',
    overrideWeightKg?: number
  ) => {
    const now = new Date().toISOString();
    const appliedWeightKg =
      decision === 'overridden' && typeof overrideWeightKg === 'number'
        ? Math.max(0, overrideWeightKg)
        : decision === 'accepted'
          ? rec.suggestedWeightKg
          : rec.currentTargetWeightKg;

    await db.transaction('rw', [db.routines, db.recommendationDecisions], async () => {
      if ((decision === 'accepted' || decision === 'overridden') && rec.routineId) {
        const routine = await db.routines.get(rec.routineId);
        if (routine) {
          const updatedExercises = routine.exercises.map((item) => {
            if (item.exerciseId !== rec.exerciseId) return item;
            return {
              ...item,
              recommendedWeightKg: appliedWeightKg,
              targetReps:
                decision === 'accepted' && typeof rec.suggestedTargetReps === 'number'
                  ? rec.suggestedTargetReps
                  : item.targetReps,
              isCalibrated: true,
            };
          });
          await db.routines.update(routine.id, {
            exercises: updatedExercises,
            updatedAt: now,
          });
        }
      }

      await db.recommendationDecisions.put({
        id: makeId('recdec'),
        decidedAt: now,
        exerciseId: rec.exerciseId,
        routineId: rec.routineId,
        previousWeightKg: rec.previousWeightKg ?? rec.currentTargetWeightKg,
        suggestedWeightKg: rec.suggestedWeightKg,
        appliedWeightKg,
        decision,
        reasonSnapshot: rec.reason,
      });
    });
  };

  const acceptAllSuitableRecommendations = async (
    recs: WeightRecommendation[]
  ): Promise<number> => {
    const actionable = recs.filter(
      (r) =>
        (r.action === 'increase' || r.action === 'decrease' || r.suggestedTargetReps) &&
        (r.suggestedWeightKg !== r.currentTargetWeightKg || Boolean(r.suggestedTargetReps))
    );
    for (const rec of actionable) {
      await applyRecommendation(rec, 'accepted');
    }
    return actionable.length;
  };

  const updateSettings = async (patch: Partial<AppSettings>) => {
    await db.settings.put({
      ...settings,
      ...patch,
      id: 'default',
      updatedAt: new Date().toISOString(),
    });
  };

  const applySwUpdateSafely = () => {
    // NEVER reload during an active workout!
    if (activeWorkout) return;
    if (swUpdateFn) {
      swUpdateFn().catch(() => {});
    } else {
      window.location.reload();
    }
  };

  const triggerInstallPrompt = async (): Promise<boolean> => {
    if (!installPromptEvent) return false;
    await installPromptEvent.prompt();
    const choice = await installPromptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPromptEvent(null);
      return true;
    }
    return false;
  };

  const value: AppContextValue = {
    isReady,
    activeTab,
    setActiveTab,
    route,
    navigate,
    isWorkoutLoggerOpen,
    setIsWorkoutLoggerOpen,
    isBodyRecoveryModalOpen,
    setIsBodyRecoveryModalOpen,
    isWeeklyReportModalOpen,
    setIsWeeklyReportModalOpen,
    isExerciseLibraryModalOpen,
    setIsExerciseLibraryModalOpen,
    completedSummaryModal,
    setCompletedSummaryModal,
    profile,
    settings,
    exercises,
    exercisesMap,
    routines,
    routinesMap,
    weeklyTemplate,
    weekOverrides,
    weekOverridesMap,
    workouts,
    trainingWorkouts,
    baselineAssessment,
    activeWorkout,
    bodyMeasurements,
    latestBodyWeightKg,
    recoveryLogs,
    competitionRecords,
    recommendationDecisions,
    isOnline,
    offlineReady,
    swUpdateAvailable,
    applySwUpdateSafely,
    installPromptEvent,
    triggerInstallPrompt,
    isStandaloneInstalled,
    storagePersisted,
    startRoutineWorkout,
    pendingWorkoutConflict,
    confirmReplaceActiveWorkout,
    cancelWorkoutConflict,
    completeCurrentWorkout,
    applyRecommendation,
    acceptAllSuitableRecommendations,
    updateSettings,
  };

  return (
    <MotionConfig reducedMotion="user">
      <AppContext.Provider value={value}>{children}</AppContext.Provider>
    </MotionConfig>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
