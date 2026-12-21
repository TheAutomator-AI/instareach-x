"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { SimulatedTag } from "./StatusBadge";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: LucideIcon;
  accent?: "purple" | "blue" | "emerald" | "rose" | "amber";
  simulated?: boolean;
  delay?: number;
}

const ACCENT_MAP = {
  purple: "from-violet-500/20 to-fuchsia-500/10 text-violet-300 border-violet-400/25",
  blue: "from-blue-500/20 to-cyan-500/10 text-sky-300 border-sky-400/25",
  emerald: "from-emerald-500/20 to-teal-500/10 text-emerald-300 border-emerald-400/25",
  rose: "from-rose-500/20 to-pink-500/10 text-rose-300 border-rose-400/25",
  amber: "from-amber-500/20 to-orange-500/10 text-amber-300 border-amber-400/25",
};

export function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = "purple",
  simulated = false,
  delay = 0,
}: KpiCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: "easeOut" }}
      className="glass-card glass-card-hover rounded-2xl p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {title}
            </span>
            {simulated && <SimulatedTag className="shrink-0" />}
          </div>
          <div className="mt-2.5 text-2xl font-semibold tracking-tight text-white tabular-nums sm:text-[28px]">
            {value}
          </div>
          {subtitle && (
            <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
          )}
        </div>
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br",
            ACCENT_MAP[accent]
          )}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </motion.div>
  );
}
