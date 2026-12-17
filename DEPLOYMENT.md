# CivicaX Deployment Guide (free hosting)

CivicaX runs entirely on free plans that do not expire:

| Part | Service | Free plan notes |
|---|---|---|
| Frontend (`client/`) | **GitHub Pages** | Built and deployed by `.github/workflows/pages.yml` on every push to `main` |
| API + Socket.io + flood pipeline (`server/`) | **Render** web service | Sleeps after 15 idle minutes; `.github/workflows/keep-alive.yml` pings it every 10 minutes so it stays up (one service fits in Render's 750 free hours a month) |
| PostgreSQL | **Supabase** | 500 MB. Paused after a week with no activity, which the flood pipeline's 5-minute writes prevent |
| Report photos | **Supabase Storage** | 1 GB. Render's disk is wiped on every restart, so photos must live here |

```
 GitHub Pages (React SPA) ──REST / WebSocket──►  Render (Express + Socket.io + pipeline)
                                                     │                 │
                                              Prisma (pooled)    Storage API
                                                     ▼                 ▼
                                              Supabase Postgres   Supabase Storage
                                                        ▲
                       GitHub Actions keep-alive ───────┘ (pings /health every 10 min)
```

Total cost: ₹0. Setup takes about 20 minutes.

---

## 1. Supabase — database and photo storage

1. Sign in at [supabase.com](https://supabase.com) → **New project**. Pick region **Mumbai (ap-south-1)**, set a database password and save it.
2. When the project is ready, click **Connect** (top bar) → **ORMs** → **Prisma**. Copy the two URLs it shows and put your password in each:
   - `DATABASE_URL` — **transaction pooler**, port **6543** (ends with `?pgbouncer=true`)
   - `DIRECT_URL` — **session pooler**, port **5432**
   > Use the *pooler* host (`…pooler.supabase.com`) for both. The plain "direct connection" host is IPv6-only and Render cannot reach it.
3. **Project Settings → API** (or **API Keys**): copy the **Project URL** (`SUPABASE_URL`) and the **service_role** key, or a **secret** key on newer projects (`SUPABASE_SERVICE_ROLE_KEY`). This key is a server secret: put it only in Render, never in the frontend or in Git.

Nothing else to create: the API applies all migrations, seeds the demo accounts and Kedarnath data, and creates the public `civicax-uploads` storage bucket on first start.

## 2. Render — the API

1. Sign in at [render.com](https://render.com) with GitHub → **New → Blueprint** → choose the `CivicaX` repository. Render reads `render.yaml` and proposes a free web service called `civicax-api` (region Singapore).
2. Fill in the values it asks for:
   - `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` from step 1
   - `GEMINI_API_KEY` — optional, for AI-written briefings ([aistudio.google.com](https://aistudio.google.com/apikey)); leave empty for rule-based briefings
   
   `JWT_SECRET` and `JWT_REFRESH_SECRET` are generated for you. `CORS_ORIGIN` is already set to the GitHub Pages site.
3. **Apply**. The first deploy takes about 5 minutes. When it is live, open `https://<your-service>.onrender.com/health`; it should show `"database":"ONLINE"`.
4. Note the service URL. If `civicax-api` was taken, Render adds a suffix (e.g. `civicax-api-x1y2.onrender.com`).

## 3. GitHub — point the frontend at the API and keep it awake

If the Render service is `civicax-api.onrender.com`, skip the variables: the workflows already use that address. Otherwise, in the repository: **Settings → Secrets and variables → Actions → Variables** tab → **New repository variable**:

| Variable | Value |
|---|---|
| `VITE_API_BASE_URL` | `https://<your-service>.onrender.com/api/v1` |
| `API_HEALTH_URL` | `https://<your-service>.onrender.com/health` |

If you added them, run **Actions → Deploy client to GitHub Pages → Run workflow** to rebuild the site with the new API URL. Either way, run **Actions → Keep API awake → Run workflow** once to check the ping works.

> GitHub stops scheduled workflows in a repository with no commits for 60 days. If that happens, re-enable **Keep API awake** under the Actions tab.

## 4. Check it

Open https://akshayjadhav237237-cmd.github.io/CivicaX/, sign in as `citizen@civicax.demo` / `demo1234`, report a civic issue with a photo, and press **SOS**. In another browser sign in as `responder@civicax.demo` → **Field operations**: the SOS appears live.

## Good to know

- **Cold starts.** If the keep-alive is off, the first request after 15 idle minutes waits up to a minute while Render wakes the API. The site shows "Starting the server…" meanwhile and retries reads and sign-ins once the API answers. Other actions (SOS, reports) are not resent automatically, in case the first attempt already arrived; the person is asked to try again.
- **Demo data.** The API seeds demo accounts and sample data on boot. Set `SEED_DEMO_DATA=false` on Render to stop that.
- **Another domain.** If the frontend moves (e.g. Vercel or a custom domain), add its origin to `CORS_ORIGIN` on Render, comma-separated. The API rejects browser requests from any origin not on the list.
- **Logins in strict browsers.** The frontend (`github.io`) and API (`onrender.com`) are different sites, so the refresh cookie is a third-party cookie. Browsers that block those (Safari, some private modes) sign people out when the 30-minute access token expires. A custom domain for both (e.g. `app.` and `api.` on one domain) avoids this.
- **Upgrading later.** Render's paid instance ($7/month) removes sleeping; Supabase Pro removes pausing. Nothing in the code changes.

---

## 🛡️ Zero-Downtime & Resilience Mechanics

CivicaX is engineered with automated zero-downtime resilience:

1. **Non-Crashing Database Migrations**:
   - Render's start command `npm run start:migrate` runs `node prisma/migrate.js && node index.js`.
   - If PostgreSQL is provisioning or momentarily unreachable, migrations log a warning and exit code 0.
   - The server boots smoothly in **Offline Demo Mode** instead of entering a crash loop.

2. **Dynamic SSL & Connection Pooling**:
   - `server/config/prisma.js` sanitizes database URLs on startup.
   - Remote hosts automatically receive `sslmode=require`.
   - Supabase poolers (port 6543) automatically receive `pgbouncer=true&connection_limit=10`.

3. **Multi-Stage Docker Container**:
   - `Dockerfile` (repo root) and `server/Dockerfile` build on `node:22-alpine` with `libc6-compat` and `openssl`.
   - Employs a non-root user (`civicax:nodejs` UID 1001) for strict security compliance.
   - Caches node modules and pre-generates the Prisma Client during build.

4. **Health Check Probing**:
   - `GET /api/v1/health` and `GET /health` monitor:
     - `uptime`: Process lifetime in seconds.
     - `database`: `ONLINE` or `OFFLINE_DEMO_MODE`.
     - `pipeline`: Real-time status of the Mandakini Basin disaster intelligence pipeline.
     - `memory`: Heap used/total and RSS metrics in megabytes.

---

## 🧪 Local & CI Verification

Run the automated test suite locally before pushing to production:

```bash
# 1. Verify Prisma models and generate client
cd server
npx prisma validate
npx prisma generate

# 2. Syntax validation
node -c index.js

# 3. Execute health and resilience test suite (Node native test runner)
npm test

# 4. Monorepo root test
cd ..
npm test
```
