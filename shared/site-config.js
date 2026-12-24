// Every selector, attribute name and URL pattern the product relies on, in one place. The defaults are the HTML and ARIA
// standards, plus a few library facts that were read in the library's own source (named beside each one). Users can
// override any key from Settings > Advanced (JSON, deep-merged).
//
// Rule: a selector that belongs to one library or one product is added here only with its source. A guess belongs in
// nobody's defaults.
//
// Dual script: no import/export. Runs as a classic content script and as an ES module.
(function (root) {
  'use strict';
  const TW = (root.TW = root.TW || {});

  TW.siteConfig = {
    // Path segments (and id parameters) that name one record: a number, a UUID, a 24-digit hex id (MongoDB ObjectId), a
    // ULID (26 characters of Crockford's base 32, github.com/ulid/spec).
    // Regex source strings, case-insensitive, matched on the whole segment.
    recordIdPatterns: ['^\\d+$', '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', '^[0-9a-f]{24}$', '^[0-7][0-9a-hjkmnp-tv-z]{25}$'],
    // The last path segment of a page that creates a record (/orders/new).
    newPageSegments: ['new', 'create', 'add'],

    // REC-04 unstable values (regex source strings, case-insensitive).
    unstablePatterns: [
      ':r[0-9a-z]+:',                  // React useId up to 19.0, ":r1:", also inside radix-:r1: (react-reconciler ReactFiberHooks.js)
      '\\u00abr[0-9a-z]+\\u00bb',      // React 19.1 useId, "\u00abr1\u00bb" (same file)
      '(?:^|-)_r_[0-9a-z]{1,12}_',     // React 19.2 useId, "_r_1_" (same file)
      '-\\d+$',                        // a counter: input-123, mui-7 (mui-utils useId), mat-input-0 (cdk id-generator.ts)
      '^window-\\d+',
      '\\d{3,}',                       // any run of 3+ digits
      '(?=[0-9a-f]*\\d)[0-9a-f]{8,}',  // hex hashes of 8+ characters
      '(?:^|[^0-9a-z])[0-7][0-9a-hjkmnp-tv-z]{25}(?:$|[^0-9a-z])', // a ULID inside a value (decision T10): product-01MAJWE4…
    ],
    // REC-04 attributes ignored entirely (prefix match): Angular's style scoping (platform-browser dom_renderer.ts) and
    // Vue's (data-v-<hash>, written by vue-loader for scoped styles).
    ignoredAttributePrefixes: ['_ngcontent-', '_nghost-', 'data-v-'],
    // REC-03 test attributes, in priority order. `data-id` is not one of them: grids put a record's ID in it (MUI X
    // GridRow.tsx), so it changes with every record.
    testAttributes: ['data-testid', 'data-test-id', 'data-test', 'data-cy', 'data-qa'],
    // Owner decision 7: attributes the app itself sets, used as locators. `data-field` names a grid column (MUI X
    // GridCell.tsx).
    stableAttributes: ['data-field'],
    stableAncestorAttributes: ['data-field'],
    // Owner decision 7: containers used to scope a candidate that is not unique on the page ("scope first, then
    // match"). Nearest ancestor wins; it must itself be unique among visible containers (by its name or heading).
    scopeContainers: [
      '[role="dialog"]',
      '[role="alertdialog"]',
      'dialog',
      '[role="toolbar"]',
      '[role="tabpanel"]',
      'article',
      'fieldset',
      '[role="group"]',
      'form',
      'section',
      '[role="region"]',
      'nav',
      '[role="navigation"]',
      'aside',
      'header',
      'footer',
    ],
    // REC-03 custom element host tag prefixes recorded as ancestors: every custom element ('' matches all of them).
    customElementPrefixes: [''],

    // SF-05 form fields.
    field: {
      label: ['label', 'legend', '[class*="label" i]'],
      required: ['[aria-required="true"]', '[required]'],
      // SEC-02 decision 124: the wrappers that tie an open list to its combobox when no aria-controls or aria-owns does
      // (the nearest one that holds a combobox). When none does, every open combobox of the page is asked.
      wrappers: ['fieldset', '[role="group"]', '[class*="field" i]', '[class*="form-group" i]', '[class*="form-control" i]', '[class*="select" i]', '[class*="combobox" i]'],
    },

    // SF-04 context selectors.
    context: {
      heading: ['main h1', '[role="main"] h1', 'h1', '[role="heading"][aria-level="1"]'],
      // A breadcrumb: the ARIA pattern (nav labelled Breadcrumb).
      breadcrumb: ['nav[aria-label*="breadcrumb" i] li', '[role="navigation"][aria-label*="breadcrumb" i] li', '[class*="breadcrumb" i] li'],
      activeTab: ['[role="tablist"] [role="tab"][aria-selected="true"]'],
      actions: ['main header button', '[role="toolbar"] button'],
      sections: ['main h2', '[role="main"] h2'],
    },

    // REC-06 observations, from the ARIA roles. The first selector in a list that matches an observed element is the one
    // reported (and given to generated scripts). An element is counted once, as the first of: field error, page error,
    // message.
    observe: {
      toast: ['[role="alert"]', '[role="status"]'],
      // A message added inside a live region that was already on the page.
      liveRegions: ['[role="alert"]', '[role="status"]', '[aria-live="polite"]', '[aria-live="assertive"]'],
      // Decision 15: the message's variant, matched on the element or inside it. Class words only name the variant; they
      // are never given to a script as a locator.
      toastSelectors: {
        success: ['[class*="success" i]'],
        error: ['[class*="error" i]', '[class*="danger" i]'],
        warning: ['[class*="warning" i]'],
        info: ['[class*="info" i]'],
      },
      // The message inside a toast; none: the toast's text without its buttons.
      toastText: [],
      // Owner decision 97: a success message that says a record was created (regex sources, English UI). Only used
      // together with a click on the new record's name.
      recordCreatedText: ['\\b(?:was|has been|successfully) (?:created|added)\\b', '\\b(?:created|added) successfully\\b'],
      // A field error: the element an invalid control names in aria-errormessage or aria-describedby.
      invalidControl: ['[aria-invalid="true"]'],
      spinner: ['[role="progressbar"]', '[aria-busy="true"]', '[class*="spinner" i]'],
      modal: ['[role="dialog"]', '[role="alertdialog"]', 'dialog[open]'],
      // An error summary: an alert inside a form or a dialog.
      errorSummarySelectors: ['form [role="alert"]', '[role="dialog"] [role="alert"]', 'dialog [role="alert"]'],
    },

    // REC-13 date pickers: clicks inside a container collapse into one `pickDate` step when the date input of the same
    // field changes. `fields` are the wrappers that tie a picker to its input (nearest one holding both).
    datePicker: {
      containers: ['[class*="datepicker" i]', '[class*="date-picker" i]', '[class*="calendar" i]', '[role="dialog"][aria-label*="date" i]'],
      fields: ['fieldset', '[role="group"]', '[class*="field" i]', '[class*="form-group" i]', '[class*="form-control" i]'],
    },

    // REC-14 grid edits. Inside a grid, clicks that open a cell editor and the change that follows become one `gridEdit`.
    // Row key: the first cell whose column header (or `columnFieldAttr`) is in `rowKeyColumns`, else `aria-rowindex`.
    grid: {
      roots: ['[role="grid"]', '[role="treegrid"]', 'table:has(thead th)', '[role="table"]'],
      rows: ['[role="row"]', 'tr'],
      cells: ['[role="gridcell"]', '[role="cell"]', '[role="rowheader"]', 'td', 'th[scope="row"]'],
      headers: ['[role="columnheader"]', 'th[scope="col"]', 'thead th'],
      columnFieldAttr: 'data-field',
      editTriggers: ['button[title^="Edit" i]', 'button[aria-label^="Edit" i]'],
      rowKeyColumns: ['ID', 'SKU', 'Code', 'Product Code', 'Item', 'Number', 'Order', 'Order Number', 'Invoice', 'Invoice Number', 'Reference', 'Email'],
      rowLabelColumns: ['Name', 'Product', 'Product Name', 'Title', 'Full Name', 'Customer', 'Description'],
    },

    // AUTO-05 login pages. Recorded steps on them are never replayed in generated code; the login strategy replaces them.
    // A login form at any other address is found by its password field (shared/automation.js loginForms).
    login: {
      // Paths of login pages (case-insensitive), matched on the path and the hash route.
      urlPatterns: ['/(?:log-?in|sign-?in|logon|signon|sso|oauth2?)(?:[/._?#]|$)'],
    },
  };
})(globalThis);
