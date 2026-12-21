"""Pydantic schemas for InstaReach X API requests and responses."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from .config import settings
from .security import validate_instagram_reel_url, validate_strong_password

CampaignStatus = Literal["queued", "running", "completed", "cancelled", "failed"]


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=100)
    password: str = Field(..., min_length=12, max_length=128)

    @model_validator(mode="after")
    def check_strong_password(self) -> "RegisterRequest":
        validate_strong_password(self.password, str(self.email))
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    created_at: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class CampaignCreateRequest(BaseModel):
    reel_url: str = Field(..., description="Valid Instagram Reel URL")
    target_views: int = Field(
        ...,
        ge=settings.min_target_views,
        le=settings.max_target_views,
        description="Simulated target views between 10,000 and 10,000,000",
    )
    title: Optional[str] = Field(default=None, max_length=120)

    @field_validator("reel_url")
    @classmethod
    def check_reel_url(cls, value: str) -> str:
        normalized, _ = validate_instagram_reel_url(value)
        return normalized


class CampaignResponse(BaseModel):
    id: str
    campaign_code: str
    user_id: Optional[str] = None
    reel_url: str
    reel_shortcode: str
    title: Optional[str] = None
    target_views: int
    simulated_views: int
    progress_percent: float
    status: CampaignStatus
    is_simulated: bool = True
    error_message: Optional[str] = None
    started_at: Optional[str] = None
    completed_at: Optional[str] = None
    cancelled_at: Optional[str] = None
    created_at: str
    updated_at: str


class CampaignEventResponse(BaseModel):
    id: str
    campaign_id: str
    event_type: str
    severity: str
    message: str
    metadata: Dict[str, Any] = Field(default_factory=dict)
    created_at: str


class CampaignDetailResponse(BaseModel):
    campaign: CampaignResponse
    events: List[CampaignEventResponse]


class BrowserLaunchRequest(BaseModel):
    count: int = Field(default=1, ge=1, le=5, description="Number of local Chromium instances to launch")
    label_prefix: str = Field(default="Sandbox Node", min_length=2, max_length=40)


class BrowserSessionResponse(BaseModel):
    id: str
    session_code: str
    instance_name: str
    engine: str
    target_url: str
    status: str
    health_status: str
    pid: Optional[int] = None
    cpu_percent: float
    memory_mb: float
    page_loads: int
    latency_ms: float
    is_local_only: bool = True
    error_message: Optional[str] = None
    started_at: str
    last_heartbeat: str
    stopped_at: Optional[str] = None


class SystemTelemetryResponse(BaseModel):
    host_cpu_percent: float
    host_memory_percent: float
    host_memory_used_mb: float
    host_memory_total_mb: float
    active_instances: int
    max_instances: int
    total_instance_cpu: float
    total_instance_memory_mb: float


class DashboardStatsResponse(BaseModel):
    total_campaigns: int
    active_campaigns: int
    queued_campaigns: int
    completed_campaigns: int
    cancelled_campaigns: int
    failed_campaigns: int
    total_target_views: int
    total_simulated_views: int
    average_progress_percent: float
    active_browser_sessions: int
    database_mode: str
    is_simulated: bool = True
    recent_events: List[CampaignEventResponse]
    timeseries: List[Dict[str, Any]]
