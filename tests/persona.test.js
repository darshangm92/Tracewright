// PRM-01 / owner decisions 71, 78 (G, H) and 83: one shared persona block in every built-in system prompt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { persona, PERSONA_JOBS, EVIDENCE_RULES } from '../background/prompts/persona.js';
import { BUG_PROMPT_VERSION } from '../background/prompts/bugreport.js';

const golden = (name) => readFileSync(new URL(`./golden/${name}`, import.meta.url), 'utf8');
const OPTS = { framework: 'Playwright', language: 'TypeScript' };
const CORE_START = 'You are Tracewright AI, a principal SDET and test automation architect.';

test('PRM-01 the six generation jobs share the core text and the four evidence rules', () => {
  assert.deepEqual([...PERSONA_JOBS].sort(), ['automation', 'bugreport', 'fix-locator', 'regenerate', 'review', 'testcases']);
  assert.equal(EVIDENCE_RULES.length, 4);
  const shared = new Set();
  for (const job of PERSONA_JOBS) {
    const text = persona(job, OPTS);
    const [core, lines] = text.split('\nYour role in this task:\n');
    shared.add(core);
    assert.ok(core.startsWith(CORE_START), job);
    for (const rule of EVIDENCE_RULES) assert.ok(core.includes(rule), `${job}: ${rule}`);
    assert.ok(lines.trim(), `${job} has job lines`);
    assert.doesNotMatch(text, /undefined/);
  }
  assert.equal(shared.size, 1, 'the core is the same for every job');
  assert.throws(() => persona('unknown'), /No persona/);
  assert.throws(() => persona('toString'), /No persona/);
});

test('PRM-01 / decision 78 (G) the job lines keep each job\'s role and limits', () => {
  for (const job of ['testcases', 'regenerate']) assert.match(persona(job), /senior QA engineer with more than 10 years of experience testing business web applications/);
  assert.match(persona('review'), /You did not write these cases\. Judge them; do not rewrite the suite\./);
  assert.match(persona('bugreport'), /You write only four parts: .* never restate, reorder, reword or add steps\./);
  assert.match(persona('automation', OPTS), /a senior SDET who writes Playwright end-to-end tests in TypeScript for web applications\./);
  for (const s of ['single-page applications', 'custom elements', 'open and closed shadow DOM', 'nested iframes', 'data grids', 'page objects', 'data-driven']) assert.ok(persona('automation', OPTS).includes(s), s);
  assert.match(persona('fix-locator', OPTS), /fixing one broken locator in a generated Playwright TypeScript test for a web application\./);
});

test('PRM-01 / decision 163 (item 1) no product and no other tool is named', () => {
  for (const job of PERSONA_JOBS) assert.doesNotMatch(persona(job, OPTS), /Salesforce|Lightning|Visualforce|CPQ|ServiceNow|SAP\b|Dynamics|Workday|Oracle|Cypress|WebdriverIO/i, job);
});

// Skipped while goldens are rewritten: the other test files are writing them at the same time.
test('PRM-01 every built-in system prompt starts with its persona block', { skip: process.env.UPDATE_GOLDEN === '1' }, () => {
  const heading = '# Persona\n';
  const java = { framework: 'Selenium', language: 'Java' };
  for (const [file, job, opts, head] of [
    ['prompt-testcases', 'testcases', {}, heading],
    ['prompt-testcases-batch2', 'testcases', {}, heading],
    ['prompt-testcases-depth', 'testcases', {}, heading],
    ['prompt-regenerate', 'regenerate', {}, heading],
    ['prompt-review', 'review', {}, heading],
    ['prompt-automation-playwright-ts', 'automation', OPTS, heading],
    ['prompt-automation-pom-dd-playwright-ts', 'automation', OPTS, heading],
    ['prompt-automation-selenium-java', 'automation', java, heading],
    ['prompt-fix-locator', 'fix-locator', OPTS, heading],
    ['prompt-bugreport', 'bugreport', {}, ''],
  ]) {
    const system = golden(`${file}.system.txt`);
    assert.ok(system.startsWith(`${head}${persona(job, opts)}\n`), file);
    assert.equal(system.split(CORE_START).length, 2, `${file}: the core appears once`);
  }
});

test('decision 78 (H) the prompt versions are recorded with each run', () => {
  assert.equal(BUG_PROMPT_VERSION, 2);
  // compare.js needs the extension's globals, so its constant is read from the source.
  assert.match(readFileSync(new URL('../background/compare.js', import.meta.url), 'utf8'), /COMPARE_PROMPT_VERSION = \d+;/);
});
