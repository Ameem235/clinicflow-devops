import os
import pytest

BASE_URL = os.environ.get("BASE_URL", "http://localhost:8080").rstrip("/")
PATIENT_PASSWORD = os.environ.get("DEMO_PATIENT_PASSWORD", "Patient@12345")
DOCTOR_PASSWORD = os.environ.get("DEMO_DOCTOR_PASSWORD", "Doctor@12345")
ADMIN_PASSWORD = os.environ.get("DEMO_ADMIN_PASSWORD", "Admin@12345")


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL
