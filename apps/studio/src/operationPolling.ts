import type { PreviewOperation } from '../../../packages/preview-runtime/src/previewOperations';

const terminalStates = new Set<PreviewOperation['state']>(['ready', 'failed', 'cancelled', 'superseded']);

const validStates = new Set<string>(['pending', 'running', 'ready', 'failed', 'cancelled', 'superseded']);

function requirePreviewOperation(value: unknown, requestedOperationId: string): PreviewOperation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid preview operation response.');
  }
  const candidate = value as Partial<PreviewOperation>;
  if (typeof candidate.operationId !== 'string' ||
      typeof candidate.previewId !== 'string' || !candidate.previewId ||
      typeof candidate.branch !== 'string' || !candidate.branch ||
      typeof candidate.state !== 'string' || !validStates.has(candidate.state)) {
    throw new Error('Invalid preview operation response.');
  }
  if (candidate.operationId !== requestedOperationId) {
    throw new Error('Preview operation response does not match the requested operation.');
  }
  return candidate as PreviewOperation;
}

export interface PollPreviewOperationOptions {
  signal: AbortSignal;
  onUpdate: (operation: PreviewOperation) => void;
  fetcher?: typeof fetch;
  initialDelayMs?: number;
  maximumDelayMs?: number;
  timeoutMs?: number;
}

/** Bind an abort listener only for the active delay; remove it after settlement. */
function waitForNextPoll(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const aborted = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', aborted);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', aborted);
      resolve();
    }, delayMs);
    signal.addEventListener('abort', aborted, { once: true });
  });
}

export async function pollPreviewOperation(operationId: string, options: PollPreviewOperationOptions) {
  const fetcher = options.fetcher ?? fetch;
  const started = Date.now();
  let delayMs = options.initialDelayMs ?? 120;
  const maximumDelayMs = options.maximumDelayMs ?? 800;
  const timeoutMs = options.timeoutMs ?? 120_000;

  while (!options.signal.aborted) {
    if (Date.now() - started > timeoutMs) throw new Error('Preview preparation timed out before reaching a terminal state.');
    const response = await fetcher(`/api/preview-operations/${operationId}`, { signal: options.signal });
    const value: unknown = await response.json();
    if (options.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (!response.ok) {
      const message = value && typeof value === 'object' && 'error' in value && typeof value.error === 'string'
        ? value.error : response.statusText;
      throw new Error(message);
    }
    const operation = requirePreviewOperation(value, operationId);
    options.onUpdate(operation);
    if (options.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (terminalStates.has(operation.state)) return operation;
    await waitForNextPoll(delayMs, options.signal);
    delayMs = Math.min(maximumDelayMs, Math.ceil(delayMs * 1.55));
  }
  throw new DOMException('Aborted', 'AbortError');
}
