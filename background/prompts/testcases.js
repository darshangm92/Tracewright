// GEN-04 / Appendix B.1 Test case prompt (ICEPOT). Pure builder, snapshot-tested.
import { MAX_EVENTS_FOR_GENERATION, CUSTOM_PROMPT_MAX, ADVANCED_PROMPT_MAX, PROMPT_PACK_MAX, COVERAGE_TYPES, PRIORITIES, AVOID_TITLES_MAX } from '../../shared/constants.js';
import { computeDistribution } from '../../shared/distribution.js';
import { describeEvent, locatorText, placeText } from '../../shared/steps.js';
import { formatId } from '../../shared/testcases.js';
import { persona } from './persona.js';

const TYPE_HINTS = {
  Functional: 'the recorded happy path and its main variations',
  Negative: 'invalid input, missing required fields, blocked actions, error messages',
  Boundary: 'minimum, maximum and just-outside values for lengths, numbers, dates and tiers',
  'Edge Case': 'unusual but valid combinations and states',
  UI: 'labels, layout, visibility and enabled state of on-screen elements',
  Accessibility: 'keyboard operation, focus order, labels announced by screen readers',
  Security: 'access to data the user should not see, injection in text fields',
  Usability: 'clarity of messages and number of steps',
  Permissions: 'what a user with a different role can see and do',
  'Pricing & Calculation': 'computed prices, discounts, totals and rounding',
  'Data Integrity': 'saved values, related records and totals after each action',
  Integration: 'effects visible on other pages or in related records',
};

/** Owner decision 17: the precondition that replaces recorded login steps. */
export const AUTHENTICATED_PRECONDITION = 'User is authenticated using the configured login method.';

const DETAIL = {
  concise: 'Concise: 3 to 5 steps per case, short expected results.',
  standard: 'Standard: 4 to 8 steps per case, one expected result per step.',
  detailed: 'Detailed: up to 12 steps per case, exact test data and a specific expected result for every step.',
};

/** Example case shown to the model (Appendix B.1 Example). */
const EXAMPLE_CASE = {
  id: 'TC-001',
  title: 'Add a contact to a customer and verify it is listed',
  module: 'Customers',
  type: 'Functional',
  priority: 'High',
  tags: ['customers', 'contacts'],
  acceptanceCriteria: [],
  userContext: 'Account manager',
  preconditions: ['A customer without contacts exists'],
  dataSetup: ['Customer "Example Ltd" with no contacts'],
  testData: ['Contact name = Example Contact'],
  steps: [
    { step: 1, action: 'Open the customer "Example Ltd"', expected: 'The customer page opens' },
    { step: 2, action: 'Click "Add contact"', expected: 'The "New contact" dialog opens' },
    { step: 3, action: 'Enter "Example Contact" in "Name" and click "Save"', expected: 'The message "Contact added" appears' },
  ],
  expectedResult: 'The "Contacts" table shows one row, "Example Contact"',
  automationCandidate: { value: true, reason: 'Stable, repeatable UI flow' },
};

/** Format the recorded steps, numbered, after the 300-event cap (REC-11). */
export function formatSteps(events) {
  const lines = [];
  events.forEach((e, i) => {
    // REC-07 note steps are the tester's own words.
    let line = e.type === 'note' ? `${i + 1}. Tester note: ${e.text || ''}` : `${i + 1}. ${describeEvent(e)}`;
    const top = e.target && e.target.candidates && e.target.candidates[0];
    if (top) line += ` [locator: ${locatorText(top)}${top.matchCount !== 1 ? `, ${top.matchCount} matches` : ''}]`;
    const place = placeText(e);
    if (place) line += ` (${place})`;
    if (e.masked) line += ' (value masked)';
    if (e.auto) line += ' (observed automatically)';
    if (e.comment) line += ` // tester note: ${e.comment}`;
    lines.push(line);
  });
  return lines.join('\n');
}

/** SF-04 The label and value rows of the page context, in one order for every prompt and the Context tab. */
export function contextRows(ctx) {
  const c = ctx || {};
  return [
    ['Path', c.path],
    ['Page title', c.pageTitle],
    ['Main heading', c.heading],
    ['Breadcrumb', [].concat(c.breadcrumb || []).join(' > ')],
    ['Active tab', c.activeTab],
    ['Record ID', c.recordId],
    ['UI language', c.lang],
    ['Page actions', (c.actions || []).join(', ')],
    ['Sections', (c.sections || []).join(', ')],
  ].filter(([, v]) => v);
}

/** SF-04 context block. */
export function formatContext(ctx) {
  return contextRows(ctx).map(([k, v]) => `- ${k}: ${v}`).join('\n') || 'No page context captured.';
}

/** Decision T8 What a field allows, in words the model can use in a boundary case; '' when the page sets no limit. */
export function limitsText(f) {
  const l = (f && f.limits) || {};
  const range = [l.min != null && `min ${l.min}`, l.max != null && `max ${l.max}`, l.step != null && l.step !== 'any' && `step ${l.step}`, l.minLength != null && `at least ${l.minLength} characters`, l.maxLength != null && `at most ${l.maxLength} characters`, l.pattern != null && `pattern ${l.pattern}`];
  const list = l.options && l.options.length ? `choices: ${l.options.join(', ')}${l.moreOptions ? ` and ${l.moreOptions} more` : ''}` : '';
  return [l.type, ...range, list].filter(Boolean).join('; ');
}

/** SF-05 snapshot block: fields, shown values, buttons, links. */
export function formatSnapshot(snap) {
  if (!snap) return 'No page snapshot.';
  const out = [];
  if (snap.fields && snap.fields.length) {
    out.push('Fields (label | name attribute | required | read-only | value | limits set by the page, when it sets any):');
    for (const f of snap.fields) {
      out.push(`- ${f.label || '?'} | ${f.name || '?'} | ${f.required ? 'required' : 'optional'} | ${f.readOnly ? 'read-only' : 'editable'} | ${f.value ?? ''}${limitsText(f) ? ` | ${limitsText(f)}` : ''}`);
    }
  }
  if (snap.shown && snap.shown.length) out.push('Shown values: ' + snap.shown.map((x) => `${x.name} = "${x.text}"`).join('; '));
  if (snap.buttons && snap.buttons.length) out.push('Buttons: ' + snap.buttons.join(', '));
  if (snap.links && snap.links.length) out.push('Links: ' + snap.links.map((l) => (l.href ? `${l.text} (${l.href})` : l.text)).join(', '));
  return out.join('\n') || 'No page snapshot.';
}

/**
 * GEN-04 Build the system and user messages.
 * @param {{
 *   events: object[], loginStepsRemoved?: number, context: object|null, snapshots?: object[], packs?: {name:string,text:string}[],
 *   promptMode?: 'default'|'custom'|'advanced', customPrompt?: string, systemOverride?: string,
 *   options: {language:string, maxCases:number, coverage:string[], priorities:string[], detail:string},
 *   startId?: number,
 *   sections?: {snapshot?:boolean, packs?:boolean},
 *   story?: {story:string, criteria:{id:string, text:string}[]},
 *   runningUser?: {role:string},
 *   focus?: {criteria:string[], avoidTitles:string[]},
 *   distribution?: {byType:Record<string,number>, byPriority:Record<string,number>},
 *   batch?: {index:number, total:number},
 *   avoidTitles?: string[],
 * }} input
 * GEN-06: a batch passes its own count (options.maxCases), startId, distribution slice and the titles generated so
 * far (`avoidTitles`). A run with one batch passes none of these, so its prompt is the Phase 1 prompt.
 */
export function buildTestCasePrompt(input) {
  const o = input.options;
  const count = o.maxCases;
  const startId = input.startId || 1;
  const sections = { snapshot: true, packs: true, ...(input.sections || {}) };
  const dist = input.distribution || computeDistribution(count, o.coverage, o.priorities);
  const batch = input.batch && input.batch.total > 1 ? input.batch : null;
  const allEvents = (input.events || []).filter((e) => !e.ignored);
  const events = allEvents.slice(0, MAX_EVENTS_FOR_GENERATION);
  const excluded = allEvents.length - events.length;
  const firstId = formatId(startId);
  const lastId = formatId(startId + count - 1);

  const criteria = (input.story && input.story.criteria) || [];
  const focus = input.focus && input.focus.criteria && input.focus.criteria.length ? input.focus : null;
  const typeLines = Object.entries(dist.byType).map(([t, n]) => `  - ${t}: ${n} (${TYPE_HINTS[t]})`).join('\n');
  const prioLines = Object.entries(dist.byPriority).map(([p, n]) => `  - ${p}: ${n}`).join('\n');

  const builtInSystem = [
    '# Persona',
    persona('testcases'), // PRM-01
    '',
    '# Instruction',
    'Derive manual test cases from the recorded user journey, the page snapshot, the page context and any rules given in the user message.',
    '- Write the happy path first, then the selected coverage types.',
    '- Steps must be executable by a manual tester using the on-screen labels exactly as shown (quote them).',
    '- Only use fields, buttons, pages and values present in the recording or snapshot. Never invent fields, buttons, pages, list options or messages. When a needed value is unknown, say "a valid <field label>".',
    '- A field\'s limits (type, min, max, length, pattern, choices) are the ones the page sets. Boundary cases use them: the limit itself and one step beyond it. When the inputs show no limit, name the limit as an assumption in "preconditions"; never state one as a fact.',
    '- "module" is the area of the application under test, named as on screen (a menu entry, a page heading).',
    '- Values shown as <EMAIL_1>, <PHONE_2> and similar are masked placeholders. Keep them as they are.',
    '',
    '# Hard requirements',
    // GEN-06 batches: only when the run has more than one.
    ...(batch ? [`- This is batch ${batch.index + 1} of ${batch.total} of one suite. Cover different behavior from the cases listed as already generated.`] : []),
    `- Return exactly ${count} test case${count === 1 ? '' : 's'}.`,
    `- IDs are consecutive: ${firstId} to ${lastId}, in order.`,
    '- Distribution by type:',
    typeLines,
    '- Distribution by priority:',
    prioLines,
    `- "type" is one of: ${COVERAGE_TYPES.join(', ')}.`,
    `- "priority" is one of: ${PRIORITIES.join(', ')}.`,
    `- ${DETAIL[o.detail] || DETAIL.standard}`,
    '- Steps are numbered from 1 in each case. Every step has an action and an expected result.',
    // GEN-10: only when criteria exist, so prompts without a story are unchanged.
    ...(criteria.length ? [
      '- "acceptanceCriteria" lists the ids of the acceptance criteria the case covers (for example "AC-1"), using only the ids given in the user message. Use [] when a case covers none.',
      focus
        ? `- Every case must cover at least one of these criteria, which no case covers yet: ${focus.criteria.join(', ')}.`
        : '- Cover every acceptance criterion with at least one case when the case count allows.',
    ] : []),
    '',
    '# Example (one compact case, for shape and tone only; do not reuse its content)',
    JSON.stringify(EXAMPLE_CASE),
    '',
    '# Output',
    'Return one JSON object only: no prose, no markdown, no code fences. Shape:',
    '{"summary": "1 to 3 sentences on the feature under test", "testCases": [ <case>, ... ]}',
    'Each case has exactly these keys: id, title, module, type, priority, tags, acceptanceCriteria, userContext, preconditions, dataSetup, testData, steps (array of {step, action, expected}), expectedResult, automationCandidate ({value: boolean, reason}).',
    'tags, acceptanceCriteria, preconditions, dataSetup and testData are arrays of strings (testData entries look like "Field = value").',
    '',
    '# Tone',
    `Imperative ("Click", "Enter", "Verify"), no filler. Write every text value in ${o.language}. Keep JSON keys and the type and priority values in English.`,
  ].join('\n');

  // Owner decision 9: "advanced" replaces the built-in system prompt entirely (power users, with warnings in the UI).
  // The user message, the case count line and the output validation (GEN-05) still apply.
  const override = input.promptMode === 'advanced' ? String(input.systemOverride || '').trim() : '';
  const system = override ? override.slice(0, ADVANCED_PROMPT_MAX) : builtInSystem;

  const user = [];
  user.push('## Page context', formatContext(input.context), '');
  // SF-10 the user's role (owner decision 21: stored with the recording).
  const role = input.runningUser && input.runningUser.role;
  if (role) {
    user.push('## User role', `- ${role}`);
    user.push('Use this as "userContext". Permissions cases compare this user with a user who has a different role.', '');
  }
  // GEN-10 user story and acceptance criteria.
  if (input.story && (input.story.story || criteria.length)) {
    user.push('## User story and acceptance criteria');
    if (input.story.story) user.push(input.story.story);
    for (const ac of criteria) user.push(`- ${ac.id}: ${ac.text}`);
    user.push('');
  }
  const loginRemoved = input.loginStepsRemoved || 0;
  user.push(`## Recorded steps (${events.length}${loginRemoved ? `, ${loginRemoved} login steps removed` : ''}${excluded ? `, ${excluded} later steps excluded by the ${MAX_EVENTS_FOR_GENERATION}-step limit` : ''})`);
  // Owner decision 17: authentication is handled by the configured login method, never by recorded login steps.
  if (loginRemoved) user.push(`Recorded login steps were removed. Add this precondition to every case and write no login steps: "${AUTHENTICATED_PRECONDITION}"`);
  user.push(events.length ? formatSteps(events) : 'No steps recorded.', '');
  if (sections.snapshot) {
    const snaps = (input.snapshots || []).slice(-3);
    if (snaps.length) {
      snaps.forEach((s, i) => {
        user.push(`## Page snapshot ${i + 1} of ${snaps.length}${s.context && s.context.path ? ` (${s.context.path})` : ''}`);
        user.push(formatSnapshot(s), '');
      });
    }
  }
  if (sections.packs && input.packs && input.packs.length) {
    user.push('## Focus areas (prompt packs)');
    for (const p of input.packs) user.push(`### ${p.name}`, String(p.text).slice(0, PROMPT_PACK_MAX));
    user.push('');
  }
  if (input.promptMode === 'custom' && input.customPrompt && input.customPrompt.trim()) {
    user.push('## Additional instructions from the team', input.customPrompt.trim().slice(0, CUSTOM_PROMPT_MAX), '');
  }
  // GEN-10 "Generate cases for uncovered criteria" and GEN-06 batch 2 onward: new cases only, no repeats.
  const avoid = (focus && focus.avoidTitles) || input.avoidTitles || [];
  if (avoid.length) {
    user.push('## Cases that already exist (do not repeat these)');
    for (const t of avoid.slice(0, AVOID_TITLES_MAX)) user.push(`- ${t}`);
    user.push('');
  }
  user.push(count === 1 ? `Generate exactly 1 test case (${firstId}) as one JSON object.` : `Generate exactly ${count} test cases (${firstId} to ${lastId}) as one JSON object.`);

  return { system, builtInSystem, systemReplaced: !!override, user: user.join('\n'), distribution: dist, excludedEvents: excluded };
}
