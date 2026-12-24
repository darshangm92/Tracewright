// T21 JSON export: the test cases as they are now, after every edit, for scripts and other tools. Pure module.

/** T21 The `format` value that names this file type. */
export const JSON_FORMAT = 'tracewright-testcases';
/** T21 Raised when a field changes its meaning or goes away; a new field does not raise it. */
export const JSON_FORMAT_VERSION = 1;

/** Fields of a case that the export writes, in this order. Anything else on a stored case is internal. */
const CASE_FIELDS = [
  'id', 'title', 'module', 'type', 'priority', 'tags', 'acceptanceCriteria', 'userContext', 'preconditions', 'dataSetup',
  'testData', 'steps', 'expectedResult', 'automationCandidate',
];

/** One case with its known fields only; steps are numbered as they stand. */
function caseOut(c, score) {
  const out = {};
  for (const k of CASE_FIELDS) if (c[k] !== undefined) out[k] = c[k];
  if (Array.isArray(c.steps)) out.steps = c.steps.map((s, i) => ({ step: i + 1, action: s.action, expected: s.expected }));
  // exportScores gives "3" or, when the case was edited after the review, "3 (before edit)".
  const m = /^([0-9.]+)( [(]before edit[)])?$/.exec(score == null ? '' : String(score));
  if (m) { out.reviewScore = Number(m[1]); out.reviewedBeforeEdit = !!m[2]; }
  return out;
}

/**
 * T21 The export object as text. The caller decides scope and masking (owner decisions 10 and 11); the
 * placeholder-to-value table of a masked run is never part of it.
 * @param {{testCases:object[], summary?:string, context?:any, scores?:Record<string, string>, review?:any,
 *          criteria?:{id:string, text:string}[]}} suite
 * @param {{masked:boolean, scope:string, model?:string, name?:string, generatedAt?:number|string, exportedAt?:Date}} meta
 */
export function testCasesToJson(suite, meta) {
  const cases = suite.testCases || [];
  const ctx = suite.context || {};
  const scores = suite.scores || {};
  const page = {};
  for (const [k, v] of [['path', ctx.path], ['title', ctx.pageTitle], ['heading', ctx.heading]]) if (v) page[k] = v;
  const time = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? undefined : d.toISOString(); };
  const data = {
    format: JSON_FORMAT,
    formatVersion: JSON_FORMAT_VERSION,
    exportedAt: (meta.exportedAt || new Date()).toISOString(),
    generatedAt: meta.generatedAt ? time(meta.generatedAt) : undefined,
    name: meta.name || undefined,
    model: meta.model || undefined,
    masked: !!meta.masked,
    scope: meta.scope,
    page: Object.keys(page).length ? page : undefined,
    summary: suite.summary || '',
    testCases: cases.map((c) => caseOut(c, scores[c.id])),
    acceptanceCriteria: (suite.criteria || []).length
      ? suite.criteria.map((a) => ({ id: a.id, text: a.text, coveredBy: cases.filter((c) => (c.acceptanceCriteria || []).includes(a.id)).map((c) => c.id) }))
      : undefined,
    review: suite.review || undefined,
  };
  return JSON.stringify(data, null, 2) + '\n';
}
