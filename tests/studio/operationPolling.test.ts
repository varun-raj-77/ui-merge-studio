import { describe, expect, test, vi } from 'vitest';
import type { PreviewOperation } from '../../packages/preview-runtime/src/previewOperations';
import { pollPreviewOperation } from '../../apps/studio/src/operationPolling';

function operation(state: PreviewOperation['state']): PreviewOperation {
  return {
    operationId: 'operation-1',
    previewId: 'left',
    branch: 'branch-a',
    state,
    requestedAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
    updatedAt: new Date().toISOString(),
    phases: [],
    result: null,
    error: null,
    refusal: null,
    supersededBy: null
  };
}
function response(value: unknown, status = 200) { return Promise.resolve(new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })); }

describe('preview operation polling', () => {
  test('uses one bounded non-overlapping request at a time and stops at ready', async () => {
    let concurrent = 0;
    let maximumConcurrent = 0;
    const states: PreviewOperation['state'][] = ['pending', 'running', 'ready'];
    const fetcher = vi.fn(async () => {
      concurrent++;
      maximumConcurrent = Math.max(maximumConcurrent, concurrent);
      await new Promise(resolve => setTimeout(resolve, 2));
      const value = operation(states.shift()!);
      concurrent--;
      return response(value);
    }) as unknown as typeof fetch;
    const updates: string[] = [];
    const result = await pollPreviewOperation('operation-1', { signal: new AbortController().signal, onUpdate: value => updates.push(value.state), fetcher, initialDelayMs: 1, maximumDelayMs: 2 });
    expect(result.state).toBe('ready');
    expect(updates).toEqual(['pending', 'running', 'ready']);
    expect(maximumConcurrent).toBe(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  test('aborts promptly without scheduling another request', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn(() => response(operation('running'))) as unknown as typeof fetch;
    const promise = pollPreviewOperation('operation-1', {
      signal: controller.signal,
      onUpdate: () => controller.abort(),
      fetcher,
      initialDelayMs: 1
    });
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  test.each(['failed', 'cancelled', 'superseded'] as const)('stops on %s', async state => {
    const fetcher = vi.fn(() => response(operation(state))) as unknown as typeof fetch;
    expect((await pollPreviewOperation('operation-1', { signal: new AbortController().signal, onUpdate: () => undefined, fetcher })).state).toBe(state);
    expect(fetcher).toHaveBeenCalledOnce();
  });
  test('removes each temporary abort listener after a successful polling delay', async () => {
    const controller = new AbortController();
    const added = vi.spyOn(controller.signal, 'addEventListener');
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    const states: PreviewOperation['state'][] = ['pending', 'running', 'ready'];
    const fetcher = vi.fn(() => response(operation(states.shift()!))) as unknown as typeof fetch;
    const result = await pollPreviewOperation('operation-1', {
      signal: controller.signal, fetcher, onUpdate: () => undefined,
      initialDelayMs: 1, maximumDelayMs: 1
    });
    expect(result.state).toBe('ready');
    const count = (calls: unknown[][]) => calls.filter(call => call[0] === 'abort').length;
    expect(count(added.mock.calls)).toBe(2);
    expect(count(removed.mock.calls)).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  test('drops a completed HTTP response after cancellation before JSON evidence is delivered', async () => {
    const controller = new AbortController();
    const updates = vi.fn();
    const fetcher = vi.fn(async () => ({
      ok: true,
      statusText: 'OK',
      json: async () => {
        controller.abort();
        return operation('ready');
      }
    } as Response)) as unknown as typeof fetch;
    await expect(pollPreviewOperation('operation-1', {
      signal: controller.signal, fetcher, onUpdate: updates
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect(updates).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  test('does not accept a terminal operation after its update callback cancels the preview', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn(() => response(operation('ready'))) as unknown as typeof fetch;
    await expect(pollPreviewOperation('operation-1', {
      signal: controller.signal, fetcher, onUpdate: () => controller.abort()
    })).rejects.toMatchObject({ name: 'AbortError' });
  });

  test('cleans the delay listener when cancellation interrupts a pending retry', async () => {
    const controller = new AbortController();
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    const fetcher = vi.fn(() => response(operation('running'))) as unknown as typeof fetch;
    const promise = pollPreviewOperation('operation-1', {
      signal: controller.signal,
      fetcher,
      onUpdate: () => setTimeout(() => controller.abort(), 1),
      initialDelayMs: 100
    });
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(removed.mock.calls.filter(call => call[0] === 'abort')).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  test('refuses a ready response for another operation rather than publishing or accepting it', async () => {
    const fetcher = vi.fn(() => response({ ...operation('ready'), operationId: 'other-operation' })) as unknown as typeof fetch;
    const updates = vi.fn();
    await expect(pollPreviewOperation('operation-1', {
      signal: new AbortController().signal, fetcher, onUpdate: updates
    })).rejects.toThrow('Preview operation response does not match the requested operation.');
    expect(updates).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  test.each([
    ['unknown state', { ...operation('ready'), state: 'completed' }],
    ['missing operation ID', { state: 'ready', previewId: 'left', branch: 'branch-a' }],
    ['missing branch', { ...operation('ready'), branch: null }],
    ['non-object JSON', null]
  ])('refuses malformed preview operation responses: %s', async (_description, payload) => {
    const fetcher = vi.fn(() => response(payload)) as unknown as typeof fetch;
    const updates = vi.fn();
    await expect(pollPreviewOperation('operation-1', {
      signal: new AbortController().signal, fetcher, onUpdate: updates
    })).rejects.toThrow('Invalid preview operation response.');
    expect(updates).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  test('does not publish a server refusal as a valid preview operation update', async () => {
    const fetcher = vi.fn(() => response({ error: 'Unknown preview operation ID.' }, 404)) as unknown as typeof fetch;
    const updates = vi.fn();
    await expect(pollPreviewOperation('unknown-operation', {
      signal: new AbortController().signal, fetcher, onUpdate: updates
    })).rejects.toThrow('Unknown preview operation ID.');
    expect(updates).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledOnce();
  });

});
