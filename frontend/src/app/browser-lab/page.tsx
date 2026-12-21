"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Cpu,
  ExternalLink,
  HardDrive,
  HeartPulse,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  StopCircle,
  Terminal,
} from "lucide-react";
import { useApp } from "@/components/Providers";
import { StatusBadge } from "@/components/StatusBadge";
import { api, API_BASE_URL } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";

export default function BrowserLabPage() {
  const { sessions, telemetry, setSessions, pushToast } = useApp();
  const [launchCount, setLaunchCount] = useState(1);
  const [labelPrefix, setLabelPrefix] = useState("Sandbox Node");
  const [launching, setLaunching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [stoppingAll, setStoppingAll] = useState(false);

  const testPageUrl = `${API_BASE_URL}/test-lab/reel-player`;
  const activeSessions = sessions.filter((s) =>
    ["starting", "running", "healthy", "degraded"].includes(s.status)
  );
  const maxInstances = telemetry?.max_instances ?? 5;

  const handleLaunch = async () => {
    setLaunching(true);
    try {
      const created = await api.launchBrowsers(launchCount, labelPrefix);
      setSessions((prev) => {
        const ids = new Set(created.map((c) => c.id));
        return [...created, ...prev.filter((p) => !ids.has(p.id))];
      });
      pushToast({
        title: `Launched ${created.length} local browser${created.length > 1 ? "s" : ""}`,
        description: "Locked to localhost sandbox test page.",
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Launch failed",
        description: err instanceof Error ? err.message : "Could not launch Chromium.",
        tone: "error",
      });
    } finally {
      setLaunching(false);
    }
  };

  const handleStop = async (id: string, code: string) => {
    setBusyId(id);
    try {
      const updated = await api.stopBrowser(id);
      setSessions((prev) => prev.map((s) => (s.id === id ? updated : s)));
      pushToast({ title: `Stopped ${code}`, tone: "warning" });
    } catch (err) {
      pushToast({
        title: "Stop failed",
        description: err instanceof Error ? err.message : "Failed to stop session.",
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReload = async (id: string, code: string) => {
    setBusyId(id);
    try {
      const updated = await api.reloadBrowser(id);
      setSessions((prev) => prev.map((s) => (s.id === id ? updated : s)));
      pushToast({
        title: `Reloaded ${code}`,
        description: `DOM latency ${updated.latency_ms.toFixed(0)} ms`,
        tone: "info",
      });
    } catch (err) {
      pushToast({
        title: "Reload failed",
        description: err instanceof Error ? err.message : "Health probe failed.",
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleStopAll = async () => {
    setStoppingAll(true);
    try {
      const res = await api.stopAllBrowsers();
      const refreshed = await api.listBrowserSessions();
      setSessions(refreshed);
      pushToast({
        title: `Stopped ${res.stopped_count} instance${res.stopped_count === 1 ? "" : "s"}`,
        tone: "warning",
      });
    } catch (err) {
      pushToast({
        title: "Stop all failed",
        description: err instanceof Error ? err.message : "Error stopping browsers.",
        tone: "error",
      });
    } finally {
      setStoppingAll(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Localhost Only · Playwright Sandbox
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Browser Orchestration <span className="text-gradient">Lab</span>
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            Launch multiple isolated headless Chromium instances against the locally hosted test
            page, monitor health checks, CPU & memory usage, and stop sessions cleanly.
            External domains (including Instagram) are hard-blocked at the route level.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={testPageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-sky-400/40"
          >
            Open Test Page
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            disabled={stoppingAll || activeSessions.length === 0}
            onClick={() => void handleStopAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {stoppingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <StopCircle className="h-3.5 w-3.5" />
            )}
            Stop All ({activeSessions.length})
          </button>
        </div>
      </motion.div>

      {/* Telemetry Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Instances</span>
            <Terminal className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white tabular-nums">
            {telemetry?.active_instances ?? activeSessions.length}{" "}
            <span className="text-sm font-normal text-slate-500">/ {maxInstances}</span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400 transition-all"
              style={{
                width: `${Math.min(100, ((telemetry?.active_instances ?? 0) / maxInstances) * 100)}%`,
              }}
            />
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Host CPU Usage</span>
            <Cpu className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white tabular-nums">
            {(telemetry?.host_cpu_percent ?? 0).toFixed(1)}%
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Instances: {(telemetry?.total_instance_cpu ?? 0).toFixed(1)}%
          </p>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Host Memory</span>
            <HardDrive className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white tabular-nums">
            {(telemetry?.host_memory_percent ?? 0).toFixed(1)}%
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {Math.round(telemetry?.total_instance_memory_mb ?? 0)} MB browser RSS
          </p>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Firewall Lock</span>
            <HeartPulse className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-xl font-bold text-emerald-300">Enforced</div>
          <p className="mt-1 font-mono text-[11px] text-slate-400">
            127.0.0.1 /test-lab/*
          </p>
        </div>
      </div>

      {/* Launcher + Test Page Preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="glass-card rounded-2xl p-6 space-y-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Launch Local Chromium Sessions</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Each session opens the isolated sandbox page and reports real OS PID telemetry.
              </p>
            </div>
            <Activity className="h-5 w-5 text-violet-400" />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="node-label"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Instance Label Prefix
              </label>
              <input
                id="node-label"
                type="text"
                value={labelPrefix}
                onChange={(e) => setLabelPrefix(e.target.value)}
                maxLength={40}
                className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-400/60"
              />
            </div>

            <div>
              <label
                htmlFor="instance-count"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Instances (1–3 batch)
              </label>
              <select
                id="instance-count"
                value={launchCount}
                onChange={(e) => setLaunchCount(Number(e.target.value))}
                className="w-full rounded-xl border border-white/10 bg-black/70 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-400/60"
              >
                <option value={1}>1 Instance</option>
                <option value={2}>2 Instances</option>
                <option value={3}>3 Instances</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-400">
              Target: <code className="text-sky-300">{testPageUrl}</code>
            </div>
            <button
              id="launch-browser-btn"
              disabled={launching || activeSessions.length >= maxInstances}
              onClick={() => void handleLaunch()}
              className="gradient-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
            >
              {launching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Launching Chromium...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  Launch Test Session{launchCount > 1 ? "s" : ""}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Live Sandbox Preview */}
        <div className="glass-card overflow-hidden rounded-2xl flex flex-col">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3 text-xs">
            <span className="font-semibold text-slate-200">Local Sandbox Preview</span>
            <span className="font-mono text-[10px] text-emerald-300">127.0.0.1</span>
          </div>
          <div className="relative h-56 w-full bg-black/60">
            <iframe
              src={testPageUrl}
              title="Local Sandbox Test Page"
              className="h-full w-full border-0"
              sandbox="allow-scripts allow-same-origin"
            />
          </div>
        </div>
      </div>

      {/* Instances Table */}
      <div className="glass-card overflow-hidden rounded-2xl">
        <div className="border-b border-white/[0.07] px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-white">Browser Instance Fleet</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Live health, PID, CPU%, memory RSS, page loads, and DOM load latency.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.06] bg-white/[0.02] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Instance</th>
                <th className="px-4 py-3.5">Health</th>
                <th className="px-4 py-3.5">PID</th>
                <th className="px-4 py-3.5">CPU / Mem</th>
                <th className="px-4 py-3.5">Loads / Latency</th>
                <th className="px-4 py-3.5">Heartbeat</th>
                <th className="px-5 py-3.5 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {sessions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-500">
                    No browser sessions recorded yet. Launch a local sandbox session above.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => {
                  const isRunning = ["starting", "running", "healthy", "degraded"].includes(
                    s.status
                  );
                  return (
                    <tr key={s.id} className="transition hover:bg-white/[0.025]">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-white">{s.instance_name}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                          {s.session_code} · Chromium
                        </div>
                        {s.error_message && (
                          <div className="mt-1 text-[11px] text-rose-300 truncate max-w-[260px]">
                            {s.error_message}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge status={isRunning ? s.health_status : s.status} />
                      </td>
                      <td className="px-4 py-4 font-mono text-xs text-slate-300 tabular-nums">
                        {s.pid ?? "—"}
                      </td>
                      <td className="px-4 py-4 font-mono text-xs text-slate-200 tabular-nums">
                        <div>{s.cpu_percent.toFixed(1)}%</div>
                        <div className="text-[11px] text-slate-400">
                          {s.memory_mb.toFixed(1)} MB
                        </div>
                      </td>
                      <td className="px-4 py-4 font-mono text-xs text-slate-200 tabular-nums">
                        <div>{s.page_loads} loads</div>
                        <div className="text-[11px] text-sky-300">
                          {s.latency_ms.toFixed(0)} ms
                        </div>
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-400">
                        {formatRelativeTime(s.last_heartbeat)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {isRunning ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              disabled={busyId === s.id}
                              onClick={() => void handleReload(s.id, s.session_code)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                              title="Reload local test page & re-measure latency"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Probe
                            </button>
                            <button
                              disabled={busyId === s.id}
                              onClick={() => void handleStop(s.id, s.session_code)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-400/25 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                            >
                              <Square className="h-3.5 w-3.5" />
                              Stop
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Terminated</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
