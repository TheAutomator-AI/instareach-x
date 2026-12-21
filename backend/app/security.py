"""Security utilities: Instagram Reel URL validation, auth, API key checks, and localhost lock."""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlparse

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from slowapi import Limiter
from slowapi.util import get_remote_address

from .config import settings

# Strict Instagram Reel URL regex (only https://(www.|m.)?instagram.com/(reel|reels)/<shortcode>/)
INSTAGRAM_REEL_REGEX = re.compile(
    r"^https://(?:www\.|m\.)?instagram\.com/(?:reel|reels)/([A-Za-z0-9_-]{5,32})(?:/)?(?:\?.*)?$",
    re.IGNORECASE,
)

# Forbidden hostnames/paths for the Playwright orchestration lab
ALLOWED_BROWSER_HOSTS = {"127.0.0.1", "localhost"}

limiter = Limiter(key_func=get_remote_address, default_limits=[settings.rate_limit_default])
bearer_scheme = HTTPBearer(auto_error=False)


def validate_instagram_reel_url(url: str) -> tuple[str, str]:
    """Validate and normalize an Instagram Reel URL. Returns (clean_url, shortcode)."""
    if not url or not isinstance(url, str):
        raise ValueError("Instagram Reel URL is required.")

    cleaned = url.strip()
    if len(cleaned) > 512:
        raise ValueError("URL exceeds maximum allowed length (512 characters).")

    lower = cleaned.lower()
    if any(token in lower for token in ("javascript:", "data:", "file:", "<script")):
        raise ValueError("Invalid URL scheme or unsafe characters detected.")

    match = INSTAGRAM_REEL_REGEX.match(cleaned)
    if not match:
        raise ValueError(
            "Please enter a valid Instagram Reel URL (e.g. https://www.instagram.com/reel/SHORTCODE/)."
        )

    shortcode = match.group(1)
    normalized = f"https://www.instagram.com/reel/{shortcode}/"
    return normalized, shortcode


def assert_local_sandbox_url(url: str) -> str:
    """Strictly ensure Playwright only navigates to a locally hosted sandbox URL."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Browser lab only supports http/https localhost URLs.")
    if (parsed.hostname or "").lower() not in ALLOWED_BROWSER_HOSTS:
        raise ValueError(
            "Blocked external domain: Browser Orchestration Lab is locked to localhost / 127.0.0.1 test pages only."
        )
    if "instagram" in (parsed.netloc or "").lower():
        raise ValueError("Blocked: Automating Instagram domains is strictly prohibited.")
    if not parsed.path.startswith("/test-lab/"):
        raise ValueError("Browser lab may only open routes under /test-lab/.")
    return url


def generate_campaign_code() -> str:
    """Generate a unique human-readable Campaign ID like IRX-2026-A8F3K2."""
    year = datetime.now(timezone.utc).year
    token = secrets.token_hex(3).upper()
    return f"IRX-{year}-{token}"


def generate_session_code(index: int) -> str:
    """Generate a readable browser instance code like BRW-01-9F42."""
    token = secrets.token_hex(2).upper()
    return f"BRW-{index:02d}-{token}"


MIN_PASSWORD_LENGTH = 12
_COMMON_WEAK_PASSWORDS = {
    "password",
    "password123",
    "password123!",
    "password1234!",
    "p@ssword1234",
    "admin123456!",
    "qwerty12345!",
    "welcome1234!",
    "letmein1234!",
    "changeme123!",
    "123456789012",
    "instareachdemo!2026",
    "instareach123!",
}


def validate_strong_password(password: str, email: Optional[str] = None) -> str:
    """Enforce strong, unique operator passwords (InstaReach X accounts only)."""
    if not password or len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters long.")
    if len(password) > 128:
        raise ValueError("Password must not exceed 128 characters.")
    if password.lower().strip() in _COMMON_WEAK_PASSWORDS:
        raise ValueError("This password is too common or previously used as a default. Choose a unique password.")
    if not re.search(r"[A-Z]", password):
        raise ValueError("Password must contain at least one uppercase letter.")
    if not re.search(r"[a-z]", password):
        raise ValueError("Password must contain at least one lowercase letter.")
    if not re.search(r"\d", password):
        raise ValueError("Password must contain at least one number.")
    if not re.search(r"[^A-Za-z0-9\s]", password):
        raise ValueError("Password must contain at least one special character.")
    if email and "@" in email:
        local_part = email.split("@", 1)[0].strip().lower()
        if len(local_part) >= 3 and local_part in password.lower():
            raise ValueError("Password must not contain your email username.")
    return password


def hash_password(password: str) -> str:
    """Hash an InstaReach X application password (never used for Instagram credentials)."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def hash_api_key(api_key: str) -> str:
    return hashlib.sha256(api_key.encode("utf-8")).hexdigest()


def create_access_token(user_id: str, email: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> Optional[dict]:
    try:
        return jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "iat"]},
        )
    except jwt.PyJWTError:
        return None


def verify_api_key_header(request: Request) -> None:
    """Protect mutating endpoints when INSTAREACH_API_KEY + REQUIRE_API_KEY are enabled."""
    if not settings.require_api_key or not settings.api_key:
        return
    provided = request.headers.get("X-API-Key", "")
    if not provided or not hmac.compare_digest(provided, settings.api_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-API-Key header.",
        )


def get_optional_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> Optional[dict]:
    verify_api_key_header(request)
    if credentials and credentials.credentials:
        payload = decode_access_token(credentials.credentials)
        if payload:
            return payload
    return None


def require_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> dict:
    verify_api_key_header(request)
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Sign in to obtain a Bearer token.",
        )
    payload = decode_access_token(credentials.credentials)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
        )
    return payload
