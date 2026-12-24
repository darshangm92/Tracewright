// AUTO-08 / owner decision 33: judge a verifier result in its context. A locator is resolved only with exactly one
// visible match in the right frame, on the right page, inside a dialog when it was recorded in one. Pure module.
import { pageUrl } from './dual.js';

/** The page identity used for the page check: the route, with ":id" for a record's ID, so every order page is one page. */
export function pageKey(url, cfg) {
  return pageUrl.parsePageUrl(url || '', cfg).route;
}

/** Readable page name for messages. */
export function pageLabel(key) {
  return `page ${key || '?'}`;
}

/** Is a recorded locator candidate the same as a structured locator from the script? */
export function candidateMatches(c, loc) {
  if (!c || !loc) return false;
  if (loc.strategy === 'css') return c.css === loc.value || (c.strategy === 'css' && c.value === loc.value);
  if (c.strategy !== loc.strategy) return false;
  if (loc.strategy === 'role') return (c.role === loc.value || c.value === loc.value) && (loc.name == null || c.name === loc.name);
  return c.value === loc.value;
}

const isTopLocator = (loc) => !(loc.framePath && loc.framePath.length);
const DIALOG_SCOPE = /dialog|modal/i;

/**
 * Owner decision 33 Where a locator is expected: the pages (top-frame locators only; a framed locator is checked by
 * its frame path) and whether it is inside a dialog. From the recorded events that used the same locator and the page
 * snapshots that list it (decision T9), or, when there are none, from the recording itself when all its top-frame steps happened on one page.
 * @returns {{pages:string[]|null, dialog:boolean|null, source:'locator'|'recording'|'framed'|'unknown'}}
 */
export function expectedContext(loc, recording, cfg) {
  if (!isTopLocator(loc)) return { pages: null, dialog: null, source: 'framed' };
  const events = ((recording && recording.events) || []).filter((e) => !e.ignored && !(e.framePath && e.framePath.length) && e.url);
  const hits = events.filter((e) => e.target && (e.target.candidates || []).some((c) => candidateMatches(c, loc)));
  const snaps = ((recording && recording.snapshots) || []).filter((s) => [...(s.fields || []), ...(s.shown || [])].some((f) => (f.locators || []).some((c) => candidateMatches(c, loc))));
  if (hits.length || snaps.length) {
    const scoped = hits.some((e) => (e.target.candidates || []).some((c) => c.scope && DIALOG_SCOPE.test(c.scope.selector || '')));
    return { pages: [...new Set([...hits, ...snaps].map((e) => pageKey(e.url, cfg)))], dialog: scoped ? true : null, source: 'locator' };
  }
  const all = [...new Set(events.map((e) => pageKey(e.url, cfg)))];
  if (all.length === 1) return { pages: all, dialog: null, source: 'recording' };
  return { pages: null, dialog: null, source: 'unknown' };
}

/**
 * AUTO-08 Sum the results of every frame that answered for each locator (two frames with the same path make the
 * locator ambiguous, so their matches add up).
 * @param {{results:{id:string, total:number, visible:number, status:string, text:string, note?:string, inDialog?:boolean|null}[]}[]} frames
 */
export function mergeFrameResults(frames) {
  const out = {};
  for (const f of frames || []) {
    for (const r of (f && f.results) || []) {
      const cur = out[r.id];
      if (!cur) { out[r.id] = { ...r, frames: 1 }; continue; }
      if (r.status === 'inaccessible' || cur.status === 'inaccessible') { out[r.id] = { ...cur, status: 'inaccessible', frames: cur.frames + 1 }; continue; }
      const total = cur.total + r.total;
      const visible = cur.visible + r.visible;
      // Decision 129: the sizeless matches, component hosts and dialog counts add up too.
      const sum = (k) => ((cur[k] || 0) + (r[k] || 0)) || undefined;
      out[r.id] = { ...cur, total, visible, frames: cur.frames + 1, status: total === 0 ? 'none' : visible === 0 ? 'hidden' : visible === 1 ? 'pass' : 'multiple', text: `${total} matches, ${visible} visible (in ${cur.frames + 1} frames)`, inDialog: null, sizeless: sum('sizeless'), hosts: sum('hosts'), inActiveDialog: undefined };
    }
  }
  return out;
}

const STATUS_TEXT = {
  pass: 'Exactly one visible match',
  // Decision 129: one visible element among several matches is not an unconditional pass.
  passFiltered: 'One visible match, only with a visibility filter',
  none: 'No match',
  hidden: 'Matches are all hidden',
  multiple: 'More than one visible match',
  inaccessible: 'Context not accessible',
  noFrame: 'Frame not found or not accessible',
  wrongPage: 'On another page', // decision T13: no fault of the locator
  wrongDialog: 'Not in the dialog',
};

/**
 * Owner decision 33 The verdict for one locator. `ok` means exactly one visible match in the right frame, page and
 * dialog; `confirmed` also needs a known page (a fix is accepted only then).
 * @param {any} result merged frame result, or undefined when no frame answered
 * @param {{pages:string[]|null, dialog:boolean|null, source:string}} expected
 * @param {string} tabUrl
 */
export function judge(result, expected, tabUrl, cfg) {
  const checks = { frame: 'ok', page: 'unknown', dialog: 'n/a' };
  if (!result) {
    return { status: 'noFrame', ok: false, confirmed: false, text: STATUS_TEXT.noFrame, detail: 'No frame on this page matches the locator\'s frame path, or the frame cannot be scripted.', checks: { ...checks, frame: 'missing' }, total: 0, visible: 0, uniqueness: null };
  }
  // Decision 129: total and visible stay apart. One match of one is unique; one visible among several needs a filter.
  const uniqueness = result.visible === 1 ? (result.total === 1 ? 'unique' : 'visibleOnly') : null;
  const counts = { total: result.total, visible: result.visible, uniqueness, ...pick(result, ['sizeless', 'hosts', 'inActiveDialog']) };
  let status = result.status;
  let detail = result.note || '';
  if (expected.source === 'framed') checks.page = 'framed';
  else if (expected.pages) {
    const here = pageKey(tabUrl, cfg);
    checks.page = expected.pages.includes(here) ? 'ok' : 'wrong';
    if (checks.page === 'wrong') { status = 'wrongPage'; detail = `Recorded on the ${expected.pages.map(pageLabel).join(' or ')}; the tab shows the ${pageLabel(here)}.`; }
  }
  if (expected.dialog === true) {
    checks.dialog = result.inDialog === false ? 'wrong' : result.inDialog ? 'ok' : 'unknown';
    if (status === 'pass' && checks.dialog === 'wrong') { status = 'wrongDialog'; detail = 'Recorded inside a dialog; the match on the page is not in an open dialog. Open the dialog first.'; }
  }
  const ok = status === 'pass';
  const confirmed = ok && (checks.page === 'ok' || checks.page === 'framed');
  // Owner decision 36: one visible match on a page that cannot be checked is still unresolved.
  if (ok && !confirmed) {
    detail = 'The recording does not show which page this element is on, so the page could not be checked.';
    return { status, ok, confirmed, text: `Unresolved, page not checked: ${result.text}`, detail, checks, ...counts };
  }
  const seenAs = status === 'none' && result.seenAs && result.seenAs.length ? { seenAs: result.seenAs } : {};
  const head = status === 'pass' && uniqueness === 'visibleOnly' ? STATUS_TEXT.passFiltered : STATUS_TEXT[status] || status;
  return { status, ok, confirmed, ...(status === 'wrongPage' ? { pages: expected.pages } : {}), text: result.status === status ? `${head}: ${result.text}` : STATUS_TEXT[status], detail, checks, ...counts, ...seenAs };
}

/** The keys of an object that are set (not undefined or 0). */
function pick(o, keys) {
  const out = {};
  for (const k of keys) if (o[k] != null && o[k] !== 0) out[k] = o[k];
  // inActiveDialog 0 is a fact worth keeping: none of the visible matches is in the open dialog.
  if (o.inActiveDialog === 0) out.inActiveDialog = 0;
  return out;
}

/**
 * Owner decision 129 What a script needs for this result, in the panel only (like `seenAsText`, it is not part of
 * `detail`, which goes into the Fix with AI request). Never proposes `.first()`, `.last()` or a position: the generated
 * code filters by visibility, or the locator must change.
 * @param {{total?:number, visible?:number, uniqueness?:string|null, sizeless?:number, hosts?:number, inActiveDialog?:number}} [res]
 */
export function visibilityNote(res) {
  if (!res) return '';
  const out = [];
  if (res.uniqueness === 'visibleOnly') {
    out.push(`Only with a visibility filter: ${res.total} elements match, 1 of them visible. In Playwright an action on the unfiltered locator fails in strict mode; it works with .filter({ visible: true }). In Selenium the visibleUnique helper keeps displayed elements only, and Selenium can count an element without a size as displayed.`);
  }
  if (res.sizeless) out.push(`${res.sizeless} ${res.sizeless === 1 ? 'match is' : 'matches are'} shown by CSS but ${res.sizeless === 1 ? 'has' : 'have'} no width or no height, so a script does not count ${res.sizeless === 1 ? 'it' : 'them'} as visible.`);
  if (res.hosts) out.push(`${res.hosts === 1 ? 'One match is' : `${res.hosts} matches are`} the component around the control (no size of its own, its content is drawn): point the locator at the control inside it.`);
  if (res.inActiveDialog != null && res.visible > 1) out.push(`${res.inActiveDialog} of the ${res.visible} visible matches ${res.inActiveDialog === 1 ? 'is' : 'are'} in the open dialog; the others are on the page behind it.`);
  return out.join(' ');
}

/**
 * Owner decision 112 Why a locator with the right label finds nothing: the name a script compares is another one. Shown in
 * the panel only. It is not part of `detail`, because that text goes into the Fix with AI request (decision 114).
 * @param {{seenAs?:string[]}} res
 */
export function seenAsText(res) {
  const names = (res && res.seenAs) || [];
  if (!names.length) return '';
  return `The page shows this label, but a script looks for the exact name, and here that is ${names.map((n) => `"${n}"`).join(' or ')}.`;
}

/**
 * Decision T13 The results to show after a check: a locator of another page keeps the result of the page where it was
 * checked earlier in the same run (`earlier`), because opening the next page of the journey says nothing about it.
 * @param {Record<string, any>|null} before the results shown so far
 * @param {Record<string, any>} now the results of this check
 * @param {boolean} [samePage] the earlier check was on the page that is open now (a check of some locators only)
 */
export function carryResults(before, now, samePage = false) {
  const out = { ...now };
  for (const [id, old] of Object.entries(before || {})) {
    if (old.status === 'wrongPage') continue;
    if (!out[id]) out[id] = samePage ? old : { ...old, earlier: true };
    else if (out[id].status === 'wrongPage') out[id] = { ...old, earlier: true, pages: out[id].pages };
  }
  return out;
}

/**
 * Decision T13 The line above the results: the locators of the open page, then those of other pages with the pages still
 * to open.
 * @param {Record<string, any>} results carryResults()
 * @param {string[]} ids the locators the line is about
 * @param {string} [what] what they are, for a check of some locators only
 */
export function verifySummary(results, ids, what = '') {
  const all = ids.map((id) => results[id]).filter(Boolean);
  const elsewhere = all.filter((r) => r.earlier || r.status === 'wrongPage');
  const here = all.filter((r) => !elsewhere.includes(r));
  const n = (k) => `${k} locator${k === 1 ? '' : 's'}`;
  const kind = what ? ` ${what}` : '';
  const head = here.length ? `${here.filter((r) => r.confirmed).length} of ${n(here.length)}${kind} on this page pass${here.length === 1 ? 'es' : ''}.` : `None of the ${n(all.length)}${kind} is on this page.`;
  if (!elsewhere.length) return head;
  const passed = elsewhere.filter((r) => r.confirmed).length;
  const open = elsewhere.filter((r) => !r.earlier);
  const pages = [...new Set(open.flatMap((r) => (r.pages || []).slice(0, 1)))];
  const rest = `${elsewhere.length} belong${elsewhere.length === 1 ? 's' : ''} to other pages${passed ? `, ${passed} passed there` : ''}.`;
  return `${head} ${rest}${pages.length ? ` To check the rest, open and verify: ${pages.slice(0, 4).join(', ')}${pages.length > 4 ? ` and ${pages.length - 4} more` : ''}.` : ''}`;
}

/**
 * Owner decisions 33 and 36 Why a proposed fix cannot be accepted, and what makes it acceptable. Acceptance needs a
 * live check on the recorded page; the user's word that the page is right never replaces it.
 * @param {{checked?:boolean, ok?:boolean, confirmed?:boolean, status?:string, checks?:{page?:string}}} v the live
 *   verification of the proposed locator
 * @returns {string} '' when the fix is confirmed
 */
export function acceptanceHelp(v) {
  if (!v || v.confirmed) return '';
  if (!v.checked) return 'To accept a fix, open the page where this element was recorded in this tab, then run Fix with AI again so the new locator can be checked there.';
  if (v.status === 'wrongPage') return 'To accept a fix, open the page where this element was recorded, run Verify locators there, then run Fix with AI again.';
  if (v.ok && v.checks && v.checks.page === 'unknown') {
    return 'The recording does not show which page this element is on, so the fix cannot be accepted on any page. It becomes acceptable once the recording has a step on this element: record that step, generate the scripts again, then verify on that page.';
  }
  return 'To accept a fix, it must match exactly one visible element on the recorded page. Try again for another proposal, or rerun Verify locators after the page has changed.';
}
