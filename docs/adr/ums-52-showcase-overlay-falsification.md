# ADR: Falsify intermittent cross-preview selection overlay loss

**Status:** Adversarial browser regression only; no claimed fix.

## Observed failure

Issue #86 records GitHub CI run 51105793802, where Playwright's desktop Showcase journey timed out trying to click `Keep Category sidebar from Version A` after selecting two Version B Quick Views and scrolling the A sidebar. A same-SHA rerun passed; this does not establish the failure's cause.

## Decision

Add a bounded first-party Chromium test that repeats the exact A category interaction, B Quick View selections, A sidebar scroll and real sidebar pointer click twice from fresh page navigations. Assert the active Pick mode, selected count, and pressed state after each click. A missing overlay is a test failure, not a recoverable mocked selection or an increased timeout.

## Evidence and limitations

The existing controlled Showcase/Playwright configuration supplies fixtures. Failure-trace retention is separately governed by UMS-49. Run TypeScript, full Vitest, fixture check, build, the pinned Chromium suite, and source integrity. A passing run shows only that this scenario worked on that head and CI environment; it does not prove that the intermittent issue #86 is fixed. On any failure, retain the trace and investigate DOM/frame scroll/visibility before changing runtime source. Do not weaken the existing selection tests or expand supported React merging.
