"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Loader2,
  RotateCcw,
  ShieldCheck,
  StopCircle,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Campaign, CampaignEvent } from "@/lib/types";
import { SimulatedTag, StatusBadge } from "@/components/StatusBadge";
import { useApp } from "@/components/Providers";
import { formatCompactNumber, formatNumber, formatRelativeTime } from "@/lib/utils";

export default function CampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { campaigns, upsertCampaign, removeCampaign, pushToast } = useApp();

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!params?.id) return;
    try {
      const data = await api.getCampaign(params.id);
      setCampaign(data.campaign);
      setEvents(data.events);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Campaign not found.");
    } finally {
      setLoading(false);
    }
  }, [params?.id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // Sync live WebSocket updates from context
  useEffect(() => {
    if (!params?.id) return;
    const live = campaigns.find((c) => c.id === params.id || c.campaign_code === params.id);
    if (live) {
      setCampaign((prev) => {
        if (prev && prev.progress_percent !== live.progress_percent) {
          void api
            .getCampaign(live.id)
            .then((d) => setEvents(d.events))
            .catch(() => {});
        }
        return live;
      });
    }
  }, [campaigns, params?.id]);

  const handleCancel = async () => {
    if (!campaign) return;
    setBusy(true);
    try {
      const updated = await api.cancelCampaign(campaign.id);
      setCampaign(updated);
      upsertCampaign(updated);
      await loadDetail();
      pushToast({ title: `Cancelled ${campaign.campaign_code}`, tone: "warning" });
    } catch (err) {
      pushToast({
        title: "Cancel failed",
        description: err instanceof Error ? err.message : "Could not cancel.",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRestart = async () => {
    if (!campaign) return;
    setBusy(true);
    try {
      const updated = await api.restartCampaign(campaign.id);
      setCampaign(updated);
      upsertCampaign(updated);
      await loadDetail();
      pushToast({ title: `Restarted ${campaign.campaign_code}`, tone: "success" });
    } catch (err) {
      pushToast({
        title: "Restart failed",
        description: err instanceof Error ? err.message : "Could not restart.",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!campaign) return;
    setBusy(true);
    try {
      await api.deleteCampaign(campaign.id);
      removeCampaign(campaign.id);
      pushToast({ title: `Deleted ${campaign.campaign_code}`, tone: "info" });
      router.push("/campaigns");
    } catch (err) {
      pushToast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete.",
        tone: "error",
      });
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-violet-400" />
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="glass-card rounded-2xl p-10 text-center">
        <h1 className="text-xl font-semibold text-white">Campaign Not Found</h1>
        <p className="mt-2 text-sm text-slate-400">{error || "Unable to load campaign."}</p>
        <Link
          href="/campaigns"
          className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white hover:border-violet-400/40"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Campaigns
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/campaigns"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All campaigns
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {campaign.title || campaign.reel_shortcode}
            </h1>
            <StatusBadge status={campaign.status} />
            <SimulatedTag />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="font-mono text-violet-300">{campaign.campaign_code}</span>
            <span>·</span>
            <a
              href={campaign.reel_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sky-400 hover:underline"
            >
              {campaign.reel_url}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(campaign.status === "running" || campaign.status === "queued") && (
            <button
              disabled={busy}
              onClick={() => void handleCancel()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/15 px-4 py-2 text-sm font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
            >
              <StopCircle className="h-4 w-4" />
              Cancel Campaign
            </button>
          )}
          {(campaign.status === "completed" ||
            campaign.status === "cancelled" ||
            campaign.status === "failed") && (
            <button
              disabled={busy}
              onClick={() => void handleRestart()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/15 px-4 py-2 text-sm font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              Restart Simulation
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2 text-sm font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            Delete
          </button>
        </div>
      </div>

      {/* Progress Showcase */}
      <div className="glass-card rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Simulated Progress
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="text-3xl font-bold text-white tabular-nums sm:text-4xl">
                {formatNumber(campaign.simulated_views)}
              </span>
              <span className="text-sm text-slate-400 tabular-nums">
                / {formatNumber(campaign.target_views)} target ({formatCompactNumber(campaign.target_views)})
              </span>
            </div>
          </div>
          <div className="text-3xl font-bold text-gradient tabular-nums sm:text-4xl">
            {campaign.progress_percent.toFixed(1)}%
          </div>
        </div>

        <div className="h-4 w-full overflow-hidden rounded-full bg-white/[0.07] p-0.5">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${Math.min(100, campaign.progress_percent)}%`,
              background:
                campaign.status === "completed"
                  ? "linear-gradient(90deg, #10b981, #34d399)"
                  : campaign.status === "failed"
                    ? "linear-gradient(90deg, #f43f5e, #fb7185)"
                    : campaign.status === "cancelled"
                      ? "linear-gradient(90deg, #f59e0b, #fbbf24)"
                      : "linear-gradient(90deg, #7c3aed, #6366f1, #38bdf8)",
            }}
          />
        </div>

        {campaign.error_message && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
            Error detail: {campaign.error_message}
          </div>
        )}

        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/[0.07] pt-5 sm:grid-cols-4 text-xs">
          <div>
            <div className="text-slate-500">Shortcode</div>
            <div className="mt-1 font-mono font-semibold text-white">{campaign.reel_shortcode}</div>
          </div>
          <div>
            <div className="text-slate-500">Created</div>
            <div className="mt-1 text-slate-200">{formatRelativeTime(campaign.created_at)}</div>
          </div>
          <div>
            <div className="text-slate-500">Started</div>
            <div className="mt-1 text-slate-200">{formatRelativeTime(campaign.started_at)}</div>
          </div>
          <div>
            <div className="text-slate-500">Completed</div>
            <div className="mt-1 text-slate-200">{formatRelativeTime(campaign.completed_at)}</div>
          </div>
        </div>
      </div>

      {/* Compliance & Timeline */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="glass-card rounded-2xl p-5 lg:col-span-2">
          <div className="mb-4 flex items-center gap-2">
            <Clock className="h-4 w-4 text-sky-400" />
            <h2 className="text-base font-semibold text-white">Campaign Event Timeline</h2>
          </div>

          <div className="space-y-3">
            {events.length === 0 ? (
              <p className="text-sm text-slate-500">No events recorded yet.</p>
            ) : (
              events.map((e) => (
                <div
                  key={e.id}
                  className="flex gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5"
                >
                  <div
                    className={
                      e.severity === "success"
                        ? "mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400"
                        : e.severity === "warning"
                          ? "mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400"
                          : e.severity === "error"
                            ? "mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-400"
                            : "mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-violet-400"
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold uppercase tracking-wider text-slate-300">
                        {e.event_type}
                      </span>
                      <span className="text-slate-500">{formatRelativeTime(e.created_at)}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">{e.message}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass-card rounded-2xl border-emerald-400/20 p-5 space-y-3 h-fit">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Simulation Verification
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            This campaign tracks simulated progression inside InstaReach X&apos;s local simulation
            engine. No artificial traffic or automated requests are sent to Instagram.
          </p>
          <div className="rounded-xl bg-black/40 p-3 font-mono text-[11px] text-slate-300">
            is_simulated: <span className="text-emerald-300">true</span>
            <br />
            origin_lock: <span className="text-sky-300">127.0.0.1</span>
          </div>
        </div>
      </div>
    </div>
  );
}
