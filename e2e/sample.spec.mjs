// Step 6 (SPEC T36 to T38): the bundled sample journey opens without a key, never costs the user their own work, and
// is never taken for it.
import path from 'node:path';
import { test, expect, openFixture, openPanel, storage, waitForStorage } from './fixtures.mjs';

const shot = async (loc, name) => { if (process.env.TW_TAB_SHOTS) await loc.screenshot({ path: path.join(process.env.TW_TAB_SHOTS, `${name}.png`) }); };
const history = (panel) => panel.evaluate(() => chrome.runtime.sendMessage({ type: 'hist:list' }));
const own = (tabId, over = {}) => ({
  id: 'rec-own', name: 'My flow', active: false, tabId, windowId: 1, startedAt: 1, stoppedAt: 2, savedAt: 0, changedAt: 5, site: { host: 'localhost', origin: 'http://localhost:4310', kind: 'local' }, lang: 'en', options: {},
  events: [{ id: 'e1', type: 'navigate', ts: 1, url: 'http://localhost:4310/orders', frame: { isTop: true, frameId: 0 }, framePath: [], target: null }], snapshots: [], warnings: [], dropped: 0, contextOverride: null, ...over,
});
const ownRun = {
  id: 'run-own', name: 'My run', createdAt: Date.now(), updatedAt: Date.now(), recordingId: 'rec-own', model: 'groq/x', options: {}, warnings: [], changeLog: [], maskMap: [], calls: [], rtm: { criteria: [] },
  testCases: [{ id: 'TC-001', title: 'My own case', module: 'Orders', type: 'Functional', priority: 'High', tags: [], acceptanceCriteria: [], preconditions: [], dataSetup: [], testData: [], steps: [{ step: 1, action: 'Open', expected: 'Shown' }], expectedResult: 'Shown', automationCandidate: { value: true, reason: '' } }],
};
const ownScripts = { id: 'auto-own', createdAt: Date.now(), framework: 'playwright', frameworkLabel: 'Playwright', language: 'TypeScript', caseIds: ['TC-001'], files: [{ path: 'tests/a.spec.ts', role: 'spec', content: '// mine\n' }], locators: [], gaps: [], assumptions: [], deviations: [], issues: [], missingCases: [], warnings: [], recordingGaps: [], maskMap: [] };

test('T36 T38 a first run opens the finished sample without a key, looks through it and removes it', async ({ context, sw, extensionId, consoleErrors }) => {
  const { tabId } = await openFixture(context, sw, '/orders');
  const requests = [];
  context.on('request', (r) => { if (!/^(chrome-extension|blob|data):|^http:\/\/localhost:431\d\//.test(r.url())) requests.push(r.url()); });
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await panel.setViewportSize({ width: 400, height: 900 });
  const card = panel.getByRole('region', { name: 'Get started' });
  await expect(card).toContainText('Want to see the result first?');
  await shot(card, 'sample-card');
  const before = await storage(sw, 'settings');
  await card.getByRole('button', { name: 'Open the sample journey' }).click();

  // Nothing of the user's is there, so nothing is asked. The bar has the focus and says what this is.
  const bar = panel.getByRole('region', { name: 'Sample journey' });
  await expect(bar).toBeFocused();
  await expect(bar).toHaveText(/Sample from a demo app: recording, test cases and scripts\./);
  const results = panel.locator('#panel-results');
  await expect(results).toContainText('Claude Opus 5.6 (sample)');
  await expect(results).toContainText('none from Tracewright');
  await expect(results).toContainText('Claude Opus 5.6 wrote these sample cases: choose another model');
  await expect(results).not.toContainText('your own AI tool');
  await expect(results.getByText('TC-006').first()).toBeVisible();
  await shot(panel, 'sample-results');
  await panel.getByRole('tab', { name: /^Record/ }).click();
  await expect(card.getByRole('button', { name: 'Open the sample journey' })).toHaveCount(0);
  await expect(panel.locator('#panel-record')).toContainText('Acme - 200 Widgets');
  await panel.getByRole('tab', { name: /^Automation/ }).click();
  const auto = panel.locator('#panel-automation');
  await expect(auto).toContainText('Claude Opus 5.6 (sample)');
  await expect(auto).toContainText('OrdersNewPage.ts');
  await shot(panel, 'sample-automation');

  // T38: not the user's work. Longer than the history delay (250 ms).
  await panel.waitForTimeout(600);
  expect((await history(panel)).runs).toEqual([]);
  expect(Object.keys((await storage(sw, 'milestones')).done)).not.toContain('recorded');
  expect(Object.keys((await storage(sw, 'milestones')).done)).not.toContain('generated');
  expect(await storage(sw, 'settings')).toEqual(before);

  await bar.getByRole('button', { name: 'Remove sample' }).click();
  await expect(bar).toBeHidden();
  expect(await storage(sw, 'recording')).toBeFalsy();
  expect(await storage(sw, 'results')).toBeFalsy();
  expect(await storage(sw, 'automation')).toBeFalsy();
  await panel.getByRole('tab', { name: /^Record/ }).click();
  await expect(card.getByRole('button', { name: 'Open the sample journey' })).toBeVisible();
  expect(requests).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('T37 the sample asks before it replaces unsaved work, keeps test cases in Run history, and removing it leaves the user\'s work', async ({ context, sw, extensionId, consoleErrors }) => {
  const { tabId } = await openFixture(context, sw, '/orders');
  await sw.evaluate(async (x) => chrome.storage.local.set(x), { recording: own(tabId), results: ownRun, automation: ownScripts });
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  const open = panel.locator('#panel-settings').getByRole('button', { name: 'Open the sample journey' });
  await open.click();
  const dlg = panel.getByRole('dialog', { name: 'Open the sample journey?' });
  await expect(dlg).toContainText('This replaces the current recording with its unsaved changes (1 step) and the current scripts (Run history does not keep scripts). It cannot be undone. Your current test cases stay in Run history.');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  expect((await storage(sw, 'recording')).id).toBe('rec-own');
  expect((await storage(sw, 'automation')).id).toBe('auto-own');

  await open.click();
  await dlg.getByRole('button', { name: 'Open the sample' }).click();
  const bar = panel.getByRole('region', { name: 'Sample journey' });
  await expect(bar).toBeFocused();
  await expect(panel.getByRole('tab', { name: /^Results/ })).toHaveAttribute('aria-selected', 'true');
  expect((await history(panel)).runs.map((r) => r.id)).toEqual(['run-own']);

  // The user's own run comes back from the history: only the recording and the scripts still are the sample.
  expect(await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'hist:open', id: 'run-own' }))).toMatchObject({ ok: true });
  await expect(bar).toHaveText(/Sample from a demo app: recording and scripts\./);
  // A changed sample is asked about before it is deleted.
  await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'rec:runningUser', user: { role: 'Tester' } }));
  await bar.getByRole('button', { name: 'Remove sample' }).click();
  const gone = panel.getByRole('dialog', { name: 'Remove the sample?' });
  await expect(gone).toContainText('This also deletes your changes to the sample recording. It cannot be undone.');
  await gone.getByRole('button', { name: 'Remove the sample' }).click();
  await expect(bar).toBeHidden();
  expect(await storage(sw, 'recording')).toBeFalsy();
  expect(await storage(sw, 'automation')).toBeFalsy();
  expect((await storage(sw, 'results')).id).toBe('run-own');
  expect(consoleErrors).toEqual([]);
});

test('T37 the sample is not opened or removed while recording or while a job runs', async ({ context, sw, extensionId, consoleErrors }) => {
  const { tabId } = await openFixture(context, sw, '/orders');
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  const send = (type) => panel.evaluate((t) => chrome.runtime.sendMessage({ type: t }), type);
  await sw.evaluate(async (r) => chrome.storage.local.set({ recording: r }), own(tabId, { active: true }));
  expect(await send('sample:open')).toEqual({ ok: false, error: 'Stop recording first, then open the sample.' });
  await sw.evaluate(async () => { await chrome.storage.local.remove('recording'); await chrome.storage.local.set({ job: { id: 'j', kind: 'generate', status: 'running' } }); });
  expect((await send('sample:open')).error).toMatch(/^Wait until the running job is done/);
  await sw.evaluate(async () => chrome.storage.local.remove('job'));
  expect(await send('sample:open')).toMatchObject({ ok: true, caseIds: ['TC-001', 'TC-002'] });
  await waitForStorage(sw, 'automation', (a) => a && a.sample);
  await sw.evaluate(async () => chrome.storage.local.set({ job: { id: 'j', kind: 'automate', status: 'queued' } }));
  expect((await send('sample:remove')).error).toMatch(/then remove the sample/);
  expect(await storage(sw, 'recording')).toBeTruthy();
});
