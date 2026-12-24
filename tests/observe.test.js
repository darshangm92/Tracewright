// REC-05 assert types and REC-06 observation helpers (content/observe.js, content/assert-ui.js, background/events.js),
// with a tiny element stub: an element "matches" a selector when the selector is in its `sels` list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { observe, assertUi, siteConfig } from '../shared/dual.js';
import { normalizeEvent, mergeTarget, targetKey } from '../background/events.js';
import { describeEvent } from '../shared/steps.js';

/** Minimal element: the selectors it matches, text, attributes, children. */
function el(sels, { text = '', attrs = {}, children = [] } = {}) {
  const has = (n, s) => s.split(',').some((x) => n.sels.includes(x.trim())) || (/^\[id="(.+)"\]$/.exec(s) || [])[1] === (n.attrs.id || null);
  const node = {
    nodeType: 1,
    sels,
    attrs,
    children,
    parentElement: null,
    get innerText() { return [text, ...children.map((c) => c.innerText)].filter(Boolean).join(' '); },
    getAttribute: (n) => (n in attrs ? attrs[n] : null),
    matches: (s) => has(node, s),
    closest(s) { for (let n = node; n; n = n.parentElement) if (has(n, s)) return n; return null; },
    querySelectorAll(s) {
      const out = [];
      const walk = (n) => { for (const c of n.children) { if (has(c, s)) out.push(c); walk(c); } };
      walk(node);
      return out;
    },
    contains(other) {
      for (let n = other; n; n = n.parentElement) if (n === node) return true;
      return false;
    },
    getRootNode: () => rootOf(node),
  };
  for (const c of children) c.parentElement = node;
  return node;
}
function rootOf(n) {
  let r = n;
  while (r.parentElement) r = r.parentElement;
  return { getElementById: (id) => findById(r, id), querySelectorAll: (s) => [...(r.matches(s) ? [r] : []), ...r.querySelectorAll(s)] };
}
function findById(n, id) {
  if (n.attrs && n.attrs.id === id) return n;
  for (const c of n.children || []) { const f = findById(c, id); if (f) return f; }
  return null;
}

const cfg = siteConfig;
const ALERT = '[role="alert"]';
const STATUS = '[role="status"]';
const BAR = '[role="progressbar"]';
const DIALOG = '[role="dialog"]';
const SUCCESS = '[class*="success" i]';
const INVALID = '[aria-invalid="true"]';
/** An invalid control that names its error element. */
const invalid = (id, label, attr = 'aria-describedby') => el([INVALID, 'input'], { attrs: { [attr]: id, ...(label ? { 'aria-label': label } : {}) } });
const kinds = (node) => observe.classify(node, cfg).map((h) => [h.kind, h.selector]);

test('REC-06 classify: every kind comes from siteConfig.observe (field and page errors, toast, spinner, modal)', () => {
  const toast = el([STATUS, SUCCESS], { text: 'Order "Acme" was created.' });
  const spinner = el([BAR]);
  const modal = el([DIALOG]);
  const summary = el([ALERT, 'form [role="alert"]'], { text: 'We hit a snag.' });
  const help = el(['div'], { text: 'Complete this field.', attrs: { id: 'name-error' } });
  const wrapper = el(['div'], { children: [toast, spinner, modal, summary, invalid('name-error'), help] });
  assert.deepEqual(kinds(wrapper), [
    ['fieldError', '#name-error'],
    ['errorSummary', 'form [role="alert"]'],
    ['toast', STATUS],
    ['spinner', BAR],
    ['modal', DIALOG],
  ]);
});

test('REC-06 nested matches collapse to the outermost element (one toast, not two)', () => {
  const inner = el([STATUS], { text: 'Saved' });
  const outer = el([ALERT], { children: [inner] });
  assert.deepEqual(observe.findMatches(el(['div'], { children: [outer] }), cfg.observe.toast), [outer]);
  const hits = observe.classify(outer, cfg);
  assert.deepEqual(hits.map((h) => [h.kind, h.el === outer]), [['toast', true]]);
});

test('REC-06 one element is one message: an alert that a field names is the field error only', () => {
  const help = el([ALERT, 'form [role="alert"]'], { text: 'Enter a date.', attrs: { id: 'date-error' } });
  assert.deepEqual(kinds(el(['div'], { children: [invalid('date-error'), help] })), [['fieldError', '#date-error']]);
});

test('REC-06 field errors: aria-errormessage wins, a hint of a valid field is no error, an unstable id is no locator', () => {
  const both = el([INVALID], { attrs: { 'aria-errormessage': 'err', 'aria-describedby': 'hint' } });
  const err = el([ALERT], { text: 'Too long.', attrs: { id: 'err' } });
  const hint = el(['div'], { text: 'Up to 80 characters.', attrs: { id: 'hint' } });
  assert.deepEqual(observe.classify(el(['div'], { children: [both, hint, err] }), cfg).map((h) => [h.kind, h.el === err]), [['fieldError', true]]);
  const valid = el(['input'], { attrs: { 'aria-describedby': 'h2' } });
  assert.deepEqual(kinds(el(['div'], { children: [valid, el(['div'], { text: 'Hint', attrs: { id: 'h2' } })] })), []);
  const react = el([ALERT], { text: 'Required.', attrs: { id: ':r7:' } });
  assert.deepEqual(kinds(el(['div'], { children: [invalid(':r7:'), react] })), [['fieldError', ALERT]]);
  const plain = el(['p'], { text: 'Required.', attrs: { id: 'mui-12' } });
  assert.deepEqual(kinds(el(['div'], { children: [invalid('mui-12'), plain] })), [['fieldError', '']], 'no selector is better than a counter');
});

test('REC-06 a message added inside a live region that was already there', () => {
  const added = el(['div'], { text: 'Saved' });
  el(['[aria-live="polite"]'], { children: [added] });
  assert.deepEqual(kinds(added), [['toast', '[aria-live="polite"]']]);
  const inForm = el(['li'], { text: 'Enter a name.' });
  el([ALERT, 'form [role="alert"]'], { children: [inForm] });
  assert.deepEqual(kinds(inForm), [['errorSummary', 'form [role="alert"]']]);
  const editor = el(['div'], { children: [el(['input'])] });
  el([STATUS], { children: [editor] });
  assert.deepEqual(kinds(editor), [], 'an editor inside a live region is not a message');
});

test('REC-06 a busy indicator with a status role is a spinner; a toast\'s own countdown bar is not a wait', () => {
  assert.deepEqual(kinds(el([STATUS], { children: [el([BAR])] })).map((k) => k[0]), ['spinner']);
  assert.deepEqual(kinds(el([ALERT], { text: 'Saved', children: [el([BAR])] })).map((k) => k[0]), ['toast']);
  assert.deepEqual(kinds(el(['[class*="spinner" i]'], { children: [el(['input'])] })), [], 'a number field called spinner is not a wait');
});

test('REC-06 owner decision 15: toast variant from observe.toastSelectors, on the toast or inside it', () => {
  assert.equal(observe.toastVariant(el([ALERT, '[class*="danger" i]']), cfg), 'error');
  assert.equal(observe.toastVariant(el([ALERT], { children: [el(['[class*="warning" i]'])] }), cfg), 'warning');
  assert.equal(observe.toastVariant(el([STATUS, '[class*="info" i]']), cfg), 'info');
  assert.equal(observe.toastVariant(el([STATUS]), cfg), '', 'no variant class: unknown, not guessed');
  const custom = { observe: { ...cfg.observe, toastSelectors: { success: ['.my-ok'] } } };
  assert.equal(observe.toastVariant(el([STATUS, '.my-ok']), custom), 'success');
});

test('REC-06 toast text: a configured message element first, else the text without the buttons', () => {
  const kids = () => [el(['.msg'], { text: '  Record   saved. ' }), el(['button'], { text: 'Undo' }), el(['button'], { text: 'Close' })];
  assert.equal(observe.toastText(el([STATUS], { children: kids() }), cfg), 'Record saved.');
  assert.equal(observe.toastText(el([STATUS], { text: 'Plain toast' }), cfg), 'Plain toast');
  const own = { observe: { ...cfg.observe, toastText: ['.msg'] } };
  assert.equal(observe.toastText(el([STATUS], { children: kids() }), own), 'Record saved.');
  assert.equal(observe.toastText(el([STATUS], { children: [el(['.msg']), el(['button'], { text: 'x' })] }), own), '', 'an empty message element means "not rendered yet"');
  assert.equal(observe.toastText(el([STATUS], { children: [el(['button'], { text: 'x' })] }), cfg), '');
});

test('REC-06 dialog title from aria-labelledby, aria-label or the first heading', () => {
  const h = el(['h2'], { text: 'New Order', attrs: { id: 'modal-heading-01' } });
  const byRef = el([DIALOG], { attrs: { 'aria-labelledby': 'modal-heading-01' }, children: [h] });
  assert.equal(observe.modalTitle(byRef), 'New Order');
  assert.equal(observe.modalTitle(el([DIALOG], { attrs: { 'aria-label': 'Edit Quote' } })), 'Edit Quote');
  assert.equal(observe.modalTitle(el([DIALOG], { children: [el(['h2'], { text: 'Clone' })] })), 'Clone');
});

test('REC-06 field error is tied to its field: the invalid control\'s own label, else the label around the message', () => {
  const help = el(['div'], { text: 'Complete this field.', attrs: { id: 'e1' } });
  el(['form'], { children: [invalid('e1', '* Order Name'), help] });
  assert.equal(observe.fieldLabelFor(help, cfg), 'Order Name');
  assert.deepEqual(observe.readObservation('fieldError', help, cfg), { kind: 'fieldError', text: 'Complete this field.', field: 'Order Name' });
  const loose = el(['div'], { text: 'Complete this field.' });
  el(['div'], { children: [el(['label'], { text: '*Stage' }), el(['input']), loose] });
  assert.equal(observe.fieldLabelFor(loose, cfg), 'Stage');
});

test('REC-06 readObservation waits for rendered text (returns null until then)', () => {
  assert.equal(observe.readObservation('toast', el([STATUS]), cfg), null);
  assert.equal(observe.readObservation('modal', el([DIALOG]), cfg), null);
  assert.deepEqual(observe.readObservation('errorSummary', el([ALERT], { text: 'We hit a snag.' }), cfg), { kind: 'errorSummary', text: 'We hit a snag.' });
});

test('REC-06 the worker keeps only valid observations, marked auto, with no target', () => {
  assert.equal(normalizeEvent({ type: 'observe', kind: 'popup' }), null);
  const o = normalizeEvent({ type: 'observe', kind: 'toast', text: 'x'.repeat(400), variant: 'purple', target: { tag: 'div' } });
  assert.equal(o.auto, true);
  assert.equal(o.target, null);
  assert.equal(o.variant, '');
  assert.equal(o.text.length, observe.OBS_TEXT_MAX);
  assert.equal(normalizeEvent({ type: 'observe', kind: 'spinner', durationMs: '820.4' }).durationMs, 820);
  assert.deepEqual(normalizeEvent({ type: 'click', x: 1 }), { type: 'click', x: 1 }, 'other events pass unchanged');
});

test('REC-01 REC-06 observations never count as the last change for merging', () => {
  const change = { type: 'change', value: 'a', frame: { frameId: 0 }, framePath: [], target: { tag: 'input', shadowPath: [], candidates: [{ strategy: 'label', value: 'Name' }] } };
  const toast = { type: 'observe', kind: 'toast', text: 'Saved', target: null };
  assert.equal(mergeTarget([change, toast, { type: 'observe', kind: 'spinner' }]), change);
  assert.equal(mergeTarget([toast]), null);
  assert.equal(targetKey(change), targetKey({ ...change, value: 'b' }));
  const click = { type: 'click', target: { tag: 'button' } };
  assert.equal(mergeTarget([change, click, toast]), click, 'a user event in between still ends the merge');
});

test('REC-06 step text for each observation kind', () => {
  assert.equal(describeEvent({ type: 'observe', kind: 'toast', variant: 'success', text: 'Order "Acme" was created.' }), 'Toast (success) "Order \\"Acme\\" was created."');
  assert.equal(describeEvent({ type: 'observe', kind: 'spinner', durationMs: 820 }), 'Spinner shown for 820 ms');
  assert.equal(describeEvent({ type: 'observe', kind: 'modal', title: 'New Order' }), 'Dialog opened "New Order"');
  assert.equal(describeEvent({ type: 'observe', kind: 'errorSummary', text: 'We hit a snag.' }), 'Page error "We hit a snag."');
  assert.equal(describeEvent({ type: 'observe', kind: 'fieldError', field: 'Order Name', text: 'Complete this field.' }), 'Field error on "Order Name" "Complete this field."');
});

test('REC-05 the 10 assert types, in menu order', () => {
  assert.deepEqual(assertUi.ASSERT_TYPES, ['visible', 'hidden', 'textEquals', 'textContains', 'valueEquals', 'enabled', 'disabled', 'checked', 'count', 'urlContains']);
  for (const t of assertUi.ASSERT_TYPES) assert.ok(assertUi.ASSERT_LABELS[t], t);
});

test('REC-05 the menu opens on the type that fits the element, prefilled with its current value', () => {
  assert.equal(assertUi.defaultAssertType({ checkState: 'checked', hasValue: false, text: 'Private' }), 'checked');
  assert.equal(assertUi.defaultAssertType({ checkState: '', hasValue: true, text: '' }), 'valueEquals');
  assert.equal(assertUi.defaultAssertType({ checkState: '', hasValue: false, text: 'Save' }), 'textEquals');
  assert.equal(assertUi.defaultAssertType({ checkState: '', hasValue: false, text: '' }), 'visible');
  const info = { text: 'Confirmed', value: 'Acme', checked: false, count: 2, url: '/orders/new' };
  assert.equal(assertUi.prefillFor('textEquals', info), 'Confirmed');
  assert.equal(assertUi.prefillFor('textContains', info), 'Confirmed');
  assert.equal(assertUi.prefillFor('valueEquals', info), 'Acme');
  assert.equal(assertUi.prefillFor('checked', info), 'false');
  assert.equal(assertUi.prefillFor('count', info), '2');
  assert.equal(assertUi.prefillFor('urlContains', info), '/orders/new');
  assert.equal(assertUi.prefillFor('visible', info), '');
});

test('REC-05 the worker validates assert events', () => {
  const t = { tag: 'button' };
  assert.equal(normalizeEvent({ type: 'assert', assertType: 'isPretty', target: t }), null);
  assert.equal(normalizeEvent({ type: 'assert', assertType: 'count', expected: 'two', target: t }), null);
  assert.equal(normalizeEvent({ type: 'assert', assertType: 'count', expected: ' 3 ', target: t }).expected, '3');
  assert.equal(normalizeEvent({ type: 'assert', assertType: 'checked', expected: 'yes', target: t }).expected, 'true');
  assert.equal(normalizeEvent({ type: 'assert', assertType: 'checked', expected: 'false', target: t }).expected, 'false');
  assert.equal(normalizeEvent({ type: 'assert', assertType: 'visible', expected: 'ignored', target: t }).expected, '');
  assert.equal(normalizeEvent({ type: 'assert', assertType: 'textEquals', expected: 'y'.repeat(500), target: t }).expected.length, 300);
  const url = normalizeEvent({ type: 'assert', assertType: 'urlContains', expected: '/view', target: t });
  assert.equal(url.target, null, 'urlContains is about the page, not an element');
  assert.equal(url.auto, false);
});

test('REC-05 step text for each assert type', () => {
  const target = { role: 'combobox', label: 'Stage' };
  const d = (assertType, expected) => describeEvent({ type: 'assert', assertType, expected, target });
  assert.equal(d('visible'), 'Check combobox "Stage" is visible');
  assert.equal(d('hidden'), 'Check combobox "Stage" is hidden');
  assert.equal(d('textEquals', 'Confirmed'), 'Check text of combobox "Stage" equals "Confirmed"');
  assert.equal(d('textContains', 'Qual'), 'Check text of combobox "Stage" contains "Qual"');
  assert.equal(d('valueEquals', 'Confirmed'), 'Check value of combobox "Stage" equals "Confirmed"');
  assert.equal(d('enabled'), 'Check combobox "Stage" is enabled');
  assert.equal(d('disabled'), 'Check combobox "Stage" is disabled');
  assert.equal(d('checked', 'true'), 'Check combobox "Stage" is checked');
  assert.equal(d('checked', 'false'), 'Check combobox "Stage" is not checked');
  assert.equal(d('count', '1'), 'Check combobox "Stage" matches 1 element');
  assert.equal(d('count', '3'), 'Check combobox "Stage" matches 3 elements');
  assert.equal(describeEvent({ type: 'assert', assertType: 'urlContains', expected: '/view', target: null }), 'Check the URL contains "/view"');
});
