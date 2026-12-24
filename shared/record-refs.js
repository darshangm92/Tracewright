// Owner decisions 100 and 104: the IDs of records that the recorded journey created never reach a model. Every request is
// cleaned as one finished text, like the browser's fake file paths (decision 86), so no evidence field can be
// forgotten. An ID becomes a symbolic reference, `<NEW_ORDER_ID_1>`: the object, the route and which record is
// meant stay; the value goes. Deterministic and pure: no DOM, no chrome.*, no model call.
//
// Only a record the recording itself shows being created is replaced (recordIdEvidence(), decision 97). A record that
// existed before, or whose origin is not known, keeps its ID. The recording, the stored evidence and every local check
// keep the real values: only the copy that is sent changes.

const HEADING = '## Records created while recording';
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A number of up to three digits: too common to be an ID wherever it stands (a quantity, a step number). */
export const isShortId = (id) => /^\d{1,3}$/.test(String(id));

/**
 * Where a text holds one record's ID. A UUID or another long ID: anywhere, as a whole. A number of four or more digits:
 * as a number of its own, not part of an amount, a date or a longer code. A comma before it is a separator (a thousands
 * group has three digits). A shorter number: only right after the text that stood before it in the recorded URL
 * (`orders/7`, `id=7`).
 * @param {{id:string, at?:string}} ref
 */
export function idPattern(ref) {
  const id = escapeRe(ref.id);
  if (isShortId(ref.id)) return new RegExp(`(?<=${escapeRe(ref.at || '/').replace(/\//g, '(?:/|%2F)')})${id}(?![\\w-])`, 'gi');
  if (/^\d+$/.test(ref.id)) return new RegExp(`(?:(?<![\\w.$\u20ac\u00a3-])|(?<=%2F|%3D))${id}(?!\\w|[.-]\\d|,\\d{1,2}(?!\\d))`, 'gi');
  return new RegExp(`(?:(?<![A-Za-z0-9])|(?<=%[0-9A-F]{2}))${id}(?![A-Za-z0-9])`, 'gi');
}

/**
 * Decision 100 The reference of each created record, numbered per object in the order of creation. The same recording
 * always gives the same references, so test cases and scripts speak about a record by the same name.
 * @param {...({id:string, object:string, at?:string}[]|undefined)} lists `created` of recordIdEvidence(); the first list keeps its numbers
 * @returns {{placeholder:string, id:string, object:string, at:string}[]}
 */
export function recordRefs(...lists) {
  const out = [];
  const count = {};
  for (const { id, object, at } of lists.flatMap((l) => l || [])) {
    if (out.some((r) => r.id.toLowerCase() === String(id).toLowerCase() && (!isShortId(id) || r.at === (at || '')))) continue;
    const kind = String(object || '').toUpperCase().replace(/[^A-Z0-9_]/g, '') || 'RECORD';
    count[kind] = (count[kind] || 0) + 1;
    out.push({ placeholder: `<NEW_${kind}_ID_${count[kind]}>`, id, object: object || '', at: at || '' });
  }
  return out;
}

/** Decision 100 The text with every ID of a created record replaced by its reference; nothing else changes. */
export function withoutCreatedIds(text, refs) {
  if (typeof text !== 'string' || !(refs || []).length) return text;
  return refs.reduce((s, ref) => s.replace(idPattern(ref), () => ref.placeholder), text);
}

/** Decision 104 The created records whose ID a text still holds: empty for every request. */
export function exposedRecordIds(text, refs) {
  const s = String(text || '');
  return (refs || []).filter((r) => idPattern(r).test(s)).map((r) => r.id);
}

/**
 * Decision 100 One finished user message for a model: cleaned, and with a note on top that says what the references
 * in it mean. A message about no created record is returned exactly as it was.
 */
export function sendableText(text, refs) {
  const s = withoutCreatedIds(text, refs);
  const used = typeof s === 'string' ? (refs || []).filter((r) => s.includes(r.placeholder)) : [];
  if (!used.length || s.includes(HEADING)) return s;
  return [
    HEADING,
    ...used.map((r) => `- ${r.placeholder}: the ID of ${r.object ? `the ${r.object} record` : 'a record'} that the recorded steps created.`),
    'The recorded ID is left out on purpose: every run creates another record with another ID. The name in angle brackets is a reference, not a value. Never write it, or an ID in its place, into a test step, test data, a locator or code.',
    'In a test case say which page opens, for example "the page of the new order". In a script stay on the page that opens after Save, or read the ID from its URL at run time. A test that needs such a record creates it first.',
    '',
    s,
  ].join('\n');
}

/** Decision 100 For local checks and records only, never for code that runs: the references turned back into the IDs. */
export function resolveRecordRefs(value, refs) {
  if (!(refs || []).length) return value;
  if (typeof value === 'string') {
    return refs.reduce((s, r) => { const name = escapeRe(r.placeholder.slice(1, -1)); return s.replace(new RegExp(`<${name}>|%3C${name}%3E|(?<=[/=])${name}(?![A-Z0-9_])`, 'gi'), () => r.id); }, value);
  }
  if (Array.isArray(value)) return value.map((v) => resolveRecordRefs(v, refs));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRecordRefs(v, refs)]));
  return value;
}

/** Decision 104 A reference written as if it were an ID, in any of the forms a model may give it. */
export const RECORD_REF = /<NEW_[A-Z0-9_]+_ID_\d+>|%3CNEW_[A-Z0-9_]+_ID_\d+%3E|(?<=[/=])NEW_[A-Z0-9_]+_ID_\d+/g;

/** The entries that let a local check read references like masked values (they never join a stored mask map). */
export const refMaskEntries = (refs) => (refs || []).map((r) => ({ placeholder: r.placeholder, value: r.id }));
