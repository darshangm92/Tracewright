// Phase 5: SEC-01 encryption, REC-09 screenshots, REC-10 errors, REC-12 tabs, TOOL-02, TOOL-03, EXP-02, EXP-08, EXP-09.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptKey, decryptKey, passphraseProblem, KDF_ITERATIONS, SALT_BYTES, IV_BYTES } from '../shared/crypto-key.js';

const KEY = 'gsk_testkey1234567890abcdef';

// ------------------------------------------------------------------ SEC-01

test('SEC-01 encryption: AES-GCM with PBKDF2-SHA256 at 600,000 iterations, 16-byte salt, 12-byte IV; round trip', async () => {
  const blob = await encryptKey(KEY, 'correct horse');
  assert.equal(blob.v, 1);
  assert.equal(blob.kdf, 'PBKDF2-SHA256');
  assert.equal(blob.iterations, KDF_ITERATIONS);
  assert.equal(KDF_ITERATIONS, 600000);
  assert.equal(atob(blob.salt).length, SALT_BYTES);
  assert.equal(atob(blob.iv).length, IV_BYTES);
  assert.ok(!JSON.stringify(blob).includes(KEY), 'the key is not in the blob');
  assert.equal(await decryptKey(blob, 'correct horse'), KEY);
});

test('SEC-01 encryption: a wrong passphrase or damaged blob fails with a plain message; salt and IV are random', async () => {
  const a = await encryptKey(KEY, 'passphrase-1', { iterations: 1000 });
  const b = await encryptKey(KEY, 'passphrase-1', { iterations: 1000 });
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  await assert.rejects(decryptKey(a, 'passphrase-2'), /^Error: Wrong passphrase\.$/);
  await assert.rejects(decryptKey({ ...a, data: a.data.slice(4) }, 'passphrase-1'), /Wrong passphrase/);
  await assert.rejects(decryptKey(null, 'x'), /cannot be read/);
  assert.match(passphraseProblem('short'), /at least 8/);
  assert.equal(passphraseProblem('long enough'), '');
  await assert.rejects(encryptKey(KEY, 'short'), /at least 8/);
});

// ------------------------------------------------------------------ REC-09 screenshots

import { deviceRects, pruneShots, shotUsageText, SKIP_TEXT } from '../shared/screenshots.js';

test('REC-09 masked-field rectangles become padded device-pixel boxes, clipped to the image', () => {
  const boxes = deviceRects([{ x: 10, y: 20, w: 100, h: 30 }, { x: -50, y: -50, w: 20, h: 20 }, { x: 790, y: 590, w: 40, h: 40 }], { w: 800, h: 600 }, { w: 1600, h: 1200 });
  assert.deepEqual(boxes[0], { x: 16, y: 36, w: 208, h: 68 }, '2x scale, 2 CSS px padding on every side');
  assert.equal(boxes.length, 2, 'a rectangle outside the viewport is dropped');
  assert.deepEqual(boxes[1], { x: 1576, y: 1176, w: 24, h: 24 }, 'clipped at the right and bottom edges');
});

test('REC-09 SEC-08 pruning: older than the age cap first, then the oldest until the size cap fits', () => {
  const day = 86400000;
  const now = 100 * day;
  const metas = [
    { id: 'a', size: 50, capturedAt: now - 40 * day },
    { id: 'b', size: 50, capturedAt: now - 3 * day },
    { id: 'c', size: 50, capturedAt: now - 2 * day },
    { id: 'd', size: 50, capturedAt: now - day },
  ];
  assert.deepEqual(pruneShots(metas, { maxBytes: 1000, maxAgeMs: 30 * day, now }), ['a']);
  assert.deepEqual(pruneShots(metas, { maxBytes: 100, maxAgeMs: 30 * day, now }).sort(), ['a', 'b']);
  assert.deepEqual(pruneShots(metas, { maxBytes: 1000, maxAgeMs: 0, now }), [], 'no age cap');
  assert.equal(shotUsageText([{ status: 'ok', size: 2 * 1024 * 1024 }, { status: 'skipped', size: 0 }]), '2.0 MB in 1 screenshot');
  assert.match(SKIP_TEXT.maskedFrame, /nothing was stored/);
});

// ------------------------------------------------------------------ REC-10 errors, REC-12 tabs

import { netErrorEvent, urlWithoutQuery } from '../background/net-errors.js';
import { normalizeEvent, mergeTarget } from '../background/events.js';
import { describeEvent } from '../shared/steps.js';
import { formatAutomationStep } from '../background/prompts/automation.js';

test('REC-10 network errors: status 400 or more, or a failure that is not a cancel; no query; repeats within 2 s dropped', () => {
  const seen = new Map();
  assert.equal(netErrorEvent({ url: 'https://shop.example.test/a', statusCode: 200, method: 'GET' }, seen), null);
  const e = netErrorEvent({ url: 'https://shop.example.test/api/orders?r=1&token=x#f', statusCode: 500, method: 'POST', type: 'xmlhttprequest', timeStamp: 1000 }, seen);
  assert.deepEqual(e, { type: 'netError', auto: true, method: 'POST', urlWithoutQuery: 'https://shop.example.test/api/orders', status: 500, error: '', resourceType: 'xmlhttprequest', ts: 1000 });
  assert.equal(netErrorEvent({ url: 'https://shop.example.test/api/orders?r=2', statusCode: 500, method: 'POST', timeStamp: 1500 }, seen), null, 'same request and result within 2 s');
  assert.ok(netErrorEvent({ url: 'https://shop.example.test/api/orders', statusCode: 500, method: 'POST', timeStamp: 4000 }, seen));
  assert.equal(netErrorEvent({ url: 'https://x/a', error: 'net::ERR_ABORTED' }, seen), null, 'a cancelled request is not an error');
  assert.equal(netErrorEvent({ url: 'https://x/b', error: 'net::ERR_NAME_NOT_RESOLVED', timeStamp: 1 }, seen).error, 'net::ERR_NAME_NOT_RESOLVED');
  assert.equal(urlWithoutQuery('not a url?x=1'), 'not a url');
});

test('REC-10 REC-12 events: errors are cut and automatic, never the last change; tab steps read as tab numbers', () => {
  const ce = normalizeEvent({ type: 'consoleError', kind: 'weird', message: 'x'.repeat(400), target: { tag: 'div' } });
  assert.equal(ce.kind, 'console');
  assert.equal(ce.message.length, 300);
  assert.equal(ce.auto, true);
  assert.equal(ce.target, null);
  const change = { type: 'change', value: 'a' };
  assert.equal(mergeTarget([change, { type: 'netError' }, { type: 'consoleError' }, { type: 'observe' }]), change);
  assert.equal(describeEvent({ type: 'consoleError', kind: 'rejection', message: 'boom' }), 'Unhandled promise rejection "boom"');
  assert.equal(describeEvent({ type: 'netError', method: 'GET', urlWithoutQuery: 'https://h/p', status: 404 }), 'Network error: GET https://h/p returned 404');
  assert.equal(describeEvent({ type: 'netError', method: 'GET', urlWithoutQuery: 'https://h/p', status: 0, error: 'net::ERR_FAILED' }), 'Network error: GET https://h/p failed (net::ERR_FAILED)');
  assert.equal(describeEvent({ type: 'switchTab', tab: 1, opened: true }), 'Switch to the new tab 2 (opened by the previous step)');
  assert.equal(describeEvent({ type: 'switchTab', tab: 0 }), 'Switch to tab 1');
  assert.equal(describeEvent({ type: 'closeTab', tab: 2 }), 'Close tab 3');
  const pw = formatAutomationStep({ type: 'switchTab', tab: 1, opened: true }, 4, 'playwright', 'TypeScript', {}).text;
  assert.match(pw, /tab: the previous step opens tab 2\. Start waiting for it before that step \(context\.waitForEvent\('page'\)/);
  assert.match(formatAutomationStep({ type: 'switchTab', tab: 0 }, 5, 'selenium', 'Java', {}).text, /switchTo\(\)\.window/);
  assert.match(formatAutomationStep({ type: 'netError', method: 'GET', urlWithoutQuery: 'u', status: 500 }, 6, 'selenium', 'Java', {}).text, /Informational only: do not assert on console or network errors/);
});

// ------------------------------------------------------------------ EXP-02 test management profiles (owner decision 43)

import { PRESETS, profileToCsv, validateProfile, mappingGuide, duplicateProfile, allProfiles, profileStatus } from '../shared/exporters/tm-profiles.js';
import { golden, sampleSuite } from './helpers.js';

test('EXP-02 decision 43 decision 44 the Xray Cloud profile: named so, one row per step, Issue ID on every row, exact values (golden)', () => {
  const xray = PRESETS.find((p) => p.id === 'xray-cloud');
  assert.equal(xray.name, 'Xray Cloud (Test Case Importer)');
  assert.equal(xray.status, 'Built for the Xray Cloud Test Case Importer (CSV).');
  const cases = sampleSuite().testCases;
  const csv = profileToCsv(cases, xray, {});
  golden('tm-xray-cloud.csv', csv);
  const rows = csv.replace(/^﻿/, '').split('\r\n').filter(Boolean);
  assert.equal(rows[0], '"Issue ID","Summary","Test Type","Priority","Labels","Description","Action","Data","Result"');
  const steps = cases.reduce((n, c) => n + c.steps.length, 0);
  assert.ok(csv.split('"TC-001"').length - 1 === cases[0].steps.length, 'Issue ID repeats on every step row of its test');
  assert.ok(steps >= cases.length);
  assert.ok(csv.includes('"=SUM(A1) formula-like title | with a pipe"'), 'decision 44: importer files keep exact values, no spreadsheet prefix');
  assert.deepEqual(validateProfile(xray), { errors: [], warnings: [] });
  const guide = mappingGuide(xray, { file: 'x.csv', count: 2 });
  golden('tm-xray-cloud-guide.txt', guide);
  assert.match(guide, /Issue ID -> Issue Id \(required/);
  assert.match(guide, /this profile has not been confirmed on a real Xray tenant yet/);
});

test('EXP-02 A11 decision 139 the Zephyr Scale preset: confirmed on Zephyr Scale Cloud, headers the wizard maps by itself, guide with Medium to Normal (golden)', () => {
  const z = PRESETS.find((p) => p.id === 'zephyr-scale');
  assert.equal(z.status, 'Built for the Zephyr Scale Cloud import (Excel CSV).');
  // The headers the Cloud wizard mapped automatically on 2026-12-22: changing one breaks the automatic mapping.
  assert.deepEqual(z.columns.map((c) => c.header), ['Name', 'Objective', 'Precondition', 'Folder', 'Priority', 'Labels',
    'Test Script (Step-by-Step) - Step', 'Test Script (Step-by-Step) - Test Data', 'Test Script (Step-by-Step) - Expected Result']);
  assert.equal(z.layout, 'rows');
  assert.equal(z.stepsOnFirstRow, true);
  assert.ok(z.columns.every((c) => !c.repeat), 'an empty Name continues the case above, so no column repeats');
  const guide = mappingGuide(z, { file: 'z.csv', count: 3 });
  golden('tm-zephyr-scale-guide.txt', guide);
  assert.match(guide, /Test Cases > More > Import from File > Excel CSV/);
  assert.match(guide, /maps Medium to Normal/);
  assert.match(guide, /- Test Script \(Step-by-Step\) - Test Data -> Test Script \(Step-by-Step\) - Test Data \(from: /);
  assert.doesNotMatch(guide, /the field your project uses/);
  const copy = duplicateProfile(z, new Set(allProfiles([]).map((p) => p.id)));
  assert.equal(profileStatus(copy), 'Your copy of the Zephyr Scale profile.', 'an edited copy is not the preset');
  assert.doesNotMatch(mappingGuide(PRESETS.find((p) => p.id === 'testrail'), { file: 't.csv', count: 1 }), /Zephyr/);
});

test('T41 a profile says only what it is built for, also a copy saved with the older text', () => {
  for (const p of PRESETS) assert.match(profileStatus(p), /^Built for the [^.;]+\.$/, p.id);
  const old = { ...duplicateProfile(PRESETS[0], new Set()), status: 'Edited copy of the Xray Cloud profile; not tenant-confirmed.' };
  assert.equal(profileStatus(old), 'Your copy of the Xray Cloud (Test Case Importer) profile.');
  assert.match(mappingGuide(old, { file: 'x.csv', count: 1 }), /^Status: Your copy of the Xray Cloud \(Test Case Importer\) profile\.$/m);
  assert.equal(profileStatus({ builtIn: false, tool: 'other' }), 'Your profile.');
});

test('EXP-02 the other presets and both layouts (goldens); user profiles are validated', () => {
  const cases = sampleSuite().testCases;
  for (const id of ['testrail', 'zephyr-scale', 'azure-devops']) {
    const p = PRESETS.find((x) => x.id === id);
    golden(`tm-${id}.csv`, profileToCsv(cases, p, {}));
  }
  const ado = profileToCsv(cases, PRESETS.find((x) => x.id === 'azure-devops'), {}).split('\r\n');
  assert.match(ado[1], /^"","Test Case","Create an order with all required fields","","","","1",/, 'the work item row comes before its step rows; High is priority 1');
  assert.match(ado[2], /^"","","","1",/);
  const copy = duplicateProfile(PRESETS[0], new Set(allProfiles([]).map((p) => p.id)));
  assert.equal(copy.builtIn, false);
  assert.equal(copy.tool, 'xray-cloud');
  copy.columns = copy.columns.filter((c) => c.header !== 'Test Type').map((c) => ({ ...c, repeat: false }));
  const v = validateProfile(copy);
  assert.deepEqual(v.errors, []);
  assert.match(v.warnings.join('\n'), /requires a mapping for Test Type/);
  assert.match(v.warnings.join('\n'), /Mark the Issue ID column "Repeat"/);
  assert.deepEqual(validateProfile({ name: '', layout: 'x', columns: [{ header: 'A', source: 'id' }, { header: 'a', source: 'nope' }] }).errors, ['Give the profile a name.', 'Choose a layout.', 'The header "a" is used twice.', 'Column 2 has an unknown source.']);
});

// ------------------------------------------------------------------ TOOL-03 comparison (owner decision 42)

import { compareJudge, suiteMeasures, judgingOrder, suiteLabel } from '../shared/compare.js';
import { matchTitles, titleSimilarity } from '../shared/title-match.js';

test('TOOL-03 decision 42 judge: never a compared model; automatic picks an independent one or stops', () => {
  const avail = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
  assert.deepEqual(compareJudge('auto', ['qwen/qwen3.8-27b', 'openai/gpt-oss-20b'], avail), { model: 'openai/gpt-oss-120b', auto: true, error: '' });
  assert.equal(compareJudge('auto', ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], avail).model, 'qwen/qwen3.8-27b');
  const none = compareJudge('auto', avail, avail);
  assert.equal(none.model, null);
  assert.match(none.error, /No independent judge is available/);
  assert.match(compareJudge('openai/gpt-oss-20b', ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b'], avail).error, /is one of the compared models/);
  assert.match(compareJudge('other/model', ['a', 'b'], avail).error, /not in your model list/);
});

test('TOOL-03 decision 55 judge: a compared model is recognized by provider-and-model identity', () => {
  const avail = ['openai/gpt-oss-120b', 'local:llama3.2:latest', 'local:qwen3:8b'];
  assert.match(compareJudge('local:llama3.2:latest', ['local:llama3.2', 'local:qwen3:8b'], avail).error, /is one of the compared models/);
  assert.equal(compareJudge('auto', ['openai/gpt-oss-120b', 'local:llama3.2'], avail).model, 'local:qwen3:8b');
  assert.equal(compareJudge('auto', ['openai/gpt-oss-120b', 'local:llama3.2', 'local:qwen3:8b'], avail).model, null);
  assert.equal(compareJudge('openai/gpt-oss-120b', ['local:openai/gpt-oss-120b', 'local:qwen3:8b'], avail).model, 'openai/gpt-oss-120b');
});

test('TOOL-03 decision 42 objective measures: schema, unsupported quoted values, coverage, criteria, vague phrases, duplicates', () => {
  const c = (id, title, type, action, extra = {}) => ({ id, title, type, acceptanceCriteria: [], preconditions: [], testData: [], expectedResult: 'Saved', steps: [{ step: 1, action, expected: 'ok' }], ...extra });
  const suite = { testCases: [
    c('TC-001', 'Create an order with required fields', 'Functional', 'Click "Save"', { acceptanceCriteria: ['AC-1'] }),
    c('TC-002', 'Create order with the required fields', 'Functional', 'Click "Submit for Approval"', { expectedResult: 'It works correctly, etc.' }),
    c('TC-003', 'Leave the name empty', 'Negative', 'Enter "TBD" in "Name"'),
  ], warnings: ['Dropped case #4: $.title: required'] };
  const m = suiteMeasures(suite, { requested: 4, coverage: ['Functional', 'Negative', 'Boundary'], criteria: ['AC-1', 'AC-2'], corpus: '1. Click button "Save"\nName' });
  assert.equal(m.valid, 3);
  assert.equal(m.dropped, 1);
  assert.equal(m.schemaValid, false);
  assert.equal(m.unsupportedValues, 2);
  assert.deepEqual(m.unsupportedExamples, ['TC-002: "Submit for Approval"', 'TC-003: "TBD"']);
  assert.deepEqual(m.missingTypes, ['Boundary']);
  assert.equal(m.criteriaCovered, 1);
  assert.deepEqual(m.prohibited, { '"etc."': 1, '"works correctly / properly / fine"': 1, 'TBD or TODO': 1 });
  assert.equal(m.nearDuplicates, 1);
  let x = 0.99;
  assert.deepEqual(judgingOrder(3, () => { x = (x * 7) % 1; return x; }).sort(), [0, 1, 2]);
  assert.equal(suiteLabel(2), 'Suite C');
});

test('TOOL-03 title matching: best pairs first, one match each, only-in lists', () => {
  assert.equal(titleSimilarity('Save the record', 'save record'), 1);
  const a = [{ id: 'A1', title: 'Create an order' }, { id: 'A2', title: 'Close date in the past is rejected' }, { id: 'A3', title: 'Delete a quote line' }];
  const b = [{ id: 'B1', title: 'Order creation works' }, { id: 'B2', title: 'Close date in past rejected' }, { id: 'B3', title: 'Create an order' }];
  const m = matchTitles(a, b);
  assert.deepEqual(m.both.map((p) => [p.a, p.b]), [['A1', 'B3'], ['A2', 'B2']]);
  assert.deepEqual(m.onlyA.map((x) => x.id), ['A3']);
  assert.deepEqual(m.onlyB.map((x) => x.id), ['B1']);
});

// ------------------------------------------------------------------ TOOL-02 facts and prompts (owner decision 41)

import { bugFacts, processBugDraft, bugReportMarkdown, shotFileName } from '../shared/bug-report.js';
import { buildBugReportPrompt } from '../background/prompts/bugreport.js';

const BUG_REC = {
  id: 'rec-1', name: 'New order', site: { host: 'shop.example.test', origin: 'https://shop.example.test', kind: 'site' }, options: { captureErrors: true },
  runningUser: { role: 'Sales manager' },
  events: [
    { id: 'l1', type: 'change', url: 'https://shop.example.test/', value: 'me@acme.com', target: { role: 'textbox', label: 'Username' } },
    { id: 'e1', type: 'navigate', url: 'https://shop.example.test/orders/new?x=1' },
    { id: 'e2', type: 'change', url: 'u', value: 'Acme', target: { role: 'textbox', label: 'Order Name' } },
    { id: 'e3', type: 'change', url: 'u', value: '<MASKED>', masked: true, target: { role: 'textbox', label: 'Card' } },
    { id: 'e4', type: 'click', url: 'u', target: { role: 'button', accessibleName: 'Save' } },
    { id: 'e5', type: 'observe', kind: 'toast', variant: 'error', text: 'We hit a snag.', auto: true },
    { id: 'e6', type: 'netError', method: 'POST', urlWithoutQuery: 'https://shop.example.test/api/orders', status: 500, auto: true },
    { id: 'e7', type: 'click', url: 'u', ignored: true, target: { role: 'button', accessibleName: 'Cancel' } },
  ],
};

test('TOOL-02 decision 41 facts come from the recording: steps word for word, evidence, preconditions, gaps', () => {
  const f = bugFacts(BUG_REC, { from: 1, to: 8, shotIds: ['e4'], errorIds: ['e6'], browser: 'Chrome 131', loginIds: ['l1'], pageName: 'order', date: new Date(2026, 11, 5, 9, 30) });
  assert.deepEqual(f.steps.map((s) => s.text), ['Navigate to /orders/new?x=1', 'Enter "Acme" in textbox "Order Name"', 'Enter "<MASKED>" in textbox "Card"', 'Click button "Save"']);
  assert.deepEqual(f.evidence.map((x) => [x.kind, x.step, x.recorded]), [['screenshot', 4, 5], ['observation', 4, 6], ['netError', 4, 7]]);
  assert.equal(f.evidence[0].file, 'tracewright-bug-order-20261205-0930-step-04.jpg');
  assert.deepEqual(f.environment, { host: 'shop.example.test', browser: 'Chrome 131', userContext: 'Sales manager' });
  assert.deepEqual(f.preconditions, ['User is authenticated using the configured login method.', 'The user has this role: Sales manager.', 'Start on /.']);
  const gaps = f.gaps.join('\n');
  assert.match(gaps, /1 recorded login step is not listed/);
  assert.match(gaps, /1 step marked "ignore for generation" is left out/);
  assert.match(gaps, /1 step has a value masked/);
  assert.equal(shotFileName('', 3, new Date(2026, 0, 2, 3, 4)), 'tracewright-bug-page-20260102-0304-step-03.jpg');
});

test('TOOL-02 decision 41 the draft: shape checked, empty parts need confirmation; Markdown export (golden)', () => {
  assert.equal(processBugDraft({ title: 'x' }).ok, false);
  const d = processBugDraft({ title: 'Saving an order shows a server error', expected: { text: '', needsConfirmation: false }, actual: { text: 'A "We hit a snag." toast appears.', needsConfirmation: false }, severity: { value: 'Major', reason: 'Core flow fails.' } });
  assert.equal(d.ok, true);
  assert.deepEqual(d.draft.expected, { text: 'Needs confirmation.', needsConfirmation: true });
  assert.match(d.warnings[0], /left the expected result empty/);
  const facts = bugFacts(BUG_REC, { from: 2, to: 8, shotIds: ['e4'], errorIds: ['e6'], browser: 'Chrome 131', loginIds: ['l1'], pageName: 'order', date: new Date(2026, 11, 5, 9, 30) });
  const md = bugReportMarkdown({ id: 'bug-1', createdAt: Date.UTC(2026, 11, 5, 9, 30), model: 'openai/gpt-oss-120b', facts, draft: d.draft, description: 'Save fails with an error toast.', reviewed: true });
  golden('bug-report.md', md);
  assert.match(md, /## Expected result\n\nNeeds confirmation\. \(needs confirmation\)/);
});

test('TOOL-02 prompt (golden): facts fixed and screenshots by name only', () => {
  const facts = bugFacts(BUG_REC, { from: 2, to: 8, shotIds: ['e4'], errorIds: ['e6'], browser: 'Chrome 131', loginIds: ['l1'], pageName: 'order', date: new Date(2026, 11, 5, 9, 30) });
  const bug = buildBugReportPrompt({ description: 'Save fails.', facts, context: { path: '/orders/new', heading: 'New Order' } });
  golden('prompt-bugreport.system.txt', bug.system);
  golden('prompt-bugreport.user.txt', bug.user);
  assert.match(bug.user, /Screenshot after step 4: tracewright-bug-order-20261205-0930-step-04\.jpg \(the image is not available to you\)/);
  assert.doesNotMatch(bug.user, /data:image|base64/);
});

// ------------------------------------------------------------------ EXP-02 owner decision 44

import { testCasesToCsv } from '../shared/exporters/csv.js';
import { rtmToCsv } from '../shared/exporters/rtm.js';
import { parseCsv } from '../shared/data-file.js';
import { importLabel, importWarning, importArtifact } from '../shared/exporters/tm-profiles.js';

test('EXP-02 decision 44 importer files keep exact values (= + - @, quotes, commas, line breaks); human exports stay guarded', () => {
  const values = ['=SUM(A1)', '+1 day', '-5 discount', '@mention', 'He said "yes"', 'Acme, Inc.', 'Line one\nLine two'];
  const cases = values.map((v, i) => ({ id: `TC-00${i + 1}`, title: v, module: 'M', type: 'Functional', priority: 'High', tags: [], acceptanceCriteria: ['AC-1'], userContext: '', preconditions: [], dataSetup: [], testData: [v], steps: [{ step: 1, action: v, expected: v }], expectedResult: v, automationCandidate: { value: false, reason: '' } }));
  for (const p of PRESETS) {
    const csv = profileToCsv(cases, p, {});
    const rows = parseCsv(csv);
    const header = rows[0];
    const titleCol = header.findIndex((h, i) => p.columns[i].source === 'title');
    const actionCol = header.findIndex((h, i) => p.columns[i].source === 'stepAction' || p.columns[i].source === 'stepsAll');
    const titles = rows.slice(1).map((r) => r[titleCol]).filter(Boolean);
    assert.deepEqual(titles, values, `${p.name}: titles round-trip exactly`);
    const actions = rows.slice(1).map((r) => r[actionCol]).filter(Boolean).map((a) => a.replace(/^1\. /, ''));
    assert.deepEqual(actions, values, `${p.name}: step text round-trips exactly`);
    assert.ok(!csv.includes("\"'"), `${p.name}: no spreadsheet prefix`);
  }
  // Human-oriented exports keep the formula guard (decision 35).
  assert.match(testCasesToCsv(cases), /"'=SUM\(A1\)"/);
  assert.match(rtmToCsv([{ id: 'AC-1', text: '-5 discount' }], cases), /"'-5 discount"/);
  const xray = PRESETS[0];
  assert.equal(importLabel(xray), 'Xray import data');
  assert.match(importWarning(xray), /not a spreadsheet-safe export.*Opening and resaving it in a spreadsheet application may alter values or evaluate formula-like cells/);
  assert.equal(importArtifact(xray), 'xray-cloud-import');
  assert.match(mappingGuide(xray, { file: 'x.csv', count: 1 }), /Xray import data, not spreadsheet-safe \(owner decision 44\)/);
});
