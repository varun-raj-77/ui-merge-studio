import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);

export interface RepositoryInspection { repositoryPath: string; branches: string[]; clean: boolean }
export class RepositoryController {
  constructor(readonly repositoryPath: string) {}
  private async git(args: string[]) { return (await execFileAsync('git', args, { cwd: this.repositoryPath, encoding: 'utf8' })).stdout.trim(); }
  async resolveRef(ref: string) {
    if (!/^[A-Za-z0-9._/-]+$/.test(ref) || ref.startsWith('-') || ref.includes('..')) throw new Error(`Invalid branch: ${ref}`);
    try { return await this.git(['rev-parse', '--verify', `${ref}^{commit}`]); }
    catch { throw new Error(`Invalid branch: ${ref}`); }
  }
  async inspect(): Promise<RepositoryInspection> {
    await this.git(['rev-parse', '--is-inside-work-tree']);
    const branches = (await this.git(['for-each-ref', '--format=%(refname:short)', 'refs/heads/'])).split(/\r?\n/).filter(Boolean).sort();
    const clean = (await this.git(['status', '--porcelain'])) === '';
    return { repositoryPath: resolve(this.repositoryPath), branches, clean };
  }
  async createWorktree(branch: string) {
    const inspection = await this.inspect();
    if (!inspection.clean) throw new Error('Repository is dirty; preview startup is refused.');
    if (!inspection.branches.includes(branch)) throw new Error(`Invalid branch: ${branch}`);
    const path = await mkdtemp(join(tmpdir(), 'ui-merge-studio-preview-'));
    try { await this.git(['worktree', 'add', '--detach', path, branch]); return path; }
    catch (error) {
      // A failed command can have registered the worktree before reporting its
      // error. Remove Git ownership first; never delete registered files and
      // silently leave an orphaned worktree in the repository metadata.
      try {
        await this.removeWorktree(path);
      } catch (cleanupError) {
        const original = error instanceof Error ? error.message : String(error);
        const cleanup = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
        throw new Error(`Preview worktree preparation failed: ${original}. Cleanup failed: ${cleanup}`);
      }
      throw error;
    }
  }
  async removeWorktree(path: string) {
    const expected = resolve(tmpdir()); const target = resolve(path);
    if (dirname(target) !== expected || !basename(target).startsWith('ui-merge-studio-preview-')) throw new Error(`Refusing to remove unrecognized worktree: ${target}`);
    const inventory = await this.git(['worktree', 'list', '--porcelain']);
    const records = inventory.split(/\r?\n\r?\n/);
    const paths = records.map(record => {
      const [header, ...details] = record.split(/\r?\n/);
      // Never infer "not registered" from an empty, truncated or malformed
      // Git inventory: deleting a registered directory would leave Git stale.
      if (!header?.startsWith('worktree ') || details.some(line => line.startsWith('worktree '))) return null;
      const path = header.slice('worktree '.length);
      return isAbsolute(path) ? resolve(path) : null;
    });
    if (paths.some(path => path === null)) throw new Error('Refusing preview worktree cleanup: invalid Git worktree inventory.');
    const registered = paths.some(worktree => process.platform === 'win32'
      ? worktree!.toLowerCase() === target.toLowerCase()
      : worktree === target);
    if (registered) await this.git(['worktree', 'remove', '--force', target]);
    await rm(target, { recursive: true, force: true });
  }
}
