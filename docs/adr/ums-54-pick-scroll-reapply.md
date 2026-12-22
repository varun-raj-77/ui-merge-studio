# ADR: Preserve local preview scroll on application-context updates during Pick mode

**Status:** Falsification-backed candidate; pending exact-head and repeat verification.

## Observed defect

UMS-53 decoupled incoming scroll *intents* during Pick mode. However, `ArtifactFrame.postContext()` still included `contextRef.current.scroll` every time a **different** shared field, such as product/Quick View state, changed. The iframe's `selectionBridge.ts` applies that normalized scroll on all context-apply commands.

In CI [51123695915](https://github.com/varun-raj-77/ui-merge-studio/actions/runs/51123695915), a new actual-browser test started from UMS-53 merged commit `36ee4d50e2a7ad312d386fb7117ca8d476edaa91`: it scrolled A to about 396px, opened the Arc Headphones Quick View in B, verified shared product state, and observed A reset to **0px**. **17/18 controlled Chromium tests passed and 544 Vitest tests passed** before the new regression failed. No mocked scroll messages or artificially disabled checks were involved.

## Decision

For Pick-mode application-context *apply* messages, build a copy of the current context whose scroll coordinates are recomputed from the specific source iframe's live `scrollX`/`scrollY` divided by its current actual scrollable extents, clamped to [0,1]. This preserves independently positioned sources even when peer category/product/Quick View changes propagate. In Try mode return the original shared context unchanged, preserving synchronized normalized scrolling.

If the iframe DOM or window has not yet loaded, keep the previous context. For zero/invalid extents, use finite 0 ratios. Do not mutate the shared canonical context or infer browser source identity.

## Required proof

- Red baseline above at exact UMS-53 head.
- Pure helper unit tests: independent Pick scroll; other fields unchanged; no mutation; Try unchanged; zero extents and nonfinite values clamped.
- The exact original real Chromium test remains intact and must now pass with a genuine Quick View interaction, plus existing Try/Pick A–B scroll sync tests and repeated sidebar selection.
- Full TypeScript, Vitest, fixture contracts, committed Showcase build, local candidate/provenance Chromium journeys, CSS visual counterexample, Git source-integrity checks, and independent exact-head rerun.

## Limits

Legitimate layout changes can alter scroll height and clamp a previously visible position. Reload/navigation can also change document scroll. This correction is not a universal promise that any React control remains continuously visible, nor a solution to all source mapping or security concerns. Hosted Vercel deployment remains independently rate-limited (#89); GitHub test success does not imply production READY.
