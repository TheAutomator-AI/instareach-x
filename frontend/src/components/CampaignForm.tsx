"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import {
  formatCompactNumber,
  formatNumber,
  MAX_TARGET_VIEWS,
  MIN_TARGET_VIEWS,
  previewCampaignCode,
  validateReelUrl,
} from "@/lib/utils";
import { useApp } from "./Providers";
import { SimulatedTag } from "./StatusBadge";

const PRESET_TARGETS = [10_000, 50_000, 100_000, 500_000, 1_000_000, 5_000_000, 10_000_000];

// Logarithmic slider mapping for smooth control across 10K -> 10M
function sliderToViews(sliderVal: number): number {
  const minLog = Math.log10(MIN_TARGET_VIEWS);
  const maxLog = Math.log10(MAX_TARGET_VIEWS);
  const raw = Math.pow(10, minLog + (sliderVal / 1000) * (maxLog - minLog));
  if (raw >= 1_000_000) return Math.min(MAX_TARGET_VIEWS, Math.round(raw / 50_000) * 50_000);
  if (raw >= 100_000) return Math.round(raw / 10_000) * 10_000;
  return Math.max(MIN_TARGET_VIEWS, Math.round(raw / 1_000) * 1_000);
}

function viewsToSlider(views: number): number {
  const clamped = Math.min(MAX_TARGET_VIEWS, Math.max(MIN_TARGET_VIEWS, views));
  const minLog = Math.log10(MIN_TARGET_VIEWS);
  const maxLog = Math.log10(MAX_TARGET_VIEWS);
  return Math.round(((Math.log10(clamped) - minLog) / (maxLog - minLog)) * 1000);
}

export function CampaignForm() {
  const router = useRouter();
  const { upsertCampaign, pushToast } = useApp();

  const [reelUrl, setReelUrl] = useState("");
  const [title, setTitle] = useState("");
  const [targetViews, setTargetViews] = useState<number>(100_000);
  const [rawTargetInput, setRawTargetInput] = useState<string>("100000");
  const [touchedUrl, setTouchedUrl] = useState(false);
  const [previewId, setPreviewId] = useState("IRX-2026-PREVIEW");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPreviewId(previewCampaignCode());
  }, []);

  const urlCheck = useMemo(() => validateReelUrl(reelUrl), [reelUrl]);
  const targetValid =
    Number.isFinite(targetViews) &&
    targetViews >= MIN_TARGET_VIEWS &&
    targetViews <= MAX_TARGET_VIEWS;

  const canSubmit = urlCheck.valid && targetValid && !submitting;

  const handleSlider = (val: number) => {
    const computed = sliderToViews(val);
    setTargetViews(computed);
    setRawTargetInput(String(computed));
  };

  const handleTargetInput = (val: string) => {
    setRawTargetInput(val.replace(/[^\d]/g, ""));
    const parsed = Number(val.replace(/[^\d]/g, ""));
    if (Number.isFinite(parsed)) {
      setTargetViews(parsed);
    }
  };

  const handlePreset = (amount: number) => {
    setTargetViews(amount);
    setRawTargetInput(String(amount));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouchedUrl(true);
    setError(null);

    if (!urlCheck.valid) {
      setError(urlCheck.error || "Please provide a valid Instagram Reel URL.");
      return;
    }
    if (!targetValid) {
      setError("Target views must be between 10,000 and 10,000,000.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createCampaign({
        reel_url: reelUrl.trim(),
        target_views: Math.round(targetViews),
        title: title.trim() || undefined,
      });
      upsertCampaign(created);
      pushToast({
        title: `Campaign ${created.campaign_code} started`,
        description: `Queued ${formatNumber(created.target_views)} simulated views.`,
        tone: "success",
      });
      router.push(`/campaigns/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create campaign.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.form
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      onSubmit={handleSubmit}
      className="glass-card rounded-3xl p-6 sm:p-8 space-y-7"
    >
      {/* Header row with preview Campaign ID */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-white">Campaign Configuration</h2>
            <SimulatedTag />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Campaign ID is securely generated server-side on submission.
          </p>
        </div>
        <div className="rounded-xl border border-violet-400/25 bg-violet-500/10 px-3.5 py-2 text-right">
          <div className="text-[10px] uppercase tracking-wider text-violet-300">
            Campaign ID Format
          </div>
          <div className="font-mono text-xs font-semibold text-white">{previewId}</div>
        </div>
      </div>

      {/* Campaign Title (optional) */}
      <div>
        <label
          htmlFor="campaign-title"
          className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-300"
        >
          Campaign Label <span className="font-normal normal-case text-slate-500">(optional)</span>
        </label>
        <input
          id="campaign-title"
          type="text"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Summer Launch Reel — Variant A"
          className="w-full rounded-xl border border-white/10 bg-black/50 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/20"
        />
      </div>

      {/* Instagram Reel URL */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <label
            htmlFor="reel-url"
            className="text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            Instagram Reel URL <span className="text-rose-400">*</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setReelUrl("https://www.instagram.com/reel/Cx9LaunchDemo26/");
              setTouchedUrl(true);
            }}
            className="text-xs font-medium text-sky-400 hover:text-sky-300"
          >
            Use sample URL
          </button>
        </div>

        <div className="relative">
          <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="reel-url"
            type="url"
            required
            value={reelUrl}
            onChange={(e) => {
              setReelUrl(e.target.value);
              if (!touchedUrl && e.target.value.length > 10) setTouchedUrl(true);
            }}
            onBlur={() => setTouchedUrl(true)}
            placeholder="https://www.instagram.com/reel/SHORTCODE/"
            className="w-full rounded-xl border border-white/10 bg-black/50 py-3 pl-10 pr-11 text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/20"
          />
          {touchedUrl && reelUrl.length > 0 && (
            <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
              {urlCheck.valid ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-400" />
              )}
            </div>
          )}
        </div>

        {touchedUrl && !urlCheck.valid && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-rose-300">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {urlCheck.error}
          </p>
        )}
        {urlCheck.valid && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            Valid Reel URL detected — shortcode:{" "}
            <span className="font-mono font-semibold text-white">{urlCheck.shortcode}</span>
          </p>
        )}
      </div>

      {/* Target Views (10,000 - 10,000,000) */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <label
              htmlFor="target-views-input"
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              <Target className="h-4 w-4 text-violet-300" />
              Target Simulated Views
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Range: {formatNumber(MIN_TARGET_VIEWS)} min — {formatNumber(MAX_TARGET_VIEWS)} max
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="target-views-input"
              type="text"
              inputMode="numeric"
              value={rawTargetInput}
              onChange={(e) => handleTargetInput(e.target.value)}
              className="w-36 rounded-xl border border-violet-400/30 bg-black/60 px-3 py-2 text-right font-mono text-sm font-semibold text-white outline-none focus:border-violet-400"
            />
            <span className="rounded-lg bg-violet-500/15 px-2.5 py-2 text-xs font-semibold text-violet-200 tabular-nums">
              {targetValid ? formatCompactNumber(targetViews) : "Invalid"}
            </span>
          </div>
        </div>

        <div>
          <input
            aria-label="Target simulated views slider"
            type="range"
            min={0}
            max={1000}
            value={viewsToSlider(targetViews || MIN_TARGET_VIEWS)}
            onChange={(e) => handleSlider(Number(e.target.value))}
            className="irx-slider w-full"
          />
          <div className="mt-2 flex justify-between font-mono text-[11px] text-slate-500">
            <span>10K</span>
            <span>100K</span>
            <span>1M</span>
            <span>10M</span>
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap gap-2">
          {PRESET_TARGETS.map((preset) => {
            const active = targetViews === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => handlePreset(preset)}
                className={
                  active
                    ? "rounded-lg border border-violet-400/50 bg-violet-500/25 px-3 py-1.5 text-xs font-semibold text-white"
                    : "rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-violet-400/35 hover:text-white"
                }
              >
                {formatCompactNumber(preset)}
              </button>
            );
          })}
        </div>

        {!targetValid && (
          <p className="text-xs text-rose-300">
            Target views must be between 10,000 and 10,000,000.
          </p>
        )}
      </div>

      {/* Safety Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4 text-xs leading-relaxed text-slate-300">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div>
          <span className="font-semibold text-emerald-200">Simulation & Compliance Mode:</span>{" "}
          Starting a campaign runs a local telemetry simulation only. InstaReach X never stores
          Instagram passwords and never sends automated views or artificial engagement to Instagram.
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Submit */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Sparkles className="h-4 w-4 text-violet-400" />
          Real-time updates stream immediately over WebSocket.
        </div>
        <button
          id="start-campaign-btn"
          type="submit"
          disabled={!canSubmit}
          className="gradient-btn inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Starting Simulation...
            </>
          ) : (
            <>
              <Rocket className="h-4 w-4" />
              Start Campaign
            </>
          )}
        </button>
      </div>
    </motion.form>
  );
}
