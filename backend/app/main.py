"""InstaReach X — FastAPI Backend Entry Point.

Smart Instagram Campaign Management (Local Testing & Simulation Platform).
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from .browser_orchestrator import browser_orchestrator
from .config import settings
from .database import db, utc_now_iso
from .schemas import (
    AuthResponse,
    BrowserLaunchRequest,
    BrowserSessionResponse,
    CampaignCreateRequest,
    CampaignDetailResponse,
    CampaignResponse,
    DashboardStatsResponse,
    LoginRequest,
    RegisterRequest,
    SystemTelemetryResponse,
    UserResponse,
)
from .security import (
    create_access_token,
    get_optional_user,
    hash_password,
    limiter,
    require_user,
    validate_instagram_reel_url,
    verify_password,
)
from .simulator import simulator
from .ws_manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("instareach-x")

STATIC_DIR = Path(__file__).resolve().parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting %s v%s (db_mode=%s)", settings.app_name, settings.app_version, db.mode)
    simulator.start()
    await browser_orchestrator.start()
    yield
    await browser_orchestrator.shutdown()
    await simulator.stop()
    logger.info("Shutdown complete.")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Smart Instagram Campaign Management API. "
        "All campaign views are strictly SIMULATED and Playwright browser orchestration "
        "is locked exclusively to locally hosted sandbox pages."
    ),
    lifespan=lifespan,
)

# Rate limiting
app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        content={"detail": f"Rate limit exceeded: {exc.detail}. Please slow down."},
    )


# CORS (strictly explicit origins — no wildcard with credentials)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
)


# Security response headers
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.url.path.startswith("/test-lab/"):
        frame_sources = " ".join(["'self'"] + settings.allowed_origins)
        response.headers["Content-Security-Policy"] = f"frame-ancestors {frame_sources}"
        if "X-Frame-Options" in response.headers:
            del response.headers["X-Frame-Options"]
    else:
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
    return response


# ---------------------------------------------------------------------------
# Health & Sandbox Test Page
# ---------------------------------------------------------------------------
@app.get("/", tags=["System"])
async def root():
    return {
        "name": settings.app_name,
        "tagline": "Smart Instagram Campaign Management",
        "version": settings.app_version,
        "database_mode": db.mode,
        "simulation_only": True,
        "browser_lab_origin_lock": "localhost / 127.0.0.1 only",
        "docs": "/docs",
    }


@app.get("/api/health", tags=["System"])
async def health():
    return {
        "status": "ok",
        "database_mode": db.mode,
        "supabase_configured": settings.supabase_enabled,
        "active_browser_instances": browser_orchestrator.active_count,
        "ws_clients": ws_manager.client_count,
        "api_key_required": settings.require_api_key,
        "max_browser_instances": settings.max_browser_instances,
        "timestamp": utc_now_iso(),
    }


@app.get("/test-lab/reel-player", response_class=HTMLResponse, tags=["Sandbox"])
async def local_test_reel_page():
    """Locally hosted HTML sandbox page for Playwright browser orchestration tests."""
    html_path = STATIC_DIR / "test_reel.html"
    return HTMLResponse(content=html_path.read_text(encoding="utf-8"))


# ---------------------------------------------------------------------------
# Authentication (InstaReach X accounts ONLY — never Instagram passwords)
# ---------------------------------------------------------------------------
@app.post("/api/auth/register", response_model=AuthResponse, status_code=201, tags=["Auth"])
@limiter.limit("10/minute")
async def register(request: Request, payload: RegisterRequest):
    existing = db.get_user_by_email(payload.email)
    if existing:
        raise HTTPException(status_code=409, detail="An account with that email already exists.")
    user = db.create_user(
        email=payload.email,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        role="operator",
    )
    token = create_access_token(user["id"], user["email"], user["role"])
    return AuthResponse(
        access_token=token,
        user=UserResponse(
            id=user["id"],
            email=user["email"],
            full_name=user["full_name"],
            role=user["role"],
            created_at=user["created_at"],
        ),
    )


@app.post("/api/auth/login", response_model=AuthResponse, tags=["Auth"])
@limiter.limit("15/minute")
async def login(request: Request, payload: LoginRequest):
    user = db.get_user_by_email(payload.email)
    if (
        not user
        or not user.get("is_active", True)
        or not verify_password(payload.password, user["password_hash"])
    ):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_access_token(user["id"], user["email"], user["role"])
    return AuthResponse(
        access_token=token,
        user=UserResponse(
            id=user["id"],
            email=user["email"],
            full_name=user["full_name"],
            role=user["role"],
            created_at=user["created_at"],
        ),
    )


@app.get("/api/auth/me", response_model=UserResponse, tags=["Auth"])
async def me(current_user: dict = Depends(require_user)):
    user = db.get_user_by_email(current_user["email"])
    if not user or not user.get("is_active", True):
        raise HTTPException(status_code=401, detail="Account not found or inactive.")
    return UserResponse(
        id=user["id"],
        email=user["email"],
        full_name=user["full_name"],
        role=user["role"],
        created_at=user["created_at"],
    )


# ---------------------------------------------------------------------------
# Dashboard Statistics
# ---------------------------------------------------------------------------
@app.get("/api/dashboard/stats", response_model=DashboardStatsResponse, tags=["Dashboard"])
@limiter.limit(settings.rate_limit_default)
async def get_dashboard_stats(request: Request, user: Optional[dict] = Depends(get_optional_user)):
    stats = simulator.build_stats(active_browser_sessions=browser_orchestrator.active_count)
    return stats


# ---------------------------------------------------------------------------
# Campaign Management APIs
# ---------------------------------------------------------------------------
@app.post("/api/campaigns", response_model=CampaignResponse, status_code=201, tags=["Campaigns"])
@limiter.limit(settings.rate_limit_campaigns)
async def create_campaign(
    request: Request,
    payload: CampaignCreateRequest,
    user: Optional[dict] = Depends(get_optional_user),
):
    normalized_url, shortcode = validate_instagram_reel_url(payload.reel_url)
    campaign = db.create_campaign(
        reel_url=normalized_url,
        reel_shortcode=shortcode,
        target_views=payload.target_views,
        title=payload.title,
        user_id=user["sub"] if user else None,
    )
    events = db.list_campaign_events(campaign["id"], limit=1)
    await ws_manager.broadcast(
        "campaign_created",
        {"campaign": campaign, "event": events[0] if events else None},
    )
    await ws_manager.broadcast(
        "dashboard_stats",
        simulator.build_stats(active_browser_sessions=browser_orchestrator.active_count),
    )
    return campaign


@app.get("/api/campaigns", response_model=List[CampaignResponse], tags=["Campaigns"])
@limiter.limit(settings.rate_limit_default)
async def list_campaigns(
    request: Request,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=500),
    user: Optional[dict] = Depends(get_optional_user),
):
    return db.list_campaigns(status_filter=status_filter, limit=limit)


@app.get("/api/campaigns/{campaign_id}", response_model=CampaignDetailResponse, tags=["Campaigns"])
@limiter.limit(settings.rate_limit_default)
async def get_campaign_detail(
    request: Request,
    campaign_id: str,
    user: Optional[dict] = Depends(get_optional_user),
):
    campaign = db.get_campaign(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    events = db.list_campaign_events(campaign["id"], limit=100)
    return CampaignDetailResponse(campaign=campaign, events=events)


@app.post("/api/campaigns/{campaign_id}/cancel", response_model=CampaignResponse, tags=["Campaigns"])
@limiter.limit(settings.rate_limit_campaigns)
async def cancel_campaign(
    request: Request,
    campaign_id: str,
    user: Optional[dict] = Depends(get_optional_user),
):
    campaign = db.get_campaign(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    if campaign["status"] in ("completed", "cancelled", "failed"):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot cancel a campaign with status '{campaign['status']}'.",
        )
    updated = db.update_campaign(
        campaign["id"],
        {"status": "cancelled", "cancelled_at": utc_now_iso()},
    )
    evt = db.add_campaign_event(
        campaign["id"],
        "cancelled",
        "warning",
        f"Campaign {campaign['campaign_code']} cancelled by operator.",
        {"previous_status": campaign["status"], "simulated_views": campaign["simulated_views"]},
    )
    await ws_manager.broadcast("campaign_updated", {"campaign": updated, "event": evt})
    await ws_manager.broadcast(
        "dashboard_stats",
        simulator.build_stats(active_browser_sessions=browser_orchestrator.active_count),
    )
    return updated


@app.post("/api/campaigns/{campaign_id}/restart", response_model=CampaignResponse, tags=["Campaigns"])
@limiter.limit(settings.rate_limit_campaigns)
async def restart_campaign(
    request: Request,
    campaign_id: str,
    user: Optional[dict] = Depends(get_optional_user),
):
    campaign = db.get_campaign(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    updated = db.update_campaign(
        campaign["id"],
        {
            "status": "queued",
            "simulated_views": 0,
            "progress_percent": 0.0,
            "error_message": None,
            "completed_at": None,
            "cancelled_at": None,
        },
    )
    evt = db.add_campaign_event(
        campaign["id"],
        "queued",
        "info",
        f"Campaign {campaign['campaign_code']} re-queued for a fresh local simulation run.",
        {"simulated": True},
    )
    await ws_manager.broadcast("campaign_updated", {"campaign": updated, "event": evt})
    return updated


@app.delete("/api/campaigns/{campaign_id}", tags=["Campaigns"])
@limiter.limit(settings.rate_limit_campaigns)
async def delete_campaign(
    request: Request,
    campaign_id: str,
    user: Optional[dict] = Depends(get_optional_user),
):
    campaign = db.get_campaign(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    db.delete_campaign(campaign["id"])
    await ws_manager.broadcast(
        "dashboard_stats",
        simulator.build_stats(active_browser_sessions=browser_orchestrator.active_count),
    )
    return {"deleted": True, "id": campaign["id"]}


# ---------------------------------------------------------------------------
# Browser Orchestration Lab APIs (strictly localhost sandbox only)
# ---------------------------------------------------------------------------
@app.get("/api/browser-lab/sessions", response_model=List[BrowserSessionResponse], tags=["Browser Lab"])
@limiter.limit(settings.rate_limit_default)
async def list_browser_sessions(
    request: Request,
    user: Optional[dict] = Depends(get_optional_user),
):
    return db.list_browser_sessions(limit=40)


@app.get("/api/browser-lab/telemetry", response_model=SystemTelemetryResponse, tags=["Browser Lab"])
@limiter.limit(settings.rate_limit_default)
async def get_browser_telemetry(
    request: Request,
    user: Optional[dict] = Depends(get_optional_user),
):
    return browser_orchestrator.get_system_telemetry()


@app.post("/api/browser-lab/launch", response_model=List[BrowserSessionResponse], status_code=201, tags=["Browser Lab"])
@limiter.limit(settings.rate_limit_browser)
async def launch_browser_instances(
    request: Request,
    payload: BrowserLaunchRequest,
    user: Optional[dict] = Depends(get_optional_user),
):
    try:
        sessions = await browser_orchestrator.launch_instances(
            count=payload.count,
            label_prefix=payload.label_prefix,
            user_id=user["sub"] if user else None,
        )
        return sessions
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/browser-lab/{session_id}/stop", response_model=BrowserSessionResponse, tags=["Browser Lab"])
@limiter.limit(settings.rate_limit_browser)
async def stop_browser_instance(
    request: Request,
    session_id: str,
    user: Optional[dict] = Depends(get_optional_user),
):
    updated = await browser_orchestrator.stop_instance(session_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Browser session not found.")
    return updated


@app.post("/api/browser-lab/{session_id}/reload", response_model=BrowserSessionResponse, tags=["Browser Lab"])
@limiter.limit(settings.rate_limit_browser)
async def reload_browser_instance(
    request: Request,
    session_id: str,
    user: Optional[dict] = Depends(get_optional_user),
):
    updated = await browser_orchestrator.reload_instance(session_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Active browser session not found.")
    return updated


@app.post("/api/browser-lab/stop-all", tags=["Browser Lab"])
@limiter.limit(settings.rate_limit_browser)
async def stop_all_browser_instances(
    request: Request,
    user: Optional[dict] = Depends(get_optional_user),
):
    stopped = await browser_orchestrator.stop_all()
    return {"stopped_count": stopped}


# ---------------------------------------------------------------------------
# WebSocket Live Stream
# ---------------------------------------------------------------------------
@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        # Send immediate initial snapshot on connect
        await websocket.send_json(
            {
                "event": "initial_snapshot",
                "data": {
                    "stats": simulator.build_stats(
                        active_browser_sessions=browser_orchestrator.active_count
                    ),
                    "campaigns": db.list_campaigns(limit=100),
                    "sessions": db.list_browser_sessions(limit=30),
                    "telemetry": browser_orchestrator.get_system_telemetry(),
                },
            }
        )
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "pong", "data": {"ts": utc_now_iso()}})
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
    except Exception:
        await ws_manager.disconnect(websocket)
