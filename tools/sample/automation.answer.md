```json
{
  "framework": "playwright",
  "language": "TypeScript",
  "followsReference": false,
  "files": [
    {
      "path": "pages/OrdersNewPage.ts",
      "role": "page",
      "content": "import { expect, type Locator, type Page } from '@playwright/test';\n\nconst BASE_URL = process.env.APP_URL || 'http://localhost:4310';\n\n/** The New Order form (/orders/new). */\nexport class OrdersNewPage {\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  readonly orderName: Locator;\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  readonly customerName: Locator;\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  readonly deliveryDate: Locator;\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  readonly stage: Locator;\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  readonly contactEmail: Locator;\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  readonly save: Locator;\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  readonly spinner: Locator;\n\n  constructor(private readonly page: Page) {\n    this.orderName = page.getByRole('textbox', { name: '*Order Name', exact: true });\n    this.customerName = page.getByRole('combobox', { name: 'Customer Name', exact: true });\n    this.deliveryDate = page.getByRole('textbox', { name: '*Delivery Date', exact: true });\n    this.stage = page.getByRole('combobox', { name: '*Stage', exact: true });\n    this.contactEmail = page.getByRole('textbox', { name: 'Contact Email', exact: true });\n    // A hidden copy of the button also matches, so only the visible one is used.\n    this.save = page.getByRole('button', { name: 'Save', exact: true }).filter({ visible: true });\n    this.spinner = page.locator('[role=\"progressbar\"]');\n  }\n\n  async open(): Promise<void> {\n    await this.page.goto(`${BASE_URL}/orders/new`);\n    await expect(this.orderName).toBeVisible();\n  }\n\n  async pickCustomer(search: string, name: string): Promise<void> {\n    await this.customerName.fill(search);\n    await this.option(name).click();\n    await expect(this.customerName).toHaveValue(name);\n  }\n\n  async enterDeliveryDate(date: string): Promise<void> {\n    await this.deliveryDate.fill(date);\n    await this.deliveryDate.press('Tab');\n    await expect(this.deliveryDate).toHaveValue(date);\n  }\n\n  async pickStage(name: string): Promise<void> {\n    await this.stage.click();\n    await this.option(name).click();\n  }\n\n  /** Click Save and wait until the page has finished working on it. */\n  async submit(): Promise<void> {\n    await this.save.click();\n    await expect(this.spinner).toBeHidden();\n  }\n\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  private option(name: string): Locator {\n    return this.page.getByRole('option', { name, exact: true });\n  }\n}\n"
    },
    {
      "path": "pages/OrderPage.ts",
      "role": "page",
      "content": "import { expect, type Locator, type Page } from '@playwright/test';\n\n/** The page of one order (/orders/:id). It is reached by saving the form, never by its address. */\nexport class OrderPage {\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  readonly message: Locator;\n\n  constructor(private readonly page: Page) {\n    this.message = page.locator('[role=\"status\"]');\n  }\n\n  // NOT YET CONFIRMED: recorded 2026-12-24\n  title(orderName: string): Locator {\n    const header = this.page.locator('header').filter({ has: this.page.getByRole('heading', { name: orderName, exact: true }), visible: true });\n    return header.getByText(orderName, { exact: true });\n  }\n\n  async expectCreated(orderName: string): Promise<void> {\n    await expect(this.message.filter({ hasText: orderName })).toHaveText(`Order \"${orderName}\" was created.`);\n    await expect(this.title(orderName)).toHaveText(orderName);\n    await expect(this.page).not.toHaveURL(/\\/orders\\/new$/);\n  }\n}\n"
    },
    {
      "path": "tests/new-order.spec.ts",
      "role": "spec",
      "content": "import { test, expect } from '@playwright/test';\nimport { OrdersNewPage } from '../pages/OrdersNewPage';\nimport { OrderPage } from '../pages/OrderPage';\n\n// A saved session, for an application with a sign-in. Without the variable the tests run without a session.\ntest.use({ storageState: process.env.APP_STORAGE_STATE || undefined });\n\ntest.describe('New Order', () => {\n  test('TC-001 Create an order for a customer and open its page', async ({ page }) => {\n    const form = new OrdersNewPage(page);\n    const order = new OrderPage(page);\n    await form.open();\n    await form.orderName.fill('Acme - 200 Widgets');\n    await form.pickCustomer('Acme', 'Acme Corp');\n    await form.enterDeliveryDate('12/31/2026');\n    await form.pickStage('Confirmed');\n    await form.contactEmail.fill('<EMAIL_1>');\n    await expect(form.contactEmail).toHaveValue('<EMAIL_1>');\n    await form.submit();\n    await order.expectCreated('Acme - 200 Widgets');\n    // TODO: The customer shown on the page of the new order was not recorded, so the link to \"Acme Corp\" is not checked there. Add an assert step on that page.\n  });\n\n  test('TC-002 Save is blocked when \"Order Name\" is empty, and works once it is filled', async ({ page }) => {\n    const form = new OrdersNewPage(page);\n    const order = new OrderPage(page);\n    await form.open();\n    await form.enterDeliveryDate('12/31/2026');\n    await form.pickStage('Confirmed');\n    await form.submit();\n    // TODO: The error shown for an empty \"Order Name\" was not recorded, so its text and element are unknown. Record Save with an empty \"Order Name\" to add the check.\n    await expect(page).toHaveURL(/\\/orders\\/new$/);\n    await expect(form.orderName).toBeVisible();\n    await form.orderName.fill('Acme - 200 Widgets');\n    await form.submit();\n    await order.expectCreated('Acme - 200 Widgets');\n  });\n});\n"
    }
  ],
  "locators": [
    {
      "id": "L1",
      "intent": "Order Name field",
      "strategy": "role",
      "value": "textbox",
      "name": "*Order Name",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        2,
        3
      ]
    },
    {
      "id": "L2",
      "intent": "Customer Name search field",
      "strategy": "role",
      "value": "combobox",
      "name": "Customer Name",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        4,
        6
      ]
    },
    {
      "id": "L3",
      "intent": "Acme Corp in the customer list",
      "strategy": "role",
      "value": "option",
      "name": "Acme Corp",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        5
      ]
    },
    {
      "id": "L4",
      "intent": "Delivery Date field",
      "strategy": "role",
      "value": "textbox",
      "name": "*Delivery Date",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        7
      ]
    },
    {
      "id": "L5",
      "intent": "Stage list",
      "strategy": "role",
      "value": "combobox",
      "name": "*Stage",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        8
      ]
    },
    {
      "id": "L6",
      "intent": "Confirmed in the stage list",
      "strategy": "role",
      "value": "option",
      "name": "Confirmed",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        9
      ]
    },
    {
      "id": "L7",
      "intent": "Contact Email field",
      "strategy": "role",
      "value": "textbox",
      "name": "Contact Email",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        10,
        11
      ]
    },
    {
      "id": "L8",
      "intent": "Save button (the visible one)",
      "strategy": "role",
      "value": "button",
      "name": "Save",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        14
      ]
    },
    {
      "id": "L9",
      "intent": "Spinner after Save",
      "strategy": "css",
      "value": "[role=\"progressbar\"]",
      "name": "",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrdersNewPage.ts"
      ],
      "steps": [
        15
      ]
    },
    {
      "id": "L10",
      "intent": "Message after Save",
      "strategy": "css",
      "value": "[role=\"status\"]",
      "name": "",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrderPage.ts"
      ],
      "steps": [
        17
      ]
    },
    {
      "id": "L11",
      "intent": "Heading of the order page",
      "strategy": "role",
      "value": "heading",
      "name": "Acme - 200 Widgets",
      "framePath": [],
      "shadowPath": [],
      "usedIn": [
        "pages/OrderPage.ts"
      ],
      "steps": [
        18
      ]
    }
  ],
  "gaps": [
    "The error shown for an empty \"Order Name\" was not recorded, so its text and element are unknown. Record Save with an empty \"Order Name\" to add the check.",
    "The customer shown on the page of the new order was not recorded, so the link to \"Acme Corp\" is not checked there. Add an assert step on that page."
  ],
  "assumptions": [
    "APP_URL names the application under test; without it the tests use http://localhost:4310.",
    "An application with a sign-in needs APP_STORAGE_STATE. `npx playwright codegen --save-storage=<file> <address>` creates the file after signing in by hand.",
    "The customer \"Acme Corp\" exists.",
    "\"Confirmed\" is an option of \"Stage\" for the signed-in user."
  ],
  "deviations": []
}
```
