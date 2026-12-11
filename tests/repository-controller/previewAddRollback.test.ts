import { access } from 'node:fs/promises';
import { afterEach, expect, test } from 'vitest';
import { RepositoryController } from '../../packages/repository-controller/src/repositoryController';
import { cleanupRepositories, createRepository, git } from '../source-analysis/testRepository';

afterEach(cleanupRepositories);

type GitCommandTestAccess = { git: (args: string[]) => Promise<string> };

test('deregisters a preview worktree if Git completes add before reporting an error', async () => {
  const root = createRepository({ 'README.md': 'root\n' });
  const controller = new RepositoryController(root);
  const mutable = controller as unknown as GitCommandTestAccess;
  const original = mutable.git.bind(controller);
  let allocated = '';
  mutable.git = async args => {
    const result = await original(args);
    if (args[0] === 'worktree' && args[1] === 'add') {
      allocated = args[3];
      throw new Error('injected error after Git registered the worktree');
    }
    return result;
  };
  try {
    await expect(controller.createWorktree('main')).rejects.toThrow(
      'injected error after Git registered the worktree'
    );
  } finally {
    mutable.git = original;
  }
  expect(allocated).toMatch(/ui-merge-studio-preview-/);
  expect(git(root, ['worktree', 'list', '--porcelain'])).not.toContain(allocated);
  await expect(access(allocated)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('preserves an active registered worktree when failed-add rollback itself fails', async () => {
  const root = createRepository({ 'README.md': 'root\n' });
  const controller = new RepositoryController(root);
  const mutable = controller as unknown as GitCommandTestAccess;
  const original = mutable.git.bind(controller);
  let allocated = '';
  mutable.git = async args => {
    if (args[0] === 'worktree' && args[1] === 'remove') {
      throw new Error('injected worktree removal refusal');
    }
    const result = await original(args);
    if (args[0] === 'worktree' && args[1] === 'add') {
      allocated = args[3];
      throw new Error('injected failure after Git registration');
    }
    return result;
  };
  try {
    await expect(controller.createWorktree('main')).rejects.toThrow(
      /Cleanup failed.*injected worktree removal refusal/
    );
    expect(git(root, ['worktree', 'list', '--porcelain'])).toContain(allocated);
    await expect(access(allocated)).resolves.toBeUndefined();
  } finally {
    mutable.git = original;
    if (allocated) await controller.removeWorktree(allocated);
  }
  expect(git(root, ['worktree', 'list', '--porcelain'])).not.toContain('ui-merge-studio-preview-');
});
