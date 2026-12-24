// SEC-05 / decision 163: Tracewright records pages on this computer, and other sites only after the user confirmed once
// that the site is a test environment and Chrome gave access to it. Chrome's own permission prompt cannot be clicked by a
// test, so the tests that need the permission load a copy of the extension that has it already (`allUrls`): the
// confirmation is still missing there, which is the part the extension decides.
import { test, expect, openPanel, storage, waitForStorage, startRecording, stopRecording } from './fixtures.mjs';

const ORIGIN = 'https://shop.example.test';
const HTML = '<!doctype html><html lang="en"><head><title>Shop</title></head><body><main><h1>Shop</h1><label for="n">Name</label><input id="n"><button>Go</button></main></body></html>';

/** Open a page of a made-up site; every address of the site gives the same page. */
async function openShop(context, sw, path = '/cart') {
  await context.route(`${ORIGIN}/**`, (route) => route.fulfill({ contentType: 'text/html', body: HTML }));
  const page = await context.newPage();
  await page.goto(ORIGIN + path);
  const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url.startsWith(u)).id, ORIGIN);
  return { page, tabId };
}
const ask = (panel, msg) => panel.evaluate((m) => chrome.runtime.sendMessage(m), msg);
const scripts = (sw) => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['tw-sites'] })).map((s) => s.matches));

test('SEC-05 another site is not recorded: the panel offers to allow it, and the worker refuses without the confirmation or the permission', async ({ context, sw, extensionId, consoleErrors }) => {
  const { tabId } = await openShop(context, sw);
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await expect(panel.getByRole('button', { name: 'Start recording' })).toBeDisabled();
  const card = panel.getByRole('group', { name: 'Allow this site' });
  await expect(card).toContainText('This site is not one of your test sites.');
  // The button waits for the tick.
  await expect(card.getByRole('button', { name: 'Allow shop.example.test' })).toBeDisabled();
  await card.getByLabel('shop.example.test is a test environment').check();
  await expect(card.getByRole('button', { name: 'Allow shop.example.test' })).toBeEnabled();

  // The worker decides on its own, whatever the panel sends.
  const start = await ask(panel, { type: 'rec:start', tabId });
  expect(start.ok).toBe(false);
  expect(start.error).toContain('shop.example.test is not one of your test sites yet.');
  expect(await ask(panel, { type: 'site:allow', url: ORIGIN })).toEqual({ ok: false, error: 'Confirm that shop.example.test is a test environment first.' });
  expect(await ask(panel, { type: 'site:allow', url: ORIGIN, confirmed: true })).toEqual({ ok: false, error: 'Chrome did not give access to shop.example.test, so it cannot be recorded.' });
  expect(((await storage(sw, 'settings')) || {}).sites || []).toEqual([]);
  expect(await scripts(sw)).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test.describe('with Chrome\'s permission already given', () => {
  test.use({ allUrls: true });

  test('SEC-05 access to all sites does not replace the confirmation; a confirmed site is recorded, also after a page load, until it is removed', async ({ context, sw, extensionId, consoleErrors }) => {
    const { page, tabId } = await openShop(context, sw);
    const panel = await openPanel(context, extensionId, tabId, consoleErrors);
    expect((await ask(panel, { type: 'rec:start', tabId })).ok).toBe(false);
    expect(await scripts(sw)).toEqual([]);

    const card = panel.getByRole('group', { name: 'Allow this site' });
    await card.getByLabel('shop.example.test is a test environment').check();
    await card.getByRole('button', { name: 'Allow shop.example.test' }).click();
    await expect(panel.locator('#ready-line')).toHaveText('Ready to record · Test site · shop.example.test');
    expect((await storage(sw, 'settings')).sites).toEqual([{ origin: ORIGIN, confirmedAt: expect.any(Number) }]);
    expect(await scripts(sw)).toEqual([['https://shop.example.test/*']]);

    // The page was open before the site was allowed: it is recorded without a reload, and so is the next page.
    await startRecording(panel, sw);
    await waitForStorage(sw, 'recording', (r) => r.snapshots.length >= 1);
    await page.bringToFront();
    await page.getByLabel('Name').fill('First');
    await page.getByLabel('Name').press('Tab');
    await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.value === 'First'));
    await page.goto(`${ORIGIN}/cart/2`);
    await waitForStorage(sw, 'recording', (r) => r.snapshots.length >= 2);
    await page.getByRole('button', { name: 'Go' }).click();
    await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.type === 'click'));
    await panel.bringToFront();
    const rec = await stopRecording(panel, sw);
    expect(rec.site).toMatchObject({ host: 'shop.example.test', origin: ORIGIN, kind: 'site' });

    await panel.getByRole('button', { name: 'Remove this test site' }).click();
    await expect(panel.getByRole('button', { name: 'Start recording' })).toBeDisabled();
    await waitForStorage(sw, 'settings', (s) => s.sites.length === 0);
    await expect.poll(() => scripts(sw)).toEqual([]);
    expect((await ask(panel, { type: 'rec:start', tabId })).ok).toBe(false);
    expect((await storage(sw, 'recording')).id).toBe(rec.id); // the recording stays
    expect(consoleErrors).toEqual([]);
  });

  test('SEC-05 Settings: a site is added by its address, exactly, and removed', async ({ context, sw, extensionId, consoleErrors }) => {
    const { tabId } = await openShop(context, sw);
    const panel = await openPanel(context, extensionId, tabId, consoleErrors);
    await panel.getByRole('button', { name: 'Settings', exact: true }).click();
    const add = panel.getByRole('button', { name: 'Allow this site' });
    const address = panel.getByLabel('Site address');
    await address.fill('shop.example.test');
    await add.click();
    await expect(panel.getByText('Enter a web address that starts with https:// or http://.').first()).toBeVisible();
    await address.fill(`${ORIGIN}/cart?x=1`);
    await add.click();
    await expect(panel.getByText('Confirm that shop.example.test is a test environment first.').first()).toBeVisible();
    await panel.getByLabel('This is a test environment, not a live system').check();
    await add.click();
    const list = panel.getByRole('list', { name: 'Test sites' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText(ORIGIN);
    await list.getByRole('button', { name: `Remove ${ORIGIN}` }).click();
    await expect(panel.getByText('No test sites yet.')).toBeVisible();
    expect((await storage(sw, 'settings')).sites).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
