import { afterEach, expect, test } from 'vitest';
import { discoverRepository } from '../../packages/repository-controller/src/repositoryDiscovery';
import { cleanupRepositories, createRepository } from '../source-analysis/testRepository';

afterEach(cleanupRepositories);

test.each([
  ['leading space', ' leading.tsx'],
  ['leading tab', '\tleading.tsx']
])('preserves a %s in an exact NUL-delimited tracked source filename', async (_label, unusualName) => {
  const root = createRepository({
    'package.json': JSON.stringify({
      name: 'whitespace-source-discovery',
      scripts: { dev: 'vite' },
      dependencies: { react: '19.1.0' },
      devDependencies: { typescript: '5.8.3', vite: '6.3.5' }
    }) + '\n',
    'tsconfig.json': '{}\n',
    'vite.config.ts': 'export default {};\n',
    'src/main.tsx': "import { createRoot } from 'react-dom/client';\ncreateRoot(document.getElementById('root')!).render(<main />);\n",
    [unusualName]: 'export function Extra(){return <span>Other source</span>}\n'
  });
  const repository = await discoverRepository(root);
  expect(repository.packageName).toBe('whitespace-source-discovery');
  expect(repository.entryPoints).toEqual(['src/main.tsx']);
  expect(repository.framework.typescript.evidence).toContain('3 TypeScript source files');
  expect(repository.sourceDirectories).toEqual(['src']);
});
