import { useState } from 'react';
import { Accessibility, ArrowRight, Camera, FileText, ShieldCheck } from 'lucide-react';

interface LandingViewProps {
  onStartReport: () => void;
  onStartAccessibility: () => void;
  onOpenMyReports: () => void;
  sessionReportCount: number;
  activeModel: string | null;
}

const HERO_IMAGE_SRC = '/src/assets/images/hero_civic_street_1796443701341.jpg';

export function LandingView({
  onStartReport,
  onStartAccessibility,
  onOpenMyReports,
  sessionReportCount,
  activeModel,
}: LandingViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 md:py-14 space-y-14">
      {/* Asymmetric Editorial Hero Split */}
      <section aria-labelledby="hero-heading" className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold tracking-wide text-[#2563EB]">
              Agentic Multimodal Civic Intelligence Platform
            </p>
            <p className="text-xs text-slate-500">
              English, मराठी &amp; हिन्दी · Guest access enabled
            </p>
          </div>

          <h1
            id="hero-heading"
            className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-slate-900 leading-[1.12] text-balance"
          >
            See Better. Build Better Cities.
          </h1>

          <p className="font-display text-base sm:text-lg font-semibold text-slate-800">
            One photograph. One voice. A better community.
          </p>

          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
            Capture a street or footpath photo with an optional voice note to separate what is
            directly visible from what remains uncertain, check mobility impacts, and prepare an
            editable civic draft in English, Marathi, or Hindi. No login is required for guest
            analysis.
          </p>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onStartReport}
              className="min-h-[48px] px-6 py-3 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Report a civic issue</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onStartAccessibility}
              className="min-h-[48px] px-5 py-3 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-sm font-medium rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Accessibility className="w-4 h-4 shrink-0 text-blue-800" aria-hidden="true" />
              <span>Check accessibility</span>
            </button>

            <button
              type="button"
              onClick={onOpenMyReports}
              className="min-h-[48px] px-4 py-3 text-slate-700 hover:text-blue-800 text-sm font-medium rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                My reports
                {sessionReportCount > 0 ? ` (${sessionReportCount})` : ''}
              </span>
            </button>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Human review required: NagarLens prepares structured drafts for your copy or download
            and never submits complaints automatically to any municipal portal.
          </p>
        </div>

        <div className="lg:col-span-6 flex flex-col">
          <figure className="flex-1 rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[260px] lg:min-h-[380px] relative">
            {!heroImgFailed ? (
              <img
                src={HERO_IMAGE_SRC}
                alt="Sunlit urban Indian avenue with a wide paved footpath, yellow tactile paving strip, and zebra crosswalk"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600">
                <Camera className="w-10 h-10 mb-3 text-slate-400" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-700">Urban footpath &amp; streetscape view</p>
              </div>
            )}
            <figcaption className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-slate-950/80 via-slate-950/40 to-transparent px-5 pt-10 pb-4 text-xs text-slate-100">
              Visual inspection focuses on observable surface conditions, tactile guidance, and clear pedestrian passage.
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Hairline divider */}
      <hr className="border-slate-200" />

      {/* Three Entry Workflows */}
      <section aria-labelledby="workflows-heading" className="space-y-6">
        <div className="max-w-2xl space-y-1.5">
          <h2 id="workflows-heading" className="font-display text-xl sm:text-2xl font-semibold text-slate-900">
            How NagarLens assists citizen documentation
          </h2>
          <p className="text-sm text-slate-600">
            Bounded, transparent analysis that distinguishes direct visual evidence from reporter notes and avoids inventing problems on normal scenes.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <article className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-slate-500">01 · Civic Evidence</p>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Report a civic issue
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Capture or upload a single photo of road damage, broken slabs, waterlogging, waste,
                or street lighting faults. Add optional context and locality to generate an editable
                complaint draft.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartReport}
              className="min-h-[44px] text-sm font-semibold text-blue-800 hover:text-blue-900 inline-flex items-center gap-1.5 self-start transition-colors"
            >
              <span>Open issue intake</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </article>

          <article className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-slate-500">02 · Mobility &amp; Access</p>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Check accessibility
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Evaluate footpaths, kerb ramps, tactile tiles, and pedestrian crossings for barriers
                affecting wheelchair users, older adults, strollers, and low-vision commuters.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartAccessibility}
              className="min-h-[44px] text-sm font-semibold text-blue-800 hover:text-blue-900 inline-flex items-center gap-1.5 self-start transition-colors"
            >
              <span>Start accessibility check</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </article>

          <article className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-slate-500">03 · Review &amp; History</p>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                My reports
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Revisit session drafts and export clean text files as a guest, or sign in with
                Google to save reviewed report text to your private, owner-only history.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenMyReports}
              className="min-h-[44px] text-sm font-semibold text-blue-800 hover:text-blue-900 inline-flex items-center gap-1.5 self-start transition-colors"
            >
              <span>View my reports</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </article>
        </div>
      </section>

      {/* Privacy, Guardrails & Scope Disclosure */}
      <section
        aria-labelledby="standards-heading"
        className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-2">
            <div className="inline-flex items-center gap-2 text-slate-900 font-display font-semibold text-base">
              <ShieldCheck className="w-5 h-5 text-blue-800 shrink-0" aria-hidden="true" />
              <h2 id="standards-heading">Evidence discipline &amp; privacy</h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every analysis runs on the server with bounded validation, a maximum of one focused
              clarification question, and an inspectable server trace of actual steps executed.
            </p>
          </div>

          <dl className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 text-sm">
            <div>
              <dt className="font-semibold text-slate-900">No raw photo retention</dt>
              <dd className="text-slate-600 mt-1">
                Photos are sent to Gemini solely for your active request and are not saved to server
                storage. Avoid faces, number plates, and personal records.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">No invented defects or scores</dt>
              <dd className="text-slate-600 mt-1">
                Normal or clean scenes report no issue. Hidden defects, exact dimensions, legal
                compliance, and fake confidence percentages are never fabricated.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">Multilingual citizen control</dt>
              <dd className="text-slate-600 mt-1">
                Switch and edit complaint text across English, मराठी, and हिन्दी, then copy or
                download when ready.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">Voice notes, private history &amp; insights</dt>
              <dd className="text-slate-600 mt-1">
                Short voice notes (up to 20s) run natively with photos in Gemini. Optional Google
                Sign-In saves reviewed report text privately (never raw media) and unlocks personal
                My Insights counts, an opt-in location map, and read-only official portal lookup
                {activeModel ? ` · Active model: ${activeModel}` : ''}.
              </dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
