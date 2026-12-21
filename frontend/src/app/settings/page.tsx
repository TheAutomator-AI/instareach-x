"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useApp } from "@/components/Providers";
import { getStoredApiKey, setStoredApiKey } from "@/lib/api";

export default function SettingsPage() {
  const { health, user, login, register, logout, pushToast } = useApp();

  const [apiKeyInput, setApiKeyInput] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    setApiKeyInput(getStoredApiKey());
  }, []);

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    setStoredApiKey(apiKeyInput.trim());
    pushToast({
      title: apiKeyInput.trim() ? "API Key saved locally" : "API Key cleared",
      description: "Attached via X-API-Key header on protected requests.",
      tone: "success",
    });
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === "login") {
        await login(email, password);
      } else {
        await register(email, fullName, password);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Security & <span className="text-gradient">Workspace Config</span>
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Inspect Supabase PostgreSQL readiness, manage InstaReach X session authentication, and
          configure client API key protection.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Account Auth (InstaReach X ONLY) */}
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-violet-400" />
              <h2 className="text-base font-semibold text-white">Operator Authentication</h2>
            </div>
            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
              JWT + bcrypt
            </span>
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            Sign into your <strong className="text-white">InstaReach X</strong> workspace account.
            Never enter Instagram passwords — InstaReach X never requests or stores them.
          </p>

          {user ? (
            <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.06] p-5 space-y-3">
              <div className="text-sm font-semibold text-white">{user.full_name}</div>
              <div className="font-mono text-xs text-slate-300">{user.email}</div>
              <div className="inline-flex rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-violet-200">
                Role: {user.role}
              </div>
              <div>
                <button
                  onClick={logout}
                  className="mt-2 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAuthMode("login")}
                  className={
                    authMode === "login"
                      ? "flex-1 rounded-xl border border-violet-400/40 bg-violet-500/20 py-2 text-xs font-semibold text-white"
                      : "flex-1 rounded-xl border border-white/10 bg-white/[0.03] py-2 text-xs font-medium text-slate-400"
                  }
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode("register")}
                  className={
                    authMode === "register"
                      ? "flex-1 rounded-xl border border-violet-400/40 bg-violet-500/20 py-2 text-xs font-semibold text-white"
                      : "flex-1 rounded-xl border border-white/10 bg-white/[0.03] py-2 text-xs font-medium text-slate-400"
                  }
                >
                  Create Account
                </button>
              </div>

              {authMode === "register" && (
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Full Name</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-400/60"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs text-slate-300">Workspace Email</label>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operator@yourdomain.com"
                  className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-400/60"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  InstaReach X Password
                </label>
                <input
                  required
                  type="password"
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    authMode === "register"
                      ? "Min 12 chars, upper/lower/number/symbol"
                      : "Enter your workspace password"
                  }
                  className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-400/60"
                />
                {authMode === "register" && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Use a unique password (12+ characters with uppercase, lowercase, number, and
                    special character).
                  </p>
                )}
              </div>

              {authError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                  {authError}
                </div>
              )}

              <button
                disabled={authBusy}
                type="submit"
                className="gradient-btn w-full rounded-xl py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {authBusy
                  ? "Authenticating..."
                  : authMode === "login"
                    ? "Sign In to Workspace"
                    : "Create Workspace Account"}
              </button>
            </form>
          )}
        </div>

        {/* Database & API Key */}
        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-sky-400" />
              <h2 className="text-base font-semibold text-white">Database Connection</h2>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-white/[0.07] bg-black/40 p-3.5">
                <div className="text-slate-500">Active Engine</div>
                <div className="mt-1 font-mono font-semibold text-sky-300">
                  {health?.database_mode === "supabase_postgres"
                    ? "Supabase PostgreSQL"
                    : "Local SQLite"}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-black/40 p-3.5">
                <div className="text-slate-500">Schema Tables</div>
                <div className="mt-1 font-mono font-semibold text-white">4 / 4 Ready</div>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Production schema lives in <code className="text-violet-300">supabase/schema.sql</code>{" "}
              (<code className="text-slate-300">users</code>,{" "}
              <code className="text-slate-300">campaigns</code>,{" "}
              <code className="text-slate-300">campaign_events</code>,{" "}
              <code className="text-slate-300">browser_sessions</code>). Set{" "}
              <code className="text-slate-300">SUPABASE_URL</code> and{" "}
              <code className="text-slate-300">SUPABASE_SERVICE_ROLE_KEY</code> on the backend to
              switch automatically to Supabase PostgreSQL.
            </p>
          </div>

          <form onSubmit={handleSaveApiKey} className="glass-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-violet-400" />
                <h2 className="text-base font-semibold text-white">Optional API Key Header</h2>
              </div>
              <span className="text-[11px] font-medium text-slate-400">
                {health?.api_key_required ? "Required" : "Optional (dev)"}
              </span>
            </div>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Paste INSTAREACH_API_KEY (stored in browser only)"
              className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-400/60"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl border border-violet-400/35 bg-violet-500/20 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500/30"
            >
              <Lock className="h-3.5 w-3.5" />
              Save X-API-Key
            </button>
          </form>
        </div>
      </div>

      {/* Security Checklist */}
      <div className="glass-card rounded-2xl p-6">
        <div className="mb-4 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <h2 className="text-base font-semibold text-white">Security & Compliance Posture</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {[
            "Strict HTTPS Instagram Reel URL regex validation",
            "Never stores or requests Instagram passwords",
            "Playwright hard-locked to localhost / 127.0.0.1",
            "External outbound browser requests aborted at runtime",
            "SlowAPI rate limiting on auth, campaign & browser routes",
            "API key header + bcrypt/JWT authentication support",
          ].map((item) => (
            <div
              key={item}
              className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-slate-300"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
