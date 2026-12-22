# ADR: Prevent cancelled and superseded preview operations from starting after queueing

**Status:** Narrow lifecycle correction, pending exact-head verification.

## Context

Preview launches for the same slot execute in a serialized promise chain. `cancel()` and a newer `launch()` may mark an operation cancelled or superseded while it is still queued. Previously, `run()` unconditionally rewrote its state to running and invoked `previews.start()` when the queued task eventually got scheduled. This could start a stale app/process after cancellation and leave terminal history inconsistent. A late failure could also overwrite the user cancellation reason.

## Decision

On entering the queued runner, reject any operation whose abort signal is set, state is already terminal, or slot ownership has moved to a different operation. Do not invoke the preview launcher in that case; release the operation's controller reference. During an active launch, retain the existing stop/cleanup path, but preserve a terminal cancellation or supersession when a late failure arrives.

## Evidence required

Vitest regressions cover cancellation before the runner starts, supersession of an intermediate queued branch while a previous branch is active, and the explicit cancellation reason after a late failure. Existing coalescing, concurrent slots, ready outcome, stop and refusal tests must continue to pass. Require TypeScript, full Vitest, fixture verification, build, pinned Chromium and Git source-integrity CI before merge.

## Limits

This changes only the single-local-user queued-runner lifecycle. It does not forcibly terminate an uncooperative child process, add persistent queues or authenticated ownership, or prove arbitrary filesystem/process cancellation atomicity.
