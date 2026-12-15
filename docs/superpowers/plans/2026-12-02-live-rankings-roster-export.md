# Live rankings, table filters and roster PDF implementation plan

> **For agentic workers:** Use executing-plans to implement these tasks in this session. The user approved implementation of the reviewed design.

**Goal:** Ship two independent live leaderboards, ranking-table header filters and a direct PDF roster download with 16 cards per A4 page.

**Architecture:** Keep the current React/Express/MySQL application and SSE snapshots. Add a read-only training-ranking query, deriving totals from accepted scores without schema changes. Generate PDF pages in the browser using canvas for Chinese text and jsPDF for the downloadable document.

**Tech Stack:** React 18, Vite, Node 24.22.1, MySQL 8.4, jsPDF, Playwright.

**Spec:** Approved chat and `.superpowers/brainstorm/66338-1796199104/content/training-preview-v8.html`.

## Global constraints

- Live left area is two separate columns within 300px total width (latest user correction, approximately 150px each): training top 10 and complete current-group ranking (mixed 14 / rifle 8 / pistol 6 slots).
- Each column contains only its title and cards, with no scope/column labels, mode dropdown or footer copy.
- Completed students only in training totals. Sum all assigned rounds within this training; if any assigned round is unfinished, exclude that student until completion. Retain students who did not advance. Equal totals share competition ranks.
- Keep viewer ID masking. Name and ID searches operate on visible data only for viewers.
- Ranking filters live in table headers; organization, grade and class selects stay on a single horizontal line.
- Export the selected round's full roster in group/lane order, continuously across groups, 4 by 4 cards per A4 page. No training data changes.
- This folder has no Git repository, so worktree and commit steps do not apply; preserve the existing checkout and track progress below.

## Review focus

1. A participant with nine shots or an unfinished later round must not appear in training leaders; valid zero scores must appear.
2. New scores in another round must refresh training leaders even when the viewed round revision is unchanged.
3. Filtering must preserve original ranks and apply to unfinished students, reset pagination, and not leak full viewer IDs.
4. PDF export must use one consistent selected-round roster after swaps and round switches; reject stale data.
5. PDF must paginate 16 cards, preserve Chinese/long names, and fit all fields within each cuttable card.

## Task 1: Real training leaders and compact live lists

**Files:** `app/backend/domain/training-ranking.js`, `app/backend/services/queries.js`, `app/backend/routes/events.js`, `app/frontend/src/hooks/useTrainingRanking.js`, `app/frontend/src/component/Sidebar/index.jsx`, `app/frontend/src/live-theme.less`, backend and browser ranking tests.

**Interfaces:** `rankTrainingAssignments(assignments)` returns complete student totals with `rank`, `totalTenths`, `student`, `studentId`, `gun`; `GET /trainings/:id/rankings` returns `{trainingId, rows}` (10 max), with masked viewer students.

- [x] Add failing domain/API tests for accumulation, ties, zero, unfinished later rounds, cross-training isolation and masking; run and observe failure.
- [x] Implement query and pure ranking, then connect a request hook keyed by training ID and all round revisions.
- [x] Replace the sidebar with two independent lists styled at 130px each; current list includes every current-group participant and empty physical slots as needed, ordered by live score.
- [x] Run domain/API tests and browser live-layout/realtime tests.

## Task 2: Ranking table header filters

**Files:** `app/frontend/src/app/rankings/index.jsx`, `RankingTable.jsx`, `index.less`, browser filter tests.

**Interfaces:** RankingTable receives `filters`, `options`, `onFilterChange`, `onResetFilters`; existing group props remain. Name/ID/gender are local detail filters; organization/grade/class/gun retain existing analytics scope behavior.

- [x] Add browser assertions for header placement, combined fuzzy name/ID and gender filtering, inline organization selects, reset and original ranks.
- [x] Move existing filters into the table header and add independent name/ID substring searches and gender. Keep controls mounted while analytics refreshes.
- [x] Preserve organization cascading and pagination reset; apply name/ID/gender to incomplete rows too.
- [x] Run browser filter and existing analytics tests, lint and build.

## Task 3: Download a 16-card roster PDF

**Files:** `app/frontend/src/app/training/rosterPdf.js`, `app/frontend/src/app/training/index.jsx`, `app/frontend/package.json`, lockfile, PDF-export browser tests, README/API documentation.

**Interfaces:** `exportRosterPdf({trainingName, roundNo, assignments})` downloads a safe filename PDF. Each assignment includes student, groupNo and lane. Use a consistent round-ranking read for full roster, including incomplete entries, matching the currently viewed revision.

- [x] Add browser checks for downloading all 32 students as two PDF pages, selected-round scope and stale-switch protection.
- [x] Add jsPDF, lazy load export module, render Chinese cards on canvas at print resolution, and download an actual PDF. Fit long fields with measured text wrapping.
- [x] Add export loading/error states and disable on empty/unavailable roster. Preserve viewer masking.
- [x] Run relevant backend suite, frontend lint/build and targeted Playwright tests; render actual PDF pages to PNG and inspect them.

## Progress

- Plan and approved design reviewed. Implement inline; no additional approval needed for authorized changes.
- Task 1: backend domain/API tests RED (module missing) → GREEN (3 tests). Live UI connected to ranking query, keyed by all training round revisions. MySQL scratch instance restored after stale socket was found.
- Task 2: browser header-filter test RED (missing name input); controls implemented; lint passes. The full ranking table also appears beneath analytics so existing chart/filter interactions remain accessible after filters leave the page top.
- Task 3: jsPDF 4.2.1 installed from the official npm registry; PDF browser test written and running RED before implementation.
- Backend complete suite: 59/59 pass. Browser targeted suite: 12/12 pass before latest width correction. Latest browser coverage includes incomplete filters, other-round refresh and long PDF fields.
- Final review: two important export races reproduced RED in `roster-export-races.spec.js`: post-read swap and canceled generator continuing all pages. Fix pass adds final server revision recheck and abort signal between pages. Reviewer deferred only independent visual inspection and re-running tests; author handles both before completion.
- Latest 300px layout slightly reduced large-screen name font below the existing 22px requirement; retain the 22px large-screen minimum without altering smaller breakpoints.
- Latest user correction: analysis tab shows charts/statistics only; full ranking table and header filters are mounted exclusively in the complete-ranking tab. This supersedes the earlier decision to show the table below analytics.
- Full browser run passed 31/32; the remaining failure is the existing login rate limit (20/minute) reached by repeated test logins. Run the final suite in three isolated shards with fresh test servers to preserve production security behavior.

- Final verification: backend 59/59 PASS; browser full suite 32/32 PASS across isolated shards (11 + 15 + 6); frontend lint and build PASS. Both review findings verified RED then GREEN. Actual 32-student PDF rendered and inspected on both A4 pages, including 64-character name/ID fields; no clipping or cross-card overlap.
- No deferred code-review findings. Output evidence: output/verification/live-rankings-300px.png and output/verification/roster-32-students-long-fields.pdf. No Git commit or branch operation is possible in this non-Git folder.
