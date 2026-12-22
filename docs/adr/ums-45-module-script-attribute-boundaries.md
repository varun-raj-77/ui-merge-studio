# ADR: Require real module script attribute boundaries in Vite discovery

**Status:** Bounded false-positive fix, pending exact-head CI.

## Context

Repository discovery uses a small static HTML inspection to identify Vite module-script entry points. The existing regular expressions matched the word boundaries before `src` and `type` even inside unrelated names such as `data-src` and `data-type`. A repository with no real module-script source could therefore be classified as having a supported entry.

## Decision

For the explicitly supported, quoted `<script>` attribute form, match `src` and `type` only at the beginning of the attribute substring or after whitespace. Leave Vite dependency/config detection, React bootstrap fallback, and source path validation unchanged.

## Evaluation and boundaries

Disposable Git fixtures contain a TSX module without a React DOM bootstrap. Tests must refuse misleading `data-src`, `data-type`, and `test-src` attributes while accepting actual attributes in either order and across lines. This is **not a full HTML parser** or proof that every unusual HTML quoting/attribute syntax is supported. Complex markup still needs a separate bounded grammar or safe refusal.
