# Task: Update Editor Dependencies (October 2026)

## Original Goal

Update all Moonglade.Editor dependencies to the latest stable versions and verify editor functionality.

## Background

The worktree was clean. Node.js 24.20.0 and npm 12.0.1 are installed. All 124 baseline tests passed. Official npm registry metadata was checked on 2026-10-20 for all 27 direct dependencies and both demo CDN dependencies. Licenses remain MIT or Apache-2.0; Node.js requirements remain compatible.

## Scope

Update package.json, package-lock.json, and demo CDN versions. Refresh compatible transitive dependencies. Verify rich HTML, Markdown, raw HTML, CSS, sanitization, history, source editing, uploads, formatting, declarations, bundle budgets, and static web asset packaging.

## Out of Scope

Package publication and changes to the consuming Moonglade application. The user subsequently requested a version bump to 1.0.0.

## Task Breakdown

| No. | Task | Dependencies | Verification | Status |
| --- | --- | --- | --- | --- |
| 1 | Check baseline, registry versions, licenses, and engines | None | npm test; registry metadata | Done |
| 2 | Update dependencies and resolve compatibility issues | 1 | npm ci; npm test; full type check | Done |
| 3 | Verify browser interactions, build, and packaging | 2 | Playwright; bundle budgets; npm run pack:nuget | Done |
| 4 | Review dependency tree, documentation, and final diff | 3 | npm outdated; npm audit; git diff --check | Done |

## Execution Order

Check the baseline and metadata, update dependencies, validate behavior and packaging, then review the final diff.

## Current Progress

Completed. All 27 direct dependencies match the npm latest stable tag. Updated 10 direct dependency declarations and both demo CDN dependencies, refreshed compatible transitive dependencies, and extended the existing browser shortcut test to verify undo/redo and textarea sync. No editor source or public API changes were required. README.md and AGENTS.md need no changes because the architecture, supported engines, and commands remain the same.

| Dependency | Previous | Updated |
| --- | --- | --- |
| @codemirror/autocomplete | 6.20.3 | 6.20.4 |
| @codemirror/language | 6.12.4 | 6.13.1 |
| @codemirror/view | 6.43.13 | 6.43.15 |
| @lezer/highlight | 1.2.4 | 1.2.5 |
| prettier | 3.9.9 | 3.9.10 |
| prosemirror-history | 1.5.0 | 1.5.1 |
| @playwright/test | 1.63.0 | 1.64.1 |
| @types/node | 26.6.3 | 26.6.5 |
| jsdom | 30.1.1 | 30.1.3 |
| vitest | 5.0.2 | 5.0.5 |
| bootstrap (demo CDN) | 5.3.3 | 5.3.8 |
| bootstrap-icons (demo CDN) | 1.13.1 | 1.13.2 |

## Verification Log

| Date | Command or Check | Result | Notes |
| --- | --- | --- | --- |
| 2026-10-20 | npm test (baseline) | Passed | 11 files, 124 tests. |
| 2026-10-20 | npm registry latest metadata | Passed | All direct dependencies and demo CSS packages checked. |
| 2026-10-20 | npm ci | Passed | Clean install from the updated lockfile. |
| 2026-10-20 | npm test | Passed | 11 files, 124 tests after updates. |
| 2026-10-20 | npx tsc --noEmit -p tsconfig.json | Passed | Source and tests type-check. |
| 2026-10-20 | npm run pack:nuget | Passed | Includes npm run build, declarations, and size checks. Generated Moonglade.Editor.StaticAssets.0.9.0.nupkg; global bundle 889.4 KB. |
| 2026-10-20 | npx playwright test -c playwright.config.ts | Passed | 7 Chromium tests: source sanitization and focus, formatting shortcuts, undo/redo, toolbar upload, Markdown paste/drop upload, and lazy formatting/textarea sync in Markdown, raw HTML, and CSS. |
| 2026-10-20 | Playwright CLI visual and console checks | Passed | http://127.0.0.1:6173/demo/; correct title, meaningful content, no error overlay, 0 console errors/warnings. Desktop 1280x900 rich HTML and mobile 480x900 dark Markdown render correctly. Theme/mode switches and search highlights work; no horizontal page overflow at 480px. Screenshots saved outside the repository. |
| 2026-10-20 | npm outdated --json | Passed | Empty; all direct dependencies are current. |
| 2026-10-20 | npm audit --json | Passed | 0 vulnerabilities. |
| 2026-10-20 | git diff --check | Passed | No whitespace errors. |
| 2026-10-20 | npm run pack:nuget (1.0.0 follow-up) | Passed | Build, declarations, and size checks passed; generated Moonglade.Editor.StaticAssets.1.0.0.nupkg. No publication or Git tag created. |

## Issues and Resolutions

Browser plugin not available. Use the existing Playwright demo workflow for rendered verification.

npm 12 blocks esbuild's postinstall script under the existing local allowScripts policy. The platform binary installed by npm works; clean install, bundling, and packaging all pass without changing that policy. No forced transitive overrides were added.

## Follow-ups

No required follow-ups. Firefox, WebKit, real mobile hardware, and the consuming Moonglade application were not tested. Dependencies constrained by parent packages remain within supported ranges.

## Notes

Generated assets remain ignored. The user subsequently requested version 1.0.0; package.json, package-lock.json, and the README package reference example now use 1.0.0.
