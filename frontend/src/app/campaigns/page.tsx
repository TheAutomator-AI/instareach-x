"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Download,
  Plus,
  RotateCcw,
  Search,
  StopCircle,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/Providers";
import { SimulatedTag, StatusBadge } from "@/components/StatusBadge";
import { api } from "@/lib/api";
import {
  cn,
  formatCompactNumber,
  formatNumber,
  formatRelativeTime,
} from "@/lib/utils";

const FILTERS = ["all", "running", "queued", "completed", "cancelled", "failed"] as const;

export default function CampaignsPage() {
  const { campaigns, upsertCampaign, removeCampaign, pushToast } = useApp();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (filter !== "all" && c.status !== filter) return false;
      if (!q) return true;
      return (
        c.campaign_code.toLowerCase().includes(q) ||
        (c.title || "").toLowerCase().includes(q) ||
        c.reel_shortcode.toLowerCase().includes(q) ||
        c.reel_url.toLowerCase().includes(q)
      );
    });
  }, [campaigns, filter, query]);

  const handleCancel = async (id: string, code: string) => {
    setBusyId(id);
    try {
      const updated = await api.cancelCampaign(id);
      upsertCampaign(updated);
      pushToast({ title: `Cancelled ${code}`, tone: "warning" });
    } catch (err) {
      pushToast({
        title: "Error",
        description: err instanceof Error ? err.message : "Cancel failed.",
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestart = async (id: string, code: string) => {
    setBusyId(id);
    try {
      const updated = await api.restartCampaign(id);
      upsertCampaign(updated);
      pushToast({
        title: `Restarted ${code}`,
        description: "Re-queued for local simulation.",
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Error",
        description: err instanceof Error ? err.message : "Restart failed.",
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string, code: string) => {
    setBusyId(id);
    try {
      await api.deleteCampaign(id);
      removeCampaign(id);
      pushToast({ title: `Deleted ${code}`, tone: "info" });
    } catch (err) {
      pushToast({
        title: "Error",
        description: err instanceof Error ? err.message : "Delete failed.",
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = () => {
    const header = [
      "campaign_code",
      "title",
      "reel_url",
      "status",
      "simulated_views",
      "target_views",
      "progress_percent",
      "is_simulated",
      "created_at",
    ];
    const rows = filtered.map((c) =>
      [
        c.campaign_code,
        `"${(c.title || "").replace(/"/g, '""')}"`,
        c.reel_url,
        c.status,
        c.simulated_views,
        c.target_views,
        c.progress_percent,
        c.is_simulated,
        c.created_at,
      ].join(",")
    );
    const blob = new Blob([[header.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "instareach-x-simulated-campaigns.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <SimulatedTag />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Campaigns Directory
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Filter, inspect, cancel, restart, or export simulated Reel campaigns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-violet-400/35"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <Link
            href="/campaigns/new"
            className="gradient-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            New Campaign
          </Link>
        </div>
      </div>

      {/* Controls */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition",
                filter === f
                  ? "bg-violet-500/25 text-white border border-violet-400/40"
                  : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-200 border border-transparent"
              )}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID, label, shortcode..."
            className="w-full rounded-xl border border-white/10 bg-black/50 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-400/50"
          />
        </div>
      </div>

      {/* Table */}
      <div className="glass-card overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.06] bg-white/[0.02] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Campaign ID & Label</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Simulated Views</th>
                <th className="px-4 py-3.5">Target Views</th>
                <th className="px-4 py-3.5 w-44">Progress</th>
                <th className="px-4 py-3.5">Created</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-500">
                    No matching campaigns found.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="transition hover:bg-white/[0.025]">
                    <td className="px-5 py-4">
                      <Link
                        href={`/campaigns/${c.id}`}
                        className="font-semibold text-white hover:text-violet-300"
                      >
                        {c.title || c.reel_shortcode}
                      </Link>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                        {c.campaign_code}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-4 font-mono text-xs font-semibold text-violet-200 tabular-nums">
                      {formatNumber(c.simulated_views)}
                    </td>
                    <td className="px-4 py-4 font-mono text-xs text-slate-300 tabular-nums">
                      {formatCompactNumber(c.target_views)}
                    </td>
                    <td className="px-4 py-4">
                      <div className="mb-1 text-[11px] text-slate-300 tabular-nums">
                        {c.progress_percent.toFixed(1)}%
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400 transition-all duration-500"
                          style={{ width: `${Math.min(100, c.progress_percent)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-400">
                      {formatRelativeTime(c.created_at)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {(c.status === "running" || c.status === "queued") && (
                          <button
                            disabled={busyId === c.id}
                            onClick={() => void handleCancel(c.id, c.campaign_code)}
                            className="rounded-lg border border-amber-400/25 bg-amber-500/10 p-1.5 text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                            title="Cancel campaign"
                          >
                            <StopCircle className="h-4 w-4" />
                          </button>
                        )}
                        {(c.status === "completed" ||
                          c.status === "cancelled" ||
                          c.status === "failed") && (
                          <button
                            disabled={busyId === c.id}
                            onClick={() => void handleRestart(c.id, c.campaign_code)}
                            className="rounded-lg border border-sky-400/25 bg-sky-500/10 p-1.5 text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                            title="Restart simulation"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          disabled={busyId === c.id}
                          onClick={() => void handleDelete(c.id, c.campaign_code)}
                          className="rounded-lg border border-rose-400/20 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                          title="Delete campaign"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                        <Link
                          href={`/campaigns/${c.id}`}
                          className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-400/40"
                        >
                          Details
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
