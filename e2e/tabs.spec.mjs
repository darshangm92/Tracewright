// Step 4 end to end (SPEC decisions T26 to T28): five flow tabs and one Settings tab that also holds the tools.
import path from 'node:path';
import { test, expect, openFixture, openPanel, storage } from './fixtures.mjs';

const TABS = ['Record', 'Context', 'Generate', 'Results', 'Automation', 'Settings'];
const shot = async (panel, name) => { if (process.env.TW_TAB_SHOTS) await panel.screenshot({ path: path.join(process.env.TW_TAB_SHOTS, `${name}.png`) }); };

/** Is the tab fully inside the visible part of the bar? */
const inView = (panel, id) => panel.evaluate((x) => {
  const bar = document.getElementById('tablist').getBoundingClientRect();
  const b = document.getElementById(`tab-${x}`).getBoundingClientRect();
  return b.left >= bar.left - 1 && b.right <= bar.right + 1;
}, id);

test('T26 T27 Tools and Settings are one tab: tools closed at the top, open ones remembered, settings below', async ({ context, sw, extensionId, consoleErrors }) => {
  // A panel that was last on the old Tools tab opens on Settings.
  await sw.evaluate(async () => chrome.storage.local.set({ panelState: { tab: 'tools' } }));
  const { tabId } = await openFixture(context, sw, '/orders/new');
  let panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await expect(panel.getByRole('tab')).toHaveCount(TABS.length);
  for (const [i, name] of TABS.entries()) await expect(panel.getByRole('tab').nth(i)).toHaveText(new RegExp(`^${name}`));
  await expect(panel.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');

  const settings = panel.getByRole('tabpanel', { name: 'Settings' });
  for (const t of ['bug', 'compare', 'packs']) await expect(settings.locator(`#tool-${t}`)).not.toHaveAttribute('open', '');
  // Closed, the tools leave the API key in the first view.
  await panel.setViewportSize({ width: 360, height: 640 });
  await expect(settings.getByLabel('API key', { exact: true })).toBeInViewport();
  await shot(panel, 'settings-360');

  // TOOL-04 a pack is added under Tools, and offered on Context.
  await settings.locator('#tool-packs > summary').click();
  await settings.getByLabel('Pack name').fill('Discount approvals');
  await settings.getByLabel('Focus areas', { exact: true }).fill('Focus on:\n- limits per role');
  await settings.getByRole('button', { name: 'Add pack' }).click();
  await expect(settings.locator('#tool-packs')).toContainText('Added "Discount approvals".');
  await expect(settings.locator('#tool-packs')).toHaveAttribute('open', '');
  await panel.getByRole('tab', { name: /^Context/ }).click();
  await expect(panel.getByRole('tabpanel', { name: 'Context' })).toContainText('Discount approvals');

  // T29 the bug report tool was drawn before there was a recording: its range follows the last step.
  const rec = (n) => sw.evaluate(async (len) => chrome.storage.local.set({
    recording: {
      id: 'rec-grow', active: false, tabId: 1, windowId: 1, startedAt: 1, stoppedAt: 2, changedAt: len,
      site: { host: 'localhost', origin: 'http://localhost:4310', kind: 'local' }, lang: 'en', options: { maskAllTyped: false },
      events: Array.from({ length: len }, (_, i) => ({ id: `e${i}`, type: 'navigate', ts: 1, url: `http://localhost:4310/p${i}`, fromUrl: '', frame: { isTop: true, frameId: 0 }, framePath: [], target: null })),
      snapshots: [], warnings: [], dropped: 0, contextOverride: null,
    },
  }), n);
  await panel.getByRole('tab', { name: 'Settings' }).click();
  await settings.locator('#tool-bug > summary').click();
  const to = settings.locator('#tool-bug').getByLabel('To step');
  await rec(1);
  await expect(to).toHaveValue('1');
  await rec(4);
  await expect(to).toHaveValue('4');
  await to.selectOption('2');
  await rec(6);
  await expect(to.locator('option')).toHaveCount(6);
  await expect(to).toHaveValue('2');
  await settings.locator('#tool-bug > summary').click();

  // The open tool is remembered; the closed ones stay closed.
  await expect.poll(async () => (await storage(sw, 'panelState')).openTools).toEqual({ 'tool-packs': true, 'tool-bug': false });
  await panel.close();
  panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await panel.getByRole('tab', { name: 'Settings' }).click();
  await expect(panel.locator('#tool-packs')).toHaveAttribute('open', '');
  await expect(panel.locator('#tool-bug')).not.toHaveAttribute('open', '');
});

test('T28 the tab bar on a narrow panel: Settings always in view, the selected tab scrolled into view, no page scrolling', async ({ context, sw, extensionId, consoleErrors }) => {
  const { tabId } = await openFixture(context, sw, '/orders/new');
  await sw.evaluate(async (tab) => {
    const url = 'http://localhost:4310/orders/new';
    const target = { tag: 'button', role: 'button', accessibleName: 'Save', label: '', candidates: [{ strategy: 'role', value: 'button', name: 'Save', score: 90, matchCount: 1, totalCount: 1 }], shadowPath: [] };
    await chrome.storage.local.set({
      recording: {
        id: 'rec-tabs', active: false, tabId: tab, windowId: 1, startedAt: Date.now() - 60_000, stoppedAt: Date.now(),
        site: { host: 'localhost', origin: 'http://localhost:4310', kind: 'local' }, lang: 'en', options: { maskAllTyped: false },
        events: Array.from({ length: 37 }, (_, i) => ({ id: `e${i}`, type: 'click', ts: Date.now(), url, frame: { isTop: true, frameId: 0 }, framePath: [], target })),
        snapshots: [], warnings: [], dropped: 0, contextOverride: null,
      },
    });
  }, tabId);
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await expect(panel.locator('#count-record')).toHaveText('37');
  for (const width of [320, 360, 400, 480, 560]) {
    await panel.setViewportSize({ width, height: 640 });
    for (const id of ['automation', 'record', 'results', 'settings', 'context']) {
      await panel.locator(`#tab-${id}`).click();
      await expect.poll(() => inView(panel, id), { message: `${id} at ${width}` }).toBe(true);
      await expect(panel.locator('[role=tabpanel]:visible')).toHaveCount(1);
      expect(await inView(panel, 'settings'), `Settings at ${width}`).toBe(true);
    }
    expect(await panel.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `page at ${width}`).toBe(true);
    await shot(panel, `bar-${width}`);
  }
  // From 400 px on, every tab shows without scrolling the bar.
  await panel.setViewportSize({ width: 400, height: 640 });
  expect(await panel.evaluate(() => { const t = document.getElementById('tablist'); return t.scrollWidth <= t.clientWidth; })).toBe(true);
});
