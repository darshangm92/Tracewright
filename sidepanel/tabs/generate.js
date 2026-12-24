// Generate tab (section 5.2): model, temperature / reasoning effort, GEN-02 options, prompt mode, LLM-08 estimate,
// GEN-03 preview with section toggles, GEN-06 batches, GEN-11 budget check, GEN-12 live progress.
import {
  DEFAULT_MODELS, LANGUAGES, COVERAGE_TYPES, PRIORITIES, DETAIL_LEVELS, MAX_CASES_MIN, MAX_CASES_MAX, clampMaxCases, CUSTOM_PROMPT_MAX,
  ADVANCED_PROMPT_MAX,
} from '../../shared/constants.js';
import { buildGenerationRequest } from '../../background/generate-input.js';
import { isReasoningModel } from '../../background/llm/groq.js';
import { estimateCostText } from '../../background/llm/usage.js';
import { h, setChildren, field, checkbox, select, message, debounce, announce, confirmDialog, uid } from '../lib/ui.js';
import { state, saveSettings, jobRunning, modelIds, keyBlock, savedOptionLabel } from '../lib/store.js';
import { modelLabel } from '../../shared/local-model.js';
import { startModelJob } from '../lib/budget.js';
import { costComparison } from '../lib/cost-compare.js';
import { manualSection } from '../lib/manual.js';

export const id = 'generate';
export const label = 'Generate';

const els = {};
let lastError = '';
let actionKey = '';
let manual = null;

export function mount(container) {
  els.form = h('div');
  els.estimate = h('div', { class: 'card', 'aria-live': 'polite' });
  els.action = h('div', { class: 'next-step', role: 'group', 'aria-label': 'Generate test cases' }); // T46 the footer
  // T30 keyless mode.
  manual = manualSection({
    kind: 'testcases', job: 'generate',
    input: () => ({ settings: state.settings, recording: state.recording }),
    why: () => {
      if (!state.recording || !state.recording.events.length) return 'Record a flow first.';
      return state.settings.generation.priorities.length ? '' : 'Select at least one priority.';
    },
  });
  setChildren(container, els.form, els.estimate, h('div', { class: 'card' }, manual.el), els.action);
  renderForm();
  renderDynamic();
}

let formKey = '';
export function update(changed) {
  // LLM-13: a saved or removed key, or another provider's model list, changes the model list too.
  if (changed.has('modelCache') || changed.has('localModelCache') || changed.has('providerModelCache') || changed.has('keyStatus') || changed.has('settings')) {
    const s = state.settings;
    const key = JSON.stringify([s.model, modelIds(), s.generation.promptMode]);
    if (key !== formKey) renderForm();
  }
  renderDynamic();
}

export function shown() {
  renderDynamic();
}

/** LLM-02 / LLM-10 / LLM-13 the Groq models (or the defaults, with their labels), other providers' models, then local models. */
function modelOptions() {
  const defaults = new Map(DEFAULT_MODELS.map((m) => [m.id, m.label]));
  const list = modelIds().map((id) => ({ value: id, label: state.modelCache && state.modelCache.models && state.modelCache.models.length ? modelLabel(id) : defaults.get(id) || modelLabel(id) }));
  // Decision 65.4 rule 6: a saved selection that cannot run is shown as unavailable; Generate explains and waits.
  if (!list.some((o) => o.value === state.settings.model)) list.unshift({ value: state.settings.model, label: savedOptionLabel(state.settings.model) });
  return list;
}

const saveGen = (patch) => saveSettings({ generation: patch });

function renderForm() {
  const s = state.settings;
  const g = s.generation;
  formKey = JSON.stringify([s.model, modelIds(), g.promptMode]);

  const model = select(modelOptions(), s.model, (v) => saveSettings({ model: v }));
  const temp = h('input', {
    type: 'number', min: '0', max: '2', step: '0.1', value: String(s.temperature),
    on: { change: (e) => { const v = Math.min(2, Math.max(0, Number(e.target.value) || 0)); e.target.value = String(v); saveSettings({ temperature: v }); } },
  });
  const effort = select(['low', 'medium', 'high'], s.reasoningEffort, (v) => saveSettings({ reasoningEffort: v }));
  const lang = select(LANGUAGES, g.language, (v) => saveGen({ language: v }));
  const maxCases = h('input', {
    type: 'number', min: String(MAX_CASES_MIN), max: String(MAX_CASES_MAX), step: '1', value: String(clampMaxCases(g.maxCases)),
    on: { change: (e) => { const v = clampMaxCases(e.target.value); e.target.value = String(v); saveGen({ maxCases: v }); } },
  });

  const coverage = new Set(g.coverage);
  const coverageBox = h('fieldset', {}, h('legend', { text: 'Coverage types' }),
    h('div', { class: 'grid-2' }, COVERAGE_TYPES.map((t) => checkbox(t, coverage.has(t), (on) => {
      if (on) coverage.add(t); else coverage.delete(t);
      saveGen({ coverage: COVERAGE_TYPES.filter((x) => coverage.has(x)) });
    }))));

  const prios = new Set(g.priorities);
  const prioBox = h('fieldset', {}, h('legend', { text: 'Priorities (at least one)' }),
    h('div', { class: 'row' }, PRIORITIES.map((p) => checkbox(p, prios.has(p), (on) => {
      if (on) prios.add(p); else prios.delete(p);
      saveGen({ priorities: PRIORITIES.filter((x) => prios.has(x)) });
    }))));

  const detailName = 'detail-level';
  const detailBox = h('fieldset', {}, h('legend', { text: 'Detail level' }),
    h('div', { class: 'row' }, DETAIL_LEVELS.map((d) => h('label', { class: 'check' },
      h('input', { type: 'radio', name: detailName, value: d, checked: g.detail === d, on: { change: () => saveGen({ detail: d }) } }), d))));

  const modeBox = h('fieldset', {}, h('legend', { text: 'Prompt mode' }),
    h('div', { class: 'radio-col' }, PROMPT_MODES.map((m) => h('label', { class: 'check' },
      h('input', { type: 'radio', name: 'prompt-mode', value: m.value, checked: g.promptMode === m.value, on: { change: () => changeMode(m.value) } }),
      m.label))));

  let custom = null;
  if (g.promptMode === 'custom') {
    const counter = h('span', { class: 'hint', text: `${g.customPrompt.length} / ${CUSTOM_PROMPT_MAX}` });
    const save = debounce((v) => saveGen({ customPrompt: v }), 400);
    const ta = h('textarea', {
      maxlength: String(CUSTOM_PROMPT_MAX), rows: '5', value: g.customPrompt,
      on: { input: (e) => { counter.textContent = `${e.target.value.length} / ${CUSTOM_PROMPT_MAX}`; save(e.target.value); } },
    });
    custom = h('div', {}, field('Team instructions', ta, 'Added to the built-in prompt. The hard rules and output format still apply.'), counter);
  } else if (g.promptMode === 'advanced') {
    custom = advancedEditor(g);
  }

  setChildren(els.form,
    h('div', { class: 'card' },
      h('h2', { text: 'Model' }),
      field('Model', model, state.modelCache ? `Groq list refreshed ${new Date(state.modelCache.fetchedAt).toLocaleString()}.` : 'Default Groq list. Refresh it in Settings.',
        state.settings.local.enabled ? ['Order of the list', 'Local models (Ollama) are listed after the Groq models.'] : null),
      h('div', { class: 'grid-2' },
        field('Temperature (0 to 2)', temp),
        isReasoningModel(s.model) ? field('Reasoning effort', effort) : null)),
    h('div', { class: 'card' },
      h('h2', { text: 'Test cases' }),
      h('div', { class: 'grid-2' }, field('Language', lang), field(`Max cases (${MAX_CASES_MIN} to ${MAX_CASES_MAX})`, maxCases)),
      coverageBox, prioBox, detailBox, modeBox, custom));
}

const PROMPT_MODES = [
  { value: 'default', label: 'Default' },
  { value: 'custom', label: 'Custom (append to built-in)' },
  { value: 'advanced', label: 'Advanced: replace system prompt' },
];

const ADVANCED_WARNING = 'Advanced mode replaces the system prompt. The built-in hard rules (exact count, consecutive IDs, '
  + 'type and priority distribution), the output format and the example are no longer sent unless your text includes '
  + 'them. Responses that do not match the test case format are dropped. The prefilled text is a copy: it does not '
  + 'follow later changes to Max cases, coverage, priorities or language. Use "Reset to built-in" to refresh it.';

/** Owner decision 9: the built-in system prompt for the current settings and recording. */
function currentBuiltInSystem() {
  return buildGenerationRequest(state.settings, state.recording).builtInSystem;
}

/** Owner decision 9 / GEN-02 Switch prompt mode; Advanced needs an explicit confirmation. */
async function changeMode(mode) {
  const g = state.settings.generation;
  if (mode === g.promptMode) return;
  if (mode === 'advanced') {
    const ok = await confirmDialog('Replace the system prompt?', ADVANCED_WARNING, 'Use Advanced mode', true);
    if (!ok) { renderForm(); return; }
    const patch = { promptMode: 'advanced' };
    if (!String(g.systemPromptOverride || '').trim()) patch.systemPromptOverride = currentBuiltInSystem().slice(0, ADVANCED_PROMPT_MAX);
    await saveGen(patch);
    return;
  }
  await saveGen({ promptMode: mode });
}

/** Owner decision 9 Advanced editor: persistent warning, capped textarea, reset to the built-in prompt. */
function advancedEditor(g) {
  const text = String(g.systemPromptOverride || '');
  const counter = h('span', { class: 'hint', text: `${text.length} / ${ADVANCED_PROMPT_MAX}` });
  const save = debounce((v) => saveGen({ systemPromptOverride: v }), 400);
  const ta = h('textarea', {
    maxlength: String(ADVANCED_PROMPT_MAX), rows: '12', value: text, spellcheck: 'false',
    on: { input: (e) => { counter.textContent = `${e.target.value.length} / ${ADVANCED_PROMPT_MAX}`; save(e.target.value); } },
  });
  const reset = h('button', {
    type: 'button', class: 'btn', icon: 'undo', text: 'Reset to built-in',
    on: {
      click: async () => {
        const ok = await confirmDialog('Reset the system prompt?', 'Your edits to the system prompt are replaced by the built-in prompt for the current settings.', 'Reset');
        if (!ok) return;
        const v = currentBuiltInSystem().slice(0, ADVANCED_PROMPT_MAX);
        ta.value = v;
        counter.textContent = `${v.length} / ${ADVANCED_PROMPT_MAX}`;
        await saveGen({ systemPromptOverride: v });
        announce('System prompt reset to the built-in prompt.');
      },
    },
  });
  return h('div', {},
    message('warning', ADVANCED_WARNING),
    field('System prompt (replaces the built-in prompt)', ta, 'Sent as the system message. The user message (context, steps, snapshot, packs) is unchanged.'),
    h('div', { class: 'row spread' }, counter, reset));
}

/** Why Generate is disabled, or '' when it can run. */
function blocker() {
  const r = state.recording;
  const key = keyBlock([state.settings.model]);
  if (key) return key;
  if (!r || !r.events.length) return 'Record a flow first.';
  if (jobRunning()) return 'A job is running. Wait for it or cancel it.';
  if (!state.settings.generation.priorities.length) return 'Select at least one priority.';
  return '';
}

function renderDynamic() {
  if (!els.estimate) return;
  if (manual) manual.update();
  const r = state.recording;
  const s = state.settings;
  let summary = '';
  if (r && r.events.length) {
    let req;
    try { req = buildGenerationRequest(s, r); } catch (e) { req = null; }
    if (req) {
      const est = req.estimate;
      const costText = estimateCostText(est);
      const nb = req.batches.length;
      summary = `${req.options.maxCases} ${req.options.maxCases === 1 ? 'case' : 'cases'} · ~${(est.inputTokens + est.outputTokens).toLocaleString()} tokens · ${costText}`;
      setChildren(els.estimate,
        h('h2', { text: 'Estimate' }),
        nb > 1 ? h('p', { class: 'hint', text: `${req.options.maxCases} cases in ${nb} batches (${req.batches.map((b) => b.count).join(' + ')}), sent one after the other. The estimate covers all batches.` }) : null,
        h('div', { class: 'stat-row' },
          h('span', {}, 'Input ', h('strong', { text: `~${est.inputTokens.toLocaleString()}` }), ' tokens'),
          h('span', {}, 'Output ', h('strong', { text: `~${est.outputTokens.toLocaleString()}` }), ' tokens'),
          h('span', {}, 'Cost ', h('strong', { text: costText }))),
        // T24: one entry per batch, because each batch is a call.
        costComparison({ where: 'estimate', calls: req.batches.map((b) => b.estimate), model: s.model, costUsd: est.costUsd }),
        h('p', { class: 'hint', text: `${req.options.maxCases} cases: ${Object.entries(req.distribution.byType).map(([t, n]) => `${n} ${t}`).join(', ')}. ${req.maskedValues ? `${req.maskedValues} value(s) masked before sending.` : ''}${req.systemReplaced ? ' System prompt replaced (Advanced mode).' : ''}${req.loginStepsRemoved ? ` ${req.loginStepsRemoved} recorded login step(s) will not be sent; every case starts authenticated.` : ''}${req.criteria.length ? ` ${req.criteria.length} acceptance criteria.` : ''}` }),
        est.tpmWarning ? message('warning', `This request (~${(est.inputTokens + est.outputTokens).toLocaleString()} tokens) is above your tokens-per-minute limit for this model (${est.tpmLimit.toLocaleString()}). Lower Max cases or pick another model.`) : null,
        req.excludedEvents ? message('warning', `${req.excludedEvents} steps are over the 300-step limit and will not be sent.`) : null);
    }
  } else {
    setChildren(els.estimate);
  }

  const why = blocker();
  const job = state.job;
  const live = job && job.kind === 'generate' && jobRunning() ? job.progress : '';
  const key = JSON.stringify([why, jobRunning(), lastError, job && job.kind, job && job.status, job && job.error, live, summary]);
  if (key === actionKey) return;
  actionKey = key;
  setChildren(els.action,
    // GEN-12 live progress: characters received and cases seen so far, per batch.
    live ? h('p', { class: 'hint', role: 'status', id: 'generate-progress', text: live }) : null,
    lastError ? message('error', lastError) : null,
    job && job.kind === 'generate' && job.mode !== 'pasted' && job.status === 'failed' ? message('error', job.error || 'Generation failed.') : null,
    job && job.kind === 'generate' && job.status === 'cancelled' ? message('info', 'Generation cancelled.') : null,
    h('p', { class: 'next-summary', id: 'generate-why', text: why || summary }),
    h('button', {
      type: 'button', class: 'btn btn-primary', id: 'generate-btn', icon: 'generate', text: jobRunning() ? 'Generating…' : 'Generate test cases', 'aria-busy': live ? 'true' : null,
      disabled: !!why, 'aria-describedby': 'generate-why', on: { click: generate },
    }),
    h('button', { type: 'button', class: 'btn', icon: 'eye', text: 'Preview', 'aria-label': 'Preview what will be sent', title: 'Preview what will be sent', disabled: !r || !r.events.length, on: { click: () => openPreview(false) } }));
}

/** GEN-03 The preview opens by itself the first time, then on demand. */
async function generate() {
  if (!state.settings.generation.previewSeen) { openPreview(true); return; }
  await send();
}

/** GEN-11 budget check, then start the job. */
async function send() {
  lastError = '';
  let req;
  try { req = buildGenerationRequest(state.settings, state.recording); } catch (e) { lastError = String(e && e.message); renderDynamic(); return; }
  const n = req.options.maxCases;
  const res = await startModelJob('generate', {}, req.estimate, `Generate ${n} test case${n === 1 ? '' : 's'}${req.batches.length > 1 ? ` in ${req.batches.length} batches` : ''} with ${state.settings.model}`);
  if (!res.ok) lastError = res.error || 'Generation could not start.';
  else announce('Generation started.');
  actionKey = '';
  renderDynamic();
}

const SECTION_LABELS = [
  ['snapshot', 'Page snapshot'],
  ['packs', 'Prompt packs'],
  // REC-10; owner decision 39: screenshots are never sent, so there is no screenshots toggle.
  ['errors', 'Errors from the session'],
];

/**
 * GEN-03 "Preview what will be sent": the exact system and user messages after masking, per batch, with the token
 * and cost estimate and per-section toggles. Screenshots and errors arrive with REC-09 / REC-10 (Phase 5).
 * @param {boolean} thenSend opened by Generate: the dialog's primary button starts the run
 */
function openPreview(thenSend) {
  if (!state.settings.generation.previewSeen) saveSettings({ generation: { previewSeen: true } });
  const titleId = uid('dlg');
  let batch = 0;
  const body = h('div');
  const dlg = h('dialog', { 'aria-labelledby': titleId, class: 'preview-dialog' },
    h('h2', { id: titleId, text: 'Preview what will be sent' }),
    body,
    h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'btn', text: 'Close', on: { click: () => close() } }),
      h('button', { type: 'button', class: 'btn btn-primary', icon: 'generate', text: 'Generate', disabled: !!blocker(), on: { click: async () => { close(); await send(); } } })));
  function close() { dlg.close(); dlg.remove(); }
  dlg.addEventListener('cancel', () => dlg.remove());

  const draw = () => {
    let req;
    try { req = buildGenerationRequest(state.settings, state.recording, { batchIndex: batch }); } catch (e) {
      setChildren(body, message('error', `The prompt could not be built: ${e && e.message}`));
      return;
    }
    const sections = req.sections;
    const toggles = h('fieldset', {}, h('legend', { text: 'Sections to send' }),
      SECTION_LABELS.map(([k, labelText]) => checkbox(labelText, sections[k], async (on) => {
        await saveSettings({ generation: { sections: { ...sections, [k]: on } } });
        draw();
        announce(`${labelText} ${on ? 'included' : 'removed'}.`);
      })));
    const be = req.batchEstimate;
    const est = req.estimate;
    const cost = estimateCostText;
    const picker = req.batches.length > 1
      ? field('Batch', select(req.batches.map((b) => ({ value: String(b.index), label: `Batch ${b.index + 1} of ${req.batches.length}: ${b.count} cases (TC-${String(b.firstId).padStart(3, '0')} on)` })), String(batch), (v) => { batch = Number(v); draw(); }))
      : null;
    const pre = (labelText, text) => {
      const id = uid('pre');
      return h('div', { class: 'code-block' }, h('div', { class: 'code-bar' }, h('span', { id, text: labelText })),
        h('pre', { class: 'code preview-text', tabindex: '0', role: 'region', 'aria-labelledby': id, text }));
    };
    setChildren(body,
      h('p', { class: 'hint', text: 'This is exactly what the model receives, after masking. Values such as <EMAIL_1> are restored only on this computer.' }),
      toggles,
      picker,
      h('div', { class: 'stat-row' },
        h('span', {}, 'This call ', h('strong', { text: `~${be.inputTokens.toLocaleString()} in / ~${be.outputTokens.toLocaleString()} out` }), ', ', cost(be)),
        req.batches.length > 1 ? h('span', {}, 'All batches ', h('strong', { text: `~${est.inputTokens.toLocaleString()} in / ~${est.outputTokens.toLocaleString()} out` }), ', ', cost(est)) : null),
      batch > 0 ? message('info', 'When this batch is sent, the titles generated by the earlier batches are added under "Cases that already exist".') : null,
      pre('System message', req.system),
      pre('User message', req.user));
  };
  draw();
  document.body.appendChild(dlg);
  dlg.showModal();
  if (thenSend) announce('Preview of what will be sent. Review it, then choose Generate.');
}
