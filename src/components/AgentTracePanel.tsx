import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  MinusCircle,
  RefreshCw,
} from 'lucide-react';
import type { AgentTraceEvent, TraceOutcome } from '../shared/types.ts';

interface AgentTracePanelProps {
  trace: AgentTraceEvent[];
  requestId?: string;
  defaultOpen?: boolean;
}

const EXECUTION_TYPE_LABELS: Record<AgentTraceEvent['executionType'], string> = {
  server_validation: 'Server check',
  gemini_generate_content: 'Gemini API call',
  schema_check: 'Schema validation',
  slot_reserved: 'Reserved slot (not called)',
};

function renderOutcomeIcon(outcome: TraceOutcome) {
  switch (outcome) {
    case 'ok':
      return <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />;
    case 'repaired':
      return <RefreshCw className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />;
    case 'needs_input':
      return <HelpCircle className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />;
    case 'skipped':
      return <MinusCircle className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />;
    case 'error':
      return <AlertCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />;
  }
}

const OUTCOME_TEXT: Record<TraceOutcome, string> = {
  ok: 'Completed',
  repaired: 'Repaired (1/1)',
  needs_input: 'Awaiting citizen input',
  skipped: 'Skipped',
  error: 'Failed',
};

export function AgentTracePanel({
  trace,
  requestId,
  defaultOpen = false,
}: AgentTracePanelProps) {
  const [open, setOpen] = useState(defaultOpen);

  if (trace.length === 0) return null;

  const totalMs = trace.reduce((sum, ev) => sum + ev.durationMs, 0);
  const geminiCallCount = trace.filter(
    (ev) => ev.executionType === 'gemini_generate_content',
  ).length;

  return (
    <section
      aria-label="Server analysis activity trace"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full min-h-[52px] px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors"
      >
        <div className="min-w-0">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Agent activity trace
          </h3>
          <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
            {trace.length} server steps · {geminiCallCount} Gemini call
            {geminiCallCount === 1 ? '' : 's'} · {(totalMs / 1000).toFixed(2)}s total
            {requestId ? ` · ID ${requestId}` : ''}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-800 shrink-0 whitespace-nowrap">
          <span>{open ? 'Hide trace' : 'Inspect trace'}</span>
          {open ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {open ? (
        <div className="border-t border-slate-200 px-5 py-4 space-y-4 bg-slate-50/60">
          <p className="text-xs text-slate-600 leading-relaxed">
            Actual server execution events for this request. Compatible logical roles run inside a
            single bounded Gemini multimodal call rather than simulated independent agents. No raw
            media or private prompts are logged here.
          </p>

          <ol className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
            {trace.map((event) => (
              <li key={event.id} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {renderOutcomeIcon(event.outcome)}
                    <span className="text-sm font-semibold text-slate-900">
                      {event.stage.replace(/_/g, ' ')}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-xs font-medium text-slate-700">
                      {OUTCOME_TEXT[event.outcome]}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-600">
                    {EXECUTION_TYPE_LABELS[event.executionType]}
                    {event.model ? ` (${event.model})` : ''} · {event.durationMs} ms
                  </div>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed">{event.summary}</p>

                <p className="text-[11px] text-slate-500">
                  Logical roles: {event.logicalRoles.map((r) => r.replace(/_/g, ' ')).join(', ')}
                </p>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
