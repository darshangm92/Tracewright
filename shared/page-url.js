// The site a page belongs to, and what its URL says (path, record ID, route). Pure: no chrome.* and no DOM.
// Dual script: no import/export.
(function (root) {
  'use strict';
  const TW = (root.TW = root.TW || {});

  /** Deep-merge user overrides into the default config. Arrays are replaced, not merged. */
  function mergeConfig(base, overrides) {
    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return base;
    const out = Array.isArray(base) ? base.slice() : { ...base };
    for (const [k, v] of Object.entries(overrides)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) {
        out[k] = mergeConfig(base[k], v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  function safeUrl(url) {
    try { return new URL(url); } catch { return null; }
  }

  /**
   * Decision 163 The site of a TOP frame URL. `kind`: 'local' (this computer: no permission or confirmation needed),
   * 'site' (any other http or https page) or 'none' (a browser page, a file: never recorded).
   * @param {string} url
   * @returns {{kind:'local'|'site'|'none', host:string, origin:string}}
   */
  function detectSite(url) {
    const u = safeUrl(url);
    if (!u || !/^https?:$/.test(u.protocol)) return { kind: 'none', host: '', origin: '' };
    const host = u.hostname.toLowerCase();
    return { kind: host === 'localhost' || host === '127.0.0.1' ? 'local' : 'site', host, origin: u.origin };
  }

  /**
   * Decision 163 May this site be recorded? A local page always; any other site only after the user confirmed, once, that
   * it is a test environment. The confirmation belongs to the exact origin (scheme, host and port).
   * @param {{kind:string, origin:string}} site
   * @param {{origin:string, confirmedAt:number}[]} sites the confirmed sites
   */
  function siteAllowed(site, sites) {
    if (!site || site.kind === 'none') return false;
    if (site.kind === 'local') return true;
    return (sites || []).some((s) => s && s.origin === site.origin && s.confirmedAt > 0);
  }

  /** Badge text of the Record tab. */
  function badgeLabel(site, allowed) {
    if (!site || site.kind === 'none') return 'Not a web page';
    if (site.kind === 'local') return 'Local page';
    return allowed ? 'Test site' : 'Not allowed yet';
  }

  /** The Chrome match pattern of a site: permissions and content scripts go by host, never by port. */
  function sitePattern(origin) {
    const u = safeUrl(origin);
    return u && /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.hostname}/*` : '';
  }

  /** Is a path segment or a parameter value the ID of one record? */
  function isRecordId(s, cfg) {
    const c = cfg || TW.siteConfig;
    return typeof s === 'string' && (c.recordIdPatterns || []).some((p) => { try { return new RegExp(p, 'i').test(s); } catch { return false; } });
  }

  /** "orders" -> "order", "entries" -> "entry", "address" stays. */
  function singular(word) {
    const w = String(word || '');
    if (/ies$/i.test(w) && w.length > 4) return `${w.slice(0, -3)}y`;
    if (/(?:ss|us|is)$/i.test(w) || w.length < 4) return w;
    if (/(?:ch|sh|x|ss)es$/i.test(w)) return w.slice(0, -2);
    return w.replace(/s$/i, '');
  }

  /**
   * What a URL says about its page.
   * @param {string} url
   * @param {object} [cfg]
   * @returns {{path:string, route:string, segments:string[], recordId:string, collection:string, resource:string, isNew:boolean}}
   *   `path` includes a hash route (#/orders); `route` is the path with ":id" for every record ID; `recordId` is the last
   *   one; `collection` is the segment before it (or before "new"), `resource` its singular form
   */
  function parsePageUrl(url, cfg) {
    const c = cfg || TW.siteConfig;
    const out = { path: '', route: '', segments: [], recordId: '', collection: '', resource: '', isNew: false };
    const u = safeUrl(url);
    if (!u || !/^https?:$/.test(u.protocol)) return out;
    const hash = /^#!?\//.test(u.hash) ? u.hash.replace(/^#!?/, '').split('?')[0] : '';
    const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
    const base = dec(u.pathname).replace(/\/+$/, '');
    out.path = `${base}${hash ? `/#${dec(hash).replace(/\/+$/, '')}` : ''}` || '/';
    const segs = out.path.split('/').filter((s) => s && s !== '#');
    out.segments = segs;
    segs.forEach((s, i) => { if (i > 0 && isRecordId(s, c)) { out.recordId = s; out.collection = segs[i - 1]; } });
    out.route = `/${segs.map((s, i) => (i > 0 && isRecordId(s, c) ? ':id' : s)).join('/')}`;
    const last = (segs[segs.length - 1] || '').toLowerCase();
    if (segs.length > 1 && (c.newPageSegments || []).includes(last)) { out.isNew = true; out.recordId = ''; out.collection = segs[segs.length - 2]; }
    if (out.isNew && isRecordId(out.collection, c)) out.collection = segs[segs.length - 3] || '';
    out.resource = singular(out.collection).toLowerCase();
    return out;
  }

  TW.pageUrl = { mergeConfig, detectSite, siteAllowed, badgeLabel, sitePattern, isRecordId, singular, parsePageUrl };
})(globalThis);
