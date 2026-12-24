// Step 3 end to end against the mock model server: the cost on other models before and after a run (T24), the JSON
// export of the edited cases (T21), and the starting prices with their long-prompt price in Settings (T22, T23).
import fs from 'node:fs';
import { test, expect, openFixture, openPanel, storage, waitForStorage, MOCK_BASE, mockReset } from './fixtures.mjs';

const recording = (tabId) => {
  const url = 'http://localhost:4310/orders/new';
  const input = { tag: 'input', role: 'textbox', accessibleName: 'Contact Email', label: 'Contact Email', candidates: [{ strategy: 'label', label: 'Contact Email', exact: true, value: 'Contact Email', score: 75, matchCount: 1, totalCount: 1 }], shadowPath: [] };
  const save = { tag: 'button', role: 'button', accessibleName: 'Save', candidates: [{ strategy: 'role', role: 'button', name: 'Save', exact: true, value: 'button', score: 95, matchCount: 1, totalCount: 1 }], shadowPath: [] };
  return {
    id: 'rec-costs', active: false, tabId, windowId: 1, startedAt: Date.now() - 60_000, stoppedAt: Date.now(),
    site: { host: 'localhost', origin: 'http://localhost:4310', kind: 'local' }, lang: 'en', options: { maskAllTyped: false },
    events: [
      { id: 'e1', type: 'navigate', ts: Date.now() - 50_000, url, fromUrl: '', frame: { isTop: true, frameId: 0 }, framePath: [], target: null },
      { id: 'e2', type: 'change', ts: Date.now() - 45_000, url, frame: { isTop: true }, framePath: [], target: input, value: 'jane.doe@example.com' },
      { id: 'e3', type: 'click', ts: Date.now() - 40_000, url, frame: { isTop: true }, framePath: [], target: save },
    ],
    snapshots: [], warnings: [], dropped: 0, contextOverride: null,
  };
};

test('T21 T22 T23 T24 costs on other models, the JSON export of the edited cases, starting prices in Settings', async ({ context, sw, extensionId, consoleErrors }) => {
  await mockReset();
  const { tabId } = await openFixture(context, sw, '/orders/new');
  // T23: settings saved before the new rows, with one price of the user's own.
  await sw.evaluate(async (rec) => chrome.storage.local.set({
    recording: rec,
    settings: { generation: { previewSeen: true, maxCases: 3 }, pricing: [{ model: 'openai/gpt-oss-120b', input: 0.33, output: 0.71, verified: true }] },
  }), recording(tabId));
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  await panel.getByLabel('Dev mode').check();
  await panel.getByLabel('Model provider base URL override').fill(MOCK_BASE);
  await panel.getByLabel('API key', { exact: true }).fill('gsk_mock_key_for_tests_0001');
  await panel.getByRole('button', { name: 'Save key' }).click();
  await expect.poll(async () => (await storage(sw, 'settings')).dev.baseUrl).toBe(MOCK_BASE);
  const saved = (await storage(sw, 'settings')).pricing;
  expect(saved[0]).toEqual({ model: 'openai/gpt-oss-120b', input: 0.33, output: 0.71, verified: true });
  expect(saved.map((p) => p.model)).toContain('anthropic:claude-opus-5-6');

  // T24 before the run, from the estimate; the list stays open when the tab draws again.
  await panel.getByRole('tab', { name: 'Generate' }).click();
  const before = panel.locator('#panel-generate .cost-compare');
  await before.locator('summary').click();
  await expect(before.getByRole('row', { name: /claude-opus-5-6 \(Anthropic\)/ })).toContainText('*');
  await expect(before).toContainText('* Check the price');
  await panel.getByLabel(/Max cases/).fill('4');
  await panel.getByLabel(/Max cases/).blur();
  await waitForStorage(sw, 'settings', (s) => s.generation.maxCases === 4);
  await expect(before.getByRole('table')).toBeVisible();

  await panel.getByRole('button', { name: 'Generate test cases' }).click();
  const results = await waitForStorage(sw, 'results', (r) => r && r.testCases && r.testCases.length === 4, 20_000);
  expect(results.usage).toMatchObject({ inputTokens: 1200, outputTokens: 2400 });

  // T24 after the run, from its real tokens: 1,200 in and 2,400 out. The run itself, then cheapest first.
  const after = panel.locator('#panel-results .cost-compare');
  await after.locator('summary').click();
  await expect(after.getByRole('row', { name: /claude-opus-5-6/ })).toContainText('$0.053');
  await expect(after.getByRole('row', { name: /claude-haiku-5-5/ })).toContainText('$0.0013');
  await expect(after.locator('tbody tr').nth(0)).toContainText('openai/gpt-oss-120b, this run');
  await expect(after.locator('tbody tr').nth(0)).toContainText('$0.0021');
  await expect(after.locator('tbody tr').nth(1)).toContainText('$0.0013');
  await expect(after.getByText('gpt-oss-120b')).toHaveCount(1);

  // T21: an edit is in the file, the masked value stays masked, and the scope follows the selection.
  await sw.evaluate(async () => {
    const { results: r } = await chrome.storage.local.get('results');
    r.testCases[1].title = 'My edited title';
    await chrome.storage.local.set({ results: r });
  });
  await expect(panel.getByText('My edited title')).toBeVisible();
  const download = async () => {
    const [dl] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'Download JSON', exact: true }).click()]);
    expect(dl.suggestedFilename()).toMatch(/^tracewright-testcases-[a-z0-9-]+-\d{8}-\d{4}\.json$/);
    return fs.readFileSync(await dl.path(), 'utf8');
  };
  const text = await download();
  const all = JSON.parse(text);
  expect(all).toMatchObject({ format: 'tracewright-testcases', formatVersion: 1, masked: true, scope: 'all' });
  expect(all.testCases).toHaveLength(4);
  expect(all.testCases[1].title).toBe('My edited title');
  expect(text).toContain('<EMAIL_1>');
  expect(text).not.toContain('jane.doe@example.com');
  await panel.getByLabel('Select TC-002 for automation').check();
  await panel.getByLabel('Keep masked in exports').uncheck();
  await expect.poll(async () => (await storage(sw, 'settings')).results.keepMaskedInExports).toBe(false);
  await expect(panel.getByText('Exports 1 selected case.')).toBeVisible();
  const one = JSON.parse(await download());
  expect([one.masked, one.scope, one.testCases.map((c) => c.id)]).toEqual([false, 'selected', ['TC-002']]);

  // T22: the long-prompt price is shown, and a price the user types replaces both.
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  await panel.getByRole('heading', { name: 'Advanced limits and pricing' }).click();
  const prices = panel.getByRole('group', { name: 'Pricing, USD per 1M tokens' });
  const n = saved.findIndex((p) => p.model === 'anthropic:claude-haiku-5-5') + 1;
  const row = prices.getByRole('row').filter({ has: panel.getByLabel(`Model id, row ${n}`, { exact: true }) });
  await expect(row).toContainText('Prompts over 100,000 tokens: $0.5 / $2.5');
  await prices.getByLabel(`Input, row ${n}`, { exact: true }).fill('0.2');
  await expect(row).not.toContainText('Prompts over');
  const edited = await waitForStorage(sw, 'settings', (s) => s.pricing[n - 1].input === 0.2);
  expect(edited.pricing[n - 1]).toEqual({ model: 'anthropic:claude-haiku-5-5', input: 0.2, output: 0.5, verified: false });
  expect(consoleErrors).toEqual([]);
});
