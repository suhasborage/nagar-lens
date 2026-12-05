# NagarLens Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Owner-Only Isolation**: Every document in `/reports/{reportId}` belongs to exactly one verified Firebase Auth user (`ownerId == request.auth.uid` and `request.auth.token.email_verified == true`). Unauthenticated users and other signed-in users are denied `get`, `list`, `create`, `update`, and `delete`.
2. **No Raw Media Persistence**: Raw photo (`imageBase64`) and raw audio (`audioBase64`) fields are strictly excluded by `hasOnly(...)` allowlists.
3. **Finalized Reports Only**: Unresolved `needs_clarification` states cannot be persisted; only `issue_found`, `no_issue`, and `insufficient_evidence` are allowed. Non-issue reports (`no_issue` / `insufficient_evidence`) must have `issues.size() == 0`.
4. **Immutable AI/System Fields**: After creation, `ownerId`, `createdAt`, `requestId`, `model`, `mode`, `status`, `statusSummary`, `observations`, `userClaims`, `audioClaims`, `audioSummary`, `issues`, `nextSteps`, `locality`, and `coordinates` cannot be mutated via client SDK updates.
5. **Action-Based Updates & Terminal State Locking**: Owners may only execute two explicit update actions (`localStatus` change or `complaintTranslations`/`language`/`localStatus` edit) while `existing().localStatus != 'resolved_by_user'`. Once marked `resolved_by_user`, further mutations are locked (deletion by owner remains permitted).
6. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on every create and update.
7. **Query Enforcement**: `allow list` explicitly checks `existing().ownerId == request.auth.uid` so unscoped collection reads or cross-account queries are rejected at the database layer.
8. **ID & Size Hardening**: Single-document operations validate `reportId` via `isValidId(reportId)` (`^[a-zA-Z0-9_\-]+$`, length 4..128), and every string and list enforces explicit upper bounds.

## 2. The "Dirty Dozen" Attack Payloads (All Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Create**: Guest (`auth == null`) attempts `create` on `/reports/rep-unauth-01`.
2. **Unverified Email Write**: Signed-in user with `email_verified: false` attempts `create`.
3. **Identity Spoofing**: User A (`uid: "userA"`) attempts `create` with `ownerId: "userB"`.
4. **Shadow / Raw Media Injection**: User A attempts `create` containing extra field `imageBase64: "data:image/jpeg;base64,..."` or `isVerified: true`.
5. **Unfinalized Clarification Persist**: User A attempts `create` with `status: "needs_clarification"`.
6. **Client Timestamp Forgery**: User A attempts `create` with backdated `createdAt` (`!= request.time`).
7. **ID Poisoning**: User A attempts `create` at `/reports/invalid$id!with/spaces` or >128 chars.
8. **Oversized Payload / Denial of Wallet**: User A attempts `create` with `complaintTranslations.en` of 10,000 chars or `issues` array of 10 items.
9. **Cross-User Read (`get`)**: User B attempts `get` on User A's `/reports/rep-userA-01`.
10. **Unscoped Collection Scrape (`list`)**: User B queries `/reports` without `where('ownerId', '==', 'userB')` or with `where('ownerId', '==', 'userA')`.
11. **Immutable AI Evidence Tampering (`update`)**: User A attempts `update` modifying `observations` or `ownerId` or `createdAt`.
12. **Terminal State Bypass & Value Poisoning (`update`)**: User A attempts `update` after `localStatus == 'resolved_by_user'`, or updates `localStatus` to an invalid value `"government_approved"` / boolean `true`.
