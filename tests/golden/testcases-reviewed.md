# Test cases: Acme - 200 Widgets

## Summary

Order creation and stage changes.

## Page context

| Item | Value |
|---|---|
| Page | /orders/1042 |
| Main heading | Acme - 200 Widgets |
| Breadcrumb | Orders > Acme - 200 Widgets |
| Active tab | Details |
| UI language | en-US |

## Test cases (2)

| ID | Title | Type | Priority |
|---|---|---|---|
| TC-001 | Create an order with all required fields | Functional | High |
| TC-002 | =SUM(A1) formula-like title \| with a pipe | Negative | Medium |

### TC-001: Create an order with all required fields

- **Module:** Orders
- **Type:** Functional
- **Priority:** High
- **Tags:** smoke, order
- **Acceptance criteria:** AC-1
- **User context:** Sales User
- **Review score:** 4.2
- **Preconditions:**
  - User can create orders
  - Customer "Acme Corp" exists
- **Data setup:**
  - Customer "Acme Corp"
- **Test data:**
  - Order Name = Acme - 200 Widgets
  - Stage = Confirmed

| # | Action | Expected |
|---|---|---|
| 1 | Click "New" on the Orders list view | The "New Order" dialog opens |
| 2 | Enter "Acme - 200 Widgets" in "Order Name" | The value is shown |
| 3 | Click "Save" | Toast "Order "Acme - 200 Widgets" was created." appears |

**Expected result:** The order record page opens with Stage "Confirmed"

**Automation candidate:** Yes (Stable, repeatable flow)

### TC-002: =SUM(A1) formula-like title | with a pipe

- **Module:** Orders
- **Type:** Negative
- **Priority:** Medium
- **Review score:** 2.4 (before edit)
- **Test data:**
  - -5 discount
  - @mention

| # | Action | Expected |
|---|---|---|
| 1 | Leave "Order Name" empty and click "Save". This step text is deliberately long so that the plain text export has to wrap it across more than one line of output. | Error "Complete this field." under "Order Name"<br>and a page-level error |

**Expected result:** + The record is not saved — Ünïcödé ✓

**Automation candidate:** No

## AI review

- **Overall score:** 3.3 / 5
- **Reviewed by:** openai/gpt-oss-20b

### Possible duplicates

- TC-001 and TC-002: Both save an order

### Coverage gaps

- AC-2: No case covers it

### Required fields without a negative case

None.
