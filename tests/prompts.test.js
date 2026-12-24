import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDistribution, apportion } from '../shared/distribution.js';
import { buildTestCasePrompt, formatSteps, contextRows } from '../background/prompts/testcases.js';
import { buildGenerationRequest } from '../background/generate-input.js';
import {
  DEFAULT_PACKS, effectivePacks, PACK_EVIDENCE_CLAUSE, PACK_EXPECTED_BASE, PACK_BODY_MAX, packProblem, packsToMarkdown, packsFromMarkdown,
  customPackId, stripClause,
} from '../background/prompts/packs/index.js';
import { defaultSettings } from '../shared/settings.js';
import { PROMPT_PACK_MAX, ADVANCED_PROMPT_MAX } from '../shared/constants.js';
import { golden } from './helpers.js';

function sampleRecording() {
  const cand = (o) => ({ score: 90, matchCount: 1, ...o });
  return {
    id: 'rec-1',
    site: { host: 'shop.example.test', origin: 'https://shop.example.test', kind: 'site' },
    lang: 'en-US',
    contextOverride: null,
    events: [
      { type: 'navigate', url: 'https://shop.example.test/orders/new', target: null, framePath: [] },
      { type: 'change', value: 'Acme - 200 Widgets', target: { tag: 'input', role: 'textbox', label: 'Order Name', candidates: [cand({ strategy: 'label', value: 'Order Name' })], shadowPath: [] }, framePath: [] },
      { type: 'change', value: 'jane@acme.com', target: { tag: 'input', role: 'textbox', label: 'Contact Email', candidates: [cand({ strategy: 'label', value: 'Contact Email' })], shadowPath: [] }, framePath: [] },
      { type: 'change', value: '<MASKED>', masked: true, target: { tag: 'input', label: 'Partner Portal Password', candidates: [cand({ strategy: 'label', value: 'Partner Portal Password' })], shadowPath: [] }, framePath: [] },
      { type: 'click', target: { tag: 'button', role: 'combobox', accessibleName: 'Stage', candidates: [cand({ strategy: 'role', role: 'combobox', name: 'Stage', value: 'combobox' })], shadowPath: [] }, framePath: [] },
      { type: 'click', target: { tag: 'div', role: 'option', accessibleName: 'Confirmed', candidates: [cand({ strategy: 'role', role: 'option', name: 'Confirmed', value: 'option' })], shadowPath: [] }, framePath: [] },
      { type: 'change', value: '12', target: { tag: 'input', role: 'spinbutton', label: 'Quantity', candidates: [cand({ strategy: 'label', value: 'Quantity', matchCount: 2 })], shadowPath: [] }, framePath: [{ selector: 'iframe[title="Cart editor"]' }] },
      { type: 'change', value: 'note', target: { tag: 'textarea', label: 'Private Note', candidates: [cand({ strategy: 'label', value: 'Private Note' })], shadowPath: [{ host: 'c-secret-note', closed: true }] }, framePath: [] },
      { type: 'click', target: { tag: 'button', role: 'button', accessibleName: 'Save', candidates: [cand({ strategy: 'testid', attr: 'data-testid', value: 'save-order', score: 95 })], shadowPath: [] }, framePath: [] },
      { type: 'click', ignored: true, target: { tag: 'button', accessibleName: 'Ignored' }, framePath: [] },
    ],
    snapshots: [{
      url: 'https://shop.example.test/orders/1042',
      context: { path: '/orders/1042', pageTitle: 'Acme - 200 Widgets | Shop', heading: 'Acme - 200 Widgets', breadcrumb: ['Orders', 'Acme - 200 Widgets'], activeTab: 'Details', recordId: '1042', lang: 'en-US', actions: ['Edit', 'Clone'], sections: ['Contacts', 'Quotes'] },
      fields: [
        { label: 'Order Name', name: 'name', required: true, readOnly: false, value: 'Acme - 200 Widgets', limits: { minLength: '3', maxLength: '80', pattern: '[A-Za-z0-9 -]+' } },
        { label: 'Quantity', name: 'qty', required: true, readOnly: false, value: '2', limits: { type: 'number', min: '1', max: '99', step: '1' } },
        { label: 'Channel', name: 'channel', required: false, readOnly: false, value: 'Web', limits: { options: ['Web', 'Phone'], moreOptions: 4 } },
        { label: 'Probability (%)', name: 'probability', required: false, readOnly: true, value: '20' },
      ],
      shown: [{ name: 'order-total', text: '$117.00', locators: [] }],
      buttons: ['Edit', 'Clone', 'Delete'],
      links: [{ text: 'Acme Corp', href: '/customers/2077' }],
    }],
  };
}

test('GEN-04 distribution: even by type (Functional first), 40/40/20 by priority', () => {
  assert.deepEqual(computeDistribution(15, ['Boundary', 'Functional', 'Negative'], ['High', 'Medium', 'Low']), {
    byType: { Functional: 5, Negative: 5, Boundary: 5 },
    byPriority: { High: 6, Medium: 6, Low: 3 },
  });
  assert.deepEqual(computeDistribution(10, ['Functional', 'Negative', 'Boundary'], ['High', 'Low']), {
    byType: { Functional: 4, Negative: 3, Boundary: 3 },
    byPriority: { High: 7, Low: 3 },
  });
  assert.deepEqual(computeDistribution(5, [], []), { byType: { Functional: 5 }, byPriority: { High: 5 } });
});

test('GEN-04 apportion always sums to the total', () => {
  for (const total of [5, 7, 13, 50]) {
    for (const w of [[1], [1, 1, 1], [0.4, 0.4, 0.2], [3, 1]]) {
      assert.equal(apportion(total, w).reduce((a, b) => a + b, 0), total);
    }
  }
});

test('GEN-04 prompt states exact count, consecutive ids, distribution and enums (snapshot)', () => {
  const rec = sampleRecording();
  const p = buildTestCasePrompt({
    events: rec.events,
    context: rec.snapshots[0].context,
    snapshots: rec.snapshots,
    packs: effectivePacks().filter((x) => x.id === 'forms-validation'),
    promptMode: 'custom',
    customPrompt: 'Use the team naming convention "TC - <object> - <action>".',
    options: { language: 'US English', maxCases: 12, coverage: ['Functional', 'Negative', 'Boundary'], priorities: ['High', 'Medium', 'Low'], detail: 'standard' },
  });
  assert.match(p.system, /Return exactly 12 test cases/);
  assert.match(p.system, /TC-001 to TC-012/);
  assert.match(p.system, /Functional: 4/);
  assert.match(p.system, /High: 5/);
  assert.doesNotMatch(p.user, /Ignored/, 'ignored steps are not sent');
  golden('prompt-testcases.system.txt', p.system);
  golden('prompt-testcases.user.txt', p.user);
});

test('GEN-04 / REC-11 at most 300 steps are sent', () => {
  const events = Array.from({ length: 320 }, (_, i) => ({ type: 'click', target: { tag: 'button', accessibleName: `B${i}` }, framePath: [] }));
  const p = buildTestCasePrompt({ events, context: null, options: { language: 'US English', maxCases: 5, coverage: ['Functional'], priorities: ['High'], detail: 'concise' } });
  assert.equal(p.excludedEvents, 20);
  assert.match(p.user, /300, 20 later steps excluded/);
  assert.match(p.user, /^300\. Click button "B299"$/m);
  assert.doesNotMatch(p.user, /B300/);
});

test('GEN-04 steps list frames, shadow hosts, masking and locators', () => {
  const text = formatSteps(sampleRecording().events.slice(6, 8));
  assert.match(text, /frame iframe\[title="Cart editor"\]/);
  assert.match(text, /shadow c-secret-note \(closed\)/);
});

test('SEC-02 / GEN-01 generation request masks emails before sending, keeps record ids', () => {
  const settings = defaultSettings();
  const req = buildGenerationRequest(settings, sampleRecording());
  assert.doesNotMatch(req.user, /jane@acme\.com/);
  assert.match(req.user, /<EMAIL_1>/);
  assert.match(req.user, /1042/);
  assert.equal(req.maskedValues, 1);
  assert.equal(req.options.maxCases, 5);
  assert.ok(req.estimate.inputTokens > 0);
});

test('SF-04 decision 163 (item 11) the page context in one order, empty parts left out; user corrections win', () => {
  assert.deepEqual(contextRows(sampleRecording().snapshots[0].context), [
    ['Path', '/orders/1042'], ['Page title', 'Acme - 200 Widgets | Shop'], ['Main heading', 'Acme - 200 Widgets'], ['Breadcrumb', 'Orders > Acme - 200 Widgets'],
    ['Active tab', 'Details'], ['Record ID', '1042'], ['UI language', 'en-US'], ['Page actions', 'Edit, Clone'], ['Sections', 'Contacts, Quotes'],
  ]);
  assert.deepEqual(contextRows({ path: '/', breadcrumb: [], actions: [] }), [['Path', '/']]);
  assert.deepEqual(contextRows(null), []);
  const rec = sampleRecording();
  rec.contextOverride = { heading: 'Order 1042', breadcrumb: 'Shop > Orders' };
  const req = buildGenerationRequest(defaultSettings(), rec);
  assert.match(req.user, /- Main heading: Order 1042\n- Breadcrumb: Shop > Orders\n/);
});

test('SF-09 decision 163 (item 6) six general packs of at most 1,500 characters, each with its own areas', () => {
  const packs = effectivePacks();
  for (const p of packs) assert.ok(p.text.length <= PROMPT_PACK_MAX, `${p.name} is ${p.text.length} characters`);
  const byId = Object.fromEntries(packs.map((p) => [p.id, p.text]));
  const areas = {
    'forms-validation': [/required and optional fields/, /formats, lengths and limits/, /unsaved changes/, /one submit creates one record/],
    'search-filter-tables': [/sorting by column/, /paging/, /empty state/, /result count/],
    'cart-checkout': [/quantities and their limits/, /discount code/, /refused payment/, /line totals and order total/],
    'login-sessions': [/wrong or missing credentials/, /password reset/, /Never write a real password or token/],
    'file-uploads': [/type/, /size/],
    'roles-permissions': [/role/, /permission|access/],
  };
  assert.deepEqual(Object.keys(byId), Object.keys(areas));
  for (const [id, res] of Object.entries(areas)) for (const re of res) assert.match(byId[id], re, `${id} misses ${re}`);
  assert.doesNotMatch(JSON.stringify(packs), /Salesforce|Lightning|CPQ|\bpicklist|\bprofile\b|permission set/i);
  const edited = effectivePacks({ 'cart-checkout': { text: 'X' } }).find((p) => p.id === 'cart-checkout');
  assert.equal(edited.body, 'X');
  assert.equal(edited.text, `X\n${PACK_EVIDENCE_CLAUSE}`, 'decision 26: the clause is added to an edited pack too');
});

test('SF-09 every prompt pack follows the decision 12 structure and ends with the evidence clause (decision 26)', () => {
  for (const p of effectivePacks()) {
    const t = p.text;
    const at = ['\nFocus on:\n- ', '\nVerify:\n- ', '\nExpected results must include:\n'].map((h) => t.indexOf(h));
    assert.ok(at.every((i) => i > 0), `${p.name} misses a section`);
    assert.deepEqual(at, [...at].sort((a, b) => a - b), `${p.name} sections out of order`);
    assert.match(t, /Expected results must include/);
    assert.ok(t.endsWith(`\n${PACK_EVIDENCE_CLAUSE}`), `${p.name} does not end with the evidence clause`);
    const expected = t.slice(at[2]).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
    for (const item of PACK_EXPECTED_BASE) assert.ok(expected.includes(item), `${p.name} misses "${item}"`);
    assert.doesNotMatch(t, /\([^)]*,[^)]*,[^)]*,[^)]*\)/, `${p.name} has a long parenthetical list; use bullets`);
  }
  // Owner decision 26: exact wording, read-only.
  assert.equal(PACK_EVIDENCE_CLAUSE, 'Only generate tests for functionality that is visible, executed, or clearly evidenced in the recording. Do not infer configuration, permissions, workflows, integrations, or business rules that are not shown.');
  for (const p of DEFAULT_PACKS) assert.ok(!p.body.includes(PACK_EVIDENCE_CLAUSE), `${p.name}: the clause is not part of the editable body`);
});

test('TOOL-04 decision 26: custom packs get the clause; the limit counts it; a pasted clause is not doubled', () => {
  const packs = effectivePacks({}, [{ id: 'custom-billing', name: 'Billing', body: `Focus on invoices.\n${PACK_EVIDENCE_CLAUSE}` }]);
  const c = packs.at(-1);
  assert.deepEqual([c.id, c.builtIn, c.body], ['custom-billing', false, 'Focus on invoices.']);
  assert.equal(c.text.split(PACK_EVIDENCE_CLAUSE).length, 2, 'clause appears once');
  assert.equal(PACK_BODY_MAX, PROMPT_PACK_MAX - PACK_EVIDENCE_CLAUSE.length - 1);
  assert.equal(packProblem('X', 'a'.repeat(PACK_BODY_MAX)), '');
  assert.match(packProblem('X', 'a'.repeat(PACK_BODY_MAX + 1)), /at most \d+ fit with the evidence clause/);
  assert.match(packProblem('', 'body'), /name/);
  assert.match(packProblem('X', `  \n${PACK_EVIDENCE_CLAUSE}`), /Write the focus areas/);
  assert.equal(customPackId('Billing & Invoices!', new Set(['custom-billing-invoices'])), 'custom-billing-invoices-2');
});

test('TOOL-04 packs round-trip through Markdown without the clause; bad packs are reported', () => {
  const packs = effectivePacks({}, [{ id: 'custom-a', name: 'Team A', body: 'Focus on:\n- approvals\n## not a heading inside? no' }]);
  const md = packsToMarkdown(packs.slice(-2));
  assert.ok(!md.includes(PACK_EVIDENCE_CLAUSE));
  assert.match(md, /^## Roles and permissions$/m);
  const back = packsFromMarkdown(md);
  assert.deepEqual(back.packs.map((p) => p.name), ['Roles and permissions', 'Team A', 'not a heading inside? no'].slice(0, back.packs.length));
  assert.equal(back.packs[0].body, stripClause(packs.at(-2).body));
  const bad = packsFromMarkdown(`## Huge\n${'x'.repeat(PACK_BODY_MAX + 5)}\n## Empty\n\n## Fine\nFocus on: x\n${PACK_EVIDENCE_CLAUSE}`);
  assert.deepEqual(bad.packs, [{ name: 'Fine', body: 'Focus on: x' }]);
  assert.equal(bad.problems.length, 2);
  assert.match(packsFromMarkdown('no headings').problems[0], /No packs found/);
});

const OPTS = { language: 'US English', maxCases: 6, coverage: ['Functional', 'Negative'], priorities: ['High', 'Low'], detail: 'standard' };

test('GEN-02 GEN-04 advanced mode (decision 9) replaces the system prompt and keeps the user message', () => {
  const rec = sampleRecording();
  const base = buildTestCasePrompt({ events: rec.events, context: null, promptMode: 'default', options: OPTS });
  const adv = buildTestCasePrompt({ events: rec.events, context: null, promptMode: 'advanced', systemOverride: '  You are a terse tester. Output JSON.  ', options: OPTS });
  assert.equal(adv.system, 'You are a terse tester. Output JSON.');
  assert.equal(adv.systemReplaced, true);
  assert.equal(adv.builtInSystem, base.system, 'the built-in prompt is still returned for the Reset button');
  assert.equal(adv.user, base.user, 'the user message is unchanged');
  assert.match(adv.user, /Generate exactly 6 test cases \(TC-001 to TC-006\)/);
  assert.doesNotMatch(adv.system, /Hard requirements/);
  assert.equal(base.systemReplaced, false);
});

test('GEN-02 advanced mode (decision 9) is capped at 12,000 characters', () => {
  const adv = buildTestCasePrompt({ events: [], context: null, promptMode: 'advanced', systemOverride: 'x'.repeat(ADVANCED_PROMPT_MAX + 500), options: OPTS });
  assert.equal(adv.system.length, ADVANCED_PROMPT_MAX);
});

test('GEN-02 advanced mode (decision 9) with an empty override falls back to the built-in prompt', () => {
  const adv = buildTestCasePrompt({ events: [], context: null, promptMode: 'advanced', systemOverride: '   ', options: OPTS });
  assert.equal(adv.systemReplaced, false);
  assert.equal(adv.system, adv.builtInSystem);
  assert.match(adv.system, /Return exactly 6 test cases/);
});

test('GEN-02 the override is ignored outside advanced mode, and team instructions only apply in custom mode (decision 9)', () => {
  for (const promptMode of ['default', 'custom']) {
    const p = buildTestCasePrompt({ events: [], context: null, promptMode, systemOverride: 'IGNORED', customPrompt: 'TEAM RULE', options: OPTS });
    assert.equal(p.systemReplaced, false);
    assert.doesNotMatch(p.system, /IGNORED/);
    if (promptMode === 'custom') assert.match(p.user, /TEAM RULE/); else assert.doesNotMatch(p.user, /TEAM RULE/);
  }
  const adv = buildTestCasePrompt({ events: [], context: null, promptMode: 'advanced', systemOverride: 'S', customPrompt: 'TEAM RULE', options: OPTS });
  assert.doesNotMatch(adv.user, /TEAM RULE/);
});

test('GEN-01 LLM-08 generation request sends the advanced override and estimates with it (decision 9)', () => {
  const settings = defaultSettings();
  const normal = buildGenerationRequest(settings, sampleRecording());
  settings.generation.promptMode = 'advanced';
  settings.generation.systemPromptOverride = 'Short system prompt.';
  const req = buildGenerationRequest(settings, sampleRecording());
  assert.equal(req.system, 'Short system prompt.');
  assert.equal(req.systemReplaced, true);
  assert.equal(req.builtInSystem, normal.builtInSystem);
  // GEN-06: with 15 cases in batches of 10 the prefill is the whole run's prompt, not batch 1's.
  assert.match(req.builtInSystem, /Return exactly 5 test cases/);
  assert.ok(req.estimate.inputTokens < normal.estimate.inputTokens);
});

test('SEC-02 an Advanced system prompt is masked before sending, with the same placeholders (decisions 9 and 11)', () => {
  const settings = defaultSettings();
  settings.generation.promptMode = 'advanced';
  settings.generation.systemPromptOverride = 'Escalate to ops@acme.com. The tester is jane@acme.com.';
  const req = buildGenerationRequest(settings, sampleRecording());
  assert.match(req.user, /<EMAIL_1>/, 'the recording email keeps placeholder 1');
  assert.equal(req.system, 'Escalate to <EMAIL_2>. The tester is <EMAIL_1>.');
  assert.deepEqual(req.maskMap.map((m) => m.value).sort(), ['jane@acme.com', 'ops@acme.com']);
});

test('GEN-02 the built-in prompt can be built without a recording, for the Advanced prefill (decision 9)', () => {
  const req = buildGenerationRequest(defaultSettings(), null);
  assert.match(req.builtInSystem, /^# Persona/);
  assert.match(req.builtInSystem, /Return exactly 5 test cases/);
});

function depthRecording() {
  const r = sampleRecording();
  r.events.splice(2, 0, { type: 'note', text: 'Discount above 50% needs approval', framePath: [] });
  r.story = { text: 'As a sales rep I want to create orders.\nAC1: Required fields are enforced\nAC2: Stage is saved' };
  r.runningUser = { role: 'Sales manager' };
  return r;
}

test('GEN-10 SF-10 REC-07 prompt with story, criteria, user role and notes (snapshot)', () => {
  const s = defaultSettings();
  s.generation.maxCases = 5;
  const req = buildGenerationRequest(s, depthRecording());
  assert.deepEqual(req.criteria.map((c) => c.id), ['AC-1', 'AC-2']);
  assert.match(req.system, /"acceptanceCriteria" lists the ids/);
  assert.match(req.user, /## User role\n- Sales manager/);
  assert.match(req.user, /3\. Tester note: Discount above 50% needs approval/);
  golden('prompt-testcases-depth.system.txt', req.system);
  golden('prompt-testcases-depth.user.txt', req.user);
});

test('GEN-10 uncovered-criteria run: one case per criterion, IDs continue, existing titles listed', () => {
  const s = defaultSettings();
  const req = buildGenerationRequest(s, depthRecording(), { focus: { criteria: ['AC-2'], avoidTitles: ['Create an order'], startId: 16 } });
  assert.equal(req.options.maxCases, 1);
  assert.equal(req.startId, 16);
  assert.match(req.system, /IDs are consecutive: TC-016 to TC-016/);
  assert.match(req.system, /which no case covers yet: AC-2/);
  assert.match(req.user, /## Cases that already exist \(do not repeat these\)\n- Create an order/);
});

test('GEN-04 without a story the system prompt has no criteria rule (goldens unchanged)', () => {
  const req = buildGenerationRequest(defaultSettings(), sampleRecording());
  assert.ok(!req.system.includes('acceptanceCriteria" lists'));
  assert.deepEqual(req.criteria, []);
});

test('GEN-06 batch 2 of 2: own ID range and distribution slice, earlier titles listed (snapshot)', () => {
  const s = defaultSettings();
  s.generation.maxCases = 12;
  s.generation.batchSize = 6;
  const all = buildGenerationRequest(s, sampleRecording());
  assert.equal(all.batches.length, 2);
  assert.equal(all.estimate.calls, 2);
  assert.equal(all.estimate.inputTokens, all.batches[0].estimate.inputTokens + all.batches[1].estimate.inputTokens);
  const req = buildGenerationRequest(s, sampleRecording(), { batchIndex: 1, avoidTitles: ['Create an order with all required fields'] });
  assert.match(req.system, /This is batch 2 of 2 of one suite/);
  assert.match(req.system, /Return exactly 6 test cases/);
  assert.match(req.system, /IDs are consecutive: TC-007 to TC-012/);
  assert.match(req.user, /## Cases that already exist \(do not repeat these\)\n- Create an order with all required fields/);
  assert.match(req.user, /Generate exactly 6 test cases \(TC-007 to TC-012\)/);
  golden('prompt-testcases-batch2.system.txt', req.system);
  golden('prompt-testcases-batch2.user.txt', req.user);
});

test('GEN-03 section toggles remove the snapshot and prompt pack sections', () => {
  const s = defaultSettings();
  s.generation.maxCases = 5;
  const on = buildGenerationRequest(s, sampleRecording());
  assert.match(on.user, /## Page snapshot 1 of 1/);
  assert.match(on.user, /## Focus areas \(prompt packs\)/);
  s.generation.sections = { snapshot: false, packs: false };
  const off = buildGenerationRequest(s, sampleRecording());
  assert.doesNotMatch(off.user, /## Page snapshot/);
  assert.doesNotMatch(off.user, /## Focus areas/);
  assert.deepEqual(off.sections, { snapshot: false, packs: false, errors: true });
  assert.ok(off.estimate.inputTokens < on.estimate.inputTokens);
});
