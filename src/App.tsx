import { useEffect, useRef, useState } from 'react';
import { ClarificationCard } from './components/ClarificationCard.tsx';
import { IntakeWorkspace } from './components/IntakeWorkspace.tsx';
import { LandingView } from './components/LandingView.tsx';
import { MyReportsView } from './components/MyReportsView.tsx';
import { ReviewWorkspace } from './components/ReviewWorkspace.tsx';
import { TopBar } from './components/TopBar.tsx';
import type { AppView } from './components/TopBar.tsx';
import {
  ClientApiError,
  analyzeCivicEvidence,
  fetchServerHealth,
} from './services/apiClient.ts';
import type {
  AgentTraceEvent,
  AnalysisMode,
  AnalyzeResponse,
  ComplaintTranslations,
  Coordinates,
  ReportLanguage,
  SessionReportEntry,
} from './shared/types.ts';
import type { PreparedAudio } from './utils/audioProcessor.ts';
import type { PreparedImage } from './utils/imageProcessor.ts';

type WorkspaceStage = 'intake' | 'clarification' | 'review';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('home');
  const [workspaceStage, setWorkspaceStage] = useState<WorkspaceStage>('intake');
  const [mode, setMode] = useState<AnalysisMode>('civic_issue');
  const [language, setLanguage] = useState<ReportLanguage>('en');

  // Intake fields
  const [preparedImage, setPreparedImage] = useState<PreparedImage | null>(null);
  const [preparedAudio, setPreparedAudio] = useState<PreparedAudio | null>(null);
  const [userNote, setUserNote] = useState('');
  const [locality, setLocality] = useState('');
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);

  // Active request / response state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisElapsedSec, setAnalysisElapsedSec] = useState(0);
  const [activeResponse, setActiveResponse] = useState<AnalyzeResponse | null>(null);
  const [editedComplaints, setEditedComplaints] = useState<ComplaintTranslations>({
    en: '',
    mr: '',
    hi: '',
  });
  const [errorState, setErrorState] = useState<{
    message: string;
    retryable: boolean;
    requestId?: string;
    trace: AgentTraceEvent[];
  } | null>(null);

  // Session-only reviewed reports (in-memory; cloud persistence reserved for Checkpoint D)
  const [sessionReports, setSessionReports] = useState<SessionReportEntry[]>([]);
  const [viewingSessionReportId, setViewingSessionReportId] = useState<string | null>(null);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    fetchServerHealth().then((health) => {
      if (active && health?.model) {
        setActiveModel(health.model);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  function announce(message: string) {
    setLiveAnnouncement('');
    requestAnimationFrame(() => setLiveAnnouncement(message));
  }

  function handleNavigate(nextView: AppView) {
    setViewingSessionReportId(null);
    if (nextView === 'report') {
      setMode('civic_issue');
      setWorkspaceStage('intake');
      setErrorState(null);
    } else if (nextView === 'accessibility') {
      setMode('accessibility');
      setWorkspaceStage('intake');
      setErrorState(null);
    }
    setActiveView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function recordCompletedReport(res: AnalyzeResponse) {
    const entry: SessionReportEntry = {
      id: res.requestId,
      createdAtIso: new Date().toISOString(),
      mode,
      language,
      locality,
      coordinates,
      report: res.report,
      editedComplaints: { ...res.report.complaint_translations },
      trace: res.trace,
      model: res.model,
      requestId: res.requestId,
      localStatus: 'draft',
    };
    setSessionReports((prev) => [entry, ...prev]);
    setViewingSessionReportId(entry.id);
  }

  async function runInitialAnalysis() {
    if (!preparedImage) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAnalyzing(true);
    setAnalysisElapsedSec(0);
    setErrorState(null);
    announce('Sending photo and optional notes to NagarLens server for Gemini analysis.');

    try {
      const response = await analyzeCivicEvidence(
        {
          imageBase64: preparedImage.base64,
          mimeType: preparedImage.mimeType,
          audio: preparedAudio
            ? {
                audioBase64: preparedAudio.audioBase64,
                mimeType: preparedAudio.mimeType,
                durationSeconds: preparedAudio.durationSeconds,
              }
            : null,
          mode,
          language,
          userNote,
          locality,
          coordinates,
          clarification: null,
        },
        controller.signal,
        (elapsedMs) => setAnalysisElapsedSec(Math.floor(elapsedMs / 1000)),
      );

      setActiveResponse(response);
      setEditedComplaints({ ...response.report.complaint_translations });

      if (response.report.status === 'needs_clarification') {
        setWorkspaceStage('clarification');
        announce('One clarification question is ready for your response.');
      } else {
        setWorkspaceStage('review');
        recordCompletedReport(response);
        announce(`Analysis complete: ${response.report.status.replace(/_/g, ' ')}.`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'ABORTED') {
        announce('Analysis cancelled.');
      } else if (err instanceof ClientApiError) {
        setErrorState({
          message: err.message,
          retryable: err.retryable,
          requestId: err.requestId,
          trace: err.trace,
        });
        announce(`Analysis failed: ${err.message}`);
      } else {
        setErrorState({
          message: 'Unexpected error while analyzing evidence. Please try again.',
          retryable: true,
          trace: [],
        });
      }
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function runClarificationTurn(answer: string, proceedWithUncertainty: boolean) {
    if (!preparedImage || !activeResponse) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAnalyzing(true);
    setErrorState(null);
    announce('Submitting clarification turn to finalize structured report.');

    try {
      const response = await analyzeCivicEvidence(
        {
          imageBase64: preparedImage.base64,
          mimeType: preparedImage.mimeType,
          audio: preparedAudio
            ? {
                audioBase64: preparedAudio.audioBase64,
                mimeType: preparedAudio.mimeType,
                durationSeconds: preparedAudio.durationSeconds,
              }
            : null,
          mode,
          language,
          userNote,
          locality,
          coordinates,
          clarification: {
            sessionId: activeResponse.sessionId,
            questionAsked: activeResponse.report.clarification_question || '',
            userAnswer: answer,
            proceedWithUncertainty,
          },
        },
        controller.signal,
      );

      const mergedResponse: AnalyzeResponse = {
        ...response,
        trace: [...activeResponse.trace, ...response.trace],
      };

      setActiveResponse(mergedResponse);
      setEditedComplaints({ ...mergedResponse.report.complaint_translations });
      setWorkspaceStage('review');
      recordCompletedReport(mergedResponse);
      announce(`Final report ready: ${mergedResponse.report.status.replace(/_/g, ' ')}.`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof ClientApiError && err.code !== 'ABORTED') {
        setErrorState({
          message: err.message,
          retryable: err.retryable,
          requestId: err.requestId,
          trace: err.trace,
        });
        announce(`Clarification failed: ${err.message}`);
      }
    } finally {
      setIsAnalyzing(false);
    }
  }

  function handleCancelAnalysis() {
    abortRef.current?.abort();
    setIsAnalyzing(false);
  }

  function handleEditComplaint(lang: ReportLanguage, nextText: string) {
    setEditedComplaints((prev) => ({ ...prev, [lang]: nextText }));
    if (viewingSessionReportId) {
      setSessionReports((prev) =>
        prev.map((item) =>
          item.id === viewingSessionReportId
            ? {
                ...item,
                editedComplaints: { ...item.editedComplaints, [lang]: nextText },
              }
            : item,
        ),
      );
    }
  }

  function handleStartNewFromReview() {
    if (preparedAudio?.previewUrl) {
      URL.revokeObjectURL(preparedAudio.previewUrl);
    }
    setPreparedImage(null);
    setPreparedAudio(null);
    setUserNote('');
    setActiveResponse(null);
    setViewingSessionReportId(null);
    setErrorState(null);
    setWorkspaceStage('intake');
    setActiveView(mode === 'accessibility' ? 'accessibility' : 'report');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenSessionReport(entry: SessionReportEntry) {
    setViewingSessionReportId(entry.id);
    setMode(entry.mode);
    setLanguage(entry.language);
    setLocality(entry.locality);
    setCoordinates(entry.coordinates);
    setEditedComplaints({ ...entry.editedComplaints });
    setActiveResponse({
      requestId: entry.requestId,
      sessionId: entry.id,
      model: entry.model,
      clarificationUsed: false,
      report: entry.report,
      trace: entry.trace,
      disclaimer: '',
    });
    setPreparedImage(null);
    setWorkspaceStage('review');
    setActiveView(entry.mode === 'accessibility' ? 'accessibility' : 'report');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const isInWorkspace = activeView === 'report' || activeView === 'accessibility';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 pb-20 md:pb-0">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-blue-800 focus:text-white focus:rounded-lg focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Screen-reader live status region */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <TopBar
        activeView={activeView}
        onNavigate={handleNavigate}
        sessionReportCount={sessionReports.length}
      />

      <main id="main-content" className="flex-1">
        {activeView === 'home' ? (
          <LandingView
            onStartReport={() => handleNavigate('report')}
            onStartAccessibility={() => handleNavigate('accessibility')}
            onOpenMyReports={() => handleNavigate('reports')}
            sessionReportCount={sessionReports.length}
            activeModel={activeModel}
          />
        ) : null}

        {isInWorkspace && workspaceStage === 'intake' ? (
          <IntakeWorkspace
            mode={mode}
            onModeChange={(nextMode) => {
              setMode(nextMode);
              setActiveView(nextMode === 'accessibility' ? 'accessibility' : 'report');
            }}
            language={language}
            onLanguageChange={setLanguage}
            preparedImage={preparedImage}
            onImageChange={setPreparedImage}
            preparedAudio={preparedAudio}
            onAudioChange={setPreparedAudio}
            userNote={userNote}
            onUserNoteChange={setUserNote}
            locality={locality}
            onLocalityChange={setLocality}
            coordinates={coordinates}
            onCoordinatesChange={setCoordinates}
            isAnalyzing={isAnalyzing}
            analysisElapsedSec={analysisElapsedSec}
            errorState={errorState}
            onSubmitAnalysis={runInitialAnalysis}
            onCancelAnalysis={handleCancelAnalysis}
            onAnnounce={announce}
          />
        ) : null}

        {isInWorkspace && workspaceStage === 'clarification' && activeResponse && preparedImage ? (
          <ClarificationCard
            response={activeResponse}
            preparedImage={preparedImage}
            isSubmitting={isAnalyzing}
            errorMessage={errorState?.message ?? null}
            onSubmitReply={runClarificationTurn}
            onBackToIntake={() => {
              setWorkspaceStage('intake');
              setErrorState(null);
            }}
          />
        ) : null}

        {isInWorkspace && workspaceStage === 'review' && activeResponse ? (
          <ReviewWorkspace
            report={activeResponse.report}
            editedComplaints={editedComplaints}
            onEditComplaint={handleEditComplaint}
            language={language}
            onLanguageChange={setLanguage}
            locality={locality}
            coordinates={coordinates}
            imagePreviewUrl={preparedImage?.dataUrl ?? null}
            trace={activeResponse.trace}
            requestId={activeResponse.requestId}
            model={activeResponse.model}
            onStartNew={handleStartNewFromReview}
            onBackToMyReports={
              sessionReports.length > 0 ? () => handleNavigate('reports') : undefined
            }
            onAnnounce={announce}
          />
        ) : null}

        {activeView === 'reports' ? (
          <MyReportsView
            reports={sessionReports}
            onOpenReport={handleOpenSessionReport}
            onUpdateStatus={(id, nextStatus) =>
              setSessionReports((prev) =>
                prev.map((item) => (item.id === id ? { ...item, localStatus: nextStatus } : item)),
              )
            }
            onDeleteReport={(id) => {
              setSessionReports((prev) => prev.filter((item) => item.id !== id));
              announce('Removed report from current session.');
            }}
            onStartNewReport={() => handleNavigate('report')}
          />
        ) : null}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <p>
            NagarLens · Citizen evidence review &amp; accessibility reporting assistant. No
            automated government submission.
          </p>
          <p>Guest reports are exportable as .txt · Raw photos are not retained on server.</p>
        </div>
      </footer>
    </div>
  );
}
