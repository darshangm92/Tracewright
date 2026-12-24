// REC-13 interactions (hover, drag, upload, date pickers) and REC-14 grid edits. DOM reading is kept thin; the decisions
// are pure functions that take plain data, so they are unit-tested in Node. Every selector comes from `siteConfig`.
//
// Dual script: no import/export. Runs as a classic content script and as an ES module (shared/dual.js).
(function (root) {
  'use strict';
  const TW = (root.TW = root.TW || {});

  /** REC-13 hover: rest time, the window for a popup to appear, the popup roles. */
  const HOVER_REST_MS = 600;
  const HOVER_POPUP_MS = 1000;
  const POPUP_ROLES = ['menu', 'tooltip', 'dialog'];
  /** REC-13 pointer drag: minimum movement in CSS pixels. */
  const DRAG_MIN_PX = 30;
  const CELL_TEXT_MAX = 120;

  const lower = (s) => String(s == null ? '' : s).trim().toLowerCase();
  function clean(s, max) {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const m = max || CELL_TEXT_MAX;
    return t.length > m ? t.slice(0, m) : t;
  }

  function safeMatches(el, sel) {
    try { return !!(el && el.matches && el.matches(sel)); } catch { return false; }
  }
  function matchesAny(el, sels) {
    return (sels || []).some((s) => safeMatches(el, s));
  }
  function safeAll(node, sel) {
    try { return node && node.querySelectorAll ? Array.from(node.querySelectorAll(sel)) : []; } catch { return []; }
  }

  /** Nearest ancestor-or-self matching any selector, crossing shadow boundaries. */
  function closestAny(el, sels) {
    let node = el;
    while (node) {
      if (node.nodeType === 1 && matchesAny(node, sels)) return node;
      node = composedParent(node);
    }
    return null;
  }

  // ------------------------------------------------------------------ open shadow roots (REC-14)
  // A grid built from web components can keep its header, every row and every cell in a shadow root of its own. A plain
  // querySelectorAll finds none of them, `matches` cannot see an ancestor in another tree, and Node.contains is false
  // across a boundary. These helpers walk open shadow roots; in a page without any they give the plain results.

  /** The parent across a shadow boundary: parentElement, else the shadow host (open or closed). */
  function composedParent(node) {
    if (!node) return null;
    if (node.parentElement) return node.parentElement;
    const r = node.getRootNode && node.getRootNode();
    return r && r !== node && r.host ? r.host : null;
  }

  /** Is `b` the element `a` or inside it, crossing shadow boundaries? */
  function composedContains(a, b) {
    for (let n = b; n; n = composedParent(n)) if (n === a) return true;
    return false;
  }

  /**
   * Split a selector list at top-level commas, and each selector at its top-level descendant combinators: whitespace
   * outside quotes, brackets and parentheses that is not next to `>`, `+` or `~`.
   * 'row-actions button[name="Copy row"]' gives [['row-actions', 'button[name="Copy row"]']].
   * @returns {string[][]}
   */
  function selectorParts(sel) {
    const s = String(sel == null ? '' : sel).trim();
    const lists = [[]];
    let cur = '';
    let depth = 0;
    let quote = '';
    const push = () => { if (cur.trim()) lists[lists.length - 1].push(cur.trim()); cur = ''; };
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (quote) {
        cur += ch;
        if (ch === '\\' && i + 1 < s.length) cur += s[++i];
        else if (ch === quote) quote = '';
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
      if (ch === '\\' && i + 1 < s.length) { cur += ch + s[++i]; continue; }
      if (ch === '[' || ch === '(') depth++;
      else if (ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
      if (depth === 0 && ch === ',') { push(); lists.push([]); continue; }
      if (depth === 0 && /\s/.test(ch)) {
        let j = i;
        while (j < s.length && /\s/.test(s[j])) j++;
        const prev = cur.trimEnd().slice(-1);
        if (j >= s.length || '>+~'.includes(s[j]) || (prev && '>+~'.includes(prev))) cur += ' ';
        else push();
        i = j - 1;
        continue;
      }
      cur += ch;
    }
    push();
    return lists.filter((l) => l.length);
  }

  /**
   * Does `el` match `sel`, letting a descendant combinator cross shadow boundaries? 'row-actions button[name=x]'
   * matches a button inside the shadow root of a row-actions element. Within one tree this is `el.matches(sel)`.
   */
  function matchesComposed(el, sel) {
    if (!el || el.nodeType !== 1) return false;
    if (safeMatches(el, sel)) return true;
    for (const segs of selectorParts(sel)) {
      if (segs.length < 2 || !safeMatches(el, segs[segs.length - 1])) continue;
      let node = el;
      let ok = true;
      for (let i = segs.length - 2; i >= 0 && ok; i--) {
        node = composedParent(node);
        while (node && !safeMatches(node, segs[i])) node = composedParent(node);
        ok = !!node;
      }
      if (ok) return true;
    }
    return false;
  }

  /** The node, then every open shadow root under it (the node's own first). */
  function treesUnder(node) {
    const out = [node];
    if (node.nodeType === 1 && node.shadowRoot) out.push(node.shadowRoot);
    for (let i = 0; i < out.length; i++) for (const n of safeAll(out[i], '*')) if (n.shadowRoot) out.push(n.shadowRoot);
    return out;
  }

  /** Shadow-including tree order (a shadow root comes right after its host, before the host's children). */
  function composedOrder(a, b) {
    if (a === b) return 0;
    const chain = (n) => { const c = []; for (let x = n; x; x = x.parentNode || x.host || null) c.push(x); return c.reverse(); };
    const ca = chain(a);
    const cb = chain(b);
    let i = 0;
    while (i < ca.length && i < cb.length && ca[i] === cb[i]) i++;
    if (i === ca.length) return -1;
    if (i === cb.length) return 1;
    if (ca[i].nodeType === 11) return -1;
    if (cb[i].nodeType === 11) return 1;
    return ca[i].compareDocumentPosition(cb[i]) & 4 ? -1 : 1;
  }

  /**
   * Elements under `node` matching any of the selectors, through open shadow roots (descendant combinators may cross
   * them), in shadow-including tree order. Like querySelectorAll, the node itself is not included.
   * @param {Node} node
   * @param {string[]} sels
   * @returns {Element[]}
   */
  function deepAll(node, sels) {
    if (!node) return [];
    const found = new Set();
    for (const tree of treesUnder(node)) {
      for (const sel of sels || []) {
        for (const segs of selectorParts(sel)) {
          for (const n of safeAll(tree, segs[segs.length - 1])) {
            if (!found.has(n) && (segs.length === 1 || matchesComposed(n, sel))) found.add(n);
          }
        }
      }
    }
    return [...found].sort(composedOrder);
  }

  function textOf(el) {
    if (!el) return '';
    return clean(el.innerText != null ? el.innerText : el.textContent);
  }

  // ------------------------------------------------------------------ pure decisions

  /**
   * REC-14 Pick the row key and label from a row's cells (plain data). The key is the first cell whose column
   * (header text or field) is listed in `rowKeyColumns`, in list order; else `aria-rowindex`.
   * @param {{header:string, field:string, text:string}[]} cells
   * @param {string|null} ariaRowIndex
   * @param {{rowKeyColumns:string[], rowLabelColumns:string[]}} gridCfg
   * @param {(cell:{header:string, field:string, text:string, editable?:boolean})=>boolean} [masked] decision 131: cells
   *   whose value is masked
   * @returns {{rowKey:string, rowKeyFrom:'column'|'aria-rowindex'|'', rowKeyColumn:string, rowLabel:string}}
   */
  function chooseRowKey(cells, ariaRowIndex, gridCfg, masked) {
    // SEC-02 decision 131: a cell whose value is masked (a sensitive column, or a typed value under "Mask all typed values")
    // never names a row, and neither does a masked placeholder; the next configured column or the row index is used.
    const hidden = (x) => x.text === '<MASKED>' || (typeof masked === 'function' && masked(x));
    const find = (names) => {
      for (const n of names || []) {
        const c = cells.find((x) => x.text && !hidden(x) && (lower(x.header) === lower(n) || lower(x.field) === lower(n)));
        if (c) return { cell: c, column: n };
      }
      return null;
    };
    const key = find(gridCfg.rowKeyColumns);
    const label = find(gridCfg.rowLabelColumns);
    if (key) {
      return { rowKey: key.cell.text, rowKeyFrom: 'column', rowKeyColumn: key.cell.header || key.cell.field, rowLabel: label && label.cell !== key.cell ? label.cell.text : '' };
    }
    if (label) {
      return { rowKey: label.cell.text, rowKeyFrom: 'column', rowKeyColumn: label.cell.header || label.cell.field, rowLabel: '' };
    }
    if (ariaRowIndex) return { rowKey: `row ${ariaRowIndex}`, rowKeyFrom: 'aria-rowindex', rowKeyColumn: '', rowLabel: '' };
    return { rowKey: '', rowKeyFrom: '', rowKeyColumn: '', rowLabel: '' };
  }

  /** REC-13 Is a value a hover popup role? */
  function isPopupRole(role) {
    return POPUP_ROLES.includes(lower(role));
  }

  /** REC-13 Pointer drag distance. */
  function distance(a, b) {
    return Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0));
  }

  /** REC-14 Value of a grid control or cell, as recorded: checkboxes are "checked" / "unchecked". */
  function controlValue(el) {
    if (!el) return '';
    const tag = (el.tagName || '').toLowerCase();
    const type = lower(el.type);
    if (tag === 'input' && (type === 'checkbox' || type === 'radio')) return el.checked ? 'checked' : 'unchecked';
    if (el.getAttribute && el.getAttribute('aria-checked') != null) return el.getAttribute('aria-checked') === 'true' ? 'checked' : 'unchecked';
    if (tag === 'select') return clean(Array.from(el.selectedOptions || []).map((o) => o.textContent).join(', '));
    if ('value' in el && (tag === 'input' || tag === 'textarea')) return String(el.value);
    if (el.isContentEditable) return clean(el.innerText);
    return textOf(el);
  }

  // ------------------------------------------------------------------ DOM reading

  /** REC-13 The date picker container around an element, or null. */
  function datePickerOf(el, cfg) {
    const dp = (cfg && cfg.datePicker) || {};
    return closestAny(el, dp.containers || []);
  }

  /**
   * REC-13 Does a changed input belong to the same date field as a picker? True when the nearest field wrapper
   * (`datePicker.fields`) around the input also holds the picker.
   */
  function sameDateField(input, picker, cfg) {
    if (!input || !picker) return false;
    const dp = (cfg && cfg.datePicker) || {};
    for (const sel of dp.fields || []) {
      const f = closestAny(input, [sel]);
      if (f && (f.contains(picker) || (picker.getRootNode && picker.getRootNode().host && f.contains(picker.getRootNode().host)))) return true;
    }
    return false;
  }

  /** REC-14 The grid an element is in (crossing shadow roots), or null. Date pickers are not grids. */
  function gridOf(el, cfg) {
    if (datePickerOf(el, cfg)) return null;
    return closestAny(el, ((cfg && cfg.grid) || {}).roots || []);
  }

  function cellsOfRow(row, g) {
    // Direct cells of this row, through open shadow roots: not a cell inside another cell, not a nested row's cell.
    const all = deepAll(row, g.cells);
    return all.filter((c) => !all.some((o) => o !== c && composedContains(o, c)) && closestAny(c, g.rows || []) === row);
  }

  function headerCells(grid, g) {
    return deepAll(grid, g.headers);
  }

  /** Header text without sort hints and hidden helper text. */
  function headerText(h) {
    if (!h) return '';
    const al = h.getAttribute && h.getAttribute('aria-label');
    const t = textOf(h).replace(/^sort by:?\s*/i, '').replace(/\s*(sorted (ascending|descending)|click to sort.*)$/i, '');
    return clean(t || al || '');
  }

  /** The header for a cell: same `field`, same `aria-colindex`, else the same position. `heads`: headerCells(grid). */
  function headerFor(cell, row, heads, g) {
    const attr = g.columnFieldAttr || 'data-field';
    const field = cell.getAttribute(attr) || '';
    if (field) {
      const h = heads.find((x) => x.getAttribute(attr) === field);
      if (h) return { header: headerText(h), field };
    }
    const ci = cell.getAttribute('aria-colindex');
    if (ci) {
      const h = heads.find((x) => x.getAttribute('aria-colindex') === ci);
      if (h) return { header: headerText(h), field };
    }
    const idx = cellsOfRow(row, g).indexOf(cell);
    const headRow = heads.length ? closestAny(heads[0], g.rows || []) : null;
    const rowHeads = headRow ? heads.filter((x) => closestAny(x, g.rows || []) === headRow) : heads;
    return { header: idx >= 0 && rowHeads[idx] ? headerText(rowHeads[idx]) : '', field };
  }

  /**
   * REC-14 Where an element sits in a grid: row key and label, column header and field. Null when it is not inside a
   * grid row (for example the grid's own header or toolbar).
   * @returns {null|{grid:Element, gridName:string, row:Element, cell:Element|null, column:string, columnField:string,
   *   rowKey:string, rowKeyFrom:string, rowKeyColumn:string, rowLabel:string, isHeaderRow:boolean}}
   */
  /** Decision 131 Does a cell hold an editable control (its text or value is then a typed value)? */
  const EDITABLE_CELL = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea,[role=combobox],[role=textbox],[contenteditable=""],[contenteditable="true"]';
  function editableCell(c) {
    return deepAll(c, [EDITABLE_CELL]).length > 0;
  }

  function gridCellInfo(el, cfg, masked) {
    const g = (cfg && cfg.grid) || {};
    const grid = gridOf(el, cfg);
    if (!grid) return null;
    const row = closestAny(el, g.rows || []);
    if (!row || !composedContains(grid, row)) return { grid, gridName: gridName(grid), row: null, cell: null, column: '', columnField: '', rowKey: '', rowKeyFrom: '', rowKeyColumn: '', rowLabel: '', isHeaderRow: false };
    const heads = headerCells(grid, g);
    const isHeaderRow = heads.some((h) => composedContains(row, h));
    const cells = cellsOfRow(row, g);
    const attr = g.columnFieldAttr || 'data-field';
    const fieldCell = closestAny(el, [`[${attr}]`]);
    const cell = cells.find((c) => composedContains(c, el)) || (fieldCell && composedContains(row, fieldCell) ? fieldCell : null);
    const col = cell ? headerFor(cell, row, heads, g) : { header: '', field: '' };
    const plain = cells.map((c) => {
      const hf = headerFor(c, row, heads, g);
      return { header: hf.header, field: hf.field, text: textOf(c), editable: editableCell(c) };
    });
    const key = chooseRowKey(plain, row.getAttribute('aria-rowindex'), g, masked);
    return {
      grid, gridName: gridName(grid), row, cell,
      column: col.header, columnField: col.field || (fieldCell ? fieldCell.getAttribute(attr) || '' : ''),
      ...key, isHeaderRow,
    };
  }

  function gridName(grid) {
    const al = grid.getAttribute && grid.getAttribute('aria-label');
    if (al) return clean(al);
    const lb = grid.getAttribute && grid.getAttribute('aria-labelledby');
    if (lb && grid.getRootNode) {
      const r = grid.getRootNode();
      const n = r.getElementById ? r.getElementById(lb.split(/\s+/)[0]) : null;
      if (n) return textOf(n);
    }
    return '';
  }

  /** REC-14 Is this control a grid inline-edit trigger (an Edit button in a cell)? */
  function isEditTrigger(el, cfg) {
    return matchesAny(el, ((cfg && cfg.grid) || {}).editTriggers || []);
  }

  /** REC-13 Is an element a hover candidate: it, or its interactive ancestor, has aria-haspopup, aria-expanded or title. */
  function hoverCandidate(el) {
    for (let n = el, i = 0; n && n.nodeType === 1 && i < 4; n = n.parentElement, i++) {
      if (n.hasAttribute('aria-haspopup') || n.hasAttribute('aria-expanded') || n.hasAttribute('title')) return n;
    }
    return null;
  }

  /** REC-13 Visible popups (menu, tooltip, dialog) in the given roots. */
  function visiblePopups(roots, isVisible, ownHost) {
    const out = [];
    for (const r of roots) {
      for (const n of safeAll(r, POPUP_ROLES.map((x) => `[role="${x}"]`).join(','))) {
        if ((ownHost && ownHost(n)) || !isVisible(n)) continue;
        out.push(n);
      }
    }
    return out;
  }

  /**
   * SEC-02 decision 140 The data cells, in the grids of `roots`, whose column `sensitive({header, field})` calls sensitive
   * (a column sensitive by its header or its field API name). Date pickers and header rows are left out; a grid none of
   * whose headers or `field` values is sensitive is not walked. At most `max` cells are looked at: `over` says the limit
   * was reached, so the list may be incomplete. Decision 141 (F1): with `within`, only the cells inside that element (a
   * row, a container), in the grid around it as well as in grids inside it.
   * @returns {{cells: Element[], over: boolean}}
   */
  function sensitiveCells(roots, cfg, sensitive, max, within) {
    const g = (cfg && cfg.grid) || {};
    const attr = g.columnFieldAttr || 'data-field';
    const grids = [];
    const push = (n) => { if (n && !grids.includes(n) && !datePickerOf(n, cfg)) grids.push(n); };
    if (within) push(gridOf(within, cfg));
    for (const r of roots || []) for (const sel of g.roots || []) for (const n of safeAll(r, sel)) push(n);
    const cells = [];
    let seen = 0;
    for (const grid of grids) {
      const heads = headerCells(grid, g);
      const any = heads.some((h) => sensitive({ header: headerText(h), field: h.getAttribute(attr) || '' }))
        || deepAll(grid, [`[${attr}]`]).some((n) => sensitive({ header: '', field: n.getAttribute(attr) || '' }));
      if (!any) continue;
      for (const row of deepAll(grid, g.rows || [])) {
        if (heads.some((h) => composedContains(row, h))) continue;
        if (within && !composedContains(within, row) && !composedContains(row, within)) continue;
        for (const c of cellsOfRow(row, g)) {
          if (within && !composedContains(within, c)) continue;
          if (++seen > max) return { cells, over: true };
          if (!cells.includes(c) && sensitive(headerFor(c, row, heads, g))) cells.push(c);
        }
      }
    }
    return { cells, over: false };
  }

  TW.interactions = {
    HOVER_REST_MS, HOVER_POPUP_MS, POPUP_ROLES, DRAG_MIN_PX,
    // pure
    chooseRowKey, isPopupRole, distance, controlValue, clean, selectorParts,
    // DOM (open shadow roots)
    composedParent, composedContains, matchesComposed, deepAll, composedOrder,
    // DOM
    closestAny, datePickerOf, sameDateField, gridOf, gridCellInfo, isEditTrigger, hoverCandidate, visiblePopups,
    sensitiveCells,
  };
})(globalThis);
