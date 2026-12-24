// Keyless mode (T2, T30 to T34): the request as one text to copy into the user's own AI tool, and the pasted answer in
// place of a model call. Pure: the panel builds the text it shows and copies, the worker builds the same request again
// from the snapshot, so the answer is checked against what was copied and not against what changed since.
import { MAX_CASES_MAX } from '../shared/constants.js';
import { masking } from '../shared/dual.js';
import { LlmError } from './llm/groq.js';
import { estimateTokens } from './llm/usage.js';
import { buildGenerationRequest } from './generate-input.js';
import { buildAutomationRequest } from './automate-input.js';

/** Longest pasted answer that is read. */
export const MANUAL_ANSWER_MAX = 1_000_000;

/** T31 The last lines of the copied text: a chat window changes text outside a code block (it drops <EMAIL_1>). */
export const MANUAL_TAIL = [
  '## How to send the answer',
  'Put the whole JSON object in one code block and write nothing else, so that it can be copied back unchanged. This replaces "no code fences" above.',
  'Keep placeholders such as <EMAIL_1> and <MASKED> exactly as they are written.',
].join('\n');

/**
 * T30 The settings of a keyless run: every value detector on, whatever Settings > Masking says; one request (no
 * batches); each case its own test (the data-driven fallback needs a second call).
 */
export function manualSettings(settings) {
  return {
    ...settings,
    masking: { ...settings.masking, detectors: masking.ALL_DETECTORS.slice() },
    generation: { ...settings.generation, batchSize: MAX_CASES_MAX },
    automation: { ...settings.automation, dataDriven: false },
  };
}

/**
 * T32 What has to be kept, on this computer only, until the answer is pasted: the inputs of the request.
 * @param {'testcases'|'automation'} kind
 * @param {{settings:any, recording:any, results?:any, caseIds?:string[]}} s
 */
export function manualSnapshot(kind, s, now = Date.now()) {
  const snap = { kind, at: now, settings: manualSettings(s.settings), recording: s.recording };
  if (kind !== 'automation') return snap;
  const r = s.results;
  const wanted = new Set(s.caseIds || []);
  return {
    ...snap,
    caseIds: [...wanted],
    results: { id: r.id, recordingId: r.recordingId, context: r.context, maskMap: r.maskMap, createdRecords: r.createdRecords, testCases: r.testCases.filter((c) => wanted.has(c.id)) },
  };
}

/** T30 / T31 The request of a snapshot, with `text`: the one masked message to copy. */
export function manualRequest(snap) {
  const req = snap.kind === 'automation'
    ? buildAutomationRequest(snap.settings, snap.recording, snap.results, snap.caseIds)
    : buildGenerationRequest(snap.settings, snap.recording);
  // The finished text goes through the masker once more, so nothing in the instructions can escape it either.
  const masker = masking.createMasker({ seed: req.maskMap });
  const text = masker.maskText(`${req.system}\n\n---\n\n${req.user}\n\n${MANUAL_TAIL}\n`);
  return { ...req, text, maskMap: masker.mapping() };
}

/** T33 Refuse a paste that cannot be an answer: nothing, the prompt itself (the likely slip: it is on the clipboard), or far too long. */
export function checkManualAnswer(text) {
  const s = String(text || '');
  if (!s.trim()) throw new LlmError('manual_empty', 'Paste the answer of your AI tool first.');
  if (s.length > MANUAL_ANSWER_MAX) throw new LlmError('manual_long', 'The pasted text is too long to be one answer. Copy only the code block with the answer.');
  // The heading of MANUAL_TAIL without its ##, which a chat window drops.
  if (s.includes('How to send the answer')) throw new LlmError('manual_prompt', 'The pasted text contains the prompt. Copy only the answer of your AI tool and paste that.');
  return s;
}

/** T33 The same place in a job as a model-call run: `call` returns the pasted answer, nothing is sent or counted. */
export function pastedRun(req, text) {
  return {
    call: async () => ({ text, truncated: false }),
    summary: () => ({
      usage: { inputTokens: estimateTokens(req.text), outputTokens: estimateTokens(text), reasoningTokens: 0, estimated: true },
      costUsd: 0, priceVerified: true, durationMs: 0, calls: [],
    }),
  };
}

/** T33 "Generate again, or pick another model" does not help here: say what to do with the pasted text. */
export function manualError(e) {
  if (!e || !['bad_json', 'no_cases', 'no_files'].includes(e.code)) return e;
  return new LlmError(e.code, `The pasted text could not be read as ${e.code === 'no_files' ? 'scripts' : 'an answer'}. Copy the whole code block, from the first { to the last }, and paste it again. If the answer stopped early, ask your AI tool to send the complete JSON again.`);
}
