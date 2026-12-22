# ADR: Falsify intermittent cross-preview selection overlay loss

**Status:** Adversarial browser regression only; no claimed fix.

## Observed failure

Issue #86 records GitHub CI run 51105793802, where Playwright's desktop Showcase journey timed out trying to click `Keep Category sidebar from Version A` after selecting two Version B Quick Views and scrolling the A sidebar. A same-SHA rerun passed; this does not establish the failure's cause.

## Decision

Add a bounded first-party Chromium test that repeats the exact A category interaction, B Quick View selections, A sidebar scroll and real sidebar pointer click twice from fresh page navigations. Assert the active Pick mode, selected count, and pressed state after each click. A missing overlay is a test failure, not a recoverable mocked selection or an increased timeout.

## Evidence and limitations

The existing controlled Showcase/Playwright configuration supplies fixtures. Failure-trace retention is separately governed by UMS-49. Run TypeScript, full Vitest, fixture check, build, the pinned Chromium suite, and source integrity. A passing run shows only that this scenario worked on that head and CI environment; it does not prove that the intermittent issue #86 is fixed. On any failure, retain the trace and investigate DOM/frame scroll/visibility before changing runtime source. Do not weaken the existing selection tests or expand supported React merging.

## Recorded first failure and narrowed instrumentation

Exact-head CI run 51115503817 reproduced the bug in round 1: `expect(keep).toBeVisible()` passed, but the immediately following `keep.click()` waited for the same role until the global 120-second timeout. The failure-only artifact `17572525815` contains the actual Playwright trace/error-context snapshot. Pick mode remained active, B's two chosen controls were present, and the A sidebar button was missing from the final accessible snapshot. This does not yet prove why the control disappeared.

The next diagnostic regression keeps the real click, gives the post-visibility click its own five-second bound, and on failure logs main-document overlay scope, aria-hidden, computed visibility and geometry together with actual A-frame scope/rect/scroll data. The error is rethrown and CI remains red. A short post-visible click bound is intentionally not an assertion skip, force-click, mock or timeout increase. The original test remains unchanged elsewhere.
