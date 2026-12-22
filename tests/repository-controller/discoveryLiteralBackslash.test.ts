import { afterEach, expect, test } from 'vitest';
import { discoverRepository } from '../../packages/repository-controller/src/repositoryDiscovery';
import { cleanupRepositories, createRepository } from '../source-analysis/testRepository';

afterEach(cleanupRepositories);

// Git -z emits forward slashes between directories; on POSIX a backslash
// inside one filename is ordinary data, not a directory separator.
test.skipIf(process.platform === 'win32')('preserves a literal backslash in tracked Git source filenames', async () => {
  for (const unusualName of ['feature\\edge.tsx', 'src/feature\\edge.tsx']) {
    const root = createRepository({
      'package.json': JSON.stringify({
        name: 'backslash-filename-discovery',
        scripts: { dev: 'vite' },
        dependencies: { react: '19.1.0' },
        devDependencies: { typescript: '5.8.3', vite: '6.3.5' }
      }) + '\\n',
      'tsconfig.json': '{}\\n',
      'vite.config.ts': 'export default {};\\n',
      'src/main.tsx': "import { createRoot } from 'react-dom/client';\\ncreateRoot(document.getElementById('root')!).render(<main />);\\n",
      [unusualName]: 'export function Extra(){return <aside>Other source</aside>}\\n'
    });
    const discovered = await discoverRepository(root);
    expect(discovered.packageName).toBe('backslash-filename-discovery');
    expect(discovered.entryPoints).toEqual(['src/main.tsx']);
    expect(discovered.sourceDirectories).toEqual(['src']);
    expect(discovered.framework.typescript.evidence).toContain('3 TypeScript source files');
  }
});
