# Sample reference script (owner decision 14): Selenium 4, Python, pytest, WebDriverWait (AUTO-01).
# Flow: create an order in the "New Order" dialog and check the success message.
# Address and session (AUTO-05): APP_URL, and APP_STORAGE_STATE when the application needs a sign-in, from the environment.
# Credentials never appear in code. Selenium Manager finds the driver: no driver paths.
import json
import os
import uuid
from urllib.parse import urljoin, urlsplit

import pytest
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

# Locators follow docs/locator-strategy.md (Selenium order): stable attributes by CSS, exact text with
# normalize-space(.)= in the light DOM, never contains(). Stored as locators, found again for each action.
# Written for the demo app of this repository (npm run fixtures). Use the locators of your own application.
DIALOG = (By.CSS_SELECTOR, "[role='dialog']")
NAME = (By.CSS_SELECTOR, "#f-name input")
DELIVERY_DATE = (By.CSS_SELECTOR, "[placeholder='MM/DD/YYYY']")
STAGE = (By.CSS_SELECTOR, "#f-stage [role='combobox']")
STAGE_CONFIRMED = (By.XPATH, "//*[@role='option'][normalize-space(.)='Confirmed']")
# Exact text: "Save" only, never "Save & New".
SAVE = (By.XPATH, ".//button[normalize-space(.)='Save']")
SPINNERS = (By.CSS_SELECTOR, "[role='progressbar']")
TOAST_MESSAGE = (By.CSS_SELECTOR, "[role='status']")


def shadow_path(start, *host_css):
    """Crosses shadow roots one host at a time; each hop is CSS only."""
    ctx = start
    for css in host_css:
        ctx = ctx.find_element(By.CSS_SELECTOR, css).shadow_root
    return ctx


def visible_unique(ctx, by, timeout=20):
    """Exactly one visible match; two or more fail at once (the locator is wrong)."""
    def one(_):
        hits = [e for e in ctx.find_elements(*by) if e.is_displayed()]
        if len(hits) > 1:
            raise AssertionError(f"{by} matched {len(hits)} visible elements")
        return hits[0] if hits else False
    return WebDriverWait(ctx, timeout).until(one)


def restore_session(drv, file):
    """The file of a saved session, in the Playwright storage state format: cookies and localStorage."""
    with open(file, encoding="utf-8") as f:
        state = json.load(f)
    host = urlsplit(drv.current_url).hostname
    for c in state.get("cookies", []):
        domain = c["domain"].lstrip(".")
        if host == domain or host.endswith("." + domain):
            drv.add_cookie({"name": c["name"], "value": c["value"], "domain": domain, "path": c["path"]})
    origin = drv.execute_script("return location.origin")
    for o in state.get("origins", []):
        if o["origin"] != origin:
            continue
        for item in o.get("localStorage", []):
            drv.execute_script("localStorage.setItem(arguments[0], arguments[1])", item["name"], item["value"])
    drv.refresh()


@pytest.fixture
def app_url():
    url = os.environ.get("APP_URL")
    if not url:
        pytest.fail("Set APP_URL to the address of the application.")
    return url


@pytest.fixture
def driver(app_url):
    drv = webdriver.Chrome()
    drv.get(app_url)
    state = os.environ.get("APP_STORAGE_STATE")
    if state:
        restore_session(drv, state)
    yield drv
    drv.quit()


def test_tc_001_create_order(driver, app_url):
    """TC-001 Create an order with the required fields."""
    name = f"Tracewright sample {uuid.uuid4().hex[:6]}"
    driver.get(urljoin(app_url, "/orders/new"))

    visible_unique(visible_unique(driver, DIALOG), NAME).send_keys(name)
    # Dates use the recorded locale format (en-US here).
    visible_unique(visible_unique(driver, DIALOG), DELIVERY_DATE).send_keys("12/31/2026")
    # Combobox: click it, then pick the option by its exact text.
    visible_unique(visible_unique(driver, DIALOG), STAGE).click()
    visible_unique(driver, STAGE_CONFIRMED).click()
    visible_unique(visible_unique(driver, DIALOG), SAVE).click()

    # Wait for the outcome, never a fixed delay.
    WebDriverWait(driver, 20).until(lambda d: not any(e.is_displayed() for e in d.find_elements(*SPINNERS)))
    assert visible_unique(driver, TOAST_MESSAGE).text.strip() == f'Order "{name}" was created.'
