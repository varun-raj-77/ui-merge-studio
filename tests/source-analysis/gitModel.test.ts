import { renameSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { GitSourceRepository, validateRepositoryPath } from '../../packages/source-analysis/src/gitModel';
import { cleanupRepositories, commit, createRepository, git, writeFiles } from './testRepository';

afterEach(cleanupRepositories);
describe('Git change model', () => {
  test('resolves merge base and classifies added, modified, renamed, and binary changes with hunks', async () => {
    const root = createRepository({ 'src/a.ts': 'export const a = 1;\n', 'src/old.ts': 'export const old = 1;\n' }); git(root, ['switch','-c','feature']); writeFiles(root, { 'src/a.ts': 'export const a = 2;\nexport const b = 3;\n', 'src/new.ts': 'export const added = true;\n', 'src/data.png': Buffer.from([0,1,2,3,0,255]) }); renameSync(resolve(root,'src/old.ts'), resolve(root,'src/renamed.ts')); const branch = commit(root); const repository = new GitSourceRepository(root); const base = await repository.resolveRef('main');
    expect(await repository.mergeBase('main','feature')).toBe(base); expect(await repository.resolveRef('feature')).toBe(branch);
    const changes = await repository.changedFiles(base, branch); expect(changes.find(item => item.path === 'src/a.ts')).toMatchObject({ status: 'modified', hunks: [{ startLine: 1, endLine: 2 }] }); expect(changes.find(item => item.path === 'src/new.ts')?.status).toBe('added'); expect(changes.find(item => item.path === 'src/renamed.ts')).toMatchObject({ status: 'renamed', previousPath: 'src/old.ts' }); expect(changes.find(item => item.path === 'src/data.png')?.status).toBe('binary');
  });

  test('keeps pure deletions zero-width on the branch side instead of attributing a neighboring declaration', async () => {
    const root = createRepository({ 'src/a.ts': 'export const before = 1;\nexport const removed = 2;\nexport const after = 3;\n' });
    git(root, ['switch','-c','feature']);
    writeFiles(root, { 'src/a.ts': 'export const before = 1;\nexport const after = 3;\n' });
    const branch = commit(root); const repository = new GitSourceRepository(root); const base = await repository.resolveRef('main');
    const change = (await repository.changedFiles(base, branch)).find(item => item.path === 'src/a.ts');
    expect(change).toMatchObject({ status: 'modified', hunks: [{ startLine: 2, endLine: 1 }] });
  });
  test('rejects path traversal and unsafe refs', async () => { expect(() => validateRepositoryPath('../outside.ts')).toThrow('Unsafe'); const repository = new GitSourceRepository(createRepository({ 'a.ts': 'export{}' })); await expect(repository.resolveRef('--all')).rejects.toThrow('Unsafe'); });
  test('reads committed source text without deleting leading blanks, indentation, or CRLF tails', async () => {
    const original = '\r\n\r\n  export function Feature(){return <section>Ready</section>}  \t\r\n\r\n';
    const root = createRepository({ 'src/Feature.tsx': original });
    const repository = new GitSourceRepository(root);
    const commitSha = await repository.resolveRef('main');
    expect(await repository.readFile(commitSha, 'src/Feature.tsx')).toBe(original);
  });

  test('preserves whitespace-only source content rather than silently converting it to an empty file', async () => {
    const root = createRepository({ 'src/blank.ts': '\n\t  \r\n' });
    const repository = new GitSourceRepository(root);
    expect(await repository.readFile(await repository.resolveRef('main'), 'src/blank.ts')).toBe('\n\t  \r\n');
  });

  test('preserves a leading-space filename in NUL-separated Git tree output', async () => {
    const root = createRepository({
      ' leading.ts': 'export const leading = true;\n',
      'src/normal.ts': 'export const normal = true;\n'
    });
    const repository = new GitSourceRepository(root);
    expect(await repository.listFiles(await repository.resolveRef('main')))
      .toEqual([' leading.ts', 'src/normal.ts']);
  });

  test('classifies a newly added Git symbolic link as unsupported rather than as a safe source file', async () => {
    const root = createRepository({ 'src/App.tsx': 'export function App(){return <main/>}\n' });
    git(root, ['switch', '-c', 'feature']);
    symlinkSync('outside.tsx', resolve(root, 'src/Selected.tsx'));
    const branch = commit(root, 'add symbolic link disguised as React source');
    const repository = new GitSourceRepository(root);
    const changes = await repository.changedFiles(await repository.resolveRef('main'), branch);
    expect(changes).toContainEqual(expect.objectContaining({
      path: 'src/Selected.tsx', status: 'unsupported', hunks: []
    }));
  });

  test('classifies a Git symbolic link disguised as a supported atomic asset as unsupported', async () => {
    const root = createRepository({ 'src/App.tsx': 'export function App(){return <main/>}\n' });
    git(root, ['switch', '-c', 'feature']);
    symlinkSync('../../outside.svg', resolve(root, 'src/icon.svg'));
    const branch = commit(root, 'add symlinked icon');
    const repository = new GitSourceRepository(root);
    const changes = await repository.changedFiles(await repository.resolveRef('main'), branch);
    expect(changes).toContainEqual(expect.objectContaining({
      path: 'src/icon.svg', status: 'unsupported', hunks: []
    }));
  });

  test('reports a Gitlink entry as unsupported without depending on a checked-out submodule', async () => {
    const root = createRepository({ 'src/App.tsx': 'export function App(){return <main/>}\n' });
    const baseCommit = git(root, ['rev-parse', 'main']);
    git(root, ['switch', '-c', 'feature']);
    git(root, ['update-index', '--add', '--cacheinfo', `160000,${baseCommit},src/vendor`]);
    git(root, ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'record a Gitlink dependency']);
    const branchCommit = git(root, ['rev-parse', 'feature']);
    const repository = new GitSourceRepository(root);
    const changes = await repository.changedFiles(baseCommit, branchCommit);
    expect(changes).toContainEqual(expect.objectContaining({
      path: 'src/vendor', status: 'unsupported', hunks: []
    }));
  });

  test('continues to accept ordinary executable and regular Git file modes', async () => {
    const root = createRepository({ 'src/App.tsx': 'export function App(){return <main/>}\n' });
    git(root, ['switch', '-c', 'feature']);
    writeFiles(root, { 'src/New.tsx': 'export function New(){return <section/>}\n' });
    const branch = commit(root, 'add regular source file');
    const repository = new GitSourceRepository(root);
    expect((await repository.changedFiles(await repository.resolveRef('main'), branch)).find(change =>
      change.path === 'src/New.tsx'
    )?.status).toBe('added');
  });

});
