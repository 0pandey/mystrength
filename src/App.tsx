import React, { useState } from 'react';
import {
  BarChart3,
  CalendarRange,
  FileText,
  History,
  NotebookPen,
  Settings,
} from 'lucide-react';
import { AppProvider, useApp, type MainNavTab } from './context/AppContext';
import { useT } from './i18n';
import { LogScreen } from './components/log/LogScreen';
import { ProgramScreen } from './components/program/ProgramScreen';
import { HistoryScreen } from './components/history/HistoryScreen';
import { ProgressScreen } from './components/progress/ProgressScreen';
import { ReportScreen } from './components/report/ReportScreen';
import { MoreScreen } from './components/more/MoreScreen';
import { BodyRecoveryModal } from './components/modals/BodyRecoveryModal';
import { ExerciseLibraryModal } from './components/common/ExerciseLibraryModal';
import { DesignPlayground } from './components/dev/DesignPlayground';
import { IconButton, Sheet, ToastHost } from './components/ui';

function AppShell() {
  const {
    isReady,
    route,
    activeTab,
    setActiveTab,
    isExerciseLibraryModalOpen,
    setIsExerciseLibraryModalOpen,
  } = useApp();

  const { t } = useT();
  const [settingsOpen, setSettingsOpen] = useState(false);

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
    { id: 'log', label: t('nav.log'), icon: NotebookPen },
    { id: 'plan', label: t('nav.plan'), icon: CalendarRange },
    { id: 'history', label: t('nav.history'), icon: History },
    { id: 'progress', label: t('nav.progress'), icon: BarChart3 },
    { id: 'report', label: t('nav.report'), icon: FileText },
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
        <div className="flex items-center justify-between px-5 pb-4 pt-6">
          <div className="text-lg font-bold tracking-tight">MyStrength</div>
          <IconButton label={t('nav.settings')} onClick={() => setSettingsOpen(true)}>
            <Settings className="h-5 w-5" />
          </IconButton>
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
      </aside>

      {/* Main Content Container */}
      <div className="lg:pl-60">
        <main
          key={activeTab}
          className="anim-fade safe-top page-pad-bottom mx-auto w-full max-w-5xl px-4 pt-3 sm:px-6 lg:px-8 lg:pt-6"
        >
          {activeTab === 'log' && (
            <LogScreen onOpenSettings={() => setSettingsOpen(true)} />
          )}
          {activeTab === 'plan' && <ProgramScreen />}
          {activeTab === 'history' && <HistoryScreen />}
          {activeTab === 'progress' && <ProgressScreen />}
          {activeTab === 'report' && (
            <ReportScreen onOpenSettings={() => setSettingsOpen(true)} />
          )}
        </main>
      </div>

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

      {/* Settings Sheet (accessible via gear icon) */}
      <Sheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={t('nav.settings')}
        size="lg"
      >
        <MoreScreen />
      </Sheet>

      <BodyRecoveryModal />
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
