// Keyless mode in the panel (T2, T30 to T34): "Without an API key" on Generate and Automation. Copy one masked prompt,
// paste it into your own AI tool, paste the answer back. Nothing is sent from here.
import { STORAGE_KEYS } from '../../shared/constants.js';
import { manualSnapshot, manualRequest } from '../../background/manual-input.js';
import { h, setChildren, field, message, announce, copyText, uid } from './ui.js';
import { state, setLocal, startJob, jobRunning, localReady, anyKeySaved } from './store.js';

/** T31 What masking does and does not do, in plain words. */
export const MANUAL_WARNING = 'Paste this only into an AI tool that your company allows for this data. Password-like fields, '
  + 'emails, phone numbers, card and account numbers and tokens are replaced. Names, companies, amounts and other text you '
  + 'typed stay readable.';

/** T34 Is a copied prompt waiting for its answer? */
export function promptCopied() {
  return Object.keys(state.manual || {}).length > 0;
}

/** T33 The model of a run, for display. A pasted answer came from a tool we do not know; the sample's is known (T38). */
export function runModelText(run) {
  if (run && run.sample && run.answeredBy) return `${run.answeredBy} (sample)`;
  return run && run.source === 'pasted' ? 'your AI tool (pasted answer)' : (run && run.model) || '';
}

/** T33 The cost of a run, or null when it is shown as usual: a pasted answer cost nothing through Tracewright. */
export function pastedCostText(run) {
  return run && run.source === 'pasted' && !(run.calls || []).length ? 'none from Tracewright' : null;
}

/**
 * The section of one tab. It is built once, so a pasted answer is never lost when something else changes.
 * @param {{kind:'testcases'|'automation', job:string, input:()=>any, why:()=>string}} o `job`: the job that reads the
 *   answer; `input`: what the snapshot is made from; `why`: why no prompt can be made now, or ''
 * @returns {{el:HTMLElement, update:()=>void}}
 */
export function manualSection(o) {
  const what = o.kind === 'automation' ? 'scripts' : 'test cases';
  let touched = false;
  let started = false;
  let startError = '';
  const whyId = uid('why');
  const copyBtn = h('button', { type: 'button', class: 'btn', icon: 'copy', text: 'Preview and copy the prompt', 'aria-describedby': whyId, on: { click: () => openCopy(o) } });
  const why = h('p', { class: 'hint', id: whyId });
  const waiting = h('div');
  const answer = h('textarea', { rows: 6, spellcheck: 'false', class: 'reference', placeholder: '{ "summary": … }', on: { input: () => update() } });
  if (o.kind === 'automation') answer.placeholder = '{ "files": … }';
  const useBtn = h('button', { type: 'button', class: 'btn', icon: 'check', text: 'Use this answer', on: { click: use } });
  const status = h('div');
  const el = h('details', { class: 'tool manual', id: `manual-${o.kind}` },
    h('summary', {}, h('h3', { text: 'Without an API key' }), h('span', { class: 'hint', text: 'use your own AI tool' })),
    message('warning', MANUAL_WARNING),
    h('p', { class: 'step-title', text: `1. Copy the prompt for the ${what} and paste it into your AI tool.` }),
    copyBtn, why, waiting,
    h('p', { class: 'step-title', text: '2. Copy the code block it answers with and paste it here.' }),
    field('Answer of your AI tool', answer),
    useBtn, status);
  el.querySelector('summary').addEventListener('click', () => { touched = true; });

  async function use() {
    startError = '';
    started = true;
    const res = await startJob(o.job, { mode: 'pasted', text: answer.value });
    if (!res.ok) startError = res.error || 'The answer could not be read.';
    else announce('Checking the pasted answer.');
    update();
  }

  let seen = '';
  function update() {
    if (!touched) el.open = !anyKeySaved() && !localReady();
    const reason = o.why();
    copyBtn.disabled = !!reason;
    why.textContent = reason;
    const snap = (state.manual || {})[o.kind];
    const job = state.job && state.job.kind === o.job && state.job.mode === 'pasted' ? state.job : null;
    // The answer is stored: the box is free for the next one.
    if (started && job && job.status === 'done') { started = false; answer.value = ''; }
    useBtn.disabled = !snap || !answer.value.trim() || jobRunning();
    const key = JSON.stringify([snap && snap.at, startError, job && [job.id, job.status, job.error]]);
    if (key === seen) return;
    seen = key;
    setChildren(waiting, snap ? h('p', { class: 'hint', role: 'status', text: `Prompt copied at ${new Date(snap.at).toLocaleTimeString()}. The answer is checked against the steps and options it was made from.` }) : null);
    setChildren(status,
      startError ? message('error', startError) : null,
      job && job.status === 'failed' ? message('error', job.error || 'The answer could not be read.') : null);
  }
  update();
  return { el, update };
}

/** T31 The exact text, the warning beside it, and Copy. The snapshot is stored only when the text was copied. */
function openCopy(o) {
  const titleId = uid('dlg');
  const textId = uid('pre');
  let snap;
  let req;
  let problem = '';
  try {
    snap = manualSnapshot(o.kind, o.input());
    req = manualRequest(snap);
  } catch (e) { problem = `The prompt could not be built: ${e && e.message}`; }
  const copy = async () => {
    if (!await copyText(req.text, 'Prompt')) return;
    await setLocal(STORAGE_KEYS.manual, { ...(state.manual || {}), [o.kind]: { ...snap, at: Date.now() } });
    announce('Prompt copied. Paste it into your AI tool, then paste the answer here.');
    close();
  };
  const dlg = h('dialog', { 'aria-labelledby': titleId, class: 'preview-dialog' },
    h('h2', { id: titleId, text: 'Prompt to copy' }),
    message('warning', MANUAL_WARNING),
    problem ? message('error', problem) : [
      h('p', { class: 'hint', text: `${req.text.length.toLocaleString()} characters, about ${req.estimate.inputTokens.toLocaleString()} tokens. ${req.maskMap.length} value${req.maskMap.length === 1 ? '' : 's'} replaced by placeholders. Every value detector is on for this text, also those turned off in Settings.` }),
      req.excludedEvents ? message('warning', `${req.excludedEvents} steps are over the 300-step limit and are not in the text.`) : null,
      h('div', { class: 'code-block' }, h('div', { class: 'code-bar' }, h('span', { id: textId, text: 'Read it before you copy it' })),
        h('pre', { class: 'code preview-text', tabindex: '0', role: 'region', 'aria-labelledby': textId, text: req.text }))],
    h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'btn', text: 'Close', on: { click: () => close() } }),
      h('button', { type: 'button', class: 'btn btn-primary', icon: 'copy', text: 'Copy prompt', disabled: !!problem, on: { click: copy } })));
  function close() { dlg.close(); dlg.remove(); }
  dlg.addEventListener('cancel', () => dlg.remove());
  document.body.appendChild(dlg);
  dlg.showModal();
}
