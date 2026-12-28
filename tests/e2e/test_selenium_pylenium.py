"""Cross-check with Selenium WebDriver through Pylenium, against a Selenium Grid
(selenium/standalone-chrome). Set SELENIUM_REMOTE_URL; skipped when not set."""
import os
import time

import pytest
import requests

from conftest import BASE_URL, PATIENT_PASSWORD

REMOTE = os.environ.get("SELENIUM_REMOTE_URL")
pytestmark = pytest.mark.skipif(not REMOTE, reason="SELENIUM_REMOTE_URL not set")


@pytest.fixture(scope="module", autouse=True)
def grid_ready():
    """Wait until the Selenium Grid reports it can start a browser."""
    status_url = REMOTE.rsplit("/wd/hub", 1)[0] + "/status"
    deadline = time.time() + 180
    while time.time() < deadline:
        try:
            if requests.get(status_url, timeout=5).json()["value"]["ready"]:
                return
        except Exception:  # grid still starting
            pass
        time.sleep(3)
    pytest.fail("Selenium Grid did not become ready")


@pytest.fixture
def pyl():
    from pylenium.config import PyleniumConfig
    from pylenium.driver import Pylenium
    from selenium.common.exceptions import SessionNotCreatedException

    config = PyleniumConfig()
    config.driver.remote_url = REMOTE
    config.driver.browser = "chrome"
    config.driver.options = ["headless=new", "no-sandbox", "disable-dev-shm-usage"]
    config.driver.page_load_wait_time = 30
    pylenium = Pylenium(config)
    for attempt in range(2):  # first Chrome start on a busy CI box can be slow
        try:
            pylenium.webdriver  # the session is created lazily; force it now
            break
        except SessionNotCreatedException:
            if attempt:
                raise
            time.sleep(10)
    yield pylenium
    pylenium.quit()


def test_selenium_patient_login_and_doctor_list(pyl):
    pyl.visit(f"{BASE_URL}/#/login")
    pyl.get("[data-testid=login-email]").type("patient@clinicflow.local")
    pyl.get("[data-testid=login-password]").type(PATIENT_PASSWORD)
    pyl.get("[data-testid=login-submit]").click()
    pyl.get("[data-testid=current-user]").should().have_text("Demo Patient")
    assert pyl.find("[data-testid=doctor-card]").length() >= 5


def test_selenium_register_validation(pyl):
    pyl.visit(f"{BASE_URL}/#/register")
    pyl.get("[data-testid=register-name]").type("Weak Password")
    pyl.get("[data-testid=register-email]").type("weak@example.com")
    pyl.get("[data-testid=register-password]").type("abc")
    pyl.get("[data-testid=register-submit]").click()
    pyl.get("[data-testid=error]").should().contain_text("Password must be at least 8 characters")
