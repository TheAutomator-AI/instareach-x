"""API & security verification tests for InstaReach X backend."""

from fastapi.testclient import TestClient

from app.main import app
from app.security import assert_local_sandbox_url, validate_instagram_reel_url


def test_url_validation_accepts_valid_reels():
    url, code = validate_instagram_reel_url("https://www.instagram.com/reel/Cx9AbCdEf12/?igsh=xyz")
    assert url == "https://www.instagram.com/reel/Cx9AbCdEf12/"
    assert code == "Cx9AbCdEf12"

    url2, code2 = validate_instagram_reel_url("https://instagram.com/reels/AbCd12345/")
    assert url2 == "https://www.instagram.com/reel/AbCd12345/"
    assert code2 == "AbCd12345"


def test_url_validation_rejects_invalid_and_malicious():
    bad_urls = [
        "http://instagram.com/reel/ABC123/",
        "https://evil.com/reel/ABC123/",
        "https://www.instagram.com/p/ABC123/",
        "javascript:alert(1)",
        "https://www.instagram.com/reel/a/",
    ]
    for u in bad_urls:
        try:
            validate_instagram_reel_url(u)
            raise AssertionError(f"Should have rejected: {u}")
        except ValueError:
            pass


def test_browser_lab_blocks_instagram_and_external_domains():
    for bad in [
        "https://www.instagram.com/reel/Cx9AbCdEf12/",
        "https://example.com/test-lab/reel-player",
        "http://127.0.0.1:8000/api/health",
    ]:
        try:
            assert_local_sandbox_url(bad)
            raise AssertionError(f"Should have blocked: {bad}")
        except ValueError:
            pass

    ok = assert_local_sandbox_url("http://127.0.0.1:8000/test-lab/reel-player?session=BRW-01")
    assert "127.0.0.1" in ok


def test_campaign_lifecycle_and_validation():
    with TestClient(app) as client:
        # Health
        r = client.get("/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

        # Local sandbox test page
        page = client.get("/test-lab/reel-player")
        assert page.status_code == 200
        assert "Localhost Sandbox" in page.text

        # Reject out-of-range target views
        low = client.post(
            "/api/campaigns",
            json={"reel_url": "https://www.instagram.com/reel/TestLow1234/", "target_views": 5000},
        )
        assert low.status_code == 422

        high = client.post(
            "/api/campaigns",
            json={"reel_url": "https://www.instagram.com/reel/TestHigh123/", "target_views": 20_000_000},
        )
        assert high.status_code == 422

        # Create valid campaign
        created = client.post(
            "/api/campaigns",
            json={
                "reel_url": "https://www.instagram.com/reel/PytestReel99/",
                "target_views": 50_000,
                "title": "Pytest Smoke Campaign",
            },
        )
        assert created.status_code == 201
        data = created.json()
        cid = data["id"]
        assert data["campaign_code"].startswith("IRX-")
        assert data["is_simulated"] is True

        # Detail & events
        detail = client.get(f"/api/campaigns/{cid}")
        assert detail.status_code == 200
        assert detail.json()["campaign"]["id"] == cid
        assert len(detail.json()["events"]) >= 1

        # Cancel
        cancel = client.post(f"/api/campaigns/{cid}/cancel")
        assert cancel.status_code == 200
        assert cancel.json()["status"] == "cancelled"

        # Stats
        stats = client.get("/api/dashboard/stats")
        assert stats.status_code == 200
        assert stats.json()["is_simulated"] is True
        assert stats.json()["total_campaigns"] >= 1

        # Clean up test record
        deleted = client.delete(f"/api/campaigns/{cid}")
        assert deleted.status_code == 200
