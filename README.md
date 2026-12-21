# InstaReach X

**Smart Instagram Campaign Management** — A full-stack SaaS platform for Instagram Reel campaign planning, real-time simulated analytics, and local-only Playwright browser testing orchestration.

> **Strict Safety & Ethics Notice**
> - InstaReach X **never** automates artificial Instagram views, engagement manipulation, or fake view counts on Instagram.
> - All campaign progress metrics are strictly **SIMULATED** and clearly labeled across the UI and API (`is_simulated: true`).
> - The Playwright Browser Orchestration Lab is **hard-locked** to `127.0.0.1` / `localhost` (`/test-lab/reel-player`) via both URL validation and Playwright route-level request blocking.
> - InstaReach X **never** requests or stores Instagram passwords. Operator authentication is solely for your InstaReach X workspace account (`bcrypt` + `JWT`).

---

## Architecture

| Layer | Stack |
|---|---|
| **Frontend** | Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion, Lucide Icons, Recharts |
| **Backend** | Python 3.12, FastAPI, Uvicorn, WebSockets, SlowAPI rate limiting, psutil |
| **Browser Lab** | Playwright (Chromium) locked to locally hosted test page `/test-lab/reel-player` |
| **Database** | Supabase PostgreSQL (`supabase/schema.sql`) with automatic local SQLite fallback |
| **Deployment** | Frontend → Vercel · Backend → Railway / Render / Docker · DB → Supabase |

### Database Tables (`supabase/schema.sql`)
- `users` — InstaReach X workspace accounts (`bcrypt` password hashes, roles, optional API key hash)
- `campaigns` — Reel URL, shortcode, target views (`10,000`–`10,000,000`), simulated views, status, timestamps
- `campaign_events` — Real-time audit timeline emitted over WebSockets
- `browser_sessions` — Local Playwright sandbox session status, health, PID, CPU%, memory MB, load latency

---

## Project Structure

```text
instareach-x/
├── supabase/
│   └── schema.sql            # Supabase PostgreSQL schema + indexes + RLS + triggers
├── backend/
│   ├── app/
│   │   ├── main.py           # FastAPI app, REST APIs, WebSocket /ws/live, /test-lab/reel-player
│   │   ├── config.py         # Environment-driven configuration
│   │   ├── security.py       # Reel URL regex validation, localhost firewall, JWT/bcrypt, rate limiting
│   │   ├── database.py       # Dual-mode DB: Supabase PostgreSQL + local SQLite fallback
│   │   ├── simulator.py      # Async background simulation engine
│   │   ├── browser_orchestrator.py  # Local-only Playwright Chromium fleet + psutil telemetry
│   │   ├── ws_manager.py     # WebSocket broadcast manager
│   │   ├── schemas.py        # Pydantic models
│   │   └── static/test_reel.html    # Local sandbox target page (not Instagram)
│   ├── tests/test_api.py     # Automated API & security tests
│   ├── requirements.txt
│   ├── Dockerfile
│   ├── Procfile
│   ├── render.yaml
│   ├── railway.json
│   └── .env.example
└── frontend/
    ├── src/app/              # Dashboard, Campaigns, New Campaign, Detail, Browser Lab, Settings
    ├── src/components/       # AppShell, Providers (WS), KpiCard, SimulatedChart, CampaignForm
    ├── src/lib/              # Typed API client, types, validators & formatters
    ├── vercel.json
    └── .env.example
```

---

## Local Development Setup

### 1. Backend (FastAPI + Playwright)

```bash
cd backend
cp .env.example .env
# Generate and set mandatory JWT_SECRET (min 32 chars):
# python3 -c "import secrets; print(secrets.token_urlsafe(48))"
python3 -m pip install -r requirements.txt
playwright install chromium   # skip if Google Chrome / Chromium is already installed
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Verify:
- API Docs: http://127.0.0.1:8000/docs
- Health Check: http://127.0.0.1:8000/api/health
- Local Sandbox Test Page: http://127.0.0.1:8000/test-lab/reel-player

> **Zero-Config Local Database:** When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are left blank, the backend automatically initializes `backend/data/instareach.db` (SQLite) with the exact same 4-table schema. No default user or password is seeded — register an operator via the Settings page or `/api/auth/register` with a strong unique password (12+ chars, upper/lower/number/special), or optionally set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` in `.env`.

### 2. Frontend (Next.js)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000.

### 3. Run Tests

```bash
cd backend
python3 -m pytest -v
```

---

## Production Deployment

### Step 1: Supabase PostgreSQL
1. Create a new project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** and run `supabase/schema.sql`.
3. Copy your **Project URL** (`SUPABASE_URL`) and **service_role key** (`SUPABASE_SERVICE_ROLE_KEY`).

### Step 2: Backend (Railway or Render)
**Railway:**
1. Connect your repository and set the root directory to `backend`.
2. Railway automatically detects `Dockerfile` and `railway.json`.
3. Add environment variables from `backend/.env.example`, including:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `JWT_SECRET` (long random string)
   - `ALLOWED_ORIGINS=https://your-app.vercel.app`
   - `INSTAREACH_API_KEY` & `REQUIRE_API_KEY=true` (recommended for production)

**Render:**
1. Use the included `backend/render.yaml` Blueprint.
2. Fill in `ALLOWED_ORIGINS`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`.

### Step 3: Frontend (Vercel)
1. Import the repository into [Vercel](https://vercel.com) and set **Root Directory** to `frontend`.
2. Configure environment variables:
   - `NEXT_PUBLIC_API_URL=https://your-backend.up.railway.app`
   - `NEXT_PUBLIC_WS_URL=wss://your-backend.up.railway.app`
3. Deploy. (`vercel.json` is preconfigured for Next.js.)

---

## API Overview

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service status, DB engine mode, WS client count |
| `POST` | `/api/auth/register` | Create InstaReach X workspace account |
| `POST` | `/api/auth/login` | Obtain JWT Bearer token |
| `GET` | `/api/dashboard/stats` | Aggregate KPIs, recent events, chart series |
| `POST` | `/api/campaigns` | Validate Reel URL & target (`10K`–`10M`), queue simulation |
| `GET` | `/api/campaigns` | List campaigns (optional `?status=` filter) |
| `GET` | `/api/campaigns/{id}` | Campaign detail & event timeline |
| `POST` | `/api/campaigns/{id}/cancel` | Cancel running/queued simulation |
| `POST` | `/api/campaigns/{id}/restart` | Reset & re-queue campaign simulation |
| `DELETE` | `/api/campaigns/{id}` | Delete campaign record |
| `GET` | `/api/browser-lab/sessions` | List local Playwright browser sessions |
| `GET` | `/api/browser-lab/telemetry` | Host & instance CPU/memory telemetry |
| `POST` | `/api/browser-lab/launch` | Launch 1–5 headless Chromium instances against localhost sandbox |
| `POST` | `/api/browser-lab/{id}/reload` | Re-probe sandbox page load latency |
| `POST` | `/api/browser-lab/{id}/stop` | Stop a single browser session |
| `POST` | `/api/browser-lab/stop-all` | Terminate all active sandbox sessions |
| `WS` | `/ws/live` | Real-time dashboard, campaign, and browser telemetry stream |
