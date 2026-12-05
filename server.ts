import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AuthorityLookupRequestSchema,
} from './src/shared/types.ts';
import type {
  ApiErrorResponse,
  AuthorityLookupResponse,
  HealthResponse,
} from './src/shared/types.ts';
import { getGenericDepartmentMapping } from './src/shared/departmentMapping.ts';
import { CATEGORY_LABELS } from './src/shared/i18n.ts';
import { SERVER_CONFIG } from './src/server/config.ts';
import { GeminiAdapterError, runGroundedAuthorityLookup } from './src/server/geminiAdapter.ts';
import {
  ConcurrencyGuard,
  SlidingWindowRateLimiter,
  concurrencyGuard,
  createRequestId,
  extractClientKey,
  rateLimiter,
  sanitizeUntrustedText,
} from './src/server/guardrails.ts';
import { OrchestratorError, runCivicOrchestrator } from './src/server/orchestrator.ts';

const authorityLookupRateLimiter = new SlidingWindowRateLimiter();
const authorityLookupConcurrencyGuard = new ConcurrencyGuard();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseUrlHost(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  try {
    return new URL(rawUrl).host;
  } catch {
    return undefined;
  }
}

function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin navigations or direct server-to-server checks

  const originHost = parseUrlHost(origin);
  if (!originHost) return false;

  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : undefined;
  const hostHeader = req.headers.host;
  const appUrlHost = parseUrlHost(process.env.APP_URL);

  return (
    originHost === hostHeader ||
    (Boolean(forwardedHost) && originHost === forwardedHost) ||
    (Boolean(appUrlHost) && originHost === appUrlHost)
  );
}

export async function createApp(): Promise<express.Express> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (keep iframe embedding intact for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(self)');
    next();
  });

  // Strict same-origin gate on /api/* (no open wildcard CORS)
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    if (!isAllowedOrigin(req)) {
      res.status(403).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Cross-origin API requests are not permitted.',
          retryable: false,
        },
        requestId: createRequestId(),
        trace: [],
      } satisfies ApiErrorResponse);
      return;
    }
    next();
  });

  const analyzeJsonParser = express.json({ limit: SERVER_CONFIG.jsonBodyLimit });
  const lightweightJsonParser = express.json({ limit: '16kb' });

  app.get('/api/health', (_req, res) => {
    const payload: HealthResponse = {
      status: 'ok',
      model: SERVER_CONFIG.geminiModel,
      release: 'R0+C+D+E+F',
      capabilities: {
        imageTextAnalysis: true,
        nativeAudioAnalysis: true,
        structuredValidation: true,
        clarificationTurnLimit: SERVER_CONFIG.maxClarificationTurns,
        schemaRepairLimit: SERVER_CONFIG.maxSchemaRepairs,
        authAndFirestore: 'enabled_client_sdk_owner_rules',
        insightsAndMaps: 'enabled_scoped_insights_optional_map_and_lookup',
      },
      limits: {
        maxImageBytes: SERVER_CONFIG.maxImageBytes,
        maxAudioBytes: SERVER_CONFIG.maxAudioBytes,
        maxAudioDurationSeconds: SERVER_CONFIG.maxAudioDurationSeconds,
        maxRequestsPerClientWindow: SERVER_CONFIG.maxRequestsPerClientWindow,
        windowMinutes: Math.round(SERVER_CONFIG.rateLimitWindowMs / 60_000),
        timeoutMs: SERVER_CONFIG.geminiTimeoutMs,
      },
    };
    res.json(payload);
  });

  app.post('/api/analyze', analyzeJsonParser, async (req, res) => {
    const requestId = createRequestId();
    const clientKey = extractClientKey(req);

    const rateCheck = rateLimiter.checkAndConsume(clientKey);
    if (!rateCheck.allowed) {
      if (rateCheck.retryAfterSeconds) {
        res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      }
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message:
            rateCheck.scope === 'global'
              ? 'NagarLens is handling high guest traffic right now. Please retry shortly.'
              : `Guest request limit reached (${SERVER_CONFIG.maxRequestsPerClientWindow} analyses per ${Math.round(
                  SERVER_CONFIG.rateLimitWindowMs / 60_000,
                )} minutes). Please wait before retrying.`,
          retryable: true,
          retryAfterSeconds: rateCheck.retryAfterSeconds,
        },
        requestId,
        trace: [],
      } satisfies ApiErrorResponse);
      return;
    }

    const slot = concurrencyGuard.acquire(clientKey);
    if (!slot.acquired) {
      res.status(429).json({
        error: {
          code: 'CONCURRENCY_LIMIT',
          message:
            slot.scope === 'client'
              ? 'An analysis from your session is already in progress. Please wait for it to finish.'
              : 'Server analysis capacity is currently busy. Please retry in a few seconds.',
          retryable: true,
          retryAfterSeconds: 5,
        },
        requestId,
        trace: [],
      } satisfies ApiErrorResponse);
      return;
    }

    const wantsNdjson =
      typeof req.headers.accept === 'string' &&
      req.headers.accept.includes('application/x-ndjson');

    const startedAt = Date.now();
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let clientDisconnected = false;

    const writeNdjsonLine = (payload: unknown) => {
      if (!clientDisconnected && !res.writableEnded) {
        res.write(`${JSON.stringify(payload)}\n`);
      }
    };

    if (wantsNdjson) {
      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();
      writeNdjsonLine({ type: 'heartbeat', stage: 'analyzing', elapsedMs: 0 });
      res.on('close', () => {
        clientDisconnected = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
      });
      heartbeatTimer = setInterval(() => {
        writeNdjsonLine({
          type: 'heartbeat',
          stage: 'analyzing',
          elapsedMs: Date.now() - startedAt,
        });
      }, 4000);
    }

    try {
      const result = await runCivicOrchestrator(req.body, requestId, clientKey);
      console.info(
        `[NagarLens] requestId=${requestId} status=${result.report.status} issues=${result.report.issues.length} model=${result.model} ms=${Date.now() - startedAt}`,
      );
      if (wantsNdjson) {
        writeNdjsonLine({ type: 'result', data: result });
        if (!res.writableEnded) res.end();
      } else {
        res.json(result);
      }
    } catch (err) {
      if (err instanceof OrchestratorError) {
        console.warn(
          `[NagarLens] requestId=${requestId} error=${err.code} http=${err.httpStatus} ms=${Date.now() - startedAt}`,
        );
        const errorBody: ApiErrorResponse = {
          error: {
            code: err.code,
            message: err.message,
            retryable: err.retryable,
          },
          requestId,
          trace: err.trace,
        };
        if (wantsNdjson) {
          writeNdjsonLine({ type: 'error', httpStatus: err.httpStatus, data: errorBody });
          if (!res.writableEnded) res.end();
        } else {
          res.status(err.httpStatus).json(errorBody);
        }
        return;
      }

      console.error(`[NagarLens] requestId=${requestId} unexpected_error ms=${Date.now() - startedAt}`);
      const errorBody: ApiErrorResponse = {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected server error occurred while processing the report.',
          retryable: true,
        },
        requestId,
        trace: [],
      };
      if (wantsNdjson) {
        writeNdjsonLine({ type: 'error', httpStatus: 500, data: errorBody });
        if (!res.writableEnded) res.end();
      } else {
        res.status(500).json(errorBody);
      }
    } finally {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      slot.release();
    }
  });

  // Checkpoint E: Optional, non-blocking read-only grounded official source lookup
  app.post('/api/authority-lookup', lightweightJsonParser, async (req, res) => {
    const requestId = createRequestId();
    const clientKey = extractClientKey(req);
    const startedAt = Date.now();

    const rateCheck = authorityLookupRateLimiter.checkAndConsume(clientKey);
    if (!rateCheck.allowed) {
      if (rateCheck.retryAfterSeconds) {
        res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      }
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many official portal lookups in a short period. Please wait before retrying.',
          retryable: true,
          retryAfterSeconds: rateCheck.retryAfterSeconds,
        },
        requestId,
        trace: [],
      } satisfies ApiErrorResponse);
      return;
    }

    const parsed = AuthorityLookupRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: first
            ? `Invalid lookup field "${first.path.join('.') || 'body'}": ${first.message}`
            : 'Please provide a locality or city name (at least 2 characters) to search.',
          retryable: false,
        },
        requestId,
        trace: [],
      } satisfies ApiErrorResponse);
      return;
    }

    const slot = authorityLookupConcurrencyGuard.acquire(clientKey);
    if (!slot.acquired) {
      res.status(429).json({
        error: {
          code: 'CONCURRENCY_LIMIT',
          message:
            slot.scope === 'client'
              ? 'An official portal lookup is already in progress. Please wait for it to finish.'
              : 'Official portal lookup capacity is temporarily busy. Please retry shortly.',
          retryable: true,
          retryAfterSeconds: 5,
        },
        requestId,
        trace: [],
      } satisfies ApiErrorResponse);
      return;
    }

    const { category, suggestedDepartmentCategory, locality, coordinates } = parsed.data;
    const cleanLocality = sanitizeUntrustedText(locality, 200);
    const mapping = getGenericDepartmentMapping(category);
    const deptHint =
      sanitizeUntrustedText(suggestedDepartmentCategory, 200) || mapping.genericDepartment;

    try {
      const lookup = await runGroundedAuthorityLookup({
        locality: cleanLocality,
        genericDepartment: deptHint,
        categoryLabel: CATEGORY_LABELS[category],
        coordinates: coordinates ?? null,
      });

      const hasOfficialSource = lookup.sources.some((s) => s.isOfficialPublicDomain);
      const verificationStatus: AuthorityLookupResponse['verificationStatus'] =
        lookup.sources.length === 0
          ? 'unverified_no_sources'
          : hasOfficialSource
            ? 'grounded_official_candidates'
            : 'grounded_sources_unverified_jurisdiction';

      const jurisdictionDisclaimer =
        verificationStatus === 'grounded_official_candidates'
          ? 'Public-domain candidate links were retrieved via Google Search. Confirm your exact municipal ward and jurisdiction directly on the official portal—NagarLens does not verify jurisdiction boundaries or submit complaints.'
          : 'No official municipal domain was verified for this exact locality. Treat all links and generic categories as unverified guidance and check your local municipal corporation directly.';

      const payload: AuthorityLookupResponse = {
        requestId,
        model: lookup.model,
        durationMs: Date.now() - startedAt,
        localityQueried: cleanLocality,
        genericDepartment: mapping.genericDepartment,
        verificationStatus,
        summary: lookup.summary,
        jurisdictionDisclaimer,
        sources: lookup.sources,
      };

      console.info(
        `[NagarLens] authority_lookup requestId=${requestId} status=${verificationStatus} sources=${lookup.sources.length} ms=${payload.durationMs}`,
      );
      res.json(payload);
    } catch (err) {
      const adapterErr =
        err instanceof GeminiAdapterError
          ? err
          : new GeminiAdapterError(
              'UPSTREAM_MODEL_ERROR',
              'Optional official portal lookup is temporarily unavailable. Your report and generic department guidance remain ready to use.',
              true,
            );
      const httpStatus =
        adapterErr.code === 'UPSTREAM_TIMEOUT'
          ? 504
          : adapterErr.code === 'UPSTREAM_QUOTA'
            ? 429
            : 502;
      const clientMessage =
        adapterErr.code === 'UPSTREAM_QUOTA'
          ? 'Live Google Search portal lookup is unavailable under the current Gemini API key quota. Your report and the generic department category guide above remain unaffected—verify your local municipal portal directly.'
          : adapterErr.message;
      console.warn(
        `[NagarLens] authority_lookup requestId=${requestId} error=${adapterErr.code} ms=${Date.now() - startedAt}`,
      );
      res.status(httpStatus).json({
        error: {
          code: adapterErr.code,
          message: clientMessage,
          retryable: adapterErr.retryable,
        },
        requestId,
        trace: [],
      } satisfies ApiErrorResponse);
    } finally {
      slot.release();
    }
  });

  // Handle JSON body parsing / payload too large errors cleanly
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const errObj = err as { type?: string; status?: number };
    if (errObj.type === 'entity.too.large' || errObj.status === 413) {
      res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request exceeds maximum allowed size (5 MB image limit). Please use a smaller photo.',
          retryable: false,
        },
        requestId: createRequestId(),
        trace: [],
      } satisfies ApiErrorResponse);
      return;
    }
    if (errObj.type === 'entity.parse.failed' || errObj.status === 400) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Malformed JSON request body.',
          retryable: false,
        },
        requestId: createRequestId(),
        trace: [],
      } satisfies ApiErrorResponse);
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  return app;
}

async function startServer(): Promise<void> {
  const app = await createApp();
  const httpServer = app.listen(SERVER_CONFIG.port, '0.0.0.0', () => {
    console.info(
      `[NagarLens] server listening on http://0.0.0.0:${SERVER_CONFIG.port} (model=${SERVER_CONFIG.geminiModel}, mode=${
        process.env.NODE_ENV || 'development'
      })`,
    );
  });
  // Tune timeouts above Cloud Run / reverse-proxy idle windows to prevent keep-alive resets
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 70_000;
  httpServer.requestTimeout = 120_000;
}

startServer().catch((err) => {
  console.error('[NagarLens] Failed to start server:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
