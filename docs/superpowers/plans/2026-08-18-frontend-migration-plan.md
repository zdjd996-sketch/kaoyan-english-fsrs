# FSRS Frontend Migration Implementation Plan

- Date: 2026-08-18
- Design: `docs/superpowers/specs/2026-08-18-frontend-migration-design.md`
- Branch at start: `fix-fronted`
- Constraint: do not modify any file under `backend/`

## 1. Frontend Foundation and Test Harness

Files:

- `package.json`
- `package-lock.json`
- `vite.config.ts`
- `tsconfig.json`
- `.gitignore`
- `src/vite-env.d.ts`
- `src/test/setup.ts`

Work:

1. Add Vitest and jsdom as frontend development dependencies.
2. Add `test` and `test:run` scripts while preserving existing commands.
3. Configure a GitHub Pages production base path with `/` during development.
4. Ignore frontend build metadata and Python runtime artifacts without deleting user files.
5. Add a DOM test setup with deterministic browser API stubs.

Verification:

- `npm.cmd run check`
- `npm.cmd run test:run`
- `npm.cmd run build`

## 2. Shared Application Shell and Routing

Files:

- `index.html`
- `public/404.html`
- `src/main.ts`
- `src/style.css`
- `src/ui/ui-polish.css`
- `src/ui/nav.ts`
- `src/ui/studyNav.ts`
- new `src/ui/shell.ts`
- new `src/ui/feedback.ts`

Work:

1. Add base-path-aware `appHref`, `appPath`, and route restoration.
2. Build the shared V3 header, navigation, account controls, loading state, empty state, toast, modal, and sync indicator.
3. Consolidate visual tokens and responsive dimensions for desktop and mobile.
4. Keep all navigation accessible through stable links and controls.

Tests:

- route and base-path unit tests;
- shell rendering tests;
- production deep-link static smoke test.

## 3. Authentication and Primary Screens

Files:

- `src/ui/auth.ts`
- `src/ui/dashboard.ts`
- `src/ui/vocabularies.ts`
- `src/ui/history.ts`
- `src/ui/history.css`
- `src/ui/settings.ts`
- `src/services/api.ts`
- `src/services/history.ts`

Work:

1. Restyle login and registration while preserving existing cookie authentication.
2. Rebuild the dashboard with source V3 progress hierarchy and current server counts.
3. Rebuild vocabulary, history, and settings inside the same application shell.
4. Surface authentication, API, and synchronization states with specific user messages.
5. Keep logout and account-scoped IndexedDB behavior unchanged.

Tests:

- authentication form behavior;
- dashboard lock and progress logic;
- vocabulary selection and import entrypoint;
- settings error and success states.

## 4. Exam Examples and Study Interaction

Files:

- source input `E:/英语背单词/kaoyan-core-vocab-main/sentences.js`
- new `public/data/exam-sentences.json`
- new `src/services/examples.ts`
- new `src/services/pronunciation.ts`
- new `src/services/studySession.ts`
- `src/ui/study.ts`
- `src/ui/study.css`
- `src/fsrs/adapter.ts`
- `src/services/sync.ts`

Work:

1. Convert the source exam-sentence data into a lazy-loaded static JSON asset.
2. Add normalized word-to-sentence matching with translation support.
3. Add speech-synthesis pronunciation with user-triggered online fallback.
4. Implement multiple-choice prompt, answer feedback, example reveal, in-session wrong-answer retry, and explicit FSRS rating phases.
5. Preserve server-authoritative queues for new, mandatory, and self-review modes.
6. Save same-device session position per user and restore it only when queue identity matches.
7. Keep local-first review persistence and idempotent server upload.

Tests:

- distractor generation and answer-state transitions;
- example matching and highlighting;
- session serialization and restoration;
- one server review per explicit rating;
- pending review retry behavior.

## 5. Import and Export Compatibility

Files:

- `src/types.ts`
- `src/db/db.ts`
- `src/services/importExport.ts`
- new `src/services/backupCodec.ts`
- new `src/services/importMerge.ts`
- new `src/ui/dataTransfer.ts`
- `src/ui/vocabularies.ts`
- `src/ui/settings.ts`

Work:

1. Define canonical backup schema version 2 and validation helpers.
2. Detect legacy V3 progress, source review logs, schema version 1, schema version 2, and vocabulary-only files.
3. Normalize date and FSRS card representations safely.
4. Build a preview with valid, duplicate, skipped, card, review, and conflict counts.
5. Import vocabulary first, remap canonical server word IDs, replay historical reviews as `review`, upsert final cards, and apply supported settings.
6. Implement idempotent non-destructive merge and retry checkpoints.
7. Export full account JSON, re-importable vocabulary Excel, and review-log JSON.
8. Remove every source GitHub-write behavior and credential reference.

Tests:

- fixtures for each supported import format;
- schema version 2 round trip;
- quota normalization;
- word and card conflict resolution;
- stable review IDs and duplicate replay;
- invalid file rejection before writes.

## 6. GitHub Pages Packaging

Files:

- `vite.config.ts`
- `public/404.html`
- `.env.example`
- new `.github/workflows/pages.yml` if no existing Pages workflow covers the frontend

Work:

1. Produce repository-subpath-safe assets and links.
2. Restore deep links through `404.html` without embedding source application logic.
3. Document `VITE_API_BASE_URL` and required backend cookie/CORS environment variables.
4. Ensure the workflow contains frontend-only build and Pages artifact steps.

Tests:

- build with `/kaoyan-english-fsrs/` base;
- serve the built artifact under the repository subpath;
- refresh `/login`, `/history`, and `/study/review` routes.

## 7. Full Verification and Cleanup

Work:

1. Run unit, type, and production build tests.
2. Run Python compilation and Flask test-client API contract smoke checks with a temporary database, without editing backend files.
3. Start the local frontend and backend and test login, dashboard, all study modes, import preview, export, refresh, and cloud restore in a real browser.
4. Capture desktop and mobile screenshots and inspect console errors, blank states, overlap, and overflow.
5. Compare every tracked backend file hash with the implementation-start baseline.
6. Review the final diff and keep unrelated user-owned changes unmodified.

Completion standard:

- all requested flows pass;
- all frontend tests pass;
- the production build succeeds;
- backend hashes match the baseline;
- no frontend bundle contains a GitHub token or credential;
- the user receives exact test results and the local preview URL.
