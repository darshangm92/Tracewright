// PRM-01 revision 2 / owner decision 84 (4): deterministic regression tests for the script evidence contract. They check
// what the prompt says and what the pipeline does with an answer; they say nothing about how a live model behaves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { persona, PERSONA_JOBS, SCRIPT_EVIDENCE_RULES } from '../background/prompts/persona.js';
import { buildAutomationRequest } from '../background/automate-input.js';
import { automationFromText } from '../background/parse-automation.js';
import { defaultSettings } from '../shared/settings.js';
import { AUTOMATION_LOCATOR_SCHEMA } from '../shared/schema.js';
import { loadCases } from '../tools/eval/run.mjs';
import { scoreForbidden, scoreGaps } from '../tools/eval/score.js';

const BLOCK = `\n\nEvidence rules for scripts:\n${SCRIPT_EVIDENCE_RULES.join('\n')}`;
const CASES = loadCases();
const byId = (id) => CASES.find((c) => c.id === id);

/** The automation request of a benchmark case with one selected test case. */
function request(c) {
  const s = defaultSettings();
  s.automation.framework = c.expect.framework;
  s.automation.language = c.expect.language;
  s.automation.loginStrategy = 'session';
  const tc = { id: 'TC-001', title: 'One case', steps: [], preconditions: [], testData: [], dataSetup: [], expectedResult: 'Done' };
  return buildAutomationRequest(s, c.recording, { id: 'r', testCases: [tc], maskMap: [], recordingId: c.recording.id, context: null }, ['TC-001']);
}

/** The pipeline's run for an answer, as the extension processes it. */
function processed(c, answer) {
  const r = request(c);
  return automationFromText(JSON.stringify({ framework: c.expect.framework, language: c.expect.language, followsReference: false, files: [], locators: [], gaps: [], assumptions: [], deviations: [], ...answer }), {
    framework: r.framework, language: r.language, caseIds: r.caseIds, hasReference: false, unstablePatterns: r.unstablePatterns, loginValues: r.loginValues, fallbackName: 'spec', grounding: r.grounding,
  });
}

test('decision 84 decision 137: the script rules are in the automation prompts only, once, and so is the libraries line', { skip: process.env.UPDATE_GOLDEN === '1' }, () => {
  const names = readdirSync(new URL('./golden/', import.meta.url)).filter((n) => /^prompt-.*\.system\.txt$/.test(n));
  assert.ok(names.length >= 10);
  for (const name of names) {
    const text = readFileSync(new URL(`./golden/${name}`, import.meta.url), 'utf8');
    const script = name.startsWith('prompt-automation');
    assert.equal(text.split(BLOCK).length, script ? 2 : 1, `${name}: the block is ${script ? 'there once' : 'absent'}`);
    assert.equal((text.match(/^- Libraries \(owner decision 137\):/gm) || []).length, script ? 1 : 0, name);
  }
});

test('decision 84: the contract states every approved instruction, for automation only, and stays short', () => {
  const rules = SCRIPT_EVIDENCE_RULES.join('\n');
  for (const re of [
    /recorded example value is not automatically reusable test data/,
    /Never hardcode the ID of a record created during the test/,
    /Capture generated identifiers at run time from evidence the application shows/,
    /Copy every GAP of the input .*"gaps".*TODO/,
    /Never invent a file path, credential, record identifier, configuration value or missing test data/,
    /Use only the locator strategies listed/,
    /Never invent an iframe or shadow root selector/,
    /When evidence is insufficient, name the missing evidence/,
  ]) assert.match(rules, re);
  assert.ok(rules.length < 900, `${rules.length} characters`);
  for (const job of PERSONA_JOBS) assert.equal(persona(job, { framework: 'Playwright', language: 'Java' }).includes(BLOCK), job === 'automation', job);
});

test('decision 84: every GAP of a recording reaches the prompt as a GAP line at its step', () => {
  let total = 0;
  for (const c of CASES) {
    const r = request(c);
    const lines = r.user.split('\n').filter((l) => /^ {3}GAP: /.test(l)).map((l) => l.replace(/^ {3}GAP: /, ''));
    assert.equal(lines.length, r.stepGaps.length, c.id);
    r.stepGaps.forEach((g, i) => assert.ok(g.endsWith(lines[i]), `${c.id}: ${g}`));
    total += lines.length;
  }
  assert.ok(total >= 3, 'the benchmark has recordings with gaps');
});

test('decision 84: a missing upload file path is a GAP; copied it satisfies the benchmark, an invented path is flagged', () => {
  const c = byId('upload');
  const r = request(c);
  const gap = /^ {3}GAP: (File to upload not recorded \(quote\.pdf\).*)$/m.exec(r.user)[1];
  const run = processed(c, {
    gaps: [gap],
    files: [{ path: 'tests/A.cs', role: 'spec', content: `// TC-001\n// TODO: ${gap}\nvar path = Environment.GetEnvironmentVariable("UPLOAD_FILE");\n` }],
  });
  assert.ok(run.gaps.includes(gap));
  assert.deepEqual(scoreGaps(run.gaps, c.expect.requiredGaps, r.user).missing, []);
  assert.deepEqual(scoreForbidden(run.files, c.expect.forbidden), []);
  const bad = processed(c, { files: [{ path: 'tests/A.cs', role: 'spec', content: '// TC-001\nvar path = @"C:\\fakepath\\quote.pdf";\n' }] });
  assert.deepEqual(scoreForbidden(bad.files, c.expect.forbidden).map((h) => [h.id, h.where]), [['invented-path', 'code']]);
});

test('decision 84: a hardcoded record id is flagged; an id read from the page URL after Save is not', () => {
  const c = byId('date-pick');
  const file = (body) => ({ files: [{ path: 'tests/test_a.py', role: 'spec', content: `def test_tc_001(page):\n${body}\n` }] });
  const fixed = processed(c, file('    page.goto(BASE_URL + "/orders/1043")'));
  assert.deepEqual(scoreForbidden(fixed.files, c.expect.forbidden).map((h) => h.id), ['new-record-id']);
  const dynamic = processed(c, file('    page.wait_for_url(re.compile(r"/orders/\\d+$"))\n    record_id = page.url.split("/")[-1]'));
  assert.deepEqual(scoreForbidden(dynamic.files, c.expect.forbidden), []);
});

test('decision 84: the prompt lists exactly the schema\'s strategies, and any other one is dropped and reported', () => {
  const c = byId('date-pick');
  const listed = /"strategy": "([^"]+)"/.exec(request(c).system)[1].split(' | ');
  assert.deepEqual([...listed].sort(), [...AUTOMATION_LOCATOR_SCHEMA.properties.strategy.enum].sort());
  const run = processed(c, {
    files: [{ path: 'tests/test_a.py', role: 'spec', content: 'def test_tc_001(page):\n    pass\n' }],
    locators: [{ id: 'L1', intent: 'Edit', strategy: 'unknown', value: '', usedIn: [], steps: [] }, { id: 'L2', intent: 'Delivery Date', strategy: 'role', value: 'textbox', name: 'Delivery Date', usedIn: [], steps: [3] }],
  });
  assert.deepEqual(run.locators.map((l) => l.id), ['L2']);
  assert.equal(run.locatorReport.dropped, 1);
  assert.match(run.locatorReport.problems[0].errors[0], /strategy/);
});
