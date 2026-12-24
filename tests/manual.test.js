// Keyless mode (SPEC T2, T30 to T34): the masked text to copy, the snapshot, and what may be pasted back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultSettings, mergeSettings } from '../shared/settings.js';
import { masking } from '../shared/dual.js';
import { manualSettings, manualSnapshot, manualRequest, checkManualAnswer, pastedRun, manualError, MANUAL_TAIL, MANUAL_ANSWER_MAX } from '../background/manual-input.js';
import { checklistState } from '../shared/onboarding.js';
import { reviewModelFor, reviewerChoices } from '../shared/review.js';
import { suiteFromText } from '../background/parse-suite.js';

const box = (label) => ({ tag: 'input', role: 'textbox', accessibleName: label, label, candidates: [{ strategy: 'label', value: label, exact: true, score: 85, matchCount: 1, totalCount: 1 }], shadowPath: [] });
const url = 'https://shop.example.test/orders/new';
const ev = (id, type, extra) => ({ id, type, ts: 1, url, frame: { isTop: true, frameId: 0 }, framePath: [], target: null, ...extra });
const recording = () => ({
  id: 'rec-1', active: false, startedAt: 1_760_000_000_000, stoppedAt: 1_760_000_060_000,
  site: { host: 'shop.example.test', origin: 'https://shop.example.test', kind: 'site' }, lang: 'en',
  story: { text: 'As a rep I mail jane.doe@example.com\nAC: the order is saved' },
  events: [
    ev('a', 'navigate', { fromUrl: '' }),
    ev('b', 'change', { target: box('Contact Email'), value: 'jane.doe@example.com' }),
    ev('c', 'change', { target: box('Phone'), value: '+1 555-010-4477' }),
    ev('d', 'change', { target: box('Order Name'), value: 'Acme - 200 Widgets' }),
  ],
  snapshots: [], warnings: [],
});
const settings = (over = {}) => mergeSettings({ ...defaultSettings(), ...over });

test('T30 the text is always masked, also with every detector turned off in Settings', () => {
  const s = settings({ masking: { ...defaultSettings().masking, detectors: [] } });
  assert.deepEqual(s.masking.detectors, []);
  const req = manualRequest(manualSnapshot('testcases', { settings: s, recording: recording() }));
  assert.ok(!req.text.includes('jane.doe@example.com'));
  assert.ok(!req.text.includes('555-010-4477'));
  assert.ok(req.text.includes('<EMAIL_1>'));
  assert.ok(req.maskMap.some((m) => m.value === 'jane.doe@example.com'));
  // T31: the warning is right about what stays readable.
  assert.ok(req.text.includes('Acme - 200 Widgets'));
});

test('T30 an Advanced system prompt and team instructions are masked too', () => {
  const s = settings({ generation: { ...defaultSettings().generation, promptMode: 'advanced', systemPromptOverride: 'Ask boss@example.com about it.' } });
  assert.ok(!manualRequest(manualSnapshot('testcases', { settings: s, recording: recording() })).text.includes('boss@example.com'));
  const c = settings({ generation: { ...defaultSettings().generation, promptMode: 'custom', customPrompt: 'Ask boss@example.com about it.' } });
  assert.ok(!manualRequest(manualSnapshot('testcases', { settings: c, recording: recording() })).text.includes('boss@example.com'));
});

test('T30 the built-in instructions come through the last masking unchanged', () => {
  const m = masking.createMasker({});
  for (const f of ['prompt-testcases.system.txt', 'prompt-automation-playwright-ts.system.txt', 'prompt-automation-selenium-java.system.txt']) {
    const text = readFileSync(new URL(`./golden/${f}`, import.meta.url), 'utf8');
    assert.equal(m.maskText(text), text, f);
  }
  assert.equal(m.maskText(MANUAL_TAIL), MANUAL_TAIL);
});

test('T30 one request: no batches, no data-driven tests', () => {
  const s = settings({ generation: { ...defaultSettings().generation, maxCases: 15, batchSize: 5 }, automation: { ...defaultSettings().automation, dataDriven: true } });
  assert.equal(manualSettings(s).automation.dataDriven, false);
  const req = manualRequest(manualSnapshot('testcases', { settings: s, recording: recording() }));
  assert.equal(req.batches.length, 1);
  assert.ok(req.text.includes('Generate exactly 15 test cases'));
  assert.ok(req.text.trimEnd().endsWith(MANUAL_TAIL));
  assert.equal(s.masking.detectors.length, masking.ALL_DETECTORS.length); // the user's own settings are not changed
});

test('T32 the snapshot rebuilds the same text, and a script snapshot keeps only the selected cases', () => {
  const tc = (id) => ({ id, title: `Case ${id}`, module: 'Orders', type: 'Functional', priority: 'High', tags: [], acceptanceCriteria: [], userContext: '', preconditions: [], dataSetup: [], testData: ['Mail: <EMAIL_1>'], steps: [{ step: 1, action: 'Click "Save"', expected: 'Saved' }], expectedResult: 'Saved', automationCandidate: { value: true, reason: '' } });
  const results = { id: 'run-1', recordingId: 'rec-1', context: {}, maskMap: [{ placeholder: '<EMAIL_1>', value: 'jane.doe@example.com' }], testCases: [tc('TC-001'), tc('TC-002')], review: { x: 1 } };
  const snap = manualSnapshot('automation', { settings: settings(), recording: recording(), results, caseIds: ['TC-002'] }, 5);
  assert.deepEqual(snap.results.testCases.map((c) => c.id), ['TC-002']);
  assert.equal(snap.results.review, undefined);
  const a = manualRequest(snap);
  const b = manualRequest(JSON.parse(JSON.stringify(snap))); // as it comes back from storage
  assert.equal(a.text, b.text);
  assert.deepEqual(b.caseIds, ['TC-002']);
  assert.ok(!a.text.includes('jane.doe@example.com'));
});

test('T33 the prompt itself, nothing and a far too long text are refused', () => {
  const { text } = manualRequest(manualSnapshot('testcases', { settings: settings(), recording: recording() }));
  // Without the check the prompt is not taken for a result either; the message would only be less clear.
  assert.throws(() => suiteFromText(text, { requested: 5, truncated: false }), /could not be read/);
  assert.throws(() => checkManualAnswer(text), /contains the prompt/);
  assert.throws(() => checkManualAnswer(text.replace(/^#+ /gm, '') + '\n{"testCases":[]}'), /contains the prompt/);
  assert.throws(() => checkManualAnswer('  \n'), /Paste the answer/);
  assert.throws(() => checkManualAnswer('x'.repeat(MANUAL_ANSWER_MAX + 1)), /too long/);
  assert.equal(checkManualAnswer('{"testCases":[]}'), '{"testCases":[]}');
});

test('T33 a pasted run counts no cost and no call; its errors say what to do with the text', async () => {
  const run = pastedRun({ text: 'a'.repeat(400) }, '{}');
  assert.deepEqual(await run.call(), { text: '{}', truncated: false });
  const s = run.summary();
  assert.equal(s.costUsd, 0);
  assert.deepEqual(s.calls, []);
  assert.equal(s.usage.estimated, true);
  assert.match(manualError({ code: 'bad_json', message: 'x' }).message, /from the first \{ to the last \}/);
  assert.match(manualError({ code: 'no_files', message: 'x' }).message, /as scripts/);
  const other = { code: 'cancelled', message: 'x' };
  assert.equal(manualError(other), other);
});

test('T33 cases without a known model can still be reviewed by any model', () => {
  const list = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
  assert.ok(list.includes(reviewModelFor('auto', '', list).model));
  assert.equal(reviewModelFor('openai/gpt-oss-20b', '', list).model, 'openai/gpt-oss-20b');
  assert.equal(reviewerChoices(list, '').length, 2);
});

test('T34 a copied prompt ticks "Choose how to generate"', () => {
  const s = { siteReady: false, milestones: { done: {} }, keySaved: false, localReady: false };
  assert.equal(checklistState(s).steps[2].done, false);
  const c = checklistState({ ...s, promptCopied: true });
  assert.equal(c.steps[2].done, true);
  assert.deepEqual(c.toStore, ['provider']);
});
