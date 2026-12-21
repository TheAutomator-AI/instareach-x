"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Eye,
  Layers,
  Plus,
  StopCircle,
  Target,
  Zap,
} from "lucide-react";
import { useApp } from "@/components/Providers";
import { KpiCard } from "@/components/KpiCard";
import { SimulatedChart } from "@/components/SimulatedChart";
import { SimulatedTag, StatusBadge } from "@/components/StatusBadge";
import { api } from "@/lib/api";
import {
  formatCompactNumber,
  formatNumber,
  formatRelativeTime,
} from "@/lib/utils";

export default function DashboardPage() {
  const { stats, campaigns, sessions, wsStatus, isLoading, upsertCampaign, pushToast } =
    useApp();

  const handleQuickCancel = async (id: string, code: string) => {
    try {
      const updated = await api.cancelCampaign(id);
      upsertCampaign(updated);
      pushToast({
        title: `Cancelled ${code}`,
        description: "Simulation worker stopped cleanly.",
        tone: "warning",
      });
    } catch (err) {
      pushToast({
        title: "Cancel failed",
        description: err instanceof Error ? err.message : "Could not cancel campaign.",
        tone: "error",
      });
    }
  };

  const recentCampaigns = campaigns.slice(0, 7);
  const recentEvents = stats?.recent_events ?? [];
  const activeBrowsers = sessions.filter((s) =>
    ["starting", "running", "healthy", "degraded"].includes(s.status)
  ).length;

  return (
    <div className="space-y-7">
      {/* Page Hero */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <SimulatedTag />
            <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-300">
              {wsStatus === "connected" ? "Realtime Stream Active" : "Syncing Telemetry"}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Live Operations <span className="text-gradient">Dashboard</span>
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            Monitor Reel campaign simulations, target progression, and local Playwright sandbox
            orchestration in real time. All view metrics are strictly simulated.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/browser-lab"
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-sky-400/40 hover:bg-white/[0.07]"
          >
            <Cpu className="h-4 w-4 text-sky-400" />
            Browser Lab
            <span className="rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 tabular-nums">
              {activeBrowsers}
            </span>
          </Link>
          <Link
            href="/campaigns/new"
            className="gradient-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            Create Campaign
          </Link>
        </div>
      </motion.div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          title="Total Campaigns"
          value={isLoading ? "—" : formatNumber(stats?.total_campaigns ?? 0)}
          subtitle={`${stats?.queued_campaigns ?? 0} queued · ${stats?.cancelled_campaigns ?? 0} cancelled`}
          icon={Layers}
          accent="purple"
          delay={0.0}
        />
        <KpiCard
          title="Active Campaigns"
          value={isLoading ? "—" : formatNumber(stats?.active_campaigns ?? 0)}
          subtitle="Currently stepping in simulator"
          icon={Activity}
          accent="blue"
          delay={0.05}
        />
        <KpiCard
          title="Completed Campaigns"
          value={isLoading ? "—" : formatNumber(stats?.completed_campaigns ?? 0)}
          subtitle={`Avg progress ${stats?.average_progress_percent?.toFixed(1) ?? "0.0"}%`}
          icon={CheckCircle2}
          accent="emerald"
          delay={0.1}
        />
        <KpiCard
          title="Failed Campaigns"
          value={isLoading ? "—" : formatNumber(stats?.failed_campaigns ?? 0)}
          subtitle="Tracked error states & timeouts"
          icon={AlertTriangle}
          accent="rose"
          delay={0.15}
        />
        <KpiCard
          title="Target Views"
          value={isLoading ? "—" : formatCompactNumber(stats?.total_target_views ?? 0)}
          subtitle={
            stats
              ? `${formatNumber(stats.total_target_views)} aggregate goal`
              : "10K – 10M per campaign"
          }
          icon={Target}
          accent="blue"
          simulated
          delay={0.2}
        />
        <KpiCard
          title="Simulated Progress"
          value={isLoading ? "—" : formatCompactNumber(stats?.total_simulated_views ?? 0)}
          subtitle={
            stats && stats.total_target_views > 0
              ? `${((stats.total_simulated_views / stats.total_target_views) * 100).toFixed(1)}% of total target (simulated)`
              : "Local simulation telemetry only"
          }
          icon={Eye}
          accent="purple"
          simulated
          delay={0.25}
        />
      </div>

      {/* Chart + Live Event Feed */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <SimulatedChart data={stats?.timeseries ?? []} />
        </div>

        <div className="glass-card flex flex-col rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-sky-400" />
              <h2 className="text-base font-semibold text-white">Live Event Feed</h2>
            </div>
            <span className="text-[11px] font-medium text-emerald-300">WebSocket</span>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto pr-1 max-h-[268px]">
            {recentEvents.length === 0 ? (
              <div className="flex h-full min-h-[160px] items-center justify-center text-xs text-slate-500">
                No campaign events yet.
              </div>
            ) : (
              recentEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3 transition hover:border-violet-400/25"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span
                      className={
                        evt.severity === "success"
                          ? "font-semibold uppercase tracking-wider text-emerald-300"
                          : evt.severity === "warning"
                            ? "font-semibold uppercase tracking-wider text-amber-300"
                            : evt.severity === "error"
                              ? "font-semibold uppercase tracking-wider text-rose-300"
                              : "font-semibold uppercase tracking-wider text-violet-300"
                      }
                    >
                      {evt.event_type}
                    </span>
                    <span className="text-slate-500">{formatRelativeTime(evt.created_at)}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{evt.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Campaign History Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4 sm:px-6">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-white">Campaign History</h2>
              <SimulatedTag />
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Latest campaigns persisted in database with real-time progress bars.
            </p>
          </div>
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:text-sky-300"
          >
            View all campaigns
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.06] bg-white/[0.02] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5 sm:px-6">Campaign</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Simulated / Target</th>
                <th className="px-4 py-3.5 w-48">Progress</th>
                <th className="px-4 py-3.5">Updated</th>
                <th className="px-5 py-3.5 text-right sm:px-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {recentCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-500">
                    No campaigns yet.{" "}
                    <Link href="/campaigns/new" className="text-violet-300 underline">
                      Create your first campaign
                    </Link>
                    .
                  </td>
                </tr>
              ) : (
                recentCampaigns.map((c) => (
                  <tr
                    key={c.id}
                    className="transition hover:bg-white/[0.025]"
                  >
                    <td className="px-5 py-4 sm:px-6">
                      <Link
                        href={`/campaigns/${c.id}`}
                        className="font-semibold text-white hover:text-violet-300 transition"
                      >
                        {c.title || c.reel_shortcode}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-400">
                        <span className="whitespace-nowrap">{c.campaign_code}</span>
                        <span className="text-slate-600">·</span>
                        <span className="truncate max-w-[200px] text-slate-500">
                          /{c.reel_shortcode}/
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-4 tabular-nums">
                      <div className="font-semibold text-white">
                        {formatCompactNumber(c.simulated_views)}
                        <span className="ml-1.5 text-[10px] font-medium uppercase text-violet-300">
                          sim
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        of {formatCompactNumber(c.target_views)}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums mb-1.5">
                        <span>{c.progress_percent.toFixed(1)}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(100, c.progress_percent)}%`,
                            background:
                              c.status === "completed"
                                ? "linear-gradient(90deg, #10b981, #34d399)"
                                : c.status === "failed"
                                  ? "linear-gradient(90deg, #f43f5e, #fb7185)"
                                  : c.status === "cancelled"
                                    ? "linear-gradient(90deg, #f59e0b, #fbbf24)"
                                    : "linear-gradient(90deg, #7c3aed, #38bdf8)",
                          }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-400">
                      {formatRelativeTime(c.updated_at)}
                    </td>
                    <td className="px-5 py-4 text-right sm:px-6">
                      <div className="inline-flex items-center gap-2">
                        {(c.status === "running" || c.status === "queued") && (
                          <button
                            onClick={() => void handleQuickCancel(c.id, c.campaign_code)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
                            title="Cancel simulation"
                          >
                            <StopCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        )}
                        <Link
                          href={`/campaigns/${c.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-400/40 hover:text-white"
                        >
                          Inspect
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
