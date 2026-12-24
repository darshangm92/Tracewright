// Step 3: JSON export of the current cases (T21), starting prices (T22, T23, T25) and the cost on other models (T24).
import test from 'node:test';
import assert from 'node:assert/strict';
import { testCasesToJson, JSON_FORMAT } from '../shared/exporters/json.js';
import { validate, TEST_CASE_SCHEMA } from '../shared/schema.js';
import { DEFAULT_PRICING, PROVIDER_PRICING, PRICING_VERSION } from '../shared/constants.js';
import { mergeSettings, editedLimitTables } from '../shared/settings.js';
import { providerOf, PROVIDER_DEFAULT_MODELS, firstModelFor } from '../shared/providers.js';
import { costUsd, priceFor, costOnOtherModels, formatUsdFine, estimateRun, budgetCheck } from '../background/llm/usage.js';

const testCase = (id, extra = {}) => ({
  id, title: `Case ${id}`, module: 'Orders', type: 'Functional', priority: 'High', tags: ['smoke'], acceptanceCriteria: ['AC1'],
  preconditions: ['Signed in'], dataSetup: [], testData: ['Email: <EMAIL_1>'],
  steps: [{ step: 4, action: 'Open "Orders"', expected: 'The list shows' }, { step: 9, action: 'Click Save', expected: 'Saved' }],
  expectedResult: 'The order exists', automationCandidate: { value: true, reason: 'Stable' }, ...extra,
});

test('T21 the JSON export holds the current cases, valid against the case schema, and says what it is', () => {
  const text = testCasesToJson({
    summary: 'S', context: { path: '/orders', pageTitle: 'Orders', url: 'https://secret.example.com/x' },
    testCases: [testCase('TC-001', { title: 'Edited title' }), testCase('TC-007', { acceptanceCriteria: [], internalNote: 'x' })],
    criteria: [{ id: 'AC1', text: 'Save works' }, { id: 'AC2', text: 'Errors' }],
    scores: { 'TC-001': '3 (before edit)', 'TC-007': '4.5' }, review: { overallScore: 4 },
  }, { masked: true, scope: 'selected', model: 'openai/gpt-oss-120b', generatedAt: 0, exportedAt: new Date('2026-12-24T10:00:00Z') });
  const d = JSON.parse(text);
  assert.equal(d.format, JSON_FORMAT);
  assert.equal(d.formatVersion, 1);
  assert.deepEqual([d.masked, d.scope, d.model, d.exportedAt], [true, 'selected', 'openai/gpt-oss-120b', '2026-12-24T10:00:00.000Z']);
  assert.deepEqual(d.page, { path: '/orders', title: 'Orders' }); // no address
  assert.equal(d.testCases[0].title, 'Edited title');
  assert.deepEqual(d.testCases[0].steps.map((s) => s.step), [1, 2]);
  for (const c of d.testCases) assert.deepEqual(validate(c, TEST_CASE_SCHEMA), []);
  assert.equal('internalNote' in d.testCases[1], false);
  assert.deepEqual([d.testCases[0].reviewScore, d.testCases[0].reviewedBeforeEdit], [3, true]);
  assert.deepEqual([d.testCases[1].reviewScore, d.testCases[1].reviewedBeforeEdit], [4.5, false]);
  assert.deepEqual(d.acceptanceCriteria.map((a) => a.coveredBy), [['TC-001'], []]);
  assert.equal(text.includes('maskMap'), false);
});

test('T21 a plain run has no empty review, criteria or score fields', () => {
  const d = JSON.parse(testCasesToJson({ testCases: [testCase('TC-001')], scores: {} }, { masked: false, scope: 'all' }));
  for (const k of ['review', 'acceptanceCriteria', 'name', 'model', 'page', 'generatedAt']) assert.equal(k in d, false, k);
  assert.equal('reviewScore' in d.testCases[0], false);
});

test('T22 Claude, OpenAI and Gemini have starting prices, none marked verified, each model once', () => {
  assert.deepEqual([...new Set(PROVIDER_PRICING.map((p) => providerOf(p.model)))].sort(), ['anthropic', 'google', 'openai']);
  assert.equal(new Set(DEFAULT_PRICING.map((p) => p.model)).size, DEFAULT_PRICING.length);
  for (const p of DEFAULT_PRICING) {
    assert.ok(p.input > 0 && p.output > p.input, p.model);
    assert.equal(p.verified, false);
    if (p.long) assert.ok(p.long.above > 0 && p.long.input > p.input && p.long.output > p.output, p.model);
  }
  // T25: every model of the starting Claude list has a price.
  for (const m of PROVIDER_DEFAULT_MODELS.anthropic) assert.ok(priceFor(m, DEFAULT_PRICING), m);
});

test('T22 a prompt above the limit pays the long prices for the whole call, per call', () => {
  const haiku = priceFor('anthropic:claude-haiku-5-5', DEFAULT_PRICING);
  assert.equal(costUsd(100000, 1000, haiku), (100000 * 0.1 + 1000 * 0.5) / 1e6);
  assert.equal(costUsd(100001, 1000, haiku), (100001 * 0.5 + 1000 * 2.5) / 1e6);
  // Two calls of 60,000 are two short prompts, not one long one.
  const two = costOnOtherModels([{ inputTokens: 60000, outputTokens: 0 }, { inputTokens: 60000, outputTokens: 0 }], [haiku]);
  assert.equal(two[0].costUsd.toFixed(6), '0.012000');
});

test('T22 with a price, a budget cap checks a Claude run instead of asking about an unknown cost', () => {
  const est = estimateRun({ system: 'S', user: 'U'.repeat(4000), cases: 5, model: 'anthropic:claude-opus-5-6', pricing: mergeSettings(null).pricing });
  assert.equal(est.priceKnown, true);
  assert.equal(budgetCheck({ estimateUsd: est.costUsd, local: est.local, budget: { perRunUsd: 5 } }).status, 'ok');
  assert.equal(budgetCheck({ estimateUsd: est.costUsd, local: est.local, budget: { perRunUsd: 0.001 } }).status, 'over');
});

test('T23 a price table saved before the new rows gets them once; the user\'s rows and removals are kept', () => {
  const mine = { model: 'anthropic:claude-opus-5-6', input: 3, output: 9, verified: true };
  const old = mergeSettings({ pricing: [{ model: 'openai/gpt-oss-120b', input: 1, output: 1, verified: true }, mine] });
  assert.deepEqual(old.pricing.slice(0, 2), [{ model: 'openai/gpt-oss-120b', input: 1, output: 1, verified: true }, mine]);
  assert.equal(old.pricing.filter((p) => p.model === mine.model).length, 1);
  assert.equal(old.pricing.some((p) => p.model === 'openai/gpt-oss-20b'), false); // a removed Groq row stays removed
  assert.ok(old.pricing.some((p) => p.model === 'openai:gpt-6.2-sol'));
  assert.equal(old.pricingVersion, PRICING_VERSION);
  const removed = mergeSettings({ ...old, pricing: old.pricing.filter((p) => providerOf(p.model) !== 'openai') });
  assert.equal(removed.pricing.some((p) => providerOf(p.model) === 'openai'), false);
  // An unedited old table is not "edited" after the upgrade, so Reset does not warn.
  const groqOnly = DEFAULT_PRICING.filter((p) => providerOf(p.model) === 'groq');
  assert.deepEqual(editedLimitTables(mergeSettings({ pricing: groqOnly })), []);
});

test('T24 the cost on other models: cheapest first, without the run\'s own model, local models and unpriced rows', () => {
  const pricing = [
    { model: 'a', input: 1, output: 1, verified: true }, { model: 'b', input: 10, output: 10, verified: false }, { model: 'c', input: 0.1, output: 0.1 },
    { model: 'local:x', input: 0, output: 0 }, { model: 'd', input: null, output: 2 }, { model: '', input: 1, output: 1 }, { model: 'c', input: 5, output: 5 },
  ];
  const list = costOnOtherModels([{ inputTokens: 1000, outputTokens: 1000 }, { inputTokens: 1000, outputTokens: 1000 }], pricing, 'a');
  assert.deepEqual(list.map((m) => [m.model, m.costUsd.toFixed(6), m.verified]), [['c', '0.000400', false], ['b', '0.040000', false]]);
  assert.deepEqual(costOnOtherModels([], pricing), []);
  assert.deepEqual(costOnOtherModels([{ inputTokens: 0, outputTokens: 0 }], pricing), []);
});

test('T24 small costs keep their digits, an unknown one stays unknown', () => {
  assert.deepEqual([null, 0, 0.00001, 0.0004, 0.0035, 0.0184, 1.5].map(formatUsdFine), ['unknown', '$0.00', '<$0.0001', '$0.0004', '$0.0035', '$0.018', '$1.50']);
});

test('T25 a new key starts with the newest listed Opus, then Sonnet, before Haiku', () => {
  const a = (...names) => names.map((n) => `anthropic:claude-${n}`);
  assert.equal(firstModelFor('anthropic', a('haiku-5-5', 'opus-5-5', 'opus-5-6', 'sonnet-5-6')), 'anthropic:claude-opus-5-6');
  assert.equal(firstModelFor('anthropic', a('haiku-5-5', 'opus-5-5', 'sonnet-5-6')), 'anthropic:claude-opus-5-5');
  assert.equal(firstModelFor('anthropic', a('haiku-5-5', 'sonnet-5-5')), 'anthropic:claude-sonnet-5-5');
  assert.equal(firstModelFor('anthropic', a('other')), 'anthropic:claude-other');
  assert.equal(firstModelFor('openai', ['openai:gpt-5', 'openai:x']), 'openai:gpt-5');
});
