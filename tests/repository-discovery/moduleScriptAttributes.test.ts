import { afterEach, expect, test } from 'vitest';
import { discoverRepository } from '../../packages/repository-controller/src/repositoryDiscovery';
import { cleanupRepositories, createRepository } from '../source-analysis/testRepository';

afterEach(cleanupRepositories);

function repository(indexHtml: string) {
  return createRepository({
    'package.json': JSON.stringify({
      name: 'module-script-discovery',
      scripts: { dev: 'vite' },
      dependencies: { react: '19.1.0' },
      devDependencies: { typescript: '5.8.3', vite: '6.3.5' }
    }) + '\n',
    'tsconfig.json': '{}\n',
    'vite.config.ts': 'export default {};\n',
    'index.html': indexHtml,
    // No createRoot marker: only a genuine script src/type pair may authorize an entry.
    'src/main.tsx': 'export function Standalone(){return <div>Not bootstrapped</div>}\n'
  });
}

test.each([
  ['data-src', '<script type="module" data-src="/src/main.tsx"></script>'],
  ['data-type', '<script data-type="module" src="/src/main.tsx"></script>'],
  ['test-src', '<script type="module" test-src="/src/main.tsx"></script>']
])('does not mistake %s for the module script attribute', async (_label, html) => {
  const root = repository(html);
  await expect(discoverRepository(root)).rejects.toMatchObject({
    code: 'unsupported-repository',
    missing: expect.arrayContaining(['a static Vite module entry point or React DOM bootstrap'])
  });
});

test('discovers an actual src and type attribute irrespective of their order', async () => {
  for (const html of [
    '<script type="module" src="/src/main.tsx"></script>',
    '<script src="/src/main.tsx" type="module"></script>',
    '<script\n type="module"\n src="/src/main.tsx"></script>'
  ]) {
    const root = repository(html);
    const found = await discoverRepository(root);
    expect(found.entryPoints).toEqual(['src/main.tsx']);
    expect(found.sourceDirectories).toEqual(['src']);
  }
});
