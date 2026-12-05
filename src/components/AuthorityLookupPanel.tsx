import { useState } from 'react';
import {
  Building2,
  ExternalLink,
  Info,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ClientApiError, lookupOfficialAuthority } from '../services/apiClient.ts';
import { getGenericDepartmentMapping } from '../shared/departmentMapping.ts';
import type {
  AuthorityLookupResponse,
  Coordinates,
  IssueCategory,
  ReportLanguage,
} from '../shared/types.ts';

interface AuthorityLookupPanelProps {
  primaryCategory: IssueCategory;
  suggestedDepartmentCategory: string;
  initialLocality: string;
  coordinates: Coordinates | null;
  language: ReportLanguage;
  onAnnounce: (msg: string) => void;
}

export function AuthorityLookupPanel({
  primaryCategory,
  suggestedDepartmentCategory,
  initialLocality,
  coordinates,
  language,
  onAnnounce,
}: AuthorityLookupPanelProps) {
  const [queryLocality, setQueryLocality] = useState(initialLocality);
  const [isSearching, setIsSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<AuthorityLookupResponse | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const genericMapping = getGenericDepartmentMapping(primaryCategory);

  async function handleRunLookup() {
    const trimmed = queryLocality.trim();
    if (trimmed.length < 2) {
      setLookupError('Enter a city, municipal corporation, or locality name (at least 2 characters) to search.');
      return;
    }

    setIsSearching(true);
    setLookupError(null);
    onAnnounce(`Searching public sources for civic portals serving ${trimmed}.`);

    try {
      const result = await lookupOfficialAuthority({
        category: primaryCategory,
        suggestedDepartmentCategory,
        locality: trimmed,
        coordinates,
        language,
      });
      setLookupResult(result);
      onAnnounce(
        result.sources.length > 0
          ? `Found ${result.sources.length} grounded source link(s) for ${trimmed}. Verify local jurisdiction before submitting.`
          : `No verified official portal found for ${trimmed}. Generic department guidance remains available.`,
      );
    } catch (err) {
      const msg =
        err instanceof ClientApiError
          ? err.message
          : 'Optional portal lookup could not be completed. Your report and generic department category remain unaffected.';
      setLookupError(msg);
      onAnnounce(msg);
    } finally {
      setIsSearching(false);
    }
  }

  return (
    <section
      aria-labelledby="authority-guidance-heading"
      className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
    >
      <div className="flex items-start gap-3">
        <Building2 className="w-5 h-5 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2
            id="authority-guidance-heading"
            className="font-display text-base font-semibold text-slate-900"
          >
            Department routing guide &amp; optional official portal lookup
          </h2>
          <p className="text-xs text-slate-500">
            Generic category mapping is always available offline; live official portal lookup runs
            separately via Google Search and never blocks your report.
          </p>
        </div>
      </div>

      {/* Deterministic Generic Department Category Mapping */}
      <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-sm pt-3 border-t border-slate-100">
        <div>
          <dt className="text-xs font-semibold text-slate-500">
            Generic municipal category (unverified jurisdiction)
          </dt>
          <dd className="text-slate-900 font-medium mt-1">{genericMapping.genericDepartment}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-500">Typical responsibility scope</dt>
          <dd className="text-slate-700 mt-1 leading-relaxed">{genericMapping.typicalScope}</dd>
        </div>
        <div className="md:col-span-2">
          <dt className="text-xs font-semibold text-slate-500">Before submitting manually</dt>
          <dd className="text-slate-600 mt-1 leading-relaxed">{genericMapping.verificationHint}</dd>
        </div>
      </dl>

      {/* Optional On-Demand Grounded Portal Search */}
      <div className="pt-4 border-t border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 space-y-1">
            <label
              htmlFor="authority-locality-input"
              className="block text-xs font-semibold text-slate-700"
            >
              City or locality for optional read-only official portal lookup
            </label>
            <input
              id="authority-locality-input"
              type="text"
              maxLength={200}
              value={queryLocality}
              onChange={(e) => setQueryLocality(e.target.value)}
              placeholder="e.g., Shivajinagar, Pune or Andheri West, Mumbai"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={isSearching}
            onClick={() => void handleRunLookup()}
            className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 border border-slate-300 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {isSearching ? (
              <Loader2 className="w-4 h-4 animate-spin text-blue-800" aria-hidden="true" />
            ) : (
              <Search className="w-4 h-4 text-blue-800" aria-hidden="true" />
            )}
            <span>{isSearching ? 'Searching public portals…' : 'Look up official portal'}</span>
          </button>
        </div>

        {lookupError ? (
          <div
            role="alert"
            className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5"
          >
            <Info className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{lookupError}</span>
          </div>
        ) : null}

        {lookupResult ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                {lookupResult.verificationStatus === 'grounded_official_candidates' ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span className="text-emerald-900">
                      Grounded public-domain candidates found — verify ward jurisdiction directly
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                    <span className="text-amber-900">
                      Unverified local jurisdiction — confirm official municipal portal before filing
                    </span>
                  </>
                )}
              </div>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {lookupResult.durationMs} ms · Ref {lookupResult.requestId}
              </span>
            </div>

            <p className="text-sm text-slate-800 leading-relaxed">{lookupResult.summary}</p>

            {lookupResult.sources.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Grounded sources ({lookupResult.sources.length})
                </p>
                <ul className="space-y-1.5">
                  {lookupResult.sources.map((src, idx) => (
                    <li key={idx} className="text-xs flex items-baseline justify-between gap-3">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-800 hover:text-blue-950 underline underline-offset-2 inline-flex items-center gap-1 break-all"
                      >
                        <span>{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                      </a>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {src.hostname}
                        {src.isOfficialPublicDomain ? ' · public domain' : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="text-[11px] text-slate-600 leading-relaxed pt-2 border-t border-slate-200">
              {lookupResult.jurisdictionDisclaimer}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
