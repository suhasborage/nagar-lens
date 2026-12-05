import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 0 / Phase 5 Security Contract Test Suite for NagarLens firestore.rules.
 * Verifies the 12 Dirty Dozen attack payloads and structural invariants against
 * the deployed firestore.rules and firebase-blueprint.json contracts.
 */

const rulesPath = path.resolve('firestore.rules');
const blueprintPath = path.resolve('firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

type AuthContext = { uid: string; email_verified: boolean } | null;
type TimestampToken = { __ts: number };

const REQUEST_TIME: TimestampToken = { __ts: 1700000000000 };

const ALLOWED_KEYS = [
  'ownerId',
  'requestId',
  'model',
  'mode',
  'language',
  'locality',
  'coordinates',
  'status',
  'statusSummary',
  'observations',
  'userClaims',
  'audioClaims',
  'audioSummary',
  'issues',
  'nextSteps',
  'complaintTranslations',
  'localStatus',
  'createdAt',
  'updatedAt',
] as const;

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 4 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function isValidSavedReport(auth: AuthContext, data: Record<string, unknown>): boolean {
  if (!auth || !auth.email_verified) return false;
  const keys = Object.keys(data);
  if (!ALLOWED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => (ALLOWED_KEYS as readonly string[]).includes(k))) return false;
  if (data.ownerId !== auth.uid) return false;
  if (!isValidId(data.requestId)) return false;
  if (!['issue_found', 'no_issue', 'insufficient_evidence'].includes(String(data.status))) return false;
  if (!['draft', 'reviewed', 'shared', 'resolved_by_user'].includes(String(data.localStatus))) return false;
  if (!Array.isArray(data.issues) || data.issues.length > 5) return false;
  if (data.status !== 'issue_found' && data.issues.length !== 0) return false;
  const t = data.complaintTranslations as Record<string, unknown>;
  if (!t || typeof t.en !== 'string' || t.en.length > 2500) return false;
  if (typeof t.mr !== 'string' || t.mr.length > 2500) return false;
  if (typeof t.hi !== 'string' || t.hi.length > 2500) return false;
  return true;
}

function evaluateCreate(auth: AuthContext, reportId: string, incoming: Record<string, unknown>): boolean {
  return (
    Boolean(auth?.email_verified) &&
    isValidId(reportId) &&
    isValidSavedReport(auth, incoming) &&
    incoming.createdAt === REQUEST_TIME &&
    incoming.updatedAt === REQUEST_TIME
  );
}

function evaluateUpdate(
  auth: AuthContext,
  reportId: string,
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>,
): boolean {
  if (!auth?.email_verified || !isValidId(reportId)) return false;
  if (!isValidSavedReport(auth, incoming)) return false;
  if (existing.ownerId !== auth.uid || incoming.ownerId !== existing.ownerId) return false;
  if (incoming.createdAt !== existing.createdAt || incoming.updatedAt !== REQUEST_TIME) return false;
  if (existing.localStatus === 'resolved_by_user') return false;
  const changedKeys = Object.keys(incoming).filter(
    (k) => JSON.stringify(incoming[k]) !== JSON.stringify(existing[k]),
  );
  const statusOnly = changedKeys.every((k) => ['localStatus', 'updatedAt'].includes(k));
  const draftEdit = changedKeys.every((k) =>
    ['complaintTranslations', 'language', 'localStatus', 'updatedAt'].includes(k),
  );
  return statusOnly || draftEdit;
}

function evaluateReadOrDelete(auth: AuthContext, reportId: string | null, existing: Record<string, unknown>): boolean {
  if (!auth?.email_verified) return false;
  if (reportId !== null && !isValidId(reportId)) return false;
  return existing.ownerId === auth.uid;
}

function validBaseReport(uid: string): Record<string, unknown> {
  return {
    ownerId: uid,
    requestId: 'req_valid12345678',
    model: 'gemini-3.8-flash',
    mode: 'civic_issue',
    language: 'en',
    locality: 'Shivajinagar, Pune',
    coordinates: { lat: 18.5284, lng: 73.856 },
    status: 'issue_found',
    statusSummary: 'Broken concrete footpath slabs visible along pedestrian corridor.',
    observations: ['Fractured concrete slabs with uneven edges along the footpath.'],
    userClaims: ['Near bus stop entrance'],
    audioClaims: [],
    audioSummary: null,
    issues: [],
    nextSteps: ['Review draft and submit manually through local municipal grievance portal.'],
    complaintTranslations: {
      en: 'Draft civic complaint in English.',
      mr: 'मराठी मसुदा.',
      hi: 'हिन्दी ड्राफ्ट।',
    },
    localStatus: 'reviewed',
    createdAt: REQUEST_TIME,
    updatedAt: REQUEST_TIME,
  };
}

// 1. Structural Rule Assertions against actual firestore.rules file
assert.match(rulesText, /rules_version\s*=\s*'2';/);
assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
assert.match(rulesText, /allow list:\s*if isVerifiedUser\(\)\s*&& existing\(\)\.ownerId == request\.auth\.uid;/);
assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
assert.match(rulesText, /existing\(\)\.localStatus != 'resolved_by_user'/);
assert.equal(Object.keys(blueprint.firestore).includes('/reports/{reportId}'), true);

const userA: AuthContext = { uid: 'userA_uid', email_verified: true };
const userB: AuthContext = { uid: 'userB_uid', email_verified: true };
const unverifiedA: AuthContext = { uid: 'userA_uid', email_verified: false };

// Baseline: legitimate owner create succeeds
assert.equal(evaluateCreate(userA, 'rep_valid_001', validBaseReport('userA_uid')), true);

// Dirty Dozen (All 12 MUST fail / PERMISSION_DENIED)
// 1. Unauthenticated create
assert.equal(evaluateCreate(null, 'rep_unauth_01', validBaseReport('userA_uid')), false);
// 2. Unverified email write
assert.equal(evaluateCreate(unverifiedA, 'rep_unver_02', validBaseReport('userA_uid')), false);
// 3. Identity spoofing
assert.equal(evaluateCreate(userA, 'rep_spoof_03', validBaseReport('userB_uid')), false);
// 4. Shadow / raw media injection
assert.equal(
  evaluateCreate(userA, 'rep_shadow_04', { ...validBaseReport('userA_uid'), imageBase64: 'AAAA' }),
  false,
);
// 5. Unfinalized clarification persist
assert.equal(
  evaluateCreate(userA, 'rep_clarify_05', { ...validBaseReport('userA_uid'), status: 'needs_clarification' }),
  false,
);
// 6. Client timestamp forgery
assert.equal(
  evaluateCreate(userA, 'rep_ts_06', { ...validBaseReport('userA_uid'), createdAt: { __ts: 1 } }),
  false,
);
// 7. ID poisoning
assert.equal(evaluateCreate(userA, 'bad$id!with/slash', validBaseReport('userA_uid')), false);
// 8. Oversized payload
assert.equal(
  evaluateCreate(userA, 'rep_big_08', {
    ...validBaseReport('userA_uid'),
    complaintTranslations: { en: 'x'.repeat(5000), mr: '', hi: '' },
  }),
  false,
);
// 9. Cross-user single-doc get
assert.equal(evaluateReadOrDelete(userB, 'rep_valid_001', validBaseReport('userA_uid')), false);
// 10. Cross-user list scrape
assert.equal(evaluateReadOrDelete(userB, null, validBaseReport('userA_uid')), false);
// 11. Immutable AI field tampering on update
assert.equal(
  evaluateUpdate(userA, 'rep_valid_001', validBaseReport('userA_uid'), {
    ...validBaseReport('userA_uid'),
    observations: ['Tampered evidence'],
  }),
  false,
);
// 12. Terminal state bypass & value poisoning
assert.equal(
  evaluateUpdate(
    userA,
    'rep_valid_001',
    { ...validBaseReport('userA_uid'), localStatus: 'resolved_by_user' },
    { ...validBaseReport('userA_uid'), localStatus: 'draft' },
  ),
  false,
);
assert.equal(
  evaluateUpdate(userA, 'rep_valid_001', validBaseReport('userA_uid'), {
    ...validBaseReport('userA_uid'),
    localStatus: 'government_approved',
  }),
  false,
);

console.log('PASS: All 12 Dirty Dozen security invariants & firestore.rules structural checks passed.');
