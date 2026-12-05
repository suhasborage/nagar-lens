import {
  AnalyzeRequestSchema,
  CivicAnalysisReportSchema,
} from '../shared/types.ts';
import type {
  AgentTraceEvent,
  AnalyzeResponse,
  ApiErrorResponse,
  CivicAnalysisReport,
} from '../shared/types.ts';
import { SERVER_CONFIG } from './config.ts';
import {
  GeminiAdapterError,
  runBoundedSchemaRepair,
  runMultimodalCivicAnalysis,
} from './geminiAdapter.ts';
import {
  AudioValidationError,
  ImageValidationError,
  clarificationStore,
  computeImageHash,
  createSessionId,
  sanitizeUntrustedText,
  validateAndDecodeAudio,
  validateAndDecodeImage,
} from './guardrails.ts';
import type { DecodedAudioResult } from './guardrails.ts';

const REPORT_DISCLAIMER =
  'Generated for citizen review only. No complaint has been submitted to any government portal or municipal authority. Suggested department categories are generic and unverified for local jurisdiction.';

export class OrchestratorError extends Error {
  readonly httpStatus: number;
  readonly code: ApiErrorResponse['error']['code'];
  readonly retryable: boolean;
  readonly trace: AgentTraceEvent[];

  constructor(params: {
    httpStatus: number;
    code: ApiErrorResponse['error']['code'];
    message: string;
    retryable: boolean;
    trace: AgentTraceEvent[];
  }) {
    super(params.message);
    this.name = 'OrchestratorError';
    this.httpStatus = params.httpStatus;
    this.code = params.code;
    this.retryable = params.retryable;
    this.trace = params.trace;
  }
}

function makeTraceEvent(
  requestId: string,
  index: number,
  partial: Omit<AgentTraceEvent, 'id' | 'requestId' | 'timestampIso'>,
): AgentTraceEvent {
  return {
    id: `${requestId}_step_${index}`,
    requestId,
    timestampIso: new Date().toISOString(),
    ...partial,
  };
}

function validateReportPayload(
  rawText: string,
  clarificationUsed: boolean,
  hasAudio: boolean,
): { ok: true; report: CivicAnalysisReport } | { ok: false; errors: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, errors: ['Model output was not valid JSON.'] };
  }

  const zodResult = CivicAnalysisReportSchema.safeParse(parsed);
  if (!zodResult.success) {
    const errors = zodResult.error.issues.map(
      (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
    );
    return { ok: false, errors };
  }

  const report = zodResult.data;
  const consistencyErrors: string[] = [];

  if (report.audio_summary !== null && !report.audio_summary.trim()) {
    report.audio_summary = null;
  }
  if (report.clarification_question !== null && !report.clarification_question.trim()) {
    report.clarification_question = null;
  }

  if (!hasAudio) {
    report.audio_claims = [];
    report.audio_summary = null;
  }

  if (report.status === 'issue_found') {
    if (report.issues.length === 0) {
      consistencyErrors.push('status is "issue_found" but issues array is empty.');
    }
    if (!report.complaint_translations.en.trim()) {
      consistencyErrors.push('English complaint translation is required when status is "issue_found".');
    }
    if (!report.complaint_translations.mr.trim()) {
      consistencyErrors.push('Marathi complaint translation is required when status is "issue_found".');
    }
    if (!report.complaint_translations.hi.trim()) {
      consistencyErrors.push('Hindi complaint translation is required when status is "issue_found".');
    }
    if (report.clarification_question !== null) {
      report.clarification_question = null;
    }
  } else if (report.status === 'needs_clarification') {
    if (clarificationUsed) {
      consistencyErrors.push(
        'status cannot be "needs_clarification" after clarification turn has already been used.',
      );
    }
    if (!report.clarification_question || report.clarification_question.trim().length < 5) {
      consistencyErrors.push(
        'status is "needs_clarification" but clarification_question is missing or too short.',
      );
    }
    // Never emit premature issues or complaint drafts while waiting for clarification
    report.issues = [];
    report.complaint_translations = { en: '', mr: '', hi: '' };
  } else {
    // no_issue or insufficient_evidence
    if (report.issues.length > 0) {
      consistencyErrors.push(
        `status is "${report.status}" so issues array must be empty (found ${report.issues.length}).`,
      );
    }
    report.clarification_question = null;
    report.complaint_translations = { en: '', mr: '', hi: '' };
  }

  if (consistencyErrors.length > 0) {
    return { ok: false, errors: consistencyErrors };
  }

  return { ok: true, report };
}

export async function runCivicOrchestrator(
  rawBody: unknown,
  requestId: string,
  clientKey: string,
): Promise<AnalyzeResponse> {
  const trace: AgentTraceEvent[] = [];
  let stepCounter = 1;

  // Stage 1: Intake validation & clarification session gating
  const validationStart = Date.now();
  const parsedReq = AnalyzeRequestSchema.safeParse(rawBody);
  if (!parsedReq.success) {
    const firstIssue = parsedReq.error.issues[0];
    const msg = firstIssue
      ? `Invalid request field "${firstIssue.path.join('.') || 'body'}": ${firstIssue.message}`
      : 'Invalid request payload.';
    trace.push(
      makeTraceEvent(requestId, stepCounter++, {
        stage: 'intake_validation',
        logicalRoles: ['validation'],
        outcome: 'error',
        durationMs: Date.now() - validationStart,
        executionType: 'server_validation',
        summary: msg,
      }),
    );
    throw new OrchestratorError({
      httpStatus: 400,
      code: 'VALIDATION_ERROR',
      message: msg,
      retryable: false,
      trace,
    });
  }

  const req = parsedReq.data;

  let decodedImage;
  try {
    decodedImage = validateAndDecodeImage(req.imageBase64, req.mimeType);
  } catch (err) {
    const isTooLarge = err instanceof ImageValidationError && err.isTooLarge;
    const msg = err instanceof Error ? err.message : 'Invalid image file.';
    trace.push(
      makeTraceEvent(requestId, stepCounter++, {
        stage: 'intake_validation',
        logicalRoles: ['validation'],
        outcome: 'error',
        durationMs: Date.now() - validationStart,
        executionType: 'server_validation',
        summary: msg,
      }),
    );
    throw new OrchestratorError({
      httpStatus: isTooLarge ? 413 : 400,
      code: isTooLarge ? 'PAYLOAD_TOO_LARGE' : 'VALIDATION_ERROR',
      message: msg,
      retryable: false,
      trace,
    });
  }

  let decodedAudio: DecodedAudioResult | null = null;
  if (req.audio) {
    try {
      decodedAudio = validateAndDecodeAudio(
        req.audio.audioBase64,
        req.audio.mimeType,
        req.audio.durationSeconds,
      );
    } catch (err) {
      const isTooLarge = err instanceof AudioValidationError && err.isTooLarge;
      const msg = err instanceof Error ? err.message : 'Invalid audio note.';
      trace.push(
        makeTraceEvent(requestId, stepCounter++, {
          stage: 'intake_validation',
          logicalRoles: ['validation'],
          outcome: 'error',
          durationMs: Date.now() - validationStart,
          executionType: 'server_validation',
          summary: msg,
        }),
      );
      throw new OrchestratorError({
        httpStatus: isTooLarge ? 413 : 400,
        code: isTooLarge ? 'PAYLOAD_TOO_LARGE' : 'VALIDATION_ERROR',
        message: msg,
        retryable: false,
        trace,
      });
    }
  }

  const sanitizedNote = sanitizeUntrustedText(req.userNote, 1000);
  const sanitizedLocality = sanitizeUntrustedText(req.locality, 200);
  const sanitizedClarification = req.clarification
    ? {
        sessionId: req.clarification.sessionId,
        questionAsked: sanitizeUntrustedText(req.clarification.questionAsked, 300),
        userAnswer: sanitizeUntrustedText(req.clarification.userAnswer, 600),
        proceedWithUncertainty: req.clarification.proceedWithUncertainty,
      }
    : null;

  const imageHash = computeImageHash(decodedImage.base64Clean);
  let sessionId = sanitizedClarification?.sessionId || createSessionId();
  let clarificationUsed = false;

  if (sanitizedClarification) {
    const gate = clarificationStore.consumeClarification(sessionId, imageHash, clientKey);
    if (!gate.allowed) {
      trace.push(
        makeTraceEvent(requestId, stepCounter++, {
          stage: 'intake_validation',
          logicalRoles: ['validation', 'clarification'],
          outcome: 'error',
          durationMs: Date.now() - validationStart,
          executionType: 'server_validation',
          summary: gate.reason || 'Clarification limit reached for this session.',
        }),
      );
      throw new OrchestratorError({
        httpStatus: 400,
        code: 'CLARIFICATION_LIMIT_REACHED',
        message: gate.reason || 'Only one clarification turn is allowed per analysis session.',
        retryable: false,
        trace,
      });
    }
    if (gate.authoritativeQuestion) {
      sanitizedClarification.questionAsked = gate.authoritativeQuestion;
    }
    clarificationUsed = true;
  } else {
    clarificationStore.register(sessionId, req.mode, imageHash, clientKey);
  }

  const kb = Math.max(1, Math.round(decodedImage.byteLength / 1024));
  const audioDesc = decodedAudio
    ? ` + ${decodedAudio.mimeType} voice note (${Math.max(
        1,
        Math.round(decodedAudio.byteLength / 1024),
      )} KB${
        typeof decodedAudio.durationSeconds === 'number'
          ? `, ${decodedAudio.durationSeconds.toFixed(1)}s`
          : ''
      })`
    : '';
  trace.push(
    makeTraceEvent(requestId, stepCounter++, {
      stage: 'intake_validation',
      logicalRoles: ['validation'],
      outcome: 'ok',
      durationMs: Date.now() - validationStart,
      executionType: 'server_validation',
      summary: `Validated ${decodedImage.mimeType} image (${kb} KB)${audioDesc}, sanitized optional text, and verified ${
        clarificationUsed ? 'bounded clarification turn (1/1)' : 'fresh analysis session'
      }.`,
    }),
  );

  // Stage 2: Combined multimodal Gemini analysis (single genuine call for compatible roles)
  const inferenceStart = Date.now();
  let rawModelOutput = '';
  let usedModel: string = SERVER_CONFIG.geminiModel;

  try {
    const result = await runMultimodalCivicAnalysis({
      imageBase64: decodedImage.base64Clean,
      mimeType: decodedImage.mimeType,
      audio: decodedAudio
        ? {
            audioBase64: decodedAudio.base64Clean,
            mimeType: decodedAudio.mimeType,
            durationSeconds: decodedAudio.durationSeconds,
          }
        : null,
      mode: req.mode,
      language: req.language,
      userNote: sanitizedNote,
      locality: sanitizedLocality,
      coordinates: req.coordinates ?? null,
      clarification: sanitizedClarification,
      clarificationUsed,
    });
    rawModelOutput = result.rawText;
    usedModel = result.model;

    trace.push(
      makeTraceEvent(requestId, stepCounter++, {
        stage: clarificationUsed ? 'clarification_reanalysis' : 'multimodal_analysis',
        logicalRoles: [
          'perception',
          'context',
          'civic_reasoning',
          'accessibility',
          'priority',
          'clarification',
          'report_generation',
        ],
        outcome: 'ok',
        durationMs: Date.now() - inferenceStart,
        executionType: 'gemini_generate_content',
        model: usedModel,
        summary: clarificationUsed
          ? 'Re-analyzed original evidence with attributed clarification response in one structured Gemini call.'
          : decodedAudio
            ? 'Completed single native multimodal Gemini call interpreting photo, spoken voice note, and optional text while attributing each source separately.'
            : 'Completed single structured multimodal Gemini call covering visual observation, civic & accessibility reasoning, priority, and multilingual drafting.',
      }),
    );
  } catch (err) {
    const adapterErr =
      err instanceof GeminiAdapterError
        ? err
        : new GeminiAdapterError('UPSTREAM_MODEL_ERROR', 'Gemini call failed unexpectedly.', true);
    const httpStatus =
      adapterErr.code === 'UPSTREAM_TIMEOUT'
        ? 504
        : adapterErr.code === 'UPSTREAM_QUOTA'
          ? 429
          : adapterErr.code === 'UPSTREAM_AUTH'
            ? 503
            : 502;

    trace.push(
      makeTraceEvent(requestId, stepCounter++, {
        stage: clarificationUsed ? 'clarification_reanalysis' : 'multimodal_analysis',
        logicalRoles: ['perception', 'civic_reasoning', 'report_generation'],
        outcome: 'error',
        durationMs: Date.now() - inferenceStart,
        executionType: 'gemini_generate_content',
        model: usedModel,
        summary: adapterErr.message,
      }),
    );

    throw new OrchestratorError({
      httpStatus,
      code: adapterErr.code,
      message: adapterErr.message,
      retryable: adapterErr.retryable,
      trace,
    });
  }

  // Stage 3: Strict schema & consistency validation (with at most 1 bounded repair)
  const schemaStart = Date.now();
  const hasAudio = Boolean(decodedAudio);
  let validation = validateReportPayload(rawModelOutput, clarificationUsed, hasAudio);
  let validatedReport: CivicAnalysisReport;

  if (validation.ok) {
    validatedReport = validation.report;
    trace.push(
      makeTraceEvent(requestId, stepCounter++, {
        stage: 'schema_validation',
        logicalRoles: ['validation'],
        outcome: 'ok',
        durationMs: Date.now() - schemaStart,
        executionType: 'schema_check',
        summary: `Verified structured JSON enums, field bounds, and status consistency (${validatedReport.status}).`,
      }),
    );
  } else {
    trace.push(
      makeTraceEvent(requestId, stepCounter++, {
        stage: 'schema_validation',
        logicalRoles: ['validation'],
        outcome: 'repaired',
        durationMs: Date.now() - schemaStart,
        executionType: 'schema_check',
        summary: `Initial structured output had ${validation.errors.length} schema consistency issue(s); running capped single repair pass (1/${SERVER_CONFIG.maxSchemaRepairs}).`,
      }),
    );

    const repairStart = Date.now();
    try {
      const repairResult = await runBoundedSchemaRepair({
        malformedOutput: rawModelOutput,
        validationErrors: validation.errors,
        clarificationUsed,
      });
      usedModel = repairResult.model;

      const recheck = validateReportPayload(repairResult.rawText, clarificationUsed, hasAudio);
      if (!recheck.ok) {
        trace.push(
          makeTraceEvent(requestId, stepCounter++, {
            stage: 'schema_repair',
            logicalRoles: ['validation', 'report_generation'],
            outcome: 'error',
            durationMs: Date.now() - repairStart,
            executionType: 'gemini_generate_content',
            model: usedModel,
            summary: 'Repaired output still failed strict schema validation; stopping without further retries.',
          }),
        );
        throw new OrchestratorError({
          httpStatus: 502,
          code: 'SCHEMA_VALIDATION_FAILED',
          message:
            'The model response could not be validated against the civic report schema after one bounded repair attempt. Please retry.',
          retryable: true,
          trace,
        });
      }

      validatedReport = recheck.report;
      trace.push(
        makeTraceEvent(requestId, stepCounter++, {
          stage: 'schema_repair',
          logicalRoles: ['validation', 'report_generation'],
          outcome: 'repaired',
          durationMs: Date.now() - repairStart,
          executionType: 'gemini_generate_content',
          model: usedModel,
          summary: `Schema repair succeeded on attempt 1/1 (${validatedReport.status}).`,
        }),
      );
    } catch (err) {
      if (err instanceof OrchestratorError) throw err;
      const adapterErr =
        err instanceof GeminiAdapterError
          ? err
          : new GeminiAdapterError('UPSTREAM_MODEL_ERROR', 'Schema repair call failed.', true);
      trace.push(
        makeTraceEvent(requestId, stepCounter++, {
          stage: 'schema_repair',
          logicalRoles: ['validation'],
          outcome: 'error',
          durationMs: Date.now() - repairStart,
          executionType: 'gemini_generate_content',
          model: usedModel,
          summary: adapterErr.message,
        }),
      );
      throw new OrchestratorError({
        httpStatus: 502,
        code: 'SCHEMA_VALIDATION_FAILED',
        message: 'Could not validate or repair the analysis response. Please retry.',
        retryable: true,
        trace,
      });
    }
  }

  // Stage 4: Optional read-only authority lookup runs strictly on-demand via POST /api/authority-lookup
  trace.push(
    makeTraceEvent(requestId, stepCounter++, {
      stage: 'authority_discovery_slot',
      logicalRoles: ['authority_discovery'],
      outcome: 'skipped',
      durationMs: 0,
      executionType: 'slot_reserved',
      summary:
        'Not run automatically during evidence analysis; optional read-only official source lookup is available on-demand in the review workspace via POST /api/authority-lookup.',
    }),
  );

  if (validatedReport.status === 'needs_clarification' && validatedReport.clarification_question) {
    clarificationStore.markAwaitingClarification(sessionId, validatedReport.clarification_question);
  }

  // Stage 5: Human review / clarification gate
  trace.push(
    makeTraceEvent(requestId, stepCounter++, {
      stage: 'human_review_gate',
      logicalRoles: ['report_generation'],
      outcome: validatedReport.status === 'needs_clarification' ? 'needs_input' : 'ok',
      durationMs: 0,
      executionType: 'server_validation',
      summary:
        validatedReport.status === 'needs_clarification'
          ? 'Paused for one optional citizen clarification turn (or continue with uncertainty noted).'
          : 'Ready for citizen review, editing, and local copy/download. No government submission occurred.',
    }),
  );

  return {
    requestId,
    sessionId,
    model: usedModel,
    clarificationUsed,
    report: validatedReport,
    trace,
    disclaimer: REPORT_DISCLAIMER,
  };
}
