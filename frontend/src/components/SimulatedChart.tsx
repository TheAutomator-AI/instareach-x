"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TimeseriesPoint } from "@/lib/types";
import { formatCompactNumber, formatNumber } from "@/lib/utils";
import { SimulatedTag } from "./StatusBadge";

export function SimulatedChart({ data }: { data: TimeseriesPoint[] }) {
  return (
    <div className="glass-card rounded-2xl p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-white">
              Simulated Progress Stream
            </h2>
            <SimulatedTag />
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Cumulative simulated views against aggregate campaign targets (WebSocket live).
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-300">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-violet-400" />
            Simulated Views
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            Target Ceiling
          </span>
        </div>
      </div>

      <div className="h-[260px] w-full">
        {data.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-white/10 text-sm text-slate-500">
            Waiting for live telemetry frames...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="simGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.48} />
                  <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="tgtGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="time"
                stroke="#64748b"
                tick={{ fill: "#94a3b8", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="#64748b"
                tick={{ fill: "#94a3b8", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => formatCompactNumber(Number(v))}
                width={56}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgba(10, 10, 22, 0.94)",
                  borderColor: "rgba(139, 92, 246, 0.35)",
                  borderRadius: "14px",
                  boxShadow: "0 20px 50px rgba(0,0,0,0.7)",
                  fontSize: "12px",
                  color: "#f8fafc",
                }}
                formatter={(value, name) => [
                  formatNumber(Number(value ?? 0)),
                  name === "simulated_views"
                    ? "Simulated Views"
                    : "Total Target Views",
                ]}
              />
              <Area
                type="monotone"
                dataKey="target_views"
                stroke="#38bdf8"
                strokeWidth={1.75}
                strokeDasharray="5 5"
                fill="url(#tgtGrad)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="simulated_views"
                stroke="#a855f7"
                strokeWidth={2.5}
                fill="url(#simGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
