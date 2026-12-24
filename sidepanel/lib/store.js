// Side panel state: mirrors chrome.storage and the target tab, notifies subscribers on change.
import { STORAGE_KEYS, JOB_PING_MS, DEFAULT_MODELS } from '../../shared/constants.js';
import { availableModels, isLocalModel, modelLabel } from '../../shared/local-model.js';
import { CLOUD_PROVIDERS, PROVIDERS, isKeyStorageName, keyBlockText, providerOf } from '../../shared/providers.js';
import { mergeSettings } from '../../shared/settings.js';
import { pageUrl, siteConfig } from '../../shared/dual.js';

/** @type {{settings:any, recording:any, results:any, resultsUndo:any, automation:any, job:any, modelCache:any, usage:any,
 *          capabilities:any, keyStatus:{saved:boolean, where:string, encrypted?:boolean, locked?:boolean}, tab:{id:number|null, url:string, title:string},
 *          panel:any, dev:boolean, siteAccess:{origin:string, granted:boolean}}} */
export const state = {
  settings: mergeSettings(null),
  recording: null,
  results: null,
  resultsUndo: null,
  automation: null,
  job: null,
  modelCache: null,
  // LLM-10 the local (Ollama) model list read from the local URL in Settings.
  localModelCache: null,
  usage: null,
  capabilities: null,
  // SEC-01 Groq's key status at the top level (as before decision 65); `providers` has every cloud provider's (LLM-13).
  keyStatus: { saved: false, where: '', encrypted: false, locked: false, rejected: false, providers: {} },
  // LLM-13 the other cloud providers' model lists ({[provider]: {models, fetchedAt}}).
  providerModelCache: null,
  // UX-02 / owner decision 60: durable getting-started milestones (the worker owns them).
  milestones: null,
  tab: { id: null, url: '', title: '' },
  panel: {},
  // Phase 5 tools: the latest bug report and model comparison.
  bugReport: null,
  comparison: null,
  dev: false,
  // SEC-05 does Chrome let the extension read the site in the tab? (Asked again whenever the tab or a permission changes.)
  siteAccess: { origin: '', granted: false },
};

const listeners = new Set();
/** @param {(changed:Set<string>)=>void} fn */
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function notify(keys) { const s = new Set(keys); for (const fn of listeners) fn(s); }

const MAP = {
  [STORAGE_KEYS.settings]: 'settings',
  [STORAGE_KEYS.recording]: 'recording',
  [STORAGE_KEYS.results]: 'results',
  [STORAGE_KEYS.resultsUndo]: 'resultsUndo',
  [STORAGE_KEYS.automation]: 'automation',
  [STORAGE_KEYS.job]: 'job',
  [STORAGE_KEYS.models]: 'modelCache',
  [STORAGE_KEYS.localModels]: 'localModelCache',
  [STORAGE_KEYS.providerModels]: 'providerModelCache',
  [STORAGE_KEYS.usage]: 'usage',
  [STORAGE_KEYS.capabilities]: 'capabilities',
  [STORAGE_KEYS.panel]: 'panel',
  [STORAGE_KEYS.bugReport]: 'bugReport',
  [STORAGE_KEYS.comparison]: 'comparison',
  [STORAGE_KEYS.milestones]: 'milestones',
  [STORAGE_KEYS.manual]: 'manual',
};

export async function sendMessage(msg) {
  try {
    const res = await chrome.runtime.sendMessage(msg);
    return res || { ok: false, error: 'No answer from the extension. Reload it from chrome://extensions.' };
  } catch (e) {
    return { ok: false, error: 'The extension background is not responding. Reload the extension and try again.' };
  }
}

// One key save changes several storage keys, and each change asks for the status again. The answers can arrive out
// of order, so only the answer to the latest request is applied (an older "no key" never overwrites a newer "saved").
let keyStatusSeq = 0;
export async function refreshKeyStatus() {
  const n = ++keyStatusSeq;
  const r = await sendMessage({ type: 'key:status' });
  if (n !== keyStatusSeq) return;
  const providers = {};
  for (const p of CLOUD_PROVIDERS) {
    const k = (r.providers && r.providers[p]) || {};
    providers[p] = { saved: !!k.saved, where: k.where || '', encrypted: !!k.encrypted, locked: !!k.locked, rejected: !!k.rejected };
  }
  state.keyStatus = { saved: !!r.saved, where: r.where || '', encrypted: !!r.encrypted, locked: !!r.locked, rejected: !!r.rejected, providers };
  notify(['keyStatus']);
}

/** LLM-13 Is a key of any cloud provider saved? (UX-02 step 3.) */
export function anyKeySaved() {
  return Object.values(state.keyStatus.providers || {}).some((k) => k.saved) || !!state.keyStatus.saved;
}

/** LLM-13 A short signature of every provider's key state, for render caches that depend on which keys exist. */
export function keySig() {
  return CLOUD_PROVIDERS.map((p) => { const k = (state.keyStatus.providers || {})[p] || {}; return `${p}:${k.saved ? 1 : 0}${k.locked ? 'L' : ''}${k.rejected ? 'R' : ''}`; }).join(',');
}

/** Load everything once, then follow storage changes. */
export async function init() {
  const params = new URLSearchParams(location.search);
  state.dev = params.get('dev') === '1';
  const all = await chrome.storage.local.get(Object.keys(MAP));
  for (const [k, prop] of Object.entries(MAP)) {
    if (k === STORAGE_KEYS.settings) state.settings = mergeSettings(all[k]);
    else state[prop] = all[k] ?? (prop === 'panel' ? {} : null);
  }
  if (state.settings.dev.enabled) state.dev = true;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && Object.keys(changes).some(isKeyStorageName)) { refreshKeyStatus(); return; }
    if (area !== 'local') return;
    const changed = [];
    for (const [k, { newValue }] of Object.entries(changes)) {
      // UX-04 / owner decision 62: "Key rejected" is kept by the worker next to the key.
      // LLM-13: every provider's key names (shared/providers.js keyStorageNames).
      if (isKeyStorageName(k)) { refreshKeyStatus(); continue; }
      const prop = MAP[k];
      if (!prop) continue;
      state[prop] = k === STORAGE_KEYS.settings ? mergeSettings(newValue) : (newValue ?? (prop === 'panel' ? {} : null));
      changed.push(prop);
    }
    if (changed.length) notify(changed);
  });
  await refreshKeyStatus();
  // UX-02: the worker creates the milestones record once (a first run, or an existing user).
  if (!state.milestones) {
    const m = await sendMessage({ type: 'onboarding:state' });
    if (m.ok && !state.milestones) state.milestones = m.milestones;
  }
  await trackTab(params.get('tabId') ? Number(params.get('tabId')) : null);
  await refreshSiteAccess();
  subscribe((changed) => { if (changed.has('tab') || changed.has('settings')) refreshSiteAccess(); });
  chrome.permissions.onAdded.addListener(() => refreshSiteAccess());
  chrome.permissions.onRemoved.addListener(() => refreshSiteAccess());
}

/** SEC-05 Ask Chrome whether the site in the tab can be read. */
export async function refreshSiteAccess() {
  const site = pageUrl.detectSite(state.tab.url);
  const granted = site.kind === 'local' || (site.kind === 'site' && await chrome.permissions.contains({ origins: [pageUrl.sitePattern(site.origin)] }));
  if (pageUrl.detectSite(state.tab.url).origin !== site.origin) return; // the tab moved on: that change asks again
  if (granted === state.siteAccess.granted && site.origin === state.siteAccess.origin) return;
  state.siteAccess = { origin: site.origin, granted };
  notify(['siteAccess']);
}

/** The page the panel works on: the active tab of this window (or ?tabId= for tests). */
async function trackTab(fixedTabId) {
  const load = async () => {
    let tab = null;
    try {
      if (fixedTabId) tab = await chrome.tabs.get(fixedTabId);
      else [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    } catch { tab = null; }
    const next = { id: tab ? tab.id ?? null : null, url: (tab && tab.url) || '', title: (tab && tab.title) || '' };
    if (next.id !== state.tab.id || next.url !== state.tab.url || next.title !== state.tab.title) {
      state.tab = next;
      notify(['tab']);
    }
  };
  await load();
  chrome.tabs.onActivated.addListener(() => { if (!fixedTabId) load(); });
  chrome.tabs.onUpdated.addListener((id, info) => {
    if ((info.url || info.title || info.status === 'complete') && (fixedTabId ? id === fixedTabId : id === state.tab.id)) load();
  });
  if (!fixedTabId) chrome.windows.onFocusChanged.addListener(() => load());
}

/** Effective site config (mirrors background/store.js). */
export function effectiveSiteConfig() {
  const s = state.settings;
  const merged = pageUrl.mergeConfig(siteConfig, s.siteConfigOverrides || {});
  return { ...merged, unstablePatterns: s.unstablePatterns && s.unstablePatterns.length ? s.unstablePatterns : merged.unstablePatterns };
}

/**
 * SEC-05 / decision 163 The site of the tab being recorded, or of the active tab. `confirmed`: the user said it is a
 * test environment (a local page needs no confirmation). `allowed`: confirmed, and Chrome gives access to it.
 */
export function siteInfo() {
  const rec = state.recording;
  if (rec && rec.active) {
    const site = { kind: rec.site.kind, host: rec.site.host, origin: rec.site.origin };
    return { site, confirmed: true, allowed: true, label: pageUrl.badgeLabel(site, true) };
  }
  const site = pageUrl.detectSite(state.tab.url);
  const confirmed = pageUrl.siteAllowed(site, state.settings.sites);
  const allowed = confirmed && (site.kind === 'local' || (state.siteAccess.origin === site.origin && state.siteAccess.granted));
  return { site, confirmed, allowed, label: pageUrl.badgeLabel(site, allowed) };
}

/**
 * SEC-05 Allow a site: Chrome's own prompt first (it must come straight from the user's click), then the worker checks
 * the permission and stores the confirmation.
 * @param {string} url
 */
export async function allowSite(url) {
  const site = pageUrl.detectSite(url);
  if (site.kind === 'site') {
    let ok = false;
    try { ok = await chrome.permissions.request({ origins: [pageUrl.sitePattern(site.origin)] }); } catch { ok = false; }
    if (!ok) return { ok: false, error: `Chrome did not give access to ${site.host}, so it cannot be recorded.` };
  }
  const res = await sendMessage({ type: 'site:allow', url, confirmed: true });
  await refreshSiteAccess();
  return res;
}

let settingsChain = Promise.resolve();
/** Save a settings patch (deep for one level of nested groups). Section 5.3: saved automatically. */
export function saveSettings(patch) {
  settingsChain = settingsChain.then(async () => {
    const cur = mergeSettings((await chrome.storage.local.get(STORAGE_KEYS.settings))[STORAGE_KEYS.settings]);
    const next = { ...cur };
    for (const [k, v] of Object.entries(patch)) {
      next[k] = v && typeof v === 'object' && !Array.isArray(v) && cur[k] && typeof cur[k] === 'object' && !Array.isArray(cur[k]) ? { ...cur[k], ...v } : v;
    }
    state.settings = next;
    await chrome.storage.local.set({ [STORAGE_KEYS.settings]: next });
  });
  return settingsChain;
}

/** Section 5.3: the last state of every tab is saved. */
export async function savePanel(patch) {
  state.panel = { ...state.panel, ...patch };
  await chrome.storage.local.set({ [STORAGE_KEYS.panel]: state.panel });
}

export async function setLocal(key, value) {
  await chrome.storage.local.set({ [key]: value });
}

/** GEN-07 results edits keep one undo level. */
export async function updateResults(mutator) {
  const cur = state.results;
  if (!cur) return;
  const next = mutator(structuredClone(cur));
  await chrome.storage.local.set({ [STORAGE_KEYS.resultsUndo]: cur, [STORAGE_KEYS.results]: next });
}

export async function undoResults() {
  if (!state.resultsUndo) return;
  await chrome.storage.local.set({ [STORAGE_KEYS.results]: state.resultsUndo });
  await chrome.storage.local.remove(STORAGE_KEYS.resultsUndo);
}

// ------------------------------------------------------------ jobs (section 3.2)

let jobPort = null;
let pingTimer = null;

/** Start a job over a port; ping every 20 s to keep the worker alive. */
export function startJob(kind, params = {}) {
  return new Promise((resolve) => {
    const port = chrome.runtime.connect({ name: 'job' });
    jobPort = port;
    pingTimer = setInterval(() => { try { port.postMessage({ type: 'ping' }); } catch { /* closed */ } }, JOB_PING_MS);
    port.onMessage.addListener((m) => {
      if (m.type === 'started') resolve(m);
      if (m.type === 'finished') stopPort();
    });
    port.onDisconnect.addListener(() => { stopPort(); resolve({ ok: false, error: 'The background worker stopped. Try again.' }); });
    port.postMessage({ type: 'start', kind, params });
  });
}

function stopPort() {
  clearInterval(pingTimer);
  pingTimer = null;
  if (jobPort) { try { jobPort.disconnect(); } catch { /* ignore */ } }
  jobPort = null;
}

export async function cancelJob() {
  if (jobPort) { try { jobPort.postMessage({ type: 'cancel' }); } catch { /* closed */ } }
  await sendMessage({ type: 'job:cancel' });
}

/**
 * LLM-10 / owner decision 49 / LLM-13 Every model a picker offers: Groq's (or the defaults), the models of each other
 * provider with a saved key, then local ones when on.
 */
export function modelIds() {
  return availableModels(state.modelCache, state.localModelCache, state.settings, DEFAULT_MODELS, { keys: state.keyStatus.providers, caches: state.providerModelCache || {} });
}

/**
 * LLM-10 / LLM-13 Why a model job with these models cannot start for lack of a key, or '' (names the provider). A
 * job that uses only local models needs no key.
 * @param {string[]} models
 */
export function keyBlock(models) {
  // Decision 65.4 rules 5 and 6: a saved selection of a cloud model that is no longer offered (its provider has no
  // key, and pickers hide it) is unavailable: the user chooses another model; it never runs through another provider.
  const off = (models || []).map(unavailableReason).find(Boolean);
  if (off) return off;
  return keyBlockText(models, { ...(state.keyStatus.providers || {}), groq: { saved: !!state.keyStatus.saved } });
}

/** LLM-13 / decision 65.4 Is a cloud model offered nowhere because its provider has no key? */
function unavailableCloud(id) {
  const p = providerOf(id);
  if (!p || p === 'local' || !PROVIDERS[p]) return null;
  const saved = p === 'groq' ? state.keyStatus.saved : !!((state.keyStatus.providers || {})[p] || {}).saved;
  return saved || modelIds().includes(id) ? null : PROVIDERS[p];
}

/** Decision 65.4 rule 6 Why a saved model selection cannot run now, or ''. */
export function unavailableReason(id) {
  const info = unavailableCloud(id);
  return info ? `${modelLabel(id)} is unavailable: no ${info.label} API key is saved. Choose an available model, or add the ${info.label} key in Settings.` : '';
}

/** Decision 65.4 rule 6 The picker label of a saved selection that is not in the list: marked unavailable when it cannot run. */
export function savedOptionLabel(id) {
  const info = unavailableCloud(id);
  return info ? `${modelLabel(id)} (unavailable: no ${info.label} key)` : modelLabel(id);
}

/** UX-02 / UX-04 Is a local model ready: the local provider is on and its model list is loaded? */
export function localReady() {
  return modelIds().some(isLocalModel);
}

/**
 * UX-03 Navigation between tabs, set by main.js: `go(tab, anchor)` selects the tab and moves focus to its panel, or
 * to the element with id `anchor` inside it (a closed disclosure around it is opened).
 */
export const nav = { go: (/** @type {string} */ _tab, /** @type {string} */ _anchor) => {} };

export function jobRunning() {
  return !!(state.job && (state.job.status === 'running' || state.job.status === 'queued'));
}
