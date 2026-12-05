import {
  BarChart3,
  Camera,
  CloudOff,
  Download,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import { LANGUAGE_META, STATUS_LABELS } from '../shared/i18n.ts';
import type { SessionReportEntry } from '../shared/types.ts';
import { buildExportText, downloadTextFile } from '../utils/reportExport.ts';

interface MyReportsViewProps {
  reports: SessionReportEntry[];
  onOpenReport: (entry: SessionReportEntry) => void;
  onUpdateStatus: (id: string, status: SessionReportEntry['localStatus']) => void;
  onDeleteReport: (id: string) => void;
  onStartNewReport: () => void;
}

const LOCAL_STATUS_OPTIONS: Array<{
  value: SessionReportEntry['localStatus'];
  label: string;
}> = [
  { value: 'draft', label: 'Draft' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'shared', label: 'Shared by me' },
  { value: 'resolved_by_user', label: 'Resolved (user noted)' },
];

export function MyReportsView({
  reports,
  onOpenReport,
  onUpdateStatus,
  onDeleteReport,
  onStartNewReport,
}: MyReportsViewProps) {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 md:py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            My reports
          </h1>
          <p className="text-sm text-slate-600">
            Review, update local progress labels, or export reports generated during your current
            guest session.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNewReport}
          className="min-h-[44px] px-5 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Camera className="w-4 h-4" aria-hidden="true" />
          <span>New analysis</span>
        </button>
      </div>

      {/* Honest Checkpoint D Persistence Slot */}
      <section
        aria-labelledby="persistence-slot-heading"
        className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row md:items-start justify-between gap-5"
      >
        <div className="flex items-start gap-3.5 max-w-2xl">
          <CloudOff className="w-5 h-5 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1.5">
            <h2
              id="persistence-slot-heading"
              className="font-display text-base font-semibold text-slate-900"
            >
              Cloud persistence &amp; Google Sign-In — Checkpoint D slot
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Owner-only Cloud Firestore storage with Google Sign-In is planned for Checkpoint D
              after operator approval. NagarLens never uses a public writable database. In this R0
              build, reports below live only in your active browser session—use{' '}
              <strong className="font-medium text-slate-800">Download .txt</strong> to keep a
              permanent local copy.
            </p>
          </div>
        </div>
      </section>

      {/* Current Browser Session Reports */}
      <section aria-labelledby="session-reports-heading" className="space-y-4">
        <h2
          id="session-reports-heading"
          className="font-display text-lg font-semibold text-slate-900"
        >
          Current session reports ({reports.length})
        </h2>

        {reports.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800">
              No analyses recorded in this browser session yet.
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Run a civic issue or accessibility analysis to review structured findings, edit
              multilingual complaint text, and export a local copy.
            </p>
            <button
              type="button"
              onClick={onStartNewReport}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 border border-slate-200 rounded-xl transition-colors"
            >
              Start your first report
            </button>
          </div>
        ) : (
          <ul className="space-y-4">
            {reports.map((entry) => {
              const statusMeta = STATUS_LABELS[entry.report.status];
              const primaryTitle =
                entry.report.issues[0]?.title || statusMeta.heading;
              return (
                <li
                  key={entry.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums">
                      <span>{new Date(entry.createdAtIso).toLocaleTimeString()}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {entry.mode === 'accessibility' ? 'Accessibility check' : 'Civic issue'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.report.status.replace(/_/g, ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{LANGUAGE_META[entry.language].englishLabel}</span>
                      {entry.locality ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[200px]">{entry.locality}</span>
                        </>
                      ) : null}
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {primaryTitle}
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-2 max-w-2xl">
                      {entry.report.status_summary}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <label htmlFor={`status-${entry.id}`} className="sr-only">
                      Local tracking status for {primaryTitle}
                    </label>
                    <select
                      id={`status-${entry.id}`}
                      value={entry.localStatus}
                      onChange={(e) =>
                        onUpdateStatus(
                          entry.id,
                          e.target.value as SessionReportEntry['localStatus'],
                        )
                      }
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none"
                    >
                      {LOCAL_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => onOpenReport(entry)}
                      className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const content = buildExportText({
                          language: entry.language,
                          complaintDraft: entry.editedComplaints[entry.language] || '',
                          report: entry.report,
                          locality: entry.locality,
                          coordinates: entry.coordinates,
                          requestId: entry.requestId,
                        });
                        downloadTextFile(
                          `nagarlens-draft-${entry.language}-${entry.requestId}.txt`,
                          content,
                        );
                      }}
                      className="min-h-[40px] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>.txt</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteReport(entry.id)}
                      aria-label={`Remove ${primaryTitle} from session`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Retained Checkpoint E My Insights Slot */}
      <section
        aria-labelledby="insights-slot-heading"
        className="bg-slate-100/80 border border-slate-200 rounded-2xl p-6 flex items-start gap-3.5"
      >
        <BarChart3 className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2
            id="insights-slot-heading"
            className="font-display text-sm font-semibold text-slate-900"
          >
            My Insights &amp; optional read-only authority lookup — Checkpoint E slot
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
            Personal category/priority summaries from your own saved reports and optional opt-in
            location map views will be added in Checkpoint E. No invented community impact metrics
            are shown here.
          </p>
        </div>
      </section>
    </div>
  );
}
