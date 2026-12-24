// Side panel entry: header (section 5.1), tabs (5.2), autosaved tab state (5.3). Release 7.1: UX-03 tab indicators
// and Next step, UX-04 key pill, UX-02 milestones the panel sees live (stored by the worker).
import { APP_NAME } from '../shared/constants.js';
import { tabIndicators, nextSteps, keyPill } from '../shared/workflow.js';
import { checklistState } from '../shared/onboarding.js';
import { h, setChildren } from './lib/ui.js';
import { promptCopied } from './lib/manual.js';
import { renderSampleBar } from './lib/sample.js';
import { state, init, subscribe, siteInfo, savePanel, cancelJob, jobRunning, localReady, nav, sendMessage, anyKeySaved, keySig } from './lib/store.js';
import * as recordTab from './tabs/record.js';
import * as contextTab from './tabs/context.js';
import * as generateTab from './tabs/generate.js';
import * as resultsTab from './tabs/results.js';
import * as automationTab from './tabs/automation.js';
import * as settingsTab from './tabs/settings.js';

const TABS = [recordTab, contextTab, generateTab, resultsTab, automationTab, settingsTab]; // T26
const mounted = new Map();
let current = 'record';

function badgeClass(site, allowed) {
  if (site.kind === 'none') return 'badge-none';
  if (site.kind === 'local') return 'badge-local';
  return allowed ? 'badge-site' : 'badge-unallowed';
}

/** Section 5.1 header: site badge (SEC-05), key pill, job indicator. */
function renderHeader() {
  const { site, allowed, label } = siteInfo();
  const badge = document.getElementById('site-badge');
  badge.textContent = label;
  badge.className = `badge ${badgeClass(site, allowed)}`;
  badge.title = site.host ? `${label}: ${site.host}` : label;

  // UX-04 / owner decision 62 (SEC-01: an encrypted key not unlocked in this browser session reads "locked").
  const pill = document.getElementById('key-pill');
  const p = keyPill({ ...state.keyStatus, local: localReady() });
  pill.textContent = p.text;
  pill.className = `pill pill-${p.tone}`;
  pill.dataset.target = p.target;
  pill.setAttribute('aria-label', p.label);

  const jobBar = document.getElementById('job-bar');
  if (jobRunning()) {
    jobBar.hidden = false;
    document.getElementById('job-text').textContent = state.job.progress || 'Working…';
  } else {
    jobBar.hidden = true;
  }
  renderSampleBar(); // T38
}

function tabButton(t) {
  return document.getElementById(`tab-${t.id}`);
}

/**
 * UX-03 Go to a tab and move focus to its panel, or to the element `anchor` inside it (an enclosing closed
 * disclosure is opened first). Focus brings the target into view.
 */
function goTo(id, anchor) {
  select(id);
  const panel = document.getElementById(`panel-${id}`);
  let target = anchor ? document.getElementById(anchor) : null;
  if (target) {
    for (const d of [target.closest('details'), target.tagName === 'DETAILS' ? target : target.querySelector('details')]) {
      if (d && !d.open) d.open = true;
    }
    if (!/^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(target.tagName)) {
      const inner = target.querySelector('input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])');
      if (inner) target = inner;
      else if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    }
  }
  (target || panel).focus();
}

function select(id, focus) {
  if (id === 'tools') id = 'settings'; // T27 the tab a panel from before step 4 was last on
  if (!TABS.some((t) => t.id === id)) id = 'record';
  current = id;
  for (const t of TABS) {
    const btn = tabButton(t);
    const on = t.id === id;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
    const panel = document.getElementById(`panel-${t.id}`);
    panel.hidden = !on;
    if (on && !mounted.has(t.id)) {
      t.mount(panel, { select, goTo });
      // UX-03 the Next step bar, last in the tab (kept in view at the bottom while the tab scrolls).
      bars.set(t.id, h('div', { class: 'next-step', id: `next-${t.id}`, role: 'group', 'aria-label': 'Next step', hidden: true }));
      mounted.set(t.id, true);
      renderNext(t.id);
    }
    if (on && t.shown) t.shown();
    if (on) renderNext(t.id);
  }
  if (focus) tabButton(TABS.find((t) => t.id === id)).focus();
  tabButton(TABS.find((t) => t.id === id)).scrollIntoView({ block: 'nearest', inline: 'nearest' }); // T28
  savePanel({ tab: id });
}

/** WAI-ARIA tabs pattern: arrow keys, Home, End. */
function onTabKey(e) {
  const idx = TABS.findIndex((t) => t.id === current);
  let next = null;
  if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length;
  else if (e.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = TABS.length - 1;
  if (next == null) return;
  e.preventDefault();
  select(TABS[next].id, true);
}

function buildTabs() {
  const list = document.getElementById('tablist');
  const panels = document.getElementById('tabpanels');
  for (const t of TABS) {
    list.appendChild(h('button', {
      type: 'button', role: 'tab', class: 'tab', id: `tab-${t.id}`, 'aria-controls': `panel-${t.id}`,
      'aria-selected': 'false', tabindex: '-1', on: { click: () => select(t.id), keydown: onTabKey },
    }, t.label, h('span', { class: 'count', id: `count-${t.id}`, hidden: true })));
    // UX-03: the tab's name carries its count; the panel keeps the plain tab name.
    panels.appendChild(h('section', { role: 'tabpanel', class: 'panel', id: `panel-${t.id}`, 'aria-label': t.label, tabindex: '0', hidden: true }));
  }
}

/** UX-03 / owner decision 61 The count or state on each flow tab; the tab's accessible name spells it out. */
function renderCounts() {
  const ind = tabIndicators({ recording: state.recording, results: state.results, automation: state.automation });
  for (const t of TABS) {
    const x = ind[t.id];
    const el = document.getElementById(`count-${t.id}`);
    const btn = tabButton(t);
    if (!el || !btn || !x) continue;
    el.hidden = !x.text;
    el.textContent = x.text;
    el.classList.toggle('count-dot', x.text === '•');
    el.classList.toggle('count-done', x.text === '✓');
    el.setAttribute('aria-hidden', 'true');
    btn.setAttribute('aria-label', x.label);
  }
}

/** UX-03 The Next step buttons of one tab. A tab that rebuilds its whole panel (Results) gets its bar back, last. */
const bars = new Map();
let nextKeys = {};
function renderNext(id) {
  const el = bars.get(id);
  if (!el) return;
  const panel = document.getElementById(`panel-${id}`);
  if (panel && panel.lastElementChild !== el) panel.append(el);
  const steps = nextSteps(id, { recording: state.recording, results: state.results });
  const key = JSON.stringify(steps);
  if (nextKeys[id] === key) return;
  nextKeys[id] = key;
  el.hidden = !steps.length;
  setChildren(el, steps.length ? h('span', { class: 'next-label', text: 'Next step' }) : null,
    steps.map((x) => h('button', { type: 'button', class: `btn ${x.primary ? 'btn-primary' : ''}`, text: x.label, on: { click: () => goTo(x.target) } })));
}

/**
 * UX-02 / owner decision 60 Steps 1 and 3 seen live are stored as durable milestones by the worker (which checks
 * them again). A refused request is not repeated for the same situation.
 */
const markTried = new Set();
function markMilestones() {
  if (!state.milestones) return;
  const c = checklistState({ siteReady: siteInfo().allowed, milestones: state.milestones, keySaved: anyKeySaved(), localReady: localReady(), promptCopied: promptCopied() });
  for (const id of c.toStore) {
    const sig = `${id}|${state.tab.id}|${state.tab.url}|${keySig()}|${localReady()}|${promptCopied()}`;
    if (markTried.has(sig)) continue;
    markTried.add(sig);
    sendMessage({ type: 'onboarding:mark', id, tabId: state.tab.id });
  }
}

async function start() {
  document.title = APP_NAME;
  document.getElementById('app-name').textContent = APP_NAME;
  buildTabs();
  await init();
  nav.go = goTo;
  // UX-04: the pill opens Settings, or Settings > Local model when only a local model is ready.
  document.getElementById('key-pill').addEventListener('click', (e) => {
    if (/** @type {HTMLElement} */ (e.currentTarget).dataset.target === 'settings-local') goTo('settings', 'local-model');
    else select('settings', true);
  });
  document.getElementById('job-cancel').addEventListener('click', () => cancelJob());
  renderHeader();
  renderCounts();
  select(state.panel.tab || 'record');
  markMilestones();
  subscribe((changed) => {
    renderHeader();
    renderCounts();
    markMilestones();
    for (const t of TABS) if (mounted.has(t.id) && t.update) t.update(changed);
    for (const id of mounted.keys()) renderNext(id);
    // Jump to Results when a generation finishes while the user waits on Generate.
    if (changed.has('job') && state.job && state.job.status === 'done' && state.job.kind === 'generate' && current === 'generate') {
      select('results', true);
    }
  });
}

start();
