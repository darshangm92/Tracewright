// Decisions T8 to T19: field limits, locators in the page snapshot, ULIDs, missing locators, message locators, the click
// to the login page and page-by-page verification.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siteConfig, pageUrl } from '../shared/dual.js';
import { limitsText, formatSnapshot } from '../background/prompts/testcases.js';
import { buildGenerationRequest, generationOptions } from '../background/generate-input.js';
import { mergeSettings } from '../shared/settings.js';
import { pageSnapshots } from '../background/automate-input.js';
import { groundingEvidence, groundLocator } from '../shared/grounding.js';
import { processAutomation, splitLoginSteps, mergeRuns } from '../shared/automation.js';
import { expectedContext, judge, carryResults, verifySummary } from '../shared/verify-check.js';
import { describeEvent } from '../shared/steps.js';
import { locatorHint } from '../shared/locator-hints.js';
import { foldEvent } from '../background/events.js';
import { groundCases } from '../shared/case-grounding.js';

const HOST = 'https://shop.example.test';
const ULID = '01MAJWE4Y4Q23WGCE0QSW3CGZS';
const roleLoc = (role, name) => ({ strategy: 'role', role, value: role, name, exact: true });
const testLoc = (v) => ({ strategy: 'testid', attr: 'data-test', value: v, css: `[data-test="${v}"]` });
const product = { url: `${HOST}/product/${ULID}`, fields: [{ label: 'Quantity', name: '', role: 'spinbutton', value: '1', limits: { type: 'number', min: '1', max: '99' }, locators: [roleLoc('spinbutton', 'Quantity'), testLoc('quantity')] }], shown: [{ name: 'unit-price', text: '58.48', locators: [testLoc('unit-price')] }] };
const cart = { url: `${HOST}/checkout`, fields: [], shown: [{ name: 'cart-total', text: '$117.00', locators: [testLoc('cart-total')] }] };
const login = { url: `${HOST}/auth/login`, fields: [{ label: 'Email', name: 'email' }, { label: 'Password', name: 'password', password: true }] };

test('decision T8 the limits in words; a field without limits adds nothing', () => {
  assert.equal(limitsText(product.fields[0]), 'number; min 1; max 99');
  assert.equal(limitsText({ limits: { minLength: '3', maxLength: '8', pattern: '[A-Z]+', step: 'any' } }), 'at least 3 characters; at most 8 characters; pattern [A-Z]+');
  assert.equal(limitsText({ limits: { options: ['A', 'B'], moreOptions: 3 } }), 'choices: A, B and 3 more');
  assert.equal(limitsText({}), '');
  const text = formatSnapshot({ fields: [product.fields[0], { label: 'Note', value: '' }], shown: cart.shown });
  assert.match(text, /- Quantity \| \? \| optional \| editable \| 1 \| number; min 1; max 99\n- Note \| \? \| optional \| editable \| \n/);
  assert.match(text, /Shown values: cart-total = "\$117\.00"/);
});

test('decision T10 a ULID in a path is a record ID, in any case; an attribute that holds one is unstable', () => {
  const route = (id) => pageUrl.parsePageUrl(`${HOST}/product/${id}`, siteConfig).route;
  assert.equal(route(ULID), '/product/:id');
  assert.equal(route(ULID.toLowerCase()), '/product/:id');
  assert.equal(route('combination-pliers'), '/product/combination-pliers');
  const unstable = (v) => siteConfig.unstablePatterns.some((p) => new RegExp(p, 'i').test(v));
  for (const v of [`product-${ULID}`, `quantity-${ULID.toLowerCase()}`, ULID]) assert.equal(unstable(v), true, v);
  for (const v of ['cart-total', 'internationalizationsettings', 'add-to-cart']) assert.equal(unstable(v), false, v);
});

test('decision T9 one snapshot per page, newest page first; pages with nothing to offer are left out', () => {
  const rec = { snapshots: [{ ...product, url: `${HOST}/product/${ULID.replace('1', '2')}`, fields: [] }, product, { url: `${HOST}/about`, fields: [] }, cart] };
  const pages = pageSnapshots(rec, siteConfig);
  assert.deepEqual(pages.map((p) => p.page), ['/checkout', '/product/:id']);
  assert.equal(pages[1].fields.length, 1, 'the newest snapshot of the page');
});

const alert = { type: 'observe', kind: 'toast', url: `${HOST}/product/${ULID}`, text: 'Product added to shopping cart.', selector: '[role="alert"]', framePath: [] };
const evidence = () => groundingEvidence({ steps: [alert], snapshots: pageSnapshots({ snapshots: [product, cart] }, siteConfig), framework: 'playwright', language: 'TypeScript' });
const verdict = (loc) => groundLocator({ steps: [], ...loc }, evidence());

test('decision T9 a locator of the page snapshot is recorded evidence; the wrong role is not', () => {
  assert.equal(verdict({ strategy: 'css', value: '[data-test="cart-total"]' }).verdict, 'grounded');
  assert.equal(verdict({ strategy: 'testid', value: 'cart-total' }).verdict, 'grounded');
  const qty = verdict({ strategy: 'role', value: 'spinbutton', name: 'Quantity' });
  assert.deepEqual([qty.verdict, qty.reason], ['grounded', 'From the page snapshot of /product/:id: field "Quantity".']);
  assert.notEqual(verdict({ strategy: 'role', value: 'textbox', name: 'Quantity' }).verdict, 'grounded');
  assert.equal(verdict({ strategy: 'css', value: '[data-test="cart-grand-total"]' }).verdict, 'ungrounded');
});

test('decision T12 the role a message was found by is grounded; another role is not', () => {
  assert.deepEqual([verdict({ strategy: 'role', value: 'alert' }).verdict, verdict({ strategy: 'role', value: 'alert' }).matchedSteps], ['grounded', [1]]);
  assert.equal(verdict({ strategy: 'role', value: 'status' }).verdict, 'ungrounded');
});

const answer = (locators, gaps = []) => ({ framework: 'playwright', language: 'TypeScript', files: [{ path: 'a.spec.ts', role: 'spec', content: "test('TC-001 x', async ({ page }) => {});\n" }], locators, gaps, assumptions: [], deviations: [], followsReference: false });
const run = (locators, gaps) => processAutomation(answer(locators, gaps), { framework: 'playwright', language: 'TypeScript', caseIds: ['TC-001'], grounding: evidence() });

test('decision T11 a locator without a value is one gap: not in the list, not in the count, not said twice', () => {
  const r = run([
    { id: 'L1', intent: 'cart total', strategy: 'css', value: '[data-test="cart-total"]', steps: [] },
    { id: 'L16', intent: 'Subtotal on the invoice page', strategy: 'css', value: '', steps: [] },
    { id: 'L17', intent: 'Shipping cost', strategy: 'css', value: ' ', steps: [] },
  ], ['The shipping cost locator was not recorded']);
  assert.deepEqual(r.locators.map((l) => l.id), ['L1']);
  assert.deepEqual([r.grounding.total, r.grounding.ungrounded], [1, 0]);
  assert.deepEqual(r.gaps, ['The shipping cost locator was not recorded', 'No locator for Subtotal on the invoice page (L16): the recording does not hold one.']);
  assert.match(r.files[0].content, /TODO: No locator for Subtotal/);
  assert.deepEqual(r.locatorReport.missing, ['L16', 'L17']);
  assert.deepEqual(mergeRuns({ ...r, caseIds: ['TC-001'] }, { ...r, caseIds: ['TC-001'] }).locatorReport.missing.length, 4);
});

test('decision T14 the "Sign in" click goes with the login page it opened; other clicks stay', () => {
  const click = (name, path = '/') => ({ type: 'click', url: HOST + path, target: { tag: 'a', role: 'link', accessibleName: name } });
  const nav = (path) => ({ type: 'navigate', url: HOST + path });
  const typed = [{ type: 'change', url: `${HOST}/auth/login`, value: 'pat', target: { tag: 'input', inputType: 'email', label: 'Email' } }, { type: 'change', url: `${HOST}/auth/login`, masked: true, target: { tag: 'input', inputType: 'password', label: 'Password' } }, click('Login', '/auth/login')];
  const names = (events) => splitLoginSteps(events, siteConfig.login).kept.filter((e) => e.type === 'click').map((e) => e.target.accessibleName);
  const rest = [nav('/account'), click('Invoices', '/account')];
  for (const label of ['Sign in', 'Log in', 'Login', 'sign-in', 'Log in to your account']) assert.deepEqual(names([nav('/'), click(label), nav('/auth/login'), ...typed, ...rest]), ['Invoices'], label);
  // A click that needs a sign-in is part of the journey; "Sign in" that opens something else stays too.
  assert.deepEqual(names([nav('/'), click('Add to favourites'), nav('/auth/login'), ...typed, ...rest]), ['Add to favourites', 'Invoices']);
  assert.deepEqual(names([nav('/'), click('Sign in'), nav('/help'), ...rest]), ['Sign in', 'Invoices']);
  const { removed } = splitLoginSteps([nav('/'), click('Sign in'), nav('/auth/login'), ...typed, ...rest], siteConfig.login);
  assert.equal(removed[0].target.accessibleName, 'Sign in', 'removed steps stay in order');
});

test('decision T13 the page of a snapshot locator; another page is neutral and names where to go', () => {
  const recording = { events: [{ type: 'navigate', url: `${HOST}/` }, { type: 'navigate', url: cart.url }], snapshots: [login, product, cart] };
  const at = expectedContext({ strategy: 'css', value: '[data-test="cart-total"]' }, recording, siteConfig);
  assert.deepEqual([at.pages, at.source], [['/checkout'], 'locator']);
  const res = { id: 'L1', total: 0, visible: 0, status: 'none', text: '0 matches' };
  const v = judge(res, at, `${HOST}/`, siteConfig);
  assert.deepEqual([v.status, v.text, v.pages], ['wrongPage', 'On another page', ['/checkout']]);
});

test('decision T13 the summary counts the open page only, and earlier pages keep their results', () => {
  const ok = { status: 'pass', ok: true, confirmed: true };
  const none = { status: 'none', confirmed: false };
  const away = (p) => ({ status: 'wrongPage', confirmed: false, pages: [p] });
  const ids = ['L1', 'L2', 'L3', 'L4'];
  const first = carryResults(null, { L1: ok, L2: none, L3: away('/cart'), L4: away('/done') });
  assert.equal(verifySummary(first, ids), '1 of 2 locators on this page pass. 2 belong to other pages. To check the rest, open and verify: /cart, /done.');
  const second = carryResults(first, { L1: away('/'), L2: away('/'), L3: ok, L4: away('/done') });
  assert.equal(verifySummary(second, ids), '1 of 1 locator on this page passes. 3 belong to other pages, 1 passed there. To check the rest, open and verify: /done.');
  assert.deepEqual([second.L1.earlier, second.L1.confirmed, second.L2.status], [true, true, 'none']);
  // Checking some locators on the same page leaves the others as they were; a locator of another page is not "checked".
  assert.deepEqual(Object.keys(carryResults(first, { L2: ok }, true)), ['L2', 'L1']);
  assert.equal(carryResults(first, { L2: ok }, true).L1.earlier, undefined);
});

test('decision T9 names of cases: snapshot values and choices are known names, roles and selectors are not', () => {
  const rec = { events: [], snapshots: [{ url: 'u', fields: [{ label: 'Channel', role: 'combobox', limits: { type: 'number', options: ['Phone'] }, locators: [testLoc('channel')] }], shown: cart.shown }] };
  const names = (t) => (groundCases([{ id: 'TC-001', steps: [{ action: t, expected: '' }], testData: [] }], rec)[0] || { names: [] }).names;
  assert.deepEqual(names('Click "Phone"'), []);
  assert.deepEqual(names('Click "Spinbutton"'), ['Spinbutton']);
  assert.deepEqual(names('Click "combobox"'), ['combobox']);
});

test('decision T15 GEN-02 Max cases: 1 to 15, 5 by default; one case is asked for in the singular', () => {
  const s = mergeSettings({});
  const of = (n) => { s.generation.maxCases = n; return generationOptions(s).maxCases; };
  assert.deepEqual([1, 0, -3, 7.4, 15, 50, '', undefined, 'x'].map(of), [1, 1, 1, 7, 15, 15, 5, 5, 5]);
  s.generation.maxCases = 1;
  s.generation.coverage = ['Functional', 'Negative'];
  const req = buildGenerationRequest(s, { id: 'r', events: [{ type: 'click', url: `${HOST}/`, target: { tag: 'a', accessibleName: 'Cart' } }], snapshots: [] });
  assert.match(req.system, /Return exactly 1 test case\.\n/);
  assert.match(req.user, /Generate exactly 1 test case \(TC-001\) as one JSON object\./);
  assert.deepEqual([req.batches.length, req.distribution.byType], [1, { Functional: 1 }]);
});

test('decision T17 a field with an unlinked label: its name in the steps, its XPath in both frameworks and in the grounding', () => {
  const xpath = '//label[normalize-space(.)="Username"]/following::input[1]';
  const e = { type: 'change', url: `${HOST}/users`, value: 'Pat', framePath: [], target: { tag: 'input', role: 'textbox', near: 'Username', accessibleName: '', shadowPath: [], candidates: [{ strategy: 'xpath', value: xpath, near: 'Username', score: 55, matchCount: 1, totalCount: 1 }, { strategy: 'css', value: 'div > input', css: 'div > input', fragile: true, score: 20, matchCount: 1, totalCount: 1 }] } };
  assert.equal(describeEvent(e), 'Enter "Pat" in textbox "Username"');
  assert.equal(describeEvent({ type: 'click', target: { tag: 'div', text: '-- Select --', near: 'User Role' } }), 'Click div "-- Select --" at "User Role"');
  assert.match(locatorHint(e, 'playwright', 'TypeScript').code, /page\.locator\('\/\/label\[normalize-space\(\.\)="Username"\]\/following::input\[1\]'\)/);
  assert.match(locatorHint(e, 'selenium', 'Java').code, /By\.xpath\("\/\/label\[normalize-space\(\.\)=\\"Username\\"\]\/following::input\[1\]"\)/);
  const ev = groundingEvidence({ steps: [e], framework: 'playwright', language: 'TypeScript' });
  assert.equal(groundLocator({ strategy: 'xpath', value: xpath, steps: [1] }, ev).verdict, 'grounded');
});

test('decision T18 a submit caused by the click or Enter before it is no step; overlapping spinners are one wait', () => {
  const at = (type, ts, extra = {}) => ({ type, ts, url: HOST, frame: { frameId: 0 }, target: { tag: 'button' }, ...extra });
  const types = (list) => { const out = []; for (const e of list) foldEvent(out, e); return out.map((e) => e.type); };
  assert.deepEqual(types([at('click', 100), at('submit', 120)]), ['click']);
  assert.deepEqual(types([at('keydown', 100, { key: 'Enter' }), at('submit', 120)]), ['keydown']);
  assert.deepEqual(types([at('click', 100), at('submit', 900)]), ['click', 'submit'], 'too late to be its result');
  assert.deepEqual(types([at('keydown', 100, { key: 'Tab' }), at('submit', 120)]), ['keydown', 'submit']);
  assert.deepEqual(types([at('click', 100, { frame: { frameId: 3 } }), at('submit', 120)]), ['click', 'submit'], 'another frame');
  const spin = (ts, durationMs) => ({ type: 'observe', kind: 'spinner', auto: true, ts, durationMs, url: HOST });
  const out = [];
  for (const e of [spin(1000, 2000), spin(1100, 2500), spin(900, 300), spin(9000, 100)]) foldEvent(out, e);
  assert.deepEqual(out.map((e) => [e.ts, e.durationMs]), [[900, 2700], [9000, 100]]);
});
