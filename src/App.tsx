import React from 'react';
import {
  BarChart3,
  CalendarRange,
  History,
  Home,
  MoreHorizontal,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { AppProvider, useApp, type MainNavTab } from './context/AppContext';
import { tr } from './i18n/translations';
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

function AppShell() {
  const {
    isReady,
    activeTab,
    setActiveTab,
    settings,
    isExerciseLibraryModalOpen,
    setIsExerciseLibraryModalOpen,
  } = useApp();

  const lang = settings.language;

  const navItems: {
    id: MainNavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: tr(lang, 'navHome'), icon: Home },
    { id: 'program', label: tr(lang, 'navProgram'), icon: CalendarRange },
    { id: 'progress', label: tr(lang, 'navProgress'), icon: BarChart3 },
    { id: 'history', label: tr(lang, 'navHistory'), icon: History },
    { id: 'more', label: tr(lang, 'navMore'), icon: MoreHorizontal },
  ];

  if (!isReady) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-[#090d16]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-600 animate-pulse" />
          <span className="text-xs font-semibold text-slate-500">
            Loading MyStrength...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6fb] dark:bg-[#090d16] text-slate-900 dark:text-slate-50">
      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-3.5 sm:px-6 safe-top safe-main-scroll pt-3">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {activeTab === 'home' && <HomeScreen />}
            {activeTab === 'program' && <ProgramScreen />}
            {activeTab === 'progress' && <ProgressScreen />}
            {activeTab === 'history' && <HistoryScreen />}
            {activeTab === 'more' && <MoreScreen />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Minimized Active Workout Resume Pill */}
      <MinimizedWorkoutBar />

      {/* Modern Bottom Navigation Bar */}
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/90 safe-bottom-nav"
      >
        <div className="max-w-3xl mx-auto grid grid-cols-5 px-2 pt-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition-colors relative ${
                  isActive
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <div
                  className={`px-3.5 py-1 rounded-full transition-colors ${
                    isActive ? 'bg-blue-600/12 dark:bg-blue-500/15' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold mt-0.5 truncate max-w-full px-1">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Focused Active Workout Interface */}
      <ActiveWorkoutOverlay />

      {/* Modals */}
      <WorkoutCompletionModal />
      <BodyRecoveryModal />
      <WeeklyReportModal />
      <ExerciseLibraryModal
        isOpen={isExerciseLibraryModalOpen}
        onClose={() => setIsExerciseLibraryModalOpen(false)}
      />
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
