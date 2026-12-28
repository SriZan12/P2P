---
name: p2p-build-verify
description: Implement an authorized Prompt2Page feature or verify a student journey across the web UI, API, storage and downloads. Use for test-first changes, accessibility, browser checks and regression diagnosis.
---

# Verify the student journey

For test-only requests, inspect and report without editing the product. For an approved change, preserve pre-existing edits and keep the change limited to the agreed outcome.

1. Identify what actually runs from the package manifests and test files. The initial Node setup declares `npm run build`, `npm test` and `npm run test:browser`. Confirm they still apply. Distinguish a missing suite, an empty test run and a passing suite. Use the project runner where available.
2. Reproduce the behavior with a small invented project. Capture the failing expectation before the fix and a nearby working example. For a new feature specify the intended behavior first. Use mocks for predictable software tests and label them clearly.
3. Follow the affected path end to end. Keep project IDs, outline versions and source IDs consistent through the API. For delayed generation check duplicate submissions, cancellation, retries and stale responses after a student edits a fact.
4. Use the local Playwright test runner for browser changes. Exercise a narrow viewport, keyboard navigation, form labels, visible errors, focus after a question and recovery from an interrupted download. Prefer role or label selectors. Wait for the actual completion event. Save synthetic screenshots or traces only.
5. Exercise valid and invalid inputs at the server boundary. Check that drafting waits for approval, corrections invalidate dependent text and downloads reference the requested project version. Open affected files. A successful HTTP response alone is insufficient.

For UI work, check a realistic long project title, a dense outline, empty states, upload progress, cancellation and draft recovery. Keep the next action and any evidence gaps visible at desktop and phone widths. Verify readable contrast, keyboard focus, status announcements and zoom.

If the bundled Chromium is missing, check for an installed browser. In this cloud workspace a headless smoke test succeeded with `chromium.launch({ executablePath: "/usr/bin/chromium" })`. For a runner that supports launch options use the equivalent temporary setting. Keep machine paths out of shared application code. A separate browser smoke test does not replace the full suite.

Rerun affected checks and existing regression tests. Record the command, observed result, what was simulated and what remains unverified. If two attempts fail for the same reason, revisit the diagnosis before retrying. Keep the original acceptance criteria intact unless the user changes them.
