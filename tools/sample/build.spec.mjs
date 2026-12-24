// Builds sample/journey.json (T35): records the demo app's New Order journey with the real extension, copies the two
// keyless prompts and pastes the answers kept in this folder. Run: npm run sample:build
//   SAMPLE_PROMPTS=<folder>  also writes the prompts there; without an answer file the build stops after its prompt.
// The answers were written by a model (Claude Opus 5.6) from these prompts, not by hand and not from the app's code.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect, openFixture, openPanel, storage, waitForStorage, startRecording, stopRecording } from '../../e2e/fixtures.mjs';
import { portableRecording } from '../../shared/recording-io.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '..', '..', 'sample', 'journey.json');
const MODEL = 'Claude Opus 5.6';
const CASES = 6;
const STORY = `As a sales employee, I want to create an order from the New Order form so that the warehouse can plan it.
AC1: Given every required field is filled, when I click Save, then the order is created and its page opens.
AC2: Given a required field is empty, when I click Save, then an error names the field and nothing is saved.
AC3: Given I pick a customer in Customer Name, then the order is linked to that customer.`;

async function copyPrompt(panel, box, name) {
  await box.getByRole('button', { name: 'Preview and copy the prompt' }).click();
  const dlg = panel.getByRole('dialog', { name: 'Prompt to copy' });
  const text = await dlg.locator('pre').textContent();
  await dlg.getByRole('button', { name: 'Copy prompt' }).click();
  await expect(box).toContainText('Prompt copied at');
  if (process.env.SAMPLE_PROMPTS) {
    fs.mkdirSync(process.env.SAMPLE_PROMPTS, { recursive: true });
    fs.writeFileSync(path.join(process.env.SAMPLE_PROMPTS, `${name}.txt`), text);
  }
}

async function pasteAnswer(box, name) {
  const file = path.join(here, `${name}.answer.md`);
  if (!fs.existsSync(file)) { console.log(`No ${name}.answer.md yet: answer the prompt, then run again.`); return false; }
  await box.getByLabel('Answer of your AI tool').fill(fs.readFileSync(file, 'utf8'));
  await box.getByRole('button', { name: 'Use this answer' }).click();
  return true;
}

test('build the sample journey', async ({ context, sw, extensionId, consoleErrors }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await sw.evaluate(async (n) => chrome.storage.local.set({ settings: { generation: { maxCases: n }, automation: { framework: 'playwright', language: 'TypeScript', structure: 'pom' } } }), CASES);
  const { page, tabId } = await openFixture(context, sw, '/orders/new');
  const panel = await openPanel(context, extensionId, tabId, consoleErrors);

  // The journey.
  await startRecording(panel, sw);
  await page.bringToFront();
  await page.getByLabel('Order Name').fill('Acme - 200 Widgets');
  await page.getByLabel('Order Name').press('Tab');
  await page.getByRole('combobox', { name: 'Customer Name' }).pressSequentially('Acme', { delay: 30 });
  await page.getByRole('option', { name: 'Acme Corp' }).click();
  await page.getByTitle('Select a date for Delivery Date').click();
  await page.getByRole('gridcell', { name: '31', exact: true }).click();
  await page.getByRole('combobox', { name: /Stage/ }).click();
  await page.getByRole('option', { name: 'Confirmed' }).click();
  await page.getByLabel('Contact Email').fill('jane.doe@example.com');
  await page.getByLabel('Contact Email').press('Tab');
  await page.getByLabel('Partner Portal Password').fill('S3cret!pass');
  await page.getByLabel('Partner Portal Password').press('Tab');
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => /Partner Portal Password/.test(JSON.stringify(e.target || ''))));
  await page.getByTestId('save-order').click();
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => JSON.stringify(e).includes('was created')));
  await page.waitForTimeout(1500);
  // A check on the page of the new order, as a tester adds it.
  await panel.bringToFront();
  await panel.getByLabel('Assert mode').check();
  await waitForStorage(sw, 'recording', (r) => r.assertMode === true);
  await page.bringToFront();
  const b = await page.getByRole('heading', { name: 'Acme - 200 Widgets' }).first().boundingBox();
  await page.keyboard.down('Alt');
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.keyboard.up('Alt');
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.tagName)).toBe('TRACEWRIGHT-ASSERT');
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await waitForStorage(sw, 'recording', (r) => r.events.some((e) => e.type === 'assert'));
  await panel.bringToFront();
  await panel.getByLabel('Assert mode').uncheck();
  await stopRecording(panel, sw);
  await panel.getByRole('tab', { name: /^Context/ }).click();
  const ctx = panel.locator('#panel-context');
  await ctx.getByLabel('Story and criteria').fill(STORY);
  await expect(ctx.getByText('3 criteria found.')).toBeVisible();
  await ctx.getByLabel('Role').fill('Sales employee');
  await waitForStorage(sw, 'recording', (r) => /AC3/.test(JSON.stringify(r.story || '')) && /Sales employee/.test(JSON.stringify(r.runningUser || '')));

  // Test cases, then scripts for the first two.
  await panel.getByRole('tab', { name: /^Generate/ }).click();
  const gen = panel.locator('#manual-testcases');
  await copyPrompt(panel, gen, 'testcases');
  if (!await pasteAnswer(gen, 'testcases')) return;
  const results = await waitForStorage(sw, 'results', (r) => r && r.testCases && r.testCases.length === CASES);
  const caseIds = results.testCases.slice(0, 2).map((c) => c.id);
  await panel.evaluate(async (ids) => chrome.storage.local.set({ panelState: { ...(await chrome.storage.local.get('panelState')).panelState, selectedCases: ids } }), caseIds);
  await panel.getByRole('tab', { name: /^Automation/ }).click();
  const auto = panel.locator('#manual-automation');
  await copyPrompt(panel, auto, 'automation');
  if (!await pasteAnswer(auto, 'automation')) return;
  const automation = await waitForStorage(sw, 'automation', (a) => a && a.files && a.files.length);

  const recording = await storage(sw, 'recording');
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const mark = (x) => ({ ...x, sample: true });
  fs.writeFileSync(OUT, `${JSON.stringify({
    format: 'tracewright-sample', formatVersion: 1, builtAt: new Date().toISOString(),
    recording: mark({ ...portableRecording(recording), name: 'Sample: create an order' }),
    results: mark({ ...results, name: 'Sample: create an order', answeredBy: MODEL }),
    automation: mark({ ...automation, answeredBy: MODEL }),
  }, null, 1)}\n`);
  console.log(`Wrote sample/journey.json: ${recording.events.length} steps, ${results.testCases.length} cases, ${automation.files.length} files.`);
});
