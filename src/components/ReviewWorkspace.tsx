import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  HelpCircle,
  Info,
  Loader2,
  Lock,
  LogIn,
  MinusCircle,
  RotateCcw,
  Save,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  LANGUAGE_META,
  PRIORITY_LABELS,
  STATUS_LABELS,
  UI_COPY,
} from '../shared/i18n.ts';
import { REPORT_LANGUAGES } from '../shared/types.ts';
import type {
  AgentTraceEvent,
  CivicAnalysisReport,
  ComplaintTranslations,
  Coordinates,
  PriorityLevel,
  ReportLanguage,
} from '../shared/types.ts';
import {
  buildExportText,
  copyTextToClipboard,
  downloadTextFile,
} from '../utils/reportExport.ts';
import { AgentTracePanel } from './AgentTracePanel.tsx';
import { AuthorityLookupPanel } from './AuthorityLookupPanel.tsx';

interface ReviewWorkspaceProps {
  report: CivicAnalysisReport;
  editedComplaints: ComplaintTranslations;
  onEditComplaint: (lang: ReportLanguage, nextText: string) => void;
  language: ReportLanguage;
  onLanguageChange: (lang: ReportLanguage) => void;
  locality: string;
  coordinates: Coordinates | null;
  imagePreviewUrl: string | null;
  trace: AgentTraceEvent[];
  requestId: string;
  model: string;
  isSignedIn: boolean;
  userEmail: string | null;
  authBusy: boolean;
  authError: string | null;
  isSavedToCloud: boolean;
  isCloudSaving: boolean;
  hasUnsavedCloudDraftEdits: boolean;
  isLockedResolved: boolean;
  cloudError: string | null;
  onSignInToSave: () => void;
  onSaveToCloud: () => void;
  onSaveCloudDraftEdits: () => void;
  onStartNew: () => void;
  onBackToMyReports?: () => void;
  onAnnounce: (msg: string) => void;
}

function PriorityIndicator({ priority }: { priority: PriorityLevel }) {
  const info = PRIORITY_LABELS[priority];
  switch (priority) {
    case 'urgent':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-800">
          <AlertOctagon className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{info.label}</span>
        </span>
      );
    case 'high':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{info.label}</span>
        </span>
      );
    case 'medium':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
          <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{info.label}</span>
        </span>
      );
    case 'low':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <MinusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{info.label}</span>
        </span>
      );
  }
}

export function ReviewWorkspace({
  report,
  editedComplaints,
  onEditComplaint,
  language,
  onLanguageChange,
  locality,
  coordinates,
  imagePreviewUrl,
  trace,
  requestId,
  model,
  isSignedIn,
  userEmail,
  authBusy,
  authError,
  isSavedToCloud,
  isCloudSaving,
  hasUnsavedCloudDraftEdits,
  isLockedResolved,
  cloudError,
  onSignInToSave,
  onSaveToCloud,
  onSaveCloudDraftEdits,
  onStartNew,
  onBackToMyReports,
  onAnnounce,
}: ReviewWorkspaceProps) {
  const [copied, setCopied] = useState(false);

  const copy = UI_COPY[language];
  const langMeta = LANGUAGE_META[language];
  const statusMeta = STATUS_LABELS[report.status];
  const currentDraft = editedComplaints[language] || '';

  async function handleCopyDraft() {
    const cleanDraft = currentDraft.trim();
    const textToCopy = cleanDraft
      ? `${cleanDraft}\n\n[${copy.notSubmittedBanner}]`
      : buildExportText({
          language,
          complaintDraft: currentDraft,
          report,
          locality,
          coordinates,
          requestId,
        });
    const ok = await copyTextToClipboard(textToCopy);
    if (ok) {
      setCopied(true);
      onAnnounce(copy.copiedFeedback);
      setTimeout(() => setCopied(false), 2500);
    } else {
      onAnnounce('Could not access clipboard. Select the draft text and copy manually.');
    }
  }

  function handleDownloadTxt() {
    const text = buildExportText({
      language,
      complaintDraft: currentDraft,
      report,
      locality,
      coordinates,
      requestId,
    });
    downloadTextFile(`nagarlens-draft-${language}-${requestId}.txt`, text);
    onAnnounce('Downloaded complaint draft as a text file.');
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 md:py-10 space-y-6">
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          {onBackToMyReports ? (
            <button
              type="button"
              onClick={onBackToMyReports}
              className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>My reports</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onStartNew}
            className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-blue-800 hover:text-blue-900"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Analyse another photo</span>
          </button>
        </div>

        <p className="text-xs font-mono text-slate-500 tabular-nums">
          Model: {model} · Ref: {requestId}
        </p>
      </div>

      {/* Mandatory Non-Submission Disclosure */}
      <div
        role="status"
        className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3.5 flex items-start gap-3 text-amber-950"
      >
        <Info className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
        <p
          lang={langMeta.htmlLang}
          className={`text-sm font-medium leading-relaxed ${
            langMeta.isDevanagari ? 'devanagari-readable' : ''
          }`}
        >
          {copy.notSubmittedBanner}
        </p>
      </div>

      {/* Primary Status Summary Card */}
      <section
        aria-labelledby="review-status-heading"
        className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={imagePreviewUrl ? 'lg:col-span-8 space-y-3' : 'lg:col-span-12 space-y-3'}>
            <div className="flex items-start gap-3">
              {report.status === 'issue_found' ? (
                <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              ) : report.status === 'no_issue' ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <HelpCircle className="w-6 h-6 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-500">
                  Status: {report.status.replace(/_/g, ' ')}
                  {locality ? ` · ${locality}` : ''}
                  {coordinates
                    ? ` · ${coordinates.lat.toFixed(4)}, ${coordinates.lng.toFixed(4)}`
                    : ''}
                </p>
                <h1
                  id="review-status-heading"
                  className="font-display text-2xl font-bold tracking-tight text-slate-900"
                >
                  {statusMeta.heading}
                </h1>
                <p className="text-sm text-slate-700 leading-relaxed max-w-2xl">
                  {report.status_summary}
                </p>
              </div>
            </div>

            {/* Source Attribution: Photo vs Voice Note vs Typed Claims */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
              <div className="space-y-2">
                <h2 className="text-xs font-semibold text-slate-900">
                  From photo (direct visual observations)
                </h2>
                <ul className="list-disc pl-4 space-y-1.5 text-sm text-slate-700 leading-relaxed">
                  {report.observations.map((obs, idx) => (
                    <li key={idx}>{obs}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-4">
                {report.audio_summary || report.audio_claims.length > 0 ? (
                  <div className="space-y-2">
                    <h2 className="text-xs font-semibold text-blue-900">
                      From voice note (native audio attribution)
                    </h2>
                    {report.audio_summary ? (
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {report.audio_summary}
                      </p>
                    ) : null}
                    {report.audio_claims.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1.5 text-sm text-slate-700 leading-relaxed">
                        {report.audio_claims.map((claim, idx) => (
                          <li key={idx}>{claim}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-2">
                  <h2 className="text-xs font-semibold text-slate-900">
                    From typed note (reporter claims)
                  </h2>
                  {report.user_claims.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-1.5 text-sm text-slate-700 leading-relaxed">
                      {report.user_claims.map((claim, idx) => (
                        <li key={idx}>{claim}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-500">
                      No separate typed text claims were provided.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {imagePreviewUrl ? (
            <div className="lg:col-span-4">
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]">
                <img
                  src={imagePreviewUrl}
                  alt="Reviewed civic evidence photo (session preview only, not stored on server)"
                  className="w-full h-full object-contain"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-2">
                Session preview only — raw photo is not stored on the server or in cloud history.
              </p>
            </div>
          ) : null}
        </div>
      </section>

      {/* Issue Cards (when status is issue_found) */}
      {report.issues.length > 0 ? (
        <section aria-labelledby="issues-heading" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="issues-heading" className="font-display text-xl font-semibold text-slate-900">
              Documented issues ({report.issues.length})
            </h2>
            <p className="text-xs text-slate-500">
              Department categories are generic suggestions, not verified local jurisdictions.
            </p>
          </div>

          <div className="space-y-4">
            {report.issues.map((issue, index) => (
              <article
                key={index}
                className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="font-medium text-slate-700">
                      {CATEGORY_LABELS[issue.category]}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <PriorityIndicator priority={issue.priority} />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    {index + 1}. {issue.title}
                  </h3>
                </div>

                <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 text-sm pt-2 border-t border-slate-100">
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Visible evidence</dt>
                    <dd className="text-slate-800 mt-1 leading-relaxed">{issue.evidence}</dd>
                  </div>

                  <div>
                    <dt className="text-xs font-semibold text-slate-500">
                      Potential civic &amp; accessibility impact
                    </dt>
                    <dd className="text-slate-800 mt-1 leading-relaxed">{issue.possible_impact}</dd>
                  </div>

                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Priority rationale</dt>
                    <dd className="text-slate-800 mt-1 leading-relaxed">{issue.priority_reason}</dd>
                  </div>

                  <div>
                    <dt className="text-xs font-semibold text-slate-500">
                      Potentially affected groups
                    </dt>
                    <dd className="text-slate-800 mt-1 leading-relaxed">
                      {issue.affected_users.join(' · ')}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-semibold text-slate-500">
                      Uncertainty &amp; limitations
                    </dt>
                    <dd className="text-slate-700 mt-1 leading-relaxed">{issue.uncertainty}</dd>
                  </div>

                  <div>
                    <dt className="text-xs font-semibold text-slate-500">
                      Suggested department category (unverified jurisdiction)
                    </dt>
                    <dd className="text-slate-800 mt-1 leading-relaxed">
                      {issue.suggested_department_category}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {/* Generic Department Category Mapping & Optional Non-Blocking Official Portal Lookup */}
      {report.status === 'issue_found' && report.issues.length > 0 ? (
        <AuthorityLookupPanel
          key={requestId}
          primaryCategory={report.issues[0].category}
          suggestedDepartmentCategory={report.issues[0].suggested_department_category}
          initialLocality={locality}
          coordinates={coordinates}
          language={language}
          onAnnounce={onAnnounce}
        />
      ) : null}

      {/* Explicit non-complaint notice for no_issue / insufficient_evidence */}
      {report.status !== 'issue_found' ? (
        <section
          aria-label="No complaint generated"
          className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900">
              No complaint draft generated
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
              {report.status === 'no_issue'
                ? 'Because the photo appears normal and intact, NagarLens intentionally did not invent a defect or draft a complaint.'
                : 'Because the photo did not provide enough clear visual evidence, no complaint draft was created. Retake a well-lit, focused photo if a civic issue is present.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onStartNew}
            className="min-h-[44px] px-5 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>
              {report.status === 'insufficient_evidence'
                ? 'Upload a clearer photo'
                : 'Check another photo'}
            </span>
          </button>
        </section>
      ) : null}

      {/* Editable Multilingual Complaint Draft (when issue_found) */}
      {report.status === 'issue_found' ? (
        <section
          aria-labelledby="complaint-draft-heading"
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2
                id="complaint-draft-heading"
                lang={langMeta.htmlLang}
                className={`font-display text-lg font-semibold text-slate-900 ${
                  langMeta.isDevanagari ? 'devanagari-readable' : ''
                }`}
              >
                {copy.complaintSectionTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isLockedResolved
                  ? 'This saved report is marked resolved locally (locked from edits). Copy and .txt download remain available.'
                  : 'Review and edit freely before copying, downloading, or saving. Edits are preserved when switching languages.'}
              </p>
            </div>

            {/* Interactive Language Switch Tabs */}
            <div
              role="tablist"
              aria-label="Complaint draft language"
              className="inline-flex items-center p-1 bg-slate-100 rounded-xl self-start sm:self-auto"
            >
              {REPORT_LANGUAGES.map((code) => {
                const meta = LANGUAGE_META[code];
                const active = language === code;
                return (
                  <button
                    key={code}
                    id={`complaint-lang-tab-${code}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls="complaint-draft-panel"
                    lang={meta.htmlLang}
                    onClick={() => onLanguageChange(code)}
                    className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-blue-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {meta.nativeLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            id="complaint-draft-panel"
            role="tabpanel"
            aria-labelledby={`complaint-lang-tab-${language}`}
          >
            <label htmlFor="editable-complaint-textarea" className="sr-only">
              Editable complaint text in {langMeta.englishLabel}
            </label>
            <textarea
              id="editable-complaint-textarea"
              lang={langMeta.htmlLang}
              rows={8}
              maxLength={2500}
              readOnly={isLockedResolved}
              value={currentDraft}
              onChange={(e) => onEditComplaint(language, e.target.value)}
              className={`w-full rounded-xl border px-4 py-3 text-sm sm:text-[15px] focus:outline-none ${
                isLockedResolved
                  ? 'border-slate-200 bg-slate-50 text-slate-600 cursor-not-allowed'
                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
              } ${langMeta.isDevanagari ? 'devanagari-readable' : 'leading-relaxed'}`}
            />
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCopyDraft}
                className="min-h-[44px] px-5 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <Check className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{copied ? 'Copied' : copy.copyButton}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadTxt}
                className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-sm font-medium rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{copy.downloadButton}</span>
              </button>
            </div>

            {isSavedToCloud && hasUnsavedCloudDraftEdits && !isLockedResolved ? (
              <button
                type="button"
                disabled={isCloudSaving}
                onClick={onSaveCloudDraftEdits}
                className="min-h-[44px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {isCloudSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isCloudSaving ? 'Saving edits…' : 'Save draft changes'}</span>
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Owner-Only Cloud Save Panel (Explicit Human Review Gate) */}
      <section
        aria-labelledby="cloud-save-heading"
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {isLockedResolved ? (
              <Lock className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Cloud className="w-5 h-5 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <h2
                id="cloud-save-heading"
                className="font-display text-base font-semibold text-slate-900"
              >
                {isSavedToCloud
                  ? 'Saved in your private account'
                  : 'Save reviewed report to your private history'}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                {isSavedToCloud
                  ? `Stored privately for ${userEmail ?? 'your Google account'} in Cloud Firestore. Only structured text and edits are saved—raw photos and voice notes are never stored, and no government submission has occurred.`
                  : 'Only you can read, update, or delete your saved reports. Raw photos and voice notes are never saved to cloud storage—only reviewed text and metadata.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {isSavedToCloud ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isLockedResolved ? 'Saved · resolved (locked)' : 'Saved to My Reports'}</span>
              </span>
            ) : isSignedIn ? (
              <button
                type="button"
                disabled={isCloudSaving}
                onClick={onSaveToCloud}
                className="min-h-[44px] px-5 py-2.5 bg-blue-800 hover:bg-blue-900 disabled:opacity-60 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {isCloudSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isCloudSaving ? 'Saving…' : 'Approve & save report'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy || isCloudSaving}
                onClick={onSignInToSave}
                className="min-h-[44px] px-5 py-2.5 bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 border border-slate-300 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogIn className="w-4 h-4 text-blue-800" aria-hidden="true" />
                )}
                <span>{authBusy ? 'Signing in…' : 'Sign in with Google to save'}</span>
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

      {/* Recommended Next Steps */}
      {report.next_steps.length > 0 ? (
        <section
          aria-labelledby="next-steps-heading"
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
        >
          <h2 id="next-steps-heading" className="font-display text-base font-semibold text-slate-900">
            Recommended citizen next steps
          </h2>
          <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
            {report.next_steps.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </section>
      ) : null}

      {/* Real Server Agent Activity Trace */}
      {trace.length > 0 ? (
        <AgentTracePanel trace={trace} requestId={requestId} defaultOpen={false} />
      ) : null}
    </div>
  );
}
