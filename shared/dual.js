// ES module bridge to the dual (classic + module) scripts shared with the content script.
import './site-config.js';
import './page-url.js';
import './masking.js';
import '../content/locators.js';
import '../content/observe.js';
import '../content/assert-ui.js';
import '../content/interactions.js';
import '../content/accname.js';
import '../content/verifier.js';

const TW = /** @type {any} */ (globalThis).TW;

export const siteConfig = TW.siteConfig;
export const pageUrl = TW.pageUrl;
export const masking = TW.masking;
export const locators = TW.locators;
export const observe = TW.observe;
export const assertUi = TW.assertUi;
export const interactions = TW.interactions;
export const accname = TW.accname;
export const verifier = TW.verifier;
