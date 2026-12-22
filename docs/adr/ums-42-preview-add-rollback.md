# ADR: Cleanup partially created preview worktrees through Git first

**Status:** Bounded recovery, subject to exact-head verification.

## Problem

A `git worktree add --detach` command may register a detached worktree and then report an error. The previous `RepositoryController.createWorktree` catch handler directly removed the temporary directory, but did not remove Git's registered worktree entry. This leaves a leaked worktree record and can interfere with the next candidate or preview operation.

## Decision

When adding a new disposable preview worktree fails, call the existing bounded `removeWorktree(path)` routine before rethrowing the preparation failure. It checks Studio's preview-worktree naming/temporary-parent restriction and deregisters any still-registered worktree from Git before removing its directory. If deregistration fails, preserve the still-registered files and report both the original error and the cleanup error; do not claim successful cleanup or present a ready preview.

## Evidence

Two regressions use actual temporary Git repositories and a narrowly injected error immediately after real `git worktree add`: one must clean Git registration and the path; the other must preserve both when Git removal itself fails, allowing a later explicit cleanup. Normal preview start/restart/stop and Git candidate cleanup need their existing test suites.

## Limitations

No claim of atomicity against arbitrary concurrent local Git operations. The temporary filesystem and developer remain trusted; process/port cleanup are separate responsibilities.
