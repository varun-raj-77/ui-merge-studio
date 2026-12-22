# ADR: Refuse mismatched and malformed preview polling responses

**Status:** Bounded client-side response validation; pending exact-head CI.

## Problem

The preview poller previously asserted that any successful HTTP JSON was a `PreviewOperation`. A wrong operation ID or an invalid state could be passed to `onUpdate`, including a forged `ready` response. The normal local server returns the correct typed shape, but its HTTP boundary is not a TypeScript runtime guarantee.

## Decision

Before publishing any successful response, require an object with a nonempty operation ID, preview ID, branch, and one of the known operation states. The operation ID must equal the exact ID requested by the caller. Refuse malformed or mismatched payloads without calling `onUpdate` or returning a terminal result. Retain existing non-2xx error extraction and cancellation checks.

## Evidence and limits

Regression tests cover another operation's ready response, unknown states, missing fields, null JSON, and existing server errors. This is deliberately **not** a general schema validator for all nested fields, a network-authentication mechanism, or protection against compromised local preview processes. Require TypeScript, Vitest, controlled fixture, build, browser, source-integrity and exact-head GitHub CI before merging.
