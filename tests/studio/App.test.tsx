// @vitest-environment jsdom
import '../setup';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App, SlicePanel } from '../../apps/studio/src/App';
import { bridgeVersion, type PreviewCapabilities, type PreviewIdentity } from '../../packages/shared/src/bridge';
import type { SourceIdentity } from '../../packages/shared/src/sourceIdentity';
import type { FeatureSliceArtifact, SliceStatus } from '../../packages/source-analysis/src/types';
import type { PreviewOperation } from '../../packages/preview-runtime/src/previewOperations';
import type { IntegrationFoundation } from '../../packages/integration-plan/src/integrationPlan';
import { ProjectContext, ResizableComparison, projectReadiness } from '../../apps/studio/src/WorkspaceComponents';

const capabilities: PreviewCapabilities = { routeSync: { version: 1, contract: 'catalogue-query-v1' }, fixtureContext: { version: 1, contract: 'product-catalogue-v1', entityType: 'product' }, sourceSelection: { version: 1 } };
const session = (previewId: 'left' | 'right', branch: string, generation = 1) => ({ previewId, branch, generation, sessionId: `${previewId}-session-${generation}`, protocolVersion: bridgeVersion, repositoryPath: 'C:/test/repository', commit: `${branch}-commit`, branchCommit: `${branch}-commit`, packageManager: 'npm' as const, url: `http://127.0.0.1:${previewId === 'left' ? 5001 : 5002}/catalogue`, origin: `http://127.0.0.1:${previewId === 'left' ? 5001 : 5002}`, port: previewId === 'left' ? 5001 : 5002, processId: previewId === 'left' ? 5001 : 5002, worktreePath: `C:/temp/${previewId}`, status: 'running' as const, failure: null });
function response(value: unknown, status = 200) { return Promise.resolve(new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })); }
function emit(frame: HTMLIFrameElement, preview: PreviewIdentity & { origin: string }, type: string, payload?: unknown) { window.dispatchEvent(new MessageEvent('message', { origin: preview.origin, source: frame.contentWindow, data: { version: bridgeVersion, preview, type, payload } })); }
function sourceIdentity(preview: ReturnType<typeof session>, componentName: string): SourceIdentity { return { boundaryId: `${componentName}-definition`, instanceId: `${componentName}-instance`, repositoryRelativePath: `src/${componentName}.tsx`, line: 4, column: 8, componentName, exportName: componentName, branch: preview.branch, previewId: preview.previewId, sessionId: preview.sessionId, generation: preview.generation, confidence: 'exact' }; }
const renderedReceipt = (previewId: 'left' | 'right') => `rendered-${previewId === 'left' ? 'a'.repeat(32) : 'b'.repeat(32)}`;
function artifact(selection: SourceIdentity, status: SliceStatus = 'resolved', analyzed = selection.componentName!): FeatureSliceArtifact {
  return { analysisId: `${selection.previewId === 'left' ? 'a' : 'b'}`.repeat(16), relativePath: '.ums/analysis/result/feature-slice.json', slice: { version: 2, repository: { baseRef: 'main', branchRef: selection.branch, mergeBaseCommit: '1'.repeat(40), branchCommit: '2'.repeat(40) }, selection, status, boundary: { original: selection.componentName!, analyzed, status: analyzed === selection.componentName ? 'selected-boundary-sufficient' : 'expanded-to-integration-boundary', reason: 'Supported integration evidence.' }, changedFiles: [], includedChanges: [{ path: selection.repositoryRelativePath, category: 'selected-definition', symbol: { name: selection.componentName!, kind: 'component', region: { startLine: 4, endLine: 8 } }, branchChangeId: `change-${selection.previewId}`, wholeFile: false, reason: 'Validated visual selection seed.', evidenceEdgeIds: ['edge-1'], confidence: 'exact' }], excludedChanges: [], unresolvedDependencies: [], testFileSlices: [], evidence: [] } };
}
const foundation: IntegrationFoundation = { repositoryId: 'test-repository', branchRef: 'main', commitSha: '1'.repeat(40), commonAncestorCommit: '1'.repeat(40), role: 'base' };
const discovery = {
  repositoryPath: 'C:/test/repository',
  git: { detected: true as const, root: 'C:/test/repository' },
  packageJsonPath: 'C:/test/repository/package.json',
  packageName: 'test-product-workspace',
  packageManager: { name: 'npm' as const, evidence: 'package-lock.json lockfile', lockFiles: ['package-lock.json'] },
  entryPoints: ['src/main.tsx'],
  sourceDirectories: ['src'],
  scripts: { dev: 'vite' },
  dependencies: { production: { react: '19.1.0' }, development: { typescript: '5.8.3', vite: '6.3.5' }, peer: {}, all: { react: '19.1.0', typescript: '5.8.3', vite: '6.3.5' } },
  framework: { kind: 'react-typescript-vite' as const, react: { detected: true as const, version: '19.1.0', evidence: ['react dependency'] }, typescript: { detected: true as const, version: '5.8.3', configFiles: ['tsconfig.json'], evidence: ['typescript dependency'] }, vite: { detected: true as const, version: '6.3.5', configFiles: ['vite.config.ts'], evidence: ['vite dependency'] } }
};
function analysisEvidence(value: FeatureSliceArtifact) { return { artifact: value, foundation, selection: { capabilityId: `analyzed-selection:${value.analysisId}`, capabilityKind: 'whole-feature', sourceBranch: value.slice.repository.branchRef, sourceCommitSha: value.slice.repository.branchCommit, route: '/catalogue', pageId: '/catalogue', targetIds: [value.slice.selection.boundaryId] } }; }
function readyOperation(previewId: 'left' | 'right', branch: string): PreviewOperation {
  const value = session(previewId, branch);
  return { operationId: `${previewId}-operation`, previewId, branch, state: 'ready', requestedAt: '2026-01-01T00:00:00.000Z', startedAt: '2026-01-01T00:00:00.001Z', completedAt: '2026-01-01T00:00:00.002Z', updatedAt: '2026-01-01T00:00:00.002Z', phases: [], result: value, error: null, refusal: null, supersededBy: null };
}
function appFetch(rightComponent = 'ProductQuickView', leftArtifact?: FeatureSliceArtifact) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = String(input);
    if (url === '/api/repository') return response({ repositoryId: foundation.repositoryId, discovery, foundation, branches: ['branch-a', 'branch-b', 'main'], clean: true, sessions: [] });
    if (url === '/api/previews/left' && init?.method === 'POST') return response({ operationId: 'left-operation', previewId: 'left', branch: 'branch-a', state: 'pending', requestedAt: '', coalesced: false }, 202);
    if (url === '/api/previews/right' && init?.method === 'POST') return response({ operationId: 'right-operation', previewId: 'right', branch: 'branch-b', state: 'pending', requestedAt: '', coalesced: false }, 202);
    if (url.endsWith('/left-operation')) return response(readyOperation('left', 'branch-a'));
    if (url.endsWith('/right-operation')) return response(readyOperation('right', 'branch-b'));
    if (url === '/api/previews/left/analysis') return response(analysisEvidence(leftArtifact ?? artifact(sourceIdentity(session('left', 'branch-a'), 'CategorySidebar'))));
    if (url === '/api/previews/right/analysis') return response(analysisEvidence(artifact(sourceIdentity(session('right', 'branch-b'), rightComponent))));
    if (url === '/api/candidate/preflight') { const requested = JSON.parse(String(init?.body)) as { planIdentity: string }; return response({ generationId: 'f'.repeat(16), integrationPlan: { version: 2, identity: requested.planIdentity }, plan: { version: 1, repository: { baseCommit: '1'.repeat(40), candidateBranch: 'combined-result' }, sliceIds: ['a'.repeat(16), 'b'.repeat(16)], operations: [], conflicts: [], unresolved: [], status: 'ready' } }); }
    return response({ error: `Unexpected request: ${url}` }, 500);
  });
}
async function launch() {
  const launchButton = await screen.findByRole('button', { name: /Continue to comparison/i });
  await waitFor(() => expect(launchButton).toBeEnabled(), { timeout: 10_000 });
  fireEvent.click(launchButton);
  return {
    left: await screen.findByTitle('Source A · branch-a live application', {}, { timeout: 5_000 }) as HTMLIFrameElement,
    right: await screen.findByTitle('Source B · branch-b live application', {}, { timeout: 5_000 }) as HTMLIFrameElement
  };
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('uses the precision-instrument tokens and preserves reduced-motion communication', () => {
  const css = readFileSync('apps/studio/src/studio.css', 'utf8');
  for (const token of ['--ink: #111315', '--ivory: #f5f2eb', '--white: #ffffff', '--stone: #d9d4ca', '--light-stone: #ece8df', '--graphite: #686c70', '--signal: #665cf6', '--signal-dark: #574cdb']) expect(css).toContain(token);
  expect(css).toContain('.studio-workspace { min-height: 100vh;');
  expect(css).toContain('.primary-action { color: var(--white); background: var(--ink)');
  expect(css).toContain('.selection-tray { position: sticky;');
  expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  expect(css).toContain('animation-iteration-count: 1 !important');
});

test('renders an explicit analysis refusal in technical evidence', () => {
  render(<SlicePanel artifact={null} status="refused" error="Branch commit mismatch: restart and select again." />);
  expect(screen.getByText('Analysis refused')).toBeVisible();
  expect(screen.getByText(/Branch commit mismatch/)).toBeVisible();
});

test('shows a specific refused-selection reason in the preview and evidence drawer', async () => {
  const left = session('left', 'branch-a');
  const refused = artifact(sourceIdentity(left, 'CategorySidebar'), 'refused');
  refused.slice.unresolvedDependencies.push({
    path: 'src/CategorySidebar.module.css',
    symbol: null,
    reason: 'CSS Module selector is not one simple local class.',
    edge: 'unsupported-css-module-syntax',
    manualNextStep: 'Use a local class selector or choose another feature.',
    ancestorBoundaryMayHelp: false
  });
  appFetch('ProductQuickView', refused);
  render(<App />);
  const frames = await launch();
  emit(frames.left, left, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.left, left, 'boundary-selected', {
    selectionReceipt: renderedReceipt('left'), ancestorSelectionReceipts: []
  });
  const reason = await screen.findByText('CSS Module selector is not one simple local class.');
  const warning = reason.closest('[role="alert"]');
  expect(warning).not.toBeNull();
  expect(within(warning as HTMLElement).getByText('This selection cannot be combined safely.')).toBeVisible();
  expect(within(warning as HTMLElement).getByRole('button', { name: 'Inspect evidence' })).toBeVisible();
  fireEvent.click(within(warning as HTMLElement).getByRole('button', { name: 'Inspect evidence' }));
  const dialog = screen.getByRole('dialog', { name: 'Evidence' });
  expect(within(dialog).getByText('Analysis refused')).toBeVisible();
  expect(within(dialog).getByText('CSS Module selector is not one simple local class.')).toBeVisible();
});

test('renders real discovered repository metadata before comparison', async () => {
  appFetch();
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'test-product-workspace' })).toBeVisible();
  expect(screen.getByText('C:/test/repository')).toBeVisible();
  expect(screen.getByText('Repository ready')).toBeVisible();
  const capabilities = within(screen.getByLabelText('Discovered project capabilities'));
  expect(capabilities.getByText(/React/)).toBeVisible();
  expect(capabilities.getByText(/TypeScript/)).toBeVisible();
  expect(capabilities.getByText(/Vite/)).toBeVisible();
  expect(screen.getByRole('button', { name: /Continue to comparison/ })).toBeVisible();
  expect(screen.getByText(/npm run dev -- --repository/)).toBeInTheDocument();
  const text = document.body.textContent ?? '';
  for (const forbidden of ['Hovered boundary', 'Selected boundary', 'Eligible ancestors', 'Feature slice', 'Merge base', 'Runtime instance', 'Candidate preflight']) expect(text).not.toContain(forbidden);
});

test('explains the zero-source case without suggesting that only one branch is missing', () => {
  const repository = { repositoryId: foundation.repositoryId, discovery, foundation,
    branches: ['main'], clean: true, sessions: [] };
  expect(projectReadiness(repository)).toEqual({ clean: true, sources: 0, ready: false });
  render(<ProjectContext repository={repository} status="ready" onContinue={vi.fn()} />);
  expect(screen.getByText(/Create two local source branches besides the foundation/)).toBeVisible();
  expect(screen.getByRole('button', { name: /Continue to comparison/ })).toBeDisabled();
});

test('blocks onboarding when fewer than two non-foundation source branches are available', () => {
  const repository = { repositoryId: foundation.repositoryId, discovery, foundation,
    branches: ['main', 'branch-a'], clean: true, sessions: [] };
  const continueToCompare = vi.fn();
  expect(projectReadiness(repository)).toEqual({ clean: true, sources: 1, ready: false });
  render(<ProjectContext repository={repository} status="ready" onContinue={continueToCompare} />);
  expect(screen.getByText('Two source branches required')).toBeVisible();
  expect(screen.getByText(/Create a second local source branch/)).toBeVisible();
  expect(screen.getByText(/1 non-foundation branches/)).toBeVisible();
  expect(screen.getByRole('button', { name: /Continue to comparison/ })).toBeDisabled();
  expect(continueToCompare).not.toHaveBeenCalled();
});

test('blocks onboarding for a dirty worktree even when two source branches exist', () => {
  const repository = { repositoryId: foundation.repositoryId, discovery, foundation,
    branches: ['main', 'branch-a', 'branch-b'], clean: false, sessions: [] };
  expect(projectReadiness(repository)).toEqual({ clean: false, sources: 2, ready: false });
  render(<ProjectContext repository={repository} status="ready" onContinue={vi.fn()} />);
  expect(screen.getByText('Working tree has changes')).toBeVisible();
  expect(screen.getByRole('button', { name: /Continue to comparison/ })).toBeDisabled();
});

test('explains local execution risks only in the optional project-switching disclosure', () => {
  const repository = { repositoryId: foundation.repositoryId, discovery, foundation,
    branches: ['main', 'branch-a', 'branch-b'], clean: true, sessions: [] };
  expect(projectReadiness(repository)).toEqual({ clean: true, sources: 2, ready: true });
  render(<ProjectContext repository={repository} status="ready" onContinue={vi.fn()} />);
  expect(screen.getByRole('button', { name: /Continue to comparison/ })).toBeEnabled();
  expect(screen.getByText(/Use only a local React/)).toBeInTheDocument();
  expect(screen.getByText(/package-manager installs and lifecycle scripts/)).toBeInTheDocument();
});

test('launches through acknowledged operations and keeps both runtime identities isolated', async () => {
  appFetch();
  render(<App />);
  const frames = await launch();
  emit(frames.left, session('left', 'branch-a'), 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.right, session('right', 'branch-b'), 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  expect(await screen.findByText('Two running versions')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Choose the parts worth keeping.' })).toBeVisible();
  expect(screen.getByText('Foundation')).toBeVisible();
  expect(screen.getByText('Source versions')).toBeVisible();
  expect(screen.getAllByText('branch-a').length).toBeGreaterThan(0);
  expect(screen.getAllByText('branch-b').length).toBeGreaterThan(0);
  expect(screen.queryByRole('combobox', { name: /source/i })).not.toBeInTheDocument();
  expect(document.querySelector('.studio-workspace')).not.toHaveTextContent('Version A');
  expect(document.querySelector('.studio-workspace')).not.toHaveTextContent('Version B');
  expect(frames.left).toHaveAttribute('src', session('left', 'branch-a').url);
  expect(frames.right).toHaveAttribute('src', session('right', 'branch-b').url);
  fireEvent.change(screen.getByLabelText('Preview size'), { target: { value: 'mobile' } });
  expect(frames.left.parentElement).toHaveStyle({ maxWidth: '390px' });
  expect(frames.right.parentElement).toHaveStyle({ maxWidth: '390px' });
  expect(frames.left).not.toHaveAttribute('style');
  expect(frames.right).not.toHaveAttribute('style');
});

test('enters and exits selection mode with the real global control', async () => {
  appFetch();
  render(<App />);
  const frames = await launch();
  const left = session('left', 'branch-a');
  const right = session('right', 'branch-b');
  emit(frames.left, left, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.right, right, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  fireEvent.click(await screen.findByRole('button', { name: 'Select parts' }));
  emit(frames.left, left, 'selection-mode-enabled');
  emit(frames.right, right, 'selection-mode-enabled');
  expect(screen.getByRole('button', { name: /Selecting · Esc to finish/ })).toBeVisible();
  fireEvent.keyDown(window, { key: 'Escape' });
  emit(frames.left, left, 'selection-mode-disabled');
  emit(frames.right, right, 'selection-mode-disabled');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Select parts' })).toBeVisible());
});

test('updates comparison separator aria value after keyboard resizing without replacing previews', () => {
  render(<ResizableComparison layout="both" left={<iframe title="left preview" />} right={<iframe title="right preview" />} />);
  const separator = screen.getByRole('separator', { name: 'Resize source previews' });
  const leftFrame = screen.getByTitle('left preview');
  expect(separator).toHaveAttribute('aria-valuenow', '50');
  separator.focus();
  fireEvent.keyDown(separator, { key: 'ArrowRight' });
  expect(separator).toHaveAttribute('aria-valuenow', '53');
  expect(document.querySelector('.preview-comparison')).toHaveStyle({ '--left-pane': '53%' });
  fireEvent.keyDown(separator, { key: 'Home' });
  expect(separator).toHaveAttribute('aria-valuenow', '28');
  fireEvent.keyDown(separator, { key: 'End' });
  expect(separator).toHaveAttribute('aria-valuenow', '72');
  expect(document.querySelector('.preview-comparison')).toHaveStyle({ '--left-pane': '72%' });
  expect(screen.getByTitle('left preview')).toBe(leftFrame);
});

test('automatically resolves visual selections into the tray and real combine action', async () => {
  const fetchMock = appFetch();
  render(<App />);
  const frames = await launch();
  const left = session('left', 'branch-a');
  const right = session('right', 'branch-b');
  emit(frames.left, left, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.right, right, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.left, left, 'boundary-selected', { selectionReceipt: renderedReceipt('left'), ancestorSelectionReceipts: [] });
  emit(frames.right, right, 'boundary-selected', { selectionReceipt: renderedReceipt('right'), ancestorSelectionReceipts: [] });
  expect((await screen.findAllByText('Category Sidebar')).length).toBeGreaterThanOrEqual(2);
  expect((await screen.findAllByText('Product Quick View')).length).toBeGreaterThanOrEqual(2);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Create combined branch' })).toBeEnabled());
  expect(screen.getByText('2 selected')).toBeVisible();
  expect(screen.getByText('Source preflight passed; verification and visual review still remain.')).toBeVisible();
  const causality = screen.getByRole('list', { name: 'Selection to verification progress' });
  for (const label of ['Selected', 'Source', 'Slice']) expect(within(causality).getByText(label).closest('li')).toHaveClass('causal-complete');
  expect(fetchMock.mock.calls.filter(call => String(call[0]).endsWith('/analysis'))).toHaveLength(2);
  for (const call of fetchMock.mock.calls.filter(call => String(call[0]).endsWith('/analysis'))) {
    const analysisBody = JSON.parse(String(call[1]?.body));
    expect(analysisBody).toEqual({ selectionReceipt: expect.stringMatching(/^rendered-[A-Za-z0-9_-]{32}$/) });
    expect(JSON.stringify(analysisBody)).not.toMatch(/repositoryRelativePath|componentName|SourceIdentity|\.tsx/);
  }
  const preflightBody = JSON.parse(String(fetchMock.mock.calls.find(call => String(call[0]) === '/api/candidate/preflight')?.[1]?.body));
  expect(preflightBody).toEqual({ plan: expect.objectContaining({ version: 2, foundation, selections: expect.any(Array) }), planIdentity: expect.stringMatching(/^plan-v2-/) });
  expect(preflightBody).not.toHaveProperty('artifacts');
});

test('opens exact evidence from a real selection and closes it with Escape', async () => {
  appFetch();
  render(<App />);
  const frames = await launch();
  const left = session('left', 'branch-a');
  emit(frames.left, left, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.left, left, 'boundary-selected', { selectionReceipt: renderedReceipt('left'), ancestorSelectionReceipts: [] });
  await screen.findAllByText('Category Sidebar');
  fireEvent.click(screen.getAllByRole('button', { name: 'Evidence' })[0]);
  const dialog = screen.getByRole('dialog', { name: 'Evidence' });
  expect(within(dialog).getByText('src/CategorySidebar.tsx:4:8')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Close evidence drawer' })).toHaveFocus();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('returns to project context without duplicating active previews and resumes predictably', async () => {
  const fetchMock = appFetch();
  render(<App />);
  await launch();
  fireEvent.click(await screen.findByRole('button', { name: 'Return to project context' }));
  expect(screen.getByRole('button', { name: /Continue to comparison/ })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Continue to comparison/ }));
  expect(await screen.findByRole('heading', { name: 'Choose the parts worth keeping.' })).toBeVisible();
  expect(fetchMock.mock.calls.filter(call => String(call[0]) === '/api/previews/left')).toHaveLength(1);
  expect(fetchMock.mock.calls.filter(call => String(call[0]) === '/api/previews/right')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Return to project context' }));
  expect(screen.getByRole('button', { name: /Continue to comparison/ })).toBeVisible();
});

test('does not use a fixture-specific component allowlist before engine preflight', async () => {
  const fetchMock = appFetch('InventorySummary');
  render(<App />);
  const frames = await launch();
  const left = session('left', 'branch-a');
  const right = session('right', 'branch-b');
  emit(frames.left, left, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.right, right, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.left, left, 'boundary-selected', { selectionReceipt: renderedReceipt('left'), ancestorSelectionReceipts: [] });
  emit(frames.right, right, 'boundary-selected', { selectionReceipt: renderedReceipt('right'), ancestorSelectionReceipts: [] });
  expect((await screen.findAllByText('Inventory Summary')).length).toBeGreaterThan(0);
  await waitFor(() => expect(fetchMock.mock.calls.filter(call => String(call[0]) === '/api/candidate/preflight')).toHaveLength(1));
});

test('rejects a late analysis response after a newer visual selection in the same preview', async () => {
  const fallback = appFetch().getMockImplementation()!;
  let finishOldAnalysis: ((value: Response) => void) | undefined;
  let analysisCalls = 0;
  const fetchMock = vi.mocked(globalThis.fetch);
  fetchMock.mockImplementation((input, init) => {
    if (String(input) === '/api/previews/left/analysis') {
      analysisCalls++;
      if (analysisCalls === 1) return new Promise<Response>(resolve => { finishOldAnalysis = resolve; });
      return response(analysisEvidence(artifact(sourceIdentity(session('left', 'branch-a'), 'InventorySummary'))));
    }
    return fallback(input, init);
  });
  render(<App />);
  const frames = await launch();
  const left = session('left', 'branch-a');
  emit(frames.left, left, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.left, left, 'boundary-selected', { selectionReceipt: renderedReceipt('left'), ancestorSelectionReceipts: [] });
  await waitFor(() => expect(analysisCalls).toBe(1));
  emit(frames.left, left, 'boundary-selected', { selectionReceipt: 'rendered-' + 'c'.repeat(32), ancestorSelectionReceipts: [] });
  expect((await screen.findAllByText('Inventory Summary')).length).toBeGreaterThan(0);
  await act(async () => {
    finishOldAnalysis?.(new Response(JSON.stringify(analysisEvidence(artifact(sourceIdentity(left, 'CategorySidebar')))), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  });
  expect(fetchMock.mock.calls.filter(call => String(call[0]) === '/api/previews/left/analysis')).toHaveLength(2);
  expect(screen.queryByText('Category Sidebar')).not.toBeInTheDocument();
  expect(screen.getByText('1 selected')).toBeVisible();
});

test('clearing an in-flight visual selection invalidates its late analysis', async () => {
  const fallback = appFetch().getMockImplementation()!;
  let finishAnalysis: ((value: Response) => void) | undefined;
  vi.mocked(globalThis.fetch).mockImplementation((input, init) => {
    if (String(input) === '/api/previews/left/analysis') return new Promise<Response>(resolve => { finishAnalysis = resolve; });
    return fallback(input, init);
  });
  render(<App />);
  const frames = await launch();
  const left = session('left', 'branch-a');
  emit(frames.left, left, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.left, left, 'boundary-selected', { selectionReceipt: renderedReceipt('left'), ancestorSelectionReceipts: [] });
  await waitFor(() => expect(finishAnalysis).toBeDefined());
  emit(frames.left, left, 'selection-cleared', { reason: 'Selection cleared.' });
  await act(async () => {
    finishAnalysis?.(new Response(JSON.stringify(analysisEvidence(artifact(sourceIdentity(left, 'CategorySidebar')))), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  });
  expect(screen.getByText('0 selected')).toBeVisible();
  expect(screen.queryByText('Category Sidebar')).not.toBeInTheDocument();
  expect(vi.mocked(globalThis.fetch).mock.calls.some(call => String(call[0]) === '/api/candidate/preflight')).toBe(false);
});

test.each(['keep selecting', 'exit before ready'] as const)('syncs selection intent to a late preview: %s', async action => {
  appFetch();
  render(<App />);
  const { left, right } = await launch();
  const leftSession = session('left', 'branch-a');
  const rightSession = session('right', 'branch-b');
  const leftCommands = vi.spyOn(left.contentWindow!, 'postMessage');
  const rightCommands = vi.spyOn(right.contentWindow!, 'postMessage');
  const context = { route: '/catalogue', entity: null };
  emit(left, leftSession, 'preview-ready', { capabilities, context });
  const select = screen.getByRole('button', { name: 'Select parts' });
  await waitFor(() => expect(select).toBeEnabled());

  fireEvent.click(select);
  expect(leftCommands).toHaveBeenCalledWith(expect.objectContaining({ type: 'enable-selection' }), leftSession.origin);
  expect(rightCommands).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'enable-selection' }), rightSession.origin);
  if (action === 'exit before ready') fireEvent.click(screen.getByRole('button', { name: /Selecting/ }));

  await act(async () => emit(right, rightSession, 'preview-ready', { capabilities, context }));
  if (action === 'keep selecting') {
    expect(rightCommands).toHaveBeenCalledWith(expect.objectContaining({ type: 'enable-selection' }), rightSession.origin);
  } else {
    expect(rightCommands).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'enable-selection' }), rightSession.origin);
  }
});

test('waits for cleanup before opening a fresh comparison and drops the previous selection mode', async () => {
  const fetchMock = appFetch();
  const fallback = fetchMock.getMockImplementation()!;
  let finishCleanup: ((value: Response) => void) | undefined;
  fetchMock.mockImplementation((input, init) => {
    if (String(input) === '/api/preview' && init?.method === 'DELETE') {
      return new Promise(resolve => { finishCleanup = resolve; });
    }
    return fallback(input, init);
  });
  render(<App />);
  const frames = await launch();
  emit(frames.left, session('left', 'branch-a'), 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  const select = screen.getByRole('button', { name: 'Select parts' });
  await waitFor(() => expect(select).toBeEnabled());
  fireEvent.click(select);
  expect(screen.getByRole('button', { name: /Selecting/ })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Stop previews' }));
  const continueButton = screen.getByRole('button', { name: /Continue to comparison/ });
  expect(screen.getByRole('status')).toHaveTextContent('Stopping previews');
  expect(continueButton).toBeDisabled();
  fireEvent.click(continueButton);
  const starts = () => fetchMock.mock.calls.filter(([url, init]) => String(url).startsWith('/api/previews/') && init?.method === 'POST');
  expect(starts()).toHaveLength(2);

  await act(async () => finishCleanup?.(await response({ stopped: true })));
  expect(continueButton).toBeEnabled();
  await launch();
  expect(starts()).toHaveLength(4);
  expect(screen.getByRole('button', { name: 'Select parts' })).toBeVisible();
});

test('keeps reopening blocked after a cleanup error until a retry succeeds', async () => {
  const fetchMock = appFetch();
  const fallback = fetchMock.getMockImplementation()!;
  let cleanups = 0;
  let finishRetry: ((value: Response) => void) | undefined;
  fetchMock.mockImplementation((input, init) => {
    if (String(input) === '/api/preview' && init?.method === 'DELETE') {
      if (++cleanups === 1) return response({ error: 'Cleanup is unavailable.' }, 500);
      return new Promise(resolve => { finishRetry = resolve; });
    }
    return fallback(input, init);
  });
  render(<App />);
  await launch();

  fireEvent.click(screen.getByRole('button', { name: 'Stop previews' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not confirm previews stopped');
  const continueButton = screen.getByRole('button', { name: /Continue to comparison/ });
  expect(continueButton).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Retry stopping previews' }));
  expect(cleanups).toBe(2);
  expect(screen.queryByRole('button', { name: 'Retry stopping previews' })).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Stopping previews');
  expect(continueButton).toBeDisabled();
  await act(async () => finishRetry?.(await response({ stopped: true })));

  expect(continueButton).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a late preview acknowledgement cannot replace the newer restarted operation', async () => {
  const fallback = appFetch().getMockImplementation()!;
  let finishOldLaunch: ((value: Response) => void) | undefined;
  let leftStarts = 0;
  const fetchMock = vi.mocked(globalThis.fetch);
  fetchMock.mockImplementation((input, init) => {
    if (String(input) === '/api/previews/left' && init?.method === 'POST') {
      leftStarts++;
      if (leftStarts === 1) return new Promise<Response>(resolve => { finishOldLaunch = resolve; });
      return response({ operationId: 'left-operation', previewId: 'left', branch: 'branch-a', state: 'pending', requestedAt: '', coalesced: false }, 202);
    }
    return fallback(input, init);
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /Continue to comparison/i }));
  await waitFor(() => expect(leftStarts).toBe(1));
  expect(screen.getByRole('heading', { name: 'Choose the parts worth keeping.' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Open command menu' }));
  fireEvent.click(screen.getByRole('button', { name: 'Restart Source A preview' }));
  await waitFor(() => expect(leftStarts).toBe(2));
  await act(async () => {
    finishOldLaunch?.(new Response(JSON.stringify({ operationId: 'obsolete-operation', previewId: 'left', branch: 'branch-a', state: 'pending', requestedAt: '', coalesced: false }), { status: 202, headers: { 'Content-Type': 'application/json' } }));
  });
  await waitFor(() => expect(screen.getByTitle('Source A · branch-a live application')).toHaveAttribute('src', session('left', 'branch-a').url));
  expect(fetchMock.mock.calls.some(call => String(call[0]) === '/api/preview-operations/obsolete-operation')).toBe(false);
  expect(screen.queryByText(/obsolete-operation/)).not.toBeInTheDocument();
});

test('opens a contextual real-action command menu with Ctrl+K', async () => {
  appFetch();
  render(<App />);
  await launch();
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  const dialog = screen.getByRole('dialog', { name: 'Command menu' });
  expect(within(dialog).getByRole('button', { name: /Select parts/ })).toBeVisible();
  expect(within(dialog).getByRole('button', { name: /Restart Source A preview/ })).toBeVisible();
  expect(within(dialog).queryByText(/checkout|commit history|open terminal/i)).not.toBeInTheDocument();
});

test('keeps keyboard focus in the command menu and restores it on Escape', async () => {
  appFetch();
  render(<App />);
  await launch();
  const opener = screen.getByRole('button', { name: 'Open command menu' });
  opener.focus();
  fireEvent.keyDown(opener, { key: 'k', metaKey: true });
  const dialog = screen.getByRole('dialog', { name: 'Command menu' });
  const actions = within(dialog).getAllByRole('button');
  expect(actions[0]).toHaveFocus();
  expect(fireEvent.keyDown(actions[0], { key: 'Tab', shiftKey: true })).toBe(false);
  expect(actions.at(-1)).toHaveFocus();
  expect(fireEvent.keyDown(actions.at(-1)!, { key: 'Tab' })).toBe(false);
  expect(actions[0]).toHaveFocus();
  fireEvent.keyDown(actions[0], { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Command menu' })).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

test('does not consume or queue the command shortcut before the workspace opens', async () => {
  appFetch();
  render(<App />);
  await screen.findByRole('heading', { name: 'test-product-workspace' });
  expect(fireEvent.keyDown(window, { key: 'k', ctrlKey: true })).toBe(true);
  await launch();
  expect(screen.queryByRole('dialog', { name: 'Command menu' })).not.toBeInTheDocument();
});

test.each(['live opener', 'no focused opener', 'removed opener'] as const)('hands off the command menu to Evidence from %s', async (from) => {
  appFetch();
  render(<App />);
  const frames = await launch();
  const opener = screen.getByRole('button', { name: 'Open command menu' });
  const temporaryOpener = document.createElement('button');
  if (from === 'removed opener') document.body.append(temporaryOpener);
  const shortcutTarget = from === 'live opener' ? opener : from === 'removed opener' ? temporaryOpener : document.body;
  try {
    shortcutTarget.focus();
    expect(shortcutTarget).toHaveFocus();
    fireEvent.keyDown(shortcutTarget, { key: 'k', ctrlKey: true });
    const menu = screen.getByRole('dialog', { name: 'Command menu' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Toggle evidence' }));
    expect(menu).not.toBeInTheDocument();
    const drawer = within(screen.getByRole('dialog', { name: 'Evidence' }));
    const drawerClose = drawer.getByRole('button', { name: 'Close evidence drawer' });
    expect(drawerClose).toHaveFocus();
    temporaryOpener.remove();

    const tab = drawer.getByRole('tab', { name: 'Dependencies' });
    tab.focus();
    emit(frames.left, session('left', 'branch-a'), 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
    expect(tab).toHaveFocus();
    if (from === 'removed opener') fireEvent.click(drawerClose);
    else fireEvent.keyDown(tab, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Evidence' })).not.toBeInTheDocument();
    const returnTarget = from === 'live opener' ? opener : screen.getAllByRole('button', { name: 'Evidence' })[0];
    expect(returnTarget).toHaveFocus();
  } finally {
    temporaryOpener.remove();
  }
});

test('dismisses only the top workspace overlay per Escape and restores focus in order', async () => {
  appFetch();
  render(<App />);
  const frames = await launch();
  const left = session('left', 'branch-a');
  const right = session('right', 'branch-b');
  emit(frames.left, left, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  emit(frames.right, right, 'preview-ready', { capabilities, context: { route: '/catalogue', entity: null } });
  fireEvent.click(await screen.findByRole('button', { name: 'Select parts' }));
  emit(frames.left, left, 'selection-mode-enabled');
  emit(frames.right, right, 'selection-mode-enabled');
  const selecting = screen.getByRole('button', { name: /Selecting · Esc to finish/ });
  const opener = screen.getAllByRole('button', { name: 'Evidence' })[0]!;
  opener.focus();
  fireEvent.click(opener);
  const drawer = screen.getByRole('dialog', { name: 'Evidence' });
  const dependencyTab = within(drawer).getByRole('tab', { name: 'Dependencies' });
  dependencyTab.focus();
  fireEvent.keyDown(dependencyTab, { key: 'k', ctrlKey: true });
  const menu = screen.getByRole('dialog', { name: 'Command menu' });
  const firstAction = within(menu).getAllByRole('button')[0]!;
  expect(firstAction).toHaveFocus();

  fireEvent.keyDown(firstAction, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Command menu' })).not.toBeInTheDocument();
  expect(drawer).toBeInTheDocument();
  expect(dependencyTab).toHaveFocus();
  expect(selecting).toBeVisible();

  fireEvent.keyDown(dependencyTab, { key: 'Escape' });
  expect(drawer).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
  expect(selecting).toBeVisible();

  fireEvent.keyDown(opener, { key: 'Escape' });
  emit(frames.left, left, 'selection-mode-disabled');
  emit(frames.right, right, 'selection-mode-disabled');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Select parts' })).toBeVisible());
});
