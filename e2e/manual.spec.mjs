// Keyless mode end to end (SPEC T2, T30 to T34): copy the masked prompt, paste the answer, test cases and scripts.
import path from 'node:path';
import { test, expect, openFixture, openPanel, storage, waitForStorage } from './fixtures.mjs';

const shot = async (loc, name) => { if (process.env.TW_TAB_SHOTS) await loc.screenshot({ path: path.join(process.env.TW_TAB_SHOTS, `${name}.png`) }); };

function recording(tabId) {
  const url = 'http://localhost:4310/orders/new';
  const box = (label) => ({ tag: 'input', role: 'textbox', accessibleName: label, label, candidates: [{ strategy: 'label', value: label, exact: true, score: 85, matchCount: 1, totalCount: 1 }], shadowPath: [] });
  const ev = (id, type, extra) => ({ id, type, ts: Date.now(), url, frame: { isTop: true, frameId: 0 }, framePath: [], target: null, ...extra });
  return {
    id: 'rec-manual', active: false, tabId, windowId: 1, startedAt: Date.now() - 60_000, stoppedAt: Date.now(),
    site: { host: 'localhost', origin: 'http://localhost:4310', kind: 'local' }, lang: 'en', options: { maskAllTyped: false },
    events: [
      ev('d1', 'navigate', { fromUrl: '' }),
      ev('d2', 'change', { target: box('Order Name'), value: 'Acme - 200 Widgets' }),
      ev('d3', 'change', { target: box('Contact Email'), value: 'jane.doe@example.com' }),
    ],
    snapshots: [{ takenAt: Date.now(), url, context: { path: '/orders/new', heading: 'New Order' }, fields: [], buttons: [], links: [] }],
    warnings: [], dropped: 0, contextOverride: null,
  };
}

const tc = (id, title) => ({
  id, title, module: 'Orders', type: 'Functional', priority: 'High', tags: [], acceptanceCriteria: [], userContext: '', preconditions: [], dataSetup: [],
  testData: ['Contact Email: <EMAIL_1>'], steps: [{ step: 1, action: 'Enter "<EMAIL_1>" in Contact Email', expected: 'The email is shown' }], expectedResult: 'The order is saved', automationCandidate: { value: true, reason: 'Stable' },
});
/** What a chat window gives back: a sentence, a code block, another sentence. */
const chat = (o) => `Here is the JSON you asked for:\n\n\`\`\`json\n${JSON.stringify(o, null, 2)}\n\`\`\`\nLet me know if you need more.`;

test('T30 to T34 test cases and scripts without an API key: copy the masked prompt, paste the answer', async ({ context, sw, extensionId, consoleErrors }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { tabId } = await openFixture(context, sw, '/orders/new');
  // The worker first notes that this is a new user; a recording stored before that would mean an existing user, who gets no card.
  await waitForStorage(sw, 'milestones', (m) => m);
  // The email detector is off in Settings: keyless mode masks it all the same.
  await sw.evaluate(async (rec) => chrome.storage.local.set({ recording: rec, settings: { generation: { maxCases: 2, batchSize: 5 }, masking: { detectors: ['CARD'] } } }), recording(tabId));
  const requests = [];
  context.on('request', (r) => { if (!/^(chrome-extension|blob|data):|^http:\/\/localhost:431\d\//.test(r.url())) requests.push(r.url()); });
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await panel.setViewportSize({ width: 400, height: 900 });

  // T34: step 3 of Getting started leads here, and the section is open because there is no key and no local model.
  await panel.getByRole('region', { name: 'Get started' }).getByRole('button', { name: 'Use your own AI tool' }).click();
  const box = panel.locator('#manual-testcases');
  await expect(box).toHaveAttribute('open', '');
  await expect(box).toContainText('Paste this only into an AI tool that your company allows for this data.');
  await expect(box).toContainText('Names, companies, amounts and other text you typed stay readable.');
  await expect(box.getByRole('button', { name: 'Use this answer' })).toBeDisabled();
  await shot(box, 'manual-generate');

  // T31: the exact text is shown with the warning before it is copied.
  await box.getByRole('button', { name: 'Preview and copy the prompt' }).click();
  const dlg = panel.getByRole('dialog');
  await expect(dlg).toContainText('Paste this only into an AI tool that your company allows for this data.');
  const shown = await dlg.locator('pre').textContent();
  expect(shown).toContain('<EMAIL_1>');
  expect(shown).not.toContain('jane.doe@example.com');
  await shot(dlg, 'manual-dialog');
  // Closing copies and stores nothing.
  await dlg.getByRole('button', { name: 'Close' }).click();
  expect(await storage(sw, 'manualPrompts')).toBeFalsy();
  await box.getByRole('button', { name: 'Preview and copy the prompt' }).click();
  await dlg.getByRole('button', { name: 'Copy prompt' }).click();
  await expect(box).toContainText('Prompt copied at');
  expect((await panel.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(shown);
  await waitForStorage(sw, 'milestones', (m) => m && m.done.provider);

  // T33: the prompt pasted back is refused, and the box keeps its text.
  const answer = box.getByLabel('Answer of your AI tool');
  await answer.fill(shown);
  await box.getByRole('button', { name: 'Use this answer' }).click();
  await expect(box.getByRole('alert')).toContainText('The pasted text contains the prompt.');
  await expect(answer).not.toHaveValue('');
  await answer.fill('Sorry, I cannot help with that.');
  await box.getByRole('button', { name: 'Use this answer' }).click();
  await expect(box.getByRole('alert')).toContainText('from the first { to the last }');
  expect(await storage(sw, 'results')).toBeFalsy();

  // T32: options changed since the copy do not matter; the answer belongs to the copied prompt (2 cases).
  await panel.getByLabel(/^Max cases/).fill('9');
  await panel.getByLabel(/^Max cases/).press('Tab');
  await expect.poll(async () => (await storage(sw, 'settings')).generation.maxCases).toBe(9);
  await answer.fill(chat({ summary: 'Create an order.', testCases: [tc('TC-001', 'Create an order'), tc('TC-002', 'Create an order without a name')] }));
  await box.getByRole('button', { name: 'Use this answer' }).click();
  await expect(panel.getByRole('tab', { name: /^Results/ })).toHaveAttribute('aria-selected', 'true');
  const results = panel.getByRole('tabpanel', { name: 'Results' });
  await expect(results).toContainText('2 test cases');
  await expect(results).toContainText('Model your AI tool (pasted answer)');
  await expect(results).toContainText('Cost none from Tracewright');
  await shot(panel, 'manual-results');
  const r = await storage(sw, 'results');
  expect(r).toMatchObject({ source: 'pasted', model: '', recordingId: 'rec-manual', calls: [] });
  expect(r.options.maxCases).toBe(2);
  expect(r.maskMap).toEqual([{ placeholder: '<EMAIL_1>', value: 'jane.doe@example.com' }]);
  expect(JSON.stringify(r.testCases)).not.toContain('jane.doe@example.com');
  // T32: the snapshot is gone, nothing was counted.
  await expect.poll(async () => (await storage(sw, 'manualPrompts')).testcases).toBeUndefined();
  expect(await storage(sw, 'usageTotals')).toBeFalsy();
  // GEN-13: the run is in the history under the same name.
  await results.locator('summary').filter({ hasText: 'Run history' }).click();
  await expect(results).toContainText('your AI tool (pasted answer); 0 calls');
  await expect(results).toContainText('cost none from Tracewright');

  // Scripts for one case.
  await panel.evaluate(async () => chrome.storage.local.set({ panelState: { ...(await chrome.storage.local.get('panelState')).panelState, selectedCases: ['TC-001'] } }));
  await panel.getByRole('tab', { name: /^Automation/ }).click();
  const auto = panel.locator('#manual-automation');
  await auto.getByRole('button', { name: 'Preview and copy the prompt' }).click();
  await expect(dlg.locator('pre')).toContainText('TC-001');
  await expect(dlg.locator('pre')).not.toContainText('TC-002');
  await dlg.getByRole('button', { name: 'Copy prompt' }).click();
  const spec = "import { test, expect } from '@playwright/test';\n\ntest('TC-001 Create an order', async ({ page }) => {\n  await page.goto('/orders/new');\n  await page.getByLabel('Contact Email', { exact: true }).fill('<EMAIL_1>');\n});\n";
  await auto.getByLabel('Answer of your AI tool').fill(chat({ files: [{ path: 'tests/orders.spec.ts', role: 'spec', content: spec }], locators: [], gaps: [], assumptions: [], deviations: [] }));
  await auto.getByRole('button', { name: 'Use this answer' }).click();
  const run = await waitForStorage(sw, 'automation', (a) => a && a.files && a.files.length);
  expect(run).toMatchObject({ source: 'pasted', model: '', caseIds: ['TC-001'], resultsId: r.id });
  await expect(panel.getByRole('tabpanel', { name: 'Automation' })).toContainText('Model your AI tool (pasted answer)');
  await shot(panel, 'manual-automation');

  // Keyless means keyless: no request left the panel or the worker.
  expect(requests).toEqual([]);

  // T32: clearing the recording removes a waiting snapshot as well.
  await panel.getByRole('tab', { name: /^Generate/ }).click();
  await box.getByRole('button', { name: 'Preview and copy the prompt' }).click();
  await dlg.getByRole('button', { name: 'Copy prompt' }).click();
  await waitForStorage(sw, 'manualPrompts', (m) => m && m.testcases);
  await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'rec:clear' }));
  await expect.poll(() => storage(sw, 'manualPrompts')).toBeFalsy();
  await expect(box.getByRole('button', { name: 'Preview and copy the prompt' })).toBeDisabled();
});
