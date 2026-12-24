// T36 to T38 The bundled sample journey: what the file holds and which parts of the current work are still the sample.
// Pure module, used by the worker, the panel and the tests.
import { unsavedChanges } from './workflow.js';

export const SAMPLE_FILE = 'sample/journey.json';
export const SAMPLE_FORMAT = 'tracewright-sample';
export const SAMPLE_VERSION = 1;

/** T36 Why a sample file cannot be opened, or ''. */
export function sampleProblem(s) {
  if (!s || typeof s !== 'object') return 'its file is missing or damaged. Reload the extension.';
  if (s.format !== SAMPLE_FORMAT || s.formatVersion !== SAMPLE_VERSION) return 'its file is of another version. Reload the extension.';
  const full = s.recording && (s.recording.events || []).length && s.results && (s.results.testCases || []).length && s.automation && (s.automation.files || []).length;
  return full ? '' : 'its file is not complete. Reload the extension.';
}

/** T37 The parts of the current work that still are the sample: 'recording', 'results', 'automation'. */
export function sampleParts(s) {
  return ['recording', 'results', 'automation'].filter((k) => s && s[k] && s[k].sample);
}

const NAMES = { recording: 'recording', results: 'test cases', automation: 'scripts' };

/** "a, b and c" */
export function listText(names) {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
}

/** T38 "recording, test cases and scripts". */
export const partsText = (parts) => listText(parts.map((p) => NAMES[p]));

/** Did the user change the open sample? (`changedAt` moves with every step edit, `changeLog` with every case edit.) */
function sampleEdits(s) {
  const out = [];
  if (s.recording && s.recording.sample && unsavedChanges(s.recording)) out.push('your changes to the sample recording');
  if (s.results && s.results.sample && (s.results.changeLog || []).length) out.push('your changes to the sample test cases');
  return out;
}

/** T37 What opening the sample would lose for good, for the question before it. Empty: nothing, so no question. */
export function lostByOpening(s) {
  const out = sampleEdits(s);
  const r = s.recording;
  if (r && !r.sample && unsavedChanges(r)) out.unshift(`the current recording with its unsaved changes (${r.events.length} step${r.events.length === 1 ? '' : 's'})`);
  if (s.automation && !s.automation.sample && (s.automation.files || []).length) out.push('the current scripts (Run history does not keep scripts)');
  return out;
}

/** T37 What removing the sample would lose for good. */
export const lostByRemoving = sampleEdits;
