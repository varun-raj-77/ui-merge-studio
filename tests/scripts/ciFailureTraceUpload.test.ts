import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const workflow = readFileSync(resolve(process.cwd(), '.github/workflows/verify.yml'), 'utf8');

describe('bounded Chromium failure diagnostics in standard CI', () => {
  const namedStep = '      - name: Upload bounded Chromium failure evidence\n';
  const diagnosticStep = workflow.split(namedStep)[1]?.split('\n      - name:')[0];

  test('keeps GitHub verification read-only and runs only the controlled browser suites', () => {
    expect(workflow).toContain('permissions:\n  contents: read');
    expect(workflow).toContain('persist-credentials: false');
    expect(workflow).toContain('tests/e2e/showcase-evidence.spec.ts');
    expect(workflow).not.toContain('tests/e2e/external-vite-falsification.spec.ts');
  });

  test('uploads only failure traces and error context after a genuine failed CI step', () => {
    expect(diagnosticStep).toBeDefined();
    expect(diagnosticStep).toContain('if: failure()');
    expect(diagnosticStep).toContain('uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9');
    expect(diagnosticStep).toContain('ui-merge-studio/test-results/**/trace.zip');
    expect(diagnosticStep).toContain('ui-merge-studio/test-results/**/error-context.md');
    expect(diagnosticStep).toContain('if-no-files-found: ignore');
    expect(diagnosticStep).toContain('retention-days: 7');
    expect(diagnosticStep).not.toContain('ui-merge-studio/test-results/\n');
    expect(diagnosticStep).not.toContain('ui-merge-studio/.ums');
  });
});
