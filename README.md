# NagarLens

**See Better. Build Better Cities.**  
*Agentic Multimodal Civic Intelligence Platform — One photograph. One voice. A better community.*

NagarLens is a responsive, accessible full-stack web application that helps citizens document visible civic and public-space accessibility issues using a photograph, an optional short voice note (English, Marathi, or Hindi), and optional location context. It uses real server-side Gemini multimodal inference to separate direct visual observations from spoken audio and typed notes, surfaces uncertainty honestly, and drafts editable multilingual civic complaints for citizen review and export.

> **Important disclosure:** NagarLens is a citizen documentation and review assistant. It **never** submits complaints automatically to any government agency or municipal portal, and suggested department categories are generic and unverified for local jurisdiction.

---

## Key Capabilities

- **Guest-first multimodal analysis (no login required):** Upload or capture one photo (JPEG/PNG/WebP, max 5 MB, auto-resized to ~1600 px longest edge), add optional text or a short native voice note (up to 20 seconds / 2 MB, with file upload and text fallback), and optionally attach manual locality text or opt-in browser GPS coordinates.
- **Evidence discipline & bounded clarification:** Separates visible photo observations, spoken audio claims, and typed user claims; avoids inventing problems on normal or unclear photos; allows at most one focused clarification turn (or continuing with uncertainty noted) bound to the original photo and client session.
- **Multilingual review & export:** Generates editable complaint drafts in **English**, **मराठी (Marathi)**, and **हिन्दी (Hindi)** only when an issue is found, with one-click copy and `.txt` download.
- **Private owner-scoped cloud history (optional Google Sign-In):** Signed-in users can save reviewed report text (never raw photos or voice notes) to their private Cloud Firestore history, track local status (`draft`, `reviewed`, `shared`, `resolved_by_user`), edit open drafts, and delete reports with confirmation.
- **Personal My Insights & opt-in map:** Computes real category, priority, and local status counts strictly from the signed-in user's own saved reports, renders an optional Google Map for reports with opt-in coordinates (with locality text fallback), and provides deterministic generic department guidance plus optional non-blocking official portal lookup via Google Search grounding.

---

## Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `@vis.gl/react-google-maps`, Firebase Web SDK (`firebase/auth`, `firebase/firestore`).
- **Server:** Single-process Express (`server.ts`, Node 22+ / `tsx`) hosting `/api/health`, `/api/analyze` (supporting NDJSON heartbeat streaming), and `/api/authority-lookup`, plus Vite middleware in dev and static `dist/` in production.
- **AI Adapter:** Server-only `@google/genai` SDK (`src/server/geminiAdapter.ts`) with strict Zod schema validation (`src/shared/types.ts`) and at most one bounded schema-repair pass.
- **Persistence:** Client-side Firebase Auth (Google Sign-In) + owner-only Cloud Firestore security rules (`firestore.rules`) targeting the provisioned named Firestore database (`firebase-applet-config.json`). Raw photos and voice clips are never persisted.

---

## Environment Variables & Setup

Copy `.env.example` to `.env` for local development (never commit `.env`):

| Variable | Scope | Required | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Server only (`process.env`) | Yes | Authenticates server-side Gemini multimodal and optional search-grounding calls. |
| `GEMINI_MODEL` | Server only (`process.env`) | No | Configures the Gemini model (defaults to `gemini-4-hydrogen`). |
| `APP_URL` | Server only (`process.env`) | No | Allowed origin host for deployed Cloud Run URL (falls back safely to `Host` / `X-Forwarded-Host`). |
| `VITE_GOOGLE_MAPS_API_KEY` | Browser (restricted key) | No | Enables the interactive opt-in map in **My Insights**. When omitted, locality text and coordinates are displayed instead. |

### Firebase Configuration

1. Configure `firebase-applet-config.json` with your Firebase web app config and **named** `firestoreDatabaseId` (NagarLens passes `firebaseConfig.firestoreDatabaseId` explicitly to `getFirestore` rather than assuming `(default)`).
2. Enable **Google Sign-In** in Firebase Authentication and add your local and Cloud Run hostnames to **Authorized Domains**.
3. Deploy the owner-only security rules from `firestore.rules` (audited against `@firebase/eslint-plugin-security-rules` and verified with `firestore.rules.test.ts`).

### Local Commands

```bash
npm install
npm run dev          # Express + Vite dev server on http://localhost:3000
npm run lint         # TypeScript type-check (tsc --noEmit)
npm run build        # Production client bundle into dist/
npm start            # Runs node server.ts (Node 22+)
npx eslint firestore.rules
npx tsx firestore.rules.test.ts
```

---

## Security & Guardrails Summary

- **Server-only Gemini credentials:** `GEMINI_API_KEY` is read exclusively in `src/server/geminiAdapter.ts` and never enters the client bundle.
- **Upload & input validation:** Strict Zod schemas, magic-byte signature verification for both images (JPEG/PNG/WebP, max 5 MB) and audio (WebM/MP4/MP3/WAV/OGG/AAC/FLAC, max 2 MB / 20s), per-route JSON body size ceilings (`11mb` on `/api/analyze`, `16kb` on `/api/authority-lookup`), and control-character sanitization.
- **Abuse controls:** Per-client and global sliding-window rate limits, per-client and global concurrency guards on both `/api/analyze` and `/api/authority-lookup`, upstream timeouts, and same-origin `Origin` enforcement on `/api/*`.
- **Bounded clarification sessions:** Server-issued `nls_<24-hex>` session IDs bound to `clientKey`, image SHA-256 hash, and server-stored clarification question; strictly limited to 1 turn per session.
- **Owner-only Firestore rules:** Default-deny global rule, verified-user requirement (`email_verified == true`), strict schema & size allowlists, server timestamp enforcement, immutable `ownerId`/`createdAt`, and terminal-state lock on `resolved_by_user` updates while permitting owner deletion.

---

## Measured Release Verification

- `npm run build` (`vite build`): Passed.
- `npm run lint` (`tsc --noEmit`): Passed with 0 errors.
- `npx eslint firestore.rules`: Passed with 0 errors and 0 warnings.
- `npx tsx firestore.rules.test.ts`: Passed all 12 security invariant checks.
- Live runtime HTTP checks against `http://127.0.0.1:3000`:
  - `GET /`: HTTP 200.
  - `GET /api/health`: HTTP 200 (`release: "R0+C+D+E+F"`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `X-Powered-By` stripped).
  - Cross-origin `POST /api/analyze`: HTTP 403.
  - Oversized `POST /api/authority-lookup` (>16 KB): HTTP 413.
  - Invalid image magic bytes on `POST /api/analyze`: HTTP 400 (`VALIDATION_ERROR`).
  - Forged clarification `sessionId` format on `POST /api/analyze`: HTTP 400 (`VALIDATION_ERROR`).
- Production `dist/` hygiene check: 0 references to `GEMINI_API_KEY`, `@grpc/grpc-js`, or temporary troubleshooting assets.

---

## Known Gaps & Limitations

- **Live Google Search portal lookup quota:** On free-tier Gemini API keys, `POST /api/authority-lookup` (`googleSearch` grounding) may return HTTP 429 (`RESOURCE_EXHAUSTED`). Failures are non-blocking and offline generic municipal department guidance always remains available.
- **In-memory rate limits & clarification session state:** Rate limiters, concurrency counters, and clarification session bindings live in process memory. Across multiple horizontal Cloud Run replicas or container restarts, per-instance counters reset independently; provider-side Gemini quotas provide the backstop.
- **Transitive Node-only dependency advisory:** `bun audit` reports an advisory on `@grpc/grpc-js@1.9.16` pulled transitively by `firebase` (`@firebase/firestore`). It is a Node-only gRPC dependency that is **not** bundled into the browser `dist/` assets and is **not** imported by `server.ts`.
- **Two-account live Firestore isolation & Cloud Run redeploy:** Firestore isolation rules are verified via static lint and unit contract tests; live two-account browser verification and final Cloud Run publish/GitHub export should be confirmed by the operator in the target environment.
