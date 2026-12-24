// AUTO-03 Page Object Model: the page classes a recording needs, one per route of the app (/orders, /orders/new,
// /orders/:id), with the steps each one owns. Computed in code and stated in the prompt, so the model does not choose
// the split. Pure module.
import { pageUrl } from './dual.js';

/** "line-items" -> "LineItems", "orders" -> "Orders", "FAQ" -> "Faq". */
export function pascalName(s) {
  const parts = String(s || '').split(/[^A-Za-z0-9]+/).filter(Boolean);
  return parts.map((p) => (p === p.toUpperCase() && p.length > 1 ? p.charAt(0) + p.slice(1).toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1))).join('');
}

const NAME_PARTS_MAX = 3;

/** The route's words for a name: the collection before a record ID in the singular, a file's extension and "index" left out. */
function routeWords(route) {
  const segs = String(route || '').split('/').filter(Boolean);
  const words = [];
  segs.forEach((s, i) => {
    if (s === ':id') return;
    const w = s.replace(/\.(?:html?|php|aspx?|jsp|do)$/i, '');
    if (!w || /^index$/i.test(w)) return;
    words.push(segs[i + 1] === ':id' ? pageUrl.singular(w) : w);
  });
  return words.slice(-NAME_PARTS_MAX);
}

/** A short name for the page a URL or a snapshot's path shows ("order", "orders-new"), or ''. For file names. */
export function pageName(context) {
  const path = context && context.path;
  return path ? routeWords(pageUrl.parsePageUrl(`http://localhost${path}`).route).join('-').toLowerCase() : '';
}

/**
 * AUTO-03 The page class for one event. A step in a frame belongs to the frame's own page.
 * @returns {{className:string, route:string}}
 */
export function pageFor(e, cfg) {
  const p = pageUrl.parsePageUrl((e && e.url) || '', cfg);
  if (!p.route) return { className: 'AppPage', route: 'other' };
  const name = pascalName(routeWords(p.route).join('-'));
  if (!name) return { className: 'HomePage', route: p.route };
  return { className: `${/^\d/.test(name) ? 'Page' : ''}${name.replace(/Page$/, '')}Page`, route: p.route };
}

/**
 * AUTO-03 The page classes in order of first use, each with the recorded step numbers it owns. Step numbers are the
 * positions in `events` (1-based), the same numbering the automation prompt uses.
 * @param {any[]} events the events sent (after ignored and login steps are removed, within the step cap)
 * @param {any} cfg effective site config
 * @returns {{className:string, route:string, steps:number[]}[]}
 */
export function pageClasses(events, cfg) {
  const out = new Map();
  let last = null;
  (events || []).forEach((e, i) => {
    // Notes and observations belong to the page the user was on.
    const p = (e.type === 'note' || e.type === 'observe') && last ? last : pageFor(e, cfg);
    last = p;
    if (!out.has(p.className)) out.set(p.className, { ...p, steps: [] });
    out.get(p.className).steps.push(i + 1);
  });
  return [...out.values()];
}

/** AUTO-03 / AUTO-10 Where a page class goes, per language (the reference's layout wins when there is one). */
export function pageFilePath(className, language) {
  switch (language) {
    case 'TypeScript': return `pages/${className}.ts`;
    case 'JavaScript': return `pages/${className}.js`;
    case 'Python': return `pages/${className.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()}.py`;
    case 'Java': return `src/test/java/pages/${className}.java`;
    default: return `Pages/${className}.cs`;
  }
}
