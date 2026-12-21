"use client";

import Link from "next/link";
import { ArrowLeft, CheckCircle2, Lock, Radar, ShieldCheck } from "lucide-react";
import { CampaignForm } from "@/components/CampaignForm";

export default function NewCampaignPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/campaigns"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to campaigns
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Create New <span className="text-gradient">Campaign</span>
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Validate an Instagram Reel URL, configure target simulated views (10,000 – 10,000,000),
            and launch a real-time simulation.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <CampaignForm />
        </div>

        <aside className="space-y-4">
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <CheckCircle2 className="h-4 w-4 text-violet-400" />
              Validation Rules
            </div>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>• HTTPS only: <code className="text-slate-200">instagram.com/reel/...</code></li>
              <li>• Target minimum: <strong className="text-white">10,000</strong> views</li>
              <li>• Target maximum: <strong className="text-white">10,000,000</strong> views</li>
              <li>• Unique <code className="text-violet-300">IRX-YYYY-XXXXXX</code> ID generated server-side</li>
              <li>• Rate limited to protect backend endpoints</li>
            </ul>
          </div>

          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Radar className="h-4 w-4 text-sky-400" />
              Real-Time Telemetry
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Once queued, the FastAPI background simulator advances simulated progress every ~1.5
              seconds and streams live updates to every connected dashboard via WebSocket.
            </p>
          </div>

          <div className="glass-card rounded-2xl border-emerald-400/20 p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Privacy & Ethics Guarantee
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              InstaReach X never requests Instagram credentials, never stores passwords, and never
              automates engagement on live Instagram servers.
            </p>
            <div className="flex items-center gap-1.5 pt-1 text-[11px] text-slate-500">
              <Lock className="h-3 w-3" /> Strict local sandbox architecture
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
