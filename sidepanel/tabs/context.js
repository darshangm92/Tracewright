// Context tab (section 5.2): SF-04 detected page context with user corrections, SF-05 snapshot, GEN-10 user story, SF-10
// user role, SF-09 prompt packs.
import { generationContext } from '../../background/generate-input.js';
import { contextRows, limitsText } from '../../background/prompts/testcases.js';
import { parseStory, STORY_MAX } from '../../shared/criteria.js';
import { RUNNING_USER_MAX } from '../../shared/constants.js';
import { effectivePacks } from '../../background/prompts/packs/index.js';
import { h, setChildren, field, message, emptyState, help, announce, debounce } from '../lib/ui.js';
import { state, sendMessage, saveSettings } from '../lib/store.js';

export const id = 'context';
export const label = 'Context';

const els = {};
let formKey = '';
let packsKey = '';
let note = '';

/** The parts of the context a user can correct: key, label, hint. A breadcrumb is typed as "A > B". */
const EDITABLE = [
  ['pageTitle', 'Page title', ''],
  ['heading', 'Main heading', ''],
  ['breadcrumb', 'Breadcrumb', 'e.g. Orders > Order 1042'],
  ['activeTab', 'Active tab', ''],
  ['recordId', 'Record ID', 'a number or a UUID'],
];
const shownValue = (v) => (Array.isArray(v) ? v.join(' > ') : v || '');

export function mount(container) {
  els.detected = h('div', { class: 'card' });
  els.snapshot = h('div', { class: 'card' });
  els.packs = h('div', { class: 'card' });
  els.story = h('div', { class: 'card', id: 'story-section' });
  els.user = h('div', { class: 'card', id: 'running-user-section' });
  setChildren(container, els.detected, els.story, els.user, els.snapshot, els.packs);
  render();
}

export function update(changed) {
  if (changed.has('recording') || changed.has('settings')) render();
}

function render() {
  renderStory();
  renderRunningUser();
  renderDetected();
  renderSnapshot();
  renderPacks();
}

function renderDetected() {
  const r = state.recording;
  const snaps = r ? r.snapshots : [];
  const key = JSON.stringify([r && r.id, snaps.length, snaps.length && snaps[snaps.length - 1].takenAt, r && r.contextOverride, note]);
  if (key === formKey) return;
  formKey = key;
  if (!r) {
    setChildren(els.detected, h('h2', { text: 'Page context' }), emptyState('No context yet', 'Record a flow first. The page context is captured while you record.'));
    return;
  }
  const ctx = generationContext(r) || {};
  const override = r.contextOverride || {};
  const inputs = {};
  const rows = EDITABLE.map(([k, lab, hint]) => {
    inputs[k] = h('input', { type: 'text', value: shownValue(ctx[k]), 'data-key': k });
    return field(lab + (override[k] != null ? ' (corrected)' : ''), inputs[k], hint);
  });

  const save = async () => {
    const detected = { ...generationContext({ ...r, contextOverride: null }) };
    const next = {};
    for (const [k] of EDITABLE) {
      const v = inputs[k].value.trim();
      if (v !== shownValue(detected[k])) next[k] = k === 'breadcrumb' ? v.split('>').map((x) => x.trim()).filter(Boolean) : v;
    }
    const res = await sendMessage({ type: 'rec:context', override: next });
    note = res.ok ? 'Corrections saved. They are used for the next generation.' : res.error;
    formKey = '';
    renderDetected();
    announce(note);
  };
  const reset = async () => {
    await sendMessage({ type: 'rec:context', override: {} });
    note = 'Corrections removed.';
    formKey = '';
    renderDetected();
  };
  const refresh = async () => {
    const res = await sendMessage({ type: 'rec:snapshot' });
    note = res.ok ? 'Snapshot refreshed.' : res.error;
    formKey = '';
    renderDetected();
  };

  setChildren(els.detected,
    h('div', { class: 'row spread' },
      h('h2', { text: 'Page context' }),
      h('button', { type: 'button', class: 'btn', icon: 'refresh', text: 'Refresh snapshot', on: { click: refresh }, disabled: !r.active, title: r.active ? '' : 'Available while recording' })),
    h('dl', { class: 'kv', style: 'margin-top:8px' },
      kv('Site', r.site && r.site.host), contextRows(ctx).map(([k, v]) => kv(k, v))),
    h('div', { class: 'sub' },
      h('h3', { text: 'Correct the context' }),
      help('Fix anything that was detected wrongly.', 'How corrections are used', 'Corrections are sent to the model instead of the detected values.'),
      rows,
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn', icon: 'check', text: 'Save corrections', on: { click: save } }),
        Object.keys(override).length ? h('button', { type: 'button', class: 'btn', icon: 'undo', text: 'Use detected values', on: { click: reset } }) : null),
      note ? h('p', { class: 'hint', role: 'status', text: note, style: 'margin-top:8px' }) : null));
}

function kv(k, v) {
  if (!v) return null;
  return [h('dt', { text: k }), h('dd', { text: String(v) })];
}

function renderSnapshot() {
  const r = state.recording;
  const snaps = r ? r.snapshots : [];
  if (!snaps.length) {
    setChildren(els.snapshot, h('h2', { text: 'Page snapshot' }), h('p', { class: 'hint', text: 'Captured automatically after each page load while recording.' }));
    return;
  }
  const s = snaps[snaps.length - 1];
  setChildren(els.snapshot,
    h('h2', { text: `Page snapshot (${snaps.length} page${snaps.length > 1 ? 's' : ''})` }),
    h('p', { class: 'hint', text: `Latest: ${s.title || s.url}. ${s.fields.length} fields, ${s.buttons.length} buttons, ${s.links.length} links. Taken in ${s.durationMs} ms.` }),
    s.fields.length ? h('details', {},
      h('summary', { text: 'Fields' }),
      h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Fields of the snapshot' },
        h('table', { class: 'data-table fields-table' },
          h('thead', {}, h('tr', {}, ['Label', 'Name attribute', 'Required', 'Value', 'Limits'].map((t) => h('th', { scope: 'col', text: t })))),
          h('tbody', {}, s.fields.map((f) => h('tr', {},
            h('td', { text: f.label }), h('td', { text: f.name || '-' }), h('td', { text: f.required ? 'Yes' : '' }),
            h('td', { text: `${f.value || ''}${f.readOnly ? ' (read-only)' : ''}` }), h('td', { text: limitsText(f) }))))))) : null,
    s.shown && s.shown.length ? h('details', {}, h('summary', { text: 'Shown values' }), h('p', { text: s.shown.map((x) => `${x.name}: ${x.text}`).join(', ') })) : null,
    s.buttons.length ? h('details', {}, h('summary', { text: 'Buttons' }), h('p', { text: s.buttons.join(', ') })) : null);
}

/** SF-09 prompt packs as toggle chips. */
function renderPacks() {
  const selected = new Set(state.settings.packs.selected || []);
  const key = JSON.stringify([[...selected], (state.settings.packs.custom || []).map((c) => c.id + c.name), Object.keys(state.settings.packs.overrides || {})]);
  if (key === packsKey) return;
  packsKey = key;
  const packs = effectivePacks(state.settings.packs.overrides, state.settings.packs.custom);
  setChildren(els.packs,
    h('h2', { text: 'Prompt packs' }),
    h('p', { class: 'hint', text: 'Each selected pack adds focus areas to the prompt.' }),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Prompt packs' },
      packs.map((p) => h('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(selected.has(p.id)), icon: selected.has(p.id) ? 'check' : null, text: p.name, title: p.text.slice(0, 300),
        on: {
          click: () => {
            const next = new Set(selected);
            if (next.has(p.id)) next.delete(p.id); else next.add(p.id);
            packsKey = '';
            saveSettings({ packs: { selected: [...next] } }).then(() => {
              const btn = els.packs.querySelector(`[data-pack="${p.id}"]`);
              if (btn) btn.focus();
            });
          },
        },
        'data-pack': p.id,
      }))),
    selected.size === 0 ? h('p', { class: 'hint', style: 'margin-top:8px', text: 'No pack selected. Generation uses only the recording and context.' }) : null);
}

// ------------------------------------------------------------------ GEN-10 user story and acceptance criteria

let storyKey = '';
/** GEN-10 / owner decision 21 The story is stored with the recording; criteria are parsed live. */
function renderStory() {
  const r = state.recording;
  const key = JSON.stringify([r && r.id]);
  if (key === storyKey) return;
  storyKey = key;
  if (!r) {
    setChildren(els.story, h('h2', { text: 'User story and acceptance criteria' }), h('p', { class: 'hint', text: 'Record a flow first, or open one from the library. The story is saved with the recording.' }));
    return;
  }
  const list = h('ol', { class: 'criteria', 'aria-label': 'Parsed acceptance criteria' });
  const status = h('p', { class: 'hint', role: 'status' });
  const showCriteria = (text) => {
    const p = parseStory(text);
    setChildren(list, p.criteria.map((c) => h('li', {}, h('strong', { text: c.id + ' ' }), c.text)));
    status.textContent = p.criteria.length
      ? `${p.criteria.length} criteria found.${p.truncated ? ' Only the first 50 are used.' : ''}`
      : 'No criteria found yet. Start a line with "AC1:", "Given" or a number.';
  };
  const save = debounce((text) => sendMessage({ type: 'rec:story', story: { text } }), 400);
  const area = h('textarea', {
    rows: 7, maxlength: STORY_MAX, value: (r.story && r.story.text) || '',
    placeholder: 'As a sales employee, I want ... so that ...\nAC1: Given ..., when ..., then ...\nAC2: ...',
    on: { input: (e) => { showCriteria(e.target.value); save(e.target.value); } },
  });
  showCriteria(area.value);
  setChildren(els.story,
    h('h2', { text: 'User story and acceptance criteria' }),
    field('Story and criteria', area, 'Saved with the recording.',
      ['How lines become numbered requirements', 'Lines starting with "AC", "Given" or a number become criteria (AC-1, AC-2). Following lines (When, Then, And) continue them.']),
    status, list);
}

// ------------------------------------------------------------------ SF-10 user role

let userKey = '';
/** SF-10 / owner decision 21 The role of the user who ran the flow, stored with the recording. */
function renderRunningUser() {
  const r = state.recording;
  const key = JSON.stringify([r && r.id]);
  if (key === userKey) return;
  userKey = key;
  if (!r) {
    setChildren(els.user, h('h2', { text: 'User role' }), h('p', { class: 'hint', text: 'Record a flow first. The role is saved with the recording.' }));
    return;
  }
  const role = h('input', { type: 'text', value: (r.runningUser && r.runningUser.role) || '', maxlength: RUNNING_USER_MAX });
  role.addEventListener('input', debounce(() => sendMessage({ type: 'rec:runningUser', user: { role: role.value } }), 400));
  setChildren(els.user,
    h('h2', { text: 'User role' }),
    help('Who ran the recorded flow. Name the role, not the person.', 'Where this is used', 'It is the user of each case, and the Permissions coverage type uses it.'),
    field('Role', role, 'e.g. Sales employee, Administrator, Guest'));
}
