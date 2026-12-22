# ADR: Retain bounded Chromium failure traces from first-party CI

**Status:** Diagnostic visibility only; pending exact-head workflow verification.

## Trigger

UMS-48 issue #86 records an intermittent missing selection-overlay control in the controlled Showcase. The failing GitHub run had a Playwright trace and `error-context.md` on the runner, but only CSS visual evidence was configured for artifact upload. CI logs alone could not establish the missing button's DOM and iframe scroll state.

## Decision

On failed standard GitHub verification, upload only `test-results/**/trace.zip` and `test-results/**/error-context.md` from the project checkout using the workflow's already pinned `actions/upload-artifact` action. Keep the current read-only `contents: read` token, disabled checkout credentials, no externally provided Git repository execution, and a seven-day retention limit. If a non-browser stage fails or no trace exists, absence is expected and must not introduce a second CI failure.

## Evidence and limits

A static Vitest guard checks upload condition, restricted paths, pinned action, brief retention, read-only permissions, and the standard first-party test selectors. The real failure-upload path cannot be asserted by a green CI run; only a later genuine browser failure with a retained GitHub artifact establishes end-to-end capture. No tests are disabled, retried silently, or marked successful on missing controls. Trace artifacts from this **public repository** may be publicly accessible, so keep them restricted to the existing controlled fixtures. Do not run private/untrusted external repository previews in this default workflow.
