// The look of the panel end to end (decisions T42 to T45): both themes, contrast, the login row, info buttons, the footer.
import { test, expect, openFixture, openPanel } from './fixtures.mjs';

const ORIGIN = 'http://localhost:4310';
const field = (name, inputType, role = 'textbox') => ({ tag: role === 'button' ? 'button' : 'input', role, inputType, accessibleName: name, label: name, candidates: [{ strategy: 'role', role, value: role, name, exact: true, score: 95, matchCount: 1, totalCount: 1 }], shadowPath: [], testAttributes: {} });
const step = (type, path, x = {}) => ({ type, url: ORIGIN + path, ts: 1, masked: false, target: null, frame: { isTop: true, frameId: 0 }, framePath: [], ...x });
const LOGIN = [
  step('navigate', '/login', { fromUrl: '' }), step('change', '/login', { target: field('Username', 'text'), value: 'qa.user' }),
  step('change', '/login', { target: field('Password', 'password'), value: '<MASKED>', masked: true }), step('click', '/login', { target: field('Log In', 'submit', 'button') }),
];

/** The sample's cases and scripts, with login steps in front of its recorded steps. */
async function openWithLogin(context, sw, extensionId, consoleErrors) {
  const { tabId } = await openFixture(context, sw, '/orders/new');
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'sample:open' }));
  await sw.evaluate(async (login) => {
    const { recording } = await chrome.storage.local.get('recording');
    const events = [...login, ...recording.events].map((e, i) => ({ ...e, id: `s${i}` }));
    await chrome.storage.local.set({ recording: { ...recording, sample: undefined, events, changedAt: Date.now() }, settings: { onboarding: { dismissed: true } } });
  }, LOGIN);
  await expect(panel.locator('.login-row')).toHaveCount(1);
  return panel;
}

/** Texts whose contrast with the color behind them is under 4.5:1 (disabled controls are left out, as WCAG does). */
const lowContrast = (panel) => panel.evaluate(() => {
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const out = new Set();
  let n = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest(':disabled, .visually-hidden, .skip-link') || el.matches('option')) continue;
    if (![...el.childNodes].some((t) => t.nodeType === 3 && t.textContent.trim())) continue;
    let b = el;
    while (b && rgb(getComputedStyle(b).backgroundColor)[3] === 0) b = b.parentElement;
    const [x, y] = [lum(rgb(getComputedStyle(el).color)), lum(rgb(getComputedStyle(b || document.body).backgroundColor))];
    const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    n++;
    if (ratio < 4.5) out.add(`${el.tagName}.${el.className} ${ratio.toFixed(2)} "${el.textContent.trim().slice(0, 30)}"`);
  }
  return { n, low: [...out] };
});

test('T42 T44 both themes: light first, the choice is remembered, text contrast 4.5:1 and no sideways scrolling at 360 px', async ({ context, sw, extensionId, consoleErrors }) => {
  const panel = await openWithLogin(context, sw, extensionId, consoleErrors);
  await panel.setViewportSize({ width: 360, height: 640 });
  const theme = () => panel.evaluate(() => document.documentElement.dataset.theme);
  expect(await theme()).toBe('light');
  for (const name of ['light', 'dark']) {
    if (name === 'dark') await panel.getByRole('button', { name: 'Use dark theme' }).click();
    await panel.reload();
    expect(await theme()).toBe(name);
    await expect(panel.getByRole('button', { name: `Use ${name === 'dark' ? 'light' : 'dark'} theme` })).toBeVisible();
    for (const id of ['record', 'context', 'generate', 'results', 'automation', 'tools', 'settings']) {
      await panel.locator(`#tab-${id}`).click();
      if (id === 'record') await panel.locator('.login-toggle').click();
      if (id === 'results') await panel.locator('.case-title button').first().click();
      await panel.evaluate((x) => { for (const d of document.querySelectorAll(`#panel-${x} details`)) d.open = true; }, id);
      await panel.mouse.move(0, 0);
      const { n, low } = await lowContrast(panel);
      expect(n).toBeGreaterThan(10);
      expect(low, `${id}, ${name}`).toEqual([]);
      expect(await panel.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${id}, ${name}`).toBe(true);
    }
  }
  expect(consoleErrors).toEqual([]);
});

test('T42 T46 every tab: cards that are not nested, at most one filled button, table headers that stay in view', async ({ context, sw, extensionId, consoleErrors }) => {
  const panel = await openWithLogin(context, sw, extensionId, consoleErrors);
  await panel.setViewportSize({ width: 360, height: 640 });
  const filled = { context: 'Go to Generate', generate: 'Generate test cases', results: 'Generate scripts', automation: 'Generate Playwright TypeScript', tools: 'Draft bug report', settings: 'Save key' };
  for (const [id, name] of Object.entries(filled)) {
    await panel.locator(`#tab-${id}`).click();
    const tab = panel.locator(`#panel-${id}`);
    await expect(tab.locator('.btn-primary')).toHaveText([name]);
    await expect(tab.locator('.card').first()).toBeVisible();
    await expect(tab.locator('.card .card, .card .case, .case .card')).toHaveCount(0);
    if (id === 'tools' || id === 'settings') continue;
    // The footer is at the bottom edge while the tab scrolls.
    expect(Math.round(await tab.locator('.next-step:visible').evaluate((e) => innerHeight - e.getBoundingClientRect().bottom)), id).toBe(0);
  }
  await panel.locator('#tab-automation').click();
  const box = panel.locator('#verify-section .table-scroll');
  await box.evaluate((e) => { e.scrollTop = 200; });
  expect(await box.evaluate((e) => [e.scrollTop > 0, Math.round(e.querySelector('thead th').getBoundingClientRect().top - e.getBoundingClientRect().top)])).toEqual([true, 1]);
  expect(consoleErrors).toEqual([]);
});

test('T45 login steps share one row that opens; moving a step into it keeps the focus on the step', async ({ context, sw, extensionId, consoleErrors }) => {
  const panel = await openWithLogin(context, sw, extensionId, consoleErrors);
  const row = panel.getByRole('button', { name: 'Login · 4 steps · not sent' });
  const inside = panel.getByRole('list', { name: 'Login steps' }).getByRole('listitem');
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(inside).toHaveCount(0);
  await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toBeFocused();
  await expect(inside).toHaveCount(4);
  await expect(inside.nth(1)).toContainText('login, not sent');
  await row.click();
  await expect(inside).toHaveCount(0);
  // Step 5 is the first step after the login. Moved up, it splits the login; both keep their steps and numbers.
  const moved = await sw.evaluate(async () => (await chrome.storage.local.get('recording')).recording.events[4].id);
  await panel.getByRole('button', { name: 'Edit step 5', exact: true }).focus();
  await panel.keyboard.press('Alt+ArrowUp');
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('recording')).recording.events[3].id)).toBe(moved);
  await expect(panel.getByRole('button', { name: 'Edit step 4', exact: true })).toBeFocused();
  expect(consoleErrors).toEqual([]);
});

test('T42 an info button explains by keyboard and by mouse; the footer never covers the last row', async ({ context, sw, extensionId, consoleErrors }) => {
  const panel = await openWithLogin(context, sw, extensionId, consoleErrors);
  await panel.setViewportSize({ width: 360, height: 640 });
  const info = panel.getByRole('button', { name: 'How to change and reorder steps' });
  const tip = panel.getByRole('tooltip');
  await expect(tip).toHaveCount(0);
  await panel.setViewportSize({ width: 360, height: 300 }); // the button is below the edge: focusing it scrolls
  await info.focus();
  await expect(tip).toContainText('Alt+Up and Alt+Down');
  await expect(tip).toBeInViewport({ ratio: 1 });
  await panel.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await panel.setViewportSize({ width: 360, height: 640 });
  await info.hover();
  await expect(tip).toBeVisible();
  await tip.hover(); // the pointer can move onto the text
  await panel.waitForTimeout(250);
  await expect(tip).toBeVisible();
  await panel.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);

  await expect(panel.locator('.next-summary')).toHaveText('22 steps · Local page');
  await panel.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const [last, bar] = await panel.evaluate(() => [document.getElementById('library').getBoundingClientRect().bottom, document.getElementById('next-record').getBoundingClientRect().top]);
  expect(last).toBeLessThanOrEqual(bar);
  expect(consoleErrors).toEqual([]);
});
