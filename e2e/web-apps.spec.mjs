// Decisions T16 to T20: what real web apps do that the demo app does not. The markup follows the OrangeHRM demo
// (unlinked labels, a drop-down that takes its choice on mouse down) and is written in this file.
import { test, expect, openFixture, openPanel, startRecording, stopRecording, storage, waitForStorage } from './fixtures.mjs';

/** A form group of that app: the label is not linked to its field. */
const group = (label, field) => `<div class="group"><div class="lw"><label>${label}</label></div><div>${field}</div></div>`;
const FORM = `<form>${group('Username', '<input class="i">')}
  ${group('User Role', '<div class="wrap"><div class="text"><div class="value" tabindex="0">-- Select --</div></div><div class="slot"></div></div>')}
  ${group('Employee Name', '<input class="i" placeholder="Type for hints...">')}
  <button type="submit">Search</button></form>`;

/** Put the form on the page. The list opens on click; a choice is taken on mouse down, which removes the list. */
const showForm = (page, html = FORM) => page.evaluate((h) => {
  document.body.innerHTML = h;
  document.querySelector('form').addEventListener('submit', (e) => e.preventDefault());
  const value = document.querySelector('.value');
  if (!value) return;
  value.addEventListener('click', () => {
    const slot = document.querySelector('.slot');
    slot.innerHTML = '<div role="listbox"><div role="option">Admin</div><div role="option">ESS</div></div>';
    for (const o of slot.querySelectorAll('[role=option]')) o.addEventListener('mousedown', () => { value.textContent = o.textContent; slot.innerHTML = ''; });
  });
}, html);

async function record(context, sw, extensionId, consoleErrors, run) {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  await showForm(page);
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await startRecording(panel, sw);
  await page.bringToFront();
  await run(page);
  await panel.bringToFront();
  return { rec: await stopRecording(panel, sw), panel };
}

test('decisions T16 T17 T18 a choice made on mouse down is recorded, unlinked labels name the fields, one step per click', async ({ context, sw, extensionId, consoleErrors }) => {
  const { rec, panel } = await record(context, sw, extensionId, consoleErrors, async (page) => {
    await page.locator('input').first().fill('Pat');
    await page.locator('.value').click();
    await page.getByRole('option', { name: 'Admin' }).click();
    await expect(page.locator('.value')).toHaveText('Admin');
    await page.getByRole('button', { name: 'Search' }).click();
    await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.target && e.target.accessibleName === 'Search'));
    await page.waitForTimeout(300); // a submit step, were there one, would follow the click
  });
  const steps = rec.events.filter((e) => !['navigate', 'observe'].includes(e.type));
  expect(steps.map((e) => [e.type, e.target.near || '', e.target.accessibleName])).toEqual([
    ['change', 'Username', ''], ['click', 'User Role', '-- Select --'], ['click', '', 'Admin'], ['click', '', 'Search']]);
  expect(steps[0].target.candidates[0]).toMatchObject({ strategy: 'xpath', value: '//label[normalize-space(.)="Username"]/following::input[1]', matchCount: 1 });
  expect(steps[1].target.candidates[0]).toMatchObject({ strategy: 'xpath', value: '//label[normalize-space(.)="User Role"]/following::div[@tabindex="0"][1]' });
  expect(steps[2].target.candidates[0]).toMatchObject({ strategy: 'role', role: 'option', name: 'Admin' });
  await expect(panel.getByText('Enter "Pat" in textbox "Username"')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('decision T16 an option that stays until the click is recorded once, and a press that is dragged away is no choice', async ({ context, sw, extensionId, consoleErrors }) => {
  const { rec } = await record(context, sw, extensionId, consoleErrors, async (page) => {
    await page.evaluate(() => { document.body.innerHTML = '<div role="listbox" aria-label="Size"><div role="option">Small</div><div role="option">Large</div></div><p>Text</p>'; });
    await page.getByRole('option', { name: 'Small' }).click();
    const box = await page.getByRole('option', { name: 'Large' }).boundingBox();
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(box.x + 5, box.y + 30);
    await page.mouse.up();
    await page.waitForTimeout(300);
  });
  expect(rec.events.filter((e) => e.type === 'click' && e.target.role === 'option').map((e) => e.target.accessibleName)).toEqual(['Small']);
});

test('decision T17 no label is guessed: another field between, a linked label, a label of a second field with the same text', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  const near = async (html) => {
    await page.evaluate((h) => { document.body.innerHTML = h; }, `<div>${html}</div>`);
    const snap = await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'sw:snapshot' }, { frameId: 0 }), tabId);
    return snap.fields.map((f) => [f.label, (f.locators || []).map((l) => l.strategy === 'xpath' ? l.value : l.strategy)]);
  };
  const xp = (label) => `//label[normalize-space(.)="${label}"]/following::input[1]`;
  expect(await near(group('City', '<input>'))).toEqual([['City', [xp('City')]]]);
  // A required marker stays in the XPath (it is on the page) and leaves the name.
  expect(await near(group('City <span>*</span>', '<input>'))).toEqual([['City', [xp('City *')]]]);
  expect(await near('<label>Range</label><input placeholder="From"><input placeholder="To">')).toEqual([['Range', ['role']], ['To', ['role']]]);
  expect(await near('<label for="a">Linked</label><input id="a" name="a"><input placeholder="Other">')).toEqual([['Linked', ['role', 'id']], ['Other', ['role']]]);
  // The same label twice: the XPath would find two fields, so it is not offered.
  expect(await near(group('City', '<input name="c1">') + group('Town', '<input>') + group('City', '<input placeholder="x">'))).toEqual([['City', ['name']], ['Town', [xp('Town')]]]);
});

test('decision T19 a page that loads late is read again until it shows something', async ({ context, sw, extensionId, consoleErrors }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  await page.evaluate(() => { document.body.innerHTML = '<p>Loading</p>'; });
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await startRecording(panel, sw);
  await waitForStorage(sw, 'recording', (r) => r.snapshots.length === 1 && !r.snapshots[0].fields.length);
  await page.evaluate(() => { document.body.innerHTML = '<label for="n">Name</label><input id="n">'; });
  const rec = await waitForStorage(sw, 'recording', (r) => r.snapshots.length === 1 && r.snapshots[0].fields.length === 1);
  expect(rec.snapshots[0].fields[0].label).toBe('Name');
  await stopRecording(panel, sw);
  expect((await storage(sw, 'recording')).snapshots).toHaveLength(1);
});
