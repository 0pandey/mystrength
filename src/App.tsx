import React from 'react';
import {
  BarChart3,
  CalendarRange,
  History,
  Home,
  MoreHorizontal,
  Play,
} from 'lucide-react';
import { AppProvider, useApp, type MainNavTab } from './context/AppContext';
import { useT } from './i18n';
import { HomeScreen } from './components/home/HomeScreen';
import { ProgramScreen } from './components/program/ProgramScreen';
import { ProgressScreen } from './components/progress/ProgressScreen';
import { HistoryScreen } from './components/history/HistoryScreen';
import { MoreScreen } from './components/more/MoreScreen';
import {
  ActiveWorkoutOverlay,
  MinimizedWorkoutBar,
} from './components/workout/ActiveWorkoutOverlay';
import { WorkoutCompletionModal } from './components/workout/WorkoutCompletionModal';
import { BodyRecoveryModal } from './components/modals/BodyRecoveryModal';
import { WeeklyReportModal } from './components/modals/WeeklyReportModal';
import { ExerciseLibraryModal } from './components/common/ExerciseLibraryModal';
import { DesignPlayground } from './components/dev/DesignPlayground';
import { Button, Card, ConfirmDialog, ToastHost } from './components/ui';

function AppShell() {
  const {
    isReady,
    route,
    activeTab,
    setActiveTab,
    activeWorkout,
    isWorkoutLoggerOpen,
    setIsWorkoutLoggerOpen,
    pendingWorkoutConflict,
    confirmReplaceActiveWorkout,
    cancelWorkoutConflict,
    isExerciseLibraryModalOpen,
    setIsExerciseLibraryModalOpen,
  } = useApp();

  const { t } = useT();

  if (route[0] === '__playground') {
    return (
      <>
        <DesignPlayground />
        <ToastHost />
      </>
    );
  }

  const navItems: {
    id: MainNavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: t('nav.home'), icon: Home },
    { id: 'program', label: t('nav.program'), icon: CalendarRange },
    { id: 'progress', label: t('nav.progress'), icon: BarChart3 },
    { id: 'history', label: t('nav.history'), icon: History },
    { id: 'more', label: t('nav.more'), icon: MoreHorizontal },
  ];

  if (!isReady) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-pulse rounded-2xl bg-brand" />
          <span className="text-xs font-medium text-ink-2">{t('common.loading')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-bg text-ink">
      {/* Desktop Left Navigation Rail (>= 1024px) */}
      <aside
        aria-label={t('nav.label')}
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-60 lg:flex-col lg:border-r lg:border-line lg:bg-surface"
      >
        <div className="px-5 pb-4 pt-6">
          <div className="text-lg font-bold tracking-tight">MyStrength</div>
        </div>

        <nav className="flex-1 space-y-1 px-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`press flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-brand-soft text-brand-ink'
                    : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {activeWorkout && !isWorkoutLoggerOpen && (
          <div className="p-3">
            <Card inset className="space-y-2 p-3">
              <div className="text-xs font-semibold text-brand-ink">
                {t('home.workoutInProgress')}
              </div>
              <div className="truncate text-sm font-bold">{activeWorkout.routineName}</div>
              <Button
                size="sm"
                variant="primary"
                block
                icon={<Play className="h-3.5 w-3.5 fill-current" aria-hidden />}
                onClick={() => setIsWorkoutLoggerOpen(true)}
              >
                {t('home.resumeWorkout')}
              </Button>
            </Card>
          </div>
        )}
      </aside>

      {/* Main Content Container */}
      <div className="lg:pl-60">
        <main
          key={activeTab}
          className="anim-fade safe-top page-pad-bottom mx-auto w-full max-w-5xl px-4 pt-3 sm:px-6 lg:px-8 lg:pt-6"
        >
          {activeTab === 'home' && <HomeScreen />}
          {activeTab === 'program' && <ProgramScreen />}
          {activeTab === 'progress' && <ProgressScreen />}
          {activeTab === 'history' && <HistoryScreen />}
          {activeTab === 'more' && <MoreScreen />}
        </main>
      </div>

      {/* Mobile Minimized Active Workout Bar (hidden on Home and >= 1024px) */}
      <MinimizedWorkoutBar />

      {/* Mobile Bottom Navigation Bar (< 1024px) */}
      <nav
        aria-label={t('nav.label')}
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5 px-1 pt-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`press flex min-h-12 flex-col items-center justify-center rounded-control py-1 transition-colors ${
                  isActive ? 'text-brand-ink' : 'text-ink-2 hover:text-ink'
                }`}
              >
                <span
                  className={`flex items-center justify-center rounded-full px-3.5 py-0.5 ${
                    isActive ? 'bg-brand-soft' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="mt-0.5 max-w-full truncate px-1 text-[11px] font-semibold">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Focused Active Workout Interface */}
      <ActiveWorkoutOverlay />

      {/* Unfinished Workout Conflict Protection */}
      <ConfirmDialog
        open={Boolean(pendingWorkoutConflict)}
        title={t('workout.conflictTitle')}
        body={
          pendingWorkoutConflict
            ? t('workout.conflictBody', {
                name: activeWorkout?.routineName ?? '',
                next: pendingWorkoutConflict.routine?.name ?? pendingWorkoutConflict.customTitle ?? '',
              })
            : ''
        }
        confirmLabel={t('workout.conflictReplace')}
        tone="danger"
        onCancel={cancelWorkoutConflict}
        onConfirm={confirmReplaceActiveWorkout}
      />

      {/* Modals & Toasts */}
      <WorkoutCompletionModal />
      <BodyRecoveryModal />
      <WeeklyReportModal />
      <ExerciseLibraryModal
        isOpen={isExerciseLibraryModalOpen}
        onClose={() => setIsExerciseLibraryModalOpen(false)}
      />
      <ToastHost />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
