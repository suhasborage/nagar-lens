import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  AnalysisMode,
  CivicIssue,
  ComplaintTranslations,
  Coordinates,
  ReportLanguage,
  SessionReportEntry,
} from '../shared/types.ts';
import { OperationType, db, handleFirestoreError } from './client.ts';

const REPORTS_COLLECTION = 'reports';

function clampString(value: string, maxLen: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function clampStringList(items: string[], maxItems: number, maxItemLen: number): string[] {
  return items
    .map((item) => clampString(item, maxItemLen))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

function sanitizeCoordinates(coords: Coordinates | null): Coordinates | null {
  if (!coords) return null;
  if (
    typeof coords.lat !== 'number' ||
    typeof coords.lng !== 'number' ||
    Number.isNaN(coords.lat) ||
    Number.isNaN(coords.lng) ||
    coords.lat < -90 ||
    coords.lat > 90 ||
    coords.lng < -180 ||
    coords.lng > 180
  ) {
    return null;
  }
  if (
    typeof coords.accuracyMeters === 'number' &&
    !Number.isNaN(coords.accuracyMeters) &&
    coords.accuracyMeters >= 0 &&
    coords.accuracyMeters <= 50000
  ) {
    return {
      lat: coords.lat,
      lng: coords.lng,
      accuracyMeters: coords.accuracyMeters,
    };
  }
  return { lat: coords.lat, lng: coords.lng };
}

function sanitizeComplaintTranslations(
  translations: ComplaintTranslations,
): ComplaintTranslations {
  return {
    en: clampString(translations.en || '', 2500),
    mr: clampString(translations.mr || '', 2500),
    hi: clampString(translations.hi || '', 2500),
  };
}

function sanitizeIssue(issue: CivicIssue): CivicIssue {
  const affected = clampStringList(issue.affected_users, 6, 80);
  return {
    title: clampString(issue.title, 140),
    category: issue.category,
    evidence: clampString(issue.evidence, 450),
    possible_impact: clampString(issue.possible_impact, 450),
    affected_users: affected.length > 0 ? affected : ['Pedestrians'],
    priority: issue.priority,
    priority_reason: clampString(issue.priority_reason, 320),
    uncertainty: clampString(issue.uncertainty, 360),
    suggested_department_category: clampString(issue.suggested_department_category, 160),
  };
}

function generateSafeReportId(): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `rep_${raw}`;
}

function sanitizeRequestId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return cleaned.length >= 4 ? cleaned : `req_${Date.now().toString(36)}`;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const fn = (val as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      return fn().toISOString();
    }
  }
  return new Date().toISOString();
}

function docToReportEntry(id: string, data: Record<string, unknown>): SessionReportEntry {
  const createdAtIso = toIsoString(data.createdAt);
  const complaintTranslations = (data.complaintTranslations ?? {
    en: '',
    mr: '',
    hi: '',
  }) as ComplaintTranslations;
  const status = (data.status ?? 'insufficient_evidence') as SessionReportEntry['report']['status'];
  const localStatus = (data.localStatus ?? 'reviewed') as SessionReportEntry['localStatus'];

  return {
    id,
    createdAtIso,
    mode: (data.mode === 'accessibility' ? 'accessibility' : 'civic_issue') as AnalysisMode,
    language: (['en', 'mr', 'hi'].includes(String(data.language))
      ? data.language
      : 'en') as ReportLanguage,
    locality: typeof data.locality === 'string' ? data.locality : '',
    coordinates: (data.coordinates as Coordinates | null) ?? null,
    report: {
      status,
      status_summary: typeof data.statusSummary === 'string' ? data.statusSummary : '',
      observations: Array.isArray(data.observations) ? (data.observations as string[]) : [],
      user_claims: Array.isArray(data.userClaims) ? (data.userClaims as string[]) : [],
      audio_claims: Array.isArray(data.audioClaims) ? (data.audioClaims as string[]) : [],
      audio_summary: typeof data.audioSummary === 'string' ? data.audioSummary : null,
      issues: Array.isArray(data.issues) ? (data.issues as CivicIssue[]) : [],
      clarification_question: null,
      next_steps: Array.isArray(data.nextSteps) ? (data.nextSteps as string[]) : [],
      complaint_translations: {
        en: complaintTranslations.en || '',
        mr: complaintTranslations.mr || '',
        hi: complaintTranslations.hi || '',
      },
    },
    editedComplaints: {
      en: complaintTranslations.en || '',
      mr: complaintTranslations.mr || '',
      hi: complaintTranslations.hi || '',
    },
    trace: [],
    model: typeof data.model === 'string' ? data.model : 'gemini',
    requestId: typeof data.requestId === 'string' ? data.requestId : id,
    localStatus,
    storageSource: 'cloud',
    cloudSavedAtIso: createdAtIso,
  };
}

export async function saveReviewedReportToFirestore(
  uid: string,
  entry: SessionReportEntry,
): Promise<SessionReportEntry> {
  if (entry.report.status === 'needs_clarification') {
    throw new Error('Clarification must be completed before saving a reviewed report.');
  }

  const reportId = generateSafeReportId();
  const docPath = `${REPORTS_COLLECTION}/${reportId}`;
  const isIssueFound = entry.report.status === 'issue_found';
  const sanitizedIssues = isIssueFound
    ? entry.report.issues.slice(0, 5).map(sanitizeIssue)
    : [];
  const observations = clampStringList(entry.report.observations, 8, 300);
  const sanitizedComplaints = sanitizeComplaintTranslations(entry.editedComplaints);
  const audioSummary = entry.report.audio_summary
    ? clampString(entry.report.audio_summary, 350)
    : null;
  const savedLocalStatus: SessionReportEntry['localStatus'] =
    entry.localStatus === 'draft' ? 'reviewed' : entry.localStatus;

  // Strictly matches firebase-blueprint.json & firestore.rules allowlist (no raw media ever).
  const payload = {
    ownerId: uid,
    requestId: sanitizeRequestId(entry.requestId),
    model: clampString(entry.model || 'gemini', 80),
    mode: entry.mode,
    language: entry.language,
    locality: clampString(entry.locality || '', 200),
    coordinates: sanitizeCoordinates(entry.coordinates),
    status: entry.report.status,
    statusSummary: clampString(entry.report.status_summary || 'Reviewed analysis report.', 450),
    observations:
      observations.length > 0 ? observations : ['Visual inspection completed in NagarLens.'],
    userClaims: clampStringList(entry.report.user_claims || [], 6, 300),
    audioClaims: clampStringList(entry.report.audio_claims || [], 6, 300),
    audioSummary: audioSummary && audioSummary.length > 0 ? audioSummary : null,
    issues: sanitizedIssues,
    nextSteps: clampStringList(entry.report.next_steps || [], 6, 260),
    complaintTranslations: sanitizedComplaints,
    localStatus: savedLocalStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, REPORTS_COLLECTION, reportId), payload);
    const nowIso = new Date().toISOString();
    return {
      ...entry,
      id: reportId,
      editedComplaints: sanitizedComplaints,
      localStatus: savedLocalStatus,
      storageSource: 'cloud',
      cloudSavedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function listUserReportsFromFirestore(uid: string): Promise<SessionReportEntry[]> {
  try {
    // Scoped ownerId query + bounded limit(50); sorted client-side to avoid requiring composite indexes.
    const q = query(
      collection(db, REPORTS_COLLECTION),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snapshot = await getDocs(q);
    const results = snapshot.docs.map((docSnap) =>
      docToReportEntry(docSnap.id, docSnap.data() as Record<string, unknown>),
    );
    results.sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime(),
    );
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, REPORTS_COLLECTION);
  }
}

export async function getUserReportFromFirestore(
  uid: string,
  reportId: string,
): Promise<SessionReportEntry | null> {
  const docPath = `${REPORTS_COLLECTION}/${reportId}`;
  try {
    const snap = await getDoc(doc(db, REPORTS_COLLECTION, reportId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (data.ownerId !== uid) return null;
    return docToReportEntry(snap.id, data);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function updateReportLocalStatusInFirestore(
  reportId: string,
  localStatus: SessionReportEntry['localStatus'],
): Promise<void> {
  const docPath = `${REPORTS_COLLECTION}/${reportId}`;
  try {
    await updateDoc(doc(db, REPORTS_COLLECTION, reportId), {
      localStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function updateReportDraftInFirestore(
  reportId: string,
  complaintTranslations: ComplaintTranslations,
  language: ReportLanguage,
  localStatus: SessionReportEntry['localStatus'],
): Promise<void> {
  const docPath = `${REPORTS_COLLECTION}/${reportId}`;
  try {
    await updateDoc(doc(db, REPORTS_COLLECTION, reportId), {
      complaintTranslations: sanitizeComplaintTranslations(complaintTranslations),
      language,
      localStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteUserReportFromFirestore(reportId: string): Promise<void> {
  const docPath = `${REPORTS_COLLECTION}/${reportId}`;
  try {
    await deleteDoc(doc(db, REPORTS_COLLECTION, reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
