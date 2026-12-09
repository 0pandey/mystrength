import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  compileWeeklyReport,
  formatWeeklyReportCsv,
  formatWeeklyReportMarkdown,
} from '../../services/reportGenerator';
import { addDaysIso, getWeekStartMonday, toLocalIsoDate } from '../../utils/dates';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function WeeklyReportModal() {
  const {
    isWeeklyReportModalOpen,
    setIsWeeklyReportModalOpen,
    profile,
    settings,
    weeklyTemplate,
    weekOverridesMap,
    routines,
    exercises,
    workouts,
    bodyMeasurements,
    recoveryLogs,
  } = useApp();

  const [weekMonday, setWeekMonday] = useState<string>(() =>
    getWeekStartMonday(toLocalIsoDate())
  );
  const [copied, setCopied] = useState(false);

  const report = useMemo(
    () =>
      compileWeeklyReport({
        weekStartMonday: weekMonday,
        profile,
        settings,
        template: weeklyTemplate,
        weekOverride: weekOverridesMap.get(weekMonday) ?? null,
        routines,
        exercises,
        allWorkouts: workouts,
        bodyMeasurements,
        recoveryLogs,
      }),
    [
      weekMonday,
      profile,
      settings,
      weeklyTemplate,
      weekOverridesMap,
      routines,
      exercises,
      workouts,
      bodyMeasurements,
      recoveryLogs,
    ]
  );

  const chatGptText = useMemo(
    () => formatWeeklyReportMarkdown(report, true),
    [report]
  );

  if (!isWeeklyReportModalOpen) return null;

  const handleCopyForChatGpt = async () => {
    try {
      await navigator.clipboard.writeText(chatGptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = chatGptText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Weekly Training Report Generator"
    >
      <div className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Weekly Training Report (ChatGPT Ready)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Includes explicit plate-only weight convention, every set, PRs & progression reasons
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsWeeklyReportModalOpen(false)}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Week Selector + One-Tap Copy */}
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50 dark:bg-slate-950/40">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setWeekMonday(addDaysIso(weekMonday, -7))}
              className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              aria-label="Previous week"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-center">
              <div className="text-xs font-bold tabular-nums">
                {report.weekStartDate} → {report.weekEndDate}
              </div>
              <div className="text-[11px] text-slate-500">
                {report.scheduleSummary.completedCount} completed ·{' '}
                {report.scheduleSummary.partialCount} partial ·{' '}
                {report.scheduleSummary.skippedCount} skipped
              </div>
            </div>
            <button
              type="button"
              onClick={() => setWeekMonday(addDaysIso(weekMonday, 7))}
              className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              aria-label="Next week"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyForChatGpt}
            className={`w-full h-11 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
              copied
                ? 'bg-emerald-600 text-white'
                : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4" />
                Copied Full Report to Clipboard!
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy Formatted Report for ChatGPT
              </>
            )}
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  `mystrength-report-${report.weekStartDate}.md`,
                  formatWeeklyReportMarkdown(report, false),
                  'text/markdown;charset=utf-8'
                )
              }
              className="py-2 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-blue-500" />
              Export .MD
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  `mystrength-report-${report.weekStartDate}.json`,
                  JSON.stringify(report, null, 2),
                  'application/json;charset=utf-8'
                )
              }
              className="py-2 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-1.5"
            >
              <FileJson className="w-3.5 h-3.5 text-amber-500" />
              Export .JSON
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  `mystrength-sets-${report.weekStartDate}.csv`,
                  formatWeeklyReportCsv(report),
                  'text/csv;charset=utf-8'
                )
              }
              className="py-2 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
              Export .CSV
            </button>
          </div>
        </div>

        {/* Live Report Preview */}
        <div className="flex-1 overflow-y-auto p-4">
          <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed p-3.5 rounded-xl bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800">
            {chatGptText}
          </pre>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5" />
            Generated 100% offline from local IndexedDB
          </span>
          <button
            type="button"
            onClick={() => setIsWeeklyReportModalOpen(false)}
            className="text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
