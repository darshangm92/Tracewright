// SF-05 / owner decision 120: picklists and labelled values in the page snapshot. A picklist is often a button of role
// combobox, not a <select>: its value is the button's own text and its state the button's own state. The forms are the demo
// app's or are written in this file.
import { test, expect, openFixture } from './fixtures.mjs';

/** The snapshot as the recorder asks for it. */
const snapshot = (sw, tabId) => sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'sw:snapshot' }, { frameId: 0 }), tabId);
const fields = async (sw, tabId) => (await snapshot(sw, tabId)).fields;
const row = (f) => [f.label, f.name, f.required, f.readOnly, f.value];

test('SF-05 decision 120 a picklist: own value, editable, read-only only when disabled', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/orders/new');
  const button = page.getByRole('combobox', { name: /Stage/ });
  await expect(button).toBeVisible();
  const stage = async () => { const l = (await fields(sw, tabId)).filter((f) => f.label === 'Stage'); expect(l).toHaveLength(1); return l[0]; };
  const want = { label: 'Stage', name: '', required: true, readOnly: false, value: '--None--' };
  expect(await stage()).toMatchObject(want);
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(await stage(), 'list open').toMatchObject(want);
  await page.getByRole('option', { name: 'Confirmed', exact: true }).click();
  expect(await stage(), 'after a choice').toMatchObject({ ...want, value: 'Confirmed' });
  // Both ways to disable the button.
  await button.evaluate((b) => b.setAttribute('aria-disabled', 'true'));
  expect((await stage()).readOnly, 'aria-disabled').toBe(true);
  await button.evaluate((b) => { b.setAttribute('aria-disabled', 'false'); b.disabled = true; });
  expect((await stage()).readOnly, 'disabled').toBe(true);
});

test('SF-05 decision 120 every control of the form is in the snapshot once, with its state and value', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/orders/new');
  await expect(page.getByRole('dialog', { name: 'New Order' })).toBeVisible();
  const all = (stage) => [
    ['Order Name', '', true, false, ''], ['Customer Name', '', false, false, ''], ['Delivery Date', '', true, false, ''], ['Stage', '', true, false, stage],
    ['Description', '', false, false, ''], ['Contact Email', '', false, false, ''], ['Partner Portal Password', 'partnerPassword', false, false, '<MASKED>'], ['Private', 'private', false, false, 'unchecked'],
    ['Sales Channel', 'SalesChannel', false, false, '--None--'], ['Amount', 'amount', false, false, ''], ['Private Note', 'privateNote', false, false, '']];
  expect((await fields(sw, tabId)).map(row)).toEqual(all('--None--'));
  await page.getByRole('combobox', { name: /Stage/ }).click();
  expect((await fields(sw, tabId)).map(row), 'list open').toEqual(all('--None--'));
  await page.getByRole('option', { name: 'Confirmed' }).click();
  expect((await fields(sw, tabId)).map(row)).toEqual(all('Confirmed'));
});

test('SF-05 labelled read-only values (dt and dd) follow the controls; a sensitive label masks its value; a control in a dd is listed once', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  await page.evaluate(() => { document.body.innerHTML = '<label for="q">Search</label><input id="q" name="q" value="abc"><dl><dt>Customer:</dt><dd>Acme Corp</dd><dt>Card Number</dt><dd>4000 0566</dd><dt>Status</dt><dd><label for="s">Status</label><select id="s" name="status"><option>Open</option></select></dd><dt style="display:none">Gone</dt><dd style="display:none">x</dd></dl>'; });
  expect((await fields(sw, tabId)).map(row)).toEqual([
    ['Search', 'q', false, false, 'abc'], ['Status', 'status', false, false, 'Open'], ['Customer', '', false, true, 'Acme Corp'], ['Card Number', '', false, true, '<MASKED>']]);
});

/** A picklist button. */
const pick = (value, attrs = '') => `<button type="button" role="combobox" aria-haspopup="listbox" ${attrs}>${value}</button>`;

test('SF-05 SEC-02 decisions 120 and 124 a picklist with a sensitive label or name attribute is masked, also in the button names', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  await page.evaluate((h) => { document.body.innerHTML = h; }, [
    pick('Hidden one', 'aria-label="Card Type"'),
    pick('Hidden two', 'name="tokenKind" aria-label="Kind"'),
    `<label for="p">Secret Question</label>${pick('Hidden three', 'id="p"')}`,
    `<label for="q">Priority</label>${pick('High', 'id="q"')}`,
    // Decision 124: a button that names itself through aria-labelledby (its label, then its own text).
    `<span id="sa">Secret Answer</span>${pick('Hidden four', 'id="sb" aria-labelledby="sa sb"')}`,
  ].join(''));
  const snap = await snapshot(sw, tabId);
  expect(snap.fields.map((f) => [f.label, f.value])).toEqual([['Card Type', '<MASKED>'], ['Kind', '<MASKED>'], ['Secret Question', '<MASKED>'], ['Priority', 'High'], ['Secret Answer', '<MASKED>']]);
  expect(snap.buttons).toContain('Secret Answer');
  expect(JSON.stringify(snap)).not.toContain('Hidden');
});

test('SF-05 decision 120 no picklist is listed twice, none without a label, and an input comes first', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  const show = async (html) => { await page.evaluate((h) => { document.body.innerHTML = h; }, html); return (await fields(sw, tabId)).map((f) => [f.label, f.name, f.readOnly, f.value]); };
  // An input and a picklist of the same name: the first one in the page is the field.
  expect(await show(`<label for="i">Related To</label><input id="i" name="related" value="Acme"><label for="k">Related To</label>${pick('Customers', 'id="k"')}`)).toEqual([['Related To', 'related', false, 'Acme']]);
  // Two picklists with one label: once, as for inputs. Without a label: not at all.
  expect(await show(`<label for="a">Origin</label>${pick('Web', 'id="a"')}<label for="b">Origin</label>${pick('Phone', 'id="b"')}${pick('10')}`)).toEqual([['Origin', '', false, 'Web']]);
  // A label that contains the button, or names it as a part: the value does not become part of the label.
  expect(await show(`<label>Language ${pick('English')}</label><span id="l">Time Zone</span>${pick('UTC', 'id="z" aria-labelledby="l z"')}`)).toEqual([['Language', '', false, 'English'], ['Time Zone', '', false, 'UTC']]);
  // A hidden copy does not count.
  expect(await show(`<div style="display:none"><label for="h">Origin</label>${pick('Web', 'id="h"')}</div>`)).toEqual([]);
});

test('SF-05 decision 124 a dialog over the page: its fields come first, once, with the dialog\'s values', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  const show = async (html) => { await page.evaluate((h) => { document.body.innerHTML = h; }, html); return (await fields(sw, tabId)).map(row); };
  const text = (id, label, name, value) => `<label for="${id}">${label}</label><input id="${id}" name="${name}" value="${value}">`;
  const page1 = `${text('n1', 'Order Name', 'name', 'Old order')}${text('d1', 'Delivery Date', 'date', '12/01/2026')}${text('a1', 'Amount', 'amount', '5000')}`;
  const dialog = (attrs, name, date) => `<div role="dialog" aria-label="Edit order" ${attrs}>${text('n2', 'Order Name', 'name', name)}${text('d2', 'Delivery Date', 'date', date)}</div>`;
  const f = (label, name, value) => [label, name, false, false, value];
  const plain = [f('Order Name', 'name', 'Old order'), f('Delivery Date', 'date', '12/01/2026'), f('Amount', 'amount', '5000')];
  expect(await show(page1), 'no dialog').toEqual(plain);
  expect(await show(page1 + dialog('', 'New order', '12/24/2026')), 'one dialog').toEqual([f('Order Name', 'name', 'New order'), f('Delivery Date', 'date', '12/24/2026'), f('Amount', 'amount', '5000')]);
  expect(await show(page1 + dialog('style="display:none"', 'New order', '12/24/2026')), 'hidden dialog').toEqual(plain);
  // Two dialogs: the last one comes first; what only the first has follows.
  const second = `<div role="dialog" aria-label="Quick edit">${text('n3', 'Order Name', 'name', 'Newest order')}</div>`;
  expect(await show(page1 + dialog('', 'New order', '12/24/2026') + second), 'two dialogs').toEqual([f('Order Name', 'name', 'Newest order'), f('Delivery Date', 'date', '12/24/2026'), f('Amount', 'amount', '5000')]);
});

test('decision T8 the snapshot records what a field allows; a masked field shows no choices', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  await page.evaluate(() => {
    document.body.innerHTML = `<label for="q">Quantity</label><input id="q" type="number" min="1" max="99" step="1" value="2">
      <label for="c">Code</label><input id="c" minlength="3" maxlength="8" pattern="[A-Z]+">
      <div role="spinbutton" aria-label="Guests" aria-valuemin="1" aria-valuemax="6" tabindex="0">2</div>
      <label for="s">Channel</label><select id="s">${Array.from({ length: 18 }, (_, i) => `<option>Option ${i}</option>`).join('')}</select>
      <label for="k">Secret Question</label><select id="k"><option>Hidden pet</option></select>
      <label for="n">Note</label><input id="n">`;
  });
  const snap = await snapshot(sw, tabId);
  const limits = Object.fromEntries(snap.fields.map((f) => [f.label, f.limits]));
  expect(limits.Quantity).toEqual({ type: 'number', min: '1', max: '99', step: '1' });
  expect(limits.Code).toEqual({ minLength: '3', maxLength: '8', pattern: '[A-Z]+' });
  expect(limits.Channel.options).toHaveLength(15);
  expect(limits.Channel.moreOptions).toBe(3);
  expect(limits.Note).toBeUndefined();
  expect(JSON.stringify(snap)).not.toContain('Hidden pet');
});

test('decision T9 T10 the snapshot carries locators that are unique on the page, and the values the app marks', async ({ context, sw }) => {
  const { page, tabId } = await openFixture(context, sw, '/errors');
  await page.evaluate(() => {
    document.body.innerHTML = `<label for="q1">Quantity</label><input id="q1" type="number" data-test="quantity">
      <input aria-label="Coupon" data-test="product-01MAJWE4Y4Q23WGCE0QSW3CGZS" id="01MAJWE4Y4Q23WGCE0QSW3CGZS">
      <input aria-label="Size" name="size-a" data-test="size"><input aria-label="Size" name="size-b" data-test="size">
      <div data-test="cart"><span data-test="cart-total">$117.00</span><span data-test="line">1</span><span data-test="line">2</span></div>
      <span data-test="card-number">4000 0566</span><a href="/x" data-test="home-link">Home</a><p style="display:none" data-test="gone">x</p>
      <div id="open"></div><div id="closed"></div>`;
    document.getElementById('open').attachShadow({ mode: 'open' }).innerHTML = '<input aria-label="In open root" name="inopen">';
    document.getElementById('closed').attachShadow({ mode: 'closed' }).innerHTML = '<input aria-label="In closed root" name="inclosed">';
  });
  const snap = await snapshot(sw, tabId);
  const by = Object.fromEntries(snap.fields.map((f) => [f.label, f]));
  expect(by.Quantity.role).toBe('spinbutton');
  expect(by.Quantity.locators).toEqual([
    { strategy: 'role', role: 'spinbutton', value: 'spinbutton', name: 'Quantity', exact: true },
    { strategy: 'testid', attr: 'data-test', value: 'quantity', css: '[data-test="quantity"]' }]);
  // T10: an attribute that holds a ULID is a record's, not the element's.
  expect(by.Coupon.locators.map((l) => l.strategy)).toEqual(['role']);
  // Two fields named "Size": neither the name nor the shared test attribute is unique; the name attribute is.
  expect(by.Size.locators).toEqual([{ strategy: 'name', value: 'size-a', css: 'input[name="size-a"]' }]);
  expect(by['In open root'].inShadow).toBe(true);
  if (by['In closed root']) expect(by['In closed root'].locators).toBeUndefined();
  expect(snap.fields.some((f) => 'accName' in f)).toBe(false);
  // Shown values: marked, visible, unique, no control; a sensitive one is masked.
  expect(snap.shown.map((x) => [x.name, x.text])).toEqual([['cart-total', '$117.00'], ['card-number', '<MASKED>']]);
  expect(snap.shown[0].locators).toEqual([{ strategy: 'testid', attr: 'data-test', value: 'cart-total', css: '[data-test="cart-total"]' }]);
});
