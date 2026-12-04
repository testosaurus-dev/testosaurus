import type { InstallStatusResponse } from './console-install-status';

type FirstReport = NonNullable<InstallStatusResponse['firstReport']>;

export interface ManualAnalysisNotice {
  title: string;
  message: string;
}

const SKIPPED: Readonly<Record<string, ManualAnalysisNotice>> = {
  ai_credit_exhausted: { title: 'Analysis paused', message: "This workspace reached this month's AI sorting limit, so the first report was not analyzed yet. It is analyzed automatically after the monthly reset." },
  ai_report_cap: { title: 'Analysis paused', message: "This month's AI-sorted reports are used, so the first report was not analyzed yet. It is analyzed automatically from the 1st of next month (UTC)." },
  ai_daily_cap: { title: 'Analysis paused', message: 'This workspace reached its daily limit for AI analysis. It resumes after 00:00 UTC; then open the report and choose Re-analyze.' },
  ai_disabled: { title: 'Analysis skipped', message: 'AI analysis is turned off for this app. Turn it on in the app settings, then open the report and choose Re-analyze.' },
  ai_gateway_missing: { title: 'Analysis unavailable', message: 'AI analysis is not available right now. Open the report and choose Re-analyze later.' }
};

export function manualAnalysisNotice(report: FirstReport): ManualAnalysisNotice | null {
  if (report.distillState === 'skipped') {
    return SKIPPED[report.distillError ?? ''] ?? { title: 'Analysis skipped', message: 'AI analysis was skipped for the first report. Open it and choose Re-analyze.' };
  }
  if (report.distillState === 'failed') return { title: 'Analysis failed', message: 'The first report could not be analyzed. Open it and choose Re-analyze.' };
  return null;
}
