# Sample reference scripts

One sample per framework and language (owner decisions 6 and 14). Each follows that pair's default conventions
(AUTO-01, `FRAMEWORKS` in `shared/constants.js`) and the locator rules in
[docs/locator-strategy.md](../../docs/locator-strategy.md).

All nine run the same flow on the demo app in `test-pages/`. They open the "New Order" dialog, fill the name, delivery
date and stage, click Save, wait for the spinner to go, and check the success message.

| Framework | Language | File |
|---|---|---|
| Playwright | TypeScript | [playwright-typescript/order.spec.ts](playwright-typescript/order.spec.ts) |
| Playwright | JavaScript | [playwright-javascript/order.spec.js](playwright-javascript/order.spec.js) |
| Playwright | Python | [playwright-python/test_order.py](playwright-python/test_order.py) |
| Playwright | Java | [playwright-java/OrderTest.java](playwright-java/OrderTest.java) |
| Playwright | C# | [playwright-csharp/OrderTests.cs](playwright-csharp/OrderTests.cs) |
| Selenium | Java | [selenium-java/OrderTest.java](selenium-java/OrderTest.java) |
| Selenium | Python | [selenium-python/test_order.py](selenium-python/test_order.py) |
| Selenium | JavaScript | [selenium-javascript/order.test.js](selenium-javascript/order.test.js) |
| Selenium | C# | [selenium-csharp/OrderTests.cs](selenium-csharp/OrderTests.cs) |

**Use one as a reference:** paste it, or click "Load file", on the Automation tab with the matching framework and
language. The reference sets the flow, structure and style of the generated script. Locators, waits and assertions
always follow the locator rules (owner decision 13).

**Run one:** start the demo app with `npm run fixtures`, set `APP_URL` to `http://localhost:4310`, and run the script in
a project that has the framework installed. An application with a sign-in also needs `APP_STORAGE_STATE`, the path of a
saved session (`npx playwright codegen --save-storage=<file> <address>`).

`tests/reference-scripts.test.js` checks the samples: one per pair, native file names, the code checks, exact role
names, the Selenium helpers, and the address and session from the environment only. The Playwright config runs only
`*.spec.mjs`, so `npm run e2e` never runs these samples.
