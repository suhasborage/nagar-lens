import { ALLOWED_AUDIO_MIME_TYPES } from '../shared/types.ts';
import type { AllowedAudioMimeType } from '../shared/types.ts';
import { formatBytes } from './imageProcessor.ts';

export const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_AUDIO_DURATION_SECONDS = 20;

export interface PreparedAudio {
  audioBase64: string;
  mimeType: AllowedAudioMimeType;
  previewUrl: string;
  fileName: string;
  bytes: number;
  durationSeconds?: number;
  source: 'recorded' | 'uploaded';
}

export interface SupportedRecorderConfig {
  recorderMimeType: string;
  apiMimeType: AllowedAudioMimeType;
}

const RECORDER_CANDIDATES: SupportedRecorderConfig[] = [
  { recorderMimeType: 'audio/webm;codecs=opus', apiMimeType: 'audio/webm' },
  { recorderMimeType: 'audio/webm', apiMimeType: 'audio/webm' },
  { recorderMimeType: 'audio/mp4;codecs=mp4a.40.2', apiMimeType: 'audio/mp4' },
  { recorderMimeType: 'audio/mp4', apiMimeType: 'audio/mp4' },
  { recorderMimeType: 'audio/ogg;codecs=opus', apiMimeType: 'audio/ogg' },
  { recorderMimeType: 'audio/ogg', apiMimeType: 'audio/ogg' },
];

export function detectSupportedAudioRecorder(): SupportedRecorderConfig | null {
  if (
    typeof window === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return null;
  }

  for (const candidate of RECORDER_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.recorderMimeType)) {
        return candidate;
      }
    } catch {
      // Ignore probe error and try next codec
    }
  }
  return null;
}

export function normalizeAudioMimeType(
  rawMime: string,
  fileName = '',
): AllowedAudioMimeType | null {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  const aliasMap: Record<string, AllowedAudioMimeType> = {
    'audio/webm': 'audio/webm',
    'audio/mp4': 'audio/mp4',
    'audio/x-m4a': 'audio/mp4',
    'audio/m4a': 'audio/mp4',
    'audio/mpeg': 'audio/mpeg',
    'audio/mp3': 'audio/mpeg',
    'audio/wav': 'audio/wav',
    'audio/x-wav': 'audio/wav',
    'audio/wave': 'audio/wav',
    'audio/ogg': 'audio/ogg',
    'audio/aac': 'audio/aac',
    'audio/x-aac': 'audio/aac',
    'audio/flac': 'audio/flac',
    'audio/x-flac': 'audio/flac',
  };

  if (base && aliasMap[base]) {
    return aliasMap[base];
  }
  if ((ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(base)) {
    return base as AllowedAudioMimeType;
  }

  const ext = fileName.toLowerCase().split('.').pop() || '';
  const extMap: Record<string, AllowedAudioMimeType> = {
    webm: 'audio/webm',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    aac: 'audio/aac',
    flac: 'audio/flac',
  };
  return extMap[ext] ?? null;
}

function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const commaIdx = reader.result.indexOf(',');
        resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
      } else {
        reject(new Error('Could not read audio clip data.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read audio clip.'));
    reader.readAsDataURL(blob);
  });
}

function probeAudioDurationSeconds(objectUrl: string): Promise<number | undefined> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const timer = setTimeout(() => resolve(undefined), 2500);
    const cleanup = () => {
      clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : undefined;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(undefined);
    };
    audio.src = objectUrl;
  });
}

export async function prepareAudioBlob(params: {
  blob: Blob;
  mimeType: AllowedAudioMimeType;
  fileName: string;
  source: 'recorded' | 'uploaded';
  measuredDurationSeconds?: number;
}): Promise<PreparedAudio> {
  if (params.blob.size < 16) {
    throw new Error('The audio clip is empty. Please speak clearly and record again.');
  }
  if (params.blob.size > MAX_AUDIO_BYTES) {
    throw new Error(
      `Audio note is ${formatBytes(params.blob.size)}, which exceeds the 2 MB limit. Keep voice notes under 20 seconds.`,
    );
  }

  const previewUrl = URL.createObjectURL(params.blob);
  const probedDuration =
    params.measuredDurationSeconds ?? (await probeAudioDurationSeconds(previewUrl));

  if (
    typeof probedDuration === 'number' &&
    probedDuration > MAX_AUDIO_DURATION_SECONDS + 0.8
  ) {
    URL.revokeObjectURL(previewUrl);
    throw new Error(
      `Audio note is ${probedDuration.toFixed(1)}s long, which exceeds the ${MAX_AUDIO_DURATION_SECONDS}-second limit.`,
    );
  }

  const audioBase64 = await readBlobAsBase64(params.blob);

  return {
    audioBase64,
    mimeType: params.mimeType,
    previewUrl,
    fileName: params.fileName,
    bytes: params.blob.size,
    durationSeconds:
      typeof probedDuration === 'number'
        ? Math.min(MAX_AUDIO_DURATION_SECONDS, Number(probedDuration.toFixed(1)))
        : undefined,
    source: params.source,
  };
}

export async function prepareUploadedAudioFile(file: File): Promise<PreparedAudio> {
  const normalized = normalizeAudioMimeType(file.type, file.name);
  if (!normalized) {
    throw new Error(
      'Unsupported audio format. Please upload WebM, M4A/MP4, MP3, WAV, OGG, AAC, or FLAC (max 20s / 2 MB), or type your note instead.',
    );
  }
  return prepareAudioBlob({
    blob: file,
    mimeType: normalized,
    fileName: file.name,
    source: 'uploaded',
  });
}
