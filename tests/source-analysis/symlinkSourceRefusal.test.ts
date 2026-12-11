import { symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { FeatureSliceAnalyzer } from '../../packages/source-analysis/src/featureSliceAnalyzer';
import { GitSourceRepository } from '../../packages/source-analysis/src/gitModel';
import { CandidateGenerator } from '../../packages/candidate-generation/src/candidateGenerator';
import type { SourceIdentity } from '../../packages/shared/src/sourceIdentity';
import { cleanupRepositories, commit, createRepository, git, writeFiles } from './testRepository';

afterEach(cleanupRepositories);

test('strict external analysis and candidate preflight refuse an unowned Git symlink before mutation', async () => {
  const root = createRepository({
    '.gitignore': '.ums/\n',
    'src/App.tsx': 'export function App(){return <main><p>Foundation</p></main>}\n'
  });
  git(root, ['switch', '-c', 'feature']);
  writeFiles(root, {
    'src/App.tsx': "import { Selected } from './Selected';\nexport function App(){return <main><Selected/><p>Foundation</p></main>}\n",
    'src/Selected.tsx': 'export function Selected(){return <aside>Selected feature</aside>}\n'
  });
  symlinkSync('../../outside.svg', resolve(root, 'src/unsafe.svg'));
  const branchCommit = commit(root, 'add selected feature and unowned symlink asset');
  const repository = new GitSourceRepository(root);
  expect((await repository.changedFiles(await repository.resolveRef('main'), branchCommit))
    .find(file => file.path === 'src/unsafe.svg')?.status).toBe('unsupported');

  const selection: SourceIdentity = {
    boundaryId: 'selected', instanceId: 'selected-1',
    repositoryRelativePath: 'src/Selected.tsx', line: 1, column: 8,
    componentName: 'Selected', exportName: 'Selected',
    branch: 'feature', previewId: 'left', sessionId: 'symlink-source-session',
    generation: 1, confidence: 'exact'
  };
  const artifact = await new FeatureSliceAnalyzer(root).analyzeExternal({
    baseRef: 'main', branchRef: 'feature', expectedBranchCommit: branchCommit, selection
  });
  expect(artifact.slice.status).toBe('refused');
  expect(artifact.slice.unresolvedDependencies).toContainEqual(expect.objectContaining({
    path: 'src/unsafe.svg',
    edge: 'unsupported-git-change',
    reason: expect.stringContaining('status unsupported')
  }));

  const candidateBranch = 'blocked-symlink-candidate';
  const generator = new CandidateGenerator(root);
  const request = {
    repositoryRoot: root,
    baseRef: 'main',
    expectedBaseCommit: await repository.resolveRef('main'),
    candidateBranch,
    artifacts: [artifact],
    analyzerSchemaVersion: 2,
    generationProfile: 'external-react-vite' as const,
    integrationPlan: { version: 2 as const, identity: 'plan-v2-01234567' }
  };
  const preflight = await generator.preflight(request);
  expect(preflight.plan.status).toBe('refused');
  const report = await generator.generate(request);
  expect(report).toMatchObject({
    status: 'refused', stage: 'plan',
    appliedOperations: [], verification: [],
    cleanup: { detail: 'No worktree created.' }
  });
  expect(await repository.resolveRef(candidateBranch).catch(() => null)).toBeNull();
  expect(await repository.git(['worktree', 'list', '--porcelain'])).not.toContain('ui-merge-studio-candidate-');
});
