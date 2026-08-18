# FSRS Frontend Migration Design

- Date: 2026-08-18
- Status: Approved
- Source frontend: `SOGOOD-ONE/kaoyan-core-vocab` at `9521907`
- Target project: `zdjd996-sketch/kaoyan-english-fsrs` at `d2c2f8b`

## Objective

Migrate the complete V3 visual language and study experience from the source `index.html` into the target Vite and TypeScript frontend. Keep the target project's real account authentication, server-owned study queues, FSRS scheduling, vocabulary APIs, and cloud synchronization. The result must deploy as a GitHub Pages frontend connected to the existing Flask backend hosted separately.

The migration must not modify any file under `backend/`. Frontend files, frontend build and test configuration, static frontend assets, and documentation are in scope.

## Confirmed Product Decisions

1. Apply the source visual language to login, registration, dashboard, all study modes, vocabularies, history, settings, and import/export.
2. Preserve the full source study interaction: multiple-choice recall, pronunciation, exam examples, in-session wrong-answer retry, study timer, same-device session resume, and four FSRS ratings.
3. Support legacy V3 progress JSON, the target project's current backup JSON, the new backup format, and Excel/CSV/JSON vocabulary files.
4. Use non-destructive merge semantics when importing into the currently logged-in account.
5. Deploy the frontend on GitHub Pages and point it to the separately deployed Flask API with `VITE_API_BASE_URL`.
6. Do not migrate the source page's local nickname identity or browser-embedded GitHub token.

## Existing-System Findings

The source is a 3,140-line static page with inline CSS and JavaScript. It contains a polished mobile-first UI and useful interaction logic, but it owns its own local progress model, uses a nickname as a local identity, loads core dependencies from CDNs, and contains a hard-coded GitHub token for writing vocabulary data. Those data and security mechanisms cannot be copied.

The target already separates authentication, study queues, FSRS scheduling, review synchronization, vocabulary management, settings, and history into TypeScript services and Flask endpoints. Its cookie session and database are the authority for cross-device data. The target architecture remains authoritative; only the frontend presentation and adapters are changed.

## Chosen Approach

Use an adapter-first modular migration. Rebuild the source UI as TypeScript-rendered components that call the target's existing services. Extract the source design tokens, layout, and interaction states into frontend styles instead of embedding the legacy page or replacing the Vite entrypoint with one monolithic script.

This approach prevents two state systems from competing, keeps the API contract testable, removes browser secrets, and preserves maintainability after the migration.

## Frontend Architecture

### Application Shell and Routing

`src/main.ts` remains the entrypoint. It mounts route-specific screens for `/login`, `/register`, `/`, `/study/new`, `/study/review`, `/study/self`, `/vocabularies`, `/history`, and `/settings`.

A single path helper will generate links that work at `/` during local development and under the GitHub Pages repository path in production. `vite.config.ts` and `public/404.html` will support repository-subpath assets and deep-link restoration. Refreshing a nested route must return to the same screen instead of showing a Pages 404 or a blank application.

### Visual System

The source V3 visual language becomes reusable CSS tokens and components: restrained blue primary actions, green success states, orange attention states, compact panels, clear progress bars, four distinct FSRS rating colors, and a centered study surface. The desktop layout may use more width, while mobile keeps the source page's focused single-column rhythm.

All routes share the same brand header, account status, navigation, loading states, empty states, buttons, form controls, and feedback messages. The migration will not retain source inline event handlers or inline application logic.

### Dashboard

The dashboard combines target server data with the source hierarchy:

- today progress and total progress;
- mandatory review, new words, and self-review as the three primary modes;
- locked new-word state until required review is complete;
- total, learned, reviewed, mastered, and remaining vocabulary counts;
- study time, active days, account identity, vocabulary, history, and settings access;
- synchronization status for uploaded and pending local reviews.

All counts continue to come from existing dashboard and study endpoints.

### Study Experience

The backend queue remains authoritative. The frontend receives words from the existing new, mandatory, or self-review endpoint and presents each item in these phases:

1. prompt with word, category, frequency metadata, pronunciation, and progress;
2. multiple-choice recall using distractors from the current queue or selected vocabulary;
3. result state with meaning, highlighted exam example, translation, and wrong-answer feedback;
4. explicit Again, Hard, Good, or Easy FSRS rating;
5. local persistence followed by cloud submission and movement to the next item.

A wrong multiple-choice answer does not create an extra server review. It affects the in-session retry order and recommendation shown to the user; the explicit FSRS rating is the event recorded by the current review API.

Pronunciation uses browser speech synthesis first and may use the existing online dictionary audio only as a user-initiated fallback. Exam sentence data is shipped as a frontend static asset and loaded lazily when examples are needed.

The existing study-session start and stop endpoints continue to record time. Exact unfinished-card position is stored per account on the current device. Another device restores authoritative cloud progress and receives a freshly calculated queue; exact cross-device session-position resume is outside scope because the current backend does not store queue position.

## Authentication and Cloud Synchronization

The target email/password registration and login flow remains unchanged at the API level. Cookie sessions use `credentials: include`. Production deployment requires the backend environment to allow the GitHub Pages origin and enable secure cross-site cookies:

- `FRONTEND_ORIGIN=https://zdjd996-sketch.github.io`
- `COOKIE_SECURE=1`
- `COOKIE_SAMESITE_NONE=1`
- frontend `VITE_API_BASE_URL` set to the deployed API origin plus `/api`

No password, cookie, API key, or GitHub credential is included in exported data or the frontend bundle.

The existing per-user IndexedDB naming remains. A rating is saved locally before submission. The same `reviewId` is reused during retries, allowing the existing backend deduplication to make retries idempotent. Logging out changes the active local database scope but does not delete a user's pending records; logging back into the same account restores that scope and resumes synchronization.

## Import and Export

### Canonical Backup Format

The new JSON backup uses a recognizable envelope:

```json
{
  "kind": "kaoyan-fsrs-backup",
  "schemaVersion": 2,
  "exportedAt": "ISO-8601 timestamp",
  "account": { "id": "user id", "email": "metadata only", "nickname": "display name" },
  "settings": {},
  "vocabularies": [],
  "words": [],
  "cards": [],
  "reviews": [],
  "pendingReviews": []
}
```

The file never contains credentials. Import applies data to the account that is logged in at import time; the exported account metadata is informational and does not switch accounts.

### Accepted Inputs

The frontend detects and normalizes:

- legacy source backups containing `progress`, `customVocab`, and word-level FSRS fields;
- source review-log exports containing `logs`;
- current target schema-version-1 backups containing `words`, `cards`, and `reviews`;
- new schema-version-2 full backups;
- arrays or objects containing vocabulary rows;
- `.xlsx`, `.xls`, and `.csv` vocabulary tables.

Vocabulary aliases include the source Chinese headings and current English headings. Rows normalize whitespace and word casing for duplicate detection while preserving the original display spelling.

### Import Pipeline

Import is available only to a logged-in user. Files may be parsed offline, but cloud execution requires connectivity.

1. Detect format and validate file size, schema, dates, FSRS states, ratings, and required vocabulary fields.
2. Normalize all supported formats into words, cards, reviews, settings, and vocabulary groups.
3. Show a preview with source rows, valid rows, duplicates, inserts, updates, skipped rows, cards, reviews, and conflicts.
4. After confirmation, import vocabulary first so the server returns canonical word IDs.
5. Remap cards and reviews from normalized words to canonical server word IDs.
6. Replay historical reviews chronologically with `reviewType: review` so import does not alter today's mandatory/new counters. Reuse stable review IDs.
7. Upsert final card states through the existing card endpoint after review replay.
8. Apply supported settings through existing settings endpoints.
9. Refresh local IndexedDB from the cloud and show a detailed result.

Legacy daily quotas that the current backend does not accept are mapped to the nearest allowed value; in particular, 80 maps to 100. A legacy `reviewGoal` of zero means the current account's existing review quota rather than zero reviews.

### Merge Rules

- Existing cloud data is never deleted by import.
- Vocabulary is deduplicated by normalized word and merged through the current vocabulary import endpoint.
- Reviews are deduplicated by stable `reviewId`.
- When two final cards exist for the same word, the card with the later valid last-review time wins. If neither has a last-review time, the card with more repetitions wins.
- A resumable in-page import keeps its normalized payload and completed item IDs after a transient failure. Reloading the page requires choosing the file again, but repeating the import remains safe because operations are idempotent.
- Legacy ignored-word status cannot be synchronized by the current backend and is not converted into a destructive or invented FSRS state. The preview reports ignored entries as skipped status metadata while still importing their vocabulary rows.

### Exports

The migrated UI provides:

- full account backup JSON using schema version 2;
- vocabulary Excel for all visible words, a selected vocabulary, or the current filter;
- review-log JSON containing rating, review type, time, and available card snapshots.

Vocabulary Excel columns are directly re-importable. For historical reviews that exist only on the server, an exact historical card snapshot may be unavailable; such rows are exported without inventing one. Unsynced local reviews are included separately in a full backup.

## Error Handling

- A 401 clears authentication caches, preserves per-user local records, and returns to login.
- Rating controls disable during persistence to prevent duplicate clicks.
- Offline ratings display a pending-sync state and retry on the `online` event and the existing periodic synchronizer.
- Import validates before writes and reports errors by section or row.
- Partial imports show completed and pending stages and can be retried safely.
- Startup, empty queue, API failure, import failure, and export failure each have a dedicated user-visible state.
- Source GitHub-write logic and its hard-coded token are removed entirely rather than disabled or hidden.

## Testing Strategy

Frontend tooling will add focused unit tests for compatibility and merge logic. The final verification sequence is:

1. Unit tests for legacy V3 conversion, source review logs, schema-v1 and schema-v2 round trips, Excel/CSV/JSON parsing, duplicate handling, quota mapping, card conflict resolution, and review idempotency.
2. TypeScript strict checking with `npm run check`.
3. Production Vite build with the GitHub Pages repository base path.
4. Read-only Python compilation plus Flask API contract smoke tests against a temporary SQLite database. These tests exercise registration, login, vocabulary import, review submission, card restoration, settings, dashboard, history, and synchronization without changing backend source files.
5. Browser tests for login, dashboard, all three study modes, multiple-choice result states, FSRS rating submission, pronunciation controls, example display, vocabulary import preview, full backup export, refresh, and cloud restoration.
6. Desktop and mobile visual checks for blank pages, overlap, overflow, route refresh, console errors, and missing assets.
7. Capture a hash baseline for every file under `backend/` immediately before implementation and compare it after all work. The hashes must be identical. Any pre-existing user-owned backend diff remains untouched and is not treated as migration output.

## Acceptance Criteria

1. Every target route uses the approved unified V3 visual language and works on desktop and mobile.
2. The complete approved study interaction works while the existing backend controls queues and stores FSRS results.
3. Registration, login, logout, refresh, and cross-device cloud restoration remain functional.
4. Legacy V3, source review logs, target schema-v1, new schema-v2, and vocabulary table imports are recognized and previewed before writes.
5. Full backup JSON, vocabulary Excel, and review-log exports are re-importable where their schemas claim round-trip support.
6. GitHub Pages assets and deep links work with a separately hosted API.
7. No browser secret, GitHub token, backend modification, or CDN-only core dependency is introduced.
8. Unit, type, build, API smoke, browser, and responsive tests pass before handoff.

## Out of Scope

- Changes to Flask routes, SQLAlchemy models, database migrations, or backend scripts.
- Hosting or provisioning the production Flask service itself.
- Exact cross-device restoration of an unfinished card index.
- Synchronizing the legacy ignored-word flag, which has no current backend representation.
- Browser-side writes to GitHub repositories.
