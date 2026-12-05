import { useState } from 'react';
import {
  Camera,
  Cloud,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { LANGUAGE_META, STATUS_LABELS } from '../shared/i18n.ts';
import type { SessionReportEntry } from '../shared/types.ts';
import { buildExportText, downloadTextFile } from '../utils/reportExport.ts';
import { MyInsightsSection } from './MyInsightsSection.tsx';

interface MyReportsViewProps {
  isSignedIn: boolean;
  cloudReports: SessionReportEntry[];
  sessionReports: SessionReportEntry[];
  userEmail: string | null;
  userDisplayName: string | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  cloudLoading: boolean;
  cloudError: string | null;
  busyReportId: string | null;
  mapsQuotaExceeded: boolean;
  onSignInWithGoogle: () => void;
  onSignOut: () => void;
  onRefreshCloudReports: () => void;
  onOpenReport: (entry: SessionReportEntry) => void;
  onUpdateStatus: (entry: SessionReportEntry, status: SessionReportEntry['localStatus']) => void;
  onDeleteReport: (entry: SessionReportEntry) => void;
  onSaveSessionReportToCloud: (entry: SessionReportEntry) => void;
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
  isSignedIn,
  cloudReports,
  sessionReports,
  userEmail,
  userDisplayName,
  authReady,
  authBusy,
  authError,
  cloudLoading,
  cloudError,
  busyReportId,
  mapsQuotaExceeded,
  onSignInWithGoogle,
  onSignOut,
  onRefreshCloudReports,
  onOpenReport,
  onUpdateStatus,
  onDeleteReport,
  onSaveSessionReportToCloud,
  onStartNewReport,
}: MyReportsViewProps) {
  const [pendingDeleteKey, setPendingDeleteKey] = useState<string | null>(null);

  function renderReportRow(entry: SessionReportEntry, isCloud: boolean) {
    const statusMeta = STATUS_LABELS[entry.report.status];
    const primaryTitle = entry.report.issues[0]?.title || statusMeta.heading;
    const isBusy = busyReportId === entry.id;
    const isLockedResolved = isCloud && entry.localStatus === 'resolved_by_user';

    return (
      <li
        key={`${isCloud ? 'cloud' : 'session'}-${entry.id}`}
        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums">
            <span>{new Date(entry.createdAtIso).toLocaleString()}</span>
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
          {isLockedResolved ? (
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Lock className="w-3 h-3" aria-hidden="true" />
              <span>Marked resolved locally (locked from edits; delete remains available).</span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label htmlFor={`status-${entry.id}`} className="sr-only">
            Local tracking status for {primaryTitle}
          </label>
          <select
            id={`status-${entry.id}`}
            disabled={isBusy || isLockedResolved}
            value={entry.localStatus}
            onChange={(e) =>
              onUpdateStatus(entry, e.target.value as SessionReportEntry['localStatus'])
            }
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-500 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none"
          >
            {LOCAL_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {!isCloud && isSignedIn ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onSaveSessionReportToCloud(entry)}
              className="min-h-[44px] px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Save to cloud</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => onOpenReport(entry)}
            className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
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
            className="min-h-[44px] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>.txt</span>
          </button>

          {isCloud && pendingDeleteKey === `cloud-${entry.id}` ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setPendingDeleteKey(null);
                  onDeleteReport(entry);
                }}
                className="min-h-[44px] px-3 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                Confirm delete
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setPendingDeleteKey(null)}
                className="min-h-[44px] px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                if (isCloud) {
                  setPendingDeleteKey(`cloud-${entry.id}`);
                } else {
                  onDeleteReport(entry);
                }
              }}
              aria-label={`Delete ${primaryTitle}`}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 disabled:opacity-50 rounded-lg transition-colors"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </li>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 md:py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            My reports
          </h1>
          <p className="text-sm text-slate-600">
            Review saved reports, track your personal progress labels, or export clean text copies.
            Local labels never imply government acknowledgement.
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

      {/* Private Account & Cloud Firestore Persistence Panel */}
      <section
        aria-labelledby="account-persistence-heading"
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-3.5 max-w-2xl">
            {isSignedIn ? (
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Cloud className="w-5 h-5 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <h2
                id="account-persistence-heading"
                className="font-display text-base font-semibold text-slate-900"
              >
                {!authReady
                  ? 'Checking account status…'
                  : isSignedIn
                    ? `Signed in as ${userDisplayName || userEmail}`
                    : 'Private cloud history with Google Sign-In'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isSignedIn
                  ? `${userEmail} · Your saved reports are stored in owner-only Cloud Firestore storage. Only reviewed text and metadata are persisted—raw photos and voice notes are never uploaded to Firestore.`
                  : 'Guest analysis works without sign-in and stays exportable as .txt. Sign in with Google to save approved report text privately across refreshes and devices.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isSignedIn ? (
              <>
                <button
                  type="button"
                  disabled={cloudLoading}
                  onClick={onRefreshCloudReports}
                  className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${cloudLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={onSignOut}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 border border-slate-300 rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!authReady || authBusy}
                onClick={onSignInWithGoogle}
                className="min-h-[44px] px-5 py-2.5 bg-blue-800 hover:bg-blue-900 disabled:opacity-60 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{authBusy ? 'Signing in…' : 'Sign in with Google'}</span>
              </button>
            )}
          </div>
        </div>

        {authError ? (
          <p role="alert" className="text-xs text-red-700 pt-1">
            {authError}
          </p>
        ) : null}

        {cloudError ? (
          <p role="alert" className="text-xs text-red-700 pt-1">
            {cloudError}
          </p>
        ) : null}
      </section>

      {/* Owner-Scoped Cloud Saved Reports */}
      {isSignedIn ? (
        <section aria-labelledby="cloud-reports-heading" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="cloud-reports-heading"
              className="font-display text-lg font-semibold text-slate-900"
            >
              Saved cloud reports ({cloudReports.length})
            </h2>
            <p className="text-xs text-slate-500">
              Private to your Google account · persists after refresh
            </p>
          </div>

          {cloudLoading && cloudReports.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 flex items-center justify-center gap-2.5 text-sm text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-blue-800" aria-hidden="true" />
              <span>Loading your private saved reports…</span>
            </div>
          ) : cloudReports.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-800">
                No reports saved to your cloud history yet.
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Analyse a photo, review the findings and complaint draft, and click{' '}
                <strong className="font-medium text-slate-700">Approve &amp; save report</strong> to
                keep a private copy here.
              </p>
              <button
                type="button"
                onClick={onStartNewReport}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 border border-slate-200 rounded-xl transition-colors"
              >
                Start a new report
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {cloudReports.map((entry) => renderReportRow(entry, true))}
            </ul>
          )}
        </section>
      ) : null}

      {/* Unsaved Current Browser Session Reports */}
      <section aria-labelledby="session-reports-heading" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2
            id="session-reports-heading"
            className="font-display text-lg font-semibold text-slate-900"
          >
            {isSignedIn
              ? `Unsaved session drafts (${sessionReports.length})`
              : `Current session reports (${sessionReports.length})`}
          </h2>
          <p className="text-xs text-slate-500">
            Cleared on page refresh unless saved or downloaded as .txt
          </p>
        </div>

        {sessionReports.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800">
              {isSignedIn
                ? 'No unsaved session drafts.'
                : 'No analyses recorded in this browser session yet.'}
            </p>
            {!isSignedIn ? (
              <>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Run a civic issue or accessibility analysis as a guest to review structured
                  findings, edit multilingual complaint text, and export a local copy.
                </p>
                <button
                  type="button"
                  onClick={onStartNewReport}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 border border-slate-200 rounded-xl transition-colors"
                >
                  Start your first report
                </button>
              </>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-4">
            {sessionReports.map((entry) => renderReportRow(entry, false))}
          </ul>
        )}
      </section>

      {/* Checkpoint E: Real User-Scoped My Insights & Optional Opt-In Map */}
      <MyInsightsSection
        isSignedIn={isSignedIn}
        cloudReports={cloudReports}
        mapsQuotaExceeded={mapsQuotaExceeded}
        onOpenReport={onOpenReport}
      />
    </div>
  );
}
