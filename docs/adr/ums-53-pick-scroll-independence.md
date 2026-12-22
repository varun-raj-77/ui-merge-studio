# ADR: Keep source scrolling independent during Pick mode

**Status:** Narrow hypothesis-driven regression fix, not yet independently verified.

## Evidence and failure

Issue #86 and draft PR #90 reproduce a real click race: after a controlled user scroll brought the Version A sidebar selection button into view, the next geometry refresh changed its `aria-hidden` from false to true just before a pointer click. The page remained in Pick mode. The UI computes overlays from the source iframe's actual viewport rectangle and intentionally hides offscreen features, so an overlay cannot be made permanently clickable without lying about visual source ownership.

## Decision

When the user is **actively picking features**, do not propagate scroll-only intents through the shared context between A and B. Each source may be scrolled locally to the feature being selected. Keep route, viewport, catalogue fixtures, category, product, quick view, and other compatible application context synchronized exactly as before. During **Try mode**, preserve normalized scroll synchronization.

A small pure helper returns a non-mutating field allowlist. The parent context handler still advances the per-preview revision even when it drops a scroll-only Pick message, preventing later stale intents. A mixed category/product/scroll message transfers only the other fields, never the other pane's scroll ratio.

## Verification gate

The failing real Chromium scenario is copied from PR #90 **without disabling its assertions**, including two fresh navigation cycles, a real click and bounded diagnostic collection. Unit cases verify Pick drops scroll only and Try retains it, including mixed intent and no input mutation. The old recorded PR #90 failure is evidence, but this solution must independently pass TypeScript, full Vitest, fixture, build, all Chromium journeys, and source-integrity checks at its exact head. Repeat the same exact-head browser check to distinguish a fixed bug from an intermittent green result before claiming #86 resolved.

## Limitations

This is a deliberate UX tradeoff for Pick mode; source panes are no longer scroll-locked during selection but still synchronize state and route. It does not claim arbitrary external repo source mapping, security isolation, or elimination of every browser timing race. A later observed failure should keep #86 open and retain the trace.
