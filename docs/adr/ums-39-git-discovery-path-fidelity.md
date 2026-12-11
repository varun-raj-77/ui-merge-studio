# ADR: Preserve raw NUL-delimited Git filenames during repository discovery

**Status:** Bounded fix, subject to current-main verification.

## Context

`repositoryDiscovery` used a helper that trims stdout from every Git command. This works for line-oriented commit identities, but `git ls-files -z` has binary-style NUL record separators. If the first filename starts with a tab or space, trim changes the filename, and a later source-index scan can try to read a path that is not present. The result is an avoidable local React/Vite repository refusal.

## Decision

Use an untrimmed Git stdout reader for the NUL-separated tracked/untracked file listing, and retain a trimmed helper only for line-oriented metadata. Do not broaden the Vite/React recognition grammar or source access permissions.

## Evidence and migration

Two disposable Git repositories contain an ordinary React/Vite `src/main.tsx` and one tracked filename starting with either space or tab. The exact-path discovery returns the correct entry point and TypeScript source count. The original UMS-39 proposal in PR #72 passed [CI #48850404830](https://github.com/varun-raj-77/ui-merge-studio/actions/runs/48850404830) with 496 Vitest and 22 Chromium checks, but its documentation conflicted with later `main` changes. This re-integrated branch reapplies its unchanged implementation and test blobs over current `main` and needs fresh exact-head verification.

This does not address arbitrary filesystem symlinks, executable Git hooks, or untrusted repository behavior.
