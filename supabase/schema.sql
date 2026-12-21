-- ============================================================================
-- InstaReach X — Supabase PostgreSQL Production Schema
-- Smart Instagram Campaign Management (Local Testing & Simulation Platform)
-- ============================================================================
-- Run this script in the Supabase SQL Editor to initialize the database.
-- IMPORTANT: InstaReach X NEVER stores Instagram passwords or automates
-- artificial engagement on Instagram. All campaign progress is simulated
-- against locally hosted sandbox pages.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. USERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           TEXT NOT NULL UNIQUE,
    full_name       TEXT NOT NULL,
    password_hash   TEXT NOT NULL,          -- bcrypt hash for InstaReach X app login ONLY (never Instagram passwords)
    role            TEXT NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator', 'viewer')),
    api_key_hash    TEXT,                   -- SHA-256 hash of user-scoped API key
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (email);

-- ----------------------------------------------------------------------------
-- 2. CAMPAIGNS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaigns (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_code     TEXT NOT NULL UNIQUE, -- Human-readable ID, e.g. IRX-2026-A8F3K2
    user_id           UUID REFERENCES public.users(id) ON DELETE SET NULL,
    reel_url          TEXT NOT NULL,
    reel_shortcode    TEXT NOT NULL,
    title             TEXT,
    target_views      BIGINT NOT NULL CHECK (target_views >= 10000 AND target_views <= 10000000),
    simulated_views   BIGINT NOT NULL DEFAULT 0 CHECK (simulated_views >= 0),
    progress_percent  NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (progress_percent >= 0 AND progress_percent <= 100),
    status            TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'cancelled', 'failed')),
    is_simulated      BOOLEAN NOT NULL DEFAULT TRUE,
    error_message     TEXT,
    started_at        TIMESTAMPTZ,
    completed_at      TIMESTAMPTZ,
    cancelled_at      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campaigns_status ON public.campaigns (status);
CREATE INDEX IF NOT EXISTS idx_campaigns_created_at ON public.campaigns (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaigns_user_id ON public.campaigns (user_id);

-- ----------------------------------------------------------------------------
-- 3. CAMPAIGN EVENTS (Audit trail & live WebSocket feed history)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id     UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    event_type      TEXT NOT NULL CHECK (
                        event_type IN (
                            'created',
                            'queued',
                            'started',
                            'progress',
                            'completed',
                            'cancelled',
                            'failed',
                            'browser_linked',
                            'security_check'
                        )
                    ),
    severity        TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'success', 'warning', 'error')),
    message         TEXT NOT NULL,
    metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campaign_events_campaign_id ON public.campaign_events (campaign_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaign_events_created_at ON public.campaign_events (created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. BROWSER SESSIONS (Local Playwright Sandbox Orchestration Telemetry)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.browser_sessions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_code    TEXT NOT NULL UNIQUE, -- e.g. BRW-01-9F42
    user_id         UUID REFERENCES public.users(id) ON DELETE SET NULL,
    instance_name   TEXT NOT NULL,
    engine          TEXT NOT NULL DEFAULT 'chromium' CHECK (engine IN ('chromium')),
    target_url      TEXT NOT NULL,        -- Strictly restricted to localhost / 127.0.0.1 sandbox URL
    status          TEXT NOT NULL DEFAULT 'starting' CHECK (status IN ('starting', 'running', 'healthy', 'degraded', 'stopped', 'error')),
    health_status   TEXT NOT NULL DEFAULT 'healthy' CHECK (health_status IN ('healthy', 'degraded', 'unhealthy', 'offline')),
    pid             INTEGER,
    cpu_percent     NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    memory_mb       NUMERIC(8,2) NOT NULL DEFAULT 0.00,
    page_loads      INTEGER NOT NULL DEFAULT 0,
    latency_ms      NUMERIC(7,2) NOT NULL DEFAULT 0.00,
    is_local_only   BOOLEAN NOT NULL DEFAULT TRUE,
    error_message   TEXT,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_heartbeat  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    stopped_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_browser_sessions_status ON public.browser_sessions (status);
CREATE INDEX IF NOT EXISTS idx_browser_sessions_created_at ON public.browser_sessions (created_at DESC);

-- ----------------------------------------------------------------------------
-- UPDATED_AT TRIGGER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_campaigns_updated_at ON public.campaigns;
CREATE TRIGGER trg_campaigns_updated_at
    BEFORE UPDATE ON public.campaigns
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_browser_sessions_updated_at ON public.browser_sessions;
CREATE TRIGGER trg_browser_sessions_updated_at
    BEFORE UPDATE ON public.browser_sessions
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS)
-- Backend service role bypasses RLS; anon/authenticated clients are scoped.
-- ----------------------------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.browser_sessions ENABLE ROW LEVEL SECURITY;

-- Users can read their own profile
CREATE POLICY "users_read_own" ON public.users
    FOR SELECT USING (auth.uid() = id);

-- Authenticated users can manage their own campaigns
CREATE POLICY "campaigns_read_own" ON public.campaigns
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "campaigns_insert_own" ON public.campaigns
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "campaigns_update_own" ON public.campaigns
    FOR UPDATE USING (auth.uid() = user_id);

-- Events readable if parent campaign belongs to user
CREATE POLICY "campaign_events_read_own" ON public.campaign_events
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.campaigns c
            WHERE c.id = campaign_events.campaign_id
              AND c.user_id = auth.uid()
        )
    );

-- Browser sessions scoped to owner
CREATE POLICY "browser_sessions_read_own" ON public.browser_sessions
    FOR SELECT USING (auth.uid() = user_id);
