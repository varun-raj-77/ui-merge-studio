# ADR: Preserve literal POSIX backslashes in Git discovery paths

**Status:** Bounded filename-fidelity fix, pending exact-head CI.

## Context

Repository discovery uses `git ls-files -z` to obtain exact file names, then previously applied a helper that replaced every backslash with a slash. Git already reports path separators as `/`. On POSIX, a backslash may be part of a legitimate file name. Rewriting it invents a different source path and a subsequent static entry-point scan can fail with ENOENT.

## Decision

Preserve NUL-delimited Git filename text without blanket path normalization. Retain root-path slash normalization where comparing canonical operating-system paths, not Git path payloads. Do not broaden supported frameworks, read access, or source identity semantics.

## Tests and limitations

Two disposable POSIX Git repositories contain tracked TypeScript filenames with literal backslashes at the repository root and within `src/`. Each must discover the conventional React/Vite entry and count its three TypeScript files without changing the names. The test is explicitly skipped on Windows, where backslash is the filesystem separator. This does not validate every possible Git filename encoding, Unicode normalization or malicious local filesystem behavior.
