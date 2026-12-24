// SEC-05 Per-site access: which pages can be recorded, which frames may send steps, and which sites get the scripts.
// The worker module runs against an in-memory `chrome` (storage, permissions, registered scripts).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const data = {};
const granted = new Set();
let scripts = [];
globalThis.chrome = {
  storage: {
    local: {
      async get(keys) { return Object.fromEntries((keys == null ? Object.keys(data) : [].concat(keys)).filter((k) => k in data).map((k) => [k, data[k]])); },
      async set(o) { Object.assign(data, structuredClone(o)); },
      async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
    },
  },
  permissions: {
    contains: async ({ origins }) => origins.every((o) => granted.has(o) || granted.has('<all_urls>')),
    remove: async ({ origins }) => { origins.forEach((o) => granted.delete(o)); return true; },
  },
  scripting: {
    getRegisteredContentScripts: async () => scripts,
    registerContentScripts: async (list) => { scripts = list; },
    updateContentScripts: async (list) => { scripts = list; },
    unregisterContentScripts: async () => { scripts = []; },
  },
};

const { siteProblem, senderAllowed, allowSite, removeSite, sitePatterns } = await import('../background/sites.js');
const { CONTENT_FILES } = await import('../shared/constants.js');

const SHOP = 'https://shop.test';
const sites = () => (data.settings && data.settings.sites) || [];

beforeEach(() => {
  for (const k of Object.keys(data)) delete data[k];
  granted.clear();
  scripts = [];
});

test('SEC-05 a local page needs nothing; a browser page or a file is never recorded', async () => {
  assert.equal(await siteProblem('http://localhost:4310/orders'), '');
  assert.equal(await siteProblem('http://127.0.0.1/'), '');
  for (const url of ['chrome://extensions', 'file:///C:/a.html', 'about:blank', '']) assert.match(await siteProblem(url), /cannot be recorded/, url);
});

test('SEC-05 a site needs both the confirmation and Chrome\'s permission; access to all sites does not replace the confirmation', async () => {
  granted.add('<all_urls>');
  assert.match(await siteProblem(`${SHOP}/orders`), /shop\.test is not one of your test sites yet/);
  granted.clear();
  data.settings = { sites: [{ origin: SHOP, confirmedAt: 1 }] };
  assert.match(await siteProblem(`${SHOP}/orders`), /no longer lets Tracewright read shop\.test/);
  granted.add('https://shop.test/*');
  assert.equal(await siteProblem(`${SHOP}/orders`), '');
  assert.match(await siteProblem('https://shop.test:8443/orders'), /not one of your test sites/, 'another port is another site');
  assert.match(await siteProblem('http://shop.test/orders'), /not one of your test sites/, 'another scheme is another site');
});

test('SEC-05 allowSite stores a site only when it is confirmed and permitted, and registers the scripts for it alone', async () => {
  assert.match((await allowSite({ url: SHOP, confirmed: false })).error, /Confirm that shop\.test is a test environment/);
  assert.match((await allowSite({ url: SHOP, confirmed: true })).error, /Chrome did not give access/);
  assert.match((await allowSite({ url: 'ftp://shop.test', confirmed: true })).error, /Enter a web address/);
  assert.deepEqual([sites(), scripts], [[], []]);
  granted.add('https://shop.test/*');
  assert.deepEqual(await allowSite({ url: `${SHOP}/orders?x=1`, confirmed: true }), { ok: true, origin: SHOP });
  await allowSite({ url: SHOP, confirmed: true });
  assert.deepEqual(sites().map((s) => s.origin), [SHOP], 'stored once');
  assert.deepEqual([scripts.length, scripts[0].matches, scripts[0].js], [1, ['https://shop.test/*'], CONTENT_FILES]);
});

test('SEC-05 removeSite keeps the permission while another confirmed site has the same host', async () => {
  granted.add('https://shop.test/*');
  await allowSite({ url: SHOP, confirmed: true });
  await allowSite({ url: `${SHOP}:8443`, confirmed: true });
  assert.deepEqual(await sitePatterns(), ['https://shop.test/*'], 'two ports, one pattern');
  await removeSite(SHOP);
  assert.deepEqual([granted.has('https://shop.test/*'), scripts.length], [true, 1]);
  await removeSite(`${SHOP}:8443`);
  assert.deepEqual([granted.has('https://shop.test/*'), scripts.length, sites()], [false, 0, []]);
});

test('SEC-05 a step counts only when the page in the tab and the frame it comes from are both allowed', () => {
  const ok = [{ origin: SHOP, confirmedAt: 1 }];
  const from = (tab, url, origin) => senderAllowed({ tab: { url: tab }, url, origin }, ok);
  assert.equal(from(`${SHOP}/a`, `${SHOP}/frame`), true);
  assert.equal(from('http://localhost:4310/', 'http://localhost:4311/frame'), true);
  assert.equal(from(`${SHOP}/a`, 'https://ads.test/frame'), false, 'a frame of another company');
  assert.equal(from('https://other.test/', `${SHOP}/frame`), false, 'an allowed frame in a page that is not');
  assert.equal(from(`${SHOP}/a`, 'about:blank', SHOP), true, 'a blank frame counts as the page that made it');
  assert.equal(from(`${SHOP}/a`, 'about:srcdoc', 'https://ads.test'), false);
});
