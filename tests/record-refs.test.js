// Owner decisions 100 and 104: the IDs of records the recorded journey created never reach a model, the recording and the
// local checks keep them, and a reference written as a value is reported like a hardcoded ID.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRefs, withoutCreatedIds, sendableText, exposedRecordIds, resolveRecordRefs, isShortId } from '../shared/record-refs.js';
import { recordIdEvidence, findRecordIds, findRecordRefs, recordIdLines } from '../shared/record-ids.js';
import { processAutomation } from '../shared/automation.js';
import { groundCases } from '../shared/case-grounding.js';
import { executionReadiness } from '../shared/execution-readiness.js';
import { buildGenerationRequest } from '../background/generate-input.js';
import { buildAutomationRequest } from '../background/automate-input.js';
import { buildReviewRequest, buildRegenerateRequest } from '../background/quality-input.js';
import { buildFixRequest, fixInOldTerms, usesNewReference } from '../background/fix-input.js';
import { buildBugRequest } from '../background/bug-input.js';
import { defaultSettings } from '../shared/settings.js';
import { siteConfig } from '../shared/dual.js';
import { loadCases, runCase } from '../tools/eval/run.mjs';
import * as grounding from '../shared/grounding.js';

const ID = '1043';
const REF = '<NEW_ORDER_ID_1>';
const CREATING = ['assert-check', 'date-pick', 'new-order', 'card-new', 'validation-error'];
const byId = (id) => structuredClone(loadCases([id])[0]);
const opp = [{ id: ID, object: 'order', at: 'orders/' }];
const tc = (over = {}) => ({ id: 'TC-001', title: 'Open the record', preconditions: [`The record /orders/${ID} exists`], dataSetup: [], testData: [`Id = ${ID}`], steps: [{ step: 1, action: `Navigate to "/orders/${ID}"`, expected: `The page of order ${ID} opens` }], expectedResult: `The URL contains ${ID}`, ...over });

/** Every request the extension can send about a recording, as the final text. */
function everyRequest(recording, { cases = [tc()], createdRecords } = {}) {
  const s = defaultSettings();
  s.generation.maxCases = 5;
  const gen = buildGenerationRequest(s, recording, {});
  const results = { id: 'r', recordingId: recording.id, testCases: cases, maskMap: gen.maskMap, context: gen.context, options: gen.options, rtm: { criteria: [] }, createdRecords: createdRecords || gen.createdRecords };
  const auto = buildAutomationRequest(s, recording, results, cases.map((c) => c.id));
  const run = { framework: 'playwright', language: 'TypeScript', createdRecords: auto.recordIds.created, maskMap: [], files: [{ name: 'a.spec.ts', path: 'a.spec.ts', content: `await page.goto('/orders/${ID}'); await page.locator('#x').click();` }], locators: [] };
  const loc = { id: 'L1', strategy: 'css', value: '#x', intent: `Open ${ID}`, usedIn: ['a.spec.ts'] };
  const last = recording.events.length;
  const reqs = {
    testcases: gen,
    automation: auto,
    review: buildReviewRequest(s, results, recording, s.model),
    reviewWithoutRecording: buildReviewRequest(s, results, null, s.model),
    regenerate: buildRegenerateRequest(s, results, recording, cases[0].id, `Use ${ID}`, {}),
    regenerateWithoutRecording: buildRegenerateRequest(s, results, null, cases[0].id, '', {}),
    fix: buildFixRequest(s, run, loc, { text: 'No match' }, { url: `/orders/${ID}`, elements: [] }),
    bug: buildBugRequest(s, recording, { from: 1, to: last, description: `Record ${ID} is wrong` }),
  };
  return Object.fromEntries(Object.entries(reqs).map(([k, r]) => [k, `${r.system}\n${r.user}`]));
}

test('decision 100: no request of any kind holds the ID of a created record, for all five benchmark journeys that create one', () => {
  for (const id of CREATING) {
    const c = byId(id);
    const before = JSON.stringify(c.recording);
    assert.ok(before.includes(ID), id);
    for (const [kind, text] of Object.entries(everyRequest(c.recording))) {
      assert.ok(!/\b1043\b/.test(text), `${id} ${kind}`);
      assert.deepEqual(exposedRecordIds(text, recordRefs(opp)), [], `${id} ${kind}`);
      assert.ok(text.includes(REF), `${id} ${kind}: the reference is there`);
      assert.equal(text.split('## Records created while recording').length, 2, `${id} ${kind}: explained once`);
    }
    assert.equal(JSON.stringify(c.recording), before, `${id}: the recording is not changed`);
  }
});

test('decision 100: the object, the route and the navigation stay, and the note is the only added text', () => {
  const c = byId('date-pick');
  const s = defaultSettings();
  const { user } = buildGenerationRequest(s, c.recording, {});
  assert.match(user, new RegExp(`^\\d+\\. Navigate to /orders/${REF}$`, 'm'));
  assert.match(user, new RegExp(`^- Record ID: ${REF}$`, 'm'));
  const raw = structuredClone(c.recording);
  const plain = resolveRecordRefs(user.slice(user.indexOf('## Page context')), recordRefs(opp));
  // The same recording, its record opened and not created: nothing is replaced, and the rest of the message is equal.
  raw.events = raw.events.map((e) => (e.type === 'click' ? { ...e, target: { ...e.target, role: 'link' } } : e));
  const kept = buildGenerationRequest(s, raw, {}).user;
  assert.ok(kept.includes(ID) && !kept.includes('NEW_ORDER'));
  assert.equal(plain.split('\n').filter((l) => !/Click/.test(l)).join('\n'), kept.split('\n').filter((l) => !/Click/.test(l)).join('\n'));
});

test('decision 100: recordings that create nothing are sent as they were', () => {
  for (const id of ['cart-editor', 'tab-switch', 'upload']) {
    const c = byId(id);
    const { user, createdRecords } = buildGenerationRequest(defaultSettings(), c.recording, {});
    assert.deepEqual(createdRecords, []);
    assert.doesNotMatch(user, /<NEW_|Records created while recording/, id);
    if (id === 'cart-editor') assert.ok(user.includes('/cart-nested'));
  }
});

test('decision 100: a record of unknown origin keeps its ID, next to a created one', () => {
  const c = byId('date-pick');
  const other = '2077';
  c.recording.snapshots.at(-1).links = [{ text: 'Acme', href: `/customers/${other}` }];
  c.recording.events.unshift({ ...c.recording.events[0], type: 'navigate', url: `http://localhost:4310/customers/${other}` });
  const { user } = buildGenerationRequest(defaultSettings(), c.recording, {});
  assert.ok(user.includes(`/customers/${other}`));
  assert.ok(!/\b1043\b/.test(user) && user.includes(REF));
});

const ORG = 'https://shop.example.test';
const nav = (url, fromUrl) => ({ type: 'navigate', url, ...(fromUrl ? { fromUrl } : {}) });
const save = (url) => ({ type: 'click', url, target: { role: 'button', tag: 'button', accessibleName: 'Save' } });
const rec = (o, id) => `${ORG}/${o}/${id}`;
const create = (o, id, query = '') => { const at = `${ORG}/${o}/new${query}`; return [nav(at), save(at), nav(rec(o, id), at)]; };

test('decision 100: several new records of one object, a child of a new parent, and repeated mentions keep their names', () => {
  const [a, b, q, customer] = ['1043', '1044', '3f2b8c1a-5d4e-4f6a-9b7c-0123456789ab', '2077'];
  const events = [nav(rec('customers', customer)), ...create('orders', a), ...create('quotes', q, `?order_id=${a}&next=${encodeURIComponent(`/orders/${a}`)}`), ...create('orders', b), nav(rec('orders', a), rec('orders', b))];
  const ids = recordIdEvidence(events, siteConfig);
  assert.deepEqual(ids.existing.map((x) => x.id), [customer]);
  const refs = recordRefs(ids.created);
  assert.deepEqual(refs.map((r) => [r.placeholder, r.id]), [['<NEW_ORDER_ID_1>', a], ['<NEW_QUOTE_ID_1>', q], ['<NEW_ORDER_ID_2>', b]]);
  const text = events.filter((e) => e.type === 'navigate').map((e) => e.url).join('\n');
  const out = withoutCreatedIds(text, refs);
  assert.deepEqual(exposedRecordIds(text, refs).sort(), [q, a, b].sort());
  assert.deepEqual(exposedRecordIds(out, refs), []);
  assert.ok(out.includes(`/customers/${customer}`));
  assert.ok(out.includes('/quotes/new?order_id=<NEW_ORDER_ID_1>&next=%2Forders%2F<NEW_ORDER_ID_1>'), 'the child still says whose child it is');
  assert.equal(out.split('<NEW_ORDER_ID_1>').length - 1, 4);
  assert.equal(out.split('<NEW_ORDER_ID_2>').length - 1, 1);
});

test('decision 163 (item 17): which numbers and UUIDs are the created record; unrelated values are not touched', () => {
  const four = recordRefs([{ id: '1043', object: 'order', at: 'orders/' }]);
  assert.equal(withoutCreatedIds('1043 /1043/ id=1043&x %2F1043%2F Order #1043, "1043" 1043.', four), '<NEW_ORDER_ID_1> /<NEW_ORDER_ID_1>/ id=<NEW_ORDER_ID_1>&x %2F<NEW_ORDER_ID_1>%2F Order #<NEW_ORDER_ID_1>, "<NEW_ORDER_ID_1>" <NEW_ORDER_ID_1>.');
  const others = '10430 x1043 WID-1043 $1043 1043.50 1043,50 1043-05-01 2.1043 item_1043 104';
  assert.equal(withoutCreatedIds(others, four), others);
  // Up to three digits: only behind the text that stood before it in the recorded URL.
  assert.deepEqual(['7', '042', '999', '1000', 'a1'].map(isShortId), [true, true, true, false, false]);
  const short = recordRefs([{ id: '7', object: 'order', at: 'orders/' }]);
  assert.equal(withoutCreatedIds('/orders/7 /orders/7/edit %2Forders%2F7 /orders/77 /customers/7 quantity 7', short), '/orders/<NEW_ORDER_ID_1> /orders/<NEW_ORDER_ID_1>/edit %2Forders%2F<NEW_ORDER_ID_1> /orders/77 /customers/7 quantity 7');
  // A UUID in either case.
  const id = '3f2b8c1a-5d4e-4f6a-9b7c-0123456789ab';
  const uuid = recordRefs([{ id, object: 'line-item', at: 'line-items/' }], [{ id: id.toUpperCase(), object: 'line-item', at: 'line-items/' }]);
  assert.equal(uuid.length, 1, 'one record');
  assert.equal(withoutCreatedIds(`${id} ${id.toUpperCase()} ${id}0`, uuid), `<NEW_LINEITEM_ID_1> <NEW_LINEITEM_ID_1> ${id}0`);
  assert.equal(recordRefs([{ id: '1043', object: '' }])[0].placeholder, '<NEW_RECORD_ID_1>');
  assert.deepEqual(recordRefs([{ id: '7', object: 'order', at: 'orders/' }, { id: '7', object: 'invoice', at: 'invoices/' }]).map((r) => r.placeholder), ['<NEW_ORDER_ID_1>', '<NEW_INVOICE_ID_1>'], 'two records can share a short number');
  for (const same of ['no id here', '', null]) assert.equal(sendableText(same, four), same);
});

const script = (url) => ({ framework: 'playwright', language: 'Python', files: [{ path: 'tests/test_a.py', role: 'spec', content: `def test_tc_001(page):\n    # ${REF} is created by this test\n    page.goto("${url}")\n` }], locators: [], gaps: [] });
const process = (url) => {
  const c = byId('date-pick');
  const s = defaultSettings();
  s.automation = { ...s.automation, framework: 'playwright', language: 'Python' };
  const a = buildAutomationRequest(s, c.recording, { id: 'r', recordingId: c.recording.id, testCases: [tc()], maskMap: [] }, ['TC-001']);
  return { framework: 'playwright', language: 'Python', ...processAutomation(script(url), { framework: 'playwright', language: 'Python', caseIds: ['TC-001'], grounding: a.grounding, recordIds: a.recordIds }) };
};

test('decision 104: a reference written as a value blocks the script like the ID does, and is grounded no better', () => {
  const withId = process(`/orders/${ID}`);
  const withRef = process(`/orders/${REF}`);
  const [x, y] = [withId, withRef].map((r) => r.files[0].recordIds);
  assert.deepEqual(y.map((r) => [r.id, r.line, r.use, r.reference]), [[REF, x[0].line, 'navigation', true]], 'the comment is no finding');
  assert.equal(x[0].id, ID);
  assert.equal(x[0].reference, undefined);
  const verdicts = (r) => r.grounding.items.map((i) => [i.kind, i.verdict]);
  assert.deepEqual(verdicts(withRef), verdicts(withId));
  assert.match(recordIdLines(withRef.files)[0], /is only a name for the ID of the order record created while recording, not a value\. The script cannot run with it\./);
  const ready = executionReadiness(withRef);
  assert.equal(ready.overall, 'blocked');
  assert.ok(withRef.files[0].content.includes(REF), 'the code is not changed');
});

test('decision 104: references are found in the spellings a model may use; the independent ID check does not depend on them', () => {
  const at = (s, l = 'TypeScript', role) => findRecordRefs(s, l, recordRefs(opp), role).map((r) => [r.id, r.line]);
  assert.deepEqual(at(`page.goto('/orders/%3CNEW_ORDER_ID_1%3E');\npage.goto('/orders/NEW_ORDER_ID_1');\nconst a = '<NEW_QUOTE_ID_7>';`), [[REF, 1], [REF, 2], ['<NEW_QUOTE_ID_7>', 3]]);
  assert.deepEqual(at(`// ${REF}\nconst id = process.env.NEW_ORDER_ID;\nconst r = /\\/orders\\/\\d+$/;`), []);
  assert.deepEqual(at(`caseId,id\nTC-001,${REF}\n`, '', 'data'), [[REF, 2]]);
  assert.equal(findRecordIds(`page.goto('/r/${ID}')`, 'TypeScript', opp).length, 1);
  assert.equal(findRecordIds(`page.goto('/r/${REF}')`, 'TypeScript', opp).length, 0);
});

test('decision 104: the case hints are the same for a case with the ID and for one with the reference', () => {
  const c = byId('date-pick');
  const hints = (id) => groundCases([tc({ steps: [{ step: 1, action: `Open "${id}" and click "Nowhere"`, expected: `"/orders/${id}" opens` }] })], c.recording, []);
  assert.deepEqual(hints(REF), hints(ID));
  assert.deepEqual(hints(REF)[0].names, ['Nowhere']);
});

test('decision 104: the evaluation counts a reference like the ID in the forbidden pattern and shows what was sent', async () => {
  const c = byId('date-pick');
  const cases = JSON.stringify({ summary: '', testCases: [1, 2, 3, 4, 5].map((n) => ({ id: `TC-00${n}`, title: `Case ${n}`, module: 'm', type: 'Functional', priority: 'High', tags: [], acceptanceCriteria: [], userContext: '', preconditions: [], dataSetup: [], testData: [], steps: [{ step: 1, action: 'Open', expected: 'Opens' }], expectedResult: 'ok', automationCandidate: { value: true, reason: 'r' } })) });
  const run = (url) => runCase(c, { live: false }, async ({ task }) => ({ text: task === 'testcases' ? cases : JSON.stringify(script(url)), truncated: false, usage: {} }), grounding);
  const [withId, withRef] = [await run(`/orders/${ID}`), await run(`/orders/${REF}`)];
  const forbidden = (r) => [r.automation.forbidden.filter((f) => f.where === 'code').map((f) => f.id), r.integrity.forbiddenSource.counts];
  assert.deepEqual(forbidden(withRef)[0], forbidden(withId)[0]);
  assert.equal(withRef.integrity.forbiddenSource.counts.raw, withId.integrity.forbiddenSource.counts.raw);
  assert.ok(forbidden(withId)[0].includes('new-record-id'));
  assert.equal(withRef.integrity.recordIds.length, 1);
  assert.deepEqual(withRef.exposure, { requests: 2, createdIdsSent: 0, existing: 0, existingKept: 0 });
});

test('decision 100 Fix with AI: old code with the ID is found again; a fix never brings a reference into the code', () => {
  const refs = recordRefs(opp);
  const loc = { id: 'L1', strategy: 'css', value: '#x', usedIn: ['a.spec.ts'] };
  const run = (content) => ({ files: [{ name: 'a.spec.ts', path: 'a.spec.ts', content }] });
  const line = (id, sel) => `await page.locator('[data-id="${id}"] ${sel}').click();`;
  const fix = (oldCode, newCode) => ({ oldCode, newCode, locator: { strategy: 'css', value: '#y' }, reason: '' });
  // The script holds the ID, the model names the reference: the replacement fits the script, and no ID is added.
  const back = fixInOldTerms(fix(line(REF, '#x'), line(REF, '#y')), run(line(ID, '#x')), loc, refs);
  assert.deepEqual([back.oldCode, back.newCode], [line(ID, '#x'), line(ID, '#y')]);
  // The script holds the reference itself: the answer already fits.
  assert.equal(fixInOldTerms(fix(line(REF, '#x'), line(REF, '#y')), run(line(REF, '#x')), loc, refs).oldCode, line(REF, '#x'));
  // No created record: the answer is handed on as it is.
  assert.equal(fixInOldTerms(fix('a', 'b'), run('a'), loc, []).newCode, 'b');
  assert.equal(usesNewReference(fix(line(REF, '#x'), line(REF, '#y')), loc, refs), false);
  assert.equal(usesNewReference(fix("page.locator('#x')", line(REF, '#y')), loc, refs), true);
  assert.equal(usesNewReference({ ...fix('a', 'b'), locator: { strategy: 'css', value: `[href*="${REF}"]` } }, loc, refs), true);
});
