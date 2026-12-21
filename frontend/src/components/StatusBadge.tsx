"use client";

import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  queued: {
    bg: "bg-slate-500/15 border-slate-400/25",
    text: "text-slate-200",
    dot: "bg-slate-300",
    label: "Queued",
  },
  running: {
    bg: "bg-blue-500/15 border-blue-400/30",
    text: "text-sky-300",
    dot: "bg-sky-400 animate-pulse",
    label: "Running",
  },
  completed: {
    bg: "bg-emerald-500/15 border-emerald-400/30",
    text: "text-emerald-300",
    dot: "bg-emerald-400",
    label: "Completed",
  },
  cancelled: {
    bg: "bg-amber-500/15 border-amber-400/30",
    text: "text-amber-300",
    dot: "bg-amber-400",
    label: "Cancelled",
  },
  failed: {
    bg: "bg-rose-500/15 border-rose-400/30",
    text: "text-rose-300",
    dot: "bg-rose-400",
    label: "Failed",
  },
  healthy: {
    bg: "bg-emerald-500/15 border-emerald-400/30",
    text: "text-emerald-300",
    dot: "bg-emerald-400 animate-pulse",
    label: "Healthy",
  },
  degraded: {
    bg: "bg-amber-500/15 border-amber-400/30",
    text: "text-amber-300",
    dot: "bg-amber-400",
    label: "Degraded",
  },
  unhealthy: {
    bg: "bg-rose-500/15 border-rose-400/30",
    text: "text-rose-300",
    dot: "bg-rose-400",
    label: "Unhealthy",
  },
  starting: {
    bg: "bg-violet-500/15 border-violet-400/30",
    text: "text-violet-300",
    dot: "bg-violet-400 animate-pulse",
    label: "Starting",
  },
  stopped: {
    bg: "bg-zinc-500/15 border-zinc-500/25",
    text: "text-zinc-400",
    dot: "bg-zinc-500",
    label: "Stopped",
  },
  offline: {
    bg: "bg-zinc-500/15 border-zinc-500/25",
    text: "text-zinc-400",
    dot: "bg-zinc-500",
    label: "Offline",
  },
  error: {
    bg: "bg-rose-500/15 border-rose-400/30",
    text: "text-rose-300",
    dot: "bg-rose-400",
    label: "Error",
  },
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const style = STATUS_STYLES[status.toLowerCase()] || {
    bg: "bg-slate-500/15 border-slate-400/25",
    text: "text-slate-300",
    dot: "bg-slate-400",
    label: status,
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        style.bg,
        style.text,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
      {style.label}
    </span>
  );
}

export function SimulatedTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border border-violet-400/30 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-200",
        className
      )}
      title="Metrics are simulated locally for testing — no artificial Instagram engagement is generated."
    >
      Simulated
    </span>
  );
}
