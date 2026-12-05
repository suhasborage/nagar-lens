export const SERVER_CONFIG = {
  port: Number(process.env.PORT) || 3000,
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim(),
  maxImageBytes: 5 * 1024 * 1024, // 5 MB raw decoded image ceiling
  maxAudioBytes: 2 * 1024 * 1024, // 2 MB raw decoded audio ceiling (~20s voice clip)
  maxAudioDurationSeconds: 20,
  jsonBodyLimit: '11mb', // accommodates base64 overhead for <= 5 MB image + <= 2 MB audio + metadata
  geminiTimeoutMs: 55_000,
  rateLimitWindowMs: 10 * 60 * 1000, // 10 minutes
  maxRequestsPerClientWindow: 8,
  maxRequestsGlobalWindow: 40,
  maxGlobalConcurrency: 2,
  maxClientConcurrency: 1,
  maxSchemaRepairs: 1,
  maxClarificationTurns: 1,
  sessionTtlMs: 30 * 60 * 1000,
  maxTrackedSessions: 500,
} as const;
