# ADR: Refuse preview deletion on invalid Git worktree inventory

**Status:** Bounded local safety guard, pending exact-head CI.

## Context

The preview controller can clean up a failed or stopped worktree only after knowing whether Git still owns the directory. The older parser treated an empty or malformed `git worktree list --porcelain` response as proof that a directory was unregistered and removed it recursively. If Git had returned an incomplete inventory, that could erase files while preserving a stale Git worktree entry.

## Decision

Parse the line-oriented porcelain records with mandatory absolute `worktree` headers. An empty response, a record without a valid header, a relative path, or an unexpectedly embedded second `worktree` line must **refuse** cleanup without deleting the path. Valid inventory still permits removing registered Studio preview worktrees through Git first and removing unregistered Studio-owned residual folders.

## Verification and limits

Use disposable, real Git repositories and temporary worktrees. Inject malformed output only at the controller's narrow Git seam, then independently check both actual Git registration and filesystem existence; finally restore the real Git command and clean up. Keep the fixture and browser suites as regressions. This does not prove syntactically valid but incomplete Git output is correct, eliminate concurrent Git/filesystem mutations, or turn local execution into a security sandbox.
