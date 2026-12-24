// Sample reference script (owner decision 14): Playwright, TypeScript, @playwright/test (AUTO-01 conventions).
// Flow: create an order in the "New Order" dialog and check the success message.
// Address and session (AUTO-05): APP_URL, and APP_STORAGE_STATE when the application needs a sign-in, from the environment.
// Credentials never appear in code.
import { test, expect, type Page } from '@playwright/test';

// Locators follow docs/locator-strategy.md: role + exact name, visible copies only, scoped to the dialog.
// Written for the demo app of this repository (npm run fixtures). Use the locators of your own application.
const dialog = (page: Page) => page.locator('[role="dialog"]').filter({ visible: true });
const spinners = (page: Page) => page.locator('[role="progressbar"]').filter({ visible: true });
const toastMessage = (page: Page) => page.locator('[role="status"]').filter({ visible: true });

const baseUrl = process.env.APP_URL;
// The file of a saved session: npx playwright codegen --save-storage=<file> <address>
test.use({ storageState: process.env.APP_STORAGE_STATE || undefined });

test.describe('Orders', () => {
  test.beforeAll(() => {
    if (!baseUrl) throw new Error('Set APP_URL to the address of the application.');
  });

  test('TC-001 Create an order with the required fields', async ({ page }) => {
    const name = `Tracewright sample ${Date.now()}`;
    await page.goto(new URL('/orders/new', baseUrl).toString());
    const form = dialog(page);
    await expect(form).toBeVisible();

    await form.getByRole('textbox', { name: '*Order Name', exact: true }).fill(name);
    // Dates use the recorded locale format (en-US here).
    await form.getByRole('textbox', { name: '*Delivery Date', exact: true }).fill('12/31/2026');
    // Combobox: click it by its label, then pick the option by its exact name.
    await form.getByRole('combobox', { name: '*Stage', exact: true }).click();
    await page.getByRole('option', { name: 'Confirmed', exact: true }).click();

    // "Save" only: exact matching keeps "Save & New" out.
    await form.getByRole('button', { name: 'Save', exact: true }).click();

    // Wait for the outcome, never a fixed delay.
    await expect(spinners(page)).toHaveCount(0);
    await expect(toastMessage(page)).toHaveText(`Order "${name}" was created.`);
  });
});
