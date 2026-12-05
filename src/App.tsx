import { useCallback, useEffect, useRef, useState } from 'react';
import { ClarificationCard } from './components/ClarificationCard.tsx';
import { IntakeWorkspace } from './components/IntakeWorkspace.tsx';
import { LandingView } from './components/LandingView.tsx';
import { MyReportsView } from './components/MyReportsView.tsx';
import { NagarLensLogo } from './components/NagarLensLogo.tsx';
import { ReviewWorkspace } from './components/ReviewWorkspace.tsx';
import { TopBar } from './components/TopBar.tsx';
import type { AppView } from './components/TopBar.tsx';
import { useFirebaseAuth } from './firebase/FirebaseProvider.tsx';
import {
  deleteUserReportFromFirestore,
  listUserReportsFromFirestore,
  saveReviewedReportToFirestore,
  updateReportDraftInFirestore,
  updateReportLocalStatusInFirestore,
} from './firebase/reportRepository.ts';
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

function describeCloudError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string; operationType?: string };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('permission')) {
          return `Cloud ${parsed.operationType ?? 'action'} was blocked by owner-only security rules. Sign in with your verified Google account or export as .txt.`;
        }
        return `Cloud ${parsed.operationType ?? 'action'} failed: ${parsed.error}`;
      }
    } catch {
      return err.message || fallback;
    }
  }
  return fallback;
}

export default function App() {
  const {
    user,
    authReady,
    authBusy,
    authError,
    clearAuthError,
    signInWithGoogle,
    signOutUser,
  } = useFirebaseAuth();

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

  // Guest session reports (in-memory) + owner-scoped Firestore reports
  const [sessionReports, setSessionReports] = useState<SessionReportEntry[]>([]);
  const [cloudReports, setCloudReports] = useState<SessionReportEntry[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isCloudSaving, setIsCloudSaving] = useState(false);
  const [busyReportId, setBusyReportId] = useState<string | null>(null);

  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [activeReportSource, setActiveReportSource] = useState<'session' | 'cloud' | null>(null);
  const [hasUnsavedCloudDraftEdits, setHasUnsavedCloudDraftEdits] = useState(false);

  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const activeReportSourceRef = useRef<'session' | 'cloud' | null>(activeReportSource);
  activeReportSourceRef.current = activeReportSource;

  useEffect(() => {
    const handleMapsQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleMapsQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleMapsQuota);
  }, []);

  const announce = useCallback((message: string) => {
    setLiveAnnouncement('');
    requestAnimationFrame(() => setLiveAnnouncement(message));
  }, []);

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

  const refreshCloudReports = useCallback(
    async (uid: string) => {
      setCloudLoading(true);
      setCloudError(null);
      try {
        const items = await listUserReportsFromFirestore(uid);
        setCloudReports(items);
      } catch (err) {
        setCloudError(
          describeCloudError(
            err,
            'Could not load saved cloud reports right now. Guest analysis and .txt export remain available.',
          ),
        );
      } finally {
        setCloudLoading(false);
      }
    },
    [],
  );

  // Sync owner-scoped Firestore reports strictly on auth state changes; clear immediately on sign-out.
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setCloudReports([]);
      setCloudError(null);
      setCloudLoading(false);
      if (activeReportSourceRef.current === 'cloud') {
        setActiveReportId(null);
        setActiveReportSource(null);
        setHasUnsavedCloudDraftEdits(false);
        setActiveResponse(null);
        setWorkspaceStage('intake');
      }
      return;
    }
    void refreshCloudReports(user.uid);
  }, [authReady, user, refreshCloudReports]);

  function handleNavigate(nextView: AppView) {
    setCloudError(null);
    clearAuthError();
    if (nextView === 'report' || nextView === 'accessibility') {
      if (workspaceStage === 'review') {
        if (preparedAudio?.previewUrl) {
          URL.revokeObjectURL(preparedAudio.previewUrl);
        }
        setPreparedImage(null);
        setPreparedAudio(null);
        setUserNote('');
        setLocality('');
        setCoordinates(null);
        setActiveResponse(null);
      }
      setMode(nextView === 'accessibility' ? 'accessibility' : 'civic_issue');
      setWorkspaceStage('intake');
      setErrorState(null);
      setActiveReportId(null);
      setActiveReportSource(null);
      setHasUnsavedCloudDraftEdits(false);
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
      storageSource: 'session',
    };
    setSessionReports((prev) => [entry, ...prev]);
    setActiveReportId(entry.id);
    setActiveReportSource('session');
    setHasUnsavedCloudDraftEdits(false);
  }

  async function runInitialAnalysis() {
    if (!preparedImage) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAnalyzing(true);
    setAnalysisElapsedSec(0);
    setErrorState(null);
    setCloudError(null);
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
        setActiveReportId(null);
        setActiveReportSource(null);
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
    setCloudError(null);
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
        (elapsedMs) => setAnalysisElapsedSec(Math.floor(elapsedMs / 1000)),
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
    if (activeReportSource === 'session' && activeReportId) {
      setSessionReports((prev) =>
        prev.map((item) =>
          item.id === activeReportId
            ? {
                ...item,
                editedComplaints: { ...item.editedComplaints, [lang]: nextText },
              }
            : item,
        ),
      );
    } else if (activeReportSource === 'cloud' && activeReportId) {
      setHasUnsavedCloudDraftEdits(true);
    }
  }

  async function saveEntryToCloud(targetUid: string, entry: SessionReportEntry) {
    setIsCloudSaving(true);
    setBusyReportId(entry.id);
    setCloudError(null);
    try {
      const saved = await saveReviewedReportToFirestore(targetUid, {
        ...entry,
        editedComplaints:
          activeReportId === entry.id && activeReportSource === 'session'
            ? { ...editedComplaints }
            : entry.editedComplaints,
        language: activeReportId === entry.id ? language : entry.language,
      });

      setCloudReports((prev) => [saved, ...prev]);
      setSessionReports((prev) => prev.filter((item) => item.id !== entry.id));

      if (activeReportId === entry.id && activeReportSource === 'session') {
        setActiveReportId(saved.id);
        setActiveReportSource('cloud');
        setHasUnsavedCloudDraftEdits(false);
      }

      announce('Reviewed report saved privately to your Google account.');
    } catch (err) {
      setCloudError(
        describeCloudError(
          err,
          'Could not save report to Cloud Firestore right now. You can still download it as .txt.',
        ),
      );
    } finally {
      setIsCloudSaving(false);
      setBusyReportId(null);
    }
  }

  function buildActiveSessionEntry(): SessionReportEntry | null {
    if (!activeResponse) return null;
    const existing =
      activeReportSource === 'session' && activeReportId
        ? sessionReports.find((item) => item.id === activeReportId)
        : null;
    if (existing) {
      return {
        ...existing,
        language,
        editedComplaints: { ...editedComplaints },
      };
    }
    return {
      id: activeResponse.requestId,
      createdAtIso: new Date().toISOString(),
      mode,
      language,
      locality,
      coordinates,
      report: activeResponse.report,
      editedComplaints: { ...editedComplaints },
      trace: activeResponse.trace,
      model: activeResponse.model,
      requestId: activeResponse.requestId,
      localStatus: 'reviewed',
      storageSource: 'session',
    };
  }

  async function handleSaveActiveReviewToCloud() {
    if (!user) return;
    const entry = buildActiveSessionEntry();
    if (!entry) return;
    await saveEntryToCloud(user.uid, entry);
  }

  async function handleSignInAndSaveActiveReview() {
    const signedInUser = await signInWithGoogle();
    if (!signedInUser) return;
    const entry = buildActiveSessionEntry();
    if (entry) {
      await saveEntryToCloud(signedInUser.uid, entry);
    }
  }

  async function handleSaveCloudDraftEdits() {
    if (!user || activeReportSource !== 'cloud' || !activeReportId) return;
    const currentCloud = cloudReports.find((item) => item.id === activeReportId);
    if (!currentCloud || currentCloud.localStatus === 'resolved_by_user') return;

    setIsCloudSaving(true);
    setCloudError(null);
    try {
      const nextStatus: SessionReportEntry['localStatus'] =
        currentCloud.localStatus === 'draft' ? 'reviewed' : currentCloud.localStatus;
      await updateReportDraftInFirestore(activeReportId, editedComplaints, language, nextStatus);
      setCloudReports((prev) =>
        prev.map((item) =>
          item.id === activeReportId
            ? {
                ...item,
                language,
                localStatus: nextStatus,
                editedComplaints: { ...editedComplaints },
              }
            : item,
        ),
      );
      setHasUnsavedCloudDraftEdits(false);
      announce('Saved complaint draft edits to your private cloud report.');
    } catch (err) {
      setCloudError(
        describeCloudError(err, 'Could not save draft edits to Cloud Firestore right now.'),
      );
    } finally {
      setIsCloudSaving(false);
    }
  }

  async function handleUpdateReportStatus(
    entry: SessionReportEntry,
    nextStatus: SessionReportEntry['localStatus'],
  ) {
    if (entry.storageSource === 'cloud') {
      if (!user || entry.localStatus === 'resolved_by_user') return;
      setBusyReportId(entry.id);
      setCloudError(null);
      try {
        await updateReportLocalStatusInFirestore(entry.id, nextStatus);
        setCloudReports((prev) =>
          prev.map((item) => (item.id === entry.id ? { ...item, localStatus: nextStatus } : item)),
        );
        announce(`Updated saved report status to ${nextStatus.replace(/_/g, ' ')}.`);
      } catch (err) {
        setCloudError(describeCloudError(err, 'Could not update report status in Cloud Firestore.'));
      } finally {
        setBusyReportId(null);
      }
      return;
    }

    setSessionReports((prev) =>
      prev.map((item) => (item.id === entry.id ? { ...item, localStatus: nextStatus } : item)),
    );
  }

  async function handleDeleteReport(entry: SessionReportEntry) {
    if (entry.storageSource === 'cloud') {
      if (!user) return;
      setBusyReportId(entry.id);
      setCloudError(null);
      try {
        await deleteUserReportFromFirestore(entry.id);
        setCloudReports((prev) => prev.filter((item) => item.id !== entry.id));
        if (activeReportId === entry.id && activeReportSource === 'cloud') {
          setActiveReportId(null);
          setActiveReportSource(null);
          setActiveResponse(null);
          setWorkspaceStage('intake');
        }
        announce('Deleted report from your private cloud history.');
      } catch (err) {
        setCloudError(describeCloudError(err, 'Could not delete report from Cloud Firestore.'));
      } finally {
        setBusyReportId(null);
      }
      return;
    }

    setSessionReports((prev) => prev.filter((item) => item.id !== entry.id));
    if (activeReportId === entry.id && activeReportSource === 'session') {
      setActiveReportId(null);
      setActiveReportSource(null);
    }
    announce('Removed report from current session.');
  }

  function handleStartNewFromReview() {
    if (preparedAudio?.previewUrl) {
      URL.revokeObjectURL(preparedAudio.previewUrl);
    }
    setPreparedImage(null);
    setPreparedAudio(null);
    setUserNote('');
    setActiveResponse(null);
    setActiveReportId(null);
    setActiveReportSource(null);
    setHasUnsavedCloudDraftEdits(false);
    setErrorState(null);
    setCloudError(null);
    setWorkspaceStage('intake');
    setActiveView(mode === 'accessibility' ? 'accessibility' : 'report');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenReport(entry: SessionReportEntry) {
    setActiveReportId(entry.id);
    setActiveReportSource(entry.storageSource === 'cloud' ? 'cloud' : 'session');
    setHasUnsavedCloudDraftEdits(false);
    setCloudError(null);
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

  const activeCloudRecord =
    activeReportSource === 'cloud' && activeReportId
      ? cloudReports.find((item) => item.id === activeReportId) ?? null
      : null;

  const totalVisibleReports = cloudReports.length + sessionReports.length;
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

      {mapsQuotaExceeded ? (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      ) : null}

      <TopBar
        activeView={activeView}
        onNavigate={handleNavigate}
        sessionReportCount={totalVisibleReports}
      />

      <main id="main-content" className="flex-1">
        {activeView === 'home' ? (
          <LandingView
            onStartReport={() => handleNavigate('report')}
            onStartAccessibility={() => handleNavigate('accessibility')}
            onOpenMyReports={() => handleNavigate('reports')}
            sessionReportCount={totalVisibleReports}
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
            isSignedIn={Boolean(user)}
            userEmail={user?.email ?? null}
            authBusy={authBusy}
            authError={authError}
            isSavedToCloud={activeReportSource === 'cloud'}
            isCloudSaving={isCloudSaving}
            hasUnsavedCloudDraftEdits={hasUnsavedCloudDraftEdits}
            isLockedResolved={activeCloudRecord?.localStatus === 'resolved_by_user'}
            cloudError={cloudError}
            onSignInToSave={() => void handleSignInAndSaveActiveReview()}
            onSaveToCloud={() => void handleSaveActiveReviewToCloud()}
            onSaveCloudDraftEdits={() => void handleSaveCloudDraftEdits()}
            onStartNew={handleStartNewFromReview}
            onBackToMyReports={
              totalVisibleReports > 0 || Boolean(user)
                ? () => handleNavigate('reports')
                : undefined
            }
            onAnnounce={announce}
          />
        ) : null}

        {activeView === 'reports' ? (
          <MyReportsView
            isSignedIn={Boolean(user)}
            cloudReports={cloudReports}
            sessionReports={sessionReports}
            userEmail={user?.email ?? null}
            userDisplayName={user?.displayName ?? null}
            authReady={authReady}
            authBusy={authBusy}
            authError={authError}
            cloudLoading={cloudLoading}
            cloudError={cloudError}
            busyReportId={busyReportId}
            mapsQuotaExceeded={mapsQuotaExceeded}
            onSignInWithGoogle={() => void signInWithGoogle()}
            onSignOut={() => void signOutUser()}
            onRefreshCloudReports={() => {
              if (user) void refreshCloudReports(user.uid);
            }}
            onOpenReport={handleOpenReport}
            onUpdateStatus={(entry, nextStatus) => void handleUpdateReportStatus(entry, nextStatus)}
            onDeleteReport={(entry) => void handleDeleteReport(entry)}
            onSaveSessionReportToCloud={(entry) => {
              if (user) void saveEntryToCloud(user.uid, entry);
            }}
            onStartNewReport={() => handleNavigate('report')}
          />
        ) : null}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <NagarLensLogo size="sm" />
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-xs font-semibold text-slate-800">
                See Better. Build Better Cities.
              </span>
            </div>
            <p className="text-xs font-medium text-slate-600">
              One photograph. One voice. A better community.
            </p>
          </div>
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
            <p>
              Agentic Multimodal Civic Intelligence Platform · No automated government submission.
            </p>
            <p>
              Guest reports are exportable as .txt · Raw photos and voice notes are never stored on
              server or in cloud history.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
