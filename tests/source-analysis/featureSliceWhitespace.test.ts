import { afterEach, expect, test } from 'vitest';
import { FeatureSliceAnalyzer } from '../../packages/source-analysis/src/featureSliceAnalyzer';
import type { SourceIdentity } from '../../packages/shared/src/sourceIdentity';
import { cleanupRepositories, commit, createRepository, git, writeFiles } from './testRepository';

afterEach(cleanupRepositories);

test('resolves a rendered TSX declaration at its actual Git line after leading blank lines', async () => {
  const root = createRepository({
    '.gitignore': '.ums/\n',
    'src/App.tsx': 'export function App(){return <main><p>Foundation</p></main>}\n'
  });
  git(root, ['switch', '-c', 'feature']);
  writeFiles(root, {
    'src/App.tsx': "import { Selected } from './Selected';\nexport function App(){return <main><Selected/><p>Foundation</p></main>}\n",
    'src/Selected.tsx': '\n\nexport function Selected(){return <aside>Feature selected through the running UI</aside>}\n'
  });
  const branchCommit = commit(root, 'add rendered feature after blank source lines');
  const selection: SourceIdentity = {
    boundaryId: 'selected-feature', instanceId: 'selected-feature-1',
    repositoryRelativePath: 'src/Selected.tsx', line: 3, column: 8,
    componentName: 'Selected', exportName: 'Selected',
    branch: 'feature', previewId: 'left', sessionId: 'source-offset-evidence',
    generation: 1, confidence: 'exact'
  };
  const analyzer = new FeatureSliceAnalyzer(root);
  const first = await analyzer.analyze({
    baseRef: 'main', branchRef: 'feature', expectedBranchCommit: branchCommit, selection
  });
  expect(first.slice.status, JSON.stringify(first.slice.unresolvedDependencies)).toBe('resolved');
  expect(first.slice.boundary).toMatchObject({
    original: 'Selected', analyzed: 'App', status: 'expanded-to-integration-boundary'
  });
  expect(first.slice.includedChanges.map(change => change.path))
    .toEqual(expect.arrayContaining(['src/App.tsx', 'src/Selected.tsx']));

  const stale = await analyzer.analyze({
    baseRef: 'main', branchRef: 'feature', expectedBranchCommit: branchCommit,
    selection: { ...selection, line: 1 }
  });
  expect(stale.slice.status).toBe('refused');
  expect(stale.slice.unresolvedDependencies.map(item => item.reason).join(' '))
    .toContain('no longer exists at the recorded source location');
});
