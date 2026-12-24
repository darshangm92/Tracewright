// Decision 163 / SEC-05 Site access. Tracewright records a page only when it is on this computer (localhost), or on a
// site the user confirmed once as a test environment AND gave Chrome's permission for. The confirmation belongs to the
// exact origin (settings.sites); Chrome's permission and the content scripts go by host. The panel asks for the
// permission (Chrome needs a click), this module checks it, stores the site and registers the scripts.
import { CONTENT_FILES, STORAGE_KEYS } from '../shared/constants.js';
import { pageUrl } from '../shared/dual.js';
import { mergeSettings } from '../shared/settings.js';
import { getLocal, setLocal, getSettings, serial } from './store.js';

const SCRIPT_ID = 'tw-sites';

async function granted(pattern) {
  return !!pattern && chrome.permissions.contains({ origins: [pattern] });
}

/** SEC-05 The match patterns of the confirmed sites that also have Chrome's permission, each once. */
export async function sitePatterns() {
  const out = new Set();
  for (const s of (await getSettings()).sites) {
    const p = pageUrl.sitePattern(s.origin);
    if (await granted(p)) out.add(p);
  }
  return [...out];
}

/**
 * SEC-05 Why a page cannot be recorded, or '' when it can. Access to all sites (granted for screenshots) never replaces
 * the confirmation.
 * @param {string} url
 */
export async function siteProblem(url) {
  const site = pageUrl.detectSite(url);
  if (site.kind === 'none') return 'This page cannot be recorded. Open a web page in this tab and try again.';
  if (site.kind === 'local') return '';
  if (!pageUrl.siteAllowed(site, (await getSettings()).sites)) return `${site.host} is not one of your test sites yet. Confirm on the Record tab that it is a test environment, then start again.`;
  if (!(await granted(pageUrl.sitePattern(site.origin)))) return `Chrome no longer lets Tracewright read ${site.host}. Allow the site again on the Record tab.`;
  return '';
}

/**
 * SEC-05 May a step from this frame be stored? Both the page in the tab and the frame the step comes from must be allowed:
 * with access to all sites, the scripts can also run in a frame of another company's site.
 * @param {chrome.runtime.MessageSender} sender
 * @param {{origin:string, confirmedAt:number}[]} sites
 */
export function senderAllowed(sender, sites) {
  const urls = [sender.tab && sender.tab.url, /^https?:/.test(sender.url || '') ? sender.url : sender.origin].filter((u) => /^https?:/.test(u || ''));
  return urls.every((u) => pageUrl.siteAllowed(pageUrl.detectSite(u), sites));
}

/** SEC-05 Register the content scripts for exactly the sites that are allowed now. */
export function syncSites() {
  return serial(async () => {
    const matches = await sitePatterns();
    const have = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
    if (!matches.length) {
      if (have.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
      return;
    }
    const script = { id: SCRIPT_ID, matches, js: CONTENT_FILES, allFrames: true, matchOriginAsFallback: true, runAt: /** @type {const} */ ('document_start'), persistAcrossSessions: true };
    if (have.length) await chrome.scripting.updateContentScripts([script]);
    else await chrome.scripting.registerContentScripts([script]);
  });
}

/** Change `settings.sites` on top of whatever is stored now. */
function changeSites(change) {
  return serial(async () => {
    const s = mergeSettings(await getLocal(STORAGE_KEYS.settings));
    await setLocal(STORAGE_KEYS.settings, { ...s, sites: change(s.sites) });
  });
}

/**
 * SEC-05 The user ticked "This is a test environment" and Chrome granted the permission.
 * @param {{url:string, confirmed:boolean}} msg
 */
export async function allowSite(msg) {
  const site = pageUrl.detectSite(String(msg.url || ''));
  if (site.kind === 'none') return { ok: false, error: 'Enter a web address that starts with https:// or http://.' };
  if (site.kind === 'local') return { ok: true, origin: site.origin };
  if (msg.confirmed !== true) return { ok: false, error: `Confirm that ${site.host} is a test environment first.` };
  if (!(await granted(pageUrl.sitePattern(site.origin)))) return { ok: false, error: `Chrome did not give access to ${site.host}, so it cannot be recorded.` };
  await changeSites((sites) => (sites.some((s) => s.origin === site.origin) ? sites : [...sites, { origin: site.origin, confirmedAt: Date.now() }]));
  await syncSites();
  return { ok: true, origin: site.origin };
}

/** SEC-05 Forget a site: its confirmation, and Chrome's permission when no other confirmed site has the same host. */
export async function removeSite(origin) {
  await changeSites((sites) => sites.filter((s) => s.origin !== origin));
  const pattern = pageUrl.sitePattern(origin);
  const shared = (await getSettings()).sites.some((s) => pageUrl.sitePattern(s.origin) === pattern);
  if (pattern && !shared) await chrome.permissions.remove({ origins: [pattern] }).catch(() => false);
  await syncSites();
  return { ok: true };
}

/** Clear all data: every site permission goes, and the access to all sites given for screenshots. */
export async function removeAllSites() {
  const patterns = [...new Set((await getSettings()).sites.map((s) => pageUrl.sitePattern(s.origin)).filter(Boolean))];
  for (const origins of [['<all_urls>'], ...patterns.map((p) => [p])]) await chrome.permissions.remove({ origins }).catch(() => false);
}
