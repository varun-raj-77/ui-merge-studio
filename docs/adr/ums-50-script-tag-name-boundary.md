# ADR: Require an actual script opening-tag name for static Vite discovery

**Status:** Narrow false-positive refusal; pending current-head CI.

## Failure case

The previous static repository discovery used `/<script\\b([^>]*)>/gi`. A word boundary also occurs before a hyphen or colon, so valid custom HTML elements such as `<script-widget type="module" src="/src/main.tsx">` were incorrectly recognized as real `<script>` elements. When a repository contains a matching TSX file but no module script and no React bootstrap, Studio could claim an entry point that the browser would not load.

## Decision

Restrict the opening tag to the exact `script` tag name followed by HTML whitespace or `>` before parsing the supported quoted `type` and `src` attributes. Preserve case-insensitive tag recognition. Do not replace the bounded discovery grammar with an unsafe heuristic that accepts arbitrary markup.

## Test and limits

Three disposable React/TS/Vite Git fixtures refuse hyphenated/multiline and colon-separated pseudo-script tags. Positive fixtures continue to discover conventional lowercase and uppercase real scripts, including split-line attributes. Run typecheck, full Vitest, fixture verification, build, Chromium, source-integrity checks and independent exact-head CI before merge.

This **does not** make the static scan a full HTML parser. Comments, quoted `>` characters, templates and unusual HTML syntax require separate evaluation and conservative refusal. It does not expand supported frameworks or repository trust boundaries.
