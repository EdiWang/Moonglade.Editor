# Outline navigation

## Original Goal

Expose heading navigation without leaking editor internals to the blog.

## Background

Version 1.1.0 supports wrapping and the Markdown toolbar. The host also needs navigation for offscreen headings.

## Scope

Read document headings, locate the active section and navigate without changing content.

## Out of Scope

Publishing packages, blog UI and persistent settings.

## Task Breakdown

| No. | Task | Dependencies | Verification | Status |
| --- | --- | --- | --- | --- |
| 1 | Markdown and HTML navigation | None | Unit tests | Complete |
| 2 | Development package | 1 | Build and demo | Complete |
| 3 | Host integration | 2 | Browser tests | Complete |

## Execution Order

Verify both engines before integrating the package.

## Current Progress

Implemented and integrated both public heading APIs. The host uses the local 1.2.0 build.

## Verification Log

| Date | Command or Check | Result | Notes |
| --- | --- | --- | --- |
| 2026-12-17 | Baseline | Passed | Host built with official 1.1.0 |
| 2026-12-17 | npm test | 129 passed | Both editor engines |
| 2026-12-17 | npm run build and npm run test:demo | 8 passed | Size checks passed |
| 2026-12-17 | npm run pack:nuget | Passed | Local 1.2.0 in artifacts/b9-local |
| 2026-12-17 | Host verification | Passed | 1013 Web tests and 189 browser module tests, Edge with isolated PostgreSQL |

## Issues and Resolutions

The host handles Escape before the ProseMirror keymap when focus mode is active and no dialog, dropdown or search is open. The host retains the selected heading at the scroll limit.

## Follow-ups

Publish separately after acceptance.

## Notes

Keep positions local to the current document.
