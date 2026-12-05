import { z } from 'zod';

export const REPORT_LANGUAGES = ['en', 'mr', 'hi'] as const;
export type ReportLanguage = (typeof REPORT_LANGUAGES)[number];

export const ANALYSIS_MODES = ['civic_issue', 'accessibility'] as const;
export type AnalysisMode = (typeof ANALYSIS_MODES)[number];

export const ANALYSIS_STATUSES = [
  'issue_found',
  'no_issue',
  'insufficient_evidence',
  'needs_clarification',
] as const;
export type AnalysisStatus = (typeof ANALYSIS_STATUSES)[number];

export const ISSUE_CATEGORIES = [
  'road_surface',
  'footpath_sidewalk',
  'drainage_waterlogging',
  'waste_sanitation',
  'street_lighting',
  'accessibility_barrier',
  'public_utility_hazard',
  'traffic_signage',
  'encroachment_obstruction',
  'other',
] as const;
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export const PRIORITY_LEVELS = ['low', 'medium', 'high', 'urgent'] as const;
export type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
] as const;
export type AllowedAudioMimeType = (typeof ALLOWED_AUDIO_MIME_TYPES)[number];

export const TRACE_OUTCOMES = [
  'ok',
  'needs_input',
  'repaired',
  'skipped',
  'error',
] as const;
export type TraceOutcome = (typeof TRACE_OUTCOMES)[number];

export const TRACE_EXECUTION_TYPES = [
  'server_validation',
  'gemini_generate_content',
  'schema_check',
  'slot_reserved',
] as const;
export type TraceExecutionType = (typeof TRACE_EXECUTION_TYPES)[number];

export const CivicIssueSchema = z.object({
  title: z.string().trim().min(3).max(140),
  category: z.enum(ISSUE_CATEGORIES),
  evidence: z.string().trim().min(5).max(450),
  possible_impact: z.string().trim().min(5).max(450),
  affected_users: z.array(z.string().trim().min(2).max(80)).min(1).max(6),
  priority: z.enum(PRIORITY_LEVELS),
  priority_reason: z.string().trim().min(5).max(320),
  uncertainty: z.string().trim().min(5).max(360),
  suggested_department_category: z.string().trim().min(3).max(160),
});
export type CivicIssue = z.infer<typeof CivicIssueSchema>;

export const ComplaintTranslationsSchema = z.object({
  en: z.string().trim().max(2400),
  mr: z.string().trim().max(2400),
  hi: z.string().trim().max(2400),
});
export type ComplaintTranslations = z.infer<typeof ComplaintTranslationsSchema>;

export const CivicAnalysisReportSchema = z.object({
  status: z.enum(ANALYSIS_STATUSES),
  status_summary: z.string().trim().min(5).max(400),
  observations: z.array(z.string().trim().min(3).max(280)).min(1).max(8),
  user_claims: z.array(z.string().trim().min(2).max(280)).max(6),
  audio_claims: z.array(z.string().trim().min(2).max(280)).max(6).default([]),
  audio_summary: z.string().trim().max(320).nullable().default(null),
  issues: z.array(CivicIssueSchema).max(5),
  clarification_question: z.string().trim().max(280).nullable(),
  next_steps: z.array(z.string().trim().min(3).max(240)).max(6),
  complaint_translations: ComplaintTranslationsSchema,
});
export type CivicAnalysisReport = z.infer<typeof CivicAnalysisReportSchema>;

export const CoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(50000).optional(),
});
export type Coordinates = z.infer<typeof CoordinatesSchema>;

export const ClarificationInputSchema = z.object({
  sessionId: z
    .string()
    .trim()
    .regex(/^nls_[a-f0-9]{24}$/, 'Invalid clarification session ID format.'),
  questionAsked: z.string().trim().min(3).max(300),
  userAnswer: z.string().trim().max(600),
  proceedWithUncertainty: z.boolean(),
});
export type ClarificationInput = z.infer<typeof ClarificationInputSchema>;

export const AudioInputSchema = z.object({
  audioBase64: z.string().min(32).max(3_000_000),
  mimeType: z.enum(ALLOWED_AUDIO_MIME_TYPES),
  durationSeconds: z.number().min(0.1).max(21).optional(),
});
export type AudioInput = z.infer<typeof AudioInputSchema>;

export const AnalyzeRequestSchema = z.object({
  imageBase64: z.string().min(64).max(7_500_000),
  mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  audio: AudioInputSchema.nullable().optional().default(null),
  mode: z.enum(ANALYSIS_MODES),
  language: z.enum(REPORT_LANGUAGES),
  userNote: z.string().trim().max(1000).optional().default(''),
  locality: z.string().trim().max(200).optional().default(''),
  coordinates: CoordinatesSchema.nullable().optional().default(null),
  clarification: ClarificationInputSchema.nullable().optional().default(null),
});
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export interface AgentTraceEvent {
  id: string;
  requestId: string;
  stage: string;
  logicalRoles: string[];
  outcome: TraceOutcome;
  durationMs: number;
  executionType: TraceExecutionType;
  model?: string;
  summary: string;
  timestampIso: string;
}

export interface AnalyzeResponse {
  requestId: string;
  sessionId: string;
  model: string;
  clarificationUsed: boolean;
  report: CivicAnalysisReport;
  trace: AgentTraceEvent[];
  disclaimer: string;
}

export interface ApiErrorResponse {
  error: {
    code:
      | 'VALIDATION_ERROR'
      | 'RATE_LIMITED'
      | 'CONCURRENCY_LIMIT'
      | 'PAYLOAD_TOO_LARGE'
      | 'UPSTREAM_TIMEOUT'
      | 'UPSTREAM_QUOTA'
      | 'UPSTREAM_AUTH'
      | 'UPSTREAM_MODEL_ERROR'
      | 'SCHEMA_VALIDATION_FAILED'
      | 'CLARIFICATION_LIMIT_REACHED'
      | 'INTERNAL_ERROR';
    message: string;
    retryable: boolean;
    retryAfterSeconds?: number;
  };
  requestId: string;
  trace: AgentTraceEvent[];
}

export interface SessionReportEntry {
  id: string;
  createdAtIso: string;
  mode: AnalysisMode;
  language: ReportLanguage;
  locality: string;
  coordinates: Coordinates | null;
  report: CivicAnalysisReport;
  editedComplaints: ComplaintTranslations;
  trace: AgentTraceEvent[];
  model: string;
  requestId: string;
  localStatus: 'draft' | 'reviewed' | 'shared' | 'resolved_by_user';
  storageSource?: 'session' | 'cloud';
  cloudSavedAtIso?: string | null;
}

export const AuthorityLookupRequestSchema = z.object({
  category: z.enum(ISSUE_CATEGORIES),
  suggestedDepartmentCategory: z.string().trim().max(200).optional().default(''),
  locality: z.string().trim().min(2).max(200),
  coordinates: CoordinatesSchema.nullable().optional().default(null),
  language: z.enum(REPORT_LANGUAGES).optional().default('en'),
});
export type AuthorityLookupRequest = z.infer<typeof AuthorityLookupRequestSchema>;

export interface GroundedAuthoritySource {
  title: string;
  url: string;
  hostname: string;
  isOfficialPublicDomain: boolean;
}

export interface AuthorityLookupResponse {
  requestId: string;
  model: string;
  durationMs: number;
  localityQueried: string;
  genericDepartment: string;
  verificationStatus:
    | 'grounded_official_candidates'
    | 'grounded_sources_unverified_jurisdiction'
    | 'unverified_no_sources';
  summary: string;
  jurisdictionDisclaimer: string;
  sources: GroundedAuthoritySource[];
}

export interface HealthResponse {
  status: 'ok';
  model: string;
  release: string;
  capabilities: {
    imageTextAnalysis: boolean;
    nativeAudioAnalysis: boolean;
    structuredValidation: boolean;
    clarificationTurnLimit: number;
    schemaRepairLimit: number;
    authAndFirestore: 'enabled_client_sdk_owner_rules';
    insightsAndMaps: 'enabled_scoped_insights_optional_map_and_lookup';
  };
  limits: {
    maxImageBytes: number;
    maxAudioBytes: number;
    maxAudioDurationSeconds: number;
    maxRequestsPerClientWindow: number;
    windowMinutes: number;
    timeoutMs: number;
  };
}
