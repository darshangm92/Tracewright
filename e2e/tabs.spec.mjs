// The tab bar, and Tools and Settings in the header, end to end (decisions T28, T29, T43).
import path from 'node:path';
import { test, expect, openFixture, openPanel } from './fixtures.mjs';

const TABS = ['Record', 'Context', 'Generate', 'Results', 'Automation'];
const shot = async (panel, name) => { if (process.env.TW_TAB_SHOTS) await panel.screenshot({ path: path.join(process.env.TW_TAB_SHOTS, `${name}.png`) }); };

/** Is the tab fully inside the visible part of the bar? */
const inView = (panel, id) => panel.evaluate((x) => {
  const bar = document.getElementById('tablist').getBoundingClientRect();
  const b = document.getElementById(`tab-${x}`).getBoundingClientRect();
  return b.left >= bar.left - 1 && b.right <= bar.right + 1;
}, id);

test('T43 Tools and Settings open from the header; Tools has its three tools in full', async ({ context, sw, extensionId, consoleErrors }) => {
  // A panel that was last on Tools opens there again.
  await sw.evaluate(async () => chrome.storage.local.set({ panelState: { tab: 'tools' } }));
  const { tabId } = await openFixture(context, sw, '/orders/new');
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await expect(panel.getByRole('tab')).toHaveCount(TABS.length);
  for (const [i, name] of TABS.entries()) await expect(panel.getByRole('tab').nth(i)).toHaveText(new RegExp(`^${name}`));
  await expect(panel.getByRole('button', { name: 'Tools', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(panel.locator('[role=tab][aria-selected=true]')).toHaveCount(0);

  const tools = panel.getByRole('region', { name: 'Tools', exact: true });
  for (const name of ['Bug report', 'Model comparison', 'Prompt packs']) await expect(tools.getByRole('heading', { name, exact: true })).toBeVisible();
  await shot(panel, 'tools');
  // Settings starts with the API key and holds no tool.
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = panel.getByRole('region', { name: 'Settings', exact: true });
  await expect(settings.locator('[id^="tool-"]')).toHaveCount(0);
  await panel.setViewportSize({ width: 360, height: 640 });
  await expect(settings.getByLabel('API key', { exact: true })).toBeInViewport();
  await shot(panel, 'settings-360');

  // TOOL-04 a pack is added on Tools, and offered on Context.
  await panel.getByRole('button', { name: 'Tools', exact: true }).click();
  await tools.getByLabel('Pack name').fill('Discount approvals');
  await tools.getByLabel('Focus areas', { exact: true }).fill('Focus on:\n- limits per role');
  await tools.getByRole('button', { name: 'Add pack' }).click();
  await expect(tools.locator('#tool-packs')).toContainText('Added "Discount approvals".');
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
  await panel.getByRole('button', { name: 'Tools', exact: true }).click();
  const to = tools.locator('#tool-bug').getByLabel('To step');
  await rec(1);
  await expect(to).toHaveValue('1');
  await rec(4);
  await expect(to).toHaveValue('4');
  await to.selectOption('2');
  await rec(6);
  await expect(to.locator('option')).toHaveCount(6);
  await expect(to).toHaveValue('2');
});

test('T28 T43 a narrow panel: Tools and Settings in view, the selected tab scrolled into view, arrow keys on the five tabs, no page scrolling', async ({ context, sw, extensionId, consoleErrors }) => {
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
    for (const id of ['automation', 'record', 'tools', 'results', 'settings', 'context']) {
      await panel.locator(`#tab-${id}`).click();
      if (TABS.some((t) => t.toLowerCase() === id)) await expect.poll(() => inView(panel, id), { message: `${id} at ${width}` }).toBe(true);
      await expect(panel.locator('.panel:visible')).toHaveCount(1);
      await expect(panel.locator(`#panel-${id}`)).toBeVisible();
      for (const b of ['tools', 'settings']) await expect(panel.locator(`#tab-${b}`), `${b} at ${width}`).toBeInViewport({ ratio: 1 });
    }
    expect(await panel.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `page at ${width}`).toBe(true);
    await shot(panel, `bar-${width}`);
  }
  // From 360 px on, every tab shows without scrolling the bar, also with counts.
  await sw.evaluate(async () => chrome.storage.local.set({ results: { id: 'r', testCases: Array.from({ length: 6 }, (_, i) => ({ id: `TC-00${i + 1}`, title: 'x', steps: [] })), options: {}, warnings: [], changeLog: [], maskMap: [], calls: [], rtm: { criteria: [] } } }));
  await expect(panel.locator('#count-results')).toHaveText('6');
  await panel.setViewportSize({ width: 360, height: 640 });
  expect(await panel.evaluate(() => { const t = document.getElementById('tablist'); return t.scrollWidth <= t.clientWidth; })).toBe(true);
  // Arrow keys go round the five tabs and leave out Tools and Settings.
  await panel.locator('#tab-automation').click();
  await panel.keyboard.press('ArrowRight');
  await expect(panel.locator('#tab-record')).toBeFocused();
  await panel.keyboard.press('End');
  await expect(panel.getByRole('tab', { name: /^Automation/ })).toHaveAttribute('aria-selected', 'true');
});
