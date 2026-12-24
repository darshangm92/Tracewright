// REC-14 open shadow roots (content/interactions.js): a grid of web components, whose toolbar, header, rows and row
// actions each sit in an open shadow root of their own. The light-DOM tests below pin that plain grids read the same way.
//
// A small fake DOM with real shadow boundaries: `matches` and `querySelectorAll` stay inside one tree (like the
// browser), `getRootNode()` stops at a shadow root, and a shadow root's `host` leads out of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interactions as I, siteConfig } from '../shared/dual.js';

// ------------------------------------------------------------------ fake DOM

/** Compound selectors only (tag, #id, .class, [attr], [attr="v"]); descendant combinators within one tree. */
function matchCompound(n, comp) {
  const m = /^([a-z][\w-]*|\*)?((?:#[\w-]+|\.[\w-]+|\[[^\]]+\])*)$/i.exec(comp);
  if (!m) return false;
  if (m[1] && m[1] !== '*' && n.tagName.toLowerCase() !== m[1].toLowerCase()) return false;
  for (const part of m[2].match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) || []) {
    if (part[0] === '#' && n.getAttribute('id') !== part.slice(1)) return false;
    if (part[0] === '.' && !(n.getAttribute('class') || '').split(/\s+/).includes(part.slice(1))) return false;
    if (part[0] === '[') {
      const a = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(part);
      if (!a) return false;
      const v = n.getAttribute(a[1]);
      if (v == null || (a[2] != null && v !== a[2])) return false;
    }
  }
  return true;
}
function matchSel(n, sel) {
  return sel.split(',').some((alt) => {
    const comps = alt.trim().match(/(?:[^\s[]+|\[[^\]]*\])+/g) || [];
    if (!comps.length || !matchCompound(n, comps[comps.length - 1])) return false;
    let node = n;
    for (let i = comps.length - 2; i >= 0; i--) {
      node = node.parentElement;
      while (node && !matchCompound(node, comps[i])) node = node.parentElement;
      if (!node) return false;
    }
    return true;
  });
}

class Node0 {
  constructor() { this.children = []; this.parentNode = null; }
  append(...kids) { for (const k of kids) { k.parentNode = this; this.children.push(k); } return this; }
  querySelectorAll(sel) {
    const out = [];
    const walk = (p) => { for (const c of p.children) { if (matchSel(c, sel)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  get textContent() { return this.children.map((c) => c.textContent).join(' '); }
  getRootNode() { let r = this; while (r.parentNode) r = r.parentNode; return r; }
  compareDocumentPosition(other) {
    const root = this.getRootNode();
    if (root !== other.getRootNode()) return 1; // disconnected
    const order = [];
    const walk = (p) => { for (const c of p.children) { order.push(c); walk(c); } };
    walk(root);
    return order.indexOf(other) > order.indexOf(this) ? 4 : 2;
  }
}
class FakeRoot extends Node0 {
  constructor(host) { super(); this.nodeType = host ? 11 : 9; this.host = host || undefined; }
}
class FakeEl extends Node0 {
  constructor(tag, attrs = {}, text = '') { super(); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = attrs; this.text = text; this.shadowRoot = null; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get textContent() { return [this.text, super.textContent].filter(Boolean).join(' '); }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  hasAttribute(n) { return n in this.attrs; }
  matches(sel) { return matchSel(this, sel); }
  attachShadow(...kids) { this.shadowRoot = new FakeRoot(this); this.shadowRoot.append(...kids); return this; }
}
const h = (tag, attrs, ...kids) => {
  const text = kids.filter((k) => typeof k === 'string').join(' ');
  return new FakeEl(tag, attrs || {}, text).append(...kids.filter((k) => typeof k !== 'string'));
};
const input = (value, attrs = {}) => Object.assign(h('input', { type: 'number', ...attrs }), { type: 'number', value: String(value) });

/** A cart made of web components: every part in its own open shadow root. */
function cart() {
  const lineActions = (...names) => h('row-actions').attachShadow(...names.map((n, i) => h('button', { id: `actionButton${i}`, name: n }, '⋮')));
  const head = (field, text) => h('div', { role: 'columnheader', 'data-field': field }, text);
  const header = h('cart-header').attachShadow(h('div', { role: 'row' }, head('sku', 'SKU'), head('productName', 'Product Name'), head('quantity', 'Quantity'), head('netTotal', 'Net Total')));
  const cell = (field, content) => h('div', { role: 'gridcell', 'data-field': field }, content);
  const row = (i, code, name, qty, total, actions) => h('cart-row', { role: 'row', 'data-index': String(i) }).attachShadow(
    cell('sku', code), cell('productName', name), cell('quantity', input(qty, { 'aria-label': 'Quantity' })), cell('netTotal', total), h('div', {}, actions),
  );
  const rows = [
    row(0, 'WID-100', 'Widget Standard', 10, '1000.00', lineActions('Copy row', 'Delete row')),
    row(1, 'WID-200', 'Widget Premium', 5, '1250.00', lineActions('Copy row', 'Delete row')),
    row(2, 'HUB-500', 'Controller Hub', 1, '500.00', lineActions('Configure', 'Copy row', 'Delete row')),
  ];
  const table = h('cart-table', { role: 'grid', 'aria-label': 'Cart lines' }).attachShadow(header, ...rows);
  const toolbar = ['Add', 'Save', 'Cancel'].map((name) => h('cart-action', { name }).attachShadow(h('c-button', { role: 'button' }, name)));
  const app = h('cart-app').attachShadow(h('div', { class: 'toolbar' }, ...toolbar), table);
  const doc = new FakeRoot(null).append(h('html', {}, h('body', {}, app)));
  const btn = (r, name) => r.shadowRoot.querySelector('row-actions').shadowRoot.querySelector(`button[name="${name}"]`);
  return { doc, app, table, header, rows, toolbar, btn };
}

// ------------------------------------------------------------------ selector splitting and matching

test('REC-14 selectorParts: top-level commas and descendant combinators; quotes, brackets and child combinators stay whole', () => {
  assert.deepEqual(I.selectorParts('row-actions button[name="Copy row"]'), [['row-actions', 'button[name="Copy row"]']]);
  assert.deepEqual(I.selectorParts('cart-actions > c-button#first'), [['cart-actions > c-button#first']]);
  assert.deepEqual(I.selectorParts('a >b  c, d[x="1, 2"]'), [['a >b', 'c'], ['d[x="1, 2"]']]);
  assert.deepEqual(I.selectorParts('[role="dialog"]:not(#error .x)'), [['[role="dialog"]:not(#error .x)']]);
  assert.deepEqual(I.selectorParts(''), []);
});

test('REC-14 a plain query finds nothing inside web components; deepAll walks open shadow roots in tree order', () => {
  const { doc, rows } = cart();
  assert.equal(doc.querySelectorAll('c-button').length, 0);
  assert.equal(I.deepAll(doc, ['c-button']).length, 3);
  assert.deepEqual(I.deepAll(doc, ['cart-header [data-field]']).map((n) => n.getAttribute('data-field')), ['sku', 'productName', 'quantity', 'netTotal']);
  // Shadow-including tree order across trees: the header's fields, then row 0's cells, then row 1's.
  const fields = I.deepAll(doc, ['[data-field]']);
  assert.equal(fields.length, 4 + 3 * 4);
  assert.equal(fields[4].textContent, 'WID-100');
  assert.equal(fields[8].textContent, 'WID-200');
  assert.equal(I.deepAll(rows[1], ['input,select,textarea'])[0].value, '5');
});

test('REC-14 composedContains and matchesComposed cross shadow boundaries; plain matches does not', () => {
  const { table, rows, btn } = cart();
  const copy = btn(rows[0], 'Copy row');
  assert.equal(copy.matches('row-actions button[name="Copy row"]'), false);
  assert.equal(I.matchesComposed(copy, 'row-actions button[name="Copy row"]'), true);
  assert.equal(I.matchesComposed(copy, 'row-actions button[name="Delete row"]'), false);
  assert.equal(I.matchesComposed(copy, 'cart-table cart-row button'), true);
  assert.equal(I.matchesComposed(copy, 'product-list button'), false);
  assert.equal(I.composedContains(table, copy), true);
  assert.equal(I.composedContains(rows[1], copy), false);
  assert.equal(I.composedParent(rows[0].shadowRoot.children[0]), rows[0]);
});

// ------------------------------------------------------------------ REC-14 grids

test('REC-14 gridCellInfo reads the row key and column through nested shadow roots', () => {
  const { table, rows, btn } = cart();
  const qty = rows[1].shadowRoot.querySelector('input');
  const gi = I.gridCellInfo(qty, siteConfig);
  assert.equal(gi.grid, table);
  assert.equal(gi.row, rows[1]);
  assert.deepEqual(
    { rowKey: gi.rowKey, rowKeyFrom: gi.rowKeyFrom, rowKeyColumn: gi.rowKeyColumn, rowLabel: gi.rowLabel, column: gi.column, columnField: gi.columnField, isHeaderRow: gi.isHeaderRow },
    { rowKey: 'WID-200', rowKeyFrom: 'column', rowKeyColumn: 'SKU', rowLabel: 'Widget Premium', column: 'Quantity', columnField: 'quantity', isHeaderRow: false },
  );
  // A row action keeps its row; it is in no cell.
  const act = I.gridCellInfo(btn(rows[2], 'Configure'), siteConfig);
  assert.equal(act.rowKey, 'HUB-500');
  assert.equal(act.cell, null);
});

test('REC-14 light-DOM grids: an ARIA grid and a plain table', () => {
  const cell = (role, attrs, text) => h('span', { role, ...attrs }, text);
  const qty = input(3, { 'aria-label': 'Quantity' });
  const grid = h('div', { role: 'grid', 'aria-label': 'Lines' },
    h('div', { role: 'row' }, cell('columnheader', {}, 'Product Code'), cell('columnheader', {}, 'Product Name'), cell('columnheader', {}, 'Quantity')),
    h('div', { role: 'row', 'aria-rowindex': '2' }, cell('gridcell', {}, 'P-1'), cell('gridcell', {}, 'Phone'), h('span', { role: 'gridcell' }, qty)),
  );
  new FakeRoot(null).append(h('body', {}, grid));
  const gi = I.gridCellInfo(qty, siteConfig);
  assert.equal(gi.gridName, 'Lines');
  assert.deepEqual([gi.rowKey, gi.rowLabel, gi.column, gi.isHeaderRow], ['P-1', 'Phone', 'Quantity', false]);

  const q2 = input(4);
  const table = h('table', { role: 'table' },
    h('tr', {}, h('th', { scope: 'col' }, 'Email'), h('th', { scope: 'col' }, 'Seats')),
    h('tr', {}, h('td', {}, 'row one'), h('td', {}, q2)),
  );
  new FakeRoot(null).append(h('body', {}, table));
  const t = I.gridCellInfo(q2, siteConfig);
  assert.deepEqual([t.rowKey, t.column], ['row one', 'Seats']);
});

test('REC-14 a row\'s cells are its own: a nested child row\'s cells are not read as the parent\'s', () => {
  // Deep queries reach further than before, so cells are kept only when their nearest row is this row.
  const child = h('div', { role: 'row' }, h('span', { role: 'gridcell', 'data-field': 'sku' }, 'OPT-1'));
  const parent = h('div', { role: 'row' }, h('span', { role: 'gridcell', 'data-field': 'title' }, 'Hub'), child);
  const grid = h('div', { role: 'grid' }, parent);
  new FakeRoot(null).append(grid);
  assert.equal(I.gridCellInfo(parent.children[0], siteConfig).rowKey, 'Hub', 'not the child row\'s SKU');
  assert.equal(I.gridCellInfo(child.children[0], siteConfig).rowKey, 'OPT-1');
});
