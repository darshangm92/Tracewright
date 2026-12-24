# Sample reference script (owner decision 14): Playwright, Python, pytest-playwright `page` fixture (AUTO-01).
# Flow: create an order in the "New Order" dialog and check the success message.
# Address and session (AUTO-05): APP_URL, and APP_STORAGE_STATE when the application needs a sign-in, from the environment.
# Credentials never appear in code.
import os
import uuid
from urllib.parse import urljoin

import pytest
from playwright.sync_api import Page, expect

# Locators follow docs/locator-strategy.md: role + exact name, visible copies only, scoped to the dialog.
# Written for the demo app of this repository (npm run fixtures). Use the locators of your own application.
DIALOG = '[role="dialog"]'
SPINNERS = '[role="progressbar"]'
TOAST_MESSAGE = '[role="status"]'


@pytest.fixture(scope="session")
def browser_context_args(browser_context_args):
    # The file of a saved session: playwright codegen --save-storage=<file> <address>
    state = os.environ.get("APP_STORAGE_STATE")
    return {**browser_context_args, "storage_state": state} if state else browser_context_args


@pytest.fixture
def app_url():
    url = os.environ.get("APP_URL")
    if not url:
        pytest.fail("Set APP_URL to the address of the application.")
    return url


def test_tc_001_create_order(page: Page, app_url: str):
    """TC-001 Create an order with the required fields."""
    name = f"Tracewright sample {uuid.uuid4().hex[:6]}"
    page.goto(urljoin(app_url, "/orders/new"))
    form = page.locator(DIALOG).filter(visible=True)
    expect(form).to_be_visible()

    form.get_by_role("textbox", name="*Order Name", exact=True).fill(name)
    # Dates use the recorded locale format (en-US here).
    form.get_by_role("textbox", name="*Delivery Date", exact=True).fill("12/31/2026")
    # Combobox: click it by its label, then pick the option by its exact name.
    form.get_by_role("combobox", name="*Stage", exact=True).click()
    page.get_by_role("option", name="Confirmed", exact=True).click()

    # "Save" only: exact matching keeps "Save & New" out.
    form.get_by_role("button", name="Save", exact=True).click()

    # Wait for the outcome, never a fixed delay.
    expect(page.locator(SPINNERS).filter(visible=True)).to_have_count(0)
    expect(page.locator(TOAST_MESSAGE).filter(visible=True)).to_have_text(f'Order "{name}" was created.')
