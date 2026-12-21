"""Dual-mode Database Layer: Supabase PostgreSQL (production) + local SQLite (dev fallback).

Both backends expose the exact same four tables:
  - users
  - campaigns
  - campaign_events
  - browser_sessions
"""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from .config import settings
from .security import generate_campaign_code, hash_password, validate_strong_password

logger = logging.getLogger(__name__)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.mode = "local_sqlite"
        self._supabase = None
        self._sqlite_path = Path(settings.sqlite_path)

        if settings.supabase_enabled:
            try:
                from supabase import create_client

                self._supabase = create_client(
                    settings.supabase_url,
                    settings.supabase_service_role_key,
                )
                self.mode = "supabase_postgres"
                logger.info("Connected to Supabase PostgreSQL at %s", settings.supabase_url)
            except Exception as exc:
                logger.warning(
                    "Failed to initialize Supabase client (%s). Falling back to local SQLite.",
                    exc,
                )
                self._supabase = None
                self.mode = "local_sqlite"

        if self.mode == "local_sqlite":
            self._init_sqlite()

        self._seed_defaults()

    # ------------------------------------------------------------------
    # SQLite Setup
    # ------------------------------------------------------------------
    def _get_conn(self) -> sqlite3.Connection:
        self._sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self._sqlite_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_sqlite(self) -> None:
        with self._lock:
            conn = self._get_conn()
            try:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS users (
                        id TEXT PRIMARY KEY,
                        email TEXT NOT NULL UNIQUE,
                        full_name TEXT NOT NULL,
                        password_hash TEXT NOT NULL,
                        role TEXT NOT NULL DEFAULT 'operator',
                        api_key_hash TEXT,
                        is_active INTEGER NOT NULL DEFAULT 1,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS campaigns (
                        id TEXT PRIMARY KEY,
                        campaign_code TEXT NOT NULL UNIQUE,
                        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
                        reel_url TEXT NOT NULL,
                        reel_shortcode TEXT NOT NULL,
                        title TEXT,
                        target_views INTEGER NOT NULL CHECK(target_views >= 10000 AND target_views <= 10000000),
                        simulated_views INTEGER NOT NULL DEFAULT 0 CHECK(simulated_views >= 0),
                        progress_percent REAL NOT NULL DEFAULT 0.0,
                        status TEXT NOT NULL DEFAULT 'queued',
                        is_simulated INTEGER NOT NULL DEFAULT 1,
                        error_message TEXT,
                        started_at TEXT,
                        completed_at TEXT,
                        cancelled_at TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS campaign_events (
                        id TEXT PRIMARY KEY,
                        campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
                        event_type TEXT NOT NULL,
                        severity TEXT NOT NULL DEFAULT 'info',
                        message TEXT NOT NULL,
                        metadata TEXT NOT NULL DEFAULT '{}',
                        created_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS browser_sessions (
                        id TEXT PRIMARY KEY,
                        session_code TEXT NOT NULL UNIQUE,
                        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
                        instance_name TEXT NOT NULL,
                        engine TEXT NOT NULL DEFAULT 'chromium',
                        target_url TEXT NOT NULL,
                        status TEXT NOT NULL DEFAULT 'starting',
                        health_status TEXT NOT NULL DEFAULT 'healthy',
                        pid INTEGER,
                        cpu_percent REAL NOT NULL DEFAULT 0.0,
                        memory_mb REAL NOT NULL DEFAULT 0.0,
                        page_loads INTEGER NOT NULL DEFAULT 0,
                        latency_ms REAL NOT NULL DEFAULT 0.0,
                        is_local_only INTEGER NOT NULL DEFAULT 1,
                        error_message TEXT,
                        started_at TEXT NOT NULL,
                        last_heartbeat TEXT NOT NULL,
                        stopped_at TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );

                    CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);
                    CREATE INDEX IF NOT EXISTS idx_campaigns_created_at ON campaigns(created_at DESC);
                    CREATE INDEX IF NOT EXISTS idx_campaign_events_cid ON campaign_events(campaign_id, created_at DESC);
                    CREATE INDEX IF NOT EXISTS idx_browser_sessions_status ON browser_sessions(status);
                    """
                )
                conn.commit()
            finally:
                conn.close()

    def _row_to_campaign(self, row: Dict[str, Any]) -> Dict[str, Any]:
        return {
            **row,
            "target_views": int(row["target_views"]),
            "simulated_views": int(row["simulated_views"]),
            "progress_percent": round(float(row["progress_percent"]), 2),
            "is_simulated": bool(row.get("is_simulated", True)),
        }

    def _row_to_event(self, row: Dict[str, Any]) -> Dict[str, Any]:
        meta = row.get("metadata", {})
        if isinstance(meta, str):
            try:
                meta = json.loads(meta)
            except Exception:
                meta = {}
        return {**row, "metadata": meta}

    def _row_to_session(self, row: Dict[str, Any]) -> Dict[str, Any]:
        return {
            **row,
            "cpu_percent": round(float(row.get("cpu_percent", 0)), 2),
            "memory_mb": round(float(row.get("memory_mb", 0)), 2),
            "latency_ms": round(float(row.get("latency_ms", 0)), 2),
            "page_loads": int(row.get("page_loads", 0)),
            "is_local_only": bool(row.get("is_local_only", True)),
        }

    # ------------------------------------------------------------------
    # Seed Realistic Initial Records (local mode when empty)
    # ------------------------------------------------------------------
    def _seed_defaults(self) -> None:
        if self.mode != "local_sqlite":
            return
        with self._lock:
            conn = self._get_conn()
            try:
                # Never seed a default/hardcoded operator password.
                # Bootstrap an initial operator only when explicitly configured via env vars.
                bootstrap_user_id: Optional[str] = None
                if settings.initial_admin_email and settings.initial_admin_password:
                    validate_strong_password(
                        settings.initial_admin_password,
                        settings.initial_admin_email,
                    )
                    existing_user = conn.execute(
                        "SELECT id FROM users WHERE email = ?",
                        (settings.initial_admin_email.lower(),),
                    ).fetchone()
                    if existing_user:
                        bootstrap_user_id = existing_user["id"]
                    else:
                        bootstrap_user_id = str(uuid.uuid4())
                        now = utc_now_iso()
                        conn.execute(
                            """
                            INSERT INTO users (id, email, full_name, password_hash, role, is_active, created_at, updated_at)
                            VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)
                            """,
                            (
                                bootstrap_user_id,
                                settings.initial_admin_email.lower(),
                                "Workspace Admin",
                                hash_password(settings.initial_admin_password),
                                now,
                                now,
                            ),
                        )

                demo_user_id = bootstrap_user_id
                count = conn.execute("SELECT COUNT(*) FROM campaigns").fetchone()[0]
                if count == 0:
                    now_dt = datetime.now(timezone.utc)
                    samples = [
                        {
                            "code": "IRX-2026-8A4C10",
                            "title": "Q4 Product Teaser Reel",
                            "shortcode": "Cx9ProductLaunch",
                            "target": 250_000,
                            "simulated": 250_000,
                            "pct": 100.0,
                            "status": "completed",
                            "offset_min": 95,
                            "err": None,
                        },
                        {
                            "code": "IRX-2026-B31F92",
                            "title": "Holiday Drop Lookbook",
                            "shortcode": "Cy2HolidayLook",
                            "target": 500_000,
                            "simulated": 321_450,
                            "pct": 64.29,
                            "status": "running",
                            "offset_min": 18,
                            "err": None,
                        },
                        {
                            "code": "IRX-2026-7E2D05",
                            "title": "Creator Collab Cutdown",
                            "shortcode": "Cz7CreatorCut",
                            "target": 1_200_000,
                            "simulated": 468_000,
                            "pct": 39.0,
                            "status": "running",
                            "offset_min": 10,
                            "err": None,
                        },
                        {
                            "code": "IRX-2026-5F09A4",
                            "title": "Founder Story Highlight",
                            "shortcode": "Da4FounderStory",
                            "target": 75_000,
                            "simulated": 75_000,
                            "pct": 100.0,
                            "status": "completed",
                            "offset_min": 180,
                            "err": None,
                        },
                        {
                            "code": "IRX-2026-9C11E8",
                            "title": "Legacy URL Validation Test",
                            "shortcode": "Db8LegacyTest",
                            "target": 50_000,
                            "simulated": 8_200,
                            "pct": 16.4,
                            "status": "failed",
                            "offset_min": 140,
                            "err": "Simulated sandbox timeout threshold exceeded (test fixture).",
                        },
                    ]
                    for s in samples:
                        cid = str(uuid.uuid4())
                        created = (now_dt - timedelta(minutes=s["offset_min"])).isoformat()
                        started = (now_dt - timedelta(minutes=max(1, s["offset_min"] - 1))).isoformat()
                        completed = (
                            (now_dt - timedelta(minutes=max(1, s["offset_min"] - 12))).isoformat()
                            if s["status"] == "completed"
                            else None
                        )
                        conn.execute(
                            """
                            INSERT INTO campaigns (
                                id, campaign_code, user_id, reel_url, reel_shortcode, title,
                                target_views, simulated_views, progress_percent, status, is_simulated,
                                error_message, started_at, completed_at, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
                            """,
                            (
                                cid,
                                s["code"],
                                demo_user_id,
                                f"https://www.instagram.com/reel/{s['shortcode']}/",
                                s["shortcode"],
                                s["title"],
                                s["target"],
                                s["simulated"],
                                s["pct"],
                                s["status"],
                                s["err"],
                                started,
                                completed,
                                created,
                                utc_now_iso(),
                            ),
                        )
                        conn.execute(
                            """
                            INSERT INTO campaign_events (id, campaign_id, event_type, severity, message, metadata, created_at)
                            VALUES (?, ?, 'created', 'info', ?, ?, ?)
                            """,
                            (
                                str(uuid.uuid4()),
                                cid,
                                f"Campaign {s['code']} created for local simulation (target: {s['target']:,} simulated views).",
                                json.dumps({"simulated": True, "shortcode": s["shortcode"]}),
                                created,
                            ),
                        )
                        sev = (
                            "success"
                            if s["status"] == "completed"
                            else "error"
                            if s["status"] == "failed"
                            else "info"
                        )
                        conn.execute(
                            """
                            INSERT INTO campaign_events (id, campaign_id, event_type, severity, message, metadata, created_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                str(uuid.uuid4()),
                                cid,
                                "progress" if s["status"] == "running" else s["status"],
                                sev,
                                s["err"]
                                if s["err"]
                                else f"Simulated progress at {s['pct']:.1f}% ({s['simulated']:,} / {s['target']:,}).",
                                json.dumps({"simulated_views": s["simulated"], "progress_percent": s["pct"]}),
                                utc_now_iso() if s["status"] == "running" else (completed or created),
                            ),
                        )
                conn.commit()
            finally:
                conn.close()

    # ------------------------------------------------------------------
    # Users
    # ------------------------------------------------------------------
    def get_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        email = email.lower().strip()
        if self.mode == "supabase_postgres":
            res = self._supabase.table("users").select("*").eq("email", email).limit(1).execute()
            return res.data[0] if res.data else None
        with self._lock:
            conn = self._get_conn()
            try:
                row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
                return dict(row) if row else None
            finally:
                conn.close()

    def create_user(self, email: str, full_name: str, password_hash: str, role: str = "operator") -> Dict[str, Any]:
        now = utc_now_iso()
        record = {
            "id": str(uuid.uuid4()),
            "email": email.lower().strip(),
            "full_name": full_name.strip(),
            "password_hash": password_hash,
            "role": role,
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        if self.mode == "supabase_postgres":
            res = self._supabase.table("users").insert(record).execute()
            return res.data[0]
        with self._lock:
            conn = self._get_conn()
            try:
                conn.execute(
                    """
                    INSERT INTO users (id, email, full_name, password_hash, role, is_active, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    (
                        record["id"],
                        record["email"],
                        record["full_name"],
                        record["password_hash"],
                        record["role"],
                        now,
                        now,
                    ),
                )
                conn.commit()
                return record
            finally:
                conn.close()

    # ------------------------------------------------------------------
    # Campaigns
    # ------------------------------------------------------------------
    def create_campaign(
        self,
        reel_url: str,
        reel_shortcode: str,
        target_views: int,
        title: Optional[str] = None,
        user_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        campaign = {
            "id": str(uuid.uuid4()),
            "campaign_code": generate_campaign_code(),
            "user_id": user_id,
            "reel_url": reel_url,
            "reel_shortcode": reel_shortcode,
            "title": (title or f"Reel Campaign {reel_shortcode}").strip(),
            "target_views": int(target_views),
            "simulated_views": 0,
            "progress_percent": 0.0,
            "status": "queued",
            "is_simulated": True,
            "error_message": None,
            "started_at": None,
            "completed_at": None,
            "cancelled_at": None,
            "created_at": now,
            "updated_at": now,
        }
        if self.mode == "supabase_postgres":
            res = self._supabase.table("campaigns").insert(campaign).execute()
            created = self._row_to_campaign(res.data[0])
        else:
            with self._lock:
                conn = self._get_conn()
                try:
                    conn.execute(
                        """
                        INSERT INTO campaigns (
                            id, campaign_code, user_id, reel_url, reel_shortcode, title,
                            target_views, simulated_views, progress_percent, status, is_simulated,
                            created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0.0, 'queued', 1, ?, ?)
                        """,
                        (
                            campaign["id"],
                            campaign["campaign_code"],
                            campaign["user_id"],
                            campaign["reel_url"],
                            campaign["reel_shortcode"],
                            campaign["title"],
                            campaign["target_views"],
                            now,
                            now,
                        ),
                    )
                    conn.commit()
                    created = self._row_to_campaign(campaign)
                finally:
                    conn.close()

        self.add_campaign_event(
            created["id"],
            "created",
            "info",
            f"Campaign {created['campaign_code']} queued for local simulation (target: {target_views:,} simulated views).",
            {"reel_shortcode": reel_shortcode, "simulated": True},
        )
        return created

    def list_campaigns(self, status_filter: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
        if self.mode == "supabase_postgres":
            query = self._supabase.table("campaigns").select("*").order("created_at", desc=True).limit(limit)
            if status_filter and status_filter != "all":
                query = query.eq("status", status_filter)
            res = query.execute()
            return [self._row_to_campaign(r) for r in (res.data or [])]

        with self._lock:
            conn = self._get_conn()
            try:
                if status_filter and status_filter != "all":
                    rows = conn.execute(
                        "SELECT * FROM campaigns WHERE status = ? ORDER BY created_at DESC LIMIT ?",
                        (status_filter, limit),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        "SELECT * FROM campaigns ORDER BY created_at DESC LIMIT ?",
                        (limit,),
                    ).fetchall()
                return [self._row_to_campaign(dict(r)) for r in rows]
            finally:
                conn.close()

    def get_campaign(self, campaign_id: str) -> Optional[Dict[str, Any]]:
        if self.mode == "supabase_postgres":
            res = self._supabase.table("campaigns").select("*").eq("id", campaign_id).limit(1).execute()
            if not res.data:
                res = self._supabase.table("campaigns").select("*").eq("campaign_code", campaign_id).limit(1).execute()
            return self._row_to_campaign(res.data[0]) if res.data else None

        with self._lock:
            conn = self._get_conn()
            try:
                row = conn.execute(
                    "SELECT * FROM campaigns WHERE id = ? OR campaign_code = ?",
                    (campaign_id, campaign_id),
                ).fetchone()
                return self._row_to_campaign(dict(row)) if row else None
            finally:
                conn.close()

    def update_campaign(self, campaign_id: str, fields: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        fields = {**fields, "updated_at": utc_now_iso()}
        if self.mode == "supabase_postgres":
            res = self._supabase.table("campaigns").update(fields).eq("id", campaign_id).execute()
            return self._row_to_campaign(res.data[0]) if res.data else None

        with self._lock:
            conn = self._get_conn()
            try:
                cols = ", ".join(f"{k} = ?" for k in fields.keys())
                vals = list(fields.values()) + [campaign_id]
                conn.execute(f"UPDATE campaigns SET {cols} WHERE id = ?", vals)
                conn.commit()
                row = conn.execute("SELECT * FROM campaigns WHERE id = ?", (campaign_id,)).fetchone()
                return self._row_to_campaign(dict(row)) if row else None
            finally:
                conn.close()

    def delete_campaign(self, campaign_id: str) -> bool:
        if self.mode == "supabase_postgres":
            res = self._supabase.table("campaigns").delete().eq("id", campaign_id).execute()
            return bool(res.data)
        with self._lock:
            conn = self._get_conn()
            try:
                cur = conn.execute("DELETE FROM campaigns WHERE id = ?", (campaign_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    # ------------------------------------------------------------------
    # Campaign Events
    # ------------------------------------------------------------------
    def add_campaign_event(
        self,
        campaign_id: str,
        event_type: str,
        severity: str,
        message: str,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        meta = metadata or {}
        event = {
            "id": str(uuid.uuid4()),
            "campaign_id": campaign_id,
            "event_type": event_type,
            "severity": severity,
            "message": message,
            "metadata": meta,
            "created_at": now,
        }
        if self.mode == "supabase_postgres":
            res = self._supabase.table("campaign_events").insert(event).execute()
            return self._row_to_event(res.data[0])

        with self._lock:
            conn = self._get_conn()
            try:
                conn.execute(
                    """
                    INSERT INTO campaign_events (id, campaign_id, event_type, severity, message, metadata, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        event["id"],
                        campaign_id,
                        event_type,
                        severity,
                        message,
                        json.dumps(meta),
                        now,
                    ),
                )
                conn.commit()
                return event
            finally:
                conn.close()

    def list_campaign_events(self, campaign_id: str, limit: int = 50) -> List[Dict[str, Any]]:
        if self.mode == "supabase_postgres":
            res = (
                self._supabase.table("campaign_events")
                .select("*")
                .eq("campaign_id", campaign_id)
                .order("created_at", desc=True)
                .limit(limit)
                .execute()
            )
            return [self._row_to_event(r) for r in (res.data or [])]

        with self._lock:
            conn = self._get_conn()
            try:
                rows = conn.execute(
                    "SELECT * FROM campaign_events WHERE campaign_id = ? ORDER BY created_at DESC LIMIT ?",
                    (campaign_id, limit),
                ).fetchall()
                return [self._row_to_event(dict(r)) for r in rows]
            finally:
                conn.close()

    def list_recent_events(self, limit: int = 20) -> List[Dict[str, Any]]:
        if self.mode == "supabase_postgres":
            res = (
                self._supabase.table("campaign_events")
                .select("*")
                .order("created_at", desc=True)
                .limit(limit)
                .execute()
            )
            return [self._row_to_event(r) for r in (res.data or [])]

        with self._lock:
            conn = self._get_conn()
            try:
                rows = conn.execute(
                    "SELECT * FROM campaign_events ORDER BY created_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
                return [self._row_to_event(dict(r)) for r in rows]
            finally:
                conn.close()

    # ------------------------------------------------------------------
    # Browser Sessions
    # ------------------------------------------------------------------
    def create_browser_session(self, record: Dict[str, Any]) -> Dict[str, Any]:
        now = utc_now_iso()
        session = {
            "id": record.get("id", str(uuid.uuid4())),
            "session_code": record["session_code"],
            "user_id": record.get("user_id"),
            "instance_name": record["instance_name"],
            "engine": "chromium",
            "target_url": record["target_url"],
            "status": record.get("status", "starting"),
            "health_status": record.get("health_status", "healthy"),
            "pid": record.get("pid"),
            "cpu_percent": float(record.get("cpu_percent", 0.0)),
            "memory_mb": float(record.get("memory_mb", 0.0)),
            "page_loads": int(record.get("page_loads", 0)),
            "latency_ms": float(record.get("latency_ms", 0.0)),
            "is_local_only": True,
            "error_message": record.get("error_message"),
            "started_at": now,
            "last_heartbeat": now,
            "stopped_at": None,
            "created_at": now,
            "updated_at": now,
        }
        if self.mode == "supabase_postgres":
            res = self._supabase.table("browser_sessions").insert(session).execute()
            return self._row_to_session(res.data[0])

        with self._lock:
            conn = self._get_conn()
            try:
                conn.execute(
                    """
                    INSERT INTO browser_sessions (
                        id, session_code, user_id, instance_name, engine, target_url,
                        status, health_status, pid, cpu_percent, memory_mb, page_loads,
                        latency_ms, is_local_only, error_message, started_at, last_heartbeat,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
                    """,
                    (
                        session["id"],
                        session["session_code"],
                        session["user_id"],
                        session["instance_name"],
                        session["engine"],
                        session["target_url"],
                        session["status"],
                        session["health_status"],
                        session["pid"],
                        session["cpu_percent"],
                        session["memory_mb"],
                        session["page_loads"],
                        session["latency_ms"],
                        session["error_message"],
                        session["started_at"],
                        session["last_heartbeat"],
                        now,
                        now,
                    ),
                )
                conn.commit()
                return self._row_to_session(session)
            finally:
                conn.close()

    def update_browser_session(self, session_id: str, fields: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        fields = {**fields, "updated_at": utc_now_iso()}
        if self.mode == "supabase_postgres":
            res = self._supabase.table("browser_sessions").update(fields).eq("id", session_id).execute()
            return self._row_to_session(res.data[0]) if res.data else None

        with self._lock:
            conn = self._get_conn()
            try:
                cols = ", ".join(f"{k} = ?" for k in fields.keys())
                vals = list(fields.values()) + [session_id]
                conn.execute(f"UPDATE browser_sessions SET {cols} WHERE id = ?", vals)
                conn.commit()
                row = conn.execute("SELECT * FROM browser_sessions WHERE id = ?", (session_id,)).fetchone()
                return self._row_to_session(dict(row)) if row else None
            finally:
                conn.close()

    def list_browser_sessions(self, limit: int = 50) -> List[Dict[str, Any]]:
        if self.mode == "supabase_postgres":
            res = (
                self._supabase.table("browser_sessions")
                .select("*")
                .order("created_at", desc=True)
                .limit(limit)
                .execute()
            )
            return [self._row_to_session(r) for r in (res.data or [])]

        with self._lock:
            conn = self._get_conn()
            try:
                rows = conn.execute(
                    "SELECT * FROM browser_sessions ORDER BY created_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
                return [self._row_to_session(dict(r)) for r in rows]
            finally:
                conn.close()

    def mark_stale_sessions_stopped(self) -> None:
        now = utc_now_iso()
        active_statuses = ("starting", "running", "healthy", "degraded")
        if self.mode == "supabase_postgres":
            self._supabase.table("browser_sessions").update(
                {"status": "stopped", "health_status": "offline", "stopped_at": now, "cpu_percent": 0, "memory_mb": 0}
            ).in_("status", list(active_statuses)).execute()
            return
        with self._lock:
            conn = self._get_conn()
            try:
                conn.execute(
                    """
                    UPDATE browser_sessions
                    SET status = 'stopped', health_status = 'offline', stopped_at = ?,
                        cpu_percent = 0.0, memory_mb = 0.0, updated_at = ?
                    WHERE status IN ('starting', 'running', 'healthy', 'degraded')
                    """,
                    (now, now),
                )
                conn.commit()
            finally:
                conn.close()


db = Database()
