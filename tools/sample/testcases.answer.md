```json
{
  "summary": "A sales employee creates the order \"Acme - 200 Widgets\" for Acme Corp in the New Order form, with a delivery date, the stage Confirmed and a contact email. After Save a message confirms the order and its page opens.",
  "testCases": [
    {
      "id": "TC-001",
      "title": "Create an order for a customer and open its page",
      "module": "Orders",
      "type": "Functional",
      "priority": "High",
      "tags": ["orders", "create", "smoke"],
      "acceptanceCriteria": ["AC-1", "AC-3"],
      "userContext": "Sales employee",
      "preconditions": ["The New Order form is open at /orders/new"],
      "dataSetup": ["Customer \"Acme Corp\" exists"],
      "testData": ["Order Name = Acme - 200 Widgets", "Customer Name = Acme Corp", "Delivery Date = 12/31/2026", "Stage = Confirmed", "Contact Email = <EMAIL_1>"],
      "steps": [
        { "step": 1, "action": "Enter \"Acme - 200 Widgets\" in \"Order Name\"", "expected": "\"Order Name\" shows \"Acme - 200 Widgets\"" },
        { "step": 2, "action": "Enter \"Acme\" in \"Customer Name\" and click the option \"Acme Corp\"", "expected": "\"Customer Name\" shows \"Acme Corp\"" },
        { "step": 3, "action": "Pick 12/31/2026 in \"Delivery Date\"", "expected": "\"Delivery Date\" shows \"12/31/2026\"" },
        { "step": 4, "action": "Click \"Stage\" and click the option \"Confirmed\"", "expected": "\"Stage\" shows \"Confirmed\"" },
        { "step": 5, "action": "Enter \"<EMAIL_1>\" in \"Contact Email\"", "expected": "\"Contact Email\" shows \"<EMAIL_1>\"" },
        { "step": 6, "action": "Click \"Save\"", "expected": "The message \"Order \"Acme - 200 Widgets\" was created.\" appears and the page of the new order opens" }
      ],
      "expectedResult": "The page of the new order opens with the heading \"Acme - 200 Widgets\", and the order is linked to the customer \"Acme Corp\"",
      "automationCandidate": { "value": true, "reason": "Main flow with stable role locators for every field" }
    },
    {
      "id": "TC-002",
      "title": "Save is blocked when \"Order Name\" is empty, and works once it is filled",
      "module": "Orders",
      "type": "Negative",
      "priority": "High",
      "tags": ["orders", "validation", "required"],
      "acceptanceCriteria": ["AC-2"],
      "userContext": "Sales employee",
      "preconditions": ["The New Order form is open at /orders/new"],
      "dataSetup": [],
      "testData": ["Order Name = (empty), then Acme - 200 Widgets", "Delivery Date = 12/31/2026", "Stage = Confirmed"],
      "steps": [
        { "step": 1, "action": "Leave \"Order Name\" empty and pick 12/31/2026 in \"Delivery Date\"", "expected": "\"Delivery Date\" shows \"12/31/2026\"" },
        { "step": 2, "action": "Click \"Stage\" and click the option \"Confirmed\"", "expected": "\"Stage\" shows \"Confirmed\"" },
        { "step": 3, "action": "Click \"Save\"", "expected": "An error names \"Order Name\" and the New Order form stays open" },
        { "step": 4, "action": "Enter \"Acme - 200 Widgets\" in \"Order Name\" and click \"Save\"", "expected": "The error is gone and the message \"Order \"Acme - 200 Widgets\" was created.\" appears" }
      ],
      "expectedResult": "Nothing is saved while \"Order Name\" is empty; one order is created after it is filled",
      "automationCandidate": { "value": true, "reason": "Short, repeatable check; the exact error text has to be recorded first" }
    },
    {
      "id": "TC-003",
      "title": "Create an order with only the required fields",
      "module": "Orders",
      "type": "Functional",
      "priority": "High",
      "tags": ["orders", "create", "required"],
      "acceptanceCriteria": ["AC-1"],
      "userContext": "Sales employee",
      "preconditions": ["The New Order form is open at /orders/new"],
      "dataSetup": [],
      "testData": ["Order Name = Required fields only", "Delivery Date = 12/31/2026", "Stage = Confirmed"],
      "steps": [
        { "step": 1, "action": "Enter \"Required fields only\" in \"Order Name\"", "expected": "\"Order Name\" shows \"Required fields only\"" },
        { "step": 2, "action": "Pick 12/31/2026 in \"Delivery Date\"", "expected": "\"Delivery Date\" shows \"12/31/2026\"" },
        { "step": 3, "action": "Click \"Stage\" and click the option \"Confirmed\"", "expected": "\"Stage\" shows \"Confirmed\"" },
        { "step": 4, "action": "Leave \"Customer Name\", \"Contact Email\" and \"Amount\" empty and click \"Save\"", "expected": "A message says that the order was created and the page of the new order opens" }
      ],
      "expectedResult": "The page of the new order opens with the heading \"Required fields only\"",
      "automationCandidate": { "value": true, "reason": "Same locators as TC-001 with less data" }
    },
    {
      "id": "TC-004",
      "title": "\"Contact Email\" refuses a value that is not an email address",
      "module": "Orders",
      "type": "Negative",
      "priority": "Medium",
      "tags": ["orders", "validation", "email"],
      "acceptanceCriteria": [],
      "userContext": "Sales employee",
      "preconditions": ["The New Order form is open at /orders/new", "Assumption: the form checks the format of \"Contact Email\", because the page marks it as an email field"],
      "dataSetup": [],
      "testData": ["Order Name = Email format check", "Delivery Date = 12/31/2026", "Stage = Confirmed", "Contact Email = not-an-email"],
      "steps": [
        { "step": 1, "action": "Enter \"Email format check\" in \"Order Name\"", "expected": "\"Order Name\" shows \"Email format check\"" },
        { "step": 2, "action": "Pick 12/31/2026 in \"Delivery Date\", then click \"Stage\" and click the option \"Confirmed\"", "expected": "Both fields show the chosen values" },
        { "step": 3, "action": "Enter \"not-an-email\" in \"Contact Email\"", "expected": "\"Contact Email\" shows \"not-an-email\"" },
        { "step": 4, "action": "Click \"Save\"", "expected": "A message about \"Contact Email\" asks for a valid address and the New Order form stays open" }
      ],
      "expectedResult": "No order named \"Email format check\" is created",
      "automationCandidate": { "value": false, "reason": "The message is not in the recording; record it first" }
    },
    {
      "id": "TC-005",
      "title": "\"Amount\" accepts its smallest step, 0.01",
      "module": "Orders",
      "type": "Boundary",
      "priority": "Medium",
      "tags": ["orders", "boundary", "amount"],
      "acceptanceCriteria": [],
      "userContext": "Sales employee",
      "preconditions": ["The New Order form is open at /orders/new"],
      "dataSetup": [],
      "testData": ["Order Name = Amount 0.01", "Delivery Date = 12/31/2026", "Stage = Confirmed", "Amount = 0.01"],
      "steps": [
        { "step": 1, "action": "Enter \"Amount 0.01\" in \"Order Name\"", "expected": "\"Order Name\" shows \"Amount 0.01\"" },
        { "step": 2, "action": "Pick 12/31/2026 in \"Delivery Date\", then click \"Stage\" and click the option \"Confirmed\"", "expected": "Both fields show the chosen values" },
        { "step": 3, "action": "Enter \"0.01\" in \"Amount\"", "expected": "\"Amount\" shows \"0.01\"" },
        { "step": 4, "action": "Click \"Save\"", "expected": "No error is shown for \"Amount\" and the page of the new order opens" }
      ],
      "expectedResult": "The order is created with the amount 0.01",
      "automationCandidate": { "value": true, "reason": "One extra field on the main flow" }
    },
    {
      "id": "TC-006",
      "title": "\"Amount\" refuses a value between two steps, 0.001",
      "module": "Orders",
      "type": "Boundary",
      "priority": "Low",
      "tags": ["orders", "boundary", "amount"],
      "acceptanceCriteria": [],
      "userContext": "Sales employee",
      "preconditions": ["The New Order form is open at /orders/new"],
      "dataSetup": [],
      "testData": ["Order Name = Amount 0.001", "Delivery Date = 12/31/2026", "Stage = Confirmed", "Amount = 0.001"],
      "steps": [
        { "step": 1, "action": "Enter \"Amount 0.001\" in \"Order Name\"", "expected": "\"Order Name\" shows \"Amount 0.001\"" },
        { "step": 2, "action": "Pick 12/31/2026 in \"Delivery Date\", then click \"Stage\" and click the option \"Confirmed\"", "expected": "Both fields show the chosen values" },
        { "step": 3, "action": "Enter \"0.001\" in \"Amount\"", "expected": "\"Amount\" shows \"0.001\"" },
        { "step": 4, "action": "Click \"Save\"", "expected": "A message about \"Amount\" says that the value is not allowed and the New Order form stays open" }
      ],
      "expectedResult": "No order named \"Amount 0.001\" is created",
      "automationCandidate": { "value": false, "reason": "The message is not in the recording; record it first" }
    }
  ]
}
```
