export type CampaignStatus =
  | "queued"
  | "running"
  | "completed"
  | "cancelled"
  | "failed";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  created_at: string;
}

export interface Campaign {
  id: string;
  campaign_code: string;
  user_id?: string | null;
  reel_url: string;
  reel_shortcode: string;
  title?: string | null;
  target_views: number;
  simulated_views: number;
  progress_percent: number;
  status: CampaignStatus;
  is_simulated: boolean;
  error_message?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CampaignEvent {
  id: string;
  campaign_id: string;
  event_type: string;
  severity: "info" | "success" | "warning" | "error" | string;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CampaignDetail {
  campaign: Campaign;
  events: CampaignEvent[];
}

export interface BrowserSession {
  id: string;
  session_code: string;
  instance_name: string;
  engine: string;
  target_url: string;
  status: string;
  health_status: string;
  pid?: number | null;
  cpu_percent: number;
  memory_mb: number;
  page_loads: number;
  latency_ms: number;
  is_local_only: boolean;
  error_message?: string | null;
  started_at: string;
  last_heartbeat: string;
  stopped_at?: string | null;
}

export interface SystemTelemetry {
  host_cpu_percent: number;
  host_memory_percent: number;
  host_memory_used_mb: number;
  host_memory_total_mb: number;
  active_instances: number;
  max_instances: number;
  total_instance_cpu: number;
  total_instance_memory_mb: number;
}

export interface TimeseriesPoint {
  time: string;
  simulated_views: number;
  target_views: number;
  active_campaigns: number;
}

export interface DashboardStats {
  total_campaigns: number;
  active_campaigns: number;
  queued_campaigns: number;
  completed_campaigns: number;
  cancelled_campaigns: number;
  failed_campaigns: number;
  total_target_views: number;
  total_simulated_views: number;
  average_progress_percent: number;
  active_browser_sessions: number;
  database_mode: string;
  is_simulated: boolean;
  recent_events: CampaignEvent[];
  timeseries: TimeseriesPoint[];
}

export interface ApiHealth {
  status: string;
  database_mode: string;
  supabase_configured: boolean;
  active_browser_sessions?: number;
  active_browser_instances?: number;
  ws_clients: number;
  api_key_required: boolean;
  max_browser_instances: number;
  timestamp: string;
}
