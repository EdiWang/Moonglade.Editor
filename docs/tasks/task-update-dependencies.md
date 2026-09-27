# Task: Update Editor Dependencies

## Original Goal

Update every Moonglade.Editor dependency to the latest stable npm release and verify editor behavior.

## Background

The worktree was clean. Node.js 24.19.0 and npm 12.0.1 are installed. The baseline has 124 passing tests. Latest versions were checked against the npm registry on 2026-09-27.

## Scope

Update package.json and package-lock.json, make required compatibility fixes, synchronize documentation, and verify tests, browser interactions, build budgets, and NuGet packaging.

## Out of Scope

Publishing packages and updating the consuming Moonglade application.

## Task Breakdown

| No. | Task | Dependencies | Verification | Status |
| --- | --- | --- | --- | --- |
| 1 | Check baseline and latest stable versions | None | npm test; registry metadata | Done |
| 2 | Update dependencies and resolve compatibility | 1 | npm test; npm run build | Done |
| 3 | Verify browser flows and packaging | 2 | npm run test:demo; npm run pack:nuget | Done |
| 4 | Synchronize docs and review final diff | 3 | npm outdated; npm audit; git diff --check | Done |

## Execution Order

Check the baseline, update dependencies, resolve actual compatibility failures, then validate browser behavior and packaging before final review.

## Current Progress

Completed. All 27 direct dependencies match the npm latest stable tag; 18 version declarations changed. Compatible transitive dependencies were refreshed with npm update. Existing tests were retained and three browser formatter tests were added. Runtime source and public APIs are unchanged. README and AGENTS.md now document the supported Node.js versions.

## Verification Log

| Date | Command or Check | Result | Notes |
| --- | --- | --- | --- |
| 2026-09-27 | npm test (baseline) | Passed | 11 files, 124 tests |
| 2026-09-27 | npm registry latest metadata | Passed | All direct dependency licenses remain MIT or Apache-2.0. |

| 2026-09-27 | npm ci | Passed | Final lockfile installs cleanly. |
| 2026-09-27 | npm test | Passed | 11 files, 124 tests after all dependency updates. |
| 2026-09-27 | npx tsc --noEmit -p tsconfig.json | Passed | Source and tests type-check. |
| 2026-09-27 | npm run build | Passed | Declaration output and all bundle budgets pass; global bundle 887.4 KB. |
| 2026-09-27 | npx playwright test -c playwright.config.ts | Passed | 7 Chromium tests, including all three lazy formatter runtimes and textarea sync. |
| 2026-09-27 | npm run pack:nuget | Passed | Generated Moonglade.Editor.StaticAssets.0.8.0.nupkg; not published. |
| 2026-09-27 | npm outdated --json | Passed | Empty; all direct dependencies are current. |
| 2026-09-27 | npm audit --json | Passed | 0 vulnerabilities. |
| 2026-09-27 | git diff --check | Passed | No whitespace errors. |

## Issues and Resolutions

- TypeScript 7 requires an explicit build rootDir. Set it to src to retain the existing declaration output layout.
- Vitest 5's object URL bridge relies on jsdom Blob internals that do not work for jsdom 30 Files. Upload tests now mock createObjectURL/revokeObjectURL; existing preview creation and cleanup assertions remain. Chromium verifies actual uploads.
- Full type checking exposed two test typing issues: an intersection with the editor's private toolbar reduced to never, and a union API needed narrowing before getValue. Fixed only the test types and assertion.
- The initial new HTML formatter test used HTML instead of the demo's Raw HTML button label. Corrected the locator and reran all seven browser checks successfully.
- npm 12 reports that esbuild's postinstall script is blocked by the local allowScripts policy. The optional platform binary works: clean npm ci, build, size checks, and packaging all pass without changing that policy.
- Transitive dependencies constrained by their parent packages remain within supported ranges; no forced overrides were added.

## Follow-ups

None required for this update. Browser verification covered Chromium at 1280x900; Firefox, WebKit, mobile layouts, and the consuming Moonglade application were not tested.

## Notes

Generated assets are ignored. No package publication is part of this task.
