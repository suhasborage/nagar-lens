import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, HelpCircle, Loader2, Send } from 'lucide-react';
import type { AnalyzeResponse } from '../shared/types.ts';
import type { PreparedImage } from '../utils/imageProcessor.ts';
import { AgentTracePanel } from './AgentTracePanel.tsx';

interface ClarificationCardProps {
  response: AnalyzeResponse;
  preparedImage: PreparedImage;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmitReply: (answer: string, proceedWithUncertainty: boolean) => void;
  onBackToIntake: () => void;
}

export function ClarificationCard({
  response,
  preparedImage,
  isSubmitting,
  errorMessage,
  onSubmitReply,
  onBackToIntake,
}: ClarificationCardProps) {
  const [answer, setAnswer] = useState('');

  function handleReplySubmit(e: FormEvent) {
    e.preventDefault();
    if (!answer.trim()) return;
    onSubmitReply(answer.trim(), false);
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 md:py-10 space-y-6">
      <button
        type="button"
        onClick={onBackToIntake}
        disabled={isSubmitting}
        className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to intake</span>
      </button>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          <HelpCircle className="w-6 h-6 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">
              Bounded clarification · Turn 1 of 1
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              One quick detail will make this report more accurate
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {response.report.status_summary}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          <div className="md:col-span-5 space-y-3">
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]">
              <img
                src={preparedImage.dataUrl}
                alt="Submitted evidence photo under review"
                className="w-full h-full object-contain"
              />
            </div>

            {response.report.observations.length > 0 ? (
              <div className="space-y-1.5">
                <h2 className="text-xs font-semibold text-slate-700">
                  Visible observations so far
                </h2>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600">
                  {response.report.observations.map((obs, idx) => (
                    <li key={idx}>{obs}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <form onSubmit={handleReplySubmit} className="md:col-span-7 space-y-4">
            <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-4 space-y-1">
              <p className="text-xs font-semibold text-blue-900">Clarification question</p>
              <p className="text-sm font-medium text-slate-900 leading-relaxed">
                {response.report.clarification_question}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="clarification-reply" className="text-sm font-medium text-slate-800">
                  Your answer (attributed as reporter context)
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {answer.length}/600
                </span>
              </div>
              <textarea
                id="clarification-reply"
                rows={3}
                maxLength={600}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                disabled={isSubmitting}
                placeholder="Share what you know, or choose 'Continue with uncertainty noted' below."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none disabled:bg-slate-50"
              />
            </div>

            {errorMessage ? (
              <p role="alert" className="text-xs font-medium text-red-700">
                {errorMessage}
              </p>
            ) : null}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={isSubmitting || !answer.trim()}
                className="min-h-[48px] px-5 py-2.5 bg-blue-800 hover:bg-blue-900 disabled:bg-slate-300 disabled:text-slate-600 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Finalising report...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>Submit clarification</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onSubmitReply('', true)}
                className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-sm font-medium rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Continue with uncertainty noted
              </button>
            </div>
          </form>
        </div>
      </div>

      <AgentTracePanel trace={response.trace} requestId={response.requestId} />
    </div>
  );
}
