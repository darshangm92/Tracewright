// Phase 3 recorder end to end: REC-13 interactions, REC-14 grid edits and clicks in grids.
import { test, expect, openFixture, openPanel, waitForStorage, startRecording, stopRecording } from './fixtures.mjs';

const pick = (e) => ({ type: e.type, name: e.target && (e.target.accessibleName || e.target.text) });

test('REC-13 hover, double-click, native and pointer drag, upload are recorded as single steps', async ({ context, sw, extensionId, consoleErrors }) => {
  const { page, tabId } = await openFixture(context, sw, '/interactions');
  page.on('pageerror', (e) => consoleErrors.push(`page: ${e.message}`));
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await startRecording(panel, sw);
  await page.bringToFront();

  // Hover: rest on a button with aria-haspopup; the menu appears; then pick an item.
  await page.getByRole('button', { name: 'More actions' }).hover();
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.type === 'hover'));
  await page.getByRole('menuitem', { name: 'Change Owner' }).click();
  // Double-click folds its two clicks.
  await page.getByRole('button', { name: 'Rename Acme Corp' }).dblclick();
  // Native drag and drop.
  await page.getByText('Low', { exact: true }).dragTo(page.getByText('High', { exact: true }));
  // Pointer drag: press, move more than 30 px, release over another list.
  const a = await page.getByText('Card A').boundingBox();
  const b = await page.getByRole('list', { name: 'Won' }).boundingBox();
  await page.mouse.move(a.x + 10, a.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 20, b.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('list', { name: 'Won' }).getByText('Card A')).toBeVisible();
  // A short pointer movement on text is not a drag.
  const t = await page.getByRole('heading', { name: 'Board' }).boundingBox();
  await page.mouse.move(t.x + 2, t.y + 5);
  await page.mouse.down();
  await page.mouse.move(t.x + 20, t.y + 5);
  await page.mouse.up();
  // Upload: names and sizes only.
  await page.getByLabel('Attachment').setInputFiles([{ name: 'quote.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(2048) }]);
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.type === 'upload'));
  await panel.bringToFront();
  const rec = await stopRecording(panel, sw);
  const user = rec.events.filter((e) => e.type !== 'observe' && e.type !== 'navigate');
  expect(user.map(pick)).toEqual([
    { type: 'hover', name: 'More actions' },
    { type: 'click', name: 'Change Owner' },
    { type: 'dblclick', name: 'Rename Acme Corp' },
    { type: 'drag', name: 'Low' },
    { type: 'drag', name: 'Card A' },
    { type: 'click', name: 'Board' }, // under 30 px: a click, not a drag
    { type: 'upload', name: 'Attachment' },
  ]);
  expect(user[0].popup).toBe('menu');
  expect(user[3]).toMatchObject({ method: 'native', dropTarget: expect.objectContaining({ text: 'High' }) });
  expect(user[4]).toMatchObject({ method: 'pointer', dropTarget: expect.objectContaining({ accessibleName: 'Won' }) });
  expect(user[6].files).toEqual([{ name: 'quote.pdf', size: 2048 }]);
  expect(JSON.stringify(user[6])).not.toContain('application/pdf');

  // The step list describes them.
  const steps = panel.getByRole('list', { name: 'Recorded steps' });
  await expect(steps.getByText('Hover over button "More actions" (menu opens)')).toBeVisible();
  await expect(steps.getByText('Drag listitem "Card A" to list "Won"')).toBeVisible();
  await expect(steps.getByText('Upload 1 file (quote.pdf 2 KB) in input "Attachment"')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('REC-14 datatable inline edit, data checkbox and row selection keep the row key', async ({ context, sw, extensionId, consoleErrors }) => {
  const { page, tabId } = await openFixture(context, sw, '/interactions');
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await startRecording(panel, sw);
  await page.bringToFront();
  // The pencil opens an editor panel outside the cell; Enter commits.
  await page.getByTitle('Edit Quantity: Widget Premium').click();
  await page.locator('#ie-input').fill('7');
  await page.locator('#ie-input').press('Enter');
  // Escape cancels: no step.
  await page.getByTitle('Edit Quantity: Widget Standard').click();
  await page.locator('#ie-input').fill('99');
  await page.locator('#ie-input').press('Escape');
  await page.getByRole('row', { name: /WID-200/ }).getByLabel('Taxable').check();
  await page.getByLabel('Select item 1').check();
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.type === 'check'));
  await panel.bringToFront();
  const rec = await stopRecording(panel, sw);
  const user = rec.events.filter((e) => e.type !== 'observe' && e.type !== 'navigate');
  // The Edit buttons are steps of their own; the edit follows, or nothing after Escape.
  expect(user.filter((e) => e.type === 'click').map((e) => [e.target.title, e.rowKey])).toEqual([['Edit Quantity: Widget Premium', 'WID-200'], ['Edit Quantity: Widget Standard', 'WID-100']]);
  const edits = user.filter((e) => e.type !== 'click');
  expect(edits).toHaveLength(3);
  expect(edits[0]).toMatchObject({ type: 'gridEdit', rowKey: 'WID-200', rowLabel: 'Widget Premium', column: 'Quantity', oldValue: '5', newValue: '7' });
  expect(edits[1]).toMatchObject({ type: 'gridEdit', rowKey: 'WID-200', column: 'Taxable', oldValue: 'unchecked', newValue: 'checked' });
  expect(edits[2]).toMatchObject({ type: 'check', checked: true, rowKey: 'WID-100', rowLabel: 'Widget Standard' });
  await expect(panel.getByText('Edit "Quantity" of line "WID-200" (Widget Premium) from "5" to "7"')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('REC-14 a cart editor in a frame: grid edits, buttons and a product picked by its checkbox', async ({ context, sw, extensionId, consoleErrors }) => {
  const { page, tabId } = await openFixture(context, sw, '/cart');
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  const frame = page.frameLocator('iframe[title="Cart editor"]');
  await expect(frame.getByRole('button', { name: 'Calculate' })).toBeVisible();
  await startRecording(panel, sw);
  await page.bringToFront();
  await frame.locator('[name=disc-2]').fill('15');
  await frame.locator('[name=disc-2]').press('Tab');
  await frame.getByRole('button', { name: 'Calculate' }).click();
  await frame.getByRole('button', { name: 'Add Products' }).click();
  await frame.getByPlaceholder('Search Products').fill('Widget');
  await frame.getByLabel('Select WID-300').check();
  await frame.getByRole('button', { name: 'Select' }).click();
  await expect(frame.getByRole('button', { name: 'Calculate' })).toBeVisible();
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.type === 'click' && e.target.accessibleName === 'Select'));
  await panel.bringToFront();
  const rec = await stopRecording(panel, sw);
  const user = rec.events.filter((e) => e.type !== 'observe' && e.type !== 'navigate');
  expect(user.map((e) => [e.type, e.target.accessibleName])).toEqual([
    ['gridEdit', 'Additional Disc. (%)'], ['click', 'Calculate'], ['click', 'Add Products'], ['change', 'Search Products'], ['check', 'Select WID-300'], ['click', 'Select'],
  ]);
  expect(user[0]).toMatchObject({ rowKey: 'WID-200', column: 'Additional Disc. (%)', columnField: 'discount', oldValue: '0', newValue: '15' });
  expect(user[4]).toMatchObject({ rowKey: 'WID-300', rowLabel: 'Widget Lite', checked: true });
  expect(consoleErrors).toEqual([]);
});

test('REC-02 REC-14 nested open shadow roots: toolbar, rows and row actions in roots of their own, /cart-nested', async ({ context, sw, extensionId, consoleErrors }) => {
  const { page, tabId } = await openFixture(context, sw, '/cart-nested');
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  const frame = page.frameLocator('iframe[title="Cart editor"]');
  await expect(frame.getByRole('button', { name: 'Calculate' })).toBeVisible();
  // A plain document query finds no toolbar button.
  expect(await page.frames()[1].evaluate(() => document.querySelectorAll('c-button').length)).toBe(0);
  await startRecording(panel, sw);
  await page.bringToFront();
  const row = (i) => frame.locator(`cart-table-row[data-index="${i}"]`);
  await row(1).getByRole('spinbutton', { name: 'Quantity' }).fill('7');
  await row(1).getByRole('spinbutton', { name: 'Quantity' }).press('Tab');
  await frame.getByRole('button', { name: 'Calculate' }).click();
  await row(0).locator('cart-line-actions button[name="Clone Line"]').click();
  await row(2).locator('cart-line-actions button[name="Reconfigure Line"]').click();
  await frame.getByRole('button', { name: 'Add Products' }).click();
  await frame.getByPlaceholder('Search Products').fill('Hub');
  await frame.getByLabel('Select HUB-500').check();
  await frame.getByRole('button', { name: 'Select', exact: true }).click();
  await frame.getByRole('button', { name: 'Apply Rules' }).click();
  await frame.locator('c-button#pcSave').click();
  await expect(frame.getByRole('button', { name: 'Calculate' })).toBeVisible();
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.type === 'click' && e.target.accessibleName === 'Save'));
  await panel.bringToFront();
  const rec = await stopRecording(panel, sw);
  const user = rec.events.filter((e) => e.type !== 'observe' && e.type !== 'navigate');
  expect(user.map((e) => [e.type, e.target.name || e.target.accessibleName, e.rowKey || ''])).toEqual([
    ['gridEdit', 'Quantity', 'WID-200'],
    ['click', 'Calculate', ''],
    ['click', 'Clone Line', 'WID-100'],
    ['click', 'Reconfigure Line', 'HUB-500'],
    ['click', 'Add Products', ''],
    ['change', 'Search Products', ''],
    ['check', 'Select HUB-500', ''],
    ['click', 'Select', ''],
    ['click', 'Apply Rules', ''],
    ['click', 'Save', ''],
  ]);
  // The header text is rendered upper case; the field comes from data-field.
  expect(user[0]).toMatchObject({ rowKeyFrom: 'column', rowLabel: 'Widget Premium', column: 'QUANTITY', columnField: 'quantity', oldValue: '5', newValue: '7' });
  expect(user[1].framePath).toEqual([expect.objectContaining({ selector: 'iframe[name="cart-frame"]', src: '/cart-nested' })]);
  await expect(panel.getByText(/of line "WID-200" \(Widget Premium\) from "5" to "7"/)).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('REC-14 a click on a table row or cell is a step when the page shows it reacts to one; a click that only opens a cell editor is not', async ({ context, sw, extensionId, consoleErrors }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  const table = (id, code, attrs = '') => `<table id="${id}"><thead><tr><th>Order</th><th>Customer</th></tr></thead><tbody><tr ${attrs}><td>${code}</td><td>Acme</td></tr></tbody></table>`;
  await page.evaluate((h) => { document.body.innerHTML = h; }, `${table('plain', 'ORD-A')}${table('hand', 'ORD-B', 'style="cursor:pointer"')}${table('focus', 'ORD-C', 'tabindex="0"')}<button>Done</button>`);
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);
  await startRecording(panel, sw);
  await waitForStorage(sw, 'recording', (r) => r.snapshots.length >= 1);
  await page.bringToFront();
  for (const id of ['plain', 'hand', 'focus']) await page.locator(`#${id} tbody td`).first().click();
  await page.getByRole('button', { name: 'Done' }).click();
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.type === 'click' && e.target.accessibleName === 'Done'));
  await panel.bringToFront();
  const rec = await stopRecording(panel, sw);
  expect(rec.events.filter((e) => e.type === 'click').map((e) => [e.target.text, e.rowKey || ''])).toEqual([['ORD-B', 'ORD-B'], ['ORD-C', 'ORD-C'], ['Done', '']]);
  expect(consoleErrors).toEqual([]);
});
