// SF-09 Prompt packs: six for general web applications (decision 163, item 6). Each fragment is at most 1,500 characters (PROMPT_PACK_MAX).
// Owner decision 12: every pack follows one structure: Focus on, Verify, "Expected results must include", then the
// evidence clause. TOOL-04: packs are edited and added under Settings > Tools. Owner decision 26: the evidence clause is not part of
// the editable text; it is appended to every pack (built-in, edited or custom) here, and counts toward the limit.
import { PROMPT_PACK_MAX } from '../../../shared/constants.js';

/** Owner decision 12: the expected-result items every pack lists. */
export const PACK_EXPECTED_BASE = ['visible messages', 'field values', 'status changes', 'created or updated records'];

/** Owner decision 26 (supersedes the decision 12 wording): the read-only clause closing every pack. */
export const PACK_EVIDENCE_CLAUSE = 'Only generate tests for functionality that is visible, executed, or clearly evidenced in the recording. '
  + 'Do not infer configuration, permissions, workflows, integrations, or business rules that are not shown.';

/** TOOL-04 / decision 26 The longest editable part: the clause and its line break count toward the 1,500 limit. */
export const PACK_BODY_MAX = PROMPT_PACK_MAX - PACK_EVIDENCE_CLAUSE.length - 1;
export const PACK_NAME_MAX = 60;
export const CUSTOM_PACKS_MAX = 30;

/** The editable part of a pack text (the clause removed from the end, if present). */
export function stripClause(text) {
  const t = String(text || '').trimEnd();
  return (t.endsWith(PACK_EVIDENCE_CLAUSE) ? t.slice(0, -PACK_EVIDENCE_CLAUSE.length) : t).trimEnd();
}

/** Decision 26 The text sent for a pack: its body, then the clause. A clause the body already ends with is not doubled. */
export function withClause(body) {
  return `${stripClause(body)}\n${PACK_EVIDENCE_CLAUSE}`;
}

const bullets = (items) => items.map((x) => (Array.isArray(x) ? x.map((s) => `  - ${s}`).join('\n') : `- ${x}`)).join('\n');

/**
 * SF-09 / owner decision 12: build a pack's text in the fixed structure.
 * A nested array in `verify` becomes sub-bullets of the item before it.
 * @param {{heading:string, focus:string[], verify:(string|string[])[], expected?:string[]}} p
 */
export function composePack(p) {
  return [
    p.heading,
    'Focus on:',
    bullets(p.focus),
    'Verify:',
    bullets(p.verify),
    'Expected results must include:',
    bullets([...PACK_EXPECTED_BASE, ...(p.expected || [])]),
  ].join('\n');
}

/** @type {{id:string, name:string, body:string}[]} */
export const DEFAULT_PACKS = [
  {
    id: 'forms-validation',
    name: 'Forms and validation',
    body: composePack({
      heading: 'Forms and validation focus areas.',
      focus: [
        'creating and editing a record through a form',
        'required and optional fields',
        'field formats, lengths and limits',
        'dependent fields and default values',
        'saving, cancelling and leaving with unsaved changes',
      ],
      verify: [
        'the message for each empty required field, next to that field',
        'an invalid format or an out-of-range value is refused with a clear message',
        'valid values are saved and shown again when the page is reopened',
        'corrected fields lose their error and the form can be saved',
        'Cancel leaves the stored values unchanged',
        'one submit creates one record, also after a double click',
      ],
    }),
  },
  {
    id: 'search-filter-tables',
    name: 'Search, filters and tables',
    body: composePack({
      heading: 'Search, filter and table focus areas.',
      focus: [
        'search by full and partial text',
        'filters, alone and combined',
        'sorting by column',
        'paging or loading more rows',
        'selecting, editing and opening rows',
      ],
      verify: [
        'the rows shown match the search and every active filter',
        'the result count agrees with the rows',
        'sorting orders text, numbers and dates correctly in both directions',
        'clearing a filter restores the earlier rows',
        'search, filters and sorting stay in place after opening a row and going back',
        'the empty state when nothing matches',
      ],
      expected: ['the rows and counts that must be shown'],
    }),
  },
  {
    id: 'cart-checkout',
    name: 'Cart and checkout',
    body: composePack({
      heading: 'Cart and checkout focus areas.',
      focus: [
        'adding, changing and removing items',
        'quantities and their limits',
        'prices, discounts, taxes and shipping',
        'delivery and payment details',
        'order review and confirmation',
      ],
      verify: [
        'line totals, subtotal and total after each change',
        'minimum, maximum and invalid quantities',
        'a valid, an invalid and an expired discount code',
        'the cart keeps its items after a reload or a sign-in, when the recording shows it',
        'a refused payment leaves the order unplaced and the cart unchanged',
        'the confirmation shows the items, the total and an order reference',
      ],
      expected: ['line totals and order total'],
    }),
  },
  {
    id: 'login-sessions',
    name: 'Login and sessions',
    body: composePack({
      heading: 'Login and session focus areas.',
      focus: [
        'signing in and out',
        'wrong or missing credentials',
        'password reset and change',
        'session end and return to the requested page',
        'pages that need a sign-in',
      ],
      verify: [
        'the page shown after signing in',
        'the error for wrong credentials does not say which part was wrong',
        'a protected page opened without a session leads to the login page',
        'after signing out, the browser\'s Back button shows no protected data',
        'Never write a real password or token; name the test account by its role.',
      ],
      expected: ['the page shown and the signed-in state'],
    }),
  },
  {
    id: 'file-uploads',
    name: 'File uploads',
    body: composePack({
      heading: 'File upload focus areas.',
      focus: [
        'choosing files with the button and by dropping them',
        'allowed file types and sizes',
        'several files at once',
        'progress, cancelling and retrying',
        'viewing, downloading and removing an uploaded file',
      ],
      verify: [
        'an allowed file is listed with its name',
        'a file with another type, an empty file and a file above the limit are refused with a clear message',
        'a file name with spaces or accents',
        'the file is still there after the page is reopened',
        'removing a file removes it from the list',
        'Only state a limit that the page or the story shows.',
      ],
      expected: ['file name and upload status'],
    }),
  },
  {
    id: 'roles-permissions',
    name: 'Roles and permissions',
    body: composePack({
      heading: 'Roles and permissions focus areas.',
      focus: [
        'pages, buttons and fields each role can see',
        'actions each role can do',
        'read-only and editable fields',
        'direct links to pages a role must not open',
        'records that belong to another user',
      ],
      verify: [
        'a user without the role does not see the action, or it is disabled',
        'opening the address directly is refused, not only hidden from the menu',
        'a read-only user cannot change stored values',
        'the message shown when access is refused',
        'Name each role as the recording or the story names it; when only one role is known, compare it with "a user without this role".',
      ],
      expected: ['the role used and what it may see or do'],
    }),
  },
];

/**
 * SF-09 / TOOL-04 Effective packs: the built-in packs with the user's edits, then the custom packs. `body` is the
 * editable part; `text` (what is sent) always ends with the evidence clause (decision 26).
 * @param {Record<string, {text:string}>} [overrides] edited bodies of built-in packs, by id
 * @param {{id:string, name:string, body:string}[]} [custom]
 * @returns {{id:string, name:string, body:string, text:string, builtIn:boolean, edited:boolean}[]}
 */
export function effectivePacks(overrides, custom) {
  const o = overrides || {};
  const builtIn = DEFAULT_PACKS.map((p) => {
    const edited = !!(o[p.id] && o[p.id].text);
    const body = edited ? stripClause(o[p.id].text) : p.body;
    return { id: p.id, name: p.name, body, text: withClause(body), builtIn: true, edited };
  });
  const own = (custom || []).filter((c) => c && c.id && c.name)
    .map((c) => ({ id: c.id, name: c.name, body: stripClause(c.body), text: withClause(c.body), builtIn: false, edited: false }));
  return [...builtIn, ...own];
}

/** TOOL-04 Check a pack before saving: a name, a body, and the 1,500-character limit with the clause. */
export function packProblem(name, body) {
  if (!String(name || '').trim()) return 'Give the pack a name.';
  if (String(name).trim().length > PACK_NAME_MAX) return `The name is longer than ${PACK_NAME_MAX} characters.`;
  const b = stripClause(body);
  if (!b.trim()) return 'Write the focus areas first.';
  if (b.length > PACK_BODY_MAX) return `The pack is ${b.length} characters; at most ${PACK_BODY_MAX} fit with the evidence clause (1,500 in all).`;
  return '';
}

/** TOOL-04 A custom pack id from its name, unique among `taken`. */
export function customPackId(name, taken) {
  const base = `custom-${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'pack'}`;
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

/**
 * TOOL-04 Packs as Markdown: one `## <name>` heading per pack, then its editable text. The evidence clause is not
 * exported: it is added on every machine (decision 26).
 */
export function packsToMarkdown(packs) {
  const out = ['# Tracewright prompt packs', '', '<!-- The evidence clause is added to every pack automatically and is not part of this file. -->', ''];
  for (const p of packs) out.push(`## ${p.name}`, '', stripClause(p.body != null ? p.body : p.text), '');
  return out.join('\n');
}

/**
 * TOOL-04 Read packs from Markdown written by `packsToMarkdown` (or by hand): every `## ` heading starts a pack.
 * A pack that is too long or empty is reported, not imported.
 * @returns {{packs:{name:string, body:string}[], problems:string[]}}
 */
export function packsFromMarkdown(md) {
  const packs = [];
  const problems = [];
  let cur = null;
  const flush = () => {
    if (!cur) return;
    const body = stripClause(cur.lines.join('\n').replace(/<!--[\s\S]*?-->/g, '').trim());
    const why = packProblem(cur.name, body);
    if (why) problems.push(`"${cur.name || '(no name)'}": ${why}`);
    else packs.push({ name: cur.name, body });
  };
  for (const line of String(md || '').replace(/\r\n?/g, '\n').split('\n')) {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (m) { flush(); cur = { name: m[1], lines: [] }; } else if (cur) cur.lines.push(line);
  }
  flush();
  if (!packs.length && !problems.length) problems.push('No packs found. Each pack starts with a "## Name" heading.');
  return { packs, problems };
}
