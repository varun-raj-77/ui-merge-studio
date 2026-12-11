import { join, resolve } from 'node:path';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { afterEach, expect, test } from 'vitest';
import { defaultExternalViteSource, validateExternalCheckoutOutput } from '../../scripts/external-validation-paths';

const workspace = resolve('disposable-ums-validation-workspace');
const root = join(workspace, '.validation-worktrees');

const ownedRoots: string[] = [];
async function disposableWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'ums-validation-owner-'));
  ownedRoots.push(root);
  return root;
}
afterEach(async () => {
  for (const root of ownedRoots.splice(0)) await rm(root, { recursive: true, force: true });
});

test('uses the same public pinned-upstream source for fresh external candidate preparation', () => {
  expect(defaultExternalViteSource).toBe('https://github.com/larry-xue/react-admin-dashboard.git');
});

test('allows a direct disposable checkout below the validation root', () => {
  const candidate = join(root, 'prompt020-external-vite');
  expect(validateExternalCheckoutOutput(workspace, candidate)).toBe(candidate);
});

test.each([
  ['the validation root itself', root],
  ['a sibling with a deceptive prefix', join(workspace, '.validation-worktrees-old')],
  ['a nested checkout below a subdirectory', join(root, 'nested', 'candidate')],
  ['a checkout outside the workspace', resolve(workspace, '..', 'different-workspace', 'candidate')],
  ['a traversal that resolves back to the validation root', join(root, 'candidate', '..')]
])('refuses to remove %s', (_case, target) => {
  expect(() => validateExternalCheckoutOutput(workspace, target)).toThrow(
    /Refusing to replace external validation output/
  );
});

test('refuses a symlinked managed validation root before recursive checkout replacement', async () => {
  const root = await disposableWorkspace();
  const project = join(root, 'project');
  const unrelated = join(root, 'unrelated');
  await mkdir(project);
  await mkdir(join(unrelated, 'personal-project'), { recursive: true });
  const sentinel = join(unrelated, 'personal-project', 'keep.txt');
  await writeFile(sentinel, 'not an app-owned checkout');
  await symlink(unrelated, join(project, '.validation-worktrees'), 'dir');

  expect(() => validateExternalCheckoutOutput(project, join(project, '.validation-worktrees', 'personal-project')))
    .toThrow(/Refusing.*symlinked validation root/);
  expect(await readFile(sentinel, 'utf8')).toBe('not an app-owned checkout');
});

test('refuses a symlinked checkout target even under a real managed root', async () => {
  const root = await disposableWorkspace();
  const project = join(root, 'project');
  const managed = join(project, '.validation-worktrees');
  const unrelated = join(root, 'unrelated');
  await mkdir(managed, { recursive: true });
  await mkdir(unrelated);
  await writeFile(join(unrelated, 'keep.txt'), 'untouched');
  const target = join(managed, 'prompt020-external-vite');
  await symlink(unrelated, target, 'dir');

  expect(() => validateExternalCheckoutOutput(project, target)).toThrow(/Refusing.*symlinked checkout/);
  expect(await readFile(join(unrelated, 'keep.txt'), 'utf8')).toBe('untouched');
});

test('refuses a managed validation root that is a file, not a directory', async () => {
  const root = await disposableWorkspace();
  const project = join(root, 'project');
  await mkdir(project);
  await writeFile(join(project, '.validation-worktrees'), 'not a directory');
  expect(() => validateExternalCheckoutOutput(project, join(project, '.validation-worktrees', 'prompt020-external-vite')))
    .toThrow(/Refusing.*not a directory/);
});

test('preserves the valid case of a real existing disposable checkout directory', async () => {
  const root = await disposableWorkspace();
  const project = join(root, 'project');
  const target = join(project, '.validation-worktrees', 'prompt020-external-vite');
  await mkdir(target, { recursive: true });
  expect(validateExternalCheckoutOutput(project, target)).toBe(target);
});
