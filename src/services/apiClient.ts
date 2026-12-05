import type {
  AnalyzeRequest,
  AnalyzeResponse,
  ApiErrorResponse,
  AuthorityLookupRequest,
  AuthorityLookupResponse,
  HealthResponse,
} from '../shared/types.ts';

export class ClientApiError extends Error {
  readonly code: ApiErrorResponse['error']['code'] | 'NETWORK_ERROR' | 'ABORTED';
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;
  readonly requestId?: string;
  readonly trace: ApiErrorResponse['trace'];

  constructor(params: {
    code: ClientApiError['code'];
    message: string;
    retryable: boolean;
    retryAfterSeconds?: number;
    requestId?: string;
    trace?: ApiErrorResponse['trace'];
  }) {
    super(params.message);
    this.name = 'ClientApiError';
    this.code = params.code;
    this.retryable = params.retryable;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.requestId = params.requestId;
    this.trace = params.trace ?? [];
  }
}

export async function fetchServerHealth(): Promise<HealthResponse | null> {
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

interface NdjsonFrame {
  type: 'heartbeat' | 'result' | 'error';
  elapsedMs?: number;
  httpStatus?: number;
  data?: unknown;
}

async function parseNdjsonStream(
  response: Response,
  onProgress?: (elapsedMs: number) => void,
): Promise<AnalyzeResponse> {
  if (!response.body) {
    throw new ClientApiError({
      code: 'NETWORK_ERROR',
      message: 'Connection closed before the analysis response was received. Please tap Retry.',
      retryable: true,
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processLine = (line: string): AnalyzeResponse | null => {
    const trimmed = line.trim();
    if (!trimmed) return null;
    const frame = JSON.parse(trimmed) as NdjsonFrame;
    if (frame.type === 'heartbeat') {
      if (typeof frame.elapsedMs === 'number' && onProgress) {
        onProgress(frame.elapsedMs);
      }
      return null;
    }
    if (frame.type === 'result' && frame.data) {
      return frame.data as AnalyzeResponse;
    }
    if (frame.type === 'error' && frame.data) {
      const errPayload = frame.data as Partial<ApiErrorResponse>;
      throw new ClientApiError({
        code: errPayload.error?.code ?? 'INTERNAL_ERROR',
        message: errPayload.error?.message ?? 'Analysis could not be completed. Please retry.',
        retryable: errPayload.error?.retryable ?? true,
        retryAfterSeconds: errPayload.error?.retryAfterSeconds,
        requestId: errPayload.requestId,
        trace: errPayload.trace ?? [],
      });
    }
    return null;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIdx = buffer.indexOf('\n');
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx);
      buffer = buffer.slice(newlineIdx + 1);
      const result = processLine(line);
      if (result) {
        await reader.cancel().catch(() => {});
        return result;
      }
      newlineIdx = buffer.indexOf('\n');
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    const result = processLine(buffer);
    if (result) return result;
  }

  throw new ClientApiError({
    code: 'NETWORK_ERROR',
    message: 'Connection ended before the analysis finished. Please tap Retry analysis.',
    retryable: true,
  });
}

async function performSingleAnalyzeAttempt(
  payload: AnalyzeRequest,
  signal?: AbortSignal,
  onProgress?: (elapsedMs: number) => void,
): Promise<AnalyzeResponse> {
  const response = await fetch('/api/analyze', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/x-ndjson, application/json',
    },
    body: JSON.stringify(payload),
    signal,
  });

  const contentType = response.headers.get('content-type') || '';

  if (response.ok && contentType.includes('application/x-ndjson')) {
    return parseNdjsonStream(response, onProgress);
  }

  if (contentType.includes('text/html')) {
    throw new ClientApiError({
      code: 'NETWORK_ERROR',
      message:
        'The preview session or gateway returned an HTML page instead of API data. Refresh the page and retry.',
      retryable: true,
    });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ClientApiError({
      code: 'INTERNAL_ERROR',
      message: `Server returned an unexpected response (HTTP ${response.status}). Please retry.`,
      retryable: response.status >= 500 || response.status === 408,
    });
  }

  if (!response.ok) {
    const errPayload = body as Partial<ApiErrorResponse>;
    throw new ClientApiError({
      code: errPayload.error?.code ?? 'INTERNAL_ERROR',
      message:
        errPayload.error?.message ??
        `Analysis failed with status ${response.status}. Please try again.`,
      retryable: errPayload.error?.retryable ?? response.status >= 500,
      retryAfterSeconds: errPayload.error?.retryAfterSeconds,
      requestId: errPayload.requestId,
      trace: errPayload.trace ?? [],
    });
  }

  return body as AnalyzeResponse;
}

export async function analyzeCivicEvidence(
  payload: AnalyzeRequest,
  signal?: AbortSignal,
  onProgress?: (elapsedMs: number) => void,
): Promise<AnalyzeResponse> {
  const attemptStart = Date.now();
  try {
    return await performSingleAnalyzeAttempt(payload, signal, onProgress);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ClientApiError({
        code: 'ABORTED',
        message: 'Analysis was cancelled.',
        retryable: true,
      });
    }
    if (err instanceof ClientApiError) {
      throw err;
    }

    // One bounded automatic retry on fast socket reset / container wake-up (< 4s)
    const elapsed = Date.now() - attemptStart;
    if (elapsed < 4000 && !signal?.aborted) {
      await new Promise((r) => setTimeout(r, 900));
      try {
        return await performSingleAnalyzeAttempt(payload, signal, onProgress);
      } catch (retryErr) {
        if (retryErr instanceof DOMException && retryErr.name === 'AbortError') {
          throw new ClientApiError({
            code: 'ABORTED',
            message: 'Analysis was cancelled.',
            retryable: true,
          });
        }
        if (retryErr instanceof ClientApiError) {
          throw retryErr;
        }
      }
    }

    const offlineHint =
      typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'Your device appears offline. Reconnect to the internet and tap Retry analysis.'
        : 'Connection to the NagarLens server was interrupted (this can happen if the server was waking up or on a weak mobile signal). Tap Retry analysis—or refresh if the preview session expired.';

    throw new ClientApiError({
      code: 'NETWORK_ERROR',
      message: offlineHint,
      retryable: true,
    });
  }
}

export async function lookupOfficialAuthority(
  payload: AuthorityLookupRequest,
  signal?: AbortSignal,
): Promise<AuthorityLookupResponse> {
  let response: Response;
  try {
    response = await fetch('/api/authority-lookup', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ClientApiError({
        code: 'ABORTED',
        message: 'Official portal lookup was cancelled.',
        retryable: true,
      });
    }
    throw new ClientApiError({
      code: 'NETWORK_ERROR',
      message:
        'Could not reach the portal lookup service. Your report and generic department category remain unaffected.',
      retryable: true,
    });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ClientApiError({
      code: 'INTERNAL_ERROR',
      message: `Official portal lookup returned an unexpected response (HTTP ${response.status}).`,
      retryable: response.status >= 500,
    });
  }

  if (!response.ok) {
    const errPayload = body as Partial<ApiErrorResponse>;
    throw new ClientApiError({
      code: errPayload.error?.code ?? 'INTERNAL_ERROR',
      message:
        errPayload.error?.message ??
        'Optional portal lookup could not be completed. Use the generic department category above.',
      retryable: errPayload.error?.retryable ?? response.status >= 500,
      retryAfterSeconds: errPayload.error?.retryAfterSeconds,
      requestId: errPayload.requestId,
      trace: [],
    });
  }

  return body as AuthorityLookupResponse;
}
