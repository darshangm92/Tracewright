// GRD-03 Names in manual test cases that nothing recorded shows: hints on the case card and for the AI review.
import test from 'node:test';
import assert from 'node:assert/strict';
import { groundCases, quotedTexts, caseHintText } from '../shared/case-grounding.js';
import { groundCases as fromGrounding } from '../shared/grounding.js';
import { buildReviewPrompt } from '../background/prompts/review.js';
import { buildReviewRequest } from '../background/quality-input.js';
import { defaultSettings } from '../shared/settings.js';
import { golden } from './helpers.js';

const REC = {
  id: 'rec-1',
  events: [
    { type: 'navigate', url: 'https://shop.example.test/orders/new' },
    { type: 'change', value: 'Acme', target: { role: 'textbox', accessibleName: 'Order Name', label: 'Order Name' } },
    { type: 'click', target: { role: 'button', accessibleName: 'Save', candidates: [{ strategy: 'role', name: 'Save' }] } },
    { type: 'observe', kind: 'toast', text: 'Order "Acme" was created.' },
    { type: 'observe', kind: 'fieldError', field: 'Delivery Date', text: 'Complete this field.' },
    { type: 'gridEdit', column: 'Quantity', rowLabel: 'Widget', target: null },
  ],
  snapshots: [{ url: 'u', fields: [{ label: 'Stage', name: 'stage' }], buttons: ['Clone'], links: [{ text: 'Related' }], context: { heading: 'Order 1042', breadcrumb: ['Sales', 'Orders'], activeTab: 'Details', actions: ['Export'], sections: ['Shipments'] } }],
};
const CRIT = [{ id: 'AC-1', text: 'The Discount Approval banner is shown above 20 %' }];
const tc = (steps, over = {}) => ({ id: 'TC-001', title: 't', type: 'Functional', priority: 'High', steps: steps.map((s, i) => ({ step: i + 1, action: s[0] || s, expected: Array.isArray(s) ? s[1] : '' })), expectedResult: 'x', ...over });
const names = (steps, over, crit = CRIT) => (groundCases([tc(steps, over)], REC, crit)[0] || { names: [] }).names;

test('GRD-03 names from targets, snapshots, the page context, messages and criteria are known', () => {
  assert.deepEqual(names([
    ['Click "Save"', 'Toast "Order "Acme" was created." appears'], ['Enter "Acme" in "Order Name"', ''], ['Click "Clone"', 'Tab "Related" opens'],
    ['Open "Shipments" and click "Export"', 'The "Stage" field is on tab "Details" of "Orders"'], ['Edit "Quantity" of line "Widget"', ''], ['Leave "Delivery Date" empty', 'Error "Complete this field." appears'],
    ['Check the "Discount Approval" banner', ''], ['Click “save”', ''], ['Click "* Order Name:"', ''],
  ]), []);
  assert.equal(fromGrounding, groundCases, 'the evaluation reads the same function');
});

test('GRD-03 a name nothing shows is a hint, once, as the case writes it; the source decides', () => {
  assert.deepEqual(names([['Click "Submit for Approval"', 'The "Submit for Approval" dialog opens'], ['Click "Sav"', '']]), ['Submit for Approval', 'Sav']);
  assert.deepEqual(names([['Check the "Discount Approval" banner', '']], {}, []), ['Discount Approval'], 'without the criteria');
  assert.equal(caseHintText({ id: 'TC-001', names: ['Edit', 'Description'] }), '2 names not seen in the recording: "Edit", "Description"');
  assert.equal(caseHintText({ id: 'TC-001', names: ['Edit'] }), '1 name not seen in the recording: "Edit"');
});

test('GRD-03 messages: the record\'s name may differ, the message may not', () => {
  assert.deepEqual(names([['Click "Save"', 'Toast "Order \\"Another deal\\" was created." appears']]), []);
  assert.deepEqual(names([['Click "Save"', 'Toast "Order "Acme" was saved." appears'], ['Type a long text', 'An error "Maximum length exceeded" is shown']]), ['Order "Acme" was saved.', 'Maximum length exceeded']);
});

test('GRD-03 typed values, paths, keys, dates and masked values are not names', () => {
  assert.deepEqual(names([
    ['Enter "New deal" in "Order Name"', '"Order Name" contains "New deal"'], ['Navigate to "/orders/new"', 'The URL contains "/view"'],
    ['Press "Enter"', ''], ['Enter "12/15/2026" in "Delivery Date"', '"Delivery Date" = "12/15/2026"'], ['Enter "<EMAIL_1>" in "Order Name"', ''],
    ['Edit "Quantity" to "abc"', 'The field contains the entered text "xyz value"'],
  ], { testData: ['Note = xyz value'] }), []);
  assert.deepEqual(names([['Enter "abc" in "Region Code"', '']], { testData: ['Region Code = abc'] }), ['Region Code'], 'the field named in the test data is still a name');
});

test('GRD-03 quotes: nested, escaped, curly, unpaired', () => {
  const q = (s) => quotedTexts(s).map((x) => x.text);
  assert.deepEqual(q('Toast "Order "Mock Order" was created." appears'), ['Order "Mock Order" was created.']);
  assert.deepEqual(q('Toast "Order \\"A\\" was created."'), ['Order "A" was created.']);
  assert.deepEqual(q('Click “Save” and "Cancel", then ("Close")'), ['Save', 'Cancel', 'Close']);
  assert.deepEqual(q('A 5" pipe and "Save"'), ['Save']);
  assert.deepEqual(q(undefined), []);
});

test('GRD-03 no recording to compare with: no hints, instead of a hint for every name', () => {
  assert.deepEqual(groundCases([tc([['Click "X"', '']])], null, CRIT), []);
  assert.deepEqual(groundCases([tc([['Click "X"', '']])], { events: [], snapshots: [] }), []);
  assert.deepEqual(groundCases([], REC), []);
});

test('GRD-03 the review message gets one block, only when there are hints (snapshot)', () => {
  const input = { cases: [tc([['Click "Submit for Approval"', '']])], events: REC.events.slice(1, 3), context: null };
  const without = buildReviewPrompt(input);
  const block = '## Names not seen in the recording\nFound by comparing texts. They are hints, not errors: judge each one under grounding.\n- TC-001: "Submit for Approval"\n\n';
  const withHints = buildReviewPrompt({ ...input, hints: [{ id: 'TC-001', names: ['Submit for Approval'] }] });
  assert.equal(withHints.system, without.system, 'the system message never changes');
  assert.equal(withHints.user.replace(block, ''), without.user);
  assert.notEqual(withHints.user, without.user);
  assert.deepEqual(buildReviewPrompt({ ...input, hints: [] }), without);
  golden('prompt-review-hints.user.txt', withHints.user);
});

test('GRD-03 the review request compares with the run\'s own recording and sends masked names only', () => {
  const s = defaultSettings();
  const results = { recordingId: 'rec-1', testCases: [tc([['Click "jane.doe@example.com inbox"', '']])], maskMap: [], rtm: { criteria: [] } };
  const r = buildReviewRequest(s, results, { ...REC, startedAt: 1 }, 'm');
  assert.match(r.user, /## Names not seen in the recording\n.*\n- TC-001: "<EMAIL_1> inbox"/);
  assert.doesNotMatch(r.user, /jane\.doe/);
  assert.doesNotMatch(buildReviewRequest(s, results, { ...REC, id: 'other' }, 'm').user, /Names not seen/);
});
