# Tracewright

A Chrome extension that records a journey through a web app and uses a model of your choice (Groq, Anthropic Claude,
OpenAI, Google Gemini, OpenRouter, or a local Ollama model) to turn it into manual test cases, Playwright or Selenium
scripts and bug reports.

Status: version 0.1.0, tested on the built-in demo app and against mock model servers. It has not been tried on a wide
range of real web apps yet. The Anthropic, Google Gemini and OpenRouter connections are tested against a mock server
only; for OpenAI, requests were also checked live from the evaluation tool, not from the side panel.

**User guide:** [Tracewright-Guide.pdf](Tracewright-Guide.pdf) walks through every screen with a worked example (its
source is [docs/guide/](docs/guide/)).

<table>
  <tr>
    <td align="center"><img src="docs/guide/img/record-steps.png" width="250" alt="Record tab with the recorded steps"><br><sub><b>Record:</b> steps appear as you work</sub></td>
    <td align="center"><img src="docs/guide/img/results-case.png" width="250" alt="A generated test case on the Results tab"><br><sub><b>Results:</b> cases with data and steps</sub></td>
    <td align="center"><img src="docs/guide/img/automation-files.png" width="250" alt="Generated Playwright files on the Automation tab"><br><sub><b>Automation:</b> Playwright or Selenium scripts</sub></td>
  </tr>
</table>

The screenshots were taken on the built-in demo app (so the badge reads "Local page") with an example model server; `npm run guide:shots` retakes them.

## Install

Tracewright is installed with "Load unpacked". It is not on the Chrome Web Store.

1. Use Chrome 116 or later.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select this project folder (the one that contains `manifest.json`).
4. Pin the extension and click its icon to open the side panel.

No build step is needed. `npm install` is only for the developer tests.

<p>
  <img src="docs/guide/img/first-run.png" width="250" alt="First run: the Get started checklist on the Record tab">
  &nbsp;
  <img src="docs/guide/img/settings-key.png" width="250" alt="Settings: API keys with a saved Groq key">
</p>

*First run: the Get started checklist, and Settings > API keys with a saved key.*

## Use

**See a finished example first:** click **Open the sample journey** on the Get started card, in the empty Record tab or in
**Settings > Help**. It opens a recording of the built-in demo app with 6 test cases and Playwright scripts for 2 of them.
It needs no key and sends nothing. A bar at the top says that the sample is open; **Remove sample** clears it. Your own
work is safe: you are asked before unsaved recording changes or scripts are replaced, and your test cases stay in Run
history. The sample itself is not added to Run history. The recording is real; its two model answers were written by
Claude Opus 5.6 from the prompts that Tracewright made (`tools/sample/`). To run the sample scripts, serve the demo app
with `npm run fixtures`.

**Finding your way:** the five tabs (Record, Context, Generate, Results, Automation) follow the work from left to right.
At the top right are the light or dark theme, **Tools** (the wrench) and **Settings** (the gear). A bar at the bottom
of these tabs holds the next step (on Record and Results, once there are steps or cases). On Generate and Automation it
has the run button with its size and estimated cost, or says why the run cannot start yet. An **i** button next to a heading or field opens a longer explanation.

1. **Getting started:** on a first run the Record tab shows a **Get started** checklist (open the web app you want
   to test, record a short flow, choose how to generate, generate test cases). Each step ticks itself and stays ticked; **Dismiss** hides it, and
   **Settings > Help > Show getting started** shows it again. Recording works without a key.
   **Settings > API keys:** choose a **Provider** (Groq, Anthropic (Claude), OpenAI, Google Gemini or OpenRouter),
   paste its API key and click **Save key**, then **Test key**. For every provider but Groq, Chrome first asks for
   access to that provider's host only; saving then tests the key and loads its model list, and if your default model
   cannot run (no key for it), the default becomes that provider's first model. Add as many providers as you like; each
   key is separate and is sent only to its own provider. Before you save, the section says which site Chrome will ask
   for; if you deny it, the key is not saved. If you remove the Groq key while another provider has models, Groq's
   models leave the pickers; a saved Groq selection is then shown as unavailable and you choose another model (it never
   runs through another provider). Turn off "Remember key on this computer" to keep a key only
   until the browser closes. The header pill reads **Add API key** until a key is saved, **Groq key: saved** (or the
   provider's name) with one key, **2 API keys saved** with more, **Local model** when only a local model is ready, and
   turns red only for **Key rejected** (a provider refused its saved key; save it again or run Test key) or
   **<Provider> key: locked**.
2. **Record:** open the web app you want to test. The first time, the Record tab asks you to confirm that the site is a
   test environment and to allow it; see [Test sites](#test-sites). Pages on this computer (`localhost`) need nothing.
   When the tab reads "Ready to record · Test site ·" and the host, click **Start recording**, work through the flow,
   then click **Stop recording**. The tabs show where you are: steps recorded, a check on Context once a user
   story is added, cases on Results, script files on Automation. The pencil button of a step edits it; login steps that
   follow each other share one row, marked "not sent". With no steps, the Record tab offers **Open a saved recording**,
   **Import recording (.json)** (it is added to the library and opened) and the three most recently saved recordings.
   - **Recording options** (collapsed after your first recording; the summary shows the current values): mask all
     typed values, screenshots, capture errors.
   - **Checks:** while recording, turn on **Assert mode** (or press Alt+Shift+A; change the key in
     `chrome://extensions/shortcuts`). Hold Alt and click an element to add a check: visible, hidden, text equals or
     contains, value equals, enabled, disabled, checked state, count of matches, or URL contains. The current value is
     filled in; edit it, then press Enter or click **Add check**. Escape closes the menu. The page does not receive
     the Alt+click.
   - **Observations:** messages (with their type), spinners (with how long they showed), dialogs that open, page-level
     errors and field errors are added to the steps automatically and marked "auto".
   - **Screenshots and errors** (both off by default): **Screenshots** takes a picture after each step, kept on this
     computer only; Chrome asks for access to all sites first, after Tracewright says why. **Capture errors** adds
     console errors and failed network requests as steps (from the next recording).
   - **New tabs:** when the recorded tab opens another tab, the panel asks **Follow new tab?**. Its steps are then
     recorded as tab 2, and moving between tabs adds "Switch to tab" steps.
3. **Context:** check the detected page (title, heading, breadcrumb, active tab, record ID, address, language) and correct
   anything wrong. Add a user story with acceptance criteria and the role of the user who ran the flow. Pick the prompt
   packs that fit: Forms and validation; Search, filters and tables; Cart and checkout; Login and sessions; File uploads;
   Roles and permissions.
4. **Generate:** choose the model, the number of cases (1 to 15), coverage types, priorities, language and detail
   level. The estimate shows the expected tokens and cost before you send anything, and **Cost on other models** what the
   same tokens would cost elsewhere. Click **Generate test cases**.
   The first time, **Preview what will be sent** opens instead (later with the **Preview** button): it shows the exact messages after masking, per
   batch, and lets you leave out the page snapshot or the prompt packs. More cases than the batch size
   (10 by default, **Settings > Advanced**) are generated in batches, one after the other; a failed batch can be
   retried on the Results tab. Progress (characters and cases received) shows while the answer streams in.
5. **Results:** search, filter (priority, type, module, acceptance criterion, tag), expand, edit any field,
   duplicate, delete or add cases, and undo the last change. **Regenerate with AI** rewrites one case from a note and
   shows both versions side by side before anything changes. **Review suite** has a second model score every case
   (clarity, atomicity, executability, expected result, grounding) and the suite (duplicates, coverage gaps,
   required fields without a negative case); a case that quotes a name the recording and the
   criteria do not show says so on its card, as a hint and not as an error. **Apply fix** sends a suggestion back through Regenerate. A model never reviews its own output: the model that
   generated the cases is not offered as reviewer, and choosing it in Settings is refused. Download CSV,
   TXT, Markdown or JSON (with review scores), or copy Markdown or text. Every download holds the cases as they are now,
   with your edits. The JSON file is one object: `format` (`tracewright-testcases`), `formatVersion`, `masked`, `scope`,
   `model`, `page`, `summary` and `testCases`, plus acceptance criteria and the review when the run has them.
   **Cost on other models** shows what the run's tokens would cost on every model with a price. **Run history** keeps the last 20 runs with every
   change: open, rename, delete or compare two runs. The original model output of a run stays available.
6. **Automation:** choose framework, language, a single file or page objects, and optionally data-driven tests (only
   cases with the same steps share one test and a data file; every value is checked). **Verify locators** checks each
   locator on the page in this tab (open the pages of the journey one after the other; earlier results are kept), highlights matches, and **Fix with AI** proposes a replacement that you can accept
   only after it matches exactly one visible element on the right page. As in Playwright, a match counts as visible only
   when its own box has a width and a height, and a role locator never counts an element hidden from the accessibility
   tree. Total and visible matches are shown apart: one visible element among hidden copies reads "only with a
   visibility filter" (an unfiltered Playwright locator fails in strict mode there), and Highlight names the numbered
   box that is the visible one. The table lists Locator, Result, Actions and How; scroll it sideways in a narrow panel.
   **Download all as .zip** saves every file of
   the run (spec, page classes, data files) in the folders their paths name, with the values shown (masked or
   original) and a `README.txt` listing the gaps, code checks and assumptions. Data files keep exact values.
   **Validation status** shows six checks that do not stand in for each other: response format, evidence grounding,
   locator verification, source syntax, compilation and runtime, each accepted, recovered, unverified or blocked.
   Tracewright compiles and runs nothing, so it never calls a script ready to run; do that in your own project. A script
   is blocked when it holds the ID of a record that was created while recording (a new run creates another one), runs a
   placeholder such as `<MISSING>` as if it were a locator or a value, needs a library the chosen framework does not
   bring, or was escaped twice by the model. **Code checks** name the lines of a finished script that need your
   correction, with the code and what to change: see
   [Messages after generating scripts](#messages-after-generating-scripts).
   **Locators by class** tells made-up locators from those the model honestly
   reported as missing. Such a file is kept as the model wrote
   it; when there is one safe way to read it, a recovered copy is offered beside it, named as one no parser has checked.
7. **Budget (Settings):** a per-run and a monthly cap in USD, and whether going over asks you or blocks the run. They
   cover every model call.
8. **Tools** (the wrench at the top right): **Bug report** turns a range of steps, its errors and screenshots, and your description into a report; the
   steps and evidence come from the recording, the model drafts the title, expected and actual results and severity,
   and you review it before downloading `.md`, `.txt` and the screenshots. **Model comparison** runs the same generation with 2 or 3 models and scores them with
   an independent judge. **Prompt packs** edits the built-in packs and adds your own.
9. **Test management export:** Results > **Download for** writes a CSV for Xray Cloud's Test Case Importer (or
   TestRail, Zephyr Scale, Azure DevOps, or your own profile from **Settings > Export profiles**) with a mapping guide.
   These are import files: values are kept exactly (a cell may start with `=` or `-`), so import them as downloaded
   rather than opening and resaving them in a spreadsheet. The ordinary CSV and RTM exports stay spreadsheet-safe.
10. **Passphrase (Settings):** encrypts the remembered key of the provider shown; unlock it once per browser session.
    Each provider's key has its own passphrase.
11. **Without an API key:** at the bottom of the Generate tab, and on the Automation tab for scripts, **Without an API
    key** makes one masked prompt. **Preview and copy the prompt** shows the exact text; copy it, paste it into your own
    AI tool, copy the code block it answers with, paste that into **Answer of your AI tool** and click **Use this
    answer**. The answer goes through the same checks as a model's answer. Paste the prompt only into an AI tool that
    your company allows for this data: names, companies, amounts and other text you typed stay readable. AI review,
    Regenerate, cases for uncovered criteria, Fix with AI, bug reports and model comparison still need a key or a local
    model. Scripts made this way are always separate tests, never data-driven.
12. **Local model (Settings, optional, off by default):** run models on this computer with
    [Ollama](https://ollama.com) instead of Groq. Turn on **Use local models on this computer (Ollama)**, keep or change
    the URL (`http://localhost:11434/v1`; only `localhost`, `127.0.0.1` or `[::1]` are accepted), click **Refresh
    local models**, then **Test local model**. Ollama refuses requests from extensions until you allow this one: set
    the `OLLAMA_ORIGINS` value the section shows (`chrome-extension://<this extension's id>`, nothing wider) and restart
    Ollama. Local models then appear after the cloud models wherever you choose a model; no API key is needed for them.

### Screens

<img src="docs/guide/img/page-assert.png" width="760" alt="Assert mode: Alt+click a field on the page to add a check">

*Assert mode: Alt+click a field on the page; the check menu opens with the current value filled in.*

<table>
  <tr>
    <td align="center"><img src="docs/guide/img/context-story.png" width="250" alt="Context tab: user story, acceptance criteria and user role"><br><sub><b>Context:</b> story, criteria, user role</sub></td>
    <td align="center"><img src="docs/guide/img/generate.png" width="250" alt="Generate tab: language, number of cases, coverage, and the cost in the bottom bar"><br><sub><b>Generate:</b> options, with the cost below</sub></td>
    <td align="center"><img src="docs/guide/img/generate-preview.png" width="250" alt="Preview what will be sent, after masking"><br><sub><b>Generate:</b> preview what is sent, masked</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/guide/img/results-review.png" width="250" alt="AI review of the suite by a second model"><br><sub><b>Results:</b> review by a second model</sub></td>
    <td align="center"><img src="docs/guide/img/automation-options.png" width="250" alt="Automation tab: framework, language, structure and login"><br><sub><b>Automation:</b> framework, language, login</sub></td>
    <td align="center"><img src="docs/guide/img/automation-status.png" width="250" alt="Validation status, notes and code checks of generated scripts"><br><sub><b>Automation:</b> validation status and code checks</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/guide/img/automation-verify.png" width="250" alt="Verify locators on the live page"><br><sub><b>Automation:</b> verify locators on the page</sub></td>
    <td align="center"><img src="docs/guide/img/automation-fix.png" width="250" alt="A locator fix proposed by the model and checked on the page"><br><sub><b>Automation:</b> Fix with AI, checked on the page</sub></td>
    <td align="center"><img src="docs/guide/img/tools-bug.png" width="250" alt="Tools: bug report drafted from recorded steps"><br><sub><b>Tools:</b> bug report from the steps</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/guide/img/tools-compare.png" width="250" alt="Tools: model comparison with an independent judge"><br><sub><b>Tools:</b> model comparison</sub></td>
    <td align="center"><img src="docs/guide/img/library-saved.png" width="250" alt="Recordings library on the Record tab"><br><sub><b>Library:</b> saved recordings</sub></td>
    <td align="center"><img src="docs/guide/img/record-dark.png" width="250" alt="Record tab in the dark theme"><br><sub><b>Dark theme:</b> the moon at the top right</sub></td>
  </tr>
</table>

### Messages after generating scripts

Yellow boxes above the files are warnings, not errors: the scripts were generated, and these are the points to check
before you run them.

| Message | What it means | What to do |
|---|---|---|
| **Code checks:** "takes the first, last or n-th match" | The model used `.first()`, `.last()` or `.nth()`. When several elements match, the script can act on the wrong one without failing. | Remove that part. If more than one element then matches, scope the locator to its dialog, card or row; if the others are hidden, add a visibility filter such as `.filter({ visible: true })`. Or generate the scripts again. |
| **Notes:** "5 gap(s) had no TODO comment in the code" | The model reported things the recording does not show, but did not mark them in the code. Tracewright added them as TODO comments at the top of the named file. | Read the TODO comments and fill in what is missing. |
| **Grounding:** "7 of 7 locators from the recording" | Green: every listed locator comes from your recording. It does not say that each one matches exactly one element today. | Run **Verify locators** on the page. |
| **Grounding:** "Not from the recording" | The model made up a locator or URL. Each is a gap with a TODO. | Check it with **Verify only these on the page**, then **Fix with AI** or correct it by hand. |
| **Validation status:** "Not execution-ready: some lines need correction (see Code checks)…" | Nothing blocks the scripts, but the code check found lines to correct. Tracewright did not compile or run them. | Correct the lines listed under **Code checks**, then compile and run the scripts in your own project. |
| **Validation status:** "Blocked" | A script cannot work as it is, for example because it holds the ID of a record created while recording. | Correct the points listed below the message first. |

The validation status, code checks, grounding and gaps are also in the `README.txt` of the .zip download and in the
Markdown download.

### Test sites

Tracewright records only sites you allow, one at a time. On a new site the Record tab shows a card: tick that the site is
a test environment, click **Allow**, and accept Chrome's prompt for that host. Pages on this computer (`localhost`,
`127.0.0.1`) work at once.

- A site is its exact address (`https://shop.example.com`): another port or another subdomain is another site.
- When a new tab or a frame of your app uses another address, add it in **Settings > Test sites**. Steps from a frame of
  a site you did not allow are not stored.
- **Remove** in the same list takes the site away and gives Chrome's permission back.

Do not record on a live system: a recording holds what you type and see.

## Known limitations

- **Generated scripts are not compiled or run.** The generated scripts of the evaluation benchmark were checked for
  evidence grounding, source syntax and libraries, and on the built-in test pages for their locators, but none was
  compiled or run against an application. Tracewright never shows a script as execution-ready without compile and
  runtime results: compile and run the scripts in your own project.
- **Rate limits.** Free plans with small per-minute token limits may refuse a script request. If that happens, select fewer
  test cases at a time, mark recorded steps you do not need **Ignore for generation**, or use a paid tier or another
  provider.
- **A short form with a password can be taken for a sign-in.** Login steps are left out of every request and replaced by
  the login you choose. A page with a login address (`/login`, `/signin` and similar) counts as one, and so does a form
  with one typed password and at most two other fields. The Generate and Automation tabs say how many steps were left out.
- **Created-record detection reads the English UI only.** A record opened from a message is known as created only when the
  message says so in English ("was created", "added successfully"). A record saved on a page whose address ends in `new`,
  `create` or `add` is recognized without the message. When a created record is not recognized, its ID is sent like any
  other record ID, and a script that hardcodes it is not blocked. Only numeric IDs, UUIDs and 24-digit hex IDs are
  recognized as record IDs.
- **A click on a table row is recorded only when the row can take the focus or shows a pointer**, so that a plain click on
  text in a table is not a step. A row that opens on click without either is missed.
- **Selenium cannot search by role.** For an element whose only good locator is its role and name, the script needs a
  text, attribute or CSS locator instead.

## Data sent to model providers

Tracewright has no server, account or analytics. The only network calls go to `api.groq.com`, to the other model
providers whose key you saved (see [Other cloud providers](#other-cloud-providers)), and, only if you turn on a local
model, to Ollama on this computer (see [Local model](#local-model-ollama-optional)). Each request goes to the provider
of the model you chose for that operation, and to no other.

**Generate** sends one request per batch to the chosen model's provider, for Groq
`https://api.groq.com/openai/v1/chat/completions` with your key in the `Authorization` header (one request when the
cases fit in one batch). Batch 2 onward also contains the titles of the
cases generated so far. **Preview what will be sent** shows each request exactly. Each request contains:

- **Model settings:** model, temperature, reasoning effort (GPT-OSS models only), output token limit and JSON mode.
- **Instructions:** fixed text written by Tracewright, plus your options (language, number of cases, coverage types,
  priorities, detail level). In **Advanced** prompt mode, your own system prompt is sent instead of this text.
- **Page context:** page title, main heading, breadcrumb, active tab, record ID, page address (path) and language, and the
  names of the page's main buttons and sections. Corrections you make on the Context tab replace the detected values.
- **User story, acceptance criteria and user role** (Context tab), when you entered them.
- **Recorded steps (at most 300):** recorded login steps are removed first, and the request
  says every case starts with the user signed in. For each remaining step: the action, the on-screen name of the element, its best locator, frame and
  shadow DOM host selectors, values you typed or picked, and page paths, including the URL query string. Steps include
  your assert-mode checks with their expected values, and the automatic observations: message text and type, dialog
  titles, page and field error text, and spinner durations. They also include comments and notes you wrote in the
  step editor, grid edits (row key such as a product code, row label, column, old and new value), date picks,
  hover, double-click and drag targets, and for uploads the file names and sizes (never
  file contents). Steps you marked "Ignore for generation" are not sent.
- **Page snapshots (the 3 most recent pages, never a login page):** field labels, `name` attributes, required and read-only
  flags, current values, the limits the page sets (type, minimum, maximum, step, length, pattern, and up to 15 choices of
  a list), values the app marks with a test attribute (a total, a price; up to 40), up to 60 button names and up to 40 link texts with their paths.
- **Prompt packs and team instructions:** the text of the packs you selected (built-in, edited or your own, each
  ending with the fixed evidence clause), and your team instructions if you chose the **Custom** prompt mode.
- **Generate cases for uncovered criteria** (Results tab) sends the same kind of request, plus the titles of the
  existing cases so they are not repeated.

**Generate scripts** (Automation tab) sends one request to the same endpoint. It contains:

- **Model settings** as above, with JSON mode.
- **Instructions:** fixed text written by Tracewright: the framework and language, their default conventions, the
  login strategy (names of environment variables only, never their values), the locator rules and, for the
  credentials strategy, the recorded locators of the login form.
- **The selected test cases** as they are stored (already masked), the page context, the recorded steps with a
  locator for each step, your assert-mode checks and the automatic observations, and the fields and marked
  values of the visited pages with their locators and limits (newest page first, at most 80 lines). **Recorded login steps are removed**, as for Generate (a login address, or a sign-in form), and so are page snapshots of those pages: the username you typed on a login page is
  not sent.
- **Your reference script**, if you saved one for that framework and language.
- **Page objects and data-driven** (when chosen): the page class names and step numbers, and which case IDs share the
  same steps, both computed by Tracewright. If a data-driven answer fails the checks, a second request without the
  data-driven rules is sent.

**Review suite** (Results tab) sends the cases (masked, as stored), the page context, the acceptance criteria,
the recorded steps and the field list of the latest snapshot (when the run's recording is open), the names of
required fields, and the names quoted in the cases that Tracewright did not find in any of these. Prompt packs and team instructions are not sent. It goes to the review model (Settings > Advanced).

**Regenerate with AI** and **Apply fix** send the case, your note (masked) and, for Apply fix, the review's findings,
plus the same context as Generate.

**Fix with AI** (Automation tab) sends the locator, its intent, the code lines that use it, and a fresh snapshot of
the page area in the tab: up to 10 matching elements, or up to 25 visible interactive elements near it, each with its
tag, role, on-screen name, label, placeholder, title, text (80 characters at most), name, id, test attributes and its
ranked locator candidates. The snapshot is masked like everything else.

**Errors from the session** (when "Capture errors" was on while recording): console errors, script errors and
failed network requests are steps of the recording, so Generate sends them with the other steps (masked; the
"Errors from the session" section of the preview can remove them). A console message is cut to 300 characters; a
network error is sent as its method, URL without the query string, and status or error name.

**Draft bug report** (Tools tab) sends the steps you picked, word for word as the step list shows them, the errors and
observations in that range, your description of what went wrong (masked), the page context and the user role,
and the file names of the screenshots you attached, never the images. The model returns only the title, the expected
and actual results and the severity; the environment, steps and evidence in the report come from the recording.

**Compare models** (Tools tab) sends the Generate request once to each compared model, then each suite (masked, without
the name of the model that wrote it) to the judge model with the same request as Review suite.

**Without an API key** Tracewright sends nothing: you copy the text yourself. It is the Generate or script request as one
message, with every value detector on, also those turned off in Settings.

**Masking before anything leaves the browser:**

Tracewright provides best-effort sensitive-data masking. Masking does not guarantee complete removal of confidential
information. For sensitive environments, enable 'Mask all typed values', disable screenshots and review recordings,
assertions, exports and AI request previews before sharing or generating content. Previously entered values displayed
in read-only fields or closed grid cells may remain visible. Use non-confidential test data wherever possible.

- Password fields, and fields whose name, id, label or table column matches the sensitive pattern (default
  `pass|secret|token|otp|cvv|card|ssn|iban|account.?number`), are recorded as `<MASKED>`. Their real values never
  leave the page.
- The same holds for a choice in a custom drop-down or search list: the option you click and the text the control then
  shows are recorded as `<MASKED>`, in the steps and in the page snapshot. The step still says which field the value was
  chosen in, and it keeps no locator for the option (every locator of it would contain the value), so a generated
  script reports that step as a gap. The option's field is found through the list's `aria-controls` or `aria-owns`
  link, or through the field it sits in. An option in a list that no field owns is masked when the list itself, the
  group around it or its field's name is sensitive (a multi-select's two lists), and then names the list instead.
- A masked field keeps its name, but its value is also taken out of the element's own text and locators:
  a native select's option list, the text of a text area or rich text field, and the value of a compound field (the
  whole field is masked when one of its parts is sensitive). A click on an element that holds such a field, for
  example a whole table row, records that element's text rebuilt from the page with each masked control written as
  `<MASKED>`: its other text (a product code, a total) stays and no part of a value does, even a one-character value
  right next to a code. Locators made from the element's text are dropped. When the element holds too many controls
  to inspect (over 1,000), its text, name, copied attributes (id, test ids) and every locator except a CSS path of tag
  names and positions are not recorded; its role and the kind of step are. A grid row is never named by a
  masked value (a sensitive
  column, or a typed value under "Mask all typed values"); the next key column or the row number is used.
- **Mask all typed values** on the Record tab does the same for every typed value and every choice in a
  drop-down or list, in the steps and in the page snapshot, rich text, compound fields and multi-select lists included. A locator that contains
  `<MASKED>` is never counted as grounded in the recording.
- Before sending, emails, phone numbers, payment card numbers (Luhn-checked), SSN-like numbers, IBANs, access
  tokens (bearer tokens, JWTs), Salesforce session IDs and `sid=` URL parameters are replaced with placeholders such as `<EMAIL_1>`. The same value always
  gets the same placeholder. Record ids are not masked, with one exception: the id of a record that the recorded steps
  created is replaced by a name such as `<NEW_ORDER_ID_1>` in every request, because each run creates another record.
  The recording keeps the real id, and a generated script that uses such a name as a value is marked as blocked. Team instructions, an Advanced system prompt and a
  reference script are masked the same way. Script generation continues the placeholders of the test case run, so
  `<EMAIL_1>` means the same value in cases and scripts.
- The placeholder-to-value table stays in this browser with the results. It is used to show real values in the
  Results tab ("Show original values locally") and, only if you turn off "Keep masked in exports", in exported
  files. For scripts, "Generate scripts with: Original values (local only)" restores them in the code shown and
  downloaded. `<MASKED>` values have no stored original and are never restored.

You can change the pattern and turn detectors on or off in **Settings > Masking**.

**Not sent:** screenshots (they stay on this computer; a bug report prompt names them only),
cookies, page HTML, and anything from tabs you did not record or follow.

### Local model (Ollama, optional)

When you choose a local model (Settings > Local model, off by default), the same requests described above go to
Ollama's OpenAI-compatible API on this computer (`http://localhost:11434/v1/chat/completions` by default) instead of
Groq, masked in exactly the same way: Ollama may keep logs, so local is no exception to masking.
No Groq key or other credential is sent. Only `localhost`, `127.0.0.1` and `[::1]` are accepted; any other host is
refused before anything is sent, and a redirect from the local server stops the request.
**Refresh local models** reads `/v1/models`. **Test local model** sends one short fixed request (no recording data).

Local calls are recorded with a known cost of $0.00 and counted apart from Groq usage (Settings > Usage this month), so
budget caps never ask about them. The `OLLAMA_ORIGINS` setting names this extension's exact origin, so other
extensions and websites stay refused by Ollama.

### Other cloud providers

**Independent reviewer and judge:** the same underlying model counts as one model
whatever the provider, version or snapshot: `openai/gpt-oss-120b` on Groq, on OpenRouter and `gpt-oss:120b` on Ollama
are one model; so are `llama-3.3-70b-versatile` on Groq, `meta-llama/llama-3.3-70b-instruct` on OpenRouter and
`llama3.3:70b` on Ollama, and the versions of one line such as `claude-sonnet-4-5` and `claude-sonnet-5-5`. Sizes and
tiers are different models. One never reviews or judges another's output. The equivalences are listed in
`shared/model-identity.js`; models not listed there are only ever equal to themselves.

When you choose a model of another provider, the same masked requests described above go to that
provider instead of Groq, with that provider's key only:

| Provider | Requests go to | Key sent as |
|---|---|---|
| Anthropic (Claude) | `https://api.anthropic.com/v1/messages` | `x-api-key` header, with `anthropic-version` and the header that allows a browser extension to call the API |
| OpenAI | `https://api.openai.com/v1/chat/completions` | `Authorization: Bearer` |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` | `Authorization: Bearer` |
| OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | `Authorization: Bearer` |

OpenRouter forwards each request to the vendor of the model you picked (named before the slash, for example
`anthropic/...`), under OpenRouter's and that vendor's data policies. Reasoning effort is sent only to Groq's GPT-OSS
models; Anthropic gets no JSON mode setting. Each provider's host is an optional Chrome permission, asked for when you
save its key and given back when you remove it (or clear all data).

**Prices:** Groq, Anthropic, OpenAI and Gemini have starting prices, read on their pricing pages in December 2026
(standard prices per 1M tokens, without caching or batch discounts). Costs say "check pricing" until you mark a row
Verified in **Settings > Advanced limits and pricing**. Some models charge more for a long prompt; the row says so and
the cost follows it. Tables you saved earlier get the new rows once, and your own rows are not changed. OpenRouter
models and any model without a row have an unknown cost, and a budget cap asks before each run.

**Test key** and **Refresh model list** send only the chosen provider's key to its model list
(`GET https://api.groq.com/openai/v1/models` for Groq; `/v1/models` of the other hosts; for OpenRouter, also
`GET https://openrouter.ai/api/v1/key` to check the key, because its model list needs none).

## Data stored in the browser

Everything stays in this Chrome profile:

- **`chrome.storage.local`:** settings (including your test sites, reference scripts and prompt packs), the current recording
  (with unmasked values, except masked fields, and its story and user role) and the state before your last step
  edit, the latest results and the latest generated scripts with their placeholder-to-value tables, monthly usage
  totals, and the model list and capability caches.
- **Screenshots** (when "Screenshots" is on): one JPEG after each recorded step, in IndexedDB, with password and
  sensitive fields blacked out before the image is stored: inputs, drop-downs and search fields, their open lists,
  multi-select lists and rich text, inside open and closed shadow
  roots, and whole frames that hold such a field. With "Mask all typed values" every editable value and every open list
  is blacked out. The page is read just before and just after the capture; when it moved in between, another tab was
  shown in the window at any moment in between (even away and back), a frame holding a masked field moved or was
  replaced, the page is pinch-zoomed, has too many fields to check, or shows a frame from another site that the
  recorder cannot read, **no screenshot is stored** and the step says why. Other names, emails and amounts on the page (outside fields) stay visible. Downloads
  are the stored image itself. They are kept until the size cap (200 MB) or age cap (30 days) in **Settings > Data** removes
  the oldest, or you delete them. Screenshots need Chrome's "access to all sites" permission, asked for only when you
  turn them on; turning them off removes it again. It never replaces
  the confirmation of a test site.
- **Copied prompts:** after you copy a prompt without an API key, `chrome.storage.local` keeps the recording, the settings
  and the selected cases it was made from (unmasked, like the recording itself), so the answer can be checked against
  them. They are deleted when the answer is stored, when you clear the recording, and by "Clear all data".
- **Tools output:** the latest bug report and model comparison in `chrome.storage.local`, masked, with
  their own placeholder-to-value tables.
- **IndexedDB `tracewright`:** the recordings library (saved recordings, unmasked like the current one) and the **run history**: the last 20 test case runs, each with its
  current cases, the original model output, the review, the change log, the settings used, every call's usage and
  cost, and its placeholder-to-value table. Recording exports (`.md`, `.json`) are masked unless you turn off
  "Keep masked in exports"; each file says which values it holds.
- **API keys** (Groq's and each other provider's, each under its own name): in `chrome.storage.session` when "Remember key" is off; it is cleared when the browser closes
  and Tracewright's content scripts cannot read it. When "Remember key" is on, it is in `chrome.storage.local`.
  Chrome lets the extension's own content scripts read that area, but they never do. The key is never sent to a
  page, and the background refuses key requests that do not come from the side panel. With **a passphrase** (Settings,
  remembered keys only), `chrome.storage.local` holds only the encrypted key (AES-GCM 256, key derived with
  PBKDF2-SHA256, 600,000 iterations); you unlock it once per browser session and the unlocked copy is kept in
  `chrome.storage.session`. A forgotten passphrase cannot be recovered: remove the key and save it again.

- **Getting-started milestones and key state:** which checklist steps were completed (dates only), whether the card
  was dismissed, and whether each provider rejected its saved key (a counter and a yes or no per provider; no key
  material, no response).

**Settings > Clear all data** deletes all of it.

## Development

Node 20 or later is used only for tooling and tests. The extension has no runtime npm dependencies.

| Command | What it does |
|---|---|
| `npm install` | Installs Playwright (dev only) |
| `npm test` | Unit tests (`node --test`) |
| `npm run test:update-golden` | Rewrites the golden files in `tests/golden/` after an intended change |
| `npm run fixtures` | Serves the demo app on `http://localhost:4310` (second origin on 4311) |
| `npm run e2e` | Playwright tests with the unpacked extension in Chromium and a mock Groq server |
| `npm run icons` | Regenerates `icons/*.png` |
| `npm run eval` | Runs the benchmark recordings in `tests/eval/cases/` through the real pipeline with a deterministic mock model |
| `npm run eval:live -- --provider groq --model <id>` | The same with a real model; the key is read only from `TW_EVAL_<PROVIDER>_KEY`; results stay in `eval-results/` (git-ignored) |
| `npm run eval:compare`, `eval:replay`, `eval:diagnose`, `eval:capacity` | Compare results, score kept answers again, explain findings, show token use and output limits; none of them calls a provider |
| `npm run eval:dom -- <result.json> --out <new.json>` | Replays the benchmark journeys on the fixture pages and checks the locators of kept answers in a real browser, with the extension's verifier and with the script's own rules; no provider call, no generated code is run |
| `npm run eval:locators -- <result.json> --out <new.json>` | Compares the locators a kept answer lists with the locators its code really uses; reads text only, no generated code is run |
| `npm run eval:live:traced -- <same options>` | A live run that also records the latency and token counts of every request, never the key, prompts or answers |
| `npm run eval:providers -- --run "A=a.json" --run "B=b.json"` | One scorecard over results of different providers; no provider call |
| `npm run sample:build` | Rebuilds `sample/journey.json`: records the demo app with the extension and pastes the answers in `tools/sample/` |
| `npm run guide:shots` | Retakes the user guide screenshots in `docs/guide/img/` (example journey on the fixture pages, with an example model server) |
| `npm run guide:pdf` | Rebuilds `Tracewright-Guide.pdf` from `docs/guide/index.html` |

E2E tests use Playwright's bundled Chromium, because branded Chrome no longer loads unpacked extensions from the
command line. Set `HEADED=1` to watch them.

Every selector and URL pattern is a default in [shared/site-config.js](shared/site-config.js), taken from the HTML and
ARIA standards. You can override any of them without code changes in **Settings > Page selector config**, for example
when your app shows its messages without an ARIA role. How locators are chosen is described in
[docs/locator-strategy.md](docs/locator-strategy.md).

## License

[MIT](LICENSE)
