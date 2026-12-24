// User guide screenshots: a stand-in model server with realistic example answers for the New Order flow on the
// fixture pages. It speaks the Groq (OpenAI-compatible) API like e2e/mock-groq.mjs, which stays the server for tests;
// this one only exists so the guide shows believable output. Any gsk_ key is accepted; no real key is ever needed.
import http from 'node:http';
import { mockRegenerate } from '../../e2e/mock-groq.mjs';

const USAGE = { prompt_tokens: 3850, completion_tokens: 2960, completion_tokens_details: { reasoning_tokens: 410 } };

/** The example suite. `email` is the masked placeholder the prompt carries (e.g. <EMAIL_1>), if any. */
function exampleCases(email) {
  const contact = email ? [`Contact Email = ${email}`] : [];
  const base = {
    module: 'Orders', userContext: 'Sales employee',
    dataSetup: ['Customer "Acme Corp" exists'],
    automationCandidate: { value: true, reason: 'Stable form flow with labelled fields' },
  };
  return [
    {
      ...base, title: 'Create an order with every required field', type: 'Functional', priority: 'High',
      tags: ['smoke', 'create'], acceptanceCriteria: ['AC-1'],
      preconditions: ['Signed in as a user who can create orders', 'The New Order form is open'],
      testData: ['Order Name = Acme - 200 Widgets', 'Customer Name = Acme Corp', 'Delivery Date = 12/31/2026', 'Stage = Confirmed', ...contact],
      steps: [
        { step: 1, action: 'Enter "Acme - 200 Widgets" in "Order Name"', expected: 'The value is shown in the field' },
        { step: 2, action: 'Type "Acme" in "Customer Name" and pick "Acme Corp"', expected: '"Acme Corp" fills the field' },
        { step: 3, action: 'Open the date picker of "Delivery Date" and pick 31', expected: '"Delivery Date" shows 12/31/2026' },
        { step: 4, action: 'Choose "Confirmed" in "Stage"', expected: '"Stage" shows Confirmed' },
        { step: 5, action: 'Click "Save"', expected: 'Message "Order "Acme - 200 Widgets" was created." appears' },
      ],
      expectedResult: 'The record page of "Acme - 200 Widgets" opens with Stage = Confirmed',
    },
    {
      ...base, title: 'Save is blocked when "Order Name" is empty', type: 'Negative', priority: 'High',
      tags: ['validation'], acceptanceCriteria: ['AC-2'],
      preconditions: ['The New Order form is open'],
      testData: ['Order Name = (empty)', 'Delivery Date = 12/31/2026', 'Stage = Confirmed'],
      steps: [
        { step: 1, action: 'Leave "Order Name" empty and fill "Delivery Date" and "Stage"', expected: 'No error is shown yet' },
        { step: 2, action: 'Click "Save"', expected: '"Complete this field." appears under "Order Name"' },
        { step: 3, action: 'Read the message at the top of the form', expected: '"We hit a snag. Review the errors on this page." is shown' },
      ],
      expectedResult: 'No order is created and the form stays open',
    },
    {
      ...base, title: 'The customer picked from the list is saved with the order', type: 'Functional', priority: 'Medium',
      tags: ['search'], acceptanceCriteria: ['AC-3'],
      preconditions: ['The New Order form is open'],
      testData: ['Customer Name search = Acme', 'Customer Name = Acme Corp'],
      steps: [
        { step: 1, action: 'Type "Acme" in "Customer Name"', expected: 'The list shows "Acme Corp" and "Acme Industries"' },
        { step: 2, action: 'Pick "Acme Corp"', expected: 'The list closes and the field shows "Acme Corp"' },
        { step: 3, action: 'Complete the required fields and click "Save"', expected: 'The record page opens' },
      ],
      expectedResult: 'The record page shows Customer Name = Acme Corp',
    },
    {
      ...base, title: 'Save is blocked when "Delivery Date" is empty', type: 'Negative', priority: 'High',
      tags: ['validation'], acceptanceCriteria: ['AC-2'],
      preconditions: ['The New Order form is open'],
      testData: ['Order Name = Acme - 200 Widgets', 'Delivery Date = (empty)'],
      steps: [
        { step: 1, action: 'Fill "Order Name" and "Stage"; leave "Delivery Date" empty', expected: 'No error is shown yet' },
        { step: 2, action: 'Click "Save"', expected: 'An error names "Delivery Date" as required' },
      ],
      expectedResult: 'No order is created',
    },
    {
      ...base, title: '"Order Name" at its maximum length is saved in full', type: 'Boundary', priority: 'Medium',
      tags: ['boundary'], acceptanceCriteria: ['AC-1'],
      preconditions: ['The New Order form is open'],
      testData: ['Order Name = 120 characters (assumed limit)'],
      steps: [
        { step: 1, action: 'Paste a 120-character name in "Order Name"', expected: 'All 120 characters are kept' },
        { step: 2, action: 'Complete the required fields and click "Save"', expected: 'The record page opens' },
      ],
      expectedResult: 'The record name shows all 120 characters',
    },
    {
      ...base, title: '"Contact Email" rejects an address without "@"', type: 'Negative', priority: 'Medium',
      tags: ['validation'], acceptanceCriteria: [],
      preconditions: ['The New Order form is open'],
      testData: ['Contact Email = jane.doe.example.com'],
      steps: [
        { step: 1, action: 'Enter "jane.doe.example.com" in "Contact Email"', expected: 'The value is shown' },
        { step: 2, action: 'Click "Save"', expected: 'An error asks for a valid email address' },
      ],
      expectedResult: 'No order is created',
    },
    {
      ...base, title: 'Cancel closes the form without creating a record', type: 'Functional', priority: 'Low',
      tags: ['navigation'], acceptanceCriteria: [],
      preconditions: ['The New Order form is open'],
      testData: ['Order Name = Draft only'],
      steps: [
        { step: 1, action: 'Enter "Draft only" in "Order Name"', expected: 'The value is shown' },
        { step: 2, action: 'Click "Cancel"', expected: 'The orders list opens' },
      ],
      expectedResult: '"Draft only" is not in the list',
    },
    {
      ...base, title: '"Partner Portal Password" never shows its value', type: 'Security', priority: 'Medium',
      tags: ['security'], acceptanceCriteria: [], automationCandidate: { value: false, reason: 'Visual check' },
      preconditions: ['The New Order form is open'],
      testData: ['Partner Portal Password = any value'],
      steps: [
        { step: 1, action: 'Type a value in "Partner Portal Password"', expected: 'Only dots are shown' },
      ],
      expectedResult: 'The value is masked on screen',
    },
  ];
}

function suite(sys, user) {
  const n = Number((/Return exactly (\d+) test cases/.exec(sys) || [])[1] || 8);
  const start = Number((/IDs are consecutive: TC-(\d+)/.exec(sys) || [])[1] || 1);
  const email = (/<EMAIL_\d+>/.exec(user) || [''])[0];
  const all = exampleCases(email);
  const testCases = Array.from({ length: n }, (_, i) => ({ ...all[(start - 1 + i) % all.length], id: `TC-${String(start + i).padStart(3, '0')}` }));
  return JSON.stringify({
    summary: 'A sales employee creates the order "Acme - 200 Widgets" for Acme Corp from the New Order form, picks a delivery date and the Confirmed stage, saves, and lands on the page of the new order.',
    testCases,
  });
}

function review(user) {
  const ids = [...user.matchAll(/^### (TC-\d+):/gm)].map((m) => m[1]);
  return JSON.stringify({
    overallScore: 4.4,
    cases: ids.map((id, i) => {
      if (i === 4) return { id, scores: { clarity: 5, atomicity: 5, executability: 3, expectedResult: 4, grounding: 2 }, issues: ['The 120-character length is not in the recording; the form does not say what the limit is.'], suggestedFix: 'Ask for the real limit, or mark the value as an assumption.' };
      if (i === 3) return { id, scores: { clarity: 4, atomicity: 5, executability: 4, expectedResult: 3, grounding: 4 }, issues: ['Step 2 does not give the exact error text.'], suggestedFix: 'Quote the error the page shows for a missing "Delivery Date".' };
      return { id, scores: { clarity: 5, atomicity: 5 - (i % 2), executability: 5, expectedResult: 5 - (i % 3 === 2 ? 1 : 0), grounding: 5 }, issues: [], suggestedFix: '' };
    }),
    duplicates: [],
    coverageGaps: [{ area: 'Functional', detail: 'No case covers "Save & New".' }, { area: 'Permissions', detail: 'No case checks a user without create access.' }],
    requiredFieldsWithoutNegative: ['Stage'],
  });
}

function automation(user) {
  const ids = ((/tests for ([^\n]+) as one JSON object/.exec(user) || [])[1] || 'TC-001').split(/,\s*/);
  const email = (/<EMAIL_\d+>/.exec(user) || [''])[0];
  const pom = /- Output structure: page objects/.test(user);
  const tests = ids.map((id, i) => (i % 2 === 0
    ? `  test('${id} create an order with every required field', async ({ page }) => {
    const form = new NewOrderPage(page);
    await form.open();
    await form.name.fill('Acme - 200 Widgets');
    await form.pickCustomer('Acme Corp');
    await form.pickDeliveryDay(31);
    await form.chooseStage('Confirmed');${email ? `\n    await form.contactEmail.fill('${email}');` : ''}
    await form.save.click();
    await expect(page.getByText('Order "Acme - 200 Widgets" was created.')).toBeVisible();
    await expect(page).toHaveURL(/\\/orders\\/\\d+$/);
  });`
    : `  test('${id} save is blocked when Order Name is empty', async ({ page }) => {
    const form = new NewOrderPage(page);
    await form.open();
    await form.pickDeliveryDay(31);
    await form.chooseStage('Confirmed');
    await form.save.click();
    await expect(page.getByText('Complete this field.')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText('We hit a snag. Review the errors on this page.');
  });`)).join('\n\n');
  const pageClass = `import { Page, Locator } from '@playwright/test';

export class NewOrderPage {
  readonly name: Locator;
  readonly customer: Locator;
  readonly contactEmail: Locator;
  readonly save: Locator;

  constructor(private readonly page: Page) {
    this.name = page.getByRole('textbox', { name: 'Order Name', exact: true });
    this.customer = page.getByRole('combobox', { name: 'Customer Name', exact: true });
    this.contactEmail = page.getByRole('textbox', { name: 'Contact Email', exact: true });
    this.save = page.locator('[data-testid="save-opp"]');
  }

  async open() {
    await this.page.goto((process.env.APP_URL || 'http://localhost:4310') + '/orders/new');
  }

  async pickCustomer(name: string) {
    await this.customer.fill(name.split(' ')[0]);
    await this.page.getByRole('option', { name }).first().click();
  }

  async pickDeliveryDay(day: number) {
    await this.page.getByTitle('Select a date for Delivery Date').click();
    await this.page.getByRole('gridcell', { name: String(day), exact: true }).click();
  }

  async chooseStage(stage: string) {
    // TODO: The Stage combobox has no stable name; it is found by its current value
    await this.page.getByRole('combobox', { name: /Stage/ }).click();
    await this.page.getByRole('option', { name: stage }).click();
  }
}
`;
  const spec = `import { test, expect } from '@playwright/test';
import { NewOrderPage } from '${pom ? '../pages/new-order.page' : './new-order.page'}';

// APP_STORAGE_STATE names a saved session when the app needs a sign-in; no credentials in this file.
test.use({ storageState: process.env.APP_STORAGE_STATE || undefined });
test.describe('New Order', () => {
${tests}
});
`;
  return JSON.stringify({
    framework: 'playwright', language: 'TypeScript', followsReference: false,
    files: [
      { path: 'tests/new-order.spec.ts', role: 'spec', content: spec },
      { path: pom ? 'pages/new-order.page.ts' : 'tests/new-order.page.ts', role: 'page', content: pageClass },
    ],
    locators: [
      { id: 'L1', intent: 'Order Name field', strategy: 'role', value: 'textbox', name: 'Order Name', steps: [2], framePath: [], shadowPath: [], usedIn: ['NewOrderPage'] },
      { id: 'L2', intent: 'Customer Name field', strategy: 'role', value: 'combobox', name: 'Customer Name', steps: [4], framePath: [], shadowPath: [], usedIn: ['NewOrderPage'] },
      { id: 'L3', intent: 'Contact Email field', strategy: 'role', value: 'textbox', name: 'Contact Email', steps: [10], framePath: [], shadowPath: [], usedIn: ['NewOrderPage'] },
      { id: 'L4', intent: 'Save button', strategy: 'css', value: '[data-testid="save-opp"]', steps: [15], framePath: [], shadowPath: [], usedIn: ['NewOrderPage'] },
    ],
    gaps: ['The Stage combobox has no stable name; it is found by its current value'],
    assumptions: ['APP_URL is set when the app does not run at http://localhost:4310, and APP_STORAGE_STATE when it needs a sign-in', 'The customer "Acme Corp" exists'],
    deviations: [],
  });
}

function bugReport(user) {
  const desc = (user.split("## What went wrong (the tester's words)\n")[1] || '').split('\n')[0];
  return JSON.stringify({
    title: 'Saving a new order without a name shows only a generic page error',
    expected: { text: 'The form names the missing field next to it and keeps the values already entered.', needsConfirmation: true },
    actual: { text: desc ? `The tester reports: ${desc}` : 'The page shows "We hit a snag. Review the errors on this page."', needsConfirmation: false },
    severity: { value: 'Minor', reason: 'The record is not saved, and the field error is shown; only the wording is unclear.' },
  });
}

/** Fix with AI: the Save button by role and exact name, as the recording saw it (one visible match). */
function fixLocator(user) {
  const loc = JSON.parse(/## Broken locator\n(.*)\n/.exec(user)[1]);
  const line = (/## Code lines that use it\n[^:\n]+:\d+: (.*)\n/.exec(user) || [])[1] || '';
  const oldCode = (/page\.locator\('[^']*'\)/.exec(line) || [line])[0];
  return JSON.stringify({
    locator: { ...loc, strategy: 'role', value: 'button', name: 'Save' },
    oldCode,
    newCode: "page.getByRole('button', { name: 'Save', exact: true })",
    reason: 'No element has data-testid="save-opp". The recorded Save click used the button\'s role and exact name, which has one visible match.',
  });
}

function answer(sys, user) {
  if (/drafting a defect report/.test(sys)) return bugReport(user);
  if (/You are a senior SDET fixing one broken locator/.test(sys)) return fixLocator(user);
  if (/You are a senior SDET/.test(sys)) return automation(user);
  if (/You are a strict reviewer of manual test cases/.test(sys)) return review(user);
  if (/Rewrite one test case/.test(sys)) return mockRegenerate(user).replace(' (revised)', '');
  return suite(sys, user);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => resolve(data));
  });
}

/** Start the example model server on `port` (Groq API under /openai/v1). */
export async function startExampleModel(port = 4330) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (!/^Bearer gsk_/.test(req.headers.authorization || '')) return send(401, { error: { message: 'Invalid API Key', code: 'invalid_api_key' } });
    if (req.method === 'GET' && url.pathname === '/openai/v1/models') {
      return send(200, { data: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile'].map((id) => ({ id, active: true })) });
    }
    if (req.method === 'POST' && url.pathname === '/openai/v1/chat/completions') {
      const body = JSON.parse(await readBody(req));
      const content = answer(body.messages[0].content, body.messages[1].content);
      if (body.stream) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
        const chunk = (delta) => `data: ${JSON.stringify({ id: 'ex', object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`;
        res.write(chunk({ role: 'assistant', content: '' }));
        for (let i = 0; i < content.length; i += 400) {
          res.write(chunk({ content: content.slice(i, i + 400) }));
          await new Promise((r) => setTimeout(r, 120));
        }
        res.write(`data: ${JSON.stringify({ id: 'ex', object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], x_groq: { usage: USAGE } })}\n\n`);
        return res.end('data: [DONE]\n\n');
      }
      return send(200, { id: 'ex', object: 'chat.completion', model: body.model, choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: USAGE });
    }
    return send(404, { error: { message: 'not found' } });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { close: () => new Promise((r) => server.close(() => r())) };
}
