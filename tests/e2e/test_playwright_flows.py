"""Main user flows of ClinicFlow, driven with Playwright (Chromium, headless)."""
import re
import time

from playwright.sync_api import Page, expect

from conftest import ADMIN_PASSWORD, BASE_URL, DOCTOR_PASSWORD


def login(page: Page, email: str, password: str):
    page.goto(f"{BASE_URL}/#/login")
    page.get_by_test_id("login-email").fill(email)
    page.get_by_test_id("login-password").fill(password)
    page.get_by_test_id("login-submit").click()


def test_landing_page_lists_specialties(page: Page):
    page.goto(f"{BASE_URL}/")
    expect(page).to_have_title(re.compile("ClinicFlow"))
    expect(page.get_by_text("Dentistry")).to_be_visible()
    expect(page.get_by_test_id("cta-register")).to_be_visible()


def test_wrong_password_is_rejected(page: Page):
    login(page, "patient@clinicflow.local", "wrong-password-1")
    expect(page.get_by_test_id("error")).to_contain_text("Wrong email or password")


def test_register_book_view_and_cancel(page: Page):
    email = f"pw.{int(time.time() * 1000)}@example.com"
    page.goto(f"{BASE_URL}/#/register")
    page.get_by_test_id("register-name").fill("Playwright Patient")
    page.get_by_test_id("register-email").fill(email)
    page.get_by_test_id("register-phone").fill("+92 300 5550000")
    page.get_by_test_id("register-password").fill("Test12345")
    page.get_by_test_id("register-submit").click()

    # lands on the booking page as the new patient
    expect(page.get_by_test_id("current-user")).to_have_text("Playwright Patient")
    page.get_by_test_id("specialty").filter(has_text="General Physician").click()
    page.get_by_test_id("doctor-card").first.click()

    # pick the second open working day (tomorrow or later) and its first free slot
    page.locator("[data-testid=day]:not([disabled])").nth(1).click()
    free = page.get_by_test_id("slot-free").first
    expect(free).to_be_visible()
    chosen = free.inner_text()
    free.click()
    page.get_by_test_id("reason").fill("Fever for two days")
    page.get_by_test_id("confirm-booking").click()

    # appointment shows up in "My appointments"
    expect(page).to_have_url(re.compile("#/appointments"))
    upcoming = page.get_by_test_id("upcoming")
    expect(upcoming.get_by_test_id("appointment")).to_have_count(1)
    expect(upcoming).to_contain_text(chosen)
    expect(upcoming).to_contain_text("Fever for two days")

    # cancel it
    page.once("dialog", lambda d: d.accept())
    upcoming.get_by_test_id("cancel-appointment").click()
    expect(page.get_by_test_id("history").get_by_test_id("appointment-status").first).to_have_text("cancelled")


def test_doctor_sees_schedule(page: Page):
    login(page, "ayesha.khan@clinicflow.local", DOCTOR_PASSWORD)
    expect(page).to_have_url(re.compile("#/schedule"))
    expect(page.get_by_role("heading", name="My schedule")).to_be_visible()
    expect(page.get_by_text("Patients today")).to_be_visible()


def test_admin_dashboard_shows_doctor_stats(page: Page):
    login(page, "admin@clinicflow.local", ADMIN_PASSWORD)
    expect(page).to_have_url(re.compile("#/dashboard"))
    table = page.get_by_test_id("doctor-stats")
    expect(table).to_contain_text("Dr. Hina Shah")
    expect(page.get_by_test_id("stat-doctors")).to_contain_text("5")


def test_patient_cannot_open_admin_pages(page: Page):
    login(page, "patient@clinicflow.local", "Patient@12345")
    expect(page).to_have_url(re.compile("#/book"))
    page.goto(f"{BASE_URL}/#/dashboard")
    expect(page).to_have_url(re.compile("#/book"))
