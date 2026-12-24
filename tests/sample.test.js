// Step 6 (T36 to T38): the bundled sample journey, as it is shipped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAMPLE_FILE, sampleProblem, sampleParts, partsText, listText, lostByOpening, lostByRemoving } from '../shared/sample.js';
import { unsavedChanges } from '../shared/workflow.js';
import { recordingToJson, recordingFromJson } from '../shared/recording-io.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const text = read(SAMPLE_FILE);
const sample = JSON.parse(text);

test('T36 the shipped sample is complete and its parts belong together', () => {
  assert.equal(sampleProblem(sample), '');
  const { recording: r, results, automation: a } = sample;
  assert.ok(r.sample && results.sample && a.sample);
  assert.equal(results.recordingId, r.id);
  assert.equal(a.recordingId, r.id);
  assert.equal(a.resultsId, results.id);
  const ids = results.testCases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(a.caseIds.length && a.caseIds.every((id) => ids.includes(id)));
  assert.equal(results.answeredBy, a.answeredBy);
});

test('T36 the sample passes the checks a run of the user goes through: no warning, no code problem, no missing case', () => {
  const { recording: r, results, automation: a } = sample;
  assert.deepEqual([r.warnings, r.dropped, results.warnings, a.warnings, a.issues, a.missingCases, a.recordingGaps], [[], 0, [], [], [], [], []]);
  const parsed = recordingFromJson(recordingToJson(r));
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.recording.events.length, r.events.length);
});

test('T35 the sample scripts look for the names the page has, marker included; its steps read without the marker', () => {
  const code = sample.automation.files.map((f) => f.content).join('\n');
  for (const n of ['*Order Name', '*Delivery Date', '*Stage']) assert.ok(code.includes(`name: '${n}', exact: true`), n);
  const step = sample.recording.events.find((e) => e.target && e.target.label === 'Order Name');
  assert.equal(step.target.accessibleName, 'Order Name');
  assert.equal(step.target.candidates[0].name, '*Order Name');
});

test('T36 SEC-01 the sample holds made-up data only: local addresses, example.com, no password, key or path', () => {
  for (const [, host] of text.matchAll(/https?:\/\/([^/"'\\\s:`)]+)/g)) assert.ok(['localhost', '127.0.0.1'].includes(host), host);
  for (const [, domain] of text.matchAll(/[\w.+-]+@([\w-]+\.[\w.]+)/g)) assert.equal(domain, 'example.com');
  assert.doesNotMatch(text, /gsk_|sk-ant|sk-proj|sk-or-|AIza|[A-Z]:\\\\|\/Users\//);
  const typed = sample.recording.events.filter((e) => /password/i.test(JSON.stringify(e.target || '')) && e.value);
  assert.ok(typed.length && typed.every((e) => e.value === '<MASKED>'), JSON.stringify(typed.map((e) => e.value)));
});

test('T36 a missing, foreign or cut sample file is refused with a reason', () => {
  for (const s of [null, {}, { ...sample, formatVersion: 2 }, { ...sample, automation: { files: [] } }]) assert.match(sampleProblem(s), /Reload the extension/);
});

const rec = (over = {}) => ({ id: 'r', events: [{}, {}], savedAt: 5, changedAt: 5, ...over });

test('T37 opening asks only when something is lost for good', () => {
  assert.deepEqual(lostByOpening({}), []);
  assert.deepEqual(lostByOpening({ recording: rec(), results: { testCases: [{}] } }), []); // saved; the cases go to Run history
  assert.match(lostByOpening({ recording: rec({ savedAt: 0 }) })[0], /unsaved changes \(2 steps\)/);
  assert.match(lostByOpening({ automation: { files: [{}] } })[0], /current scripts/);
  assert.deepEqual(lostByOpening({ recording: rec({ sample: true }), results: { sample: true, changeLog: [] }, automation: { sample: true, files: [{}] } }), []);
  assert.equal(lostByOpening({ recording: rec({ sample: true, changedAt: 9 }), results: { sample: true, changeLog: [{}] } }).length, 2);
  assert.deepEqual(lostByRemoving({ recording: rec({ savedAt: 0 }), automation: { files: [{}] } }), []); // the user's own work stays
  assert.equal(unsavedChanges(null), false);
});

test('T37 T38 only the parts that still are the sample count', () => {
  const s = { recording: { sample: true }, results: { id: 'mine' }, automation: { sample: true } };
  assert.deepEqual(sampleParts(s), ['recording', 'automation']);
  assert.equal(partsText(['recording', 'results', 'automation']), 'recording, test cases and scripts');
  assert.equal(listText(['a']), 'a');
  assert.deepEqual(sampleParts({ recording: null }), []);
});
