import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Mic,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { LANGUAGE_META, UI_COPY } from '../shared/i18n.ts';
import { REPORT_LANGUAGES } from '../shared/types.ts';
import type {
  AgentTraceEvent,
  AnalysisMode,
  Coordinates,
  ReportLanguage,
} from '../shared/types.ts';
import {
  MAX_AUDIO_DURATION_SECONDS,
  detectSupportedAudioRecorder,
  prepareAudioBlob,
  prepareUploadedAudioFile,
} from '../utils/audioProcessor.ts';
import type { PreparedAudio } from '../utils/audioProcessor.ts';
import {
  formatBytes,
  prepareImageFile,
  prepareSampleImage,
} from '../utils/imageProcessor.ts';
import type { PreparedImage } from '../utils/imageProcessor.ts';
import { AgentTracePanel } from './AgentTracePanel.tsx';

const SAMPLE_ISSUE_IMG = '/src/assets/images/sample_issue_footpath_1796443701370.jpg';
const SAMPLE_NORMAL_IMG = '/src/assets/images/sample_normal_walkway_1796443701949.jpg';

interface IntakeWorkspaceProps {
  mode: AnalysisMode;
  onModeChange: (mode: AnalysisMode) => void;
  language: ReportLanguage;
  onLanguageChange: (lang: ReportLanguage) => void;
  preparedImage: PreparedImage | null;
  onImageChange: (img: PreparedImage | null) => void;
  preparedAudio: PreparedAudio | null;
  onAudioChange: (audio: PreparedAudio | null) => void;
  userNote: string;
  onUserNoteChange: (val: string) => void;
  locality: string;
  onLocalityChange: (val: string) => void;
  coordinates: Coordinates | null;
  onCoordinatesChange: (coords: Coordinates | null) => void;
  isAnalyzing: boolean;
  analysisElapsedSec?: number;
  errorState: {
    message: string;
    retryable: boolean;
    requestId?: string;
    trace: AgentTraceEvent[];
  } | null;
  onSubmitAnalysis: () => void;
  onCancelAnalysis: () => void;
  onAnnounce: (msg: string) => void;
}

export function IntakeWorkspace({
  mode,
  onModeChange,
  language,
  onLanguageChange,
  preparedImage,
  onImageChange,
  preparedAudio,
  onAudioChange,
  userNote,
  onUserNoteChange,
  locality,
  onLocalityChange,
  coordinates,
  onCoordinatesChange,
  isAnalyzing,
  analysisElapsedSec = 0,
  errorState,
  onSubmitAnalysis,
  onCancelAnalysis,
  onAnnounce,
}: IntakeWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioFileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartMsRef = useRef<number>(0);

  const [imageError, setImageError] = useState<string | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isProcessingAudio, setIsProcessingAudio] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  const recorderConfig = useMemo(() => detectSupportedAudioRecorder(), []);
  const copy = UI_COPY[language];
  const langMeta = LANGUAGE_META[language];

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore teardown errors
        }
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function stopRecordingTracks() {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  }

  async function handleStartRecording() {
    if (!recorderConfig) {
      setAudioError(
        'Live microphone recording is not supported in this browser. Upload a short audio file or type your note instead.',
      );
      return;
    }
    setAudioError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const recorder = new MediaRecorder(stream, {
        mimeType: recorderConfig.recorderMimeType,
        audioBitsPerSecond: 48_000,
      });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        stopRecordingTracks();
        setIsRecording(false);
        setAudioError('Recording failed due to a browser audio error. Use audio upload or text note instead.');
      };

      recorder.onstop = async () => {
        const elapsedSec = Math.min(
          MAX_AUDIO_DURATION_SECONDS,
          Math.max(0.2, (Date.now() - recordStartMsRef.current) / 1000),
        );
        stopRecordingTracks();
        setIsRecording(false);

        const blob = new Blob(audioChunksRef.current, { type: recorderConfig.apiMimeType });
        audioChunksRef.current = [];

        setIsProcessingAudio(true);
        try {
          const nextAudio = await prepareAudioBlob({
            blob,
            mimeType: recorderConfig.apiMimeType,
            fileName: `voice-note-${Date.now()}.${recorderConfig.apiMimeType.split('/')[1] || 'webm'}`,
            source: 'recorded',
            measuredDurationSeconds: elapsedSec,
          });
          if (preparedAudio?.previewUrl) {
            URL.revokeObjectURL(preparedAudio.previewUrl);
          }
          onAudioChange(nextAudio);
          onAnnounce(
            `Voice note recorded (${nextAudio.durationSeconds?.toFixed(1) ?? elapsedSec.toFixed(1)} seconds, ${formatBytes(nextAudio.bytes)}).`,
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to prepare voice recording.';
          setAudioError(msg);
          onAnnounce(msg);
        } finally {
          setIsProcessingAudio(false);
        }
      };

      recordStartMsRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start(250);
      onAnnounce('Recording voice note. Maximum 20 seconds.');

      recordTimerRef.current = setInterval(() => {
        const elapsed = (Date.now() - recordStartMsRef.current) / 1000;
        setRecordingSeconds(Math.min(MAX_AUDIO_DURATION_SECONDS, elapsed));
        if (elapsed >= MAX_AUDIO_DURATION_SECONDS && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 200);
    } catch (err) {
      stopRecordingTracks();
      setIsRecording(false);
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setAudioError(
          'Microphone permission was denied. You can upload an audio clip or type your description above instead.',
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setAudioError(
          'No microphone was found on this device. You can upload an audio clip or type your description above.',
        );
      } else {
        setAudioError(
          'Could not start microphone recording in this browser. Upload an audio clip or use the text note field.',
        );
      }
      onAnnounce('Microphone recording unavailable. Text note and file upload remain available.');
    }
  }

  function handleStopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }

  async function handleAudioFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioError(null);
    setIsProcessingAudio(true);
    try {
      const nextAudio = await prepareUploadedAudioFile(file);
      if (preparedAudio?.previewUrl) {
        URL.revokeObjectURL(preparedAudio.previewUrl);
      }
      onAudioChange(nextAudio);
      onAnnounce(`Voice note uploaded: ${nextAudio.fileName}, ${formatBytes(nextAudio.bytes)}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load audio file.';
      setAudioError(msg);
      onAnnounce(msg);
    } finally {
      setIsProcessingAudio(false);
      if (audioFileInputRef.current) {
        audioFileInputRef.current.value = '';
      }
    }
  }

  function handleRemoveAudio() {
    if (preparedAudio?.previewUrl) {
      URL.revokeObjectURL(preparedAudio.previewUrl);
    }
    onAudioChange(null);
    setAudioError(null);
    onAnnounce('Voice note removed.');
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError(null);
    setIsProcessingImage(true);
    try {
      const processed = await prepareImageFile(file);
      onImageChange(processed);
      onAnnounce(`Photo ready: ${processed.fileName}, ${formatBytes(processed.processedBytes)}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process selected photo.';
      setImageError(msg);
      onAnnounce(msg);
    } finally {
      setIsProcessingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  async function handleLoadSample(sampleType: 'issue' | 'normal') {
    setImageError(null);
    setIsProcessingImage(true);
    try {
      const url = sampleType === 'issue' ? SAMPLE_ISSUE_IMG : SAMPLE_NORMAL_IMG;
      const name =
        sampleType === 'issue' ? 'sample-broken-footpath.jpg' : 'sample-intact-walkway.jpg';
      const processed = await prepareSampleImage(url, name);
      onImageChange(processed);
      onAnnounce(
        sampleType === 'issue'
          ? 'Loaded sample photo of a damaged footpath for testing.'
          : 'Loaded sample photo of a clean, intact walkway for testing.',
      );
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Failed to load sample photo.');
    } finally {
      setIsProcessingImage(false);
    }
  }

  function handleRequestLocation() {
    if (!navigator.geolocation) {
      setGeoStatus('Geolocation is not supported in this browser. Enter locality manually instead.');
      return;
    }
    setIsLocating(true);
    setGeoStatus(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: Coordinates = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
        };
        onCoordinatesChange(next);
        setGeoStatus('Opt-in coordinates attached for this request only.');
        setIsLocating(false);
        onAnnounce('Current coordinates added to your draft.');
      },
      (geoErr) => {
        const reason =
          geoErr.code === geoErr.PERMISSION_DENIED
            ? 'Location permission was declined. You can type a street or landmark instead.'
            : 'Unable to determine current location right now. Please enter locality manually.';
        setGeoStatus(reason);
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!preparedImage) {
      setImageError('Please capture or upload one photo before running analysis.');
      onAnnounce('Please upload a photo first.');
      return;
    }
    onSubmitAnalysis();
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 md:py-10 space-y-6">
      {/* Page Header & Interactive Mode / Language Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {mode === 'accessibility'
              ? 'Check public-space accessibility'
              : 'Report a civic issue'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {mode === 'accessibility'
              ? 'Inspect footpaths, ramps, tactile tiles, and crossings for barriers affecting mobility-aid users, older adults, and low-vision pedestrians.'
              : 'Capture or upload one photo to document visible civic defects, separate observations from notes, and prepare a multilingual complaint draft.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Interactive Mode Selector */}
          <div
            role="group"
            aria-label="Assessment mode"
            className="inline-flex items-center p-1 bg-slate-200/70 rounded-xl"
          >
            <button
              type="button"
              onClick={() => onModeChange('civic_issue')}
              aria-pressed={mode === 'civic_issue'}
              className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'civic_issue'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Civic issue
            </button>
            <button
              type="button"
              onClick={() => onModeChange('accessibility')}
              aria-pressed={mode === 'accessibility'}
              className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'accessibility'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Accessibility check
            </button>
          </div>

          {/* Interactive Language Selector */}
          <div
            role="group"
            aria-label="Preferred language"
            className="inline-flex items-center p-1 bg-slate-200/70 rounded-xl"
          >
            {REPORT_LANGUAGES.map((code) => {
              const meta = LANGUAGE_META[code];
              const active = language === code;
              return (
                <button
                  key={code}
                  type="button"
                  lang={meta.htmlLang}
                  onClick={() => onLanguageChange(code)}
                  aria-pressed={active}
                  className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-blue-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {meta.nativeLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main 2-Column Intake Form */}
      <form
        onSubmit={handleFormSubmit}
        noValidate
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left Column: Photo Upload / Preview */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  1. Evidence photo (required)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  One JPEG, PNG, or WebP image · Max 5 MB · Auto-resized to ~1600px longest edge
                </p>
              </div>
              {preparedImage ? (
                <button
                  type="button"
                  onClick={() => {
                    onImageChange(null);
                    setImageError(null);
                  }}
                  disabled={isAnalyzing}
                  className="min-h-[44px] px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-red-700 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              ) : null}
            </div>

            <input
              ref={fileInputRef}
              id="civic-photo-input"
              type="file"
              aria-label="Choose or capture civic evidence photo"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileSelect}
              disabled={isAnalyzing || isProcessingImage}
              className="sr-only"
            />

            {!preparedImage ? (
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 sm:p-8 text-center bg-slate-50/70 space-y-4">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 mx-auto flex items-center justify-center text-blue-800">
                  {isProcessingImage ? (
                    <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera className="w-6 h-6" aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    {isProcessingImage ? 'Preparing image...' : 'Take or upload a clear daytime photo'}
                  </p>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto">
                    Frame the surface, obstruction, or ramp clearly. Keep identifiable faces and
                    vehicle license plates out of the shot.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isAnalyzing || isProcessingImage}
                    className="min-h-[44px] px-5 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>Choose or capture photo</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]">
                  <img
                    src={preparedImage.dataUrl}
                    alt={`Selected evidence photo: ${preparedImage.fileName}`}
                    className="w-full h-full object-contain bg-slate-900/5"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                  <span className="truncate max-w-[240px] font-medium text-slate-800">
                    {preparedImage.fileName}
                  </span>
                  <span>
                    {preparedImage.width} × {preparedImage.height}px ·{' '}
                    {formatBytes(preparedImage.processedBytes)}
                    {preparedImage.wasCompressed
                      ? ` (from ${formatBytes(preparedImage.originalBytes)})`
                      : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isAnalyzing || isProcessingImage}
                  className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Replace photo</span>
                </button>
              </div>
            )}

            {imageError ? (
              <p role="alert" className="text-xs font-medium text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{imageError}</span>
              </p>
            ) : null}

            {/* Optional test sample loader for transparent verification */}
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">Need a sample photo to test?</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleLoadSample('issue')}
                  disabled={isAnalyzing || isProcessingImage}
                  className="min-h-[44px] px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  Damaged footpath sample
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSample('normal')}
                  disabled={isAnalyzing || isProcessingImage}
                  className="min-h-[44px] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  Clean walkway sample
                </button>
              </div>
            </div>
          </div>

          {/* Privacy & AI Disclosure */}
          <div className="bg-slate-100/80 border border-slate-200 rounded-2xl p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-slate-900">
              <ShieldAlert className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
              <h3
                lang={langMeta.htmlLang}
                className={`text-sm font-semibold ${langMeta.isDevanagari ? 'devanagari-readable' : ''}`}
              >
                {copy.privacyHeadline}
              </h3>
            </div>
            <p
              lang={langMeta.htmlLang}
              className={`text-xs text-slate-600 leading-relaxed ${
                langMeta.isDevanagari ? 'devanagari-readable' : ''
              }`}
            >
              {copy.privacyBody}
            </p>
          </div>
        </div>

        {/* Right Column: Context, Audio Slot, Location & Submit */}
        <div className="lg:col-span-6 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              2. Optional reporter context
            </h2>

            {/* Text description */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="reporter-note" className="text-sm font-medium text-slate-800">
                  Describe what you observed (optional)
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {userNote.length}/1000
                </span>
              </div>
              <textarea
                id="reporter-note"
                rows={4}
                maxLength={1000}
                value={userNote}
                onChange={(e) => onUserNoteChange(e.target.value)}
                disabled={isAnalyzing}
                placeholder="Example: Broken slabs near the bus stop entrance have stayed flooded since last week; wheelchair users have to enter the carriageway."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none disabled:bg-slate-50"
              />
              <p className="text-xs text-slate-500">
                Your note is recorded separately as a reporter claim and never overstated as visual fact.
              </p>
            </div>

            {/* Native Voice Note Capture & Upload (Checkpoint C) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Voice note (optional · up to 20s, max 2 MB)
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Speak in English, मराठी, or हिन्दी. Sent directly to Gemini alongside the photo
                    and attributed separately from visual observations.
                  </p>
                </div>
                {preparedAudio ? (
                  <button
                    type="button"
                    onClick={handleRemoveAudio}
                    disabled={isAnalyzing || isRecording}
                      className="min-h-[44px] px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-red-700 hover:bg-red-50 rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                ) : null}
              </div>

              <input
                ref={audioFileInputRef}
                id="civic-audio-input"
                type="file"
                aria-label="Upload audio voice note"
                accept="audio/webm,audio/mp4,audio/mpeg,audio/wav,audio/ogg,audio/aac,audio/flac,audio/x-m4a,.webm,.m4a,.mp3,.wav,.ogg,.aac,.flac"
                onChange={handleAudioFileUpload}
                disabled={isAnalyzing || isRecording || isProcessingAudio}
                className="sr-only"
              />

              {!preparedAudio ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  {recorderConfig ? (
                    isRecording ? (
                      <button
                        type="button"
                        onClick={handleStopRecording}
                        className="min-h-[44px] px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span className="font-mono tabular-nums">
                          Stop recording ({recordingSeconds.toFixed(1)}s / {MAX_AUDIO_DURATION_SECONDS}s)
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartRecording}
                        disabled={isAnalyzing || isProcessingAudio}
                        className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-xs font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        <Mic className="w-4 h-4 text-blue-800" aria-hidden="true" />
                        <span>Record voice note</span>
                      </button>
                    )
                  ) : (
                    <p className="text-xs text-slate-600">
                      Browser microphone recording is unsupported here—upload an audio clip or use
                      the text note above.
                    </p>
                  )}

                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={() => audioFileInputRef.current?.click()}
                      disabled={isAnalyzing || isProcessingAudio}
                      className="min-h-[44px] px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      {isProcessingAudio ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Upload audio clip</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-2">
                  <audio
                    controls
                    src={preparedAudio.previewUrl}
                    className="w-full h-10"
                    aria-label="Preview of attached voice note"
                  />
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    {preparedAudio.source === 'recorded' ? 'Recorded' : 'Uploaded'} ·{' '}
                    {preparedAudio.mimeType} · {formatBytes(preparedAudio.bytes)}
                    {typeof preparedAudio.durationSeconds === 'number'
                      ? ` · ${preparedAudio.durationSeconds.toFixed(1)}s`
                      : ''}
                  </p>
                </div>
              )}

              {audioError ? (
                <p role="alert" className="text-xs font-medium text-red-700 flex items-start gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{audioError}</span>
                </p>
              ) : null}
            </div>

            {/* Location: manual locality + opt-in browser coordinates */}
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="space-y-1.5">
                <label htmlFor="locality-input" className="text-sm font-medium text-slate-800">
                  Locality or nearest landmark (optional)
                </label>
                <input
                  id="locality-input"
                  type="text"
                  maxLength={200}
                  value={locality}
                  onChange={(e) => onLocalityChange(e.target.value)}
                  disabled={isAnalyzing}
                  placeholder="e.g., Near Fergusson College Road bus stop, Shivajinagar, Pune"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleRequestLocation}
                  disabled={isAnalyzing || isLocating}
                  className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {isLocating ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <MapPin className="w-4 h-4 text-blue-800" aria-hidden="true" />
                  )}
                  <span>
                    {coordinates ? 'Refresh opt-in coordinates' : 'Attach current coordinates (opt-in)'}
                  </span>
                </button>

                {coordinates ? (
                  <div className="inline-flex items-center gap-2 text-xs font-mono tabular-nums text-slate-700">
                    <span>
                      {coordinates.lat.toFixed(5)}, {coordinates.lng.toFixed(5)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onCoordinatesChange(null);
                        setGeoStatus('Coordinates cleared.');
                      }}
                      aria-label="Clear coordinates"
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-500 hover:text-red-700 rounded-lg"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
              </div>

              {geoStatus ? <p className="text-xs text-slate-600">{geoStatus}</p> : null}
            </div>

            {/* Submit & Cancel Controls */}
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="submit"
                disabled={
                  isAnalyzing ||
                  isProcessingImage ||
                  isRecording ||
                  isProcessingAudio ||
                  !preparedImage
                }
                className="flex-1 min-h-[48px] px-6 py-3 bg-blue-800 hover:bg-blue-900 disabled:bg-slate-300 disabled:text-slate-600 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span className="tabular-nums">
                      {analysisElapsedSec > 0
                        ? `Analysing with Gemini (${analysisElapsedSec}s)...`
                        : 'Sending to NagarLens server...'}
                    </span>
                  </>
                ) : (
                  <span>Analyse evidence</span>
                )}
              </button>

              {isAnalyzing ? (
                <button
                  type="button"
                  onClick={onCancelAnalysis}
                  className="min-h-[48px] px-4 py-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-sm font-medium rounded-xl transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </div>

          {/* Honest Error State & Bounded Retry */}
          {errorState ? (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-start gap-2.5 text-red-900">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold">Analysis could not be completed</h3>
                  <p className="text-sm text-red-800 leading-relaxed">{errorState.message}</p>
                  {errorState.requestId ? (
                    <p className="text-xs font-mono text-red-700">
                      Request ID: {errorState.requestId}
                    </p>
                  ) : null}
                </div>
              </div>

              {errorState.retryable && preparedImage ? (
                <button
                  type="button"
                  onClick={onSubmitAnalysis}
                  disabled={isAnalyzing}
                  className="min-h-[44px] px-4 py-2 bg-white hover:bg-red-100 text-red-900 border border-red-300 text-xs font-semibold rounded-xl inline-flex items-center gap-2 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry analysis</span>
                </button>
              ) : null}

              {errorState.trace.length > 0 ? (
                <div className="pt-2">
                  <AgentTracePanel
                    trace={errorState.trace}
                    requestId={errorState.requestId}
                    defaultOpen={false}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </form>
    </div>
  );
}
