import type {
  ApiHealth,
  BrowserSession,
  Campaign,
  CampaignDetail,
  DashboardStats,
  SystemTelemetry,
  User,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

export const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_URL?.replace(/\/$/, "") ||
  API_BASE_URL.replace(/^http/, "ws");

const TOKEN_KEY = "irx_access_token";
const API_KEY_STORAGE = "irx_api_key";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

export function getStoredApiKey(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(API_KEY_STORAGE) || "";
}

export function setStoredApiKey(key: string): void {
  if (typeof window === "undefined") return;
  if (key) window.localStorage.setItem(API_KEY_STORAGE, key);
  else window.localStorage.removeItem(API_KEY_STORAGE);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const apiKey = getStoredApiKey();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (apiKey) headers["X-API-Key"] = apiKey;

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") detail = body.detail;
      else if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
        detail = body.detail[0].msg;
      }
    } catch {
      // ignore json parse errors
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<ApiHealth>("/api/health"),

  // Auth (InstaReach X accounts only)
  login: (email: string, password: string) =>
    request<{ access_token: string; token_type: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  register: (email: string, full_name: string, password: string) =>
    request<{ access_token: string; token_type: string; user: User }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, full_name, password }),
    }),
  me: () => request<User>("/api/auth/me"),

  // Dashboard
  dashboardStats: () => request<DashboardStats>("/api/dashboard/stats"),

  // Campaigns
  listCampaigns: (status?: string) => {
    const q = status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
    return request<Campaign[]>(`/api/campaigns${q}`);
  },
  getCampaign: (id: string) => request<CampaignDetail>(`/api/campaigns/${encodeURIComponent(id)}`),
  createCampaign: (payload: { reel_url: string; target_views: number; title?: string }) =>
    request<Campaign>("/api/campaigns", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  cancelCampaign: (id: string) =>
    request<Campaign>(`/api/campaigns/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
    }),
  restartCampaign: (id: string) =>
    request<Campaign>(`/api/campaigns/${encodeURIComponent(id)}/restart`, {
      method: "POST",
    }),
  deleteCampaign: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/campaigns/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Browser Orchestration Lab (Localhost sandbox only)
  listBrowserSessions: () => request<BrowserSession[]>("/api/browser-lab/sessions"),
  browserTelemetry: () => request<SystemTelemetry>("/api/browser-lab/telemetry"),
  launchBrowsers: (count: number, label_prefix: string) =>
    request<BrowserSession[]>("/api/browser-lab/launch", {
      method: "POST",
      body: JSON.stringify({ count, label_prefix }),
    }),
  stopBrowser: (id: string) =>
    request<BrowserSession>(`/api/browser-lab/${encodeURIComponent(id)}/stop`, {
      method: "POST",
    }),
  reloadBrowser: (id: string) =>
    request<BrowserSession>(`/api/browser-lab/${encodeURIComponent(id)}/reload`, {
      method: "POST",
    }),
  stopAllBrowsers: () =>
    request<{ stopped_count: number }>("/api/browser-lab/stop-all", {
      method: "POST",
    }),
};
