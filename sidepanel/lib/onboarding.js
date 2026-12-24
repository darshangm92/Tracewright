// UX-02 Getting-started card on the Record tab (owner decisions 59 and 60). The state comes from the pure
// shared/onboarding.js; this module only renders it. Each step is a button to the right place.
import { checklistState, showChecklist } from '../../shared/onboarding.js';
import { h, announce, infoTip } from './ui.js';
import { promptCopied } from './manual.js';
import { sampleButton, sampleOpen } from './sample.js';
import { state, siteInfo, saveSettings, localReady, nav, anyKeySaved } from './store.js';

/** UX-02 The checklist for the current state. */
export function currentChecklist() {
  return checklistState({ siteReady: siteInfo().allowed, milestones: state.milestones, keySaved: anyKeySaved(), localReady: localReady(), promptCopied: promptCopied() });
}

/** UX-02 Is the card visible now? */
export function cardVisible() {
  return showChecklist({ onboarding: state.settings.onboarding, milestones: state.milestones, allDone: currentChecklist().allDone });
}

/** A value that changes whenever the card would look different (for the Record tab's render keys). */
export function cardKey() {
  const c = currentChecklist();
  return JSON.stringify([cardVisible(), sampleOpen(), c.steps.map((s) => s.done)]);
}

/**
 * UX-02 The card, or null when it is not shown.
 * @param {{focusStatus:()=>void, focusStart:()=>void, afterDismiss:()=>void}} hooks
 */
export function onboardingCard(hooks) {
  if (!cardVisible()) return null;
  const c = currentChecklist();
  const btn = (label, fn, primary = false) => h('button', { type: 'button', class: `btn btn-small${primary ? ' btn-primary' : ''}`, text: label, on: { click: fn } });
  const actions = {
    site: [btn('Check this page', hooks.focusStatus)],
    recorded: [btn('Show the record button', hooks.focusStart)],
    // Owner decisions 59 and 65: only the implemented paths, an API key (any cloud provider), a local model and, since
    // T34, the user's own AI tool.
    provider: [btn('Add an API key', () => nav.go('settings', 'api-keys')), btn('Turn on a local model', () => nav.go('settings', 'local-model')),
      btn('Use your own AI tool', () => nav.go('generate', 'manual-testcases'))],
    generated: [btn('Open the Generate tab', () => nav.go('generate'))],
  };
  // T42 one line each; the rest is behind an info button.
  const notes = { site: 'Open it in this tab.', provider: 'Only needed to generate.' };
  const more = {
    site: 'Local pages work at once; any other site is recorded only after you confirm that it is a test environment.',
    provider: 'Recording works without a key. To generate, add a key for Groq (free tier), Anthropic (Claude), OpenAI, Google Gemini or OpenRouter, or use a model on this computer (Ollama, no key). Or copy a masked prompt into an AI tool your company allows.',
  };
  const dismiss = async () => {
    await saveSettings({ onboarding: { dismissed: true, reopened: false } });
    announce('Getting started dismissed. Settings, Help shows it again.');
    hooks.afterDismiss();
  };
  return h('section', { class: 'card onboarding', id: 'getting-started', 'aria-labelledby': 'getting-started-title' },
    h('div', { class: 'row spread' },
      h('h2', { id: 'getting-started-title', tabindex: '-1', text: 'Get started' }),
      h('span', { class: 'hint', text: `${c.doneCount} of ${c.steps.length} done` }),
      h('button', { type: 'button', class: 'btn btn-small', text: 'Dismiss', 'aria-label': 'Dismiss getting started', on: { click: dismiss } })),
    // T36 what the steps lead to, before doing any of them.
    sampleOpen() ? null : h('div', { class: 'sample-offer' },
      h('p', { class: 'hint', text: 'Want to see the result first? Open a finished example: a recording, its test cases and its scripts. No key needed.' }),
      sampleButton()),
    h('ol', {}, c.steps.map((s, i) => h('li', { class: s.done ? 'done' : '' },
      h('span', { class: 'mark', 'aria-hidden': 'true', text: s.done ? '✓' : String(i + 1) }),
      h('div', {},
        h('span', { class: 'step-title' }, `${i + 1}. ${s.title}`, h('span', { class: 'visually-hidden', text: s.done ? ' (done)' : ' (to do)' })),
        notes[s.id] ? h('p', { class: 'hint' }, `${notes[s.id]} `, infoTip('Read more', more[s.id])) : null,
        s.done ? null : h('div', { class: 'step-actions' }, actions[s.id]))))));
}
