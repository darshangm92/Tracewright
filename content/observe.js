// REC-06 auto observations: pure helpers that classify page nodes against `siteConfig.observe` and read toast text and
// variant, dialog titles, page error summaries and field error text. The DOM wiring is in content.js.
//
// Dual script: no import/export. Runs as a classic content script and as an ES module (shared/dual.js).
(function (root) {
  'use strict';
  const TW = (root.TW = root.TW || {});

  /** REC-06 observation kinds, in the order nodes are checked. */
  const OBS_KINDS = ['fieldError', 'errorSummary', 'toast', 'spinner', 'modal'];
  const OBS_TEXT_MAX = 300;
  const TOAST_VARIANTS = ['success', 'error', 'warning', 'info'];

  function clean(s, max) {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const m = max || OBS_TEXT_MAX;
    return t.length > m ? t.slice(0, m) : t;
  }

  function textOf(el) {
    if (!el) return '';
    return clean(el.innerText != null ? el.innerText : el.textContent);
  }

  /** REC-06 The selectors configured for each kind (`observe.errorSummarySelectors` for page errors, decision 15). */
  function selectorsFor(cfg, kind) {
    const o = (cfg && cfg.observe) || {};
    if (kind === 'errorSummary') return o.errorSummarySelectors || [];
    return o[kind] || [];
  }

  function safeMatches(el, sel) {
    try { return !!(el.matches && el.matches(sel)); } catch { return false; }
  }

  function safeAll(node, sel) {
    try { return node.querySelectorAll ? Array.from(node.querySelectorAll(sel)) : []; } catch { return []; }
  }

  function contains(a, b) {
    return a !== b && !!(a.contains && a.contains(b));
  }

  /**
   * REC-06 Elements matching any selector, in or under an added node. Nested matches are collapsed to the outermost
   * one, so an alert that wraps a status element is one message.
   */
  function findMatches(node, selectors) {
    const found = [];
    for (const sel of selectors || []) {
      if (safeMatches(node, sel) && !found.includes(node)) found.push(node);
      for (const el of safeAll(node, sel)) if (!found.includes(el)) found.push(el);
    }
    return found.filter((el) => !found.some((other) => contains(other, el)));
  }

  /** The ids an element names in one attribute. */
  function idsOf(el, attr) {
    return String((el.getAttribute && el.getAttribute(attr)) || '').split(/\s+/).filter(Boolean);
  }

  function byId(rootNode, id) {
    if (rootNode && rootNode.getElementById) return rootNode.getElementById(id);
    return safeAll(rootNode, `[id="${id.replace(/["\\]/g, '\\$&')}"]`)[0] || null;
  }

  /**
   * REC-06 The error elements of the invalid controls around an added node: what `aria-errormessage` names, else what
   * `aria-describedby` names, when that element is the node or inside it (or the node was added inside it).
   * @returns {{el:Element, control:Element}[]}
   */
  function fieldErrors(node, cfg) {
    const rootNode = node.getRootNode ? node.getRootNode() : null;
    const out = [];
    for (const sel of ((cfg && cfg.observe) || {}).invalidControl || []) {
      for (const control of safeAll(rootNode, sel)) {
        const own = idsOf(control, 'aria-errormessage');
        for (const id of own.length ? own : idsOf(control, 'aria-describedby')) {
          const el = byId(rootNode, id);
          if (el && (el === node || contains(node, el) || contains(el, node)) && !out.some((x) => x.el === el)) out.push({ el, control });
        }
      }
    }
    return out;
  }

  /** The selector of an error element: its own id when that is stable, else its alert role; '' when it has neither. */
  function errorSelector(el, cfg) {
    const id = el.getAttribute && el.getAttribute('id');
    const unstable = ((cfg && cfg.unstablePatterns) || []).some((p) => { try { return new RegExp(p, 'i').test(id || ''); } catch { return false; } });
    if (id && !unstable && /^[A-Za-z_][\w-]*$/.test(id)) return `#${id}`;
    return safeMatches(el, '[role="alert"]') ? '[role="alert"]' : '';
  }

  const hasEditable = (el) => safeAll(el, 'input,select,textarea').length > 0;
  const related = (a, b) => a === b || contains(a, b) || contains(b, a);

  /**
   * REC-06 Observations an added node starts: [{kind, el, selector}]. A node can hold several kinds (a dialog that
   * already shows a field error). One element is one message: a field error first, then an error summary (an alert in a
   * form or dialog), then a toast (any other alert or status, or an element added to a live region). A busy indicator
   * with the status role is a spinner, not a toast. Every selector comes from config.
   */
  function classify(node, cfg) {
    const out = [];
    const o = (cfg && cfg.observe) || {};
    const messages = [];
    const pick = (sels, el) => sels.find((s) => safeMatches(el, s)) || sels[0];
    const add = (kind, el, selector) => {
      if (messages.some((m) => related(m, el))) return;
      messages.push(el);
      out.push({ kind, el, selector });
    };
    const spins = findMatches(node, selectorsFor(cfg, 'spinner')).filter((el) => !hasEditable(el));
    for (const { el } of fieldErrors(node, cfg)) add('fieldError', el, errorSelector(el, cfg));
    const busy = (el) => (o.spinner || []).some((s) => safeMatches(el, s)) || (!safeMatches(el, '[role="alert"]') && spins.some((s) => contains(el, s)));
    for (const kind of ['errorSummary', 'toast']) {
      const sels = selectorsFor(cfg, kind);
      for (const el of findMatches(node, sels)) if (!busy(el)) add(kind, el, pick(sels, el));
    }
    // An element added inside a live region that was already there: the region announces it.
    const live = o.liveRegions || [];
    const parent = node.parentElement;
    const region = live.length && parent && parent.closest ? parent.closest(live.join(',')) : null;
    if (region && !busy(node) && !hasEditable(node)) {
      const sums = selectorsFor(cfg, 'errorSummary');
      const inForm = sums.some((s) => safeMatches(region, s));
      add(inForm ? 'errorSummary' : 'toast', node, pick(inForm ? sums : live, region));
    }
    // A toast's own countdown bar is not a wait.
    for (const el of spins) if (!messages.some((m) => contains(m, el))) out.push({ kind: 'spinner', el, selector: pick(selectorsFor(cfg, 'spinner'), el) });
    for (const el of findMatches(node, selectorsFor(cfg, 'modal'))) out.push({ kind: 'modal', el, selector: pick(selectorsFor(cfg, 'modal'), el) });
    return out;
  }

  /** REC-06 / decision 15 Toast variant from `observe.toastSelectors`, on the toast element or inside it; '' if none. */
  function toastVariant(el, cfg) {
    const map = (cfg && cfg.observe && cfg.observe.toastSelectors) || {};
    for (const variant of TOAST_VARIANTS) {
      for (const sel of map[variant] || []) {
        if (safeMatches(el, sel) || safeAll(el, sel).length) return variant;
      }
    }
    return '';
  }

  /**
   * REC-06 Toast message: the first `observe.toastText` element inside the toast, else the toast's own text without the
   * text of its buttons (Close, Undo). '' means "not rendered yet".
   */
  function toastText(el, cfg) {
    const sels = (cfg && cfg.observe && cfg.observe.toastText) || [];
    let holder = false;
    for (const sel of sels) {
      const hit = safeAll(el, sel)[0];
      if (!hit) continue;
      holder = true;
      const t = textOf(hit);
      if (t) return t;
    }
    if (holder) return '';
    let text = textOf(el);
    for (const b of safeAll(el, 'button,[role="button"]')) {
      const t = textOf(b);
      const at = t ? text.lastIndexOf(t) : -1;
      if (at >= 0) text = clean(text.slice(0, at) + text.slice(at + t.length));
    }
    return text;
  }

  /** REC-06 Dialog title: aria-labelledby, then aria-label, then the first heading inside it. */
  function modalTitle(el) {
    const ids = String((el.getAttribute && el.getAttribute('aria-labelledby')) || '').trim();
    if (ids) {
      const rootNode = el.getRootNode ? el.getRootNode() : null;
      const parts = ids.split(/\s+/).map((id) => {
        const ref = rootNode && rootNode.getElementById ? rootNode.getElementById(id) : safeAll(rootNode || el, `[id="${id.replace(/"/g, '\\"')}"]`)[0];
        return textOf(ref);
      }).filter(Boolean);
      if (parts.length) return clean(parts.join(' '));
    }
    const al = el.getAttribute && el.getAttribute('aria-label');
    if (al && al.trim()) return clean(al);
    const h = safeAll(el, 'h1,h2,h3,[role="heading"]')[0];
    return textOf(h);
  }

  /**
   * REC-06 Label of the field a field-level error belongs to: the invalid control's own label, else the first ancestor of
   * the error text that holds a label from `field.label`, at most 6 levels up.
   */
  function fieldLabelFor(el, cfg) {
    const hit = el.getRootNode ? fieldErrors(el, cfg).find((x) => x.el === el) : null;
    if (hit) {
      const c = hit.control;
      const r = c.getRootNode ? c.getRootNode() : null;
      const named = idsOf(c, 'aria-labelledby').map((id) => textOf(byId(r, id))).filter(Boolean).join(' ')
        || (c.getAttribute('aria-label') || '') || (c.labels && c.labels[0] ? textOf(c.labels[0]) : '');
      const t = clean(named.replace(/^\*\s*|\s*\*$/g, ''), 80);
      if (t) return t;
    }
    const labels = (cfg && cfg.field && cfg.field.label) || ['label'];
    let node = el.parentElement;
    for (let i = 0; node && i < 6; i++, node = node.parentElement) {
      for (const sel of labels) {
        const l = safeAll(node, sel).find((x) => x !== el && !contains(el, x));
        const t = clean(textOf(l).replace(/^\*\s*/, ''), 80);
        if (t) return t;
      }
    }
    return '';
  }

  /**
   * REC-06 Read an observation from its element. Returns null while the text is not rendered yet (a framework can
   * fill toasts and dialogs after inserting them); the caller retries.
   */
  function readObservation(kind, el, cfg) {
    if (kind === 'toast') {
      const text = toastText(el, cfg);
      return text ? { kind, text, variant: toastVariant(el, cfg) } : null;
    }
    if (kind === 'modal') {
      const title = modalTitle(el);
      return title ? { kind, title } : null;
    }
    if (kind === 'errorSummary') {
      const text = textOf(el);
      return text ? { kind, text } : null;
    }
    if (kind === 'fieldError') {
      const text = textOf(el);
      return text ? { kind, text, field: fieldLabelFor(el, cfg) } : null;
    }
    return null;
  }

  /** REC-06 Validate an `observe` event from a content script before it is stored (worker side). */
  function normalizeObservation(e) {
    if (!e || e.type !== 'observe' || !OBS_KINDS.includes(e.kind)) return null;
    const out = { ...e, auto: true, target: null };
    for (const k of ['text', 'title', 'field', 'selector']) if (k in out) out[k] = clean(out[k]);
    if ('variant' in out && !TOAST_VARIANTS.includes(out.variant)) out.variant = '';
    if (e.kind === 'spinner') out.durationMs = Math.max(0, Math.round(Number(e.durationMs) || 0));
    return out;
  }

  TW.observe = {
    OBS_KINDS, TOAST_VARIANTS, OBS_TEXT_MAX,
    selectorsFor, findMatches, classify, fieldErrors, toastVariant, toastText, modalTitle, fieldLabelFor, readObservation,
    normalizeObservation,
  };
})(globalThis);
