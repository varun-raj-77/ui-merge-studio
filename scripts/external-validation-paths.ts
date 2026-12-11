import { basename, dirname, resolve } from 'node:path';
import { lstatSync } from 'node:fs';

/** The common public upstream, still checked out at each script's pinned foundation commit. */
export const defaultExternalViteSource = 'https://github.com/larry-xue/react-admin-dashboard.git';

/**
 * Refuse a path that redirects through a symlink or is not a directory.
 * A missing path is allowed because the preparer creates its managed root.
 */
function verifyManagedDirectory(path: string, role: 'validation root' | 'checkout') {
  let state: ReturnType<typeof lstatSync>;
  try {
    state = lstatSync(path);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
  if (state.isSymbolicLink()) {
    throw new Error(`Refusing to replace external validation output through a symlinked ${role}: ${path}`);
  }
  if (!state.isDirectory()) {
    throw new Error(`Refusing to replace external validation output: ${role} is not a directory: ${path}`);
  }
}

/**
 * These scripts discard and recreate an entire checkout. Only an immediate child
 * of the app-managed validation root may be replaced; never the root itself,
 * its siblings, or a nested user-supplied checkout.
 */
export function validateExternalCheckoutOutput(workspaceRoot: string, output: string) {
  const managedRoot = resolve(workspaceRoot, '.validation-worktrees');
  const target = resolve(output);
  if (dirname(target) !== managedRoot || !basename(target)) {
    throw new Error(`Refusing to replace external validation output outside a direct child of ${managedRoot}: ${target}`);
  }
  verifyManagedDirectory(managedRoot, 'validation root');
  verifyManagedDirectory(target, 'checkout');
  return target;
}
