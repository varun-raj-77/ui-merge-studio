import { access, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { RepositoryController } from '../../packages/repository-controller/src/repositoryController';
import { cleanupRepositories, createRepository, git } from '../source-analysis/testRepository';

afterEach(cleanupRepositories);

type GitCommandTestAccess = { git: (args: string[]) => Promise<string> };

test.each([
  ['an empty response', ''],
  ['a missing first worktree record', 'HEAD 0000000\nbranch refs/heads/main'],
  ['a relative worktree path', 'worktree relative-path\nHEAD 0000000'],
  ['a hidden additional record', 'worktree /tmp/known\nHEAD 0000000\nworktree /tmp/hidden']
])('does not delete a registered preview worktree for %s', async (_name, malformed) => {
  const root = createRepository({ 'README.md': 'root\n' });
  const controller = new RepositoryController(root);
  const allocated = await controller.createWorktree('main');
  const mutable = controller as unknown as GitCommandTestAccess;
  const original = mutable.git.bind(controller);
  mutable.git = async args => args[0] === 'worktree' && args[1] === 'list'
    ? malformed
    : original(args);
  try {
    await expect(controller.removeWorktree(allocated)).rejects.toThrow('invalid Git worktree inventory');
    expect(git(root, ['worktree', 'list', '--porcelain'])).toContain(allocated);
    await expect(access(allocated)).resolves.toBeUndefined();
  } finally {
    mutable.git = original;
    await controller.removeWorktree(allocated);
  }
  expect(git(root, ['worktree', 'list', '--porcelain'])).not.toContain(allocated);
  await expect(access(allocated)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('refuses cleanup when querying Git inventory fails even if worktree is registered', async () => {
  const root = createRepository({ 'README.md': 'root\\n' });
  const controller = new RepositoryController(root);
  const allocated = await controller.createWorktree('main');
  const mutable = controller as unknown as GitCommandTestAccess;
  const original = mutable.git.bind(controller);
  mutable.git = async args => {
    if (args[0] === 'worktree' && args[1] === 'list') throw new Error('injected Git inventory read failure');
    return original(args);
  };
  try {
    await expect(controller.removeWorktree(allocated)).rejects.toThrow('injected Git inventory read failure');
    expect(git(root, ['worktree', 'list', '--porcelain'])).toContain(allocated);
    await expect(access(allocated)).resolves.toBeUndefined();
  } finally {
    mutable.git = original;
    await controller.removeWorktree(allocated);
  }
});

test('does not delete an unregistered temporary directory when Git inventory is invalid', async () => {
  const root = createRepository({ 'README.md': 'root\\n' });
  const controller = new RepositoryController(root);
  const orphan = await mkdtemp(join(tmpdir(), 'ui-merge-studio-preview-'));
  const mutable = controller as unknown as GitCommandTestAccess;
  const original = mutable.git.bind(controller);
  mutable.git = async args => args[0] === 'worktree' && args[1] === 'list'
    ? ''
    : original(args);
  try {
    await expect(controller.removeWorktree(orphan)).rejects.toThrow('invalid Git worktree inventory');
    await expect(access(orphan)).resolves.toBeUndefined();
  } finally {
    mutable.git = original;
    await controller.removeWorktree(orphan);
  }
  await expect(access(orphan)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('removes an unregistered Studio-owned temporary preview directory with valid Git inventory', async () => {
  const root = createRepository({ 'README.md': 'root\n' });
  const controller = new RepositoryController(root);
  const orphan = await mkdtemp(join(tmpdir(), 'ui-merge-studio-preview-'));
  await controller.removeWorktree(orphan);
  await expect(access(orphan)).rejects.toMatchObject({ code: 'ENOENT' });
});
