import crypto from 'node:crypto';
import type { Request } from 'express';
import type {
  AllowedAudioMimeType,
  AllowedImageMimeType,
  AnalysisMode,
} from '../shared/types.ts';
import { SERVER_CONFIG } from './config.ts';

export function createRequestId(): string {
  return `nl_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function createSessionId(): string {
  return `nls_${crypto.randomBytes(12).toString('hex')}`;
}

export function extractClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    typeof forwarded === 'string' && forwarded.length > 0
      ? forwarded.split(',')[0].trim()
      : req.socket.remoteAddress || 'unknown';
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 64) : '';
  return crypto.createHash('sha256').update(`${rawIp}|${ua}`).digest('hex').slice(0, 16);
}

export function sanitizeUntrustedText(input: string, maxLength: number): string {
  if (!input) return '';
  // Strip null bytes and non-printable control characters while preserving newlines, tabs, and Devanagari/Unicode
  const cleaned = input
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim();
  return cleaned.slice(0, maxLength);
}

export interface DecodedImageResult {
  base64Clean: string;
  byteLength: number;
  mimeType: AllowedImageMimeType;
}

export function validateAndDecodeImage(
  rawBase64: string,
  claimedMime: AllowedImageMimeType,
): DecodedImageResult {
  const cleaned = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').replace(/\s+/g, '');
  if (!cleaned || cleaned.length < 64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    throw new ImageValidationError('Image payload is not valid base64 data.');
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.byteLength === 0) {
    throw new ImageValidationError('Uploaded image is empty.');
  }
  if (buffer.byteLength > SERVER_CONFIG.maxImageBytes) {
    throw new ImageValidationError(
      `Image exceeds the 5 MB limit (${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB received).`,
      true,
    );
  }

  if (!matchesMagicBytes(buffer, claimedMime)) {
    throw new ImageValidationError(
      `Image binary signature does not match declared format (${claimedMime}). Please upload a valid JPEG, PNG, or WebP photo.`,
    );
  }

  return {
    base64Clean: cleaned,
    byteLength: buffer.byteLength,
    mimeType: claimedMime,
  };
}

function matchesMagicBytes(buf: Buffer, mimeType: AllowedImageMimeType): boolean {
  if (buf.byteLength < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export class ImageValidationError extends Error {
  readonly isTooLarge: boolean;
  constructor(message: string, isTooLarge = false) {
    super(message);
    this.name = 'ImageValidationError';
    this.isTooLarge = isTooLarge;
  }
}

export class AudioValidationError extends Error {
  readonly isTooLarge: boolean;
  constructor(message: string, isTooLarge = false) {
    super(message);
    this.name = 'AudioValidationError';
    this.isTooLarge = isTooLarge;
  }
}

export interface DecodedAudioResult {
  base64Clean: string;
  byteLength: number;
  mimeType: AllowedAudioMimeType;
  durationSeconds?: number;
}

export function validateAndDecodeAudio(
  rawBase64: string,
  claimedMime: AllowedAudioMimeType,
  durationSeconds?: number,
): DecodedAudioResult {
  if (
    typeof durationSeconds === 'number' &&
    durationSeconds > SERVER_CONFIG.maxAudioDurationSeconds + 1
  ) {
    throw new AudioValidationError(
      `Voice note exceeds the ${SERVER_CONFIG.maxAudioDurationSeconds}-second limit.`,
      true,
    );
  }

  const cleaned = rawBase64
    .replace(/^data:audio\/[a-zA-Z0-9.+-]+(?:;[^;,]+)*;base64,/, '')
    .replace(/\s+/g, '');
  if (!cleaned || cleaned.length < 32 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    throw new AudioValidationError('Audio payload is not valid base64 data.');
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.byteLength < 16) {
    throw new AudioValidationError('Recorded or uploaded audio clip is empty or too short.');
  }
  if (buffer.byteLength > SERVER_CONFIG.maxAudioBytes) {
    throw new AudioValidationError(
      `Audio note exceeds the ${Math.round(SERVER_CONFIG.maxAudioBytes / (1024 * 1024))} MB limit (${(
        buffer.byteLength /
        (1024 * 1024)
      ).toFixed(2)} MB received).`,
      true,
    );
  }

  if (!matchesAudioMagicBytes(buffer, claimedMime)) {
    throw new AudioValidationError(
      `Audio file signature does not match declared format (${claimedMime}). Please record again or upload a valid WebM, MP4/M4A, OGG, MP3, or WAV clip.`,
    );
  }

  return {
    base64Clean: cleaned,
    byteLength: buffer.byteLength,
    mimeType: claimedMime,
    durationSeconds,
  };
}

function matchesAudioMagicBytes(buf: Buffer, mimeType: AllowedAudioMimeType): boolean {
  if (buf.byteLength < 12) return false;
  switch (mimeType) {
    case 'audio/webm':
      // EBML header: 1A 45 DF A3
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    case 'audio/wav':
      return (
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WAVE'
      );
    case 'audio/ogg':
      return buf.subarray(0, 4).toString('ascii') === 'OggS';
    case 'audio/flac':
      return buf.subarray(0, 4).toString('ascii') === 'fLaC';
    case 'audio/mp4':
      return buf.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'audio/mpeg':
      // ID3 tag or MPEG audio frame sync (11 set bits: 0xFF followed by 0xE0 mask)
      return (
        buf.subarray(0, 3).toString('ascii') === 'ID3' ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
      );
    case 'audio/aac':
      // ADTS frame sync (FFF1/FFF9) or ISO BMFF container (ftyp)
      return (
        (buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0) ||
        buf.subarray(4, 8).toString('ascii') === 'ftyp'
      );
    default:
      return false;
  }
}

export class SlidingWindowRateLimiter {
  private readonly clientHits = new Map<string, number[]>();
  private globalHits: number[] = [];

  checkAndConsume(clientKey: string): { allowed: boolean; retryAfterSeconds?: number; scope?: 'client' | 'global' } {
    const now = Date.now();
    const cutoff = now - SERVER_CONFIG.rateLimitWindowMs;

    this.globalHits = this.globalHits.filter((ts) => ts > cutoff);
    if (this.globalHits.length >= SERVER_CONFIG.maxRequestsGlobalWindow) {
      const oldest = this.globalHits[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + SERVER_CONFIG.rateLimitWindowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds, scope: 'global' };
    }

    const existing = (this.clientHits.get(clientKey) ?? []).filter((ts) => ts > cutoff);
    if (existing.length >= SERVER_CONFIG.maxRequestsPerClientWindow) {
      this.clientHits.set(clientKey, existing);
      const oldest = existing[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + SERVER_CONFIG.rateLimitWindowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds, scope: 'client' };
    }

    existing.push(now);
    this.clientHits.set(clientKey, existing);
    this.globalHits.push(now);

    if (this.clientHits.size > 1000) {
      for (const [key, timestamps] of this.clientHits.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          this.clientHits.delete(key);
        }
      }
    }

    return { allowed: true };
  }
}

export class ConcurrencyGuard {
  private globalActive = 0;
  private readonly clientActive = new Map<string, number>();

  acquire(clientKey: string): { acquired: boolean; scope?: 'client' | 'global'; release: () => void } {
    const currentClient = this.clientActive.get(clientKey) ?? 0;
    if (currentClient >= SERVER_CONFIG.maxClientConcurrency) {
      return { acquired: false, scope: 'client', release: () => {} };
    }
    if (this.globalActive >= SERVER_CONFIG.maxGlobalConcurrency) {
      return { acquired: false, scope: 'global', release: () => {} };
    }

    this.globalActive += 1;
    this.clientActive.set(clientKey, currentClient + 1);

    let released = false;
    return {
      acquired: true,
      release: () => {
        if (released) return;
        released = true;
        this.globalActive = Math.max(0, this.globalActive - 1);
        const nextClient = (this.clientActive.get(clientKey) ?? 1) - 1;
        if (nextClient <= 0) {
          this.clientActive.delete(clientKey);
        } else {
          this.clientActive.set(clientKey, nextClient);
        }
      },
    };
  }
}

export function computeImageHash(base64Clean: string): string {
  return crypto.createHash('sha256').update(base64Clean).digest('hex').slice(0, 24);
}

interface SessionRecord {
  createdAt: number;
  clientKey: string;
  awaitingClarification: boolean;
  clarificationUsed: boolean;
  imageHash: string;
  mode: AnalysisMode;
  questionAsked: string | null;
}

export class ClarificationSessionStore {
  private readonly sessions = new Map<string, SessionRecord>();

  register(sessionId: string, mode: AnalysisMode, imageHash: string, clientKey: string): void {
    this.prune();
    this.sessions.set(sessionId, {
      createdAt: Date.now(),
      clientKey,
      awaitingClarification: false,
      clarificationUsed: false,
      imageHash,
      mode,
      questionAsked: null,
    });
  }

  markAwaitingClarification(sessionId: string, questionAsked: string): void {
    const record = this.sessions.get(sessionId);
    if (record) {
      record.awaitingClarification = true;
      record.questionAsked = questionAsked;
    }
  }

  consumeClarification(
    sessionId: string,
    imageHash: string,
    clientKey: string,
  ): { allowed: boolean; reason?: string; authoritativeQuestion?: string } {
    this.prune();
    const record = this.sessions.get(sessionId);
    if (!record) {
      // Allow at most one bounded turn if Cloud Run recycled an instance mid-session,
      // then immediately lock the sessionId against reuse.
      this.sessions.set(sessionId, {
        createdAt: Date.now(),
        clientKey,
        awaitingClarification: false,
        clarificationUsed: true,
        imageHash,
        mode: 'civic_issue',
        questionAsked: null,
      });
      return { allowed: true };
    }
    if (record.clientKey !== clientKey) {
      return {
        allowed: false,
        reason: 'This clarification session belongs to a different client session.',
      };
    }
    if (record.clarificationUsed) {
      return {
        allowed: false,
        reason: 'This session has already used its one allowed clarification turn.',
      };
    }
    if (!record.awaitingClarification) {
      return {
        allowed: false,
        reason: 'This session does not have an open clarification question.',
      };
    }
    if (record.imageHash !== imageHash) {
      return {
        allowed: false,
        reason: 'Clarification turn must reuse the original session image.',
      };
    }
    record.awaitingClarification = false;
    record.clarificationUsed = true;
    return {
      allowed: true,
      authoritativeQuestion: record.questionAsked ?? undefined,
    };
  }

  private prune(): void {
    const cutoff = Date.now() - SERVER_CONFIG.sessionTtlMs;
    for (const [id, rec] of this.sessions.entries()) {
      if (rec.createdAt < cutoff) {
        this.sessions.delete(id);
      }
    }
    while (this.sessions.size > SERVER_CONFIG.maxTrackedSessions) {
      const oldestKey = this.sessions.keys().next().value;
      if (!oldestKey) break;
      this.sessions.delete(oldestKey);
    }
  }
}

export const rateLimiter = new SlidingWindowRateLimiter();
export const concurrencyGuard = new ConcurrencyGuard();
export const clarificationStore = new ClarificationSessionStore();
