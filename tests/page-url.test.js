// Decision 163 / SF-03: which site a page belongs to, whether it may be recorded, and what a URL says about its page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageUrl, siteConfig } from '../shared/dual.js';

const { detectSite, siteAllowed, badgeLabel, sitePattern, parsePageUrl, isRecordId, singular, mergeConfig } = pageUrl;

test('decision 163 the site of a page: local, any other web page, or none', () => {
  assert.deepEqual(detectSite('http://localhost:4310/orders'), { kind: 'local', host: 'localhost', origin: 'http://localhost:4310' });
  assert.equal(detectSite('http://127.0.0.1/').kind, 'local');
  assert.deepEqual(detectSite('https://Shop.Example.test/a?b=1'), { kind: 'site', host: 'shop.example.test', origin: 'https://shop.example.test' });
  assert.equal(detectSite('https://localhost.example.test/').kind, 'site', 'only the exact local hosts are local');
  assert.equal(detectSite('http://127.0.0.1.example.test/').kind, 'site');
  for (const u of ['chrome://extensions', 'file:///C:/a.html', 'about:blank', 'not a url', '', undefined]) {
    assert.deepEqual(detectSite(u), { kind: 'none', host: '', origin: '' }, String(u));
  }
});

test('decision 163 a site is recorded only after its exact origin was confirmed; local pages need no confirmation', () => {
  const site = detectSite('https://shop.example.test/orders');
  const ok = [{ origin: 'https://shop.example.test', confirmedAt: 5 }];
  assert.equal(siteAllowed(site, ok), true);
  assert.equal(siteAllowed(site, []), false);
  assert.equal(siteAllowed(site, undefined), false);
  assert.equal(siteAllowed(site, [{ origin: 'https://shop.example.test', confirmedAt: 0 }]), false, 'an entry without a confirmation');
  for (const u of ['http://shop.example.test/', 'https://shop.example.test:8443/', 'https://www.shop.example.test/', 'https://example.test/']) {
    assert.equal(siteAllowed(detectSite(u), ok), false, u);
  }
  assert.equal(siteAllowed(detectSite('http://localhost:3000/'), []), true);
  assert.equal(siteAllowed(detectSite('chrome://extensions'), ok), false);
  assert.equal(siteAllowed(null, ok), false);
});

test('decision 163 badge text and the Chrome pattern of a site (by host, without the port)', () => {
  const site = detectSite('https://shop.example.test:8443/');
  assert.equal(badgeLabel(site, false), 'Not allowed yet');
  assert.equal(badgeLabel(site, true), 'Test site');
  assert.equal(badgeLabel(detectSite('http://localhost/'), true), 'Local page');
  assert.equal(badgeLabel(detectSite('chrome://x'), false), 'Not a web page');
  assert.equal(sitePattern(site.origin), 'https://shop.example.test/*');
  assert.equal(sitePattern('ftp://x.test'), '');
  assert.equal(sitePattern('*://*/*'), '');
});

test('SF-03 a record ID is a whole segment: a number, a UUID or a 24-digit hex id', () => {
  for (const id of ['1042', '7', '3f2b8c1a-5d4e-4f6a-9b7c-0123456789ab', '3F2B8C1A-5D4E-4F6A-9B7C-0123456789AB', '507f1f77bcf86cd799439011']) assert.equal(isRecordId(id), true, id);
  for (const id of ['orders', 'v2', '1042a', '3f2b8c1a-5d4e', '507f1f77bcf86cd79943901', '', null, 1042]) assert.equal(isRecordId(id), false, String(id));
  assert.equal(isRecordId('ORD-7', { recordIdPatterns: ['^ORD-\\d+$', '('] }), true, 'the user can add a pattern; an invalid one is skipped');
});

test('SF-03 path, route, record, collection and "new" pages', () => {
  const at = (p) => parsePageUrl(`https://shop.example.test${p}`);
  let c = at('/orders/1042?tab=lines');
  assert.deepEqual([c.path, c.route, c.recordId, c.collection, c.resource, c.isNew], ['/orders/1042', '/orders/:id', '1042', 'orders', 'order', false]);
  c = at('/customers/12/orders/1042/edit/');
  assert.deepEqual([c.route, c.recordId, c.collection], ['/customers/:id/orders/:id/edit', '1042', 'orders']);
  c = at('/orders/new');
  assert.deepEqual([c.route, c.recordId, c.collection, c.resource, c.isNew], ['/orders/new', '', 'orders', 'order', true]);
  c = at('/customers/12/new');
  assert.deepEqual([c.recordId, c.collection, c.isNew], ['', 'customers', true]);
  c = at('/#/invoices/9');
  assert.deepEqual([c.path, c.route, c.recordId, c.resource], ['/#/invoices/9', '/invoices/:id', '9', 'invoice']);
  c = at('/orders');
  assert.deepEqual([c.route, c.recordId, c.isNew], ['/orders', '', false]);
  assert.equal(at('/').path, '/');
  assert.equal(at('/new').isNew, false, 'nothing is created without a collection');
  assert.equal(at('/2026').recordId, '', 'a first segment is not a record');
  assert.equal(parsePageUrl('nonsense').path, '');
  assert.equal(at('/a%2').path, '/a%2', 'a malformed escape does not throw');
});

test('SF-03 the singular of a collection', () => {
  for (const [a, b] of [['orders', 'order'], ['entries', 'entry'], ['address', 'address'], ['boxes', 'box'], ['status', 'status']]) assert.equal(singular(a), b);
});

test('rule 0.1 #4 selector config overrides merge objects and replace arrays', () => {
  const merged = mergeConfig(siteConfig, { observe: { toast: ['.custom-toast'], toastSelectors: { error: ['.my-error'] } }, newPageSegments: ['create-new'] });
  // Owner decision 15: overriding one toast variant keeps the others.
  assert.deepEqual(merged.observe.toastSelectors.error, ['.my-error']);
  assert.deepEqual(merged.observe.toastSelectors.success, siteConfig.observe.toastSelectors.success);
  assert.deepEqual(merged.observe.errorSummarySelectors, siteConfig.observe.errorSummarySelectors);
  assert.deepEqual(merged.observe.toast, ['.custom-toast']);
  assert.deepEqual(merged.observe.spinner, siteConfig.observe.spinner);
  assert.equal(parsePageUrl('https://a.example.test/x/create-new', merged).isNew, true);
  assert.equal(mergeConfig(siteConfig, null), siteConfig);
});

test('REC-06 owner decision 15: toast variants and error summaries are first-class config', () => {
  const o = siteConfig.observe;
  assert.deepEqual(Object.keys(o.toastSelectors).sort(), ['error', 'info', 'success', 'warning']);
  for (const [variant, sels] of Object.entries(o.toastSelectors)) {
    assert.ok(sels.length && sels.some((s) => s.includes(variant)), variant);
  }
  for (const k of ['toast', 'liveRegions', 'spinner', 'modal', 'invalidControl', 'errorSummarySelectors', 'recordCreatedText']) assert.ok(o[k].length, k);
});

test('decision 163 (item 20): the default config names no Salesforce host, tag or attribute', () => {
  assert.doesNotMatch(JSON.stringify(siteConfig), /salesforce|force\.com|lightning|slds|sbqq|aura|lwc|visualforce/i);
});
