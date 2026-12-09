import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileJson,
  FileSpreadsheet,
  FileText,
  Settings,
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
  EmptyState,
  IconButton,
  PageHeader,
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

export function ReportScreen({ onOpenSettings }: { onOpenSettings: () => void }) {
  const {
    profile,
    settings,
    weeklyTemplate,
    weekOverridesMap,
    routines,
    exercises,
    workouts,
    bodyMeasurements,
    recoveryLogs,
    setActiveTab,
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

  const recordedDaysCount = useMemo(() => {
    const dates = new Set(
      report.workouts
        .filter(
          (w) =>
            w.status !== 'skipped' &&
            (w.exercises.some((e) => e.sets.some((s) => s.completed)) ||
              Boolean(w.running?.completed))
        )
        .map((w) => w.date)
    );
    return dates.size;
  }, [report.workouts]);

  const totalSetsCount = useMemo(
    () =>
      report.workouts.reduce(
        (sum, w) =>
          sum +
          w.exercises.reduce(
            (es, ex) => es + ex.sets.filter((s) => s.completed).length,
            0
          ),
        0
      ),
    [report.workouts]
  );

  const chatGptText = useMemo(
    () => formatWeeklyReportMarkdown(report, true),
    [report]
  );

  const handleCopyForAi = async () => {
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
    <div className="space-y-4">
      <PageHeader
        title={t('report.title')}
        action={
          <IconButton label={t('nav.settings')} onClick={onOpenSettings}>
            <Settings className="h-5 w-5" />
          </IconButton>
        }
      />

      {/* Week Switcher */}
      <Card className="flex items-center justify-between gap-2 p-2">
        <IconButton
          label={t('common.back')}
          onClick={() => setWeekMonday(addDaysIso(weekMonday, -7))}
        >
          <ChevronLeft className="h-5 w-5" />
        </IconButton>
        <div className="text-center text-sm font-bold tabular-nums">
          {report.weekStartDate} — {report.weekEndDate}
        </div>
        <IconButton
          label="Next"
          onClick={() => setWeekMonday(addDaysIso(weekMonday, 7))}
        >
          <ChevronRight className="h-5 w-5" />
        </IconButton>
      </Card>

      {recordedDaysCount === 0 && report.workouts.length === 0 ? (
        <Card>
          <EmptyState
            title="No training recorded this week."
            body="Record sets in Log to generate your weekly AI report."
            action={
              <Button variant="primary" onClick={() => setActiveTab('log')}>
                {t('nav.log')}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <Card className="grid grid-cols-3 gap-3 p-4">
            <Stat label={t('nav.log')} value={recordedDaysCount} unit={t('unit.days', { n: recordedDaysCount }).replace(/^\d+\s*/, '')} />
            <Stat label={t('summary.setsCompleted')} value={totalSetsCount} />
            <Stat label={t('report.prs')} value={report.personalRecordsThisWeek.length} />
          </Card>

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
            onClick={handleCopyForAi}
          >
            {copied ? t('report.copiedChatGpt') : t('report.copyChatGpt')}
          </Button>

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

          <Card className="space-y-2 p-4">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowPreview(!showPreview)}
            >
              {showPreview ? t('report.hidePreview') : t('report.showPreview')}
            </Button>
            {showPreview && (
              <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-control border border-line bg-surface-2 p-3.5 font-mono text-xs leading-relaxed text-ink">
                {chatGptText}
              </pre>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
