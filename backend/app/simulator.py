"""Background campaign progress simulator (strictly simulated local telemetry)."""

from __future__ import annotations

import asyncio
import logging
import random
from typing import Any, Dict, List

from .config import settings
from .database import db, utc_now_iso
from .ws_manager import ws_manager

logger = logging.getLogger(__name__)


class CampaignSimulator:
    """Drives simulated campaign progression and streams updates over WebSocket."""

    def __init__(self) -> None:
        self._task: asyncio.Task | None = None
        self._running = False
        self._history_buffer: List[Dict[str, Any]] = []

    def start(self) -> None:
        if self._task and not self._task.done():
            return
        self._running = True
        self._task = asyncio.create_task(self._loop(), name="campaign-simulator")
        logger.info("CampaignSimulator started (tick=%.1fs).", settings.simulation_tick_seconds)

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    def build_stats(self, active_browser_sessions: int = 0) -> Dict[str, Any]:
        campaigns = db.list_campaigns(limit=500)
        total = len(campaigns)
        active = sum(1 for c in campaigns if c["status"] == "running")
        queued = sum(1 for c in campaigns if c["status"] == "queued")
        completed = sum(1 for c in campaigns if c["status"] == "completed")
        cancelled = sum(1 for c in campaigns if c["status"] == "cancelled")
        failed = sum(1 for c in campaigns if c["status"] == "failed")
        total_target = sum(c["target_views"] for c in campaigns)
        total_simulated = sum(c["simulated_views"] for c in campaigns)
        avg_progress = round(
            sum(c["progress_percent"] for c in campaigns) / total, 2
        ) if total else 0.0

        recent_events = db.list_recent_events(limit=15)

        # Ensure timeseries always has rich points for the chart
        now_label = utc_now_iso()[11:19]
        point = {
            "time": now_label,
            "simulated_views": total_simulated,
            "target_views": total_target,
            "active_campaigns": active,
        }
        if not self._history_buffer:
            # Seed subtle ramp leading into current simulated total
            for i in range(11, 0, -1):
                factor = max(0.55, 1.0 - i * 0.032)
                self._history_buffer.append(
                    {
                        "time": f"-{i * 2}s",
                        "simulated_views": int(total_simulated * factor),
                        "target_views": total_target,
                        "active_campaigns": active,
                    }
                )
        if not self._history_buffer or self._history_buffer[-1]["time"] != now_label:
            self._history_buffer.append(point)
            self._history_buffer = self._history_buffer[-20:]

        return {
            "total_campaigns": total,
            "active_campaigns": active,
            "queued_campaigns": queued,
            "completed_campaigns": completed,
            "cancelled_campaigns": cancelled,
            "failed_campaigns": failed,
            "total_target_views": total_target,
            "total_simulated_views": total_simulated,
            "average_progress_percent": avg_progress,
            "active_browser_sessions": active_browser_sessions,
            "database_mode": db.mode,
            "is_simulated": True,
            "recent_events": recent_events,
            "timeseries": list(self._history_buffer),
        }

    async def _loop(self) -> None:
        from .browser_orchestrator import browser_orchestrator

        while self._running:
            try:
                campaigns = db.list_campaigns(limit=200)
                changed = False

                for campaign in campaigns:
                    cid = campaign["id"]
                    status = campaign["status"]

                    if status == "queued":
                        updated = db.update_campaign(
                            cid,
                            {"status": "running", "started_at": utc_now_iso()},
                        )
                        evt = db.add_campaign_event(
                            cid,
                            "started",
                            "info",
                            f"Simulation worker started for {campaign['campaign_code']} (local telemetry only).",
                            {"simulated": True},
                        )
                        changed = True
                        await ws_manager.broadcast("campaign_updated", {"campaign": updated, "event": evt})

                    elif status == "running":
                        target = campaign["target_views"]
                        current = campaign["simulated_views"]
                        # Smooth simulated increment (approx 1.8% to 4.5% of target per tick)
                        step_ratio = random.uniform(0.015, 0.042)
                        increment = max(500, int(target * step_ratio))
                        new_views = min(target, current + increment)
                        pct = round((new_views / target) * 100.0, 2)

                        if new_views >= target:
                            updated = db.update_campaign(
                                cid,
                                {
                                    "simulated_views": target,
                                    "progress_percent": 100.0,
                                    "status": "completed",
                                    "completed_at": utc_now_iso(),
                                },
                            )
                            evt = db.add_campaign_event(
                                cid,
                                "completed",
                                "success",
                                f"Simulation completed for {campaign['campaign_code']}: reached {target:,} simulated views.",
                                {"simulated_views": target, "progress_percent": 100.0},
                            )
                            changed = True
                            await ws_manager.broadcast("campaign_updated", {"campaign": updated, "event": evt})
                        else:
                            updated = db.update_campaign(
                                cid,
                                {
                                    "simulated_views": new_views,
                                    "progress_percent": pct,
                                },
                            )
                            # Log milestone events sparsely to avoid DB bloat
                            prev_bucket = int((current / target) * 10)
                            next_bucket = int((new_views / target) * 10)
                            evt = None
                            if next_bucket > prev_bucket:
                                evt = db.add_campaign_event(
                                    cid,
                                    "progress",
                                    "info",
                                    f"Simulated milestone: {campaign['campaign_code']} hit {next_bucket * 10}% ({new_views:,} / {target:,} simulated).",
                                    {"simulated_views": new_views, "progress_percent": pct},
                                )
                            changed = True
                            await ws_manager.broadcast("campaign_updated", {"campaign": updated, "event": evt})

                # Always broadcast live stats heartbeat when clients are connected
                if changed or ws_manager.client_count > 0:
                    stats = self.build_stats(active_browser_sessions=browser_orchestrator.active_count)
                    await ws_manager.broadcast("dashboard_stats", stats)

            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.exception("Simulator tick error: %s", exc)

            await asyncio.sleep(settings.simulation_tick_seconds)


simulator = CampaignSimulator()
