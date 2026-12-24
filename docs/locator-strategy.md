# Locator strategy

How Tracewright chooses, checks and writes locators, and what it asks the model to do in generated scripts. The recorder's ranking is in [content/locators.js](../content/locators.js), the selectors and patterns it relies on are in [shared/site-config.js](../shared/site-config.js).

These rules also win over a team's reference script: a reference sets the flow, the structure and the style, never how elements are located or waited for. Every departure from the reference is listed with the result.

## Playwright: order of preference

1. **Role and accessible name, with `exact: true`.** The default wherever the element has a real accessible name.
   - `exact: true` is not optional. Without it, `'Edit'` also matches "Edit address", and `'Save'` also matches "Save and new".
   - Check the role: a number field is a `spinbutton`, not a `textbox`.
   - The accessible name is what the browser computes, which can differ from the label a person reads. A required marker inside the label is part of the name (`*Order Name`) unless it is hidden from the accessibility tree. Read the name on the page (DevTools > Elements > Accessibility); do not assume either form. The recorder saves this name in its role locators, while steps and test cases show the label without the marker. **Verify locators** compares this name.
   - `getByLabel` is different: it reads the label's whole text, a marker with `aria-hidden` included, and it also finds other elements with the same `aria-label`. For required fields and drop-downs use the role and the name.
2. **A stable attribute the app itself sets**, when the role and name are missing or not unique:
   - a test attribute: `data-testid`, `data-test-id`, `data-test`, `data-cy`, `data-qa`;
   - an `id` or `name` that a person wrote;
   - `data-field` on grid cells. It names the column, which beats counting columns, because users can reorder them.
3. **Label, placeholder, title or text**, when those are the only handle.
4. **Structural CSS or XPath, as a last resort**, with the reason written beside it.

Never use values that a library generates. They change between page loads or builds: React `useId` values (`:r1:`), numbered ids (`input-123`, `mui-7`, `mat-input-0`), hashes, and the attributes Angular and Vue add for scoped styles (`_ngcontent-…`, `data-v-…`). The full list is in **Settings > Unstable ID patterns** and can be edited there.

`data-id` is not used either: grids put the record's ID in it, so it names one record and not one control.

## Checks every locator must pass

1. **Exactly one match in every state the test reaches.** A locator that is unique only today, or only before a dialog opens, is not good enough. "Delete" is often both the page's button and the confirmation's button.
2. **Scoped to the nearest meaningful container: scope first, then match.** A dialog, a card, a toolbar, a table row found by its key.
3. **Filtered on visibility, never `.first()`.** Responsive pages often keep a hidden mobile copy of the same buttons. Use `.filter({ visible: true })`.
4. **Survives shadow DOM.** In one CSS selector, simple selectors reach into open shadow roots. Chained `.locator()` calls cross the boundary too. Prefer one flat selector or chained steps.
5. **It is the real control, and its state is read the right way.** `isChecked()` works on a native checkbox and on an element with a checkbox or switch role. For anything else, read `aria-checked` or `aria-pressed`.
6. **A wrong match fails loudly.** When two locators both work, pick the one that fails when it is wrong. A broad match that saves a value on the wrong row is worse than a timeout.

## Process for a new locator

1. Record the flow with Tracewright, or find candidates with `npx playwright codegen <address>` or DevTools.
2. Run each candidate through the checks above.
3. Confirm it on the real page.
4. Keep it as a named locator in the page class, with a dated **CONFIRMED** note: what was observed, and why the obvious alternative was rejected. Generated page classes mark every locator **NOT YET CONFIRMED** until you do this.

## Selenium

The facts about the page carry over: test attributes, written ids, `data-field`, hidden copies. Playwright's own behavior does not: strict mode, CSS that reaches into shadow roots, `getByRole`.

What changes:

1. **Shadow DOM is crossed one host at a time.** Find the host, call `getShadowRoot()`, search inside it. Only CSS works inside a shadow root.
2. **Nothing checks uniqueness.** `findElement` returns the first match without a word, so every lookup goes through a helper that enforces exactly one.
3. **Visibility needs a helper.** Filter with `isDisplayed()`; the first match can be a hidden copy.
4. **Store `By` locators, not `WebElement`s.** Find the element again for each action, or expect `StaleElementReferenceException`.
5. **Waiting is explicit.** Wrap each lookup in `WebDriverWait`, never mix implicit and explicit waits, and wait for the outcome (a message, a page), never for a fixed time.
6. **Checkbox state.** `isSelected()` returns false on custom elements; read `aria-checked`.
7. **Frames are switched explicitly.** The page class owns switching in and out.

**Order of preference:**

1. A stable attribute or id, by CSS.
2. Exact text with XPath `normalize-space(.)='Save'`, outside shadow roots only. Never `contains()`: it matches "Save and new" as well.
3. `role`, `title` and `aria-label` attributes in CSS, for example `div[role='dialog']`.
4. The label beside a field, by XPath, when the label is not linked to it.
5. Structural CSS, plus the chain of shadow hosts.

A role without one of these attributes (a plain `<button>`) cannot be searched by role in Selenium. `getAccessibleName()` and `getAriaRole()` cannot find an element, but they can confirm one.

**Two helpers every page class goes through:**

```java
// Crosses shadow roots one host at a time; each hop is CSS only.
SearchContext shadowPath(SearchContext start, String... hostCss) {
    SearchContext ctx = start;
    for (String css : hostCss) ctx = ctx.findElement(By.cssSelector(css)).getShadowRoot();
    return ctx;
}

// Replaces Playwright's strict mode and .filter({ visible: true }). Java 16+ for toList().
WebElement visibleUnique(SearchContext ctx, By by) {
    return wait.until(d -> {
        List<WebElement> hits = ctx.findElements(by).stream().filter(WebElement::isDisplayed).toList();
        if (hits.size() > 1) throw new IllegalStateException(by + " matched " + hits.size() + " visible elements");
        return hits.isEmpty() ? null : hits.get(0);
    });
}
```

More than one match stops the wait at once, on purpose: the locator is wrong, and waiting will not fix it.

## What the recorder does

- **Unstable values are dropped** before anything is ranked.
- **Counts:** each candidate is counted on the page. `matchCount` counts visible matches and `totalCount` all of them. When hidden copies exist, the step list shows "(visible only)".
- **Order:** uniqueness first, then role and name (95), test attribute (90), stable id (86), `name` (85), `data-field` (84), label (75), placeholder (70), title (65), text (60), the label beside a field (55), structural CSS (20).
- **The label beside a field:** some apps show a `<label>` that is not linked to its field. The field then has no name. The recorder takes the nearest such label before the field and records `//label[normalize-space(.)="Username"]/following::input[1]`, but only when this finds exactly that field on the page. Ask the app's developers to link the label (`for` and `id`): a role and name locator is better, and screen reader users need it too.
- **Record IDs in attributes** (UUIDs, ULIDs, long numbers) make the attribute unstable: `data-test="product-01J..."` names one record and not one control.
- **Page snapshots** list the fields of each page with the locators that were unique there, and the values the app marks with a test attribute (a total, a price). Scripts can use them for elements that no step touched.
- **Scoping:** a candidate that is not unique on the page is counted again inside its nearest unique container and scores 3 less.
- **Shadow DOM:** the chain of shadow hosts is recorded with one CSS selector per hop.
- **Masked values** never become part of a locator.

## Verify locators

**Verify locators** follows Playwright:

- A match is **visible** only when CSS shows it (`display`, `visibility`, `content-visibility`; opacity does not matter) and its own box has a width and a height.
- A **role** locator never counts an element that is left out of the accessibility tree (`display: none`, `aria-hidden`), not even in the total. The other kinds count every match in the total.
- **Exactly one match** passes. **One visible match among several** passes "only with a visibility filter": Playwright's strict mode fails there without `.filter({ visible: true })`.
- When a dialog is open and several visible matches remain, the result says how many are in the dialog and how many are behind it.
- **Highlight** outlines every match, solid for visible and dashed for hidden, and scrolls to the visible one.

The recorder's own counts still treat an element without a size as visible.

**Selenium can disagree.** By its published rules, `isDisplayed()` can return true for an element without a width or a height when it has text or a child with a size, and it treats `opacity: 0` as not displayed. Tracewright reports Playwright's view and has not tested the Selenium one: run the Selenium script to check it.
