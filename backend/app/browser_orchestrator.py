"""Local-only Playwright Browser Orchestration Lab.

STRICT SAFETY POLICY:
- Launches local Chromium instances exclusively against the locally hosted
  sandbox route (http://127.0.0.1:<port>/test-lab/reel-player).
- Blocks ALL external domains (including instagram.com) via URL validation AND
  Playwright request route interception.
- Collects real process CPU, memory, latency, and health telemetry via psutil.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import psutil
from playwright.async_api import Browser, BrowserContext, Page, Playwright, Route, async_playwright

from .config import settings
from .database import db, utc_now_iso
from .security import assert_local_sandbox_url, generate_session_code
from .ws_manager import ws_manager

logger = logging.getLogger(__name__)


def _detect_chrome_executable() -> Optional[str]:
    if settings.browser_executable_path and os.path.exists(settings.browser_executable_path):
        return settings.browser_executable_path
    for candidate in (
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
    ):
        if os.path.exists(candidate):
            return candidate
    return None


@dataclass
class ManagedBrowserInstance:
    session_id: str
    session_code: str
    instance_name: str
    target_url: str
    browser: Browser
    context: BrowserContext
    page: Page
    pid: Optional[int]
    started_monotonic: float = field(default_factory=time.monotonic)
    page_loads: int = 0
    latency_ms: float = 0.0
    health_status: str = "healthy"
    status: str = "healthy"
    cpu_percent: float = 0.0
    memory_mb: float = 0.0
    error_message: Optional[str] = None
    _ps_proc: Optional[psutil.Process] = None


class BrowserOrchestrator:
    def __init__(self) -> None:
        self._playwright: Optional[Playwright] = None
        self._instances: Dict[str, ManagedBrowserInstance] = {}
        self._lock = asyncio.Lock()
        self._monitor_task: Optional[asyncio.Task] = None
        self._running = False
        self._counter = 0

    @property
    def active_count(self) -> int:
        return len(self._instances)

    async def start(self) -> None:
        # Clean up stale active rows left over from previous server runs
        try:
            db.mark_stale_sessions_stopped()
        except Exception as exc:
            logger.warning("Could not clean stale browser sessions: %s", exc)
        self._running = True
        self._monitor_task = asyncio.create_task(self._telemetry_loop(), name="browser-telemetry")
        logger.info("BrowserOrchestrator ready (max_instances=%d).", settings.max_browser_instances)

    async def shutdown(self) -> None:
        self._running = False
        if self._monitor_task:
            self._monitor_task.cancel()
            try:
                await self._monitor_task
            except asyncio.CancelledError:
                pass
        await self.stop_all()
        if self._playwright:
            try:
                await self._playwright.stop()
            except Exception:
                pass
            self._playwright = None

    async def _ensure_playwright(self) -> Playwright:
        if self._playwright is None:
            self._playwright = await async_playwright().start()
        return self._playwright

    def _get_browser_pid(self, browser: Browser) -> Optional[int]:
        """Best-effort lookup of underlying Chromium process PID for real resource tracking."""
        try:
            impl = getattr(browser, "_impl_obj", None)
            if impl and getattr(impl, "_process", None):
                return impl._process.pid
        except Exception:
            pass
        # Fallback: locate newest chrome/chromium process spawned by us
        try:
            candidates = []
            for proc in psutil.process_iter(["pid", "name", "create_time", "cmdline"]):
                name = (proc.info.get("name") or "").lower()
                cmdline = " ".join(proc.info.get("cmdline") or []).lower()
                if ("chrome" in name or "chromium" in name) and "--type=" not in cmdline and "remote-debugging" in cmdline:
                    candidates.append(proc)
            if candidates:
                candidates.sort(key=lambda p: p.info.get("create_time", 0), reverse=True)
                return candidates[0].pid
        except Exception:
            pass
        return None

    async def _block_external_requests(self, route: Route) -> None:
        """Hard runtime firewall inside Playwright: block ANY non-localhost request."""
        url = route.request.url
        if (
            url.startswith("http://127.0.0.1")
            or url.startswith("http://localhost")
            or url.startswith("data:")
            or url.startswith("about:")
        ):
            await route.continue_()
        else:
            logger.warning("Blocked outbound browser request to external host: %s", url)
            await route.abort("blockedbyclient")

    def get_system_telemetry(self) -> Dict[str, Any]:
        vm = psutil.virtual_memory()
        total_inst_cpu = round(sum(i.cpu_percent for i in self._instances.values()), 2)
        total_inst_mem = round(sum(i.memory_mb for i in self._instances.values()), 2)
        return {
            "host_cpu_percent": round(psutil.cpu_percent(interval=None), 2),
            "host_memory_percent": round(vm.percent, 2),
            "host_memory_used_mb": round(vm.used / (1024 * 1024), 1),
            "host_memory_total_mb": round(vm.total / (1024 * 1024), 1),
            "active_instances": len(self._instances),
            "max_instances": settings.max_browser_instances,
            "total_instance_cpu": total_inst_cpu,
            "total_instance_memory_mb": total_inst_mem,
        }

    async def launch_instances(
        self,
        count: int = 1,
        label_prefix: str = "Sandbox Node",
        user_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        async with self._lock:
            available_slots = settings.max_browser_instances - len(self._instances)
            if available_slots <= 0:
                raise RuntimeError(
                    f"Maximum local browser instances reached ({settings.max_browser_instances}). Stop an instance first."
                )
            to_launch = min(count, available_slots)
            pw = await self._ensure_playwright()
            executable = _detect_chrome_executable()
            launched: List[Dict[str, Any]] = []

            for _ in range(to_launch):
                self._counter += 1
                idx = self._counter
                session_id = str(uuid.uuid4())
                session_code = generate_session_code(idx)
                instance_name = f"{label_prefix} #{idx:02d}"
                target_url = assert_local_sandbox_url(
                    f"{settings.local_test_page_url}?session={session_code}"
                )

                # Create DB row first
                db_row = db.create_browser_session(
                    {
                        "id": session_id,
                        "session_code": session_code,
                        "user_id": user_id,
                        "instance_name": instance_name,
                        "target_url": target_url,
                        "status": "starting",
                        "health_status": "healthy",
                    }
                )

                try:
                    launch_kwargs: Dict[str, Any] = {
                        "headless": settings.browser_headless,
                        "args": [
                            "--no-sandbox",
                            "--disable-setuid-sandbox",
                            "--disable-dev-shm-usage",
                            "--disable-gpu",
                            "--disable-extensions",
                        ],
                    }
                    if executable:
                        launch_kwargs["executable_path"] = executable

                    t0 = time.perf_counter()
                    browser = await pw.chromium.launch(**launch_kwargs)
                    context = await browser.new_context(viewport={"width": 1280, "height": 720})
                    await context.route("**/*", self._block_external_requests)
                    page = await context.new_page()
                    await page.goto(target_url, wait_until="domcontentloaded", timeout=15000)
                    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

                    pid = self._get_browser_pid(browser)
                    ps_proc = None
                    mem_mb = 0.0
                    cpu_pct = 0.0
                    if pid:
                        try:
                            ps_proc = psutil.Process(pid)
                            ps_proc.cpu_percent(interval=None)
                            mem_mb = round(ps_proc.memory_info().rss / (1024 * 1024), 2)
                            cpu_pct = round(ps_proc.cpu_percent(interval=None), 2)
                        except psutil.Error:
                            ps_proc = None

                    inst = ManagedBrowserInstance(
                        session_id=session_id,
                        session_code=session_code,
                        instance_name=instance_name,
                        target_url=target_url,
                        browser=browser,
                        context=context,
                        page=page,
                        pid=pid,
                        page_loads=1,
                        latency_ms=latency_ms,
                        health_status="healthy",
                        status="healthy",
                        cpu_percent=cpu_pct,
                        memory_mb=mem_mb,
                        _ps_proc=ps_proc,
                    )
                    self._instances[session_id] = inst

                    updated = db.update_browser_session(
                        session_id,
                        {
                            "status": "healthy",
                            "health_status": "healthy",
                            "pid": pid,
                            "cpu_percent": cpu_pct,
                            "memory_mb": mem_mb,
                            "page_loads": 1,
                            "latency_ms": latency_ms,
                            "last_heartbeat": utc_now_iso(),
                        },
                    )
                    launched.append(updated or db_row)

                except Exception as exc:
                    logger.exception("Failed launching Playwright instance %s: %s", session_code, exc)
                    updated = db.update_browser_session(
                        session_id,
                        {
                            "status": "error",
                            "health_status": "unhealthy",
                            "error_message": str(exc)[:300],
                            "stopped_at": utc_now_iso(),
                        },
                    )
                    launched.append(updated or db_row)

            await self._broadcast_state()
            return launched

    async def stop_instance(self, session_id: str) -> Optional[Dict[str, Any]]:
        async with self._lock:
            inst = self._instances.pop(session_id, None)
        if inst:
            try:
                await inst.context.close()
            except Exception:
                pass
            try:
                await inst.browser.close()
            except Exception:
                pass
        updated = db.update_browser_session(
            session_id,
            {
                "status": "stopped",
                "health_status": "offline",
                "cpu_percent": 0.0,
                "memory_mb": 0.0,
                "stopped_at": utc_now_iso(),
            },
        )
        await self._broadcast_state()
        return updated

    async def stop_all(self) -> int:
        async with self._lock:
            ids = list(self._instances.keys())
        for sid in ids:
            await self.stop_instance(sid)
        return len(ids)

    async def reload_instance(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Reload the localhost test page inside an active sandbox instance to verify health."""
        inst = self._instances.get(session_id)
        if not inst:
            return None
        t0 = time.perf_counter()
        try:
            await inst.page.reload(wait_until="domcontentloaded", timeout=10000)
            inst.page_loads += 1
            inst.latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            inst.health_status = "healthy" if inst.latency_ms < 2000 else "degraded"
            inst.status = inst.health_status
            updated = db.update_browser_session(
                session_id,
                {
                    "page_loads": inst.page_loads,
                    "latency_ms": inst.latency_ms,
                    "health_status": inst.health_status,
                    "status": inst.status,
                    "last_heartbeat": utc_now_iso(),
                },
            )
            await self._broadcast_state()
            return updated
        except Exception as exc:
            inst.health_status = "unhealthy"
            inst.status = "error"
            inst.error_message = str(exc)[:250]
            updated = db.update_browser_session(
                session_id,
                {
                    "health_status": "unhealthy",
                    "status": "error",
                    "error_message": inst.error_message,
                    "last_heartbeat": utc_now_iso(),
                },
            )
            await self._broadcast_state()
            return updated

    def _measure_process(self, inst: ManagedBrowserInstance) -> None:
        if not inst._ps_proc:
            return
        try:
            # Sum CPU & RSS across browser root + child renderer processes
            procs = [inst._ps_proc] + inst._ps_proc.children(recursive=True)
            cpu = 0.0
            mem_bytes = 0
            for p in procs:
                try:
                    cpu += p.cpu_percent(interval=None)
                    mem_bytes += p.memory_info().rss
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    continue
            inst.cpu_percent = round(cpu, 2)
            inst.memory_mb = round(mem_bytes / (1024 * 1024), 2)
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            inst.health_status = "unhealthy"
            inst.status = "error"

    async def _broadcast_state(self) -> None:
        sessions = db.list_browser_sessions(limit=30)
        telemetry = self.get_system_telemetry()
        await ws_manager.broadcast(
            "browser_telemetry",
            {"sessions": sessions, "telemetry": telemetry},
        )

    async def _telemetry_loop(self) -> None:
        while self._running:
            try:
                if self._instances:
                    for inst in list(self._instances.values()):
                        if inst.browser.is_connected():
                            self._measure_process(inst)
                            try:
                                beat = await inst.page.evaluate(
                                    "() => document.getElementById('heartbeats')?.textContent || '0'"
                                )
                                inst.health_status = "healthy" if int(beat) >= 0 else "degraded"
                                inst.status = inst.health_status
                            except Exception:
                                inst.health_status = "degraded"
                                inst.status = "degraded"

                            db.update_browser_session(
                                inst.session_id,
                                {
                                    "status": inst.status,
                                    "health_status": inst.health_status,
                                    "cpu_percent": inst.cpu_percent,
                                    "memory_mb": inst.memory_mb,
                                    "page_loads": inst.page_loads,
                                    "latency_ms": inst.latency_ms,
                                    "last_heartbeat": utc_now_iso(),
                                },
                            )
                        else:
                            await self.stop_instance(inst.session_id)

                if ws_manager.client_count > 0:
                    await self._broadcast_state()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.exception("Browser telemetry loop error: %s", exc)

            await asyncio.sleep(2.5)


browser_orchestrator = BrowserOrchestrator()
