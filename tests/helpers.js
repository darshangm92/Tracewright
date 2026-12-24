// Test helpers: golden files and a shared sample suite.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const goldenDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden');

/**
 * Compare with tests/golden/<name>. UPDATE_GOLDEN=1 (npm run test:update-golden) rewrites the file.
 * A missing golden file fails the test after writing it, so new goldens are always reviewed.
 */
export function golden(name, actual) {
  mkdirSync(goldenDir, { recursive: true });
  const file = path.join(goldenDir, name);
  if (process.env.UPDATE_GOLDEN === '1') { writeFileSync(file, actual); return; }
  if (!existsSync(file)) {
    writeFileSync(file, actual);
    assert.fail(`Golden file ${name} did not exist and was written. Review it, then run the tests again.`);
  }
  assert.equal(actual, readFileSync(file, 'utf8'));
}

/** Two cases with values that stress the exporters (injection, quotes, pipes, multi-line, unicode, long text). */
export function sampleSuite() {
  return {
    title: 'Test cases: Acme - 200 Widgets',
    summary: 'Order creation and stage changes.',
    context: { path: '/orders/1042', heading: 'Acme - 200 Widgets', recordId: '1042', breadcrumb: ['Orders', 'Acme - 200 Widgets'], activeTab: 'Details', lang: 'en-US' },
    testCases: [
      {
        id: 'TC-001',
        title: 'Create an order with all required fields',
        module: 'Orders',
        type: 'Functional',
        priority: 'High',
        tags: ['smoke', 'order'],
        acceptanceCriteria: ['AC-1'],
        userContext: 'Sales User',
        preconditions: ['User can create orders', 'Customer "Acme Corp" exists'],
        dataSetup: ['Customer "Acme Corp"'],
        testData: ['Order Name = Acme - 200 Widgets', 'Stage = Confirmed'],
        steps: [
          { step: 1, action: 'Click "New" on the Orders list view', expected: 'The "New Order" dialog opens' },
          { step: 2, action: 'Enter "Acme - 200 Widgets" in "Order Name"', expected: 'The value is shown' },
          { step: 3, action: 'Click "Save"', expected: 'Toast "Order "Acme - 200 Widgets" was created." appears' },
        ],
        expectedResult: 'The order record page opens with Stage "Confirmed"',
        automationCandidate: { value: true, reason: 'Stable, repeatable flow' },
      },
      {
        id: 'TC-002',
        title: '=SUM(A1) formula-like title | with a pipe',
        module: 'Orders',
        type: 'Negative',
        priority: 'Medium',
        tags: [],
        acceptanceCriteria: [],
        userContext: '',
        preconditions: [],
        dataSetup: [],
        testData: ['-5 discount', '@mention'],
        steps: [
          { step: 1, action: 'Leave "Order Name" empty and click "Save". This step text is deliberately long so that the plain text export has to wrap it across more than one line of output.', expected: 'Error "Complete this field." under "Order Name"\nand a page-level error' },
        ],
        expectedResult: '+ The record is not saved — Ünïcödé ✓',
        automationCandidate: { value: false, reason: '' },
      },
    ],
  };
}
