"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, getStoredToken, setStoredToken, WS_BASE_URL } from "@/lib/api";
import type {
  ApiHealth,
  BrowserSession,
  Campaign,
  CampaignEvent,
  DashboardStats,
  SystemTelemetry,
  User,
} from "@/lib/types";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: "info" | "success" | "warning" | "error";
}

interface AppContextValue {
  stats: DashboardStats | null;
  campaigns: Campaign[];
  sessions: BrowserSession[];
  telemetry: SystemTelemetry | null;
  health: ApiHealth | null;
  user: User | null;
  wsStatus: "connecting" | "connected" | "disconnected";
  apiError: string | null;
  isLoading: boolean;
  refreshAll: () => Promise<void>;
  upsertCampaign: (campaign: Campaign) => void;
  removeCampaign: (id: string) => void;
  setSessions: React.Dispatch<React.SetStateAction<BrowserSession[]>>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, fullName: string, password: string) => Promise<void>;
  logout: () => void;
  pushToast: (toast: Omit<ToastItem, "id">) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [sessions, setSessions] = useState<BrowserSession[]>([]);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [wsStatus, setWsStatus] = useState<"connecting" | "connected" | "disconnected">(
    "connecting"
  );
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushToast = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const upsertCampaign = useCallback((campaign: Campaign) => {
    setCampaigns((prev) => {
      const idx = prev.findIndex((c) => c.id === campaign.id);
      if (idx === -1) return [campaign, ...prev];
      const next = [...prev];
      next[idx] = campaign;
      return next;
    });
  }, []);

  const removeCampaign = useCallback((id: string) => {
    setCampaigns((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [h, s, c, b, t] = await Promise.all([
        api.health(),
        api.dashboardStats(),
        api.listCampaigns(),
        api.listBrowserSessions(),
        api.browserTelemetry(),
      ]);
      setHealth(h);
      setStats(s);
      setCampaigns(c);
      setSessions(b);
      setTelemetry(t);
      setApiError(null);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Unable to reach InstaReach X backend API."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Hydrate authenticated user if token exists
  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    api
      .me()
      .then((u) => setUser(u))
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      });
  }, []);

  // Initial REST hydration
  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Live WebSocket stream with automatic reconnect
  useEffect(() => {
    let active = true;

    const connect = () => {
      if (!active) return;
      setWsStatus("connecting");
      try {
        const ws = new WebSocket(`${WS_BASE_URL}/ws/live`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          setWsStatus("connected");
          setApiError(null);
        };

        ws.onmessage = (evt) => {
          if (!active) return;
          try {
            const msg = JSON.parse(evt.data) as {
              event: string;
              data: Record<string, unknown>;
            };
            switch (msg.event) {
              case "initial_snapshot": {
                const payload = msg.data as {
                  stats?: DashboardStats;
                  campaigns?: Campaign[];
                  sessions?: BrowserSession[];
                  telemetry?: SystemTelemetry;
                };
                if (payload.stats) setStats(payload.stats);
                if (payload.campaigns) setCampaigns(payload.campaigns);
                if (payload.sessions) setSessions(payload.sessions);
                if (payload.telemetry) setTelemetry(payload.telemetry);
                setIsLoading(false);
                break;
              }
              case "dashboard_stats": {
                setStats(msg.data as unknown as DashboardStats);
                break;
              }
              case "campaign_created":
              case "campaign_updated": {
                const payload = msg.data as {
                  campaign?: Campaign;
                  event?: CampaignEvent | null;
                };
                if (payload.campaign) upsertCampaign(payload.campaign);
                if (payload.event) {
                  setStats((prev) => {
                    if (!prev) return prev;
                    const exists = prev.recent_events.some(
                      (e) => e.id === payload.event!.id
                    );
                    if (exists) return prev;
                    return {
                      ...prev,
                      recent_events: [payload.event!, ...prev.recent_events].slice(0, 15),
                    };
                  });
                }
                break;
              }
              case "browser_telemetry": {
                const payload = msg.data as {
                  sessions?: BrowserSession[];
                  telemetry?: SystemTelemetry;
                };
                if (payload.sessions) setSessions(payload.sessions);
                if (payload.telemetry) setTelemetry(payload.telemetry);
                break;
              }
              default:
                break;
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          if (!active) return;
          setWsStatus("disconnected");
          reconnectTimer.current = setTimeout(connect, 3000);
        };

        ws.onerror = () => {
          if (!active) return;
          setWsStatus("disconnected");
          ws.close();
        };
      } catch {
        setWsStatus("disconnected");
        reconnectTimer.current = setTimeout(connect, 3000);
      }
    };

    connect();

    const pingInterval = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send("ping");
      }
    }, 25000);

    return () => {
      active = false;
      clearInterval(pingInterval);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [upsertCampaign]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      setStoredToken(res.access_token);
      setUser(res.user);
      pushToast({
        title: "Signed in",
        description: `Welcome back, ${res.user.full_name}`,
        tone: "success",
      });
    },
    [pushToast]
  );

  const register = useCallback(
    async (email: string, fullName: string, password: string) => {
      const res = await api.register(email, fullName, password);
      setStoredToken(res.access_token);
      setUser(res.user);
      pushToast({
        title: "Account created",
        description: `Signed in as ${res.user.email}`,
        tone: "success",
      });
    },
    [pushToast]
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    pushToast({ title: "Signed out", tone: "info" });
  }, [pushToast]);

  return (
    <AppContext.Provider
      value={{
        stats,
        campaigns,
        sessions,
        telemetry,
        health,
        user,
        wsStatus,
        apiError,
        isLoading,
        refreshAll,
        upsertCampaign,
        removeCampaign,
        setSessions,
        login,
        register,
        logout,
        pushToast,
      }}
    >
      {children}

      {/* Floating toast stack */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto glass-card rounded-2xl border px-4 py-3 text-sm shadow-2xl"
            style={{
              borderColor:
                t.tone === "success"
                  ? "rgba(34, 197, 94, 0.35)"
                  : t.tone === "error"
                    ? "rgba(239, 68, 68, 0.35)"
                    : t.tone === "warning"
                      ? "rgba(245, 158, 11, 0.35)"
                      : "rgba(139, 92, 246, 0.35)",
            }}
          >
            <div className="font-semibold text-white">{t.title}</div>
            {t.description && (
              <div className="mt-0.5 text-xs text-slate-300">{t.description}</div>
            )}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProviders");
  return ctx;
}
