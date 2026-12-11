import { describe, expect, test } from 'vitest';
import type { IntegrationFoundation } from '../../packages/integration-plan/src/integrationPlan';
import type { RepositoryResponse } from '../../apps/studio/src/studioTypes';
import { orderedSourceBranches, projectReadiness, projectSourceBranches } from '../../apps/studio/src/WorkspaceComponents';

const foundation: IntegrationFoundation = {
  repositoryId: 'candidate-filter-fixture', branchRef: 'main',
  commitSha: 'a'.repeat(40), commonAncestorCommit: 'a'.repeat(40), role: 'base'
};

type RepositoryBranches = Pick<RepositoryResponse, 'branches' | 'foundation' | 'candidateBranch' | 'preferredBranches' | 'clean'>;

function repository(branches: string[], preferredBranches: string[] = [], candidateBranch = 'combined-result'): RepositoryBranches {
  return { branches, preferredBranches, candidateBranch, foundation, clean: true };
}

describe('candidate output is never treated as a selectable source branch', () => {
  test('a generated result cannot satisfy the two independent-source onboarding requirement', () => {
    const response = repository(['main', 'branch-sidebar', 'combined-result']);
    expect(projectSourceBranches(response)).toEqual(['branch-sidebar']);
    expect(projectReadiness(response)).toEqual({ clean: true, sources: 1, ready: false });
  });

  test('two real non-foundation branches remain sufficient even after a result exists', () => {
    const response = repository(['main', 'branch-sidebar', 'branch-inspector', 'combined-result']);
    expect(projectSourceBranches(response)).toEqual(['branch-sidebar', 'branch-inspector']);
    expect(projectReadiness(response)).toEqual({ clean: true, sources: 2, ready: true });
  });

  test('candidate results are excluded even when a stale preference tries to select one', () => {
    const response = repository(
      ['combined-result', 'main', 'branch-inspector', 'branch-sidebar'],
      ['combined-result', 'branch-sidebar']
    );
    expect(orderedSourceBranches(response)).toEqual(['branch-sidebar', 'branch-inspector', 'main']);
  });

  test('preserves the foundation as an explicit preferred comparison source without selecting the result', () => {
    const response = repository(['main', 'branch-sidebar', 'branch-inspector', 'combined-result'], ['main', 'branch-inspector']);
    expect(orderedSourceBranches(response)).toEqual(['main', 'branch-inspector', 'branch-sidebar']);
  });

  test('a repository without a generated candidate retains its existing branch ordering', () => {
    const response = repository(['main', 'branch-a', 'branch-b'], ['branch-b', 'branch-a']);
    expect(projectReadiness(response).ready).toBe(true);
    expect(orderedSourceBranches(response)).toEqual(['branch-b', 'branch-a', 'main']);
  });

  test('a dirty repository stays blocked regardless of independent source count', () => {
    const response = { ...repository(['main', 'branch-sidebar', 'branch-inspector', 'combined-result']), clean: false };
    expect(projectReadiness(response)).toEqual({ clean: false, sources: 2, ready: false });
  });
  test('uses the configured candidate ref even when its name resembles a fixture source', () => {
    const response = repository(['main', 'branch-a', 'branch-b', 'other-source'], [], 'branch-a');
    expect(projectSourceBranches(response)).toEqual(['branch-b', 'other-source']);
    expect(orderedSourceBranches(response)).toEqual(['branch-b', 'other-source', 'main']);
  });

  test('excludes the standard generated-result ref when an older response omits candidateBranch', () => {
    const response = { ...repository(['main', 'branch-sidebar', 'combined-result']), candidateBranch: undefined };
    expect(projectReadiness(response)).toEqual({ clean: true, sources: 1, ready: false });
    expect(orderedSourceBranches(response)).toEqual(['branch-sidebar', 'main']);
  });

});
