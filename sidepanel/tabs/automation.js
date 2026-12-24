// Automation tab (section 5.2): framework, language, login strategy, value mode, reference script, Generate, output
// files with downloads, gaps, assumptions and deviations. AUTO-01, AUTO-02, AUTO-05, AUTO-07, AUTO-09, AUTO-10,
// EXP-12, owner decisions 13 and 16; AUTO-03 output structure, AUTO-04 data-driven (owner decision 32), AUTO-08
// locator verifier with Fix with AI (owner decision 33), GEN-11 budget check (decision 34). Phase 6 zip export of every
// file of a run (decision 48).
import { FRAMEWORKS, REFERENCE_MAX, REFERENCE_FILE_TYPES, AUTOMATION_WARN_CASES, LANGUAGE_INFO } from '../../shared/constants.js';
import { filesForMode, filesToMarkdown, scriptArchive, scriptZipName, rejectedLocatorLines, codeIssueLines, CODE_CHECK_TITLE } from '../../shared/automation.js';
import { executionReadiness, readinessText } from '../../shared/execution-readiness.js';
import { ENCODING_LABELS } from '../../shared/source-recovery.js';
import { zipFiles } from '../../shared/zip.js';
import { exportFilename } from '../../shared/exporters/filenames.js';
import { buildAutomationRequest, automationTarget, referenceKey } from '../../background/automate-input.js';
import { formatUsd, estimateCostText } from '../../background/llm/usage.js';
import { parseDataFile, rowsToCsv, rowsToJson } from '../../shared/data-file.js';
import { h, setChildren, field, select, message, emptyState, heading, help, infoTip, downloadText, downloadBlob, copyText, debounce, announce, uid, checkbox } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { codeParts } from '../../shared/highlight.js';
import { state, saveSettings, jobRunning, keyBlock } from '../lib/store.js';
import { startModelJob } from '../lib/budget.js';
import { manualSection, runModelText, pastedCostText } from '../lib/manual.js';
import { verifySection, verifyOnly, flaggedIds } from './automation/verify-view.js';
import { notFromRecording } from '../../shared/grounding.js';
import { locatorClassLines } from '../../shared/locator-classes.js';
import { masking } from '../../shared/dual.js';
import { pageName } from '../../shared/pom.js';

export const id = 'automation';
export const label = 'Automation';

const LOGIN_OPTIONS = [
  { value: 'session', label: 'Saved browser session from APP_STORAGE_STATE (works with SSO and MFA)' },
  { value: 'credentials', label: 'User name and password from APP_USERNAME, APP_PASSWORD' },
  { value: 'reference', label: "The reference script's own login" },
];
const STRUCTURE_OPTIONS = [
  { value: 'single', label: 'Single file' },
  { value: 'pom', label: 'Page objects: one class per page, plus one spec' },
];
const VALUE_OPTIONS = [
  { value: 'masked', label: 'Masked values (default)' },
  { value: 'original', label: 'Original values (local only)' },
];

const els = {};
let nav = null;
let formKey = '';
let actionKey = '';
let outputKey = '';
let lastError = '';
let manual = null;

export function mount(container, n) {
  nav = n;
  els.cases = h('div', { class: 'card', 'aria-live': 'polite' });
  els.form = h('div', { class: 'card' });
  els.reference = h('div', { class: 'card' });
  els.estimate = h('div', { class: 'card' });
  els.output = h('div');
  els.verify = h('div', { class: 'card', id: 'verify-section' });
  els.action = h('div', { class: 'next-step', role: 'group', 'aria-label': 'Generate scripts' }); // T46 the footer
  // T30 keyless mode.
  manual = manualSection({
    kind: 'automation', job: 'automate',
    input: () => ({ settings: state.settings, recording: state.recording, results: state.results, caseIds: selectedIds() }),
    why: () => {
      if (!state.results || !state.results.testCases || !state.results.testCases.length) return 'Generate test cases first.';
      return selectedIds().length ? '' : 'Select test cases on the Results tab first.';
    },
  });
  setChildren(container, els.cases, els.form, els.reference, els.estimate, h('div', { class: 'card' }, manual.el), els.output, els.verify, els.action);
  renderForm();
  renderDynamic();
}

export function update(changed) {
  if (changed.has('settings') && currentFormKey() !== formKey) renderForm();
  renderDynamic();
}

export function shown() {
  renderDynamic();
}

const auto = () => state.settings.automation;
const saveAuto = (patch) => saveSettings({ automation: patch });

function currentFormKey() {
  const t = automationTarget(state.settings);
  return JSON.stringify([t.framework, t.language, auto().loginStrategy, auto().valueMode, auto().structure, auto().dataDriven]);
}

/** AUTO-09 The selected cases that still exist in the results, in results order. */
function selectedIds() {
  const r = state.results;
  if (!r || !r.testCases) return [];
  const sel = new Set((state.panel && state.panel.selectedCases) || []);
  return r.testCases.filter((c) => sel.has(c.id)).map((c) => c.id);
}

function reference() {
  const t = automationTarget(state.settings);
  return String((auto().references || {})[referenceKey(t.framework, t.language)] || '');
}

/** AUTO-02 Save the reference for the current framework and language (the whole map: settings merge one level). */
function saveReference(text) {
  const t = automationTarget(state.settings);
  const refs = { ...(auto().references || {}) };
  if (text) refs[referenceKey(t.framework, t.language)] = text.slice(0, REFERENCE_MAX);
  else delete refs[referenceKey(t.framework, t.language)];
  return saveAuto({ references: refs });
}

function radios(name, legend, options, value, onChange, refs) {
  return h('fieldset', {}, h('legend', { text: legend }),
    h('div', { class: 'radio-col' }, options.map((o) => {
      const input = h('input', { type: 'radio', name, value: o.value, checked: value === o.value, on: { change: () => onChange(o.value) } });
      if (refs) refs[o.value] = input;
      return h('label', { class: 'check' }, input, o.label);
    })));
}

/** AUTO-01, AUTO-05, decision 16 controls and the AUTO-02 reference editor. */
function renderForm() {
  formKey = currentFormKey();
  const t = automationTarget(state.settings);
  const fwSelect = select(Object.entries(FRAMEWORKS).map(([v, f]) => ({ value: v, label: f.label })), t.framework, (v) => {
    const langs = FRAMEWORKS[v].languages;
    saveAuto({ framework: v, language: langs.includes(auto().language) ? auto().language : langs[0] });
  });
  const langSelect = select(FRAMEWORKS[t.framework].languages, t.language, (v) => saveAuto({ language: v }));
  els.loginInputs = {};
  els.loginHint = h('p', { class: 'hint', 'aria-live': 'polite' });
  setChildren(els.form,
    heading('Script', 'Style of the code', `Default style without a reference: ${FRAMEWORKS[t.framework].conventions[t.language]}`),
    h('div', { class: 'grid-2' }, field('Framework', fwSelect), field('Language', langSelect)),
    // AUTO-03 output structure; AUTO-04 data-driven (owner decision 32).
    radios('output-structure', 'Output structure', STRUCTURE_OPTIONS, auto().structure === 'pom' ? 'pom' : 'single', (v) => saveAuto({ structure: v })),
    h('div', { class: 'opt' },
      h('div', { class: 'opt-head' },
        checkbox('Data-driven: cases with the same steps share one test and a data file', !!auto().dataDriven, (v) => saveAuto({ dataDriven: v })),
        infoTip('How cases are combined', 'Only cases whose steps match are combined. Every value in the data file is checked against your recording and cases; if the check fails, the cases are written as separate tests instead.'))),
    radios('login-strategy', 'Login', LOGIN_OPTIONS, auto().loginStrategy, (v) => saveAuto({ loginStrategy: v }), els.loginInputs),
    h('p', { class: 'hint', text: 'It replaces the recorded login steps, which are never replayed.' }),
    els.loginHint,
    radios('value-mode', 'Generate scripts with', VALUE_OPTIONS, auto().valueMode, (v) => saveAuto({ valueMode: v })),
    help('Scripts are always generated from masked values.', 'What is restored', '"Original values" restores placeholders such as <EMAIL_1> on this computer only; <MASKED> values have no original and stay masked.'));
  renderReference(t);
}

function renderReference(t) {
  const text = reference();
  const counter = h('span', { class: 'hint', 'aria-live': 'polite', text: `${text.length.toLocaleString()} / ${REFERENCE_MAX.toLocaleString()}` });
  const err = h('div');
  const save = debounce((v) => saveReference(v), 400);
  const ta = h('textarea', {
    class: 'reference', rows: '8', maxlength: String(REFERENCE_MAX), value: text, spellcheck: 'false',
    on: { input: (e) => { counter.textContent = `${e.target.value.length.toLocaleString()} / ${REFERENCE_MAX.toLocaleString()}`; save(e.target.value); updateLoginAvailability(e.target.value); } },
  });
  const fileInput = h('input', {
    type: 'file', accept: REFERENCE_FILE_TYPES.join(','), hidden: true,
    on: {
      change: async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const content = (await file.text()).replace(/\r\n/g, '\n');
        if (content.length > REFERENCE_MAX) {
          setChildren(err, message('error', `${file.name} has ${content.length.toLocaleString()} characters. The limit is ${REFERENCE_MAX.toLocaleString()}. Shorten it to one representative test.`));
          return;
        }
        setChildren(err);
        ta.value = content;
        counter.textContent = `${content.length.toLocaleString()} / ${REFERENCE_MAX.toLocaleString()}`;
        await saveReference(content);
        updateLoginAvailability(content);
        announce(`Reference script loaded from ${file.name}.`);
      },
    },
  });
  setChildren(els.reference,
    h('h2', { text: 'Reference script' }),
    field(`Reference script for ${FRAMEWORKS[t.framework].label} ${t.language} (optional)`, ta,
      'Paste one representative test.',
      ['What the pasted test changes', 'It sets flow, structure and style. Locators, waits and assertions always follow the locator rules; every departure is listed under "Deviations from reference".']),
    h('div', { class: 'row spread' }, counter, h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', icon: 'upload', text: 'Load file', on: { click: () => fileInput.click() } }),
      h('button', { type: 'button', class: 'btn', icon: 'close', text: 'Clear reference', on: { click: async () => { ta.value = ''; counter.textContent = `0 / ${REFERENCE_MAX.toLocaleString()}`; await saveReference(''); updateLoginAvailability(''); announce('Reference script cleared.'); } } }))),
    fileInput,
    err);
  updateLoginAvailability(text);
}

/**
 * AUTO-05 "The reference script's own login" needs a reference script for this framework and language. The stored
 * choice is kept (references are per language); without a reference the prompt uses the saved session.
 */
function updateLoginAvailability(text) {
  const input = els.loginInputs && els.loginInputs.reference;
  if (!input) return;
  const has = !!String(text || '').trim();
  input.disabled = !has && !input.checked;
  els.loginHint.textContent = !has && auto().loginStrategy === 'reference'
    ? 'No reference script for this language: a saved browser session (APP_STORAGE_STATE) is used instead.'
    : (has ? '' : "The reference script's own login needs a reference script.");
}

/** Why Generate is disabled, or '' when it can run. */
function blocker(ids) {
  const key = keyBlock([state.settings.model]);
  if (key) return key;
  if (!state.results || !state.results.testCases || !state.results.testCases.length) return 'Generate test cases first.';
  if (!ids.length) return 'Select test cases on the Results tab first.';
  if (jobRunning()) return 'A job is running. Wait for it or cancel it.';
  return '';
}

function renderDynamic() {
  if (!els.cases) return;
  const ids = selectedIds();
  renderCases(ids);
  renderAction(ids);
  if (manual) manual.update();
  renderOutput();
  verifySection(els.verify);
}

/** AUTO-09 Selected cases, with the warning above 5. */
let casesKey = '';
function renderCases(ids) {
  const key = ids.join(',');
  if (key === casesKey && els.cases.childNodes.length) return;
  casesKey = key;
  setChildren(els.cases,
    h('h2', { text: 'Test cases' }),
    ids.length
      ? h('p', {}, `${ids.length} case${ids.length === 1 ? '' : 's'} selected on the Results tab: `, h('span', { class: 'mono', text: ids.join(', ') }))
      : h('p', { class: 'hint', text: 'No cases selected. Select the cases to automate on the Results tab.' }),
    ids.length > AUTOMATION_WARN_CASES
      ? message('warning', `${ids.length} cases selected. Smaller batches give more complete scripts: select ${AUTOMATION_WARN_CASES} or fewer.`)
      : null,
    h('button', { type: 'button', class: 'btn', icon: 'check', text: 'Choose cases', 'aria-label': 'Choose cases: go to Results', title: 'Go to Results', on: { click: () => nav.select('results', true) } }));
}

function renderAction(ids) {
  const why = blocker(ids);
  let req = null;
  if (!why || why.startsWith('A job')) {
    try { req = buildAutomationRequest(state.settings, state.recording, state.results, ids); } catch { req = null; }
  }
  const job = state.job;
  const key = JSON.stringify([why, jobRunning(), lastError, job && job.kind, job && job.status, job && job.error, req && req.estimate, req && req.loginStepsRemoved, req && req.recordingMismatch]);
  if (key === actionKey) return;
  actionKey = key;
  const t = automationTarget(state.settings);
  const est = req && req.estimate;
  const costText = estimateCostText(est);
  setChildren(els.estimate,
    est ? h('h2', { text: 'Estimate' }) : null,
    est ? h('div', { class: 'stat-row' },
      h('span', {}, 'Input ', h('strong', { text: `~${est.inputTokens.toLocaleString()}` }), ' tokens'),
      h('span', {}, 'Output ', h('strong', { text: `~${est.outputTokens.toLocaleString()}` }), ' tokens'),
      h('span', {}, 'Cost ', h('strong', { text: costText }))) : null,
    est && est.tpmWarning ? message('warning', `This request (~${(est.inputTokens + est.outputTokens).toLocaleString()} tokens) is above your tokens-per-minute limit for this model (${est.tpmLimit.toLocaleString()}). Select fewer cases or pick another model.`) : null,
    req && req.loginStepsRemoved ? h('p', { class: 'hint', text: `${req.loginStepsRemoved} recorded login step(s) will not be sent; the login strategy replaces them.` }) : null,
    req && req.recordingMismatch ? message('warning', 'The test cases were generated from a different recording than the current one. Locators come from the current recording.') : null);
  const busy = jobRunning() && !!job && job.kind === 'automate';
  setChildren(els.action,
    lastError ? message('error', lastError) : null,
    job && job.kind === 'automate' && job.mode !== 'pasted' && job.status === 'failed' ? message('error', job.error || 'Script generation failed.') : null,
    job && job.kind === 'automate' && job.status === 'cancelled' ? message('info', 'Script generation cancelled.') : null,
    h('p', { class: 'next-summary', id: 'automate-why', text: why || (est ? `${ids.length} ${ids.length === 1 ? 'case' : 'cases'} · ~${(est.inputTokens + est.outputTokens).toLocaleString()} tokens · ${costText}` : '') }),
    h('button', {
      type: 'button', class: 'btn btn-primary', id: 'automate-btn', icon: 'automation', disabled: !!why, 'aria-describedby': 'automate-why', 'aria-busy': busy ? 'true' : null,
      text: busy ? 'Generating…' : `Generate ${FRAMEWORKS[t.framework].label} ${t.language}`,
      on: { click: () => generate(ids, false) },
    }));
}

async function generate(ids, continueRun) {
  lastError = '';
  let req;
  try { req = buildAutomationRequest(state.settings, state.recording, state.results, ids); } catch (e) { lastError = String(e && e.message); actionKey = ''; renderDynamic(); return; }
  const t = automationTarget(state.settings);
  // GEN-11 / decision 34: checked against the caps before the job starts.
  const res = await startModelJob('automate', { caseIds: ids, continueRun }, req.estimate, `Generate ${FRAMEWORKS[t.framework].label} ${t.language} for ${ids.length} case${ids.length === 1 ? '' : 's'} with ${state.settings.model}`);
  if (!res.ok) lastError = res.error || 'Script generation could not start.';
  else announce('Script generation started.');
  actionKey = '';
  renderDynamic();
}

function objectOrPage(run) {
  return pageName(run.context) || 'page';
}

/** AUTO-07 / AUTO-10 / decision 13 / decision 16 The generated files, downloads, gaps, assumptions, deviations. */
function renderOutput() {
  const run = state.automation;
  const mode = auto().valueMode;
  const key = JSON.stringify([run && run.id, run && run.files && run.files.map((f) => f.content.length), run && run.continuations, mode, jobRunning(), run && run.grounding && [run.grounding.ungrounded, run.grounding.fixed], run && run.verification && run.verification.at]);
  if (key === outputKey) return;
  outputKey = key;
  if (!run || !run.files) {
    setChildren(els.output, h('div', { class: 'card' }, emptyState('No scripts yet', 'Select cases on the Results tab, then generate scripts here.')));
    return;
  }
  const files = filesForMode(run, mode);
  const u = run.usage || {};
  const t = automationTarget(state.settings);
  const fence = LANGUAGE_INFO[run.language] ? LANGUAGE_INFO[run.language].fence : '';
  const mdName = exportFilename('automation', objectOrPage(run), 'md');
  const mdText = () => filesToMarkdown(run, files);
  setChildren(els.output, h('div', { class: 'card' },
    h('h2', { text: `${run.frameworkLabel || run.framework} ${run.language}: ${files.length} file${files.length === 1 ? '' : 's'}` }),
    h('div', { class: 'stat-row' },
      h('span', {}, 'Cases ', h('strong', { text: (run.caseIds || []).join(', ') })),
      h('span', {}, 'Model ', h('strong', { text: runModelText(run) })),
      h('span', {}, 'Tokens ', h('strong', { text: `${(u.inputTokens || 0).toLocaleString()} in / ${(u.outputTokens || 0).toLocaleString()} out${u.estimated ? ' (estimated)' : ''}` })),
      h('span', {}, 'Cost ', h('strong', { text: pastedCostText(run) || `${formatUsd(run.costUsd)}${run.costUsd != null && !run.priceVerified ? ' (check pricing)' : ''}` }))),
    run.framework !== t.framework || run.language !== t.language
      ? message('info', `These scripts are ${run.frameworkLabel || run.framework} ${run.language}. Generate again for ${FRAMEWORKS[t.framework].label} ${t.language}.`) : null,
    mode === 'original' && run.maskMap && run.maskMap.length ? message('info', 'Showing original values. They exist only on this computer; the model saw placeholders.') : null,
    validationSection(run),
    run.warnings && run.warnings.length ? message('warning', 'Notes on this run', run.warnings) : null,
    run.missingCases && run.missingCases.length ? h('div', {},
      message('warning', `No script for ${run.missingCases.join(', ')}.${run.truncated ? ' The answer was cut off at the output limit.' : ''}`),
      h('button', { type: 'button', class: 'btn', icon: 'generate', disabled: jobRunning(), text: `Generate the remaining cases (${run.missingCases.length})`, on: { click: () => generate(run.missingCases, true) } })) : null,
    run.issues && run.issues.length ? message('warning', CODE_CHECK_TITLE, codeIssueLines(run)) : null,
    groundingSection(run, mode),
    classSection(run),
    h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { type: 'button', class: 'btn', icon: 'download', text: 'Download all as .zip', on: { click: () => downloadZip(run, files, mode) } }),
      h('button', { type: 'button', class: 'btn', icon: 'download', text: 'All files as .md', on: { click: () => downloadText(mdName, mdText(), 'text/markdown') } }),
      h('button', { type: 'button', class: 'btn', icon: 'copy', text: 'Copy all as Markdown', on: { click: () => copyText(mdText(), 'Markdown') } }))),
    pagesSection(run),
    dataSection(run),
    files.map((f) => fileCard(f, fence, run.language)),
    listSection('Gaps', run.gaps, 'Nothing reported. Every gap is also a TODO comment in the code.'),
    listSection('Gaps in the recording', run.recordingGaps),
    listSection('Assumptions', run.assumptions),
    run.followsReference || (run.deviations && run.deviations.length) ? listSection('Deviations from reference', run.deviations, 'None reported.') : null);
}

/**
 * GRD-02 / owner decision 72 "Grounding: n of m locators from the recording", what is not from the recording (each
 * is also a gap with a TODO in the code), and a button that runs the verifier on just those locators. Runs made
 * before GRD-02 have no grounding result and show nothing.
 */
function groundingSection(run, mode) {
  const g = run.grounding;
  if (!g) return null;
  // Decision 81: nothing checked is "not measured", never "0 of 0" shown as a pass.
  if (!g.total) {
    const r = run.locatorReport;
    const why = r && r.generated ? `all ${r.generated} structured locator${r.generated === 1 ? '' : 's'} in the answer were malformed (see the notes above)` : 'the answer lists no structured locators';
    const urls = notFromRecording(run).filter((l) => l.startsWith('URL '));
    return message('warning', `Grounding: not measured: ${why}. Check the locators in the code yourself before you run the script.`, urls.length ? urls : undefined);
  }
  const from = g.grounded + g.derived;
  const head = `Grounding: ${from} of ${g.total} locator${g.total === 1 ? '' : 's'} from the recording${g.derived ? ` (${g.derived} built from recorded parts)` : ''}.`;
  const show = (t) => (mode === 'original' && run.maskMap && run.maskMap.length ? masking.unmaskText(t, run.maskMap) : t);
  const lines = notFromRecording(run).map(show);
  const open = lines.filter((l) => !/: fixed with AI and checked on the page\.$/.test(l));
  if (!open.length) return message('ok', head, lines.length ? lines : undefined);
  const ids = flaggedIds(run);
  return h('div', { class: 'sub', role: 'group', 'aria-label': 'Grounding' },
    message('warning', `${head} Not from the recording: each is a gap with a TODO in the code. Check it on your test site before you run the script.`, lines),
    ids.length ? h('button', {
      type: 'button',
      class: 'btn',
      icon: 'target',
      text: `Verify only these on the page (${ids.length})`,
      disabled: jobRunning(),
      on: { click: () => verifyOnly(ids) },
    }) : null);
}

/** Owner decision 107: what kind of locators the answer lists, next to the official grounding line above it. */
function classSection(run) {
  const lines = locatorClassLines(run);
  if (!lines.length) return null;
  return h('details', { class: 'sub' }, h('summary', { text: 'Locators by class (diagnostic)' }), h('ul', {}, lines.map((x) => h('li', { text: x }))));
}

/**
 * Owner decisions 97 and 98: six statuses that do not stand in for each other, as words and not as colors only, then
 * what blocks the scripts and what is still open. The exports say the same.
 */
function validationSection(run) {
  const r = executionReadiness(run);
  const t = readinessText(r);
  return h('div', { class: 'sub', role: 'group', 'aria-label': 'Validation status' },
    h('h3', { text: 'Validation status' }),
    message(r.overall === 'blocked' ? 'error' : r.overall === 'accepted' ? 'ok' : 'warning', t.headline, t.blockers.length ? t.blockers : undefined),
    h('dl', { class: 'validation' }, r.stages.map((s) => [h('dt', { text: s.label }), h('dd', {}, h('span', { class: `tag status-${s.status}`, text: s.status }), ` ${s.detail}`)])),
    t.unresolved.length ? h('details', {}, h('summary', { text: `Still open (${t.unresolved.length})` }), h('ul', {}, t.unresolved.map((x) => h('li', { text: x })))) : null);
}

/**
 * Phase 6 zip export (decision 48) / AUTO-03 / AUTO-10 / EXP-07: every file of the run in one .zip, in the folders
 * the paths name, with the value mode applied (decision 16) and a README.txt with the gaps.
 */
function downloadZip(run, files, mode) {
  const date = new Date();
  const { entries } = scriptArchive(run, files, { valueMode: mode });
  downloadBlob(scriptZipName(run, date), new Blob([zipFiles(entries, { date })], { type: 'application/zip' }));
}

/** AUTO-03 The page classes code asked for, with the steps each owns. */
function pagesSection(run) {
  if (run.structure !== 'pom' || !run.pages || !run.pages.length) return null;
  return h('div', { class: 'card' }, h('h2', { text: 'Page classes' }),
    h('ul', {}, run.pages.map((p) => h('li', { text: `${p.className}: recorded steps ${p.steps.join(', ')}` }))),
    help('Each locator in a page class is marked NOT YET CONFIRMED.', 'How to confirm a locator', 'Add a dated CONFIRMED note after running it on your test site.'));
}

/** AUTO-04 / owner decision 32 What the data-driven checks found. */
function dataSection(run) {
  const c = run.dataCheck;
  if (!run.dataDriven || !c) return null;
  if (c.fellBack) return null; // the warning above says why
  const groups = (c.groups || []).map((g) => `${g.id}: ${g.caseIds.join(', ')}`);
  return h('div', { class: 'card' }, h('h2', { text: 'Data-driven checks' }),
    c.consolidated.length
      ? message('ok', `${c.rows} data row${c.rows === 1 ? '' : 's'} for ${c.consolidated.join(', ')}. Every row maps to its case, every value was found in your recording or cases, and expected results stay with their own row.`)
      : h('p', { class: 'hint', text: 'No cases were combined.' }),
    groups.length ? h('p', { class: 'hint', text: `Cases with the same steps: ${groups.join('; ')}.` }) : null);
}

/** T42 Show source code in a `code` element, with colors where the language is known. */
function paint(el, text, lang) {
  setChildren(el, codeParts(text, lang).map((p) => (p.kind ? h('span', { class: `tok-${p.kind}`, text: p.text }) : p.text)));
}

function fileCard(f, fence, language) {
  const ext = (f.name.match(/\.(json|csv)$/i) || [])[1];
  const lang = ext ? ext.toUpperCase() : language || 'Text';
  const codeId = uid('code');
  // AUTO-04 the data file as .csv (and .json for TypeScript and JavaScript). Owner decision 35: a test asset with
  // exact values, labeled as not protected for spreadsheet apps (no formula guard).
  let extra = null;
  let assetNote = null;
  if (f.role === 'data') {
    const d = parseDataFile(f.content, f.path);
    const base = f.name.replace(/\.(json|csv)$/i, '');
    assetNote = help('Not protected for spreadsheet apps: edit it in a code editor.', 'About the test data file', 'It is read by the generated test code. Values are kept exactly as in your cases, so a value starting with =, +, - or @ is data. Opening and saving it in a spreadsheet can change values.');
    if (!d.error && d.format === 'json') extra = h('button', { type: 'button', class: 'btn', icon: 'download', text: 'Download as .csv', 'aria-label': `Download ${f.name} as .csv`, on: { click: () => downloadText(`${base}.csv`, rowsToCsv(d.columns, d.rows), 'text/csv') } });
    if (!d.error && d.format === 'csv' && (language === 'TypeScript' || language === 'JavaScript')) extra = h('button', { type: 'button', class: 'btn', icon: 'download', text: 'Download as .json', 'aria-label': `Download ${f.name} as .json`, on: { click: () => downloadText(`${base}.json`, rowsToJson(d.rows), 'application/json') } });
  }
  const code = h('code');
  paint(code, f.content, lang);
  return h('section', { class: 'card file', 'aria-label': f.name },
    h('div', { class: 'file-head' },
      h('span', {}, h('span', { class: 'file-name', text: f.name }), h('span', { class: 'tag', text: f.role === 'data' ? 'test data' : f.role }),
        f.doubleEscaped ? h('span', { class: 'tag', text: 'blocked' }) : null,
        (f.recordIds && f.recordIds.length) || (f.placeholderUses && f.placeholderUses.length) || (f.unsupportedDependencies && f.unsupportedDependencies.length) ? h('span', { class: 'tag', text: 'needs correction' }) : null),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn', icon: 'download', text: 'Download', 'aria-label': `Download ${f.name}`, on: { click: () => downloadText(f.name, f.content) } }),
        extra,
        h('button', { type: 'button', class: 'btn', icon: 'download', text: 'Download as .txt', 'aria-label': `Download ${f.name} as .txt`, on: { click: () => downloadText(`${f.name}.txt`, f.content) } }))),
    assetNote,
    // Decision 91: the code is kept; what could not be checked is said where the code is.
    f.rejectedLocators && f.rejectedLocators.length ? h('p', { class: 'hint', text: `${rejectedLocatorLines([f])[0]}. Check the locators in this code yourself.` }) : null,
    recoveryNote(f, code, lang),
    f.path && f.path !== f.name ? h('p', { class: 'hint', text: `Path in the answer: ${f.path}` }) : null,
    h('div', { class: 'code-block' },
      h('div', { class: 'code-bar' }, h('span', { text: lang }),
        h('button', { type: 'button', class: 'btn', icon: 'copy', text: 'Copy', 'aria-label': `Copy ${f.name}`, on: { click: () => copyText(f.content, f.name) } })),
      h('pre', { class: 'code', id: codeId, tabindex: '0', 'aria-label': `Code of ${f.name}`, 'data-lang': fence }, code)));
}

/**
 * Owner decision 96: a file that was escaped twice stays blocked and is shown as the model wrote it. When there is one
 * safe way to read it, the user can look at that copy and take it on purpose; it is always named as a copy that no
 * parser has checked.
 */
function recoveryNote(f, code, lang) {
  if (!f.doubleEscaped) return null;
  const r = f.recovery || {};
  const note = (text) => h('p', { class: 'hint', text });
  if (r.text == null) return note(`Blocked: this file was escaped twice and cannot run. It could not be recovered safely${r.reason ? ` (${r.reason})` : ''}. Generate the scripts again.`);
  const status = h('p', { class: 'hint', role: 'status', style: 'margin-top:8px', text: 'Shown: the original, as the model wrote it.' });
  const name = f.name.replace(/(\.[^.]+)?$/, (ext) => `.recovered${ext}`);
  const toggle = h('button', { type: 'button', class: 'btn', icon: 'eye', 'aria-pressed': 'false', text: 'Show recovered copy', 'aria-label': `Show recovered copy of ${f.name}` });
  toggle.addEventListener('click', () => {
    const on = toggle.getAttribute('aria-pressed') !== 'true';
    toggle.setAttribute('aria-pressed', String(on));
    paint(code, on ? r.text : f.content, lang);
    status.textContent = on ? 'Shown: the recovered copy. Its syntax was not checked here.' : 'Shown: the original, as the model wrote it.';
  });
  return h('div', {},
    note(`Blocked: this file was escaped twice and cannot run as the model wrote it. A recovered copy is available (${ENCODING_LABELS[r.encoding]}). Download and Copy give the original.`),
    h('div', { class: 'row' }, toggle,
      h('button', { type: 'button', class: 'btn', icon: 'download', text: 'Download recovered copy', 'aria-label': `Download recovered copy of ${f.name}`, on: { click: () => downloadText(name, r.text) } })),
    status);
}

function listSection(title, list, emptyText) {
  if ((!list || !list.length) && !emptyText) return null;
  return h('div', { class: 'card' }, h('h2', { text: title }),
    list && list.length ? h('ul', {}, list.map((x) => h('li', { text: x }))) : h('p', { class: 'hint', text: emptyText }));
}
