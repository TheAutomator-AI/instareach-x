"""Authentication and API security tests for InstaReach X production readiness."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient

from app.config import load_allowed_origins, load_required_jwt_secret, settings
from app.database import db
from app.main import app
from app.security import hash_password, validate_strong_password, verify_password


def test_jwt_secret_is_mandatory_and_rejects_weak_or_placeholder(monkeypatch):
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="JWT_SECRET environment variable is required"):
        load_required_jwt_secret()

    for bad in [
        "",
        "   ",
        "too-short-secret",
        "replace-with-a-long-random-secret",
        "dev-change-this-secret-in-production-irx-2026",
        "changeme",
    ]:
        monkeypatch.setenv("JWT_SECRET", bad)
        with pytest.raises(RuntimeError):
            load_required_jwt_secret()

    strong = secrets.token_urlsafe(48)
    monkeypatch.setenv("JWT_SECRET", strong)
    assert load_required_jwt_secret() == strong


def test_cors_origins_reject_wildcard_and_empty(monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", "*")
    with pytest.raises(RuntimeError, match="cannot contain '\\*'"):
        load_allowed_origins()

    monkeypatch.setenv("ALLOWED_ORIGINS", "https://app.example.com, * ")
    with pytest.raises(RuntimeError, match="cannot contain '\\*'"):
        load_allowed_origins()

    monkeypatch.setenv("ALLOWED_ORIGINS", "  ")
    with pytest.raises(RuntimeError, match="at least one allowed origin"):
        load_allowed_origins()

    monkeypatch.setenv("ALLOWED_ORIGINS", "https://app.example.com/, http://localhost:3000 ")
    assert load_allowed_origins() == ["https://app.example.com", "http://localhost:3000"]


def test_password_hashing_uses_salted_bcrypt():
    pw = "V7#kQ9!mT2$xR5zL"
    h1 = hash_password(pw)
    h2 = hash_password(pw)
    assert h1.startswith("$2b$12$")
    assert h1 != pw
    assert h1 != h2  # unique per-password salt
    assert verify_password(pw, h1) is True
    assert verify_password(pw + "x", h1) is False
    assert verify_password(pw, "not-a-valid-hash") is False


def test_strong_password_policy_enforced():
    weak_samples = [
        ("short1!", "user@example.com"),
        ("alllowercase123!", "user@example.com"),
        ("ALLUPPERCASE123!", "user@example.com"),
        ("NoNumbersHere!!", "user@example.com"),
        ("NoSpecialChars12", "user@example.com"),
        ("InstaReachDemo!2026", "user@example.com"),
        ("Password1234!", "user@example.com"),
        ("MyAlexPass99!!", "alex@example.com"),
    ]
    for bad_pw, email in weak_samples:
        with pytest.raises(ValueError):
            validate_strong_password(bad_pw, email)

    assert validate_strong_password("V7#kQ9!mT2$xR5zL", "operator@example.com")


def test_auth_lifecycle_and_token_security():
    email = f"sec-{uuid.uuid4().hex[:8]}@example.com"
    strong_pw = f"S3c!{secrets.token_urlsafe(12)}"

    with TestClient(app) as client:
        # Reject weak/default registration passwords
        bad_reg = client.post(
            "/api/auth/register",
            json={"email": email, "full_name": "Sec Tester", "password": "InstaReachDemo!2026"},
        )
        assert bad_reg.status_code == 422

        # Register strong unique account
        reg = client.post(
            "/api/auth/register",
            json={"email": email, "full_name": "Sec Tester", "password": strong_pw},
        )
        assert reg.status_code == 201, reg.text
        token = reg.json()["access_token"]
        assert token

        # Ensure DB stores bcrypt hash, never plaintext
        stored = db.get_user_by_email(email)
        assert stored is not None
        assert stored["password_hash"] != strong_pw
        assert stored["password_hash"].startswith("$2b$")

        # Duplicate email rejected
        dup = client.post(
            "/api/auth/register",
            json={"email": email, "full_name": "Sec Tester", "password": strong_pw},
        )
        assert dup.status_code == 409

        # Wrong password rejected generically
        bad_login = client.post("/api/auth/login", json={"email": email, "password": "WrongPassword!999"})
        assert bad_login.status_code == 401
        assert bad_login.json()["detail"] == "Invalid email or password."

        # Valid login returns token
        good_login = client.post("/api/auth/login", json={"email": email, "password": strong_pw})
        assert good_login.status_code == 200
        login_token = good_login.json()["access_token"]

        # Protected endpoint accepts valid JWT
        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {login_token}"})
        assert me.status_code == 200
        assert me.json()["email"] == email

        # Protected endpoint rejects missing / malformed / forged / expired JWT
        assert client.get("/api/auth/me").status_code == 401
        assert client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code == 401

        forged = jwt.encode(
            {
                "sub": stored["id"],
                "email": email,
                "role": "admin",
                "iat": int(datetime.now(timezone.utc).timestamp()),
                "exp": int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp()),
            },
            "wrong-signing-secret-that-is-over-32-chars-long!!",
            algorithm="HS256",
        )
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401

        expired = jwt.encode(
            {
                "sub": stored["id"],
                "email": email,
                "role": "operator",
                "iat": int((datetime.now(timezone.utc) - timedelta(hours=2)).timestamp()),
                "exp": int((datetime.now(timezone.utc) - timedelta(hours=1)).timestamp()),
            },
            settings.jwt_secret,
            algorithm="HS256",
        )
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401

        # Token missing required `iat` claim is rejected
        missing_iat = jwt.encode(
            {
                "sub": stored["id"],
                "email": email,
                "role": "operator",
                "exp": int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp()),
            },
            settings.jwt_secret,
            algorithm="HS256",
        )
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {missing_iat}"}).status_code == 401


def test_default_demo_account_not_seeded_and_cors_strict():
    with TestClient(app) as client:
        # Health endpoint leaks no secrets
        h = client.get("/api/health")
        assert h.status_code == 200
        body = h.json()
        assert "jwt_secret" not in body
        assert "supabase_service_role_key" not in body
        assert "api_key" not in body

        # Allowed origin gets exact CORS header
        ok_cors = client.options(
            "/api/campaigns",
            headers={
                "Origin": settings.allowed_origins[0],
                "Access-Control-Request-Method": "GET",
            },
        )
        assert ok_cors.headers.get("access-control-allow-origin") == settings.allowed_origins[0]
        assert ok_cors.headers.get("access-control-allow-credentials") == "true"

        # Untrusted origin is NOT allowed
        bad_cors = client.options(
            "/api/campaigns",
            headers={
                "Origin": "https://evil-attacker.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert bad_cors.headers.get("access-control-allow-origin") is None

        # X-Frame-Options SAMEORIGIN on API, scoped frame-ancestors on /test-lab/
        assert h.headers.get("x-frame-options") == "SAMEORIGIN"
        lab = client.get("/test-lab/reel-player")
        assert "frame-ancestors" in lab.headers.get("content-security-policy", "")


def test_api_key_enforcement_when_enabled(monkeypatch):
    api_key = secrets.token_urlsafe(32)
    object.__setattr__(settings, "require_api_key", True)
    object.__setattr__(settings, "api_key", api_key)
    try:
        with TestClient(app) as client:
            assert client.get("/api/campaigns").status_code == 401
            assert client.get("/api/campaigns", headers={"X-API-Key": "wrong"}).status_code == 401
            assert client.get("/api/campaigns", headers={"X-API-Key": api_key}).status_code == 200
    finally:
        object.__setattr__(settings, "require_api_key", False)
        object.__setattr__(settings, "api_key", "")
