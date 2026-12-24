// T36 to T38 The bundled sample journey: open it as the current recording, test cases and scripts, and remove it again.
// It comes from the extension's own files (sample/journey.json), so no key, site access or connection is needed.
import { STORAGE_KEYS } from '../shared/constants.js';
import { SAMPLE_FILE, sampleProblem, sampleParts } from '../shared/sample.js';
import { getRecording, openRecording } from './recorder.js';
import { syncFromResults } from './history.js';
import { getLocal, setLocal, serial } from './store.js';

const KEYS = { recording: STORAGE_KEYS.recording, results: STORAGE_KEYS.results, automation: STORAGE_KEYS.automation };

async function busy(what) {
  const rec = await getRecording();
  if (rec && rec.active) return `Stop recording first, then ${what} the sample.`;
  const job = await getLocal(STORAGE_KEYS.job);
  return job && ['running', 'queued'].includes(job.status) ? `Wait until the running job is done, or cancel it, then ${what} the sample.` : '';
}

/**
 * T36, T37 Open the sample. The panel has asked about unsaved work by now; the current test cases are saved in Run
 * history here, so they cannot be lost between two debounced writes.
 */
export async function openSample() {
  const why = await busy('open');
  if (why) return { ok: false, error: why };
  let s;
  try { s = await (await fetch(chrome.runtime.getURL(SAMPLE_FILE))).json(); } catch { s = null; }
  const problem = sampleProblem(s);
  if (problem) return { ok: false, error: `The sample could not be opened: ${problem}` };
  await syncFromResults(await getLocal(STORAGE_KEYS.results));
  const res = await openRecording(s.recording, { sample: true });
  if (!res.ok) return res;
  await serial(async () => {
    await setLocal(STORAGE_KEYS.results, { ...s.results, sample: true });
    await setLocal(STORAGE_KEYS.automation, { ...s.automation, sample: true });
    await chrome.storage.local.remove(STORAGE_KEYS.resultsUndo);
  });
  return { ok: true, caseIds: s.automation.caseIds };
}

/** T37 Remove what still is the sample, and the undo that belongs to it. What the user made since stays. */
export async function removeSample() {
  const why = await busy('remove');
  if (why) return { ok: false, error: why };
  return serial(async () => {
    const parts = sampleParts(await chrome.storage.local.get(Object.values(KEYS)));
    const gone = parts.map((p) => KEYS[p]);
    if (parts.includes('recording')) gone.push(STORAGE_KEYS.recordingUndo);
    if (parts.includes('results')) gone.push(STORAGE_KEYS.resultsUndo);
    if (gone.length) await chrome.storage.local.remove(gone);
    return { ok: true, removed: parts };
  });
}
