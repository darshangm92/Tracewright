// Keyless mode in the worker (T32, T33): the stored snapshot of a copied prompt and the job input made from it.
import { STORAGE_KEYS } from '../shared/constants.js';
import { LlmError } from './llm/groq.js';
import { getLocal, setLocal, serial } from './store.js';
import { manualRequest, checkManualAnswer, pastedRun } from './manual-input.js';

/** T33 Everything a job needs to go on from a pasted answer instead of a model call. */
export async function openManual(kind, text) {
  const snap = ((await getLocal(STORAGE_KEYS.manual)) || {})[kind];
  if (!snap) throw new LlmError('manual_none', 'Copy the prompt first, then paste the answer it gave you.');
  const answer = checkManualAnswer(text);
  const req = manualRequest(snap);
  return { at: snap.at, settings: snap.settings, recording: snap.recording, results: snap.results, caseIds: snap.caseIds, req, run: pastedRun(req, answer) };
}

/** T32 The snapshot is deleted once its answer is stored; one copied in the meantime stays. */
export function closeManual(kind, at) {
  return serial(async () => {
    const all = { ...((await getLocal(STORAGE_KEYS.manual)) || {}) };
    if (!all[kind] || all[kind].at !== at) return;
    delete all[kind];
    await setLocal(STORAGE_KEYS.manual, all);
  });
}
