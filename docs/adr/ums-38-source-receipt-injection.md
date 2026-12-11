# ADR: Only register React selection receipts that were injected into a host

**Status:** Accepted for bounded local instrumentation; exact integration pending merge.

## Context

The original UMS-38 branch (PR #71) found that source instrumentation registered a server-side rendered-to-source mapping even when its reserved `data-ums-boundary` attribute was already present in application JSX. In that case injection deliberately did nothing, but the instrumented boundary count still increased. This risks presenting a receipt that was never actually bound to a real Studio-tagged host.

Separately, conditional and logical React returns select different JSX hosts at runtime. One declaration identity is not proof that every possible rendered branch owns an exact selectable subtree.

## Decision

- Treat attribute insertion as a boolean success/failure. Register a receipt and count a host **only** when Studio actually inserted its reserved attribute.
- Preserve application-authored attributes rather than overwrite them. If a root already carries the reserved name, there is no eligible root.
- Mark conditional and logical-expression host branches as `partial` source identity, even when their declaration location is known.
- Keep the strict external React/Vite analyzer requiring `exact` source identity; unsupported dynamic shapes refuse before candidate generation.

## Evidence and limitations

Pure instrumentation regressions cover literal/dynamic collisions, mixed fragments, mixed conditional returns, and correctly tagged ordinary direct host roots. The earlier PR #71 at `d078414e55fbee9744064fb2e13059fd44feb990` passed 481 Vitest and 22 Chromium checks on [CI #48849360392](https://github.com/varun-raj-77/ui-merge-studio/actions/runs/48849360392), but could not merge because its documentation files conflicted with separate releases. This replacement branch reapplies the same production/test blobs on current `main`; **it requires fresh CI**. This does not prove actual physical human clicks or general React subtree containment.
