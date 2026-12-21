"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Cpu,
  LayoutDashboard,
  ListChecks,
  Menu,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "./Providers";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Live Dashboard", icon: LayoutDashboard },
  { href: "/campaigns", label: "Campaigns", icon: ListChecks },
  { href: "/campaigns/new", label: "Create Campaign", icon: Plus },
  { href: "/browser-lab", label: "Browser Lab", icon: Cpu },
  { href: "/settings", label: "Security & Config", icon: SlidersHorizontal },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { wsStatus, apiError, stats, health, user } = useApp();

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/campaigns") {
      return pathname === "/campaigns" || (pathname.startsWith("/campaigns/") && pathname !== "/campaigns/new");
    }
    return pathname === href;
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center justify-between px-5 pt-6 pb-5">
        <Link href="/" className="flex items-center gap-3" onClick={() => setMobileOpen(false)}>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 via-indigo-500 to-sky-500 shadow-lg shadow-violet-600/35">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-[15px] font-bold tracking-tight text-white">
              InstaReach <span className="text-gradient">X</span>
            </div>
            <div className="text-[11px] text-slate-400">Campaign Control OS</div>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all",
                active
                  ? "bg-gradient-to-r from-violet-600/25 via-indigo-600/15 to-transparent text-white shadow-inner"
                  : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
              )}
            >
              {active && (
                <motion.span
                  layoutId="nav-active-bar"
                  className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-gradient-to-b from-violet-400 to-sky-400"
                />
              )}
              <Icon
                className={cn(
                  "h-4 w-4 transition-colors",
                  active ? "text-violet-300" : "text-slate-500 group-hover:text-slate-200"
                )}
              />
              <span>{item.label}</span>
              {item.href === "/campaigns" && stats && stats.active_campaigns > 0 && (
                <span className="ml-auto rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-300 tabular-nums">
                  {stats.active_campaigns}
                </span>
              )}
              {item.href === "/browser-lab" && stats && stats.active_browser_sessions > 0 && (
                <span className="ml-auto rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 tabular-nums">
                  {stats.active_browser_sessions}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Sandbox Compliance Panel */}
      <div className="p-4">
        <div className="rounded-2xl border border-violet-400/20 bg-violet-500/[0.07] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-violet-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Local Sandbox Only
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            All metrics are <span className="font-semibold text-violet-200">simulated</span>. Playwright browser tests are strictly locked to localhost.
          </p>
          <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-400">
            <span>DB Engine</span>
            <span className="font-mono text-sky-300">
              {health?.database_mode === "supabase_postgres"
                ? "Supabase PG"
                : "Local SQLite"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col border-r border-white/[0.07] bg-black/55 backdrop-blur-2xl z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm lg:hidden"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="fixed inset-y-0 left-0 z-50 w-64 border-r border-white/10 bg-[#07070f]/95 backdrop-blur-2xl lg:hidden"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#04040a]/75 backdrop-blur-2xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5 hover:text-white lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-400">
                  Smart Instagram Campaign Management
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
              {/* WS status pill */}
              <div
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                  wsStatus === "connected"
                    ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                    : wsStatus === "connecting"
                      ? "border-amber-400/30 bg-amber-500/10 text-amber-300"
                      : "border-rose-400/30 bg-rose-500/10 text-rose-300"
                )}
              >
                {wsStatus === "connected" ? (
                  <Wifi className="h-3.5 w-3.5" />
                ) : wsStatus === "connecting" ? (
                  <Activity className="h-3.5 w-3.5 animate-pulse" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {wsStatus === "connected"
                    ? "Live WS"
                    : wsStatus === "connecting"
                      ? "Connecting"
                      : "Offline"}
                </span>
              </div>

              {user && (
                <Link
                  href="/settings"
                  className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-200 hover:border-violet-400/35 sm:flex"
                >
                  <span className="h-2 w-2 rounded-full bg-violet-400" />
                  <span className="max-w-[110px] truncate">{user.full_name}</span>
                </Link>
              )}

              <Link
                href="/campaigns/new"
                id="header-new-campaign-btn"
                className="gradient-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">New Campaign</span>
                <span className="sm:hidden">New</span>
              </Link>
            </div>
          </div>

          {apiError && (
            <div className="border-t border-rose-500/30 bg-rose-950/50 px-4 py-2 text-center text-xs text-rose-200">
              Backend notice: {apiError}. Ensure FastAPI is running on port 8000.
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
