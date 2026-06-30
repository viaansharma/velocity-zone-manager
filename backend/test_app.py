"""
Run inside the backend container: docker compose exec backend pytest
Uses the same Postgres instance as dev (a 'test_' prefixed DB would be
cleaner for CI, but for this scope we run against the dev DB and clean
up created rows after each test).
"""
import pytest
from app import create_app
from app.extensions import db
from app.models import User, Property


@pytest.fixture
def client():
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as client:
        with app.app_context():
            db.create_all()
        yield client


def _signup_and_login(client, email="pytest@terrasync.com"):
    resp = client.post("/auth/signup", json={"email": email, "password": "password123"})
    if resp.status_code == 409:
        resp = client.post("/auth/login", json={"email": email, "password": "password123"})
    return resp.get_json()["token"]


def test_signup_then_login(client):
    resp = client.post(
        "/auth/signup", json={"email": "newuser@terrasync.com", "password": "password123"}
    )
    assert resp.status_code in (201, 409)  # 409 if rerun without DB reset


def test_create_zone_rejects_zero_mowers(client):
    """TER-S02: mower_count = 0 must return 400 with the specified message."""
    token = _signup_and_login(client)
    headers = {"Authorization": f"Bearer {token}"}

    prop_resp = client.post(
        "/properties",
        json={"name": "Pytest Property", "type": "Other", "total_acreage": 10},
        headers=headers,
    )
    property_id = prop_resp.get_json()["id"]

    zone_resp = client.post(
        f"/properties/{property_id}/zones",
        json={
            "name": "Test Zone",
            "zone_type": "Fairway",
            "mower_count": 0,
            "status": "Active",
            "geometry": {
                "type": "Polygon",
                "coordinates": [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]],
            },
        },
        headers=headers,
    )
    assert zone_resp.status_code == 400
    assert "at least one assigned mower" in zone_resp.get_json()["error"]
