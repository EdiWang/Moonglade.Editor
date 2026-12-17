# Markdown authoring

## Original Goal

Add Markdown writing tools to the blog post editor.

## Background

The host consumes the static asset package. CodeMirror owns changes, history and selection.

## Scope

Opt-in commands and dialogs, link lookup, image uploads and retry.

## Out of Scope

Publishing packages, changing rich HTML or implementing the outline.

## Task Breakdown

| No. | Task | Dependencies | Verification | Status |
| --- | --- | --- | --- | --- |
| 1 | Selection transforms and toolbar | None | Unit tests | Complete |
| 2 | Dialogs and upload flow | 1 | Browser and unit tests | Complete |
| 3 | Host integration | 2 | Package, Web tests and browser | Complete |

## Execution Order

Test command semantics before connecting the host callbacks.

## Current Progress

Implemented the optional toolbar, selection commands, dialogs, upload progress and failed-file retry. The host uses a local 1.1.0 package for development.

## Verification Log

| Date | Command or Check | Result | Notes |
| --- | --- | --- | --- |
| 2026-12-17 | Baseline | Clean | Both repositories |
| 2026-12-17 | npm test | 127 passed | Includes retry position mapping |
| 2026-12-17 | npm run build and npm run test:demo | 8 passed | Size checks passed |
| 2026-12-17 | npm run pack:nuget | Passed | Local 1.1.0 only |
| 2026-12-17 | Host verification | Passed | Features 277, Web 1013, browser modules 185, Edge with disposable PostgreSQL |

## Issues and Resolutions

The host compresses toolbar spacing in split view to keep all controls on one row at 1440px and equal pane widths. Narrower panes wrap.

## Follow-ups

After official publication, verify a fresh host restore from NuGet.org without the local package cache.

## Notes

No new runtime dependencies planned.
