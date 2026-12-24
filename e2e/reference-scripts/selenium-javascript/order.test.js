// Sample reference script (owner decision 14): Selenium 4, JavaScript, selenium-webdriver with Mocha (AUTO-01).
// Flow: create an order in the "New Order" dialog and check the success message.
// Address and session (AUTO-05): APP_URL, and APP_STORAGE_STATE when the application needs a sign-in, from the environment.
// Credentials never appear in code. Selenium Manager finds the driver: no driver paths.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { Builder, By } = require('selenium-webdriver');

// Locators follow docs/locator-strategy.md (Selenium order): stable attributes by CSS, exact text with
// normalize-space(.)= in the light DOM, never contains(). Stored as By, found again for each action.
// Written for the demo app of this repository (npm run fixtures). Use the locators of your own application.
const DIALOG = By.css("[role='dialog']");
const NAME = By.css("#f-name input");
const DELIVERY_DATE = By.css("[placeholder='MM/DD/YYYY']");
const STAGE = By.css("#f-stage [role='combobox']");
const STAGE_CONFIRMED = By.xpath("//*[@role='option'][normalize-space(.)='Confirmed']");
// Exact text: "Save" only, never "Save & New".
const SAVE = By.xpath(".//button[normalize-space(.)='Save']");
const SPINNERS = By.css("[role='progressbar']");
const TOAST_MESSAGE = By.css("[role='status']");

const baseUrl = process.env.APP_URL;
let driver;

// Crosses shadow roots one host at a time; each hop is CSS only.
async function shadowPath(start, ...hostCss) {
  let ctx = start;
  for (const css of hostCss) ctx = await ctx.findElement(By.css(css)).getShadowRoot();
  return ctx;
}

// Exactly one visible match; two or more fail at once (the locator is wrong).
async function visibleUnique(ctx, by, timeout = 20000) {
  return driver.wait(async () => {
    const hits = [];
    for (const e of await ctx.findElements(by)) if (await e.isDisplayed()) hits.push(e);
    if (hits.length > 1) throw new Error(by + ' matched ' + hits.length + ' visible elements');
    return hits[0] || null;
  }, timeout, by + ' has no visible match');
}

// The file of a saved session, in the Playwright storage state format: cookies and localStorage.
async function restoreSession(file) {
  const state = JSON.parse(readFileSync(file, 'utf8'));
  const { hostname, origin } = new URL(await driver.getCurrentUrl());
  for (const c of state.cookies || []) {
    const domain = c.domain.replace(/^\./, '');
    if (hostname === domain || hostname.endsWith('.' + domain)) await driver.manage().addCookie({ name: c.name, value: c.value, domain, path: c.path });
  }
  for (const o of (state.origins || []).filter((x) => x.origin === origin)) {
    for (const item of o.localStorage || []) await driver.executeScript('localStorage.setItem(arguments[0], arguments[1])', item.name, item.value);
  }
  await driver.navigate().refresh();
}

describe('Orders', function () {
  this.timeout(120000);

  before(async function () {
    if (!baseUrl) throw new Error('Set APP_URL to the address of the application.');
    driver = await new Builder().forBrowser('chrome').build();
    await driver.get(baseUrl);
    if (process.env.APP_STORAGE_STATE) await restoreSession(process.env.APP_STORAGE_STATE);
  });

  after(async function () {
    if (driver) await driver.quit();
  });

  it('TC-001 Create an order with the required fields', async function () {
    const name = `Tracewright sample ${Date.now()}`;
    await driver.get(new URL('/orders/new', baseUrl).toString());

    await (await visibleUnique(await visibleUnique(driver, DIALOG), NAME)).sendKeys(name);
    // Dates use the recorded locale format (en-US here).
    await (await visibleUnique(await visibleUnique(driver, DIALOG), DELIVERY_DATE)).sendKeys('12/31/2026');
    // Combobox: click it, then pick the option by its exact text.
    await (await visibleUnique(await visibleUnique(driver, DIALOG), STAGE)).click();
    await (await visibleUnique(driver, STAGE_CONFIRMED)).click();
    await (await visibleUnique(await visibleUnique(driver, DIALOG), SAVE)).click();

    // Wait for the outcome, never a fixed delay.
    await driver.wait(async () => {
      for (const e of await driver.findElements(SPINNERS)) if (await e.isDisplayed()) return false;
      return true;
    }, 20000, 'the spinner is still visible');
    assert.equal((await (await visibleUnique(driver, TOAST_MESSAGE)).getText()).trim(), `Order "${name}" was created.`);
  });
});
