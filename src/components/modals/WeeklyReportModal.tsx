import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileJson,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import {
  compileWeeklyReport,
  formatWeeklyReportCsv,
  formatWeeklyReportMarkdown,
} from '../../services/reportGenerator';
import { addDaysIso, getWeekStartMonday, toLocalIsoDate } from '../../utils/dates';
import {
  Button,
  Card,
  IconButton,
  Sheet,
  Stat,
  toast,
} from '../ui';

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
  const { t } = useT();

  const [weekMonday, setWeekMonday] = useState<string>(() =>
    getWeekStartMonday(toLocalIsoDate())
  );
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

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

  const handleCopyForChatGpt = async () => {
    try {
      await navigator.clipboard.writeText(chatGptText);
      setCopied(true);
      toast(t('report.copiedChatGpt'));
      setTimeout(() => setCopied(false), 2500);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = chatGptText;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopied(true);
        toast(t('report.copiedChatGpt'));
        setTimeout(() => setCopied(false), 2500);
      } catch {
        toast(t('common.error'), 'error');
      }
    }
  };

  return (
    <Sheet
      open={isWeeklyReportModalOpen}
      onClose={() => setIsWeeklyReportModalOpen(false)}
      title={t('report.title')}
      size="lg"
    >
      <div className="space-y-4">
        {/* Week Switcher */}
        <div className="flex items-center justify-between gap-2">
          <IconButton
            label={t('common.back')}
            onClick={() => setWeekMonday(addDaysIso(weekMonday, -7))}
          >
            <ChevronLeft className="h-4 w-4" />
          </IconButton>
          <div className="text-center text-sm font-bold tabular-nums">
            {report.weekStartDate} — {report.weekEndDate}
          </div>
          <IconButton
            label="Next"
            onClick={() => setWeekMonday(addDaysIso(weekMonday, 7))}
          >
            <ChevronRight className="h-4 w-4" />
          </IconButton>
        </div>

        {/* Concise Training Summary */}
        <Card inset className="grid grid-cols-3 gap-3 p-3.5">
          <Stat
            label={t('report.completed')}
            value={`${report.scheduleSummary.completedCount}/${report.scheduleSummary.plannedCount}`}
          />
          <Stat
            label={t('home.bodyWeight')}
            value={report.athleteSummary.latestWeightKg}
            unit={t('unit.kg')}
          />
          <Stat
            label={t('report.prs')}
            value={report.personalRecordsThisWeek.length}
          />
        </Card>

        {/* Primary Action: Copy for ChatGPT */}
        <Button
          variant={copied ? 'success' : 'primary'}
          size="lg"
          block
          icon={
            copied ? (
              <Check className="h-4 w-4" aria-hidden />
            ) : (
              <Copy className="h-4 w-4" aria-hidden />
            )
          }
          onClick={handleCopyForChatGpt}
        >
          {copied ? t('report.copiedChatGpt') : t('report.copyChatGpt')}
        </Button>

        {/* Export Formats */}
        <div className="grid grid-cols-3 gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<FileText className="h-3.5 w-3.5 text-brand-ink" aria-hidden />}
            onClick={() =>
              triggerDownload(
                `mystrength-report-${report.weekStartDate}.md`,
                formatWeeklyReportMarkdown(report, false),
                'text/markdown;charset=utf-8'
              )
            }
          >
            Markdown
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={<FileJson className="h-3.5 w-3.5 text-warn" aria-hidden />}
            onClick={() =>
              triggerDownload(
                `mystrength-report-${report.weekStartDate}.json`,
                JSON.stringify(report, null, 2),
                'application/json;charset=utf-8'
              )
            }
          >
            JSON
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={<FileSpreadsheet className="h-3.5 w-3.5 text-success" aria-hidden />}
            onClick={() =>
              triggerDownload(
                `mystrength-sets-${report.weekStartDate}.csv`,
                formatWeeklyReportCsv(report),
                'text/csv;charset=utf-8'
              )
            }
          >
            CSV
          </Button>
        </div>

        {/* Collapsible Full Report Preview */}
        <div className="space-y-2 border-t border-line pt-3">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowPreview(!showPreview)}
          >
            {showPreview ? t('report.hidePreview') : t('report.showPreview')}
          </Button>
          {showPreview && (
            <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-control border border-line bg-surface-2 p-3.5 font-mono text-xs leading-relaxed text-ink">
              {chatGptText}
            </pre>
          )}
        </div>
      </div>
    </Sheet>
  );
}
